/**
 * Tests for the response cache module.
 */
import { ResponseCache, PostgresCacheBackend, createCache, MemoryCacheBackend } from "./cache.js";

describe("ResponseCache", () => {
  let cache: ResponseCache;
  const mockResponse = { choices: [{ message: { content: "Hello!" } }] };

  beforeEach(() => {
    cache = new ResponseCache({ ttlMs: 60000, maxEntries: 5 });
  });

  // -----------------------------------------------------------------------
  // buildKey
  // -----------------------------------------------------------------------
  it("buildKey produces a deterministic SHA-256 hex hash", () => {
    const key1 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    const key2 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    expect(key1).toEqual(key2);
    expect(key1).toMatch(/^[a-f0-9]{64}$/);
  });

  it("buildKey changes with different models", () => {
    const key1 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    const key2 = cache.buildKey("claude-3", [{ role: "user", content: "Hi" }], 0.7);
    expect(key1).not.toEqual(key2);
  });

  it("buildKey changes with different messages", () => {
    const key1 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    const key2 = cache.buildKey("gpt-4", [{ role: "user", content: "Hello" }], 0.7);
    expect(key1).not.toEqual(key2);
  });

  it("buildKey uses default temperature 0.7 when not provided", () => {
    const key1 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }]);
    const key2 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    expect(key1).toEqual(key2);
  });

  it("buildKey changes with different temperatures", () => {
    const key1 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.5);
    const key2 = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    expect(key1).not.toEqual(key2);
  });

  // -----------------------------------------------------------------------
  // get — cache miss
  // -----------------------------------------------------------------------
  it("get returns undefined for a cache miss", () => {
    const result = cache.get("nonexistent-key");
    expect(result).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // get and set — cache hit
  // -----------------------------------------------------------------------
  it("set and get returns cached response", () => {
    const key = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    cache.set(key, mockResponse);
    const result = cache.get(key);
    expect(result).toEqual(mockResponse);
  });

  it("get increments hit count", () => {
    const key = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    cache.set(key, mockResponse);
    cache.get(key);
    cache.get(key);
    const stats = cache.getStats();
    expect(stats.hitRate).toBeGreaterThan(0);
  });

  // -----------------------------------------------------------------------
  // TTL expiry
  // -----------------------------------------------------------------------
  it("returns undefined for expired entries (lazy eviction)", async () => {
    vi.useFakeTimers();
    cache = new ResponseCache({ ttlMs: 1000, maxEntries: 5 });

    const key = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    cache.set(key, mockResponse);

    // Advance time past TTL
    await vi.advanceTimersByTimeAsync(1001);

    const result = cache.get(key);
    expect(result).toBeUndefined();

    vi.useRealTimers();
  });

  it("deletes expired entry from map on get", async () => {
    vi.useFakeTimers();
    cache = new ResponseCache({ ttlMs: 1000, maxEntries: 5 });

    const key = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    cache.set(key, mockResponse);
    expect(cache.size).toBe(1);

    await vi.advanceTimersByTimeAsync(1001);
    cache.get(key); // triggers lazy eviction
    expect(cache.size).toBe(0);

    vi.useRealTimers();
  });

  // -----------------------------------------------------------------------
  // LRU eviction
  // -----------------------------------------------------------------------
  it("evicts oldest entry when at capacity", () => {
    cache = new ResponseCache({ ttlMs: 60000, maxEntries: 2 });
    const key1 = cache.buildKey("gpt-4", [{ role: "user", content: "A" }]);
    const key2 = cache.buildKey("gpt-4", [{ role: "user", content: "B" }]);
    const key3 = cache.buildKey("gpt-4", [{ role: "user", content: "C" }]);

    cache.set(key1, "response1");
    cache.set(key2, "response2");
    cache.set(key3, "response3"); // should evict key1

    expect(cache.get(key1)).toBeUndefined();
    expect(cache.get(key2)).toEqual("response2");
    expect(cache.get(key3)).toEqual("response3");
    expect(cache.size).toBe(2);
  });

  // -----------------------------------------------------------------------
  // invalidate
  // -----------------------------------------------------------------------
  it("invalidate removes a specific entry", () => {
    const key = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }]);
    cache.set(key, mockResponse);
    expect(cache.get(key)).toBeDefined();
    cache.invalidate(key);
    expect(cache.get(key)).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // clear
  // -----------------------------------------------------------------------
  it("clear removes all entries", () => {
    cache.set("key1", "val1");
    cache.set("key2", "val2");
    expect(cache.size).toBe(2);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.get("key1")).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // size
  // -----------------------------------------------------------------------
  it("size returns correct number of entries", () => {
    expect(cache.size).toBe(0);
    cache.set("key1", "val1");
    expect(cache.size).toBe(1);
    cache.set("key2", "val2");
    expect(cache.size).toBe(2);
  });

  // -----------------------------------------------------------------------
  // getStats
  // -----------------------------------------------------------------------
  it("getStats returns cache configuration and hit rate", () => {
    cache = new ResponseCache({ ttlMs: 30000, maxEntries: 100 });
    const stats = cache.getStats();
    expect(stats.ttlMs).toBe(30000);
    expect(stats.maxEntries).toBe(100);
    expect(stats.size).toBe(0);
    expect(stats.hitRate).toBe(0);
  });

  it("getStats calculates hitRate correctly", () => {
    const key = cache.buildKey("gpt-4", [{ role: "user", content: "Hi" }]);
    cache.set(key, mockResponse);
    cache.get(key); // 1 hit
    cache.get(key); // 2 hits
    const stats = cache.getStats();
    expect(stats.size).toBe(1);
    expect(stats.hitRate).toBe(2); // 2 hits / 1 entry
  });

  // -----------------------------------------------------------------------
  // Default options
  // -----------------------------------------------------------------------
  it("uses default options when none provided", () => {
    const defaultCache = new ResponseCache();
    const stats = defaultCache.getStats();
    expect(stats.ttlMs).toBe(60000);
    expect(stats.maxEntries).toBe(1000);
  });

  it("partial options merge with defaults", () => {
    const partialCache = new ResponseCache({ maxEntries: 50 });
    const stats = partialCache.getStats();
    expect(stats.ttlMs).toBe(60000); // default
    expect(stats.maxEntries).toBe(50); // overridden
  });

  // -----------------------------------------------------------------------
  // MemoryCacheBackend aliases ResponseCache
  // -----------------------------------------------------------------------
  it("MemoryCacheBackend is the same as ResponseCache", () => {
    const a = new MemoryCacheBackend();
    const b = new ResponseCache();
    expect(a.constructor.name).toBe(b.constructor.name);
  });

  it("MemoryCacheBackend buildKey produces deterministic hashes", () => {
    const mem = new MemoryCacheBackend();
    const key1 = mem.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    const key2 = mem.buildKey("gpt-4", [{ role: "user", content: "Hi" }], 0.7);
    expect(key1).toEqual(key2);
    expect(key1).toMatch(/^[a-f0-9]{64}$/);
  });
});

// ---------------------------------------------------------------------------
// PostgresCacheBackend tests (mocked)
// ---------------------------------------------------------------------------
const { mockPool: _mockPool } = vi.hoisted(() => {
  const mockPool = { query: vi.fn() };
  return { mockPool };
});

vi.mock("./database.js", () => ({
  getPool: () => _mockPool,
  isPostgresConfigured: () => true,
  initializeSchema: () => Promise.resolve(),
}));

describe("PostgresCacheBackend", () => {
  let pgBackend: PostgresCacheBackend;

  beforeEach(() => {
    _mockPool.query.mockReset();
    pgBackend = new PostgresCacheBackend();
  });

  it("get returns undefined when key not found", async () => {
    _mockPool.query.mockResolvedValue({ rows: [] });
    const result = await pgBackend.get("nonexistent");
    expect(result).toBeUndefined();
  });

  it("get returns parsed JSON when entry found", async () => {
    const cachedValue = { choices: [{ message: { content: "Hello!" } }] };
    _mockPool.query.mockResolvedValue({ rows: [{ response: JSON.stringify(cachedValue) }] });

    const result = await pgBackend.get("some-key");
    expect(result).toEqual(cachedValue);
  });

  it("get queries with correct SQL", async () => {
    _mockPool.query.mockResolvedValue({ rows: [] });
    await pgBackend.get("test-key");

    expect(_mockPool.query).toHaveBeenCalledWith(
      expect.stringContaining("SELECT response FROM model_proxy_cache WHERE hash = $1"),
      ["test-key"],
    );
  });

  it("get returns undefined on database error", async () => {
    _mockPool.query.mockRejectedValue(new Error("db down"));
    const result = await pgBackend.get("key");
    expect(result).toBeUndefined();
  });

  it("set stores value with correct parameters", async () => {
    _mockPool.query.mockResolvedValue({ rowCount: 1 });

    const value = { answer: 42 };
    await pgBackend.set("my-key", value, 120000);

    expect(_mockPool.query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO model_proxy_cache"),
      expect.arrayContaining(["my-key", JSON.stringify(value), "120000"]),
    );
  });

  it("set does not throw on database error", async () => {
    _mockPool.query.mockRejectedValue(new Error("db error"));

    await expect(pgBackend.set("key", "value")).resolves.not.toThrow();
  });

  it("delete executes correct SQL", async () => {
    _mockPool.query.mockResolvedValue({ rowCount: 1 });
    await pgBackend.delete("test-key");

    expect(_mockPool.query).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM model_proxy_cache WHERE hash = $1"),
      ["test-key"],
    );
  });

  it("clear removes expired entries", async () => {
    _mockPool.query.mockResolvedValue({ rowCount: 0 });
    await pgBackend.clear();

    expect(_mockPool.query).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM model_proxy_cache WHERE expires_at < NOW()"),
    );
  });

  it("delete does not throw on database error", async () => {
    _mockPool.query.mockRejectedValue(new Error("db error"));
    await expect(pgBackend.delete("key")).resolves.not.toThrow();
  });

  it("clear does not throw on database error", async () => {
    _mockPool.query.mockRejectedValue(new Error("db error"));
    await expect(pgBackend.clear()).resolves.not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// createCache factory tests
// ---------------------------------------------------------------------------
describe("createCache factory", () => {
  beforeEach(() => {
    delete process.env.CACHE_BACKEND;
  });

  it("returns MemoryCacheBackend when backend='memory'", () => {
    const cache = createCache("memory");
    expect(cache).toBeInstanceOf(MemoryCacheBackend);
  });

  it("returns PostgresCacheBackend when backend='postgres'", () => {
    const cache = createCache("postgres");
    expect(cache).toBeInstanceOf(PostgresCacheBackend);
  });

  it("uses CACHE_BACKEND env var when backend not specified", () => {
    process.env.CACHE_BACKEND = "postgres";
    const cache = createCache();
    expect(cache).toBeInstanceOf(PostgresCacheBackend);
  });

  it("defaults to memory when CACHE_BACKEND is not set", () => {
    const cache = createCache();
    expect(cache).toBeInstanceOf(MemoryCacheBackend);
  });

  it("passes options to MemoryCacheBackend", () => {
    const cache = createCache("memory", { ttlMs: 99999, maxEntries: 5 }) as MemoryCacheBackend;
    const stats = cache.getStats();
    expect(stats.ttlMs).toBe(99999);
    expect(stats.maxEntries).toBe(5);
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { sha256Hash, verifyHash, sha256HashUrl } from "./crypto.js";

// Known SHA-256 hash of "hello world" (UTF-8)
const HELLO_WORLD_HASH = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9";

// Known SHA-256 hash of empty string
const EMPTY_HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

// ---------------------------------------------------------------------------
// sha256Hash
// ---------------------------------------------------------------------------
describe("sha256Hash", () => {
  it("hashes a string correctly", async () => {
    const hash = await sha256Hash("hello world");
    expect(hash).toBe(HELLO_WORLD_HASH);
  });

  it("hashes a Buffer correctly", async () => {
    const hash = await sha256Hash(Buffer.from("hello world"));
    expect(hash).toBe(HELLO_WORLD_HASH);
  });

  it("hashes an empty string", async () => {
    const hash = await sha256Hash("");
    expect(hash).toBe(EMPTY_HASH);
  });

  it("hashes an empty Buffer", async () => {
    const hash = await sha256Hash(Buffer.alloc(0));
    expect(hash).toBe(EMPTY_HASH);
  });

  it("produces a 64-character lowercase hex string", async () => {
    const hash = await sha256Hash("test");
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("produces deterministic results", async () => {
    const h1 = await sha256Hash("deterministic test");
    const h2 = await sha256Hash("deterministic test");
    expect(h1).toBe(h2);
  });

  it("produces different hashes for different inputs", async () => {
    const h1 = await sha256Hash("abc");
    const h2 = await sha256Hash("xyz");
    expect(h1).not.toBe(h2);
  });

  it("handles long strings", async () => {
    const longStr = "x".repeat(10000);
    const hash = await sha256Hash(longStr);
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("handles special characters and Unicode", async () => {
    const hash = await sha256Hash("héllo wörld 🚀");
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });
});

// ---------------------------------------------------------------------------
// verifyHash
// ---------------------------------------------------------------------------
describe("verifyHash", () => {
  it("returns true when hash matches for a string", async () => {
    const result = await verifyHash("hello world", HELLO_WORLD_HASH);
    expect(result).toBe(true);
  });

  it("returns true when hash matches for a Buffer", async () => {
    const result = await verifyHash(Buffer.from("hello world"), HELLO_WORLD_HASH);
    expect(result).toBe(true);
  });

  it("returns false when hash does not match", async () => {
    const result = await verifyHash("hello world", "0000000000000000000000000000000000000000000000000000000000000000");
    expect(result).toBe(false);
  });

  it("returns false for mismatched empty string", async () => {
    // Hash of "x" vs hash of ""
    const result = await verifyHash("x", EMPTY_HASH);
    expect(result).toBe(false);
  });

  it("returns false when expected hash has wrong length (shorter)", async () => {
    const result = await verifyHash("hello world", "abc");
    expect(result).toBe(false);
  });

  it("returns false when expected hash has wrong length (longer)", async () => {
    const result = await verifyHash("hello world", HELLO_WORLD_HASH + "00");
    expect(result).toBe(false);
  });

  it("returns false when expected hash has wrong length (empty)", async () => {
    const result = await verifyHash("hello world", "");
    expect(result).toBe(false);
  });

  it("handles empty string verification correctly", async () => {
    const result = await verifyHash("", EMPTY_HASH);
    expect(result).toBe(true);
  });

  it("handles non-hex characters in expected hash (same length, different bytes)", async () => {
    // "zzzz..." is same length but invalid hex when decoding — Buffer.from ignores invalid hex chars
    // Actually Buffer.from("zz", "hex") returns <Buffer > (empty) — let's test that path.
    // This should go to timingSafeEqual with a buffer length mismatch.
    const fakeHash = "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"; // 64 chars
    const result = await verifyHash("hello world", fakeHash);
    // Buffer.from(fakeHash, "hex") produces a different-length buffer (or errors silently)
    // If it produces an empty buffer, then bufA.length (32) !== bufB.length (0) → false
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// sha256HashUrl
// ---------------------------------------------------------------------------
describe("sha256HashUrl", () => {
  const TEST_URL = "https://example.com/model.bin";

  beforeEach(() => {
    // Provide a mock implementation for global fetch
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the SHA-256 hash of fetched content", async () => {
    const mockResponse = {
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    const hash = await sha256HashUrl(TEST_URL);
    // ArrayBuffer(0) → Buffer of length 0 → hash of empty string
    expect(hash).toBe(EMPTY_HASH);
    expect(globalThis.fetch).toHaveBeenCalledWith(TEST_URL);
  });

  it("hashes actual content from fetch", async () => {
    const content = "hello world";
    const encoder = new TextEncoder();
    const mockResponse = {
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(encoder.encode(content).buffer as ArrayBuffer),
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    const hash = await sha256HashUrl(TEST_URL);
    expect(hash).toBe(HELLO_WORLD_HASH);
  });

  it("throws when fetch response is not ok", async () => {
    const mockResponse = {
      ok: false,
      status: 404,
      statusText: "Not Found",
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    await expect(sha256HashUrl(TEST_URL)).rejects.toThrow(
      "Failed to fetch URL for hashing: 404 Not Found"
    );
  });

  it("throws when fetch itself fails", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

    await expect(sha256HashUrl(TEST_URL)).rejects.toThrow("Network error");
  });

  it("passes the exact URL to fetch", async () => {
    const mockResponse = {
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    const url = "https://storage.example.com/models/llama2-7b.safetensors";
    await sha256HashUrl(url);
    expect(globalThis.fetch).toHaveBeenCalledWith(url);
  });

  it("re-throws on arrayBuffer failure", async () => {
    const mockResponse = {
      ok: true,
      arrayBuffer: vi.fn().mockRejectedValue(new Error("Buffer error")),
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    await expect(sha256HashUrl(TEST_URL)).rejects.toThrow("Buffer error");
  });

  it("handles 403 Forbidden response", async () => {
    const mockResponse = {
      ok: false,
      status: 403,
      statusText: "Forbidden",
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    await expect(sha256HashUrl(TEST_URL)).rejects.toThrow(
      "Failed to fetch URL for hashing: 403 Forbidden"
    );
  });

  it("handles 500 Server Error response", async () => {
    const mockResponse = {
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    };
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

    await expect(sha256HashUrl(TEST_URL)).rejects.toThrow(
      "Failed to fetch URL for hashing: 500 Internal Server Error"
    );
  });
});

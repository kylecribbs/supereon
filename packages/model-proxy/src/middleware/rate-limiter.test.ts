/**
 * Tests for the token bucket rate limiter.
 */
import { RateLimiter, type RateLimitConfig } from "./rate-limiter.js";

describe("RateLimiter", () => {
  let limiter: RateLimiter;

  beforeEach(() => {
    limiter = new RateLimiter();
  });

  // -----------------------------------------------------------------------
  // setLimit
  // -----------------------------------------------------------------------
  it("setLimit creates a bucket with the given capacity", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 10, refillRate: 1 });
    const state = limiter.getBucketState("app1:gpt-4");
    expect(state).toBeDefined();
    expect(state!.capacity).toBe(10);
    expect(state!.refillRate).toBe(1);
    // Should start with full tokens
    expect(state!.tokens).toBeGreaterThanOrEqual(9);
  });

  it("setLimit overwrites an existing bucket", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 5, refillRate: 0.5 });
    limiter.setLimit("app1:gpt-4", { capacity: 20, refillRate: 2 });
    const state = limiter.getBucketState("app1:gpt-4");
    expect(state!.capacity).toBe(20);
  });

  // -----------------------------------------------------------------------
  // removeLimit
  // -----------------------------------------------------------------------
  it("removeLimit deletes a bucket", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 10, refillRate: 1 });
    limiter.removeLimit("app1:gpt-4");
    expect(limiter.getBucketState("app1:gpt-4")).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // check — no limit configured
  // -----------------------------------------------------------------------
  it("check returns allowed=true when no limit is configured", () => {
    const result = limiter.check("unknown-app", "gpt-4");
    expect(result.allowed).toBe(true);
    expect(result.retryAfter).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // check — with limit (enough tokens)
  // -----------------------------------------------------------------------
  it("check returns allowed=true when bucket has tokens", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 10, refillRate: 10 });
    const result = limiter.check("app1", "gpt-4");
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBeGreaterThanOrEqual(9);
  });

  // -----------------------------------------------------------------------
  // check — rate limited (consume all tokens)
  // -----------------------------------------------------------------------
  it("check returns allowed=false when bucket is empty", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 3, refillRate: 0.01 });
    // Consume all 3 tokens
    limiter.record("app1", "gpt-4");
    limiter.record("app1", "gpt-4");
    limiter.record("app1", "gpt-4");
    // Fourth should be denied
    const result = limiter.check("app1", "gpt-4");
    expect(result.allowed).toBe(false);
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  // -----------------------------------------------------------------------
  // check — retryAfter calculation
  // -----------------------------------------------------------------------
  it("check returns retryAfter when denied", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 1, refillRate: 0.5 }); // 0.5 tokens/sec
    limiter.record("app1", "gpt-4"); // consume the single token
    const result = limiter.check("app1", "gpt-4");
    expect(result.allowed).toBe(false);
    // deficit = 1 token, refillRate = 0.5, retryAfter ≈ ceil(2) = 2
    expect(result.retryAfter).toBe(2);
  });

  // -----------------------------------------------------------------------
  // record
  // -----------------------------------------------------------------------
  it("record consumes one token from the bucket", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 5, refillRate: 10 });
    const before = limiter.getBucketState("app1:gpt-4")!;
    limiter.record("app1", "gpt-4");
    const after = limiter.getBucketState("app1:gpt-4")!;
    expect(after.tokens).toBeLessThan(before.tokens);
  });

  it("record does not throw when no bucket exists", () => {
    expect(() => limiter.record("no-app", "no-model")).not.toThrow();
  });

  it("record does not go below 0 tokens", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 1, refillRate: 0.01 });
    limiter.record("app1", "gpt-4");
    // RemoveMultiple would normally not be called but record should not panic
    limiter.record("app1", "gpt-4"); // tokens already 0
    const state = limiter.getBucketState("app1:gpt-4")!;
    expect(state.tokens).toBeGreaterThanOrEqual(0);
  });

  // -----------------------------------------------------------------------
  // getBucketState
  // -----------------------------------------------------------------------
  it("getBucketState returns undefined for unknown key", () => {
    expect(limiter.getBucketState("nonexistent")).toBeUndefined();
  });

  it("getBucketState returns a copy of bucket state", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 10, refillRate: 1 });
    const state = limiter.getBucketState("app1:gpt-4");
    expect(state).toHaveProperty("tokens");
    expect(state).toHaveProperty("capacity");
    expect(state).toHaveProperty("refillRate");
  });

  // -----------------------------------------------------------------------
  // getAllBucketStates
  // -----------------------------------------------------------------------
  it("getAllBucketStates returns empty map when no buckets", () => {
    const states = limiter.getAllBucketStates();
    expect(states.size).toBe(0);
  });

  it("getAllBucketStates returns all configured buckets", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 10, refillRate: 1 });
    limiter.setLimit("app2:claude-3", { capacity: 5, refillRate: 0.5 });
    limiter.setLimit("app3:llama3", { capacity: 20, refillRate: 2 });
    const states = limiter.getAllBucketStates();
    expect(states.size).toBe(3);
    expect(states.has("app1:gpt-4")).toBe(true);
    expect(states.has("app2:claude-3")).toBe(true);
    expect(states.has("app3:llama3")).toBe(true);
  });

  // -----------------------------------------------------------------------
  // Independent buckets — different keys don't interfere
  // -----------------------------------------------------------------------
  it("different service accounts have independent rate limits", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 1, refillRate: 0.01 });
    limiter.setLimit("app2:gpt-4", { capacity: 10, refillRate: 10 });

    // app1 uses its only token
    const r1 = limiter.check("app1", "gpt-4");
    expect(r1.allowed).toBe(true);
    limiter.record("app1", "gpt-4");
    const r2 = limiter.check("app1", "gpt-4");
    expect(r2.allowed).toBe(false); // app1 blocked

    // app2 still has tokens (independent bucket)
    const r3 = limiter.check("app2", "gpt-4");
    expect(r3.allowed).toBe(true);
  });

  it("different models for same app have independent rate limits", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 1, refillRate: 0.01 });
    limiter.setLimit("app1:claude-3", { capacity: 10, refillRate: 10 });

    limiter.record("app1", "gpt-4");
    expect(limiter.check("app1", "gpt-4").allowed).toBe(false);
    expect(limiter.check("app1", "claude-3").allowed).toBe(true);
  });

  // -----------------------------------------------------------------------
  // Token refill over time
  // -----------------------------------------------------------------------
  it("tokens refill over time", async () => {
    limiter.setLimit("app1:gpt-4", { capacity: 5, refillRate: 100 }); // 100 tokens/sec, fast refill
    // Consume all tokens
    for (let i = 0; i < 5; i++) {
      limiter.record("app1", "gpt-4");
    }
    // Should be denied immediately
    expect(limiter.check("app1", "gpt-4").allowed).toBe(false);

    // Wait for refill
    await vi.waitFor(
      () => {
        const result = limiter.check("app1", "gpt-4");
        expect(result.allowed).toBe(true);
      },
      { timeout: 500, interval: 50 },
    );
  });

  // -----------------------------------------------------------------------
  // Edge: capacity at boundary
  // -----------------------------------------------------------------------
  it("allows exactly capacity requests then blocks", () => {
    limiter.setLimit("app1:gpt-4", { capacity: 3, refillRate: 0.001 });
    expect(limiter.check("app1", "gpt-4").allowed).toBe(true);
    limiter.record("app1", "gpt-4");
    expect(limiter.check("app1", "gpt-4").allowed).toBe(true);
    limiter.record("app1", "gpt-4");
    expect(limiter.check("app1", "gpt-4").allowed).toBe(true);
    limiter.record("app1", "gpt-4");
    // 4th request should be denied (capacity = 3)
    expect(limiter.check("app1", "gpt-4").allowed).toBe(false);
  });
});

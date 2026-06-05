/**
 * Tests for the Model Integrity Verification service.
 */
import { IntegrityService } from "./integrity.js";

describe("IntegrityService", () => {
  let integrity: IntegrityService;

  beforeEach(() => {
    integrity = new IntegrityService(300_000); // 5 min cache TTL
  });

  // -------------------------------------------------------------------------
  // computeHash
  // -------------------------------------------------------------------------
  it("computeHash produces a known SHA-256 hex string for a buffer", async () => {
    const hash = await integrity.computeHash(Buffer.from("hello", "utf-8"));
    // SHA-256 of "hello"
    expect(hash).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  it("computeHash produces a known SHA-256 hex string for a string", async () => {
    const hash = await integrity.computeHash("hello");
    expect(hash).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  it("computeHash produces consistent results for the same input", async () => {
    const hash1 = await integrity.computeHash("test data");
    const hash2 = await integrity.computeHash("test data");
    expect(hash1).toEqual(hash2);
  });

  it("computeHash produces different results for different inputs", async () => {
    const hash1 = await integrity.computeHash("data A");
    const hash2 = await integrity.computeHash("data B");
    expect(hash1).not.toEqual(hash2);
  });

  // -------------------------------------------------------------------------
  // verifyModel
  // -------------------------------------------------------------------------
  describe("verifyModel", () => {
    it("returns verified=true when expected hash matches computed hash", async () => {
      // We need to mock readFile to return known content
      const spy = vi.spyOn(IntegrityService.prototype as any, "computeHashFromFile");
      spy.mockResolvedValue("abc123");

      const result = await integrity.verifyModel("gpt-4", "abc123", "/fake/path");
      expect(result.verified).toBe(true);
      expect(result.model).toBe("gpt-4");
      expect(result.expectedHash).toBe("abc123");
      expect(result.actualHash).toBe("abc123");
      expect(result.checkedAt).toBeInstanceOf(Date);

      spy.mockRestore();
    });

    it("returns verified=false when expected hash does not match computed hash", async () => {
      const spy = vi.spyOn(IntegrityService.prototype as any, "computeHashFromFile");
      spy.mockResolvedValue("def456");

      const result = await integrity.verifyModel("gpt-4", "abc123", "/fake/path");
      expect(result.verified).toBe(false);
      expect(result.expectedHash).toBe("abc123");
      expect(result.actualHash).toBe("def456");

      spy.mockRestore();
    });

    it("normalizes expected hash to lowercase", async () => {
      const spy = vi.spyOn(IntegrityService.prototype as any, "computeHashFromFile");
      spy.mockResolvedValue("abc123");

      const result = await integrity.verifyModel("gpt-4", "ABC123", "/fake/path");
      expect(result.expectedHash).toBe("abc123");
      expect(result.verified).toBe(true);

      spy.mockRestore();
    });
  });

  // -------------------------------------------------------------------------
  // Caching behavior
  // -------------------------------------------------------------------------
  describe("caching", () => {
    it("caches verification results and uses cached value on repeat calls", async () => {
      const spy = vi.spyOn(IntegrityService.prototype as any, "computeHashFromFile");
      spy.mockResolvedValue("abc123");

      // First call — should compute hash
      const result1 = await integrity.verifyModel("gpt-4", "abc123", "/fake/path");
      expect(result1.verified).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);

      // Second call with same model — should use cached result
      const result2 = await integrity.verifyModel("gpt-4", "abc123", "/fake/path");
      expect(result2.verified).toBe(true);
      // computeHashFromFile should NOT have been called again
      expect(spy).toHaveBeenCalledTimes(1);

      spy.mockRestore();
    });

    it("recomputes hash when cache entry expires", async () => {
      vi.useFakeTimers();
      const shortCache = new IntegrityService(1000); // 1 second TTL

      const spy = vi.spyOn(IntegrityService.prototype as any, "computeHashFromFile");
      spy.mockResolvedValue("abc123");

      await shortCache.verifyModel("gpt-4", "abc123", "/fake/path");
      expect(spy).toHaveBeenCalledTimes(1);

      // Advance time past TTL
      await vi.advanceTimersByTimeAsync(1001);

      await shortCache.verifyModel("gpt-4", "abc123", "/fake/path");
      // Should have called computeHashFromFile again since cache expired
      expect(spy).toHaveBeenCalledTimes(2);

      spy.mockRestore();
      vi.useRealTimers();
    });
  });

  // -------------------------------------------------------------------------
  // clearCache
  // -------------------------------------------------------------------------
  it("clearCache removes all cached entries", async () => {
    const spy = vi.spyOn(IntegrityService.prototype as any, "computeHashFromFile");
    spy.mockResolvedValue("abc123");

    await integrity.verifyModel("gpt-4", "abc123", "/fake/path");
    expect(spy).toHaveBeenCalledTimes(1);

    // Clear cache
    integrity.clearCache();

    // Next call should compute again
    await integrity.verifyModel("gpt-4", "abc123", "/fake/path");
    expect(spy).toHaveBeenCalledTimes(2);

    spy.mockRestore();
  });
});

/**
 * Tests for the Circuit Breaker service.
 */
import { CircuitBreaker, CircuitBreakerRegistry, CircuitOpenError } from "./circuit-breaker.js";

describe("CircuitBreaker", () => {
  let breaker: CircuitBreaker;

  beforeEach(() => {
    breaker = new CircuitBreaker("test-provider", {
      failureThreshold: 3,
      resetTimeout: 50_000,
      monitoringWindow: 100_000,
    });
  });

  // -------------------------------------------------------------------------
  // Initial state
  // -------------------------------------------------------------------------
  it("starts in closed state", () => {
    expect(breaker.getState()).toBe("closed");
  });

  // -------------------------------------------------------------------------
  // Closed state: success
  // -------------------------------------------------------------------------
  it("executes successfully in closed state", async () => {
    const result = await breaker.execute(() => Promise.resolve("ok"));
    expect(result).toBe("ok");
    expect(breaker.getState()).toBe("closed");
  });

  // -------------------------------------------------------------------------
  // Closed state: failure recording
  // -------------------------------------------------------------------------
  it("records failures in closed state", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("fail"));

    await expect(breaker.execute(fn)).rejects.toThrow("fail");
    expect(breaker.getState()).toBe("closed"); // not yet at threshold

    await expect(breaker.execute(fn)).rejects.toThrow("fail");
    expect(breaker.getState()).toBe("closed");

    // Third failure should open the circuit
    await expect(breaker.execute(fn)).rejects.toThrow("fail");
    expect(breaker.getState()).toBe("open");
  });

  // -------------------------------------------------------------------------
  // Transition to open
  // -------------------------------------------------------------------------
  it("transitions to open after threshold failures", async () => {
    const breaker2 = new CircuitBreaker("test", { failureThreshold: 2 });

    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    expect(breaker2.getState()).toBe("closed");

    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    expect(breaker2.getState()).toBe("open");
  });

  // -------------------------------------------------------------------------
  // Open state: rejects immediately
  // -------------------------------------------------------------------------
  it("rejects immediately in open state", async () => {
    // Force open state by triggering failures
    for (let i = 0; i < 3; i++) {
      await expect(breaker.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    }
    expect(breaker.getState()).toBe("open");

    // Now open — should throw CircuitOpenError
    await expect(breaker.execute(() => Promise.resolve("ok"))).rejects.toThrow(CircuitOpenError);
  });

  // -------------------------------------------------------------------------
  // Half-open after timeout
  // -------------------------------------------------------------------------
  it("transitions to half-open after reset timeout", async () => {
    vi.useFakeTimers();

    const breaker2 = new CircuitBreaker("test", {
      failureThreshold: 2,
      resetTimeout: 10_000,
    });

    // Trigger open
    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    expect(breaker2.getState()).toBe("open");

    // Advance time past reset timeout
    await vi.advanceTimersByTimeAsync(10_001);

    // Should transition to half-open and try the call
    // We need access to the internal state or observe behavior
    // The execute will throw since we're passing a failing function, but it
    // should have tried (half-open) and gone back to open
    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    expect(breaker2.getState()).toBe("open");

    vi.useRealTimers();
  });

  it("closes circuit on success in half-open state", async () => {
    vi.useFakeTimers();

    const breaker2 = new CircuitBreaker("test", {
      failureThreshold: 2,
      resetTimeout: 10_000,
    });

    // Trigger open
    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    await expect(breaker2.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    expect(breaker2.getState()).toBe("open");

    // Advance time past reset timeout
    await vi.advanceTimersByTimeAsync(10_001);

    // Half-open with success — should close circuit
    const result = await breaker2.execute(() => Promise.resolve("recovered"));
    expect(result).toBe("recovered");
    expect(breaker2.getState()).toBe("closed");

    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // recordSuccess / recordFailure
  // -------------------------------------------------------------------------
  it("recordSuccess resets failure tracking", async () => {
    // Manually set up failure
    breaker.recordFailure();
    breaker.recordFailure();
    breaker.recordSuccess();
    expect(breaker.getState()).toBe("closed");

    // Should still be able to execute successfully
    const fn = vi.fn().mockResolvedValue("ok");
    await expect(breaker.execute(fn)).resolves.toBe("ok");
  });

  it("recordFailure tracks failures within monitoring window", () => {
    const now = Date.now();

    // Simulate failures at different times
    breaker.recordFailure(); // now
    expect(breaker.getState()).toBe("closed"); // 1 failure

    breaker.recordFailure(); // now
    expect(breaker.getState()).toBe("closed"); // 2 failures

    breaker.recordFailure(); // now
    expect(breaker.getState()).toBe("open"); // 3 failures — threshold met
  });

  // -------------------------------------------------------------------------
  // reset
  // -------------------------------------------------------------------------
  it("reset returns to closed state and clears failures", async () => {
    // Trigger open
    for (let i = 0; i < 3; i++) {
      await expect(breaker.execute(() => Promise.reject(new Error("fail")))).rejects.toThrow();
    }
    expect(breaker.getState()).toBe("open");

    breaker.reset();
    expect(breaker.getState()).toBe("closed");

    // Should work again
    await expect(breaker.execute(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });

  // -------------------------------------------------------------------------
  // CircuitOpenError properties
  // -------------------------------------------------------------------------
  it("CircuitOpenError has correct name, providerName, and circuitState", () => {
    const err = new CircuitOpenError("test-provider");
    expect(err.name).toBe("CircuitOpenError");
    expect(err.providerName).toBe("test-provider");
    expect(err.circuitState).toBe("open");
    expect(err.message).toContain("test-provider");
  });
});

describe("CircuitBreakerRegistry", () => {
  beforeEach(() => {
    // Reset the registry before each test
    CircuitBreakerRegistry.resetAll();
  });

  // -------------------------------------------------------------------------
  // getBreaker
  // -------------------------------------------------------------------------
  it("getBreaker returns the same instance for the same provider", () => {
    const breaker1 = CircuitBreakerRegistry.getBreaker("openai");
    const breaker2 = CircuitBreakerRegistry.getBreaker("openai");
    expect(breaker1).toBe(breaker2);
  });

  it("getBreaker creates separate instances for different providers", () => {
    const breaker1 = CircuitBreakerRegistry.getBreaker("openai");
    const breaker2 = CircuitBreakerRegistry.getBreaker("anthropic");
    expect(breaker1).not.toBe(breaker2);
  });

  it("getBreaker accepts custom config on first creation", () => {
    const breaker = CircuitBreakerRegistry.getBreaker("custom", { failureThreshold: 10 });
    expect(breaker).toBeDefined();

    // Verify the config was applied by triggering 9 failures (should stay closed)
    for (let i = 0; i < 9; i++) {
      breaker.recordFailure();
    }
    expect(breaker.getState()).toBe("closed");

    // 10th failure opens
    breaker.recordFailure();
    expect(breaker.getState()).toBe("open");
  });

  // -------------------------------------------------------------------------
  // getAllStates
  // -------------------------------------------------------------------------
  it("getAllStates returns states for all registered breakers", () => {
    CircuitBreakerRegistry.getBreaker("openai");
    CircuitBreakerRegistry.getBreaker("anthropic");

    const states = CircuitBreakerRegistry.getAllStates();
    expect(Object.keys(states)).toContain("openai");
    expect(Object.keys(states)).toContain("anthropic");
    expect(states.openai.state).toBe("closed");
    expect(states.anthropic.state).toBe("closed");
    expect(states.openai.failures).toBe(0);
  });

  it("getAllStates reflects updated failures", () => {
    const breaker = CircuitBreakerRegistry.getBreaker("openai");
    breaker.recordFailure();
    breaker.recordFailure();

    const states = CircuitBreakerRegistry.getAllStates();
    expect(states.openai.failures).toBe(2);
  });

  // -------------------------------------------------------------------------
  // resetAll
  // -------------------------------------------------------------------------
  it("resetAll clears all breakers", () => {
    CircuitBreakerRegistry.getBreaker("openai");
    CircuitBreakerRegistry.getBreaker("anthropic");

    CircuitBreakerRegistry.resetAll();

    // After reset, states should show 0 failures and closed
    const states = CircuitBreakerRegistry.getAllStates();
    expect(states.openai.state).toBe("closed");
    expect(states.openai.failures).toBe(0);
    expect(states.anthropic.state).toBe("closed");
  });
});

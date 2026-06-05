/**
 * Circuit Breaker Service.
 *
 * Implements the circuit breaker pattern for provider calls. Each provider
 * gets a circuit breaker that tracks failures and opens when a threshold is
 * exceeded. After a reset timeout, the circuit transitions to half-open to
 * test if the provider has recovered.
 *
 * Also includes a global registry of circuit breakers keyed by provider name.
 *
 * @module services/circuit-breaker
 */

/**
 * Current state of a circuit breaker.
 * - `closed`: Normal operation — requests pass through.
 * - `open`: Failures threshold exceeded — requests are rejected immediately.
 * - `half-open`: Testing recovery — a single request is allowed through.
 */
export type CircuitState = "closed" | "open" | "half-open";

/**
 * Configuration for a single circuit breaker instance.
 */
export interface CircuitBreakerConfig {
  /** Number of consecutive failures before opening the circuit (default: 5). */
  failureThreshold: number;
  /** Time in ms before attempting a half-open retry (default: 30000). */
  resetTimeout: number;
  /** Time window in ms for tracking failures (default: 60000). */
  monitoringWindow: number;
}

/**
 * Default circuit breaker configuration.
 */
const DEFAULT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  resetTimeout: 30_000,
  monitoringWindow: 60_000,
};

/**
 * Error thrown when a circuit breaker rejects a request because the
 * circuit is open.
 */
export class CircuitOpenError extends Error {
  /** The name of the provider whose circuit is open. */
  public readonly providerName: string;
  /** Current state of the circuit. */
  public readonly circuitState: CircuitState;

  constructor(providerName: string, message?: string) {
    super(message ?? `Circuit is open for provider '${providerName}'. Request blocked.`);
    this.name = "CircuitOpenError";
    this.providerName = providerName;
    this.circuitState = "open";
  }
}

/**
 * A circuit breaker for a single provider.
 *
 * Maintains three states and tracks failure timestamps within a sliding
 * monitoring window to prevent short transient errors from triggering
 * the circuit unnecessarily.
 *
 * @example
 * ```typescript
 * const breaker = new CircuitBreaker("openai", { failureThreshold: 3 });
 * await breaker.execute(() => provider.chatCompletion(request, creds));
 * ```
 */
export class CircuitBreaker {
  private state: CircuitState = "closed";
  private failureCount = 0;
  private lastFailureTime = 0;
  private nextAttemptTime = 0;
  /** Timestamps of failures within the monitoring window. */
  private failures: number[] = [];
  private config: CircuitBreakerConfig;

  /**
   * @param name - Provider name (used for error messages and registry lookup).
   * @param config - Optional configuration overrides.
   */
  constructor(
    public readonly name: string,
    config?: Partial<CircuitBreakerConfig>,
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Execute a function through the circuit breaker.
   *
   * - **Closed**: executes `fn`; on failure records the failure and may
   *   transition to open.
   * - **Open**: throws `CircuitOpenError` immediately unless the reset
   *   timeout has elapsed, in which case it transitions to half-open and
   *   tries once.
   * - **Half-open**: executes `fn` once; on success closes the circuit,
   *   on failure re-opens it.
   *
   * @typeParam T - The return type of the wrapped function.
   * @param fn - The async function to execute.
   * @returns The result of `fn`.
   * @throws {CircuitOpenError} If the circuit is open.
   * @throws Original error from `fn` wrapped with failure recording.
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === "open") {
      if (Date.now() < this.nextAttemptTime) {
        throw new CircuitOpenError(this.name);
      }
      // Transition to half-open
      this.state = "half-open";
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }

  /**
   * Record a successful call — resets failure tracking and closes the
   * circuit if it was half-open.
   */
  recordSuccess(): void {
    if (this.state === "half-open") {
      this.state = "closed";
    }
    // Reset failure tracking on success
    if (this.state === "closed") {
      this.failureCount = 0;
      this.failures = [];
    }
  }

  /**
   * Record a failure — increments the failure count and opens the circuit
   * if the threshold is reached.
   */
  recordFailure(): void {
    this.failureCount += 1;
    this.lastFailureTime = Date.now();
    this.failures.push(this.lastFailureTime);

    // Purge failures outside the monitoring window
    const cutoff = this.lastFailureTime - this.config.monitoringWindow;
    this.failures = this.failures.filter((ts) => ts >= cutoff);

    if (this.failures.length >= this.config.failureThreshold) {
      this.state = "open";
      this.nextAttemptTime = this.lastFailureTime + this.config.resetTimeout;
    }
  }

  /**
   * Get the current circuit state.
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Reset the circuit to its initial closed state.
   */
  reset(): void {
    this.state = "closed";
    this.failureCount = 0;
    this.lastFailureTime = 0;
    this.nextAttemptTime = 0;
    this.failures = [];
  }
}

/**
 * Global registry of circuit breakers keyed by provider name.
 *
 * Ensures that all requests to the same provider share a single circuit
 * breaker instance.
 */
export class CircuitBreakerRegistry {
  private static breakers: Map<string, CircuitBreaker> = new Map();

  /**
   * Get (or create) a circuit breaker for a provider.
   *
   * @param providerName - The provider identifier.
   * @param config - Optional configuration overrides (only used on creation).
   * @returns The circuit breaker instance.
   */
  static getBreaker(providerName: string, config?: Partial<CircuitBreakerConfig>): CircuitBreaker {
    let breaker = CircuitBreakerRegistry.breakers.get(providerName);
    if (!breaker) {
      breaker = new CircuitBreaker(providerName, config);
      CircuitBreakerRegistry.breakers.set(providerName, breaker);
    }
    return breaker;
  }

  /**
   * Get the state of all registered circuit breakers (for monitoring).
   *
   * @returns A record mapping provider names to their current state and
   *          failure count.
   */
  static getAllStates(): Record<string, { state: CircuitState; failures: number }> {
    const states: Record<string, { state: CircuitState; failures: number }> = {};
    for (const [name, breaker] of CircuitBreakerRegistry.breakers.entries()) {
      states[name] = {
        state: breaker.getState(),
        failures: breaker["failureCount"],
      };
    }
    return states;
  }

  /**
   * Reset all registered circuit breakers.
   */
  static resetAll(): void {
    for (const breaker of CircuitBreakerRegistry.breakers.values()) {
      breaker.reset();
    }
  }
}

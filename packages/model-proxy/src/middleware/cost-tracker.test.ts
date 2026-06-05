/**
 * Tests for the in-memory cost tracker.
 */
import { CostTracker } from "./cost-tracker.js";

describe("CostTracker", () => {
  let tracker: CostTracker;

  beforeEach(() => {
    tracker = new CostTracker();
  });

  // -----------------------------------------------------------------------
  // track — basic tracking
  // -----------------------------------------------------------------------
  it("tracks a single request with costs", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.00001, 0.00003);
    const entry = tracker.getEntry("app1", "gpt-4");
    expect(entry).toBeDefined();
    expect(entry!.serviceAccount).toBe("app1");
    expect(entry!.model).toBe("gpt-4");
    expect(entry!.promptTokens).toBe(100);
    expect(entry!.completionTokens).toBe(50);
    expect(entry!.totalTokens).toBe(150);
    // cost = (100 * 0.00001) + (50 * 0.00003) = 0.001 + 0.0015 = 0.0025
    expect(entry!.costUsd).toBeCloseTo(0.0025, 6);
    expect(entry!.requestCount).toBe(1);
  });

  it("tracks a single request without cost params (defaults to 0)", () => {
    tracker.track("app1", "gpt-4", 100, 50);
    const entry = tracker.getEntry("app1", "gpt-4");
    expect(entry!.costUsd).toBe(0);
  });

  it("tracks with partial cost params (only input cost)", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.00002);
    const entry = tracker.getEntry("app1", "gpt-4");
    // cost = (100 * 0.00002) + (50 * 0) = 0.002
    expect(entry!.costUsd).toBeCloseTo(0.002, 6);
  });

  // -----------------------------------------------------------------------
  // track — accumulation
  // -----------------------------------------------------------------------
  it("accumulates multiple requests for the same app+model", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.01, 0.03);
    tracker.track("app1", "gpt-4", 200, 100, 0.01, 0.03);
    const entry = tracker.getEntry("app1", "gpt-4");
    expect(entry!.promptTokens).toBe(300);
    expect(entry!.completionTokens).toBe(150);
    expect(entry!.totalTokens).toBe(450);
    expect(entry!.requestCount).toBe(2);
    // cost = (300*0.01) + (150*0.03) = 3 + 4.5 = 7.5
    expect(entry!.costUsd).toBeCloseTo(7.5, 4);
  });

  it("tracks different apps separately", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.01, 0.03);
    tracker.track("app2", "gpt-4", 200, 100, 0.01, 0.03);
    const entry1 = tracker.getEntry("app1", "gpt-4");
    const entry2 = tracker.getEntry("app2", "gpt-4");
    expect(entry1!.promptTokens).toBe(100);
    expect(entry2!.promptTokens).toBe(200);
  });

  it("tracks different models for the same app separately", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.01, 0.03);
    tracker.track("app1", "claude-3", 200, 100, 0.015, 0.05);
    const entry1 = tracker.getEntry("app1", "gpt-4");
    const entry2 = tracker.getEntry("app1", "claude-3");
    expect(entry1!.promptTokens).toBe(100);
    expect(entry2!.promptTokens).toBe(200);
  });

  // -----------------------------------------------------------------------
  // getEntry
  // -----------------------------------------------------------------------
  it("getEntry returns undefined for unknown app+model", () => {
    const entry = tracker.getEntry("unknown", "unknown");
    expect(entry).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // getReport
  // -----------------------------------------------------------------------
  it("getReport returns empty report when no entries", () => {
    const report = tracker.getReport();
    expect(report.entries).toEqual([]);
    expect(report.totalCostUsd).toBe(0);
    expect(report.totalTokens).toBe(0);
    expect(report.generatedAt).toBeDefined();
  });

  it("getReport aggregates costs across all entries", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.01, 0.03);
    tracker.track("app2", "claude-3", 200, 100, 0.015, 0.05);
    const report = tracker.getReport();
    expect(report.entries.length).toBe(2);
    // gpt-4 cost: 100*0.01 + 50*0.03 = 1 + 1.5 = 2.5
    // claude-3 cost: 200*0.015 + 100*0.05 = 3 + 5 = 8
    // total: 10.5
    expect(report.totalCostUsd).toBeCloseTo(10.5, 4);
    expect(report.totalTokens).toBe(450);
  });

  it("getReport includes generatedAt timestamp", () => {
    tracker.track("app1", "gpt-4", 10, 5);
    const report = tracker.getReport();
    expect(report.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("getReport returns all entries", () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.01, 0.03);
    const report = tracker.getReport();
    expect(report.entries.length).toBe(1);
    expect(report.entries[0].promptTokens).toBe(100);
  });

  // -----------------------------------------------------------------------
  // reset
  // -----------------------------------------------------------------------
  it("reset clears all tracked costs", async () => {
    tracker.track("app1", "gpt-4", 100, 50);
    await tracker.reset();
    const report = tracker.getReport();
    expect(report.entries).toEqual([]);
    expect(report.totalCostUsd).toBe(0);
    expect(report.totalTokens).toBe(0);
  });

  it("tracking works after reset", async () => {
    tracker.track("app1", "gpt-4", 100, 50, 0.01, 0.03);
    await tracker.reset();
    tracker.track("app1", "gpt-4", 50, 25, 0.01, 0.03);
    const entry = tracker.getEntry("app1", "gpt-4");
    expect(entry!.requestCount).toBe(1);
    expect(entry!.promptTokens).toBe(50);
  });

  // -----------------------------------------------------------------------
  // Timestamps
  // -----------------------------------------------------------------------
  it("sets firstRequest and lastRequest on first track", () => {
    tracker.track("app1", "gpt-4", 10, 5);
    const entry = tracker.getEntry("app1", "gpt-4");
    expect(entry!.firstRequest).toBeGreaterThan(0);
    expect(entry!.lastRequest).toBeGreaterThan(0);
  });

  it("updates lastRequest on subsequent tracks", async () => {
    vi.useFakeTimers();
    tracker.track("app1", "gpt-4", 10, 5);
    const firstLast = tracker.getEntry("app1", "gpt-4")!.lastRequest;
    await vi.advanceTimersByTimeAsync(100);
    tracker.track("app1", "gpt-4", 10, 5);
    const secondLast = tracker.getEntry("app1", "gpt-4")!.lastRequest;
    expect(secondLast).toBeGreaterThan(firstLast);
    vi.useRealTimers();
  });

  // -----------------------------------------------------------------------
  // Total tokens accuracy
  // -----------------------------------------------------------------------
  it("totalTokens equals promptTokens + completionTokens", () => {
    tracker.track("app1", "gpt-4", 150, 75);
    const entry = tracker.getEntry("app1", "gpt-4");
    expect(entry!.totalTokens).toBe(entry!.promptTokens + entry!.completionTokens);
  });
});

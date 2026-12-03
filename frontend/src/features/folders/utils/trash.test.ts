import { getTrashDaysRemaining } from "./trash";

describe("getTrashDaysRemaining", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");

  it("rounds a partial remaining day up", () => {
    expect(getTrashDaysRemaining("2026-01-02T00:00:01Z", now)).toBe(2);
  });

  it("returns zero after a batch reaches its purge date", () => {
    expect(getTrashDaysRemaining("2025-12-31T23:59:59Z", now)).toBe(0);
  });
});

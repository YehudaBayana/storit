import { describe, expect, it } from "@jest/globals";
import {
  computeMarqueeSelection,
  hasExceededMarqueeThreshold,
  normalizeRect,
  rectsIntersect,
} from "./marqueeSelection";

describe("marqueeSelection utils", () => {
  it("normalizes reverse drag coordinates and tests intersection", () => {
    const rect = normalizeRect({ x: 200, y: 180 }, { x: 40, y: 60 });
    expect(rect).toEqual({ left: 40, top: 60, right: 200, bottom: 180 });
    expect(rectsIntersect(rect, { left: 150, top: 150, right: 250, bottom: 250 })).toBe(true);
    expect(rectsIntersect(rect, { left: 220, top: 220, right: 260, bottom: 260 })).toBe(false);
  });

  it("enforces drag threshold before activating marquee", () => {
    expect(hasExceededMarqueeThreshold({ x: 10, y: 10 }, { x: 13, y: 13 })).toBe(false);
    expect(hasExceededMarqueeThreshold({ x: 10, y: 10 }, { x: 18, y: 10 })).toBe(true);
  });

  it("supports replace and additive marquee selection with 100-item cap", () => {
    const replaced = computeMarqueeSelection({
      intersectingItemIds: ["a", "b"],
      baseSelectionIds: new Set(["old"]),
      additive: false,
    });
    expect(replaced.limitReached).toBe(false);
    expect([...replaced.nextSelection]).toEqual(["a", "b"]);

    const additive = computeMarqueeSelection({
      intersectingItemIds: ["b", "c"],
      baseSelectionIds: new Set(["old"]),
      additive: true,
    });
    expect(additive.limitReached).toBe(false);
    expect([...additive.nextSelection]).toEqual(["old", "b", "c"]);

    const capped = computeMarqueeSelection({
      intersectingItemIds: Array.from({ length: 20 }, (_, i) => `item-${i}`),
      baseSelectionIds: new Set(Array.from({ length: 95 }, (_, i) => `base-${i}`)),
      additive: true,
      maxSelection: 100,
    });
    expect(capped.nextSelection.size).toBe(100);
    expect(capped.limitReached).toBe(true);
  });
});

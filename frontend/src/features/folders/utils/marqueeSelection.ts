export interface RectBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PointCoords {
  x: number;
  y: number;
}

export const MARQUEE_DRAG_THRESHOLD_PX = 6;
export const MARQUEE_MAX_SELECTION = 100;

export function normalizeRect(start: PointCoords, current: PointCoords): RectBounds {
  return {
    left: Math.min(start.x, current.x),
    top: Math.min(start.y, current.y),
    right: Math.max(start.x, current.x),
    bottom: Math.max(start.y, current.y),
  };
}

export function rectsIntersect(first: RectBounds, second: RectBounds): boolean {
  return (
    first.left <= second.right &&
    first.right >= second.left &&
    first.top <= second.bottom &&
    first.bottom >= second.top
  );
}

export function hasExceededMarqueeThreshold(start: PointCoords, current: PointCoords): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) >= MARQUEE_DRAG_THRESHOLD_PX;
}

export function computeMarqueeSelection(params: {
  intersectingItemIds: string[];
  baseSelectionIds: Set<string>;
  additive: boolean;
  maxSelection?: number;
}): { nextSelection: Set<string>; limitReached: boolean } {
  const maxSelection = params.maxSelection ?? MARQUEE_MAX_SELECTION;
  const intersectingSet = new Set(params.intersectingItemIds);
  const nextSelection = new Set<string>();
  let limitReached = false;

  if (params.additive) {
    for (const id of params.baseSelectionIds) {
      if (nextSelection.size >= maxSelection) {
        limitReached = true;
        break;
      }
      nextSelection.add(id);
    }
    for (const id of intersectingSet) {
      if (nextSelection.has(id)) continue;
      if (nextSelection.size >= maxSelection) {
        limitReached = true;
        break;
      }
      nextSelection.add(id);
    }
    return { nextSelection, limitReached };
  }

  for (const id of params.intersectingItemIds) {
    if (nextSelection.size >= maxSelection) {
      limitReached = true;
      break;
    }
    nextSelection.add(id);
  }
  return { nextSelection, limitReached };
}

const millisecondsPerDay = 24 * 60 * 60 * 1000;

export function getTrashDaysRemaining(purgeAfter: string, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(purgeAfter) - now) / millisecondsPerDay));
}

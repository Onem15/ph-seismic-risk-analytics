const DAY_IN_MS = 24 * 60 * 60 * 1000;

export function calculateLambdaPerDay(totalEvents: number, rangeStartMs: number, rangeEndMs: number): number {
  const rangeDays = Math.max((rangeEndMs - rangeStartMs) / DAY_IN_MS, 1);
  return totalEvents / rangeDays;
}

export function poissonProbabilityAtLeastOne(lambdaPerDay: number, windowDays: number): number {
  if (!Number.isFinite(lambdaPerDay) || lambdaPerDay < 0 || windowDays <= 0) {
    return 0;
  }

  const probability = 1 - Math.exp(-lambdaPerDay * windowDays);
  return Math.min(1, Math.max(0, probability));
}

import { EarthquakePoint, RegressionResult, TimeSeriesPoint, TrendClass } from "@/types/seismic";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function startOfUtcWeek(timestamp: number): number {
  const date = new Date(timestamp);
  const utcDay = date.getUTCDay();
  const daysFromMonday = (utcDay + 6) % 7;
  const dayStart = startOfUtcDay(timestamp);
  return dayStart - daysFromMonday * DAY_IN_MS;
}

function formatUtcLabel(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function linearRegression(xValues: number[], yValues: number[]): RegressionResult {
  if (xValues.length !== yValues.length || xValues.length < 2) {
    return { slope: 0, intercept: 0, rSquared: 0 };
  }

  const n = xValues.length;
  const xMean = xValues.reduce((sum, value) => sum + value, 0) / n;
  const yMean = yValues.reduce((sum, value) => sum + value, 0) / n;

  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < n; i += 1) {
    const dx = xValues[i] - xMean;
    numerator += dx * (yValues[i] - yMean);
    denominator += dx * dx;
  }

  const slope = denominator === 0 ? 0 : numerator / denominator;
  const intercept = yMean - slope * xMean;

  let ssResidual = 0;
  let ssTotal = 0;

  for (let i = 0; i < n; i += 1) {
    const predicted = intercept + slope * xValues[i];
    ssResidual += (yValues[i] - predicted) ** 2;
    ssTotal += (yValues[i] - yMean) ** 2;
  }

  const rSquared = ssTotal === 0 ? 0 : 1 - ssResidual / ssTotal;

  return {
    slope,
    intercept,
    rSquared,
  };
}

export function predictLinear(result: RegressionResult, x: number): number {
  return result.intercept + result.slope * x;
}

export function aggregateEarthquakeFrequency(
  earthquakes: EarthquakePoint[],
  interval: "day" | "week",
): TimeSeriesPoint[] {
  if (earthquakes.length === 0) {
    return [];
  }

  const normalizeStart = interval === "week" ? startOfUtcWeek : startOfUtcDay;
  const intervalMs = interval === "week" ? DAY_IN_MS * 7 : DAY_IN_MS;

  const sorted = [...earthquakes].sort((a, b) => a.time - b.time);
  const firstStart = normalizeStart(sorted[0].time);
  const lastStart = normalizeStart(sorted[sorted.length - 1].time);

  const counts = new Map<number, number>();
  for (const quake of earthquakes) {
    const bucket = normalizeStart(quake.time);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }

  const series: TimeSeriesPoint[] = [];
  let idx = 0;
  for (let bucket = firstStart; bucket <= lastStart; bucket += intervalMs) {
    series.push({
      label: formatUtcLabel(bucket),
      count: counts.get(bucket) ?? 0,
      index: idx,
      timestamp: bucket,
    });
    idx += 1;
  }

  return series;
}

export function addMovingAverage(series: TimeSeriesPoint[], windowSize = 7): TimeSeriesPoint[] {
  if (series.length === 0 || windowSize <= 1) {
    return series;
  }

  const output: TimeSeriesPoint[] = [];

  for (let i = 0; i < series.length; i += 1) {
    const start = Math.max(0, i - windowSize + 1);
    const window = series.slice(start, i + 1);
    const movingAverage = window.reduce((sum, point) => sum + point.count, 0) / window.length;
    output.push({ ...series[i], movingAverage });
  }

  return output;
}

export function classifyTrend(slope: number): TrendClass {
  const threshold = 0.02;

  if (slope > threshold) {
    return "Increasing";
  }

  if (slope < -threshold) {
    return "Decreasing";
  }

  return "Stable";
}

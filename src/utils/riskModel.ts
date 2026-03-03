import { EarthquakePoint, RiskScoreBreakdown } from "@/types/seismic";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function classifyRiskScore(score: number): RiskScoreBreakdown["classification"] {
  if (score < 3) {
    return "Low";
  }

  if (score < 6) {
    return "Moderate";
  }

  if (score < 8) {
    return "Elevated";
  }

  return "High";
}

function normalizeFrequencyScore(eventsPerDay: number): number {
  return clamp((eventsPerDay / 2.5) * 10, 0, 10);
}

function normalizeMagnitudeScore(avgMagnitude: number): number {
  return clamp((avgMagnitude / 8) * 10, 0, 10);
}

function normalizeTrendScore(trendSlope: number): number {
  const centered = 5 + Math.tanh(trendSlope * 2) * 5;
  return clamp(centered, 0, 10);
}

export interface RiskModelInput {
  earthquakes: EarthquakePoint[];
  trendSlope: number;
  faultMultiplier: number;
  rangeStartMs: number;
  rangeEndMs: number;
}

export function calculateRiskScore(input: RiskModelInput): RiskScoreBreakdown {
  const { earthquakes, trendSlope, faultMultiplier, rangeStartMs, rangeEndMs } = input;

  if (earthquakes.length === 0) {
    return {
      frequencyScore: 0,
      magnitudeScore: 0,
      shallowScore: 0,
      trendScore: 0,
      weightedBase: 0,
      faultMultiplier,
      finalScore: 0,
      classification: "Low",
    };
  }

  const rangeDays = Math.max((rangeEndMs - rangeStartMs) / DAY_IN_MS, 1);
  const eventsPerDay = earthquakes.length / rangeDays;
  const averageMagnitude =
    earthquakes.reduce((sum, quake) => sum + quake.magnitude, 0) / earthquakes.length;
  const shallowRatio =
    earthquakes.filter((quake) => quake.depth < 70).length / earthquakes.length;

  const frequencyScore = normalizeFrequencyScore(eventsPerDay);
  const magnitudeScore = normalizeMagnitudeScore(averageMagnitude);
  const shallowScore = shallowRatio * 10;
  const trendScore = normalizeTrendScore(trendSlope);

  const weightedBase =
    frequencyScore * 0.35 +
    magnitudeScore * 0.25 +
    shallowScore * 0.15 +
    trendScore * 0.1;

  const finalScore = weightedBase * faultMultiplier;

  return {
    frequencyScore,
    magnitudeScore,
    shallowScore,
    trendScore,
    weightedBase,
    faultMultiplier,
    finalScore,
    classification: classifyRiskScore(finalScore),
  };
}

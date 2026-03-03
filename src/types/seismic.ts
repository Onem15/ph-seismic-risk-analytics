export interface BoundingBox {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

export interface EarthquakePoint {
  id: string;
  time: number;
  magnitude: number;
  depth: number;
  latitude: number;
  longitude: number;
  place: string;
}

export interface RegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
}

export interface TimeSeriesPoint {
  label: string;
  count: number;
  movingAverage?: number;
  index: number;
  timestamp: number;
}

export type TrendClass = "Increasing" | "Decreasing" | "Stable";

export interface GutenbergRichterPoint {
  magnitude: number;
  cumulativeCount: number;
  logCumulative: number;
  fittedLog: number;
}

export interface GutenbergRichterResult {
  aValue: number;
  bValue: number;
  rSquared: number;
  points: GutenbergRichterPoint[];
}

export type FaultProximityClass = "High" | "Medium" | "Low";

export interface FaultDistanceResult {
  distanceKm: number;
  proximity: FaultProximityClass;
  multiplier: number;
}

export interface RiskScoreBreakdown {
  frequencyScore: number;
  magnitudeScore: number;
  shallowScore: number;
  trendScore: number;
  weightedBase: number;
  faultMultiplier: number;
  finalScore: number;
  classification: "Low" | "Moderate" | "Elevated" | "High";
}

export interface UsgsQueryParams {
  startDate: string;
  endDate: string;
  minMagnitude: number;
  boundingBox: BoundingBox;
}

import { FaultDistanceResult, FaultProximityClass } from "@/types/seismic";

export type CoordinatePair = [number, number];

export interface FaultGeoJSON {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties?: Record<string, unknown>;
    geometry:
      | {
          type: "LineString";
          coordinates: CoordinatePair[];
        }
      | {
          type: "MultiLineString";
          coordinates: CoordinatePair[][];
        };
  }>;
}

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON = 111.32;

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

export function haversineDistanceKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(latitudeB - latitudeA);
  const dLon = toRadians(longitudeB - longitudeA);

  const lat1 = toRadians(latitudeA);
  const lat2 = toRadians(latitudeB);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

function pointToSegmentDistanceKm(
  pointLat: number,
  pointLon: number,
  segmentStart: CoordinatePair,
  segmentEnd: CoordinatePair,
): number {
  const [startLon, startLat] = segmentStart;
  const [endLon, endLat] = segmentEnd;

  const refLat = (pointLat + startLat + endLat) / 3;
  const xScale = KM_PER_DEG_LON * Math.cos(toRadians(refLat));

  const px = pointLon * xScale;
  const py = pointLat * KM_PER_DEG_LAT;

  const ax = startLon * xScale;
  const ay = startLat * KM_PER_DEG_LAT;

  const bx = endLon * xScale;
  const by = endLat * KM_PER_DEG_LAT;

  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;

  const abLengthSquared = abx * abx + aby * aby;
  if (abLengthSquared === 0) {
    return Math.hypot(px - ax, py - ay);
  }

  const projection = (apx * abx + apy * aby) / abLengthSquared;
  const t = Math.min(1, Math.max(0, projection));

  const closestX = ax + t * abx;
  const closestY = ay + t * aby;

  return Math.hypot(px - closestX, py - closestY);
}

function flattenFaultCoordinates(feature: FaultGeoJSON["features"][number]): CoordinatePair[][] {
  if (feature.geometry.type === "LineString") {
    return [feature.geometry.coordinates];
  }

  return feature.geometry.coordinates;
}

export function nearestFaultDistanceKm(
  latitude: number,
  longitude: number,
  faults: FaultGeoJSON,
): number {
  let nearest = Number.POSITIVE_INFINITY;

  for (const feature of faults.features) {
    for (const line of flattenFaultCoordinates(feature)) {
      for (let i = 0; i < line.length - 1; i += 1) {
        const distance = pointToSegmentDistanceKm(latitude, longitude, line[i], line[i + 1]);
        if (distance < nearest) {
          nearest = distance;
        }
      }
    }
  }

  return nearest;
}

function proximityFromDistance(distanceKm: number): FaultProximityClass {
  if (distanceKm < 10) {
    return "High";
  }

  if (distanceKm <= 50) {
    return "Medium";
  }

  return "Low";
}

function multiplierFromProximity(proximity: FaultProximityClass): number {
  if (proximity === "High") {
    return 1.5;
  }

  if (proximity === "Medium") {
    return 1.2;
  }

  return 1;
}

export function evaluateFaultDistance(
  latitude: number,
  longitude: number,
  faults: FaultGeoJSON,
): FaultDistanceResult {
  const distanceKm = nearestFaultDistanceKm(latitude, longitude, faults);
  const proximity = proximityFromDistance(distanceKm);

  return {
    distanceKm,
    proximity,
    multiplier: multiplierFromProximity(proximity),
  };
}

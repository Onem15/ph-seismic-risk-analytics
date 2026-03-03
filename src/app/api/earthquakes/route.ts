import { NextRequest, NextResponse } from "next/server";

import { BoundingBox, EarthquakePoint, UsgsQueryParams } from "@/types/seismic";

const DEFAULT_BBOX: BoundingBox = {
  minLatitude: 4,
  maxLatitude: 22,
  minLongitude: 116,
  maxLongitude: 127,
};

const DEFAULT_MIN_MAGNITUDE = 2.5;
const CACHE_TTL_MS = 10 * 60 * 1000;

const cache = new Map<string, { expiresAt: number; payload: EarthquakeApiResponse }>();

interface UsgsGeoJsonResponse {
  type: string;
  metadata: {
    generated: number;
    count: number;
  };
  features: Array<{
    id: string;
    properties: {
      mag: number | null;
      place: string | null;
      time: number;
    };
    geometry: {
      type: string;
      coordinates: [number, number, number?] | null;
    } | null;
  }>;
}

interface EarthquakeApiResponse {
  query: UsgsQueryParams;
  count: number;
  sourceGeneratedAt: number;
  fetchedAt: number;
  earthquakes: EarthquakePoint[];
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDate(value: string | null, fallback: string): string {
  if (!value) {
    return fallback;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return fallback;
  }

  return toIsoDate(parsed);
}

function parseNumber(value: string | null, fallback: number): number {
  if (value === null) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getQueryParams(request: NextRequest): UsgsQueryParams {
  const today = new Date();
  const defaultEnd = toIsoDate(today);

  const defaultStartDate = new Date(today);
  defaultStartDate.setUTCDate(defaultStartDate.getUTCDate() - 180);

  const startDate = parseDate(request.nextUrl.searchParams.get("startDate"), toIsoDate(defaultStartDate));
  const endDate = parseDate(request.nextUrl.searchParams.get("endDate"), defaultEnd);

  return {
    startDate,
    endDate,
    minMagnitude: parseNumber(
      request.nextUrl.searchParams.get("minMagnitude"),
      DEFAULT_MIN_MAGNITUDE,
    ),
    boundingBox: {
      minLatitude: parseNumber(
        request.nextUrl.searchParams.get("minLatitude"),
        DEFAULT_BBOX.minLatitude,
      ),
      maxLatitude: parseNumber(
        request.nextUrl.searchParams.get("maxLatitude"),
        DEFAULT_BBOX.maxLatitude,
      ),
      minLongitude: parseNumber(
        request.nextUrl.searchParams.get("minLongitude"),
        DEFAULT_BBOX.minLongitude,
      ),
      maxLongitude: parseNumber(
        request.nextUrl.searchParams.get("maxLongitude"),
        DEFAULT_BBOX.maxLongitude,
      ),
    },
  };
}

function validateQuery(params: UsgsQueryParams): string | null {
  if (params.startDate > params.endDate) {
    return "startDate must be earlier than or equal to endDate.";
  }

  const { minLatitude, maxLatitude, minLongitude, maxLongitude } = params.boundingBox;

  if (minLatitude >= maxLatitude || minLongitude >= maxLongitude) {
    return "Invalid bounding box: minimum values must be lower than maximum values.";
  }

  return null;
}

function buildCacheKey(params: UsgsQueryParams): string {
  const { boundingBox } = params;
  return [
    params.startDate,
    params.endDate,
    params.minMagnitude,
    boundingBox.minLatitude,
    boundingBox.maxLatitude,
    boundingBox.minLongitude,
    boundingBox.maxLongitude,
  ].join("|");
}

function parseUsgsFeatures(features: UsgsGeoJsonResponse["features"]): EarthquakePoint[] {
  const earthquakes: EarthquakePoint[] = [];

  for (const feature of features) {
    const coords = feature.geometry?.coordinates;
    const magnitude = feature.properties.mag;

    if (
      !coords ||
      coords.length < 2 ||
      !Number.isFinite(magnitude) ||
      !Number.isFinite(feature.properties.time)
    ) {
      continue;
    }

    const [longitude, latitude, depth = 0] = coords;

    earthquakes.push({
      id: feature.id,
      time: feature.properties.time,
      magnitude: Number(magnitude),
      depth: Number.isFinite(depth) ? depth : 0,
      latitude,
      longitude,
      place: feature.properties.place ?? "Unknown location",
    });
  }

  earthquakes.sort((a, b) => a.time - b.time);

  return earthquakes;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const query = getQueryParams(request);
  const validationError = validateQuery(query);

  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const cacheKey = buildCacheKey(query);
  const now = Date.now();
  const cached = cache.get(cacheKey);

  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.payload, {
      headers: {
        "x-cache": "HIT",
      },
    });
  }

  const url = new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
  url.searchParams.set("format", "geojson");
  url.searchParams.set("starttime", query.startDate);
  url.searchParams.set("endtime", query.endDate);
  url.searchParams.set("minmagnitude", String(query.minMagnitude));
  url.searchParams.set("minlatitude", String(query.boundingBox.minLatitude));
  url.searchParams.set("maxlatitude", String(query.boundingBox.maxLatitude));
  url.searchParams.set("minlongitude", String(query.boundingBox.minLongitude));
  url.searchParams.set("maxlongitude", String(query.boundingBox.maxLongitude));
  url.searchParams.set("orderby", "time-asc");
  url.searchParams.set("limit", "20000");

  const usgsResponse = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "PH-Seismic-Frequency-Analyzer/1.0",
    },
    cache: "no-store",
  });

  if (!usgsResponse.ok) {
    return NextResponse.json(
      { error: "Unable to fetch earthquake data from USGS at this time." },
      { status: 502 },
    );
  }

  const json = (await usgsResponse.json()) as UsgsGeoJsonResponse;
  const earthquakes = parseUsgsFeatures(json.features);

  const payload: EarthquakeApiResponse = {
    query,
    count: earthquakes.length,
    sourceGeneratedAt: json.metadata.generated,
    fetchedAt: Date.now(),
    earthquakes,
  };

  cache.set(cacheKey, {
    expiresAt: now + CACHE_TTL_MS,
    payload,
  });

  return NextResponse.json(payload, {
    headers: {
      "x-cache": "MISS",
    },
  });
}

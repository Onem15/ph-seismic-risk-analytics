"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { philippineFaults } from "@/data/faults";
import { EarthquakePoint } from "@/types/seismic";
import { calculateGutenbergRichter } from "@/utils/gutenbergRichter";
import { evaluateFaultDistance } from "@/utils/faultDistance";
import { calculateLambdaPerDay, poissonProbabilityAtLeastOne } from "@/utils/poisson";
import {
  addMovingAverage,
  aggregateEarthquakeFrequency,
  classifyTrend,
  linearRegression,
  predictLinear,
} from "@/utils/regression";
import { calculateRiskScore } from "@/utils/riskModel";

const SeismicMap = dynamic(() => import("@/components/SeismicMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[560px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 shadow-md">
      Loading map...
    </div>
  ),
});

interface ApiResponse {
  count: number;
  sourceGeneratedAt: number;
  fetchedAt: number;
  earthquakes: EarthquakePoint[];
}

interface BoundingBoxInputs {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

const DEFAULT_BBOX: BoundingBoxInputs = {
  minLatitude: 4,
  maxLatitude: 22,
  minLongitude: 116,
  maxLongitude: 127,
};

const DEFAULT_LOCATION = {
  latitude: 14.5995,
  longitude: 120.9842,
};

function getDefaultDateRange() {
  const end = new Date();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - 180);

  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function clampForecastDays(days: number): number {
  if (!Number.isFinite(days)) {
    return 7;
  }

  return Math.min(365, Math.max(1, Math.floor(days)));
}

function averageMagnitude(earthquakes: EarthquakePoint[]): number {
  if (earthquakes.length === 0) {
    return 0;
  }

  return earthquakes.reduce((sum, quake) => sum + quake.magnitude, 0) / earthquakes.length;
}

function shallowRatio(earthquakes: EarthquakePoint[]): number {
  if (earthquakes.length === 0) {
    return 0;
  }

  const shallowCount = earthquakes.filter((quake) => quake.depth < 70).length;
  return shallowCount / earthquakes.length;
}

function buildMagnitudeHistogram(earthquakes: EarthquakePoint[], binSize = 0.5) {
  if (earthquakes.length === 0) {
    return [] as Array<{ bin: string; count: number }>;
  }

  const bins = new Map<number, number>();

  for (const quake of earthquakes) {
    const binFloor = Math.floor(quake.magnitude / binSize) * binSize;
    bins.set(binFloor, (bins.get(binFloor) ?? 0) + 1);
  }

  return [...bins.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([magnitude, count]) => ({
      bin: `${magnitude.toFixed(1)}-${(magnitude + binSize).toFixed(1)}`,
      count,
    }));
}

function formatPercentage(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatDecimal(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : "0.00";
}

function classColor(label: "Low" | "Moderate" | "Elevated" | "High"): string {
  if (label === "High") {
    return "text-red-700";
  }

  if (label === "Elevated") {
    return "text-orange-700";
  }

  if (label === "Moderate") {
    return "text-amber-700";
  }

  return "text-emerald-700";
}

export default function SeismicDashboard() {
  const initialDates = useMemo(getDefaultDateRange, []);

  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [minMagnitude, setMinMagnitude] = useState(2.5);
  const [bbox, setBbox] = useState<BoundingBoxInputs>(DEFAULT_BBOX);
  const [interval, setInterval] = useState<"day" | "week">("day");
  const [enableSmoothing, setEnableSmoothing] = useState(true);
  const [forecastWindowDays, setForecastWindowDays] = useState(7);
  const [mapMode, setMapMode] = useState<"cluster" | "heatmap">("cluster");
  const [selectedLocation, setSelectedLocation] = useState(DEFAULT_LOCATION);

  const [earthquakes, setEarthquakes] = useState<EarthquakePoint[]>([]);
  const [sourceGeneratedAt, setSourceGeneratedAt] = useState<number | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMounted, setHasMounted] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        startDate,
        endDate,
        minMagnitude: String(minMagnitude),
        minLatitude: String(bbox.minLatitude),
        maxLatitude: String(bbox.maxLatitude),
        minLongitude: String(bbox.minLongitude),
        maxLongitude: String(bbox.maxLongitude),
      });

      const response = await fetch(`/api/earthquakes?${params.toString()}`);
      const json = (await response.json()) as ApiResponse | { error: string };

      if (!response.ok || "error" in json) {
        throw new Error("error" in json ? json.error : "Request failed");
      }

      setEarthquakes(json.earthquakes);
      setSourceGeneratedAt(json.sourceGeneratedAt);
      setFetchedAt(json.fetchedAt);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : "Unexpected error loading USGS data.";
      setError(message);
      setEarthquakes([]);
    } finally {
      setLoading(false);
    }
  }, [bbox, endDate, minMagnitude, startDate]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const startMs = useMemo(() => new Date(`${startDate}T00:00:00Z`).getTime(), [startDate]);
  const endMs = useMemo(() => new Date(`${endDate}T23:59:59Z`).getTime(), [endDate]);

  const magnitudeValues = useMemo(
    () => earthquakes.map((quake) => quake.magnitude),
    [earthquakes],
  );

  const gutenberg = useMemo(
    () => calculateGutenbergRichter(magnitudeValues, 0.5),
    [magnitudeValues],
  );

  const rawSeries = useMemo(
    () => aggregateEarthquakeFrequency(earthquakes, interval),
    [earthquakes, interval],
  );

  const seriesWithAverage = useMemo(
    () =>
      enableSmoothing
        ? addMovingAverage(rawSeries, interval === "day" ? 7 : 4)
        : rawSeries,
    [enableSmoothing, interval, rawSeries],
  );

  const trendRegression = useMemo(() => {
    return linearRegression(
      rawSeries.map((point) => point.index),
      rawSeries.map((point) => point.count),
    );
  }, [rawSeries]);

  const trendClass = useMemo(
    () => classifyTrend(trendRegression.slope),
    [trendRegression.slope],
  );

  const trendChartData = useMemo(
    () =>
      seriesWithAverage.map((point) => ({
        ...point,
        trendLine: predictLinear(trendRegression, point.index),
      })),
    [seriesWithAverage, trendRegression],
  );

  const histogramData = useMemo(
    () => buildMagnitudeHistogram(earthquakes),
    [earthquakes],
  );

  const lambda = useMemo(
    () => calculateLambdaPerDay(earthquakes.length, startMs, endMs),
    [earthquakes.length, endMs, startMs],
  );

  const probabilityWindow = useMemo(
    () => poissonProbabilityAtLeastOne(lambda, clampForecastDays(forecastWindowDays)),
    [forecastWindowDays, lambda],
  );

  const probability7Days = useMemo(() => poissonProbabilityAtLeastOne(lambda, 7), [lambda]);

  const faultStats = useMemo(() => {
    if (earthquakes.length === 0) {
      return {
        high: 0,
        medium: 0,
        low: 0,
        averageMultiplier: 1,
      };
    }

    let high = 0;
    let medium = 0;
    let low = 0;
    let multiplierTotal = 0;

    for (const quake of earthquakes) {
      const result = evaluateFaultDistance(quake.latitude, quake.longitude, philippineFaults);
      multiplierTotal += result.multiplier;

      if (result.proximity === "High") {
        high += 1;
      } else if (result.proximity === "Medium") {
        medium += 1;
      } else {
        low += 1;
      }
    }

    return {
      high,
      medium,
      low,
      averageMultiplier: multiplierTotal / earthquakes.length,
    };
  }, [earthquakes]);

  const selectedLocationFault = useMemo(
    () =>
      evaluateFaultDistance(
        selectedLocation.latitude,
        selectedLocation.longitude,
        philippineFaults,
      ),
    [selectedLocation],
  );

  const compositeFaultMultiplier =
    (faultStats.averageMultiplier + selectedLocationFault.multiplier) / 2;

  const riskBreakdown = useMemo(
    () =>
      calculateRiskScore({
        earthquakes,
        trendSlope: trendRegression.slope,
        faultMultiplier: compositeFaultMultiplier,
        rangeStartMs: startMs,
        rangeEndMs: endMs,
      }),
    [compositeFaultMultiplier, earthquakes, endMs, startMs, trendRegression.slope],
  );

  const avgMagnitude = useMemo(() => averageMagnitude(earthquakes), [earthquakes]);
  const shallowDepthRatio = useMemo(() => shallowRatio(earthquakes), [earthquakes]);

  const gutenbergInterpretation = `a=${formatDecimal(gutenberg.aValue)} and b=${formatDecimal(
    gutenberg.bValue,
  )} with R²=${formatDecimal(gutenberg.rSquared)}. A higher a-value indicates greater overall seismic activity, while a higher b-value means a larger proportion of smaller earthquakes.`;

  const trendInterpretation = `Slope m=${formatDecimal(
    trendRegression.slope,
    3,
  )} (${trendClass}). Positive slope indicates increasing event frequency over time, negative slope indicates declining frequency, and near-zero slope indicates stability.`;

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#d7efe8,_#f3f7f9_42%,_#f8fbfc)] px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
        <header className="rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-md backdrop-blur-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">
            PH Seismic Frequency & Probability Analyzer
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Historical Seismic Statistics Dashboard
          </h1>
          <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-700 sm:text-base">
            This platform applies Gutenberg-Richter frequency-magnitude analysis, Poisson probability,
            linear trend regression, and fault-line proximity scoring using historical USGS data for
            the Philippines.
          </p>
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            This application provides statistical seismic analysis based on historical data. It does
            not predict specific earthquake events.
          </p>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-md">
          <h2 className="text-lg font-semibold text-slate-900">Filters</h2>
          <p className="mt-1 text-sm text-slate-600">
            Tune data range, minimum magnitude, and geographic bounds. Click Analyze to refresh all
            models.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Start Date</span>
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">End Date</span>
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Minimum Magnitude</span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={minMagnitude}
                onChange={(event) => setMinMagnitude(Number(event.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Forecast Window (days)</span>
              <input
                type="number"
                min={1}
                max={365}
                value={forecastWindowDays}
                onChange={(event) => setForecastWindowDays(Number(event.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Min Latitude</span>
              <input
                type="number"
                step={0.1}
                value={bbox.minLatitude}
                onChange={(event) =>
                  setBbox((previous) => ({
                    ...previous,
                    minLatitude: Number(event.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Max Latitude</span>
              <input
                type="number"
                step={0.1}
                value={bbox.maxLatitude}
                onChange={(event) =>
                  setBbox((previous) => ({
                    ...previous,
                    maxLatitude: Number(event.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Min Longitude</span>
              <input
                type="number"
                step={0.1}
                value={bbox.minLongitude}
                onChange={(event) =>
                  setBbox((previous) => ({
                    ...previous,
                    minLongitude: Number(event.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="space-y-1 text-sm text-slate-700">
              <span className="font-medium">Max Longitude</span>
              <input
                type="number"
                step={0.1}
                value={bbox.maxLongitude}
                onChange={(event) =>
                  setBbox((previous) => ({
                    ...previous,
                    maxLongitude: Number(event.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none ring-teal-300 transition focus:ring"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span className="font-medium">Time Aggregation</span>
              <select
                value={interval}
                onChange={(event) => setInterval(event.target.value as "day" | "week")}
                className="rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              >
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={enableSmoothing}
                onChange={(event) => setEnableSmoothing(event.target.checked)}
              />
              <span>Apply moving average smoothing</span>
            </label>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span className="font-medium">Map Mode</span>
              <select
                value={mapMode}
                onChange={(event) => setMapMode(event.target.value as "cluster" | "heatmap")}
                className="rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              >
                <option value="cluster">Cluster Markers</option>
                <option value="heatmap">Heatmap</option>
              </select>
            </label>

            <button
              onClick={() => void fetchData()}
              className="ml-auto rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-400"
              disabled={loading}
              type="button"
            >
              {loading ? "Analyzing..." : "Analyze"}
            </button>
          </div>

          {error && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}

          <p className="mt-4 text-xs text-slate-500">
            USGS data generated: {sourceGeneratedAt ? new Date(sourceGeneratedAt).toUTCString() : "-"}
            {" | "}
            Last fetched: {fetchedAt ? new Date(fetchedAt).toUTCString() : "-"}
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Total Quakes</p>
            <p className="mt-2 text-3xl font-semibold text-slate-900">{earthquakes.length}</p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Avg Magnitude</p>
            <p className="mt-2 text-3xl font-semibold text-slate-900">{formatDecimal(avgMagnitude)}</p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">G-R b-Value</p>
            <p className="mt-2 text-3xl font-semibold text-slate-900">
              {formatDecimal(gutenberg.bValue)}
            </p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Current Trend</p>
            <p className="mt-2 text-3xl font-semibold text-slate-900">{trendClass}</p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Probability Next 7 Days</p>
            <p className="mt-2 text-3xl font-semibold text-slate-900">{formatPercentage(probability7Days)}</p>
          </article>
        </section>

        <section className="grid gap-4 xl:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-md">
            <h3 className="text-lg font-semibold text-slate-900">Time-Series Frequency & Trend</h3>
            <p className="mt-1 text-sm text-slate-600">{trendInterpretation}</p>
            <div className="mt-4 h-[320px]">
              {hasMounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d7e2e8" />
                    <XAxis dataKey="label" minTickGap={22} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="count"
                      stroke="#0b6e4f"
                      strokeWidth={2.2}
                      dot={false}
                      name="Observed Frequency"
                    />
                    {enableSmoothing && (
                      <Line
                        type="monotone"
                        dataKey="movingAverage"
                        stroke="#f4a261"
                        strokeWidth={2}
                        dot={false}
                        name="Moving Average"
                      />
                    )}
                    <Line
                      type="linear"
                      dataKey="trendLine"
                      stroke="#3d405b"
                      strokeDasharray="5 5"
                      strokeWidth={2}
                      dot={false}
                      name="Regression Trend"
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
                  Preparing chart...
                </div>
              )}
            </div>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-md">
            <h3 className="text-lg font-semibold text-slate-900">Gutenberg-Richter Log Plot</h3>
            <p className="mt-1 text-sm text-slate-600">{gutenbergInterpretation}</p>
            <div className="mt-4 h-[320px]">
              {hasMounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={gutenberg.points}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d7e2e8" />
                    <XAxis dataKey="magnitude" type="number" domain={["dataMin", "dataMax"]} />
                    <YAxis dataKey="logCumulative" />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="logCumulative"
                      stroke="#1d3557"
                      strokeWidth={2.2}
                      dot
                      name="log10(N>=M)"
                    />
                    <Line
                      type="linear"
                      dataKey="fittedLog"
                      stroke="#e63946"
                      strokeDasharray="5 5"
                      strokeWidth={2}
                      dot={false}
                      name="Fitted Regression"
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
                  Preparing chart...
                </div>
              )}
            </div>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-md xl:col-span-2">
            <h3 className="text-lg font-semibold text-slate-900">Magnitude Distribution Histogram</h3>
            <div className="mt-4 h-[290px]">
              {hasMounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={histogramData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d7e2e8" />
                    <XAxis dataKey="bin" minTickGap={12} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#118ab2" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
                  Preparing chart...
                </div>
              )}
            </div>
          </article>
        </section>

        <section className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
          <article>
            <h3 className="mb-2 text-lg font-semibold text-slate-900">
              Earthquake Map (clusters/heatmap + fault overlay)
            </h3>
            <p className="mb-3 text-sm text-slate-600">
              Click the map to set a location for nearest-fault scoring.
            </p>
            <SeismicMap
              earthquakes={earthquakes}
              faultLines={philippineFaults}
              mode={mapMode}
              selectedLocation={selectedLocation}
              onLocationChange={setSelectedLocation}
            />
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-md">
            <h3 className="text-lg font-semibold text-slate-900">Poisson Probability & Risk Score</h3>
            <p className="mt-2 text-sm text-slate-700">
              Probability of at least one earthquake in next {clampForecastDays(forecastWindowDays)}
              day(s):
              <span className="ml-1 font-semibold text-slate-900">
                {formatPercentage(probabilityWindow)}
              </span>
            </p>
            <p className="mt-2 text-xs text-amber-800">
              Probability values represent statistical likelihood from historical rates and do not
              indicate deterministic event prediction.
            </p>

            <div className="mt-5 space-y-3 text-sm text-slate-700">
              <p>
                Selected location: {selectedLocation.latitude.toFixed(3)},{" "}
                {selectedLocation.longitude.toFixed(3)}
              </p>
              <p>
                Nearest fault distance: {formatDecimal(selectedLocationFault.distanceKm)} km (
                {selectedLocationFault.proximity}, multiplier x
                {formatDecimal(selectedLocationFault.multiplier, 1)})
              </p>
              <p>
                Event proximity split: High {faultStats.high} | Medium {faultStats.medium} | Low{" "}
                {faultStats.low}
              </p>
              <p>
                Shallow depth ratio (&lt;70 km): {formatPercentage(shallowDepthRatio)}
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Composite Risk Score</p>
              <p className={`mt-1 text-4xl font-semibold ${classColor(riskBreakdown.classification)}`}>
                {formatDecimal(riskBreakdown.finalScore)}
              </p>
              <p className={`mt-1 text-base font-semibold ${classColor(riskBreakdown.classification)}`}>
                {riskBreakdown.classification}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                <p>Frequency: {formatDecimal(riskBreakdown.frequencyScore)}</p>
                <p>Magnitude: {formatDecimal(riskBreakdown.magnitudeScore)}</p>
                <p>Shallow: {formatDecimal(riskBreakdown.shallowScore)}</p>
                <p>Trend: {formatDecimal(riskBreakdown.trendScore)}</p>
                <p>Base: {formatDecimal(riskBreakdown.weightedBase)}</p>
                <p>Fault Multiplier: x{formatDecimal(riskBreakdown.faultMultiplier, 2)}</p>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Classification scale: 0-3 Low, 3-6 Moderate, 6-8 Elevated, 8+ High.
              </p>
            </div>
          </article>
        </section>
      </div>
    </div>
  );
}

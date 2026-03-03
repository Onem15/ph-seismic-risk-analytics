# PH Seismic Frequency & Probability Analyzer

Production-ready Next.js dashboard for statistical seismic analysis in the Philippines using historical USGS earthquake data.

## Scientific Scope

This system computes statistical patterns. It does **not** perform deterministic earthquake prediction.

Required disclaimer shown in UI:

> "This application provides statistical seismic analysis based on historical data. It does not predict specific earthquake events."

## Features

- USGS GeoJSON ingestion through backend API route with query-based caching
- Filter controls:
  - Date range
  - Minimum magnitude
  - Geographic bounding box (Philippines defaults)
- Gutenberg-Richter frequency-magnitude model:
  - Magnitude binning
  - Cumulative frequency distribution
  - Manual linear regression for `log10(N) = a - bM`
  - Outputs: a-value, b-value, R-squared
- Trend forecasting:
  - Daily/weekly aggregation
  - Optional moving average smoothing
  - Linear regression slope + trend classification
- Poisson model:
  - `P = 1 - e^(-lambda * t)`
  - User-defined forecast window
- Fault proximity scoring:
  - Philippine fault line JSON dataset
  - Nearest line distance via Haversine-compatible planar segment distance
  - Proximity classes and multipliers
- Composite risk scoring:
  - Frequency, magnitude, shallow depth ratio, trend factor
  - Fault proximity multiplier
  - Classification: Low / Moderate / Elevated / High
- Visualizations:
  - KPI cards
  - Time-series trend chart
  - Gutenberg-Richter log plot + fitted line
  - Magnitude histogram
  - Interactive Leaflet map with:
    - Cluster marker mode
    - Heatmap mode
    - Fault-line overlay
    - Click-to-select location for fault scoring

## Tech Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- Recharts
- Leaflet + React Leaflet + leaflet.heat

## Project Structure

- `src/app/api/earthquakes/route.ts` - USGS fetch + cache + response mapping
- `src/components/SeismicDashboard.tsx` - main dashboard UI and analytics wiring
- `src/components/SeismicMap.tsx` - map modes and fault overlays
- `src/data/philippineFaults.json` - Philippine fault-line dataset
- `src/utils/gutenbergRichter.ts`
- `src/utils/poisson.ts`
- `src/utils/regression.ts`
- `src/utils/faultDistance.ts`
- `src/utils/riskModel.ts`

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Production Checks

```bash
npm run lint
npm run build
```

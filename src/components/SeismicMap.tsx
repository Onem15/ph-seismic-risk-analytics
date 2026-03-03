"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import "leaflet.heat";

import { EarthquakePoint } from "@/types/seismic";
import { FaultGeoJSON } from "@/utils/faultDistance";

interface SeismicMapProps {
  earthquakes: EarthquakePoint[];
  faultLines: FaultGeoJSON;
  mode: "cluster" | "heatmap";
  selectedLocation: { latitude: number; longitude: number };
  onLocationChange: (location: { latitude: number; longitude: number }) => void;
}

interface ClusterPoint {
  latitude: number;
  longitude: number;
  count: number;
  maxMagnitude: number;
}

function buildClusters(points: EarthquakePoint[], cellSizeDeg: number): ClusterPoint[] {
  const buckets = new Map<string, ClusterPoint>();

  for (const point of points) {
    const latBucket = Math.floor(point.latitude / cellSizeDeg);
    const lonBucket = Math.floor(point.longitude / cellSizeDeg);
    const key = `${latBucket}:${lonBucket}`;

    const existing = buckets.get(key);

    if (!existing) {
      buckets.set(key, {
        latitude: point.latitude,
        longitude: point.longitude,
        count: 1,
        maxMagnitude: point.magnitude,
      });
      continue;
    }

    const nextCount = existing.count + 1;
    existing.latitude = (existing.latitude * existing.count + point.latitude) / nextCount;
    existing.longitude = (existing.longitude * existing.count + point.longitude) / nextCount;
    existing.count = nextCount;
    existing.maxMagnitude = Math.max(existing.maxMagnitude, point.magnitude);
  }

  return [...buckets.values()];
}

function HeatmapLayer({ points }: { points: [number, number, number][] }) {
  const map = useMap();

  useEffect(() => {
    const layer = L.heatLayer(points, {
      radius: 26,
      blur: 20,
      minOpacity: 0.35,
      maxZoom: 10,
      gradient: {
        0.2: "#1f9d8f",
        0.5: "#f6c85f",
        0.8: "#f08a5d",
        1.0: "#b93f3f",
      },
    });

    layer.addTo(map);

    return () => {
      map.removeLayer(layer);
    };
  }, [map, points]);

  return null;
}

function MapInteraction({
  onZoomChange,
  onMapClick,
}: {
  onZoomChange: (zoom: number) => void;
  onMapClick: (lat: number, lon: number) => void;
}) {
  useMapEvents({
    zoomend(event) {
      onZoomChange(event.target.getZoom());
    },
    click(event) {
      onMapClick(event.latlng.lat, event.latlng.lng);
    },
  });

  return null;
}

function RecenterOnData({ center }: { center: [number, number] }) {
  const map = useMap();

  useEffect(() => {
    map.setView(center, map.getZoom());
  }, [center, map]);

  return null;
}

function clusterCellSizeForZoom(zoom: number): number {
  if (zoom >= 9) {
    return 0.12;
  }

  if (zoom >= 7) {
    return 0.22;
  }

  return 0.35;
}

export default function SeismicMap({
  earthquakes,
  faultLines,
  mode,
  selectedLocation,
  onLocationChange,
}: SeismicMapProps) {
  const [zoom, setZoom] = useState(6);

  const clusters = useMemo(() => {
    return buildClusters(earthquakes, clusterCellSizeForZoom(zoom));
  }, [earthquakes, zoom]);

  const heatmapPoints = useMemo<[number, number, number][]>(
    () => earthquakes.map((quake) => [quake.latitude, quake.longitude, Math.max(0.4, quake.magnitude / 7)]),
    [earthquakes],
  );

  const center = useMemo<[number, number]>(() => {
    if (earthquakes.length === 0) {
      return [12.88, 122.45];
    }

    const avgLat = earthquakes.reduce((sum, quake) => sum + quake.latitude, 0) / earthquakes.length;
    const avgLon = earthquakes.reduce((sum, quake) => sum + quake.longitude, 0) / earthquakes.length;
    return [avgLat, avgLon];
  }, [earthquakes]);

  return (
    <div className="h-[560px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md">
      <MapContainer center={center} zoom={6} scrollWheelZoom className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <RecenterOnData center={center} />

        <MapInteraction
          onZoomChange={setZoom}
          onMapClick={(latitude, longitude) => onLocationChange({ latitude, longitude })}
        />

        <GeoJSON
          data={faultLines}
          style={{
            color: "#d62828",
            weight: 2,
            opacity: 0.85,
            dashArray: "4, 6",
          }}
        />

        {mode === "cluster" &&
          clusters.map((cluster) => {
            const radius = Math.min(20, 6 + Math.sqrt(cluster.count) * 1.8);

            return (
              <CircleMarker
                key={`${cluster.latitude}-${cluster.longitude}-${cluster.count}`}
                center={[cluster.latitude, cluster.longitude]}
                radius={radius}
                pathOptions={{
                  color: "#2f4858",
                  fillColor: "#33658a",
                  fillOpacity: 0.65,
                }}
              >
                <Popup>
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">Cluster Summary</p>
                    <p>Events: {cluster.count}</p>
                    <p>Max Magnitude: {cluster.maxMagnitude.toFixed(1)}</p>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}

        {mode === "heatmap" && heatmapPoints.length > 0 && <HeatmapLayer points={heatmapPoints} />}

        <CircleMarker
          center={[selectedLocation.latitude, selectedLocation.longitude]}
          radius={8}
          pathOptions={{
            color: "#0b6e4f",
            fillColor: "#0f9d58",
            fillOpacity: 0.9,
            weight: 2,
          }}
        >
          <Popup>
            Selected Location
            <br />
            {selectedLocation.latitude.toFixed(3)}, {selectedLocation.longitude.toFixed(3)}
          </Popup>
        </CircleMarker>
      </MapContainer>
    </div>
  );
}

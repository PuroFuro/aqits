"use client";

import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import mqtt from 'mqtt';
import type React from 'react';
import L from 'leaflet';

type QualityColor = 'green' | 'yellow' | 'red' | 'blue' | 'black';

type LocationInfo = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  quality: QualityColor;
};

type Measurement = {
  locationId: string;
  name: string;
  lat: number;
  lng: number;
  quality: QualityColor;
  aqi: number;
  pm25: number;
  co: number;
  no2: number;
  temperature: number;
  humidity: number;
  trend: number;
  ts: number;
};

const LOCATIONS: LocationInfo[] = [
  { id: 'main-its', name: 'Main ITS', lat: -7.2825, lng: 112.7942, quality: 'green' },
  { id: 'gerbang-elektro', name: 'Gerbang Elektro', lat: -7.290356, lng: 112.792146, quality: 'yellow' },
  { id: 'bundaran-its', name: 'Bundaran ITS', lat: -7.27934, lng: 112.79064, quality: 'red' },
];

function colorForQuality(q: QualityColor) {
  return q;
}

function classifyPm25(pm25: number): QualityColor {
  if (pm25 <= 15.4) return 'green';
  if (pm25 <= 55.4) return 'blue';
  if (pm25 <= 150.4) return 'yellow';
  if (pm25 <= 250.4) return 'red';
  return 'black';
}

function FixMapSize() {
  const map = useMap();

  useEffect(() => {
    setTimeout(() => {
      map.invalidateSize();
    }, 300);
  }, [map]);

  return null;
}

const LEGEND = [
  { range: "0 – 15,4", color: "green", label: "Baik" },
  { range: "15,5 – 55,4", color: "#3b82f6", label: "Sedang" }, // blue
  { range: "55,5 – 150,4", color: "yellow", label: "Tidak Sehat" },
  { range: "150,5 – 250,4", color: "red", label: "Sangat Tidak Sehat" },
  { range: "> 250,4", color: "#111111", label: "Berbahaya" }, // black
];

function DesktopLegend() {
  return (
    <div className="hidden md:block absolute top-3 left-20 z-[1000] rounded-md border border-black/10 bg-white/90 backdrop-blur p-3 shadow text-black">
      <div className="font-semibold mb-2">Kualitas Udara (PM2.5)</div>
      <div className="space-y-1 text-sm">
        {LEGEND.map((item) => (
          <div key={item.range} className="flex items-center gap-2">
            <span
              style={{ background: item.color, width: 14, height: 14, borderRadius: 2, display: "inline-block", border: "1px solid rgba(0,0,0,0.2)" }}
            />
            <span>{item.range}</span>
            <span className="text-black/70">— {item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}


function MobileLegend() {
  const SHEET_HEIGHT = 280; // px
  const HANDLE_HEIGHT = 36; // px
  const MAX_TRANSLATE = SHEET_HEIGHT - HANDLE_HEIGHT; // collapsed offset
  const [translate, setTranslate] = useState<number>(MAX_TRANSLATE);
  const startY = useRef<number | null>(null);
  const startTranslate = useRef<number>(0);
  const dragging = useRef<boolean>(false);

  const clamp = (v: number) => Math.max(0, Math.min(MAX_TRANSLATE, v));

  const onPointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    dragging.current = true;
    startY.current = e.clientY;
    startTranslate.current = translate;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (!dragging.current || startY.current === null) return;
    const dy = e.clientY - startY.current;
    setTranslate(clamp(startTranslate.current + dy));
  };

  const onPointerUp: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (!dragging.current) return;
    dragging.current = false;
    const snap = translate < MAX_TRANSLATE / 2 ? 0 : MAX_TRANSLATE;
    setTranslate(snap);
  };

  const toggle = () => {
    setTranslate((t) => (t === 0 ? MAX_TRANSLATE : 0));
  };

  return (
    <div className="md:hidden fixed inset-x-0 bottom-0 z-[1000]" style={{ pointerEvents: "auto" }}>
      <div
        className="mx-3 rounded-t-lg border border-black/10 bg-white/95 backdrop-blur shadow-lg text-black"
        style={{
          height: SHEET_HEIGHT,
          transform: `translateY(${translate}px)`,
          transition: dragging.current ? "none" : "transform 180ms ease",
          touchAction: "none",
        }}
      >
        <div
          className="flex items-center justify-center select-none cursor-grab"
          style={{ height: HANDLE_HEIGHT }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onClick={toggle}
        >
          <div className="w-10 h-1.5 rounded-full bg-black/30" />
          <span className="ml-2 text-xl leading-none"></span>
        </div>

        <div className="px-4 pb-4 overflow-auto" style={{ maxHeight: SHEET_HEIGHT - HANDLE_HEIGHT }}>
          <div className="font-semibold mb-2">Kualitas Udara (PM2.5)</div>
          <div className="space-y-2 text-sm">
            {LEGEND.map((item) => (
              <div key={item.range} className="flex items-center gap-3">
                <span
                  style={{ background: item.color, width: 18, height: 18, borderRadius: 3, display: "inline-block", border: "1px solid rgba(0,0,0,0.2)" }}
                />
                <div className="flex-1 flex justify-between">
                  <span>{item.range}</span>
                  <span className="text-black/70">{item.label}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AirQualityMap() {
  const bounds = useMemo(() => {
    const radiusMeters = 1000;
    const lat = LOCATIONS[0].lat;
    const lng = LOCATIONS[0].lng;
    const latRad = (lat * Math.PI) / 180;

    const degPerKmLat = 1 / 110.574; 
    const degPerKmLng = 1 / (111.320 * Math.cos(latRad));

    const dLat = (radiusMeters / 1000) * degPerKmLat;
    const dLng = (radiusMeters / 1000) * degPerKmLng;

    const southWest = L.latLng(lat - dLat, lng - dLng);
    const northEast = L.latLng(lat + dLat, lng + dLng);
    return L.latLngBounds(southWest, northEast);
  }, []);

  const [measurements, setMeasurements] = useState<Record<string, Measurement>>({});
  const [history, setHistory] = useState<Record<string, Array<{ ts: number; pm25: number }>>>({});
  const esRef = useRef<EventSource | null>(null);
  const [selected, setSelected] = useState<LocationInfo | null>(null);

  useEffect(() => {
    const brokerUrl =
      process.env.NEXT_PUBLIC_MQTT_URL ||
      "wss://5505b4c10bd84f149fa523af0a274d2a.s1.eu.hivemq.cloud:8884/mqtt";
    const username = process.env.NEXT_PUBLIC_MQTT_USERNAME || "puro1";
    const password = process.env.NEXT_PUBLIC_MQTT_PASSWORD || "PuroFuro1";
    const topic = process.env.NEXT_PUBLIC_MQTT_TOPIC || "aqits/measurements";

    const client = mqtt.connect(brokerUrl, { username, password });

    client.on("connect", () => {
      console.log("🐉 Connected to MQTT broker");
      client.subscribe(topic);
    });

    client.on("message", (_, msg) => {
      try {
        const m = JSON.parse(msg.toString());
        setMeasurements((prev) => ({ ...prev, [m.locationId]: m }));
        setHistory((prev) => {
          const arr = prev[m.locationId] ? [...prev[m.locationId]] : [];
          arr.push({ ts: m.ts, pm25: m.pm25 });
          while (arr.length > 120) arr.shift();
          return { ...prev, [m.locationId]: arr };
        });
      } catch (err) {
        console.error("Bad MQTT message:", err);
      }
    });

    return () => {
      client.end(true);
    };
  }, []);


  return (
    <div className="relative h-full w-full">
      {/* Desktop legend (top-left) */}
      <DesktopLegend />
      {/* Mobile legend (bottom sheet) */}
      <MobileLegend />

      <MapContainer
        center={[LOCATIONS[0].lat, LOCATIONS[0].lng]}
        zoom={16}
        minZoom={14}
        maxBounds={bounds}
        maxBoundsViscosity={1.0}
        style={{ height: "100%", width: "100%" }}
      >
        <FixMapSize />

        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <LiveMarkers measurements={measurements} onSelect={(loc) => setSelected(loc)} />
      </MapContainer>

      {/* Hazard alert legend */}
      <HazardAlert latest={measurements} />

      {/* Trend panel overlay */}
      <TrendPanel
        selected={selected}
        onClose={() => setSelected(null)}
        history={history}
        latest={measurements}
      />
    </div>
  );
}

function LiveMarkers({ measurements, onSelect }: { measurements: Record<string, Measurement>; onSelect: (loc: LocationInfo) => void }) {
  return (
    <>
      {LOCATIONS.map((loc) => {
        const m = measurements[loc.id];
        const color = colorForQuality(loc.quality);
        return (
          <CircleMarker
            key={loc.id}
            center={[loc.lat, loc.lng]}
            radius={20}
            pathOptions={{ color, fillColor: color, fillOpacity: 0.6 }}
            eventHandlers={{ click: () => onSelect(loc) }}
          >
            <Popup>
              <b>{loc.name}</b>
              <br />
              {m ? (
                <div style={{ lineHeight: 1.2 }}>
                  AQI: {m.aqi} {m.trend > 0 ? '↗' : m.trend < 0 ? '↘' : '→'}
                  <br />
                  PM2.5: {m.pm25} µg/m³
                  <br />
                  CO: {m.co} ppm
                  <br />
                  NO₂: {m.no2} ppb
                  <br />
                  Suhu: {m.temperature} °C
                  <br />
                  Kelembapan: {m.humidity}%
                  <br />
                  Terakhir: {m.ts ? new Date(m.ts).toLocaleTimeString() : '-'}
                </div>
              ) : (
                <span>Menunggu data…</span>
              )}
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
}

// ================= Trend Panel =================
function TrendPanel({ selected, onClose, history, latest }: {
  selected: LocationInfo | null;
  onClose: () => void;
  history: Record<string, Array<{ ts: number; pm25: number }>>;
  latest: Record<string, Measurement>;
}) {
  const isOpen = !!selected;
  if (!selected) return null;

  const series = history[selected.id] || [];
  const last = latest[selected.id];
  const color = colorForQuality(selected.quality);

  return (
    <>
      {/* Backdrop for mobile */}
      <div
        className={`fixed inset-0 z-[1100] md:hidden transition-opacity duration-200 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        style={{ background: 'rgba(0,0,0,0.25)' }}
        onClick={onClose}
      />

      {/* Desktop slide-in from left, offset to avoid zoom controls and align with legend */}
      <div
        className={`hidden md:block fixed top-4 bottom-4 z-[1200] transition-transform duration-300`}
        style={{ transform: isOpen ? 'translateX(0)' : 'translateX(-120%)', left: '5rem' /* left-20 */ }}
      >
        <TrendCard title={`TREN ${selected.name.toUpperCase()}`} color={color} series={series} last={last} onClose={onClose} />
      </div>

      {/* Mobile bottom sheet pop up */}
      <div
        className={`md:hidden fixed inset-x-0 bottom-0 z-[1200] transition-transform duration-300`}
        style={{ transform: isOpen ? 'translateY(0%)' : 'translateY(105%)' }}
      >
        <div className="px-3 pb-3">
          <TrendCard title={`TREN ${selected.name.toUpperCase()}`} color={color} series={series} last={last} onClose={onClose} />
        </div>
      </div>
    </>
  );
}

// ================= Hazard Alert =================
function HazardAlert({ latest }: { latest: Record<string, Measurement> }) {
  // Build list of locations with PM2.5 in red/black band
  const dangerItems = LOCATIONS
    .map((loc) => {
      const m = latest[loc.id];
      if (!m) return null;
      const band = classifyPm25(m.pm25);
      const isDanger = band === 'red' || band === 'black';
      return isDanger ? { id: loc.id, name: loc.name, band, pm25: m.pm25 } : null;
    })
    .filter(Boolean) as Array<{ id: string; name: string; band: QualityColor; pm25: number }>;

  if (dangerItems.length === 0) return null;

  return (
    <div className="absolute top-3 right-3 z-[1300] max-w-[90vw]">
      <div className="rounded-md border border-red-300 bg-white/95 backdrop-blur px-4 py-3 shadow-md text-black">
        <div className="flex items-center gap-2 mb-1">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
          <span className="font-semibold">Peringatan Kualitas Udara Buruk</span>
        </div>
        <div className="text-sm text-black/80">
          Lokasi berbahaya:
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            {dangerItems.map((d) => (
              <li key={d.id}>
                {d.name} — PM2.5: {d.pm25.toFixed(1)} µg/m³ ({d.band.toUpperCase()})
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function TrendCard({ title, color, series, last, onClose }: {
  title: string;
  color: string;
  series: Array<{ ts: number; pm25: number }>;
  last?: Measurement;
  onClose: () => void;
}) {
  // Chart dimensions (logical). SVG uses viewBox and scales to container width.
  const width = 520;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 32 };

  // PM2.5 bands per spec (ordered low->high)
  const ALL_BANDS: Array<{ key: QualityColor; min: number; max: number; fill: string }> = [
    { key: 'green',  min: 0.0,   max: 15.4,  fill: 'rgba(16,185,129,0.15)' },
    { key: 'blue',   min: 15.5,  max: 55.4,  fill: 'rgba(59,130,246,0.12)' },
    { key: 'yellow', min: 55.5,  max: 150.4, fill: 'rgba(234,179,8,0.15)' },
    { key: 'red',    min: 150.5, max: 250.4, fill: 'rgba(239,68,68,0.12)' },
  ];

  // Determine which bands to show based on the selected location's color
  const currentIdx = Math.max(0, ALL_BANDS.findIndex(b => b.key === (color as QualityColor)));
  const indices = [currentIdx - 1, currentIdx, currentIdx + 1].filter(i => i >= 0 && i < ALL_BANDS.length);
  const bands = indices.map(i => ALL_BANDS[i]);
  const yMin = bands[0].min;
  const yMax = bands[bands.length - 1].max;

  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const points = series.map((p, i) => ({
    x: series.length <= 1 ? 0 : (i / (Math.max(series.length - 1, 1))) * plotW,
    y: plotH - ((p.pm25 - yMin) / (yMax - yMin)) * plotH,
    ts: p.ts,
    v: p.pm25,
  }));

  const pathD = points.reduce((d, pt, i) => {
    const cmd = `${i === 0 ? 'M' : 'L'} ${padding.left + pt.x},${padding.top + pt.y}`;
    return d + (i === 0 ? cmd : ' ' + cmd);
  }, '');

  // x-axis labels: 6 ticks evenly spaced
  const tickCount = 6;
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const idx = Math.round((i / (tickCount - 1)) * Math.max(series.length - 1, 0));
    const pt = series[idx];
    const label = pt ? new Date(pt.ts).toLocaleTimeString() : '';
    const x = padding.left + (points[idx]?.x ?? 0);
    return { x, label };
  });

  return (
    <div className="rounded-xl border border-black/10 bg-white shadow-xl w-[560px] max-w-[95vw] text-black">
      {/* Title bar */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <div className="font-semibold text-lg">{title}</div>
        <div className="flex items-center gap-2">
          <span className="inline-block w-3.5 h-3.5 rounded-full" style={{ background: color }} />
          <button aria-label="Close" onClick={onClose} className="w-6 h-6 grid place-items-center rounded hover:bg-black/5">✕</button>
        </div>
      </div>

      {/* Chart area */}
      <div className="px-4">
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="auto" className="block">
          {/* Bands */}
          {bands.map((b, i) => {
            const y1 = padding.top + (plotH - ((b.max - yMin) / (yMax - yMin)) * plotH);
            const y2 = padding.top + (plotH - ((b.min - yMin) / (yMax - yMin)) * plotH);
            return (
              <rect key={i} x={padding.left} y={y1} width={plotW} height={Math.max(0, y2 - y1)} fill={b.fill} />
            );
          })}
          {/* Border for chart area */}
          <rect x={padding.left} y={padding.top} width={plotW} height={plotH} fill="none" stroke="#1f2937" strokeWidth={1.5} />
          {/* Path */}
          {points.length > 0 && (
            <path d={pathD} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          )}
          {/* X ticks */}
          {ticks.map((t, i) => (
            <text key={i} x={t.x} y={padding.top + plotH + 16} textAnchor="middle" fontSize={10} fill="#374151">
              {t.label}
            </text>
          ))}
          {/* Y labels (only boundaries within the shown bands) */}
          {[bands[0].min, ...bands.map(b=>b.max)].map((v, i) => {
            const y = padding.top + (plotH - ((v - yMin) / (yMax - yMin)) * plotH);
            return (
              <g key={i}>
                <line x1={padding.left - 6} x2={padding.left} y1={y} y2={y} stroke="#6b7280" />
                <text x={padding.left - 8} y={y + 3} fontSize={10} fill="#374151" textAnchor="end">{v}</text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Metrics footer */}
      <div className="grid grid-cols-2 gap-4 px-6 pb-4">
        <ul className="text-sm list-disc pl-5 space-y-1">
          <li>AQI: {last ? last.aqi : '-'}</li>
          <li>PM2.5: {last ? last.pm25 : '-'} µg/m³</li>
          <li>CO: {last ? last.co : '-'} ppm</li>
          <li>NO₂: {last ? last.no2 : '-' } ppb</li>
        </ul>
        <ul className="text-sm list-disc pl-5 space-y-1">
          <li>Suhu: {last ? last.temperature : '-'} °C</li>
          <li>Kelembapan: {last ? last.humidity : '-'}%</li>
          <li>Terakhir: {last ? new Date(last.ts).toLocaleTimeString() : '-'}</li>
        </ul>
      </div>
    </div>
  );
}

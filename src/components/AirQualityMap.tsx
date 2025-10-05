"use client";

import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import { useEffect, useMemo } from 'react';
import L from 'leaflet';

const itsLocation = {
  lat: -7.2825,
  lng: 112.7942,
  pm25: 17,
};

function getColor(pm25: number) {
  // Per spec:
  // 0 - 15.4 = Green (Baik)
  // 15.5 - 55.4 = Blue (Sedang)
  // 55.5 - 150.4 = Yellow (Tidak Sehat)
  // 150.5 - 250.4 = Red (Sangat Tidak Sehat)
  // > 250.4 = Black (Berbahaya)
  if (pm25 <= 15.4) return "green";
  if (pm25 <= 55.4) return "blue";
  if (pm25 <= 150.4) return "yellow";
  if (pm25 <= 250.4) return "red";
  return "black";
}

// Helper component to trigger invalidateSize safely
function FixMapSize() {
  const map = useMap();

  useEffect(() => {
    setTimeout(() => {
      map.invalidateSize();
    }, 300);
  }, [map]);

  return null;
}

// Simple legend data shared by desktop and mobile UIs
const LEGEND = [
  { range: "0 – 15,4", color: "green", label: "Baik" },
  { range: "15,5 – 55,4", color: "#3b82f6", label: "Sedang" }, // blue
  { range: "55,5 – 150,4", color: "yellow", label: "Tidak Sehat" },
  { range: "150,5 – 250,4", color: "red", label: "Sangat Tidak Sehat" },
  { range: "> 250,4", color: "#111111", label: "Berbahaya" }, // black
];

function DesktopLegend() {
  return (
    <div className="hidden md:block absolute top-3 left-3 z-[1000] rounded-md border border-black/10 bg-white/90 backdrop-blur p-3 shadow text-black">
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

import React, { useRef, useState } from "react";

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
    // Snap to open/closed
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
  // Compute 1km bounds around ITS without requiring a map instance
  const bounds = useMemo(() => {
    const radiusMeters = 1000;
    const lat = itsLocation.lat;
    const lng = itsLocation.lng;
    const latRad = (lat * Math.PI) / 180;

    // Approximate degrees per km
    const degPerKmLat = 1 / 110.574; // ~ km per degree latitude
    const degPerKmLng = 1 / (111.320 * Math.cos(latRad));

    const dLat = (radiusMeters / 1000) * degPerKmLat;
    const dLng = (radiusMeters / 1000) * degPerKmLng;

    const southWest = L.latLng(lat - dLat, lng - dLng);
    const northEast = L.latLng(lat + dLat, lng + dLng);
    return L.latLngBounds(southWest, northEast);
  }, []);

  return (
    <div className="relative h-full w-full">
      {/* Desktop legend (top-left) */}
      <DesktopLegend />
      {/* Mobile legend (bottom sheet) */}
      <MobileLegend />

      <MapContainer
        center={[itsLocation.lat, itsLocation.lng]}
        zoom={16}
        minZoom={14}
        maxBounds={bounds}
        maxBoundsViscosity={1.0}
        style={{ height: "100%", width: "100%" }}
      >
        <FixMapSize />

        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

        <CircleMarker
          center={[itsLocation.lat, itsLocation.lng]}
          radius={20}
          pathOptions={{
            color: getColor(itsLocation.pm25),
            fillColor: getColor(itsLocation.pm25),
            fillOpacity: 0.6,
          }}
        >
          <Popup>
            <b>Institut Teknologi Sepuluh Nopember</b>
            <br />
            PM2.5: {itsLocation.pm25}
          </Popup>
        </CircleMarker>
      </MapContainer>
    </div>
  );
}

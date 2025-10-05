"use client";

import dynamic from "next/dynamic";

// Lazy-load our map wrapper only on the client to avoid SSR/hydration issues
const AirQualityMap = dynamic(
  () => import("@/components/AirQualityMap"),
  { ssr: false }
);

export default function Home() {
  return (
    <div style={{ height: "100vh", width: "100vw" }}>
      <AirQualityMap />
    </div>
  );
}

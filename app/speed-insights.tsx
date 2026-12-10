"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";
import { useSyncExternalStore } from "react";

const publicOrigin = "https://toiles.gaby.dev";

function subscribe() {
  return () => {};
}

export function ToilesSpeedInsights() {
  const isPublicOrigin = useSyncExternalStore(
    subscribe,
    () => window.location.origin === publicOrigin,
    () => false,
  );
  if (!isPublicOrigin) return null;

  return (
    <SpeedInsights
      sampleRate={0.25}
      beforeSend={(event) => {
        const url = new URL(event.url, publicOrigin);
        return url.origin === publicOrigin ? { ...event, url: `${url.origin}${url.pathname}` } : null;
      }}
    />
  );
}

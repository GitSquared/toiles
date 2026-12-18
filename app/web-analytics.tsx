"use client";

import { Analytics } from "@vercel/analytics/next";
import { useSyncExternalStore } from "react";
import { WEB_ANALYTICS_ORIGIN, webAnalyticsBeforeSend } from "../lib/web-analytics";

function subscribe() {
  return () => {};
}

export function ToilesWebAnalytics() {
  const isPublicOrigin = useSyncExternalStore(
    subscribe,
    () => window.location.origin === WEB_ANALYTICS_ORIGIN,
    () => false,
  );
  return isPublicOrigin ? <Analytics beforeSend={webAnalyticsBeforeSend} /> : null;
}

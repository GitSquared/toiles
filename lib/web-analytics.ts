import type { BeforeSendEvent } from "@vercel/analytics/next";

export const WEB_ANALYTICS_ORIGIN = "https://toiles.gaby.dev";

export function webAnalyticsBeforeSend(event: BeforeSendEvent) {
  if (event.type !== "pageview") return null;
  try {
    const url = new URL(event.url, WEB_ANALYTICS_ORIGIN);
    if (url.origin !== WEB_ANALYTICS_ORIGIN) return null;
    return { type: "pageview" as const, url: `${url.origin}${url.pathname}` };
  } catch {
    return null;
  }
}

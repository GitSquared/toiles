import assert from "node:assert/strict";
import { test } from "node:test";
import { webAnalyticsBeforeSend } from "./web-analytics";

test("website pageviews keep only the production origin and path", () => {
  assert.deepEqual(webAnalyticsBeforeSend({
    type: "pageview",
    url: "https://toiles.gaby.dev/paintings/nga-199285?token=sample#detail",
  }), { type: "pageview", url: "https://toiles.gaby.dev/paintings/nga-199285" });
  assert.deepEqual(webAnalyticsBeforeSend({ type: "pageview", url: "/collection?source=nga#grid" }),
    { type: "pageview", url: "https://toiles.gaby.dev/collection" });
});

test("preview, local, malformed and custom analytics events are discarded", () => {
  for (const url of ["https://preview.vercel.app/", "http://localhost:3000/", "http://[", "//toiles.gaby.dev.example.com/"]) {
    assert.equal(webAnalyticsBeforeSend({ type: "pageview", url }), null);
  }
  assert.equal(webAnalyticsBeforeSend({ type: "event", url: "https://toiles.gaby.dev/" }), null);
});

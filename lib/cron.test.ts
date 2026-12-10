import assert from "node:assert/strict";
import { test } from "node:test";
import { FatalError } from "workflow";
import { collectPaintings } from "../workflows/collect-paintings";
import { compareCuratorsForDay } from "../workflows/compare-curators";
import { proposePaintings } from "../workflows/propose-paintings";
import { GET, POST } from "../app/api/cron/paintings/route";
import { planPaintingOperation } from "./painting-cron";

test("the painting route requires the existing secret and won't start without Blob", async (t) => {
  const keys = ["CRON_SECRET", "BLOB_READ_WRITE_TOKEN", "AI_GATEWAY_API_KEY", "VERCEL"] as const;
  const previous = keys.map((key) => process.env[key]);
  t.after(() => keys.forEach((key, index) => {
    const value = previous[index];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }));
  function request(authorization?: string) {
    return new Request("https://test.invalid/api/cron/paintings", {
      headers: authorization ? { authorization } : {},
    });
  }
  delete process.env.CRON_SECRET;
  assert.equal((await GET(request())).status, 404);
  process.env.CRON_SECRET = "test-cron";
  assert.equal((await GET(request("Bearer test-cr0n"))).status, 401);
  delete process.env.BLOB_READ_WRITE_TOKEN;
  assert.equal((await GET(request("Bearer test-cron"))).status, 503);

  process.env.BLOB_READ_WRITE_TOKEN = "dummy-token";
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL;
  assert.equal((await GET(request("Bearer test-cron"))).status, 503);
  for (const body of [
    { task: "propose" },
    { task: "compare" },
    { seed: ["cma-141639"], approvedImages: {
      "cma-141639": "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg",
    } },
  ]) {
    const response = await POST(new Request("https://test.invalid/api/cron/paintings", {
      method: "POST",
      headers: { authorization: "Bearer test-cron", "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
    assert.equal(response.status, 503, JSON.stringify(body));
    assert.match(await response.text(), /model access/);
  }
  for (const body of [
    { task: "porpose" }, { task: null }, { task: "publish", seed: ["cma-141639"] },
    { retry: true }, {}, { task: "propose", day: "2026-02-29" },
    { seed: ["cma-141639"] },
    { seed: ["cma-141639"], approvedImages: { "cma-141639": "https://example.test/alternate.jpg" } },
  ]) {
    const response = await POST(new Request("https://test.invalid/api/cron/paintings", {
      method: "POST",
      headers: { authorization: "Bearer test-cron", "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
    assert.equal(response.status, 400, JSON.stringify(body));
  }
});


test("the authenticated schedule publishes, while manual publication still requires seeds and pins", () => {
  const day = "2026-12-13";
  assert.deepEqual(planPaintingOperation("GET", day), { task: "weekly", day });
  assert.deepEqual(planPaintingOperation("POST", day, { task: "propose", day: "2026-12-10" }), {
    task: "propose", day: "2026-12-10",
  });
  assert.deepEqual(planPaintingOperation("POST", day, { task: "labels" }), { task: "labels" });
  assert.deepEqual(planPaintingOperation("POST", day, { task: "compare" }), { task: "compare", day });
  const approvedImages = { "cma-141639": "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg" };
  assert.deepEqual(planPaintingOperation("POST", day, {
    seed: ["cma-141639", "cma-141639"], approvedImages, retry: true,
  }), {
    task: "publish", day, seed: ["cma-141639"], approvedImages, retry: true,
  });
  assert.equal("error" in planPaintingOperation("POST", day, { seed: ["cma-141639"] }), true);
  assert.equal("error" in planPaintingOperation("POST", day, { retry: true }), true);
  assert.equal("error" in planPaintingOperation("POST", day, { task: "porpose", seed: ["cma-141639"] }), true);
});


test("direct workflow invocations fail without retry when Gateway configuration is missing", async (t) => {
  const keys = ["BLOB_READ_WRITE_TOKEN", "VERCEL", "AI_GATEWAY_API_KEY"] as const;
  const previous = keys.map((key) => process.env[key]);
  t.after(() => keys.forEach((key, index) => {
    const value = previous[index];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }));
  process.env.BLOB_READ_WRITE_TOKEN = "dummy-token";
  delete process.env.VERCEL;
  delete process.env.AI_GATEWAY_API_KEY;
  const day = "2026-12-10";
  for (const invoke of [
    () => collectPaintings(day, { seed: ["cma-141639"] }),
    () => collectPaintings(day, { automatic: true }),
    () => compareCuratorsForDay(day),
    () => proposePaintings(day),
  ]) {
    await assert.rejects(invoke, (error) =>
      error instanceof FatalError && /Gateway credentials/.test(error.message));
  }
});

test("cruise is current-week only and publication remains exact-pinned", () => {
  const day = "2026-12-15";
  const seed = ["cma-141639"];
  const approvedImages = { "cma-141639": "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg" };
  assert.deepEqual(planPaintingOperation("POST", day, { mode: "cruise", task: "propose" }),
    { task: "propose", day, mode: "cruise" });
  assert.deepEqual(planPaintingOperation("POST", day, { mode: "cruise", day: "2026-12-13", seed, approvedImages }),
    { task: "publish", day: "2026-12-13", seed, approvedImages, retry: false, cruise: true });
  for (const body of [
    { mode: "cruise", seed },
    { mode: "cruise", seed, approvedImages, day: "2026-12-12" },
    { mode: "cruise", seed, approvedImages, day: "2026-12-16" },
    { mode: "auto", seed, approvedImages },
    { task: "weekly" },
  ]) assert.equal("error" in planPaintingOperation("POST", day, body), true);
});

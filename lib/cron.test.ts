import assert from "node:assert/strict";
import { test } from "node:test";
import { GET, POST } from "../app/api/cron/paintings/route";
import { planPaintingOperation } from "./painting-cron";

test("the painting route requires the existing secret and won't start without Blob", async (t) => {
  const keys = ["CRON_SECRET", "BLOB_READ_WRITE_TOKEN"] as const;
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


test("the Sunday invocation is a proposal, and only explicit seeds publish", () => {
  const day = "2026-12-13";
  assert.deepEqual(planPaintingOperation("GET", day), { task: "propose", day });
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

import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as catchUp } from "../app/api/cron/paintings/catch-up/route";

test("the catch-up route requires the existing secret and won't start without Blob", async (t) => {
  const keys = ["CRON_SECRET", "BLOB_READ_WRITE_TOKEN"] as const;
  const previous = keys.map((key) => process.env[key]);
  t.after(() => keys.forEach((key, index) => {
    const value = previous[index];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }));
  function request(authorization?: string) {
    return new Request("https://test.invalid/api/cron/paintings/catch-up", {
      headers: authorization ? { authorization } : {},
    });
  }
  delete process.env.CRON_SECRET;
  assert.equal((await catchUp(request())).status, 404);
  process.env.CRON_SECRET = "test-cron";
  assert.equal((await catchUp(request("Bearer test-cr0n"))).status, 401);
  delete process.env.BLOB_READ_WRITE_TOKEN;
  assert.equal((await catchUp(request("Bearer test-cron"))).status, 503);
});

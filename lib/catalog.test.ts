import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from "undici";
import type { get, GetBlobResult } from "@vercel/blob";
import { fixturePaintings } from "../data/paintings";
import { readCatalog, readCatalogForWrite, readStoredCatalog, releaseUnfilledReservation, withPaletteLabels, writeCatalog, catalogSchema, encodeCatalog, MAX_CATALOG_BYTES, type Catalog } from "./catalog";
import { GET as runDailySchedule } from "../app/api/cron/daily-wallpaper/route";
import { GET as readDailyManifest } from "../app/api/wallpaper/v1/route";
import { MAX_BATCH, MAX_PAINTINGS } from "./paintings";

test("without Blob credentials the gallery serves the open sample catalog", async () => {
  const previous = process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    const paintings = await readCatalog("production");
    assert.ok(paintings.length > 0);
    assert.deepEqual(paintings, fixturePaintings);
    const preview = await readCatalog("preview");
    assert.equal(preview.length, 125);
    assert.ok(preview.every(({ imageUrl }) => imageUrl.startsWith("https://toiles.gaby.dev/api/art/")));
  } finally {
    if (previous !== undefined) process.env.BLOB_READ_WRITE_TOKEN = previous;
  }
});

test("a pending batch can publish using the storage version, not the HTTP ETag", async (t) => {
  const day = "2026-12-09";
  let catalog: Catalog = {
    version: 1, paintings: [], lastCollectedDay: null, pending: { day, candidates: [] },
  };
  const reference = catalogSchema.parse({ version: 1, paintings: oldPaintings, pending: null }).paintings[0];
  catalog.paintings = Array.from({ length: MAX_PAINTINGS }, (_, index) => ({
    ...reference,
    id: `cma-${index + 1}`, title: "海".repeat(300), creditLine: "Å".repeat(700),
  }));
  assert.ok(Buffer.byteLength(JSON.stringify(catalog)) > 512_000);
  let advertisedSize: number | undefined;
  let revision = 1;
  let changeDuringRead = false;
  const mutations: Array<string | undefined> = [];
  let port = 0;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const path = "catalog/v1.json";
    const etag = `storage-${revision}`;
    const meta = {
      url: `http://127.0.0.1:${port}/${path}`, pathname: path, etag,
      size: Buffer.byteLength(JSON.stringify(catalog)), contentType: "application/json",
    };
    if (req.method === "GET" && url.searchParams.get("url") === path) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(meta));
    } else if (req.method === "GET" && url.pathname === `/${path}` && url.searchParams.get("cache") === "0") {
      const current = JSON.stringify(catalog);
      if (changeDuringRead) {
        revision++;
        catalog = { ...catalog, pending: { day: "2026-12-10", candidates: [] } };
        changeDuringRead = false;
      }
      res.writeHead(200, {
        "content-type": "application/json", "content-length": advertisedSize ?? Buffer.byteLength(current),
        etag: `W/"delivery-${revision}"`,
      }).end(current);
    } else if (req.method === "PUT") {
      const body: Uint8Array[] = [];
      for await (const chunk of req) body.push(Buffer.from(chunk));
      const match = req.headers["x-if-match"];
      mutations.push(typeof match === "string" ? match : undefined);
      if (match !== etag) {
        res.writeHead(412, { "content-type": "application/json" })
          .end(JSON.stringify({ error: { code: "precondition_failed" } }));
        return;
      }
      catalog = JSON.parse(Buffer.concat(body).toString()) as Catalog;
      revision++;
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        ...meta, etag: `storage-${revision}`, downloadUrl: meta.url,
      }));
    } else {
      res.writeHead(400, { "content-type": "application/json" })
        .end(JSON.stringify({ error: { code: "bad_request" } }));
    }
  });
  const ready = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await ready;
  port = (server.address() as AddressInfo).port;
  const oldUrl = process.env.VERCEL_BLOB_API_URL;
  const oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.VERCEL_BLOB_API_URL = `http://127.0.0.1:${port}`;
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_local-test_unused";
  t.after(() => {
    server.close();
    if (oldUrl === undefined) delete process.env.VERCEL_BLOB_API_URL;
    else process.env.VERCEL_BLOB_API_URL = oldUrl;
    if (oldToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = oldToken;
  });

  // Preserve the existing reservation through a fresh reader, then demonstrate
  // the old delivery validator fails and the newer storage validator succeeds.
  const snapshot = await readCatalogForWrite();
  assert.equal(snapshot.catalog.pending?.day, day);
  assert.equal(snapshot.etag, "storage-1");
  assert.equal(snapshot.catalog.paintings.length, MAX_PAINTINGS);
  const completed = { ...snapshot.catalog, pending: null, lastCollectedDay: day };
  assert.equal(await writeCatalog(completed, 'W/"delivery-1"'), false);
  assert.equal(await writeCatalog(completed, snapshot.etag), true);
  assert.deepEqual(mutations, ['W/"delivery-1"', "storage-1"]);

  changeDuringRead = true;
  const reconciled = await readCatalogForWrite();
  assert.equal(reconciled.catalog.pending?.day, "2026-12-10");
  assert.equal(reconciled.etag, "storage-3");
  assert.deepEqual(reconciled.catalog.paintings, completed.paintings);

  // Exercise the scheduled and public HTTP entry points against fake Blob.
  const oldSecret = process.env.CRON_SECRET;
  const oldEnvironment = process.env.VERCEL_ENV;
  process.env.CRON_SECRET = "local-test";
  process.env.VERCEL_ENV = "production";
  t.after(() => {
    if (oldSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = oldSecret;
    if (oldEnvironment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = oldEnvironment;
  });
  const originalDispatcher = getGlobalDispatcher();
  const mock = new MockAgent();
  mock.disableNetConnect();
  mock.enableNetConnect(`127.0.0.1:${port}`);
  mock.get("https://local-test.private.blob.vercel-storage.com").intercept({
    path: "/catalog/v1.json", method: "GET",
  }).reply(200, () => JSON.stringify(catalog), { headers: { "content-type": "application/json" } }).persist();
  // The SDK's ESM entry uses native fetch; its CJS entry uses undici.
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.href === "https://local-test.private.blob.vercel-storage.com/catalog/v1.json") {
      return Promise.resolve(new Response(JSON.stringify(catalog), {
        headers: { "content-type": "application/json" },
      }));
    }
    return realFetch(input, options);
  });
  setGlobalDispatcher(mock);
  t.after(async () => { setGlobalDispatcher(originalDispatcher); await mock.close(); });
  const scheduleUrl = "https://toiles.gaby.dev/api/cron/daily-wallpaper";
  const request = () => new Request(scheduleUrl, { headers: { authorization: "Bearer local-test" } });
  assert.equal((await runDailySchedule(new Request(scheduleUrl))).status, 401);
  assert.equal((await readDailyManifest()).status, 503);
  catalog.paintings = catalog.paintings.slice(0, 3).map((item) => ({
    ...item, imageRevision: "a".repeat(64), imageBytes: 1234,
  }));
  const run = await runDailySchedule(request());
  assert.equal(run.status, 200);
  const { dailyPicks } = await run.json();
  assert.equal(dailyPicks.length, 2);
  assert.deepEqual(catalog.dailyPicks, dailyPicks);
  assert.equal(catalog.pending?.day, "2026-12-10");
  const count = mutations.length;
  assert.equal((await runDailySchedule(request())).status, 200);
  assert.equal(mutations.length, count);
  const manifest = await readDailyManifest();
  assert.equal(manifest.status, 200);
  assert.equal((await manifest.json()).id, dailyPicks[0].id);
  process.env.VERCEL_ENV = "preview";
  assert.equal((await runDailySchedule(request())).status, 404);
  assert.equal(mutations.length, count);

  advertisedSize = MAX_CATALOG_BYTES + 1;
  await assert.rejects(readCatalogForWrite(), /Unusable Toiles catalog/);
});

const oldPaintings = [{
  id: "cma-171296",
  title: "Vale of Kashmir",
  artist: "Robert S. Duncanson",
  date: "1867",
  sourceName: "The Cleveland Museum of Art",
  sourceUrl: "https://clevelandart.org/art/2014.12",
  creditLine: "Sundry Purchase Fund",
  license: "CC0",
  width: 900,
  height: 492,
}];

const candidate = {
  ...oldPaintings[0],
  id: "cma-171296",
  upstreamImage: "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg",
};

test("only public display reads use the Blob CDN; cached data still obeys the decoded byte limit", async () => {
  const input = JSON.stringify({ version: 1, paintings: oldPaintings, pending: null });
  const calls: unknown[] = [];
  function blob(body: string | Uint8Array<ArrayBuffer>): GetBlobResult {
    return {
      statusCode: 200, stream: new Response(body).body!, headers: new Headers(),
      blob: {
        url: "https://fixture.invalid/catalog", downloadUrl: "https://fixture.invalid/catalog?download=1",
        pathname: "catalog/v1.json", contentType: "application/json",
        contentDisposition: "inline", size: 0, uploadedAt: new Date(0), etag: '"fixture"',
        cacheControl: "private",
      },
    };
  }
  const read: typeof get = async (path, opts) => {
    calls.push({ path, ...opts });
    return blob(input);
  };
  const oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_local-test_unused";
  try {
    assert.equal((await readCatalog("production", read))[0]?.id, "cma-171296");
    assert.equal((await readStoredCatalog(read)).catalog.paintings[0]?.id, "cma-171296");
    assert.deepEqual(calls, [
      { path: "catalog/v1.json", access: "private", useCache: true },
      { path: "catalog/v1.json", access: "private", useCache: false },
    ]);
    await assert.rejects(readStoredCatalog(async () => blob(new Uint8Array(MAX_CATALOG_BYTES + 1))), /Unusable Toiles catalog/);
  } finally {
    if (oldToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = oldToken;
  }
});

test("a catalog written before palette labels, weeks and usage still parses", () => {
  const parsed = catalogSchema.parse({
    version: 1, paintings: oldPaintings, lastCollectedDay: "2026-01-01", pending: null,
  });
  assert.equal(parsed.paintings[0].palette, undefined);
  assert.equal(parsed.lastRun, undefined);
  assert.equal(parsed.lastCollectedWeek, undefined);
});

test("the catalog schema enforces the wall ceiling and the shared batch cap", () => {
  const many = {
    version: 1, lastCollectedDay: null, pending: null,
    paintings: Array.from({ length: MAX_PAINTINGS + 1 }, (_, index) => ({
      ...oldPaintings[0], id: `cma-${index + 1}`,
    })),
  };
  assert.equal(catalogSchema.safeParse(many).success, false);
  const pending = {
    version: 1, paintings: [], lastCollectedDay: null,
    pending: {
      day: "2026-12-09",
      candidates: Array.from({ length: MAX_BATCH + 1 }, (_, index) => ({
        ...candidate, id: `cma-${index + 1}`,
      })),
    },
  };
  assert.equal(catalogSchema.safeParse(pending).success, false);
  assert.equal(catalogSchema.safeParse({
    ...pending,
    pending: { day: "2026-12-09", candidates: pending.pending.candidates.slice(0, MAX_BATCH) },
  }).success, true);
});

test("the label backfill is non-destructive: it only adds missing palettes", () => {
  const existing: Array<(typeof oldPaintings)[number] & { palette?: "light" | "dark" }> = [
    { ...oldPaintings[0], id: "cma-1" },
    { ...oldPaintings[0], id: "cma-2", palette: "light" },
    { ...oldPaintings[0], id: "cma-3" },
  ];
  const labeled = withPaletteLabels(existing, new Map([["cma-1", "dark"], ["cma-2", "dark"]]));
  assert.deepEqual(labeled.map((item) => item.id), ["cma-1", "cma-2", "cma-3"]);
  assert.equal(labeled[0].palette, "dark");
  assert.equal(labeled[1].palette, "light");
  assert.equal(labeled[2].palette, undefined);
  assert.equal(labeled[0].sourceUrl, existing[0].sourceUrl);
});

test("failed ranking releases only the still-unfilled reservation owned by that run", async () => {
  const day = "2026-12-10";
  const stopped = { day, runId: "ranking-a", filled: false, candidates: [] };
  const existing: Catalog = {
    version: 1, paintings: [], pending: stopped, lastCollectedDay: "2026-12-09",
  };
  const competitor: Catalog = {
    ...existing, pending: { ...stopped, runId: "ranking-b" },
  };
  const calls: Array<{ catalog: Catalog; etag: string | null }> = [];
  let reads = 0;
  await releaseUnfilledReservation(day, "ranking-a", {
    read: async () => (++reads === 1 ? { catalog: existing, etag: "old" } : { catalog: competitor, etag: "new" }),
    write: async (catalog, etag) => { calls.push({ catalog, etag }); return false; },
  });
  assert.deepEqual(calls, [{ catalog: { ...existing, pending: null }, etag: "old" }]);
  assert.equal(competitor.pending?.runId, "ranking-b");
  await releaseUnfilledReservation(day, "ranking-a", {
    read: async () => ({ catalog: existing, etag: "old" }),
    write: async (catalog, etag) => {
      assert.deepEqual(catalog, { ...existing, pending: null });
      assert.equal(etag, "old");
      return true;
    },
  });
  await releaseUnfilledReservation(day, "ranking-a", {
    read: async () => ({ catalog: { ...existing, pending: { ...stopped, filled: true } }, etag: "new" }),
    write: async () => { throw new Error("must not release a filled reservation"); },
  });
});

test("the write byte ceiling rejects an otherwise valid catalog before upload", () => {
  const reference = catalogSchema.parse({ version: 1, paintings: oldPaintings, pending: null }).paintings[0];
  const catalog: Catalog = {
    version: 1, pending: null,
    paintings: Array.from({ length: MAX_PAINTINGS }, (_, index) => ({
      ...reference, id: `cma-${index + 1}`, title: "\u0000".repeat(300),
      creditLine: "\u0000".repeat(700),
    })),
  };
  assert.equal(catalogSchema.safeParse(catalog).success, true);
  assert.throws(() => encodeCatalog(catalog), /catalog is too large/);
});

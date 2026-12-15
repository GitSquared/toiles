import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { renderShareCard, SHARE_HEIGHT, SHARE_WIDTH } from "./share-card";

test("renders branded, correctly sized JPEG cards for today's art and a linked work", async () => {
  const mock = await sharp({create:{width:1600,height:1000,channels:3,background:"#97ba69"}}).jpeg().toBuffer();
  const gallery = await renderShareCard(mock, "A shore & clouds", "Painter · Museum", true);
  const work = await renderShareCard(mock, "<A name> & unusually long words along the shore", "Painter · Museum", false);
  assert.notDeepEqual(work, gallery);
  for (const card of [gallery, work]) {
    const {format,width,height} = await sharp(card).metadata();
    assert.deepEqual({format,width,height}, {format:"jpeg",width:SHARE_WIDTH,height:SHARE_HEIGHT});
    assert.ok(card.length < 400_000);
  }
});

import type { GetBlobResult } from "@vercel/blob";
import { fixturePaintings } from "../data/paintings";
import { serveShareCard } from "./share-card-response";
import { galleryShareMetadata, paintingShareMetadata } from "./share-metadata";

test("both metadata URLs render the appropriate published work, not withdrawn art", async () => {
  const a = { ...fixturePaintings[0]!, imageRevision: "a".repeat(64), imageUrl: `/api/art/${fixturePaintings[0]!.id}/${"a".repeat(64)}` };
  const b = { ...fixturePaintings[1]!, imageRevision: "b".repeat(64), imageUrl: `/api/art/${fixturePaintings[1]!.id}/${"b".repeat(64)}` };
  const mock = await sharp({create:{width:1600,height:1000,channels:3,background:"#97ba69"}}).jpeg().toBuffer();
  const requested: string[] = [];
  const storage = {
    enabled: () => true,
    readCatalog: async () => ({ catalog: { version: 1 as const, paintings: [a,b], pending: null } }),
    readImage: async (path: string) => {
      requested.push(path);
      return {
        statusCode: 200, stream: new Response(new Uint8Array(mock)).body!,
        headers: new Headers(), blob: {
          size: mock.length, contentType: "image/jpeg", pathname: path,
          url: `https://fixture.invalid/${path}`, downloadUrl: `https://fixture.invalid/${path}?download=1`,
          contentDisposition: "inline", cacheControl: "private, no-store", uploadedAt: new Date(0), etag: '"fixture"',
        },
      } satisfies GetBlobResult;
    },
  };
  const home=galleryShareMetadata([a,b], new Date("2026-12-11T12:00:00Z"));
  const work=paintingShareMetadata(b);
  for (const [i,meta] of [home,work].entries()) {
    const url = new URL(meta.openGraph.images![0]!.url);
    const [, , , kind, id, revision] = url.pathname.split("/");
    assert.equal(kind, i ? "work-v1" : "daily-v1");
    if (i) assert.equal(id,b.id);
    const res=await serveShareCard(new Request(url),{kind:kind!,id:id!,revision:revision!},storage);
    assert.equal(res.status,200);
    const {width,height}=await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([width,height],[SHARE_WIDTH,SHARE_HEIGHT]);
    assert.equal(requested.at(-1),`paintings/${id}/${revision}.jpg`);
  }
  const rejected = await serveShareCard(new Request("https://toiles.gaby.dev"),{kind:"work-v1",id:"cma-98000",revision:b.imageRevision},storage);
  assert.equal(rejected.status,404);
  assert.equal(requested.length,2);
});

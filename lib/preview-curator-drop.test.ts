import assert from "node:assert/strict";
import test from "node:test";
import { matchingPublishedPainting, previewRailImage, readPreviewCuratorDrop } from "./preview-curator-drop";

const origin = "https://toiles.gaby.dev";
const item = { id: "getty-ABCD12", title: "Test", imageUrl: origin + "/api/art/getty-ABCD12/" + "a".repeat(64), href: origin + "/paintings/getty-ABCD12" };
const drop = { day: "2026-12-14", paintings: [item] };
const mock = (payload: unknown): typeof fetch => async () => Response.json(payload);

test("only Vercel Preview talks to the canonical, public route", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.headers, undefined);
    return Response.json({ drop });
  };
  assert.equal(await readPreviewCuratorDrop("production", fetcher), undefined);
  assert.equal(await readPreviewCuratorDrop("development", fetcher), undefined);
  assert.deepEqual(await readPreviewCuratorDrop("preview", fetcher), drop);
  assert.deepEqual(calls, [origin + "/api/curator/latest"]);
});

test("rejects foreign URLs, oversized batches, invalid days, and unpublished or missing drop", async () => {
  for (const payload of [
    { drop: { ...drop, paintings: [{ ...item, imageUrl: "https://other.invalid/image.jpg" }] } },
    { drop: { ...drop, paintings: [{ ...item, href: origin + "/paintings/other-1" }] } },
    { drop: { ...drop, paintings: Array(16).fill(item) } },
    { drop: { ...drop, day: "2026-02-31" } },
    { drop, pending: {} },
    { drop: null },
    { drop, oversized: "a".repeat(33000) },
  ]) assert.equal(await readPreviewCuratorDrop("preview", mock(payload)), undefined);
  assert.equal(await readPreviewCuratorDrop("preview", async () => new Response(null, { status: 503 })), undefined);
});


test("the preview rail uses a canonical 384px derivative, not the original", () => {
  const url = new URL(previewRailImage(item));
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, "/_next/image");
  assert.equal(url.searchParams.get("url"), new URL(item.imageUrl).pathname);
  assert.equal(url.searchParams.get("w"), "384");
  assert.throws(() => previewRailImage({ ...item, imageUrl: "https://other.invalid/image.jpg" }));
});

test("weekly preview uses a placeholder only for the exact published scan", () => {
  const match = { id: item.id, imageUrl: item.imageUrl, blurHash: "sample" };
  assert.equal(matchingPublishedPainting(item, [match]), match);
  assert.equal(matchingPublishedPainting(item, [{ ...match, imageUrl: match.imageUrl.replace(/a{64}$/, "b".repeat(64)) }]), undefined);
  assert.equal(matchingPublishedPainting(item, [{ ...match, blurHash: undefined }]), undefined);
});

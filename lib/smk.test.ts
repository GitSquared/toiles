import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/smk-open-access.json";
import { asSmkCandidate, smk } from "./sources/smk";
import { SOURCES } from "./sources/source";

const art = index.find(({ objectId }) => objectId === 3771)!;
const file = "PC_Skovgaard%2C_M%C3%B8ens_Klint%2C_1850%2C_KMS3771%2C_Statens_Museum_for_Kunst.jpg";
const rendition = `https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/${file}/1280px-${file}`;
const rights = {
  Categories: { value: "Images from the partnership with Statens Museum for Kunst|Images released under the CC0 1.0 Universal license by Statens Museum for Kunst" },
  License: { value: "pd" },
  Restrictions: { value: "" },
  Copyrighted: { value: "False" },
};
const info = {
  sha1: art.sha1,
  mime: "image/jpeg",
  user: "WLKBot",
  comment: "{{SMK Open|KMS3771}}",
  url: `https://upload.wikimedia.org/wikipedia/commons/b/bb/${file}`,
  thumburl: rendition + "?utm_source=commons.wikimedia.org",
  thumbwidth: 1280,
  thumbheight: 967,
  extmetadata: rights,
};
const page = { pageid: art.commonsPage, ns: 6, title: art.fileTitle, imageinfo: [info] };

test("SMK restores the original artwork, provenance and CC0 image credit", () => {
  const match = asSmkCandidate(art, page);
  assert.equal(match?.id, "smk-3771");
  assert.equal(match?.title, "Møens Klint");
  assert.equal(match?.artist, "P.C. Skovgaard");
  assert.equal(match?.sourceName, "SMK – National Gallery of Denmark");
  assert.equal(match?.sourceUrl, "https://open.smk.dk/artwork/image/KMS3771");
  assert.equal(match?.license, "CC0");
  assert.equal(match?.upstreamImage, rendition);
});

test("SMK rejects altered files, rights, upload provenance and off-origin URLs", () => {
  for (const change of [
    { sha1: "not-an-original" }, { user: "RandomUploader" }, { comment: "{{SMK Open|KMS999}}" },
    { thumburl: rendition.replace("thumb.wikimedia.org", "example.test") },
    { url: info.url.replace("/b/bb", "/a/aa") },
    { extmetadata: { ...rights, Categories: { value: "Images from the partnership with Statens Museum for Kunst" } } },
    { extmetadata: { ...rights, Restrictions: { value: "noncommercial" } } },
  ]) assert.equal(asSmkCandidate(art, { ...page, imageinfo: [{ ...info, ...change }] }), null);
  assert.equal(asSmkCandidate(art, { ...page, pageid: 42 }), null);
  assert.equal(asSmkCandidate({ ...art, rights: "Public Domain Mark 1.0" }, page), null);
  assert.equal(SOURCES.smk.imageUrl(rendition.replace("/1280px-", "/3000px-")), false);
});

test("SMK resolves only the known exact file identities in bounded batches", async (t) => {
  const requests: URL[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init: RequestInit) => {
    const url = new URL(input);
    requests.push(url);
    assert.equal(url.origin, "https://commons.wikimedia.org");
    assert.equal(init.redirect, "error");
    assert.equal(url.searchParams.get("iiurlwidth"), "1280");
    assert.ok(url.searchParams.get("pageids")!.split("|").length <= 8);
    return Response.json({ query: { pages: [page] } });
  });
  assert.equal(await smk.fetchById("03771"), null);
  assert.equal(requests.length, 0);
  assert.equal((await smk.fetchById("3771"))?.upstreamImage, rendition);
  await smk.collect("2026-12-10");
  assert.equal(requests.length, 2);
});

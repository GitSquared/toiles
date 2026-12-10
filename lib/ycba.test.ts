import assert from "node:assert/strict";
import test from "node:test";
import { candidateSchema } from "./paintings";
import { asYcbaCandidate } from "./sources/ycba";

const base = "https://images.collections.yale.edu/iiif/2/ycba:8f337528-7702-4c0c-91b5-d4e656226f90";
const rights = "https://creativecommons.org/publicdomain/zero/1.0/";
const useRights = "No Copyright: You can copy, modify, distribute and perform the work, even for commercial purposes, all without asking permission. (CC0 1.0)";
const field = (label: string, value: string) => ({ label: { en: [label] }, value: { en: [value] } });
const canvas = {
  id: "canvas",
  type: "Canvas",
  label: { en: ["recto, cropped to image"] },
  metadata: [field("Image Use Rights", useRights)],
  items: [{ items: [{
    motivation: "painting", target: "canvas",
    body: { id: `${base}/full/full/0/default.jpg`, type: "Image", format: "image/jpeg", service: [{ "@id": base }] },
  }] }],
};
const manifest = {
  type: "Manifest",
  id: "https://manifests.collections.yale.edu/ycba/obj/5001",
  rights,
  metadata: [
    field("Copyright Statement", "Public Domain"),
    field("Institution", "Yale Center for British Art"),
    field("Title", "Hadleigh Castle"), field("Creator", "John Constable, born in East Bergholt"),
    field("Medium", "Oil on canvas"), field("Credit Line", "Yale Center for British Art, Paul Mellon Collection"),
  ],
  homepage: [{ id: "https://collections.britishart.yale.edu/catalog/tms:5001" }],
  items: [canvas],
};

test("Yale uses exact identity, official CC0 derivative, and museum attribution", () => {
  const item = asYcbaCandidate(manifest, "5001");
  assert.ok(item);
  assert.equal(item.id, "ycba-5001");
  assert.equal(item.title, "Hadleigh Castle");
  assert.equal(item.artist, "John Constable");
  assert.equal(item.date, "1829");
  assert.equal(item.license, "CC0");
  assert.equal(item.creditLine, "Yale Center for British Art, Paul Mellon Collection");
  assert.equal(item.upstreamImage, `${base}/full/!1600,1600/0/default.jpg`);
  assert.equal(candidateSchema.safeParse({ ...item, license: "Public Domain Mark 1.0" }).success, false);
  assert.equal(asYcbaCandidate(manifest, "5485"), null);
});

test("manifest rights alone do not release an absent, mismatched, or conflicting image right", () => {
  for (const metadata of [[], [field("Image Use Rights", "In Copyright")], [...canvas.metadata, field("Image Use Rights", "In Copyright")]]) {
    assert.equal(asYcbaCandidate({ ...manifest, items: [{ ...canvas, metadata }] }, "5001"), null);
  }
  assert.equal(asYcbaCandidate({ ...manifest, rights: null }, "5001"), null);
  assert.equal(asYcbaCandidate({ ...manifest, metadata: [...manifest.metadata, field("Copyright Statement", "In Copyright")] }, "5001"), null);
  assert.equal(asYcbaCandidate({ ...manifest, items: [{ ...canvas, id: "wrong-canvas" }] }, "5001"), null);
});

test("rejects verso, unapproved image service and a different artwork link", () => {
  assert.equal(asYcbaCandidate({ ...manifest, items: [{ ...canvas, label: { en: ["verso"] } }] }, "5001"), null);
  assert.equal(asYcbaCandidate({ ...manifest, homepage: [{ id: "https://collections.britishart.yale.edu/catalog/tms:5485" }] }, "5001"), null);
  const spoof = structuredClone(manifest);
  spoof.items[0]!.items[0]!.items[0]!.body.service[0]!["@id"] = "https://example.com/image/";
  assert.equal(asYcbaCandidate(spoof, "5001"), null);
});

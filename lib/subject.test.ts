import assert from "node:assert/strict";
import { test } from "node:test";
import { classifySubject } from "./subject";

test("museum subject evidence is conservative and people-first", () => {
  assert.equal(classifySubject("Rocky, Wooded Landscape with a Dell and Weir"), "landscape");
  assert.equal(classifySubject("Prater Landscape"), "landscape");
  assert.equal(classifySubject("Vale of Kashmir"), "landscape");
  assert.equal(classifySubject("Twilight in the Wilderness"), "landscape");
  assert.equal(classifySubject("Seascape with a Rocky Coast"), "landscape");
});

test("a person named anywhere in the evidence beats a landscape word", () => {
  assert.equal(classifySubject("Virgin and Child in a Landscape"), "people");
  assert.equal(classifySubject("Portrait of a Man"), "people");
  assert.equal(classifySubject("Landscape with Figures"), "people");
  assert.equal(classifySubject("A View of the Coast", "Beaches", "Women"), "people");
});

test("an unknown subject stays unknown rather than being guessed", () => {
  assert.equal(classifySubject("Composition No. 7"), "unknown");
  assert.equal(classifySubject("Untitled"), "unknown");
  assert.equal(classifySubject(null, undefined, ""), "unknown");
});

test("an ambiguous beach title is not affirmative landscape evidence", () => {
  // The Boudin "Beach Scene" is wide, but a beach scene is often people-first,
  // so a title that only says "beach" stays unknown for the deterministic path.
  assert.equal(classifySubject("Beach Scene"), "unknown");
  assert.equal(classifySubject("The Beach at Deauville"), "unknown");
  // The Met's structured tags, by contrast, do name the people.
  assert.equal(classifySubject("On the Beach, Sunset", "Men", "Women", "Beaches"), "people");
});

test("whole words only, so a name cannot smuggle in a subject", () => {
  assert.equal(classifySubject("Romantic Scene"), "unknown");
  assert.equal(classifySubject("The Woodcutter"), "unknown");
});

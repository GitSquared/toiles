import assert from "node:assert/strict";
import { test } from "node:test";
import type { Candidate } from "./paintings";
import { parseApprovedImages, resolveReviewedSeed } from "./reviewed-seed";

const first = "cma-171296";
const second = "cma-151298";
const reviewed = "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg";
const alternate = "https://openaccess-cdn.clevelandart.org/2014.12/alternate_web.jpg";
const secondImage = "https://openaccess-cdn.clevelandart.org/1983.155/1983.155_web.jpg";
function art(id: string, upstreamImage: string): Candidate {
  return {
    id, upstreamImage, title: "Vale of Kashmir", artist: "Robert S. Duncanson",
    date: "1867", sourceName: "The Cleveland Museum of Art",
    sourceUrl: "https://clevelandart.org/art/2014.12", creditLine: "Sundry Purchase Fund",
    license: "CC0", width: 900, height: 492,
  };
}

test("pins must cover exactly the seeded IDs and use each museum's approved URL shape", () => {
  assert.deepEqual(parseApprovedImages([first], { [first]: reviewed }), { [first]: reviewed });
  assert.equal(parseApprovedImages([first, second], { [first]: reviewed }), null);
  assert.equal(parseApprovedImages([first], { [first]: reviewed, [second]: secondImage }), null);
  assert.equal(parseApprovedImages([first], { [first]: "https://example.test/2014.12_web.jpg" }), null);
  assert.equal(parseApprovedImages([first], { [first]: "https://images.metmuseum.org/CRDImages/ep/work.jpg" }), null);
});

test("a separately rights-approved alternate is skipped, never fetched via the supplied pin", async () => {
  const calls: string[] = [];
  const pins = { [first]: reviewed, [second]: secondImage };
  const accepted = await resolveReviewedSeed([first, second], pins, async (id) => {
    calls.push(id);
    return id === first ? art(id, alternate) : art(id, secondImage);
  });
  assert.deepEqual(calls, [first, second]);
  assert.deepEqual(accepted.map(({ id, upstreamImage }) => [id, upstreamImage]), [[second, secondImage]]);
  assert.deepEqual(await resolveReviewedSeed([first], { [first]: reviewed }, async (id) => art(id, reviewed)), [
    art(first, reviewed),
  ]);
  assert.deepEqual(await resolveReviewedSeed([first], undefined, async (id) => art(id, reviewed)), [
    art(first, reviewed),
  ]);
  await assert.rejects(resolveReviewedSeed([first], {}, async () => {
    throw new Error("must not resolve on bad pins");
  }), /Invalid approved image pins/);
});

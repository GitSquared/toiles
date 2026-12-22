import { strict as assert } from "node:assert";
import { test } from "node:test";
import { CARD_WIDTHS, HERO_WIDTHS, cardImageSrcSet, cardImageUrl } from "./image-variants";

test("only the hero can select higher resolution optimizer candidates", () => {
  assert.deepEqual(CARD_WIDTHS, [384, 512, 768, 1024]);
  assert.deepEqual(HERO_WIDTHS, [384, 512, 768, 1024, 1600, 2048, 2560, 3840]);
  const original = "/api/art/smk-498/abc";
  assert.equal(cardImageUrl(original, 512), "/_next/image?url=%2Fapi%2Fart%2Fsmk-498%2Fabc&w=512&q=75");
  assert.deepEqual(cardImageSrcSet(original).split(", ").map(item => item.split(" ").at(-1)), ["384w", "512w", "768w", "1024w"]);
  assert.match(cardImageSrcSet(original, "https://toiles.gaby.dev"), /^https:\/\/toiles.gaby.dev\//);
});

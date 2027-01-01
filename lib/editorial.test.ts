import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as getPaintingImage } from "../app/api/art/[id]/route";
import { GET as getVersionedPaintingImage } from "../app/api/art/[id]/[revision]/route";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";

const declined = ["cma-147016", "cma-98000", "met-439343", "cma-135964", "met-36090", "smk-398", "smk-3672", "wellcome-vdqakhyc", "cma-136296",
  "cma-119717",
  "cma-125093",
  "cma-125236",
  "cma-128363",
  "cma-136911",
  "cma-140338",
  "cma-142394",
  "cma-143272",
  "cma-148365",
  "cma-152006",
  "cma-154962",
  "cma-92936",
  "cma-98043",
  "nms-150967",
  "nms-17176",
  "nms-18218",
  "nms-18455",
  "nms-20956",
  "nms-21817",
  "nms-21879",
  "nms-23844",
  "smk-1215",
  "smk-3680",
  "smk-3771",
  "smk-397",
  "smk-963",
  "staedel-1144",
  "staedel-1272",
  "staedel-1433",
  "staedel-1559",
  "staedel-18",
  "staedel-1821",
  "staedel-19",
  "staedel-2349",
  "staedel-754",
  "staedel-875",
  "tepapa-38773",
  "tepapa-41318",
];
const kept = ["nga-82649", "met-439344", "tepapa-36224"];

test("only the explicitly declined paintings are hidden without changing stored metadata", () => {
  const saved = [...declined, ...kept].map((id) => ({ id, marker: id }));
  assert.deepEqual(visiblePaintings(saved), saved.slice(declined.length));
  assert.deepEqual(saved.map(({ id }) => id), [...declined, ...kept]);
  for (const id of declined) assert.equal(isEditoriallyExcluded(id), true);
});

test("the image endpoint does not serve a declined work even with Blob configured", async (t) => {
  const old = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_local-test_unused";
  t.after(() => {
    if (old === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = old;
  });
  const network = t.mock.method(globalThis, "fetch", () => { throw new Error("no storage access"); });
  for (const id of declined) {
    const response = await getPaintingImage(new Request(`https://test.invalid/api/art/${id}`), {
      params: Promise.resolve({ id }),
    });
    const revision = "a".repeat(64);
    const versioned = await getVersionedPaintingImage(new Request(`https://test.invalid/api/art/${id}/${revision}`), {
      params: Promise.resolve({ id, revision }),
    });
    assert.equal(versioned.status, 404);
    assert.equal(versioned.headers.get("vercel-cdn-cache-control"), "no-store");
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
    assert.equal(response.headers.get("vercel-cache-tag"), null);
  }
  assert.equal(network.mock.callCount(), 0);
});

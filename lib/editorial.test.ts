import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as getPaintingImage } from "../app/api/art/[id]/route";
import { GET as getVersionedPaintingImage } from "../app/api/art/[id]/[revision]/route";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";

const declined = ["cma-147016", "cma-98000", "met-439343", "cma-135964", "met-36090", "smk-398", "smk-3672", "cma-136296"];
const kept = ["cma-142394", "met-439344", "tepapa-41318"];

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

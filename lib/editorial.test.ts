import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as getPaintingImage } from "../app/api/art/[id]/route";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";

const declined = ["cma-147016", "cma-98000", "met-439343"];

test("only the three explicitly declined paintings are hidden without changing stored metadata", () => {
  const saved = [...declined, "cma-142394", "met-439344"].map((id) => ({ id, marker: id }));
  assert.deepEqual(visiblePaintings(saved), saved.slice(3));
  assert.deepEqual(saved.map(({ id }) => id), [...declined, "cma-142394", "met-439344"]);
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
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
    assert.equal(response.headers.get("vercel-cache-tag"), null);
  }
  assert.equal(network.mock.callCount(), 0);
});

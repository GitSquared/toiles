import { blobEnabled, readStoredCatalog } from "../../../../lib/catalog";
import { publicCuratorDrop } from "../../../../lib/public-curator-drop";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  if (process.env.VERCEL_ENV !== "production" || !blobEnabled()) {
    return Response.json({ error: "Published drop unavailable." }, { status: 503, headers: noStore });
  }
  try {
    const { catalog } = await readStoredCatalog();
    return Response.json({ drop: publicCuratorDrop(catalog) }, {
      headers: { "Cache-Control": "public, max-age=0, must-revalidate", "Vercel-CDN-Cache-Control": "s-maxage=60" },
    });
  } catch {
    return Response.json({ error: "Published drop unavailable." }, { status: 503, headers: noStore });
  }
}

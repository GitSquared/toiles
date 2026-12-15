import { serveShareCard, type ShareCardParams } from "../../../../../../lib/share-card-response";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<ShareCardParams> }) {
  return serveShareCard(request, await context.params);
}

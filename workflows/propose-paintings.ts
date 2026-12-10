import { FatalError } from "workflow";
import { blobEnabled } from "../lib/catalog";
import { gatewayAvailable } from "../lib/curate";
import { buildPaintingProposal } from "../lib/proposals";

// A reviewer consumes this workflow's result, looks at the candidate images,
// then separately submits only the IDs they approved to the publish workflow.
export async function proposePaintings(day: string) {
  "use workflow";
  return await discoverForReview(day);
}

async function discoverForReview(day: string) {
  "use step";
  if (!blobEnabled()) throw new Error("Toiles Blob storage is not configured");
  if (!gatewayAvailable()) throw new FatalError("Curator AI Gateway credentials are unavailable");
  return await buildPaintingProposal(day);
}

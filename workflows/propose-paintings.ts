import { FatalError } from "workflow";
import { blobEnabled } from "../lib/catalog";
import { gatewayAvailable } from "../lib/curate";
import { buildPaintingProposal, type ProposalMode } from "../lib/proposals";

// A reviewer consumes this workflow's result, looks at the candidate images,
// then separately submits only the IDs they approved to the publish workflow.
export async function proposePaintings(day: string, mode: ProposalMode = "launch") {
  "use workflow";
  return await discoverForReview(day, mode);
}

async function discoverForReview(day: string, mode: ProposalMode) {
  "use step";
  if (!blobEnabled()) throw new Error("Toiles Blob storage is not configured");
  if (!gatewayAvailable()) throw new FatalError("Curator AI Gateway credentials are unavailable");
  return await buildPaintingProposal(day, undefined, mode);
}

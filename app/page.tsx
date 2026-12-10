import { readCatalogState } from "../lib/catalog";
import { Collection } from "./collection";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ source?: string | string[] }> }) {
  const [{ paintings, unavailable }, { source }] = await Promise.all([readCatalogState(), searchParams]);
  return <Collection paintings={paintings} queried={typeof source === "string" ? source : undefined} unavailable={unavailable} />;
}

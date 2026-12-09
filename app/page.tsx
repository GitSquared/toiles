import { readCatalogState } from "../lib/catalog";
import { Collection } from "./collection";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { paintings, unavailable } = await readCatalogState();
  return <Collection paintings={paintings} unavailable={unavailable} />;
}

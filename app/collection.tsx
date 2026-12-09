import type { Painting } from "../lib/paintings";
import { Gallery } from "./gallery";

// The masthead, collection grid and viewer are shared by the gallery home and by
// each painting's own URL, so a direct link renders the same page as a click.
export function Collection({
  paintings,
  unavailable = false,
  selectedId,
}: {
  paintings: Painting[];
  unavailable?: boolean;
  selectedId?: string;
}) {
  return (
    <main className="shell">
      <header className="masthead">
        <p className="eyebrow"><span className="insignia" aria-hidden="true">✦</span> An open art collection</p>
        <h1>Toiles<span className="period">.</span></h1>
        <p className="lede">A quiet gallery of paintings, gathered from museum collections.</p>
      </header>

      <section className="collection" aria-labelledby="collection-title">
        <div className="section-rule">
          <h2 className="eyebrow" id="collection-title">The collection</h2>
          {paintings.length > 0 && (
            <p className="eyebrow collection-count">
              {paintings.length} {paintings.length === 1 ? "painting" : "paintings"}
            </p>
          )}
        </div>
        {paintings.length > 0 ? (
          <Gallery paintings={paintings} selectedId={selectedId} />
        ) : (
          <div className="empty">
            <p className="empty-title">{unavailable ? "The collection is unavailable." : "Nothing on the walls yet."}</p>
            <p>{unavailable ? "Please try again in a moment." : "The first paintings will appear here after the next discovery run."}</p>
          </div>
        )}
      </section>

      <footer className="footer">
        <span>Toiles</span>
        <span>Source and credit accompany every painting.</span>
      </footer>
    </main>
  );
}

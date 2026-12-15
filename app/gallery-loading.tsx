import { DailyHero } from "./daily-hero";
import { GallerySkeleton } from "./gallery-skeleton";

export function LoadingGallery() {
  return (
    <main>
      <DailyHero />
      <div className="shell">
      <section className="collection" aria-busy="true" aria-labelledby="loading-title">
        <div className="section-rule">
          <h2 className="eyebrow" id="loading-title">The collection</h2>
          <p className="eyebrow" role="status">Loading paintings…</p>
        </div>
        <ul className="grid"><GallerySkeleton count={6} /></ul>
      </section>
      </div>
    </main>
  );
}

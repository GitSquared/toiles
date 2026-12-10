import { GallerySkeleton } from "./gallery-skeleton";

export default function LoadingGallery() {
  return (
    <main className="shell">
      <header className="masthead">
        <p className="eyebrow"><span className="insignia" aria-hidden="true">✦</span> An open art collection</p>
        <h1>Toiles<span className="period">.</span></h1>
        <p className="lede">A quiet gallery of paintings, gathered from museum collections.</p>
      </header>
      <section className="collection" aria-busy="true" aria-labelledby="loading-title">
        <div className="section-rule">
          <h2 className="eyebrow" id="loading-title">The collection</h2>
          <p className="eyebrow" role="status">Loading paintings…</p>
        </div>
        <ul className="grid"><GallerySkeleton count={6} /></ul>
      </section>
    </main>
  );
}

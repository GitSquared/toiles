import Link from "next/link";

export default function NotFound() {
  return (
    <main className="shell">
      <header className="masthead">
        <p className="eyebrow"><span className="insignia" aria-hidden="true">✦</span> An open art collection</p>
        <h1>Toiles<span className="period">.</span></h1>
      </header>

      <section className="collection" aria-labelledby="not-found-title">
        <div className="section-rule">
          <h2 className="eyebrow" id="not-found-title">Not on view</h2>
        </div>
        <div className="empty">
          <p className="empty-title">This painting is not in the collection.</p>
          <p>The link may be mistyped, or the work may no longer be on display. <Link href="/">Return to the gallery</Link>.</p>
        </div>
      </section>

      <footer className="footer">
        <span>Toiles</span>
        <span>Source and credit accompany every painting.</span>
      </footer>
    </main>
  );
}

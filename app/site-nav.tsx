import Link from "next/link";

export function SiteNav() {
  return <nav className="today-nav" aria-label="Toiles">
    <Link href="/" className="today-brand"><span className="today-mark" aria-hidden="true" />Toiles</Link>
    <div className="today-links">
      <Link href="/#about">About</Link>
      <Link href="/#curator">New this week</Link>
      <Link href="/collection">Collection</Link>
    </div>
  </nav>;
}

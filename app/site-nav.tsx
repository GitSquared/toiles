import { TrameMark } from "./trame-mark";

export function SiteNav({ home = false }: { home?: boolean }) {
  return <nav className="today-nav" aria-label="Toiles">
    <a href={home ? "#today" : "/"} className="today-brand"><TrameMark className="today-mark" />Toiles</a>
    <div className="today-links">
      <a href={home ? "#about" : "/#about"}>About</a>
      <a href={home ? "#curator" : "/#curator"}>New this week</a>
      <a href="/collection">Collection</a>
    </div>
  </nav>;
}

export function GallerySkeleton({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <li className="gallery-skeleton" key={index} aria-hidden="true">
      <span className="painting-frame" />
      <span className="painting-info">
        <span className="skeleton-title" />
        <span className="skeleton-meta" />
      </span>
    </li>
  ));
}

"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function CuratorRail({ label, children }: { label: string; children: ReactNode }) {
  const rail = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = rail.current;
    const frame = list?.parentElement;
    if (!list || !frame) return;
    const update = () => {
      frame.toggleAttribute("data-overflow-left", list.scrollLeft > 2);
      frame.toggleAttribute("data-overflow-right", list.scrollWidth - list.clientWidth - list.scrollLeft > 2);
    };
    const observer = new ResizeObserver(update);
    observer.observe(list);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    list.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", update);
    };
  }, [children]);

  return <div className="curator-rail">
    <ul className="curator-shelf-paintings" aria-label={label} ref={rail}>{children}</ul>
  </div>;
}

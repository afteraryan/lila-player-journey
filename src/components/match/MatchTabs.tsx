"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const TABS = [
  { slug: "live-map", name: "Live Map" },
  { slug: "maps", name: "Maps" },
];

/**
 * Where the blue tab line stood when a tab was clicked. Each tab is its own page (Next keeps the old one
 * hidden), so the new page's tab row reads this to slide its line from the old spot.
 */
let lineFrom: { match: string; x: number; w: number; at: number } | null = null;

/** the row of tabs with one blue line under the open tab that slides when the tab changes */
function TabNav({ match, tab, children }: { match: string; tab: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const [line, setLine] = useState<{ x: number; w: number; move: boolean } | null>(null);
  useLayoutEffect(() => {
    const on = nav.current?.querySelector<HTMLElement>(".tab.on");
    if (!on) return;
    const to = { x: on.offsetLeft, w: on.offsetWidth };
    const from = lineFrom && lineFrom.match === match && performance.now() - lineFrom.at < 2000 ? lineFrom : null;
    if (!from || (from.x === to.x && from.w === to.w)) {
      setLine({ ...to, move: false });
      return;
    }
    // start where the line was, then slide to the open tab once that has been drawn
    setLine({ x: from.x, w: from.w, move: false });
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setLine({ ...to, move: true }));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [match, tab]);
  return (
    <nav
      ref={nav}
      aria-label="Match views"
      className={line ? "slide" : undefined}
      onClickCapture={(e) => {
        const cur = nav.current?.querySelector<HTMLElement>(".tab.on");
        if (cur && (e.target as HTMLElement).closest(".tab")) lineFrom = { match, x: cur.offsetLeft, w: cur.offsetWidth, at: performance.now() };
      }}
    >
      {children}
      {line ? <span className={`tabline${line.move ? " move" : ""}`} style={{ transform: `translateX(${line.x}px)`, width: line.w }} aria-hidden="true" /> : null}
    </nav>
  );
}

/** the Live Map and Maps tabs of a match, as links that keep the query string `q` */
export function MatchTabs({ id, tab, q }: { id: string; tab: string; q: string }) {
  return (
    <TabNav match={id} tab={tab}>
      {TABS.map((t) => (
        <Link key={t.slug} href={`/matches/${id}/${t.slug}${q}`} className={`tab${t.slug === tab ? " on" : ""}`} aria-current={t.slug === tab ? "page" : undefined}>
          <span>{t.name}</span>
        </Link>
      ))}
    </TabNav>
  );
}

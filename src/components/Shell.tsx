"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { Bars3Icon, ClockIcon, FireIcon, MapIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import { ClockIcon as ClockSolid, FireIcon as FireSolid, MapIcon as MapSolid } from "@heroicons/react/24/solid";
import { clockPHT, dayLabel, mmss, shortId } from "@/lib/data";
import { loadSaved, toggleRail, useView } from "@/lib/store";
import { Field, Overlay, useMeta } from "./ui";

const NAV = [
  {
    label: "Maps",
    items: [
      { href: "/map", name: "Map", Icon: MapIcon, Solid: MapSolid },
      { href: "/heatmaps", name: "Heatmaps", Icon: FireIcon, Solid: FireSolid },
    ],
  },
  { label: "Match data", items: [{ href: "/matches", name: "Matches", Icon: ClockIcon, Solid: ClockSolid }] },
];

function RailLinks({ path }: { path: string }) {
  return (
    <nav aria-label="Pages">
      {NAV.map((g) => (
        <div className="rail-group" key={g.label}>
          <p className="rail-label">{g.label}</p>
          {g.items.map(({ href, name, Icon, Solid }) => {
            const on = path === href || path.startsWith(href + "/");
            return (
              <Link key={href} href={href} className={`rail-link${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
                {on ? <Solid /> : <Icon />}
                {name}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
function RailLive() {
  return <RailLinks path={usePathname() || ""} />;
}

function Logo() {
  return (
    <svg viewBox="0 0 22 22" aria-hidden="true">
      <path d="M4 2.5h5.2v11.8H18V19.5H4z" fill="currentColor" />
      <path d="M12.2 2.5H18v8.6h-5.8z" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

/** Ctrl + K: find a match by its ID */
function Palette({ onClose }: { onClose: () => void }) {
  const meta = useMeta();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const hits = useMemo(() => {
    if (!meta) return [];
    const s = q.trim().toLowerCase();
    const all = meta.maps.flatMap((mp) => mp.matches.map((m) => ({ m, map: mp.name })));
    const f = s ? all.filter((x) => x.m.id.toLowerCase().includes(s) || x.map.toLowerCase().includes(s)) : all;
    return f.slice(0, 7);
  }, [meta, q]);
  const go = (id: string) => {
    router.push(`/matches/${id}/live-map`);
    onClose();
  };
  return (
    <Overlay onClose={onClose}>
      <div className="modal palette" role="dialog" aria-label="Search matches">
        <Field
          value={q}
          onChange={(v) => {
            setQ(v);
            setAt(0);
          }}
          placeholder="Search matches by ID or map…"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setAt((a) => Math.min(hits.length - 1, a + 1));
            else if (e.key === "ArrowUp") setAt((a) => Math.max(0, a - 1));
            else if (e.key === "Enter" && hits[at]) go(hits[at].m.id);
            else return;
            e.preventDefault();
          }}
        />
        <ul>
          {hits.map(({ m, map }, i) => (
            <li key={m.id}>
              <a
                className={i === at ? "on" : ""}
                onMouseEnter={() => setAt(i)}
                onClick={() => go(m.id)}
              >
                <PlayCircleIcon />
                <div>
                  <p className="t14">
                    {map} <span className="mono">{shortId(m.id)}</span>
                  </p>
                  <p className="t12">
                    {dayLabel(m.day)} · {clockPHT(m.start)} · {mmss(m.dur)}
                  </p>
                </div>
              </a>
            </li>
          ))}
          {meta && !hits.length ? <li className="empty-note">No match has that ID.</li> : null}
        </ul>
      </div>
    </Overlay>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const rail = useView((s) => s.rail);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    loadSaved();
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <header className="top">
        <div className="top-l">
          <button className="iconbtn" onClick={toggleRail} aria-label="Show or hide the page list">
            <Bars3Icon />
          </button>
          <Link href="/map" className="logo">
            <Logo />
            <span>LILA BLACK</span>
          </Link>
          <span className="badge amber" title="The data covers 10 to 14 February 2026">
            10-14 Feb
          </span>
        </div>
        <div className="top-r">
          <button className="searchbtn" onClick={() => setSearch(true)}>
            <MagnifyingGlassIcon />
            <span>Search</span>
            <kbd>Ctrl + K</kbd>
          </button>
        </div>
      </header>
      <div className="frame">
        <aside className={`rail${rail ? "" : " closed"}`}>
          <Suspense fallback={<RailLinks path="" />}>
            <RailLive />
          </Suspense>
        </aside>
        {children}
      </div>
      {search ? <Palette onClose={() => setSearch(false)} /> : null}
    </>
  );
}

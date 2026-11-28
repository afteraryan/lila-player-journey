"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/heatmaps/kill-zones", match: "/heatmaps", name: "Heatmaps" },
  { href: "/matches", match: "/matches", name: "Matches" },
];

export function NavLinks() {
  const path = usePathname() || "";
  return (
    <>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="navlink" aria-current={path.startsWith(l.match) ? "page" : undefined}>
          {l.name}
        </Link>
      ))}
    </>
  );
}

export function NavLinksStatic() {
  return (
    <>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="navlink">
          {l.name}
        </Link>
      ))}
    </>
  );
}

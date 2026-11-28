import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NavLinks, NavLinksStatic } from "@/components/TopNav";
import "./app.css";

export const metadata: Metadata = {
  title: "LILA BLACK Player Journeys",
  description: "Heatmaps, match playback and event timelines from LILA BLACK telemetry, drawn on the game's minimaps.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <header className="top">
          <Link href="/heatmaps/kill-zones" className="brand">
            <b>LILA BLACK</b>
            <span>Player journeys</span>
          </Link>
          <nav className="nav" aria-label="Pages">
            <Suspense fallback={<NavLinksStatic />}>
              <NavLinks />
            </Suspense>
          </nav>
        </header>
        <div className="body">{children}</div>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./viewer.css";

export const metadata: Metadata = {
  title: "LILA BLACK Player Journeys",
  description:
    "Player routes, kills, deaths, loot and storm deaths from LILA BLACK matches, drawn on the game's minimaps.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:ital,wght@1,600;1,700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import MapPage from "@/components/MapPage";

export const metadata: Metadata = { title: "Map · LILA BLACK" };

export default function Page() {
  return <MapPage />;
}

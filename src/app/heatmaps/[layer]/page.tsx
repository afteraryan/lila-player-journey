import type { Metadata } from "next";
import { Suspense } from "react";
import HeatPage from "@/components/HeatPage";
import { HEAT_LAYERS } from "@/lib/heatlayers";

export const metadata: Metadata = { title: "Heatmaps · LILA BLACK" };

export function generateStaticParams() {
  return HEAT_LAYERS.map((l) => ({ layer: l.slug }));
}

export default function Page() {
  return (
    <Suspense fallback={<main className="split" />}>
      <HeatPage />
    </Suspense>
  );
}

import { Suspense } from "react";
import HeatmapView from "@/components/HeatmapView";
import { HEAT_LAYERS } from "@/lib/heat";

export function generateStaticParams() {
  return HEAT_LAYERS.map((l) => ({ layer: l.slug }));
}

export default function Page() {
  return (
    <Suspense fallback={<div className="loading">Loading heatmaps</div>}>
      <HeatmapView />
    </Suspense>
  );
}

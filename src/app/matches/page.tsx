import { Suspense } from "react";
import MatchesView from "@/components/MatchesView";

export default function Page() {
  return (
    <Suspense fallback={<div className="loading">Loading matches</div>}>
      <MatchesView />
    </Suspense>
  );
}

import { Suspense } from "react";
import MatchView from "@/components/MatchView";

export default function Page() {
  return (
    <Suspense fallback={<div className="loading">Loading the match</div>}>
      <MatchView />
    </Suspense>
  );
}

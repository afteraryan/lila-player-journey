import type { Metadata } from "next";
import { Suspense } from "react";
import MatchPage from "@/components/MatchPage";

export const metadata: Metadata = { title: "Match · LILA BLACK" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <main className="page">
          <div className="loading">Loading the match</div>
        </main>
      }
    >
      <MatchPage />
    </Suspense>
  );
}

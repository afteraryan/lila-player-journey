import type { Metadata } from "next";
import MatchesPage from "@/components/MatchesPage";

export const metadata: Metadata = { title: "Matches · LILA BLACK" };

export default function Page() {
  return <MatchesPage />;
}

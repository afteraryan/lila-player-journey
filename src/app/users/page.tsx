import type { Metadata } from "next";
import UsersPage from "@/components/UsersPage";

export const metadata: Metadata = { title: "Users · LILA BLACK" };

export default function Page() {
  return <UsersPage />;
}

import type { Metadata } from "next";

import { getOptionalUser } from "@/lib/auth/require-user";

import { DashboardView } from "./_components/dashboard-view";

export const metadata: Metadata = { title: "Dashboard" };

/** Dashboard (task T051). Every figure comes from the versioned API. */
export default async function DashboardPage() {
  const user = await getOptionalUser();
  const firstName = user?.name?.split(" ")[0] || null;
  return <DashboardView firstName={firstName} />;
}

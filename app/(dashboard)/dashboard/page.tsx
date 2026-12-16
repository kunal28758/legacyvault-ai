import type { Metadata } from "next";

import { getOptionalUser } from "@/lib/auth/require-user";

import { DashboardView } from "./_components/dashboard-view";

export const metadata: Metadata = { title: "Dashboard" };

/** Returns a clean greeting name, never a raw email address. */
function cleanFirstName(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.includes("@")) return null;
  return trimmed.split(/\s+/)[0] || null;
}

/** Dashboard (task T051). Every figure comes from the versioned API. */
export default async function DashboardPage() {
  const user = await getOptionalUser();
  return <DashboardView firstName={cleanFirstName(user?.name)} />;
}

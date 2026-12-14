import type { Metadata } from "next";

import { AdvisorPortal } from "./_components/advisor-portal";

export const metadata: Metadata = {
  title: "Advisor Review",
  robots: { index: false, follow: false },
};

export default function AdvisorPage() {
  return <AdvisorPortal />;
}

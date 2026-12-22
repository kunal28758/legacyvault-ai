import type { Metadata } from "next";

import { PlaybookView } from "./_components/playbook-view";

export const metadata: Metadata = { title: "Digital Playbook & Review" };

export default function PlaybookPage() {
  return <PlaybookView />;
}

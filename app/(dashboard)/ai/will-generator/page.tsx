import type { Metadata } from "next";

import { WillGeneratorView } from "./_components/will-generator-view";

export const metadata: Metadata = { title: "AI Will Studio" };

export default function WillGeneratorPage() {
  return <WillGeneratorView />;
}

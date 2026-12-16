import type { Metadata } from "next";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

import { EmergencyVerifyForm } from "../_components/emergency-verify-form";

export const metadata: Metadata = {
  title: "Verify your request",
  robots: { index: false, follow: false },
};

/** Where the emailed code is entered, and where the decision is waited for. */
export default function EmergencyVerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-36 w-full" />
        </div>
      }
    >
      <EmergencyVerifyForm />
    </Suspense>
  );
}

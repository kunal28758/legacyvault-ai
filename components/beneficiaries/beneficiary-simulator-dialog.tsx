"use client";

import { useState } from "react";
import { AlertTriangle, Eye, FileText, ScrollText, ShieldAlert, Video, Wallet } from "lucide-react";

import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBeneficiaryPreview } from "@/hooks/use-beneficiaries";
import { formatBytes } from "@/lib/format";
import type { BeneficiaryPreviewMode } from "@/lib/types/beneficiary";

interface BeneficiarySimulatorDialogProps {
  beneficiaryId: string | null;
  beneficiaryName?: string;
  onOpenChange: (open: boolean) => void;
}

const MODES: { value: BeneficiaryPreviewMode; label: string }[] = [
  { value: "DIRECT_SHARE", label: "Direct share" },
  { value: "DMS_RELEASE", label: "DMS release" },
  { value: "EMERGENCY_ACCESS", label: "Emergency access" },
];

export function BeneficiarySimulatorDialog({
  beneficiaryId,
  beneficiaryName,
  onOpenChange,
}: BeneficiarySimulatorDialogProps) {
  const [mode, setMode] = useState<BeneficiaryPreviewMode>("DIRECT_SHARE");
  const preview = useBeneficiaryPreview(beneficiaryId, mode);
  const data = preview.data;

  return (
    <Dialog open={Boolean(beneficiaryId)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto glass-strong sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="size-4 text-primary" aria-hidden />
            Recipient view simulator · {data?.beneficiaryName ?? beneficiaryName ?? "Beneficiary"}
          </DialogTitle>
          <DialogDescription>
            Dry-run preview of what this beneficiary would see in the public Access Portal. No link
            is created and no email is sent.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => setMode(v as BeneficiaryPreviewMode)}>
          <TabsList className="flex h-auto w-full flex-wrap sm:grid sm:grid-cols-3">
            {MODES.map((m) => (
              <TabsTrigger key={m.value} value={m.value}>
                {m.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {preview.isPending ? (
          <p className="py-6 text-sm text-muted-foreground">Simulating recipient scope…</p>
        ) : preview.isError ? (
          <p className="py-6 text-sm text-destructive">Could not simulate this view.</p>
        ) : data ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={data.eligible ? "success" : "warning"}>
                {data.eligible ? "Eligible in this mode" : "Not eligible / restricted"}
              </StatusBadge>
              <span className="text-xs text-muted-foreground">
                Encrypted account numbers, credentials, and private notes are always hidden.
              </span>
            </div>

            {data.reasons.length > 0 && (
              <Alert>
                <AlertTriangle className="size-4" />
                <AlertTitle>Access simulation notes</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {data.reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border p-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <FileText className="size-3.5" aria-hidden />
                  Documents ({data.documents.length})
                </p>
                {data.documents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None visible in this mode.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {data.documents.map((doc) => (
                      <li key={doc.id} className="flex justify-between gap-2">
                        <span className="truncate font-medium">{doc.name}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {formatBytes(doc.sizeBytes)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-border p-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Wallet className="size-3.5" aria-hidden />
                  Assets ({data.assets.length})
                </p>
                {data.assets.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None visible in this mode.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {data.assets.map((asset) => (
                      <li key={asset.id} className="flex justify-between gap-2">
                        <span className="truncate font-medium">{asset.name}</span>
                        <span className="shrink-0 text-muted-foreground">{asset.category}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-border p-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Video className="size-3.5" aria-hidden />
                  Video messages ({data.videos.length})
                </p>
                {data.videos.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None playable in this mode.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {data.videos.map((v) => (
                      <li key={v.id} className="flex justify-between gap-2">
                        <span className="truncate font-medium">{v.title}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {v.deliveryCondition}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-border p-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ScrollText className="size-3.5" aria-hidden />
                  Will sections ({data.planSections.length})
                </p>
                {data.planSections.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None shared in this mode.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {data.planSections.map((sec) => (
                      <li key={sec.key} className="flex justify-between gap-2">
                        <span className="truncate font-medium">{sec.key}</span>
                        <span className="text-muted-foreground">
                          {sec.available ? "Ready" : "Not finalized"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {mode === "DMS_RELEASE" && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldAlert className="size-3.5 shrink-0" aria-hidden />
                In live DMS release mode, the trusted contact must also verify a one-time code sent
                to their email before any item opens.
              </p>
            )}
          </div>
        ) : null}

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { LockKeyhole, Unlock } from "lucide-react";
import { toast } from "sonner";

import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { downloadFile } from "@/lib/client/download";
import { decryptZeroKnowledgeEnvelope } from "@/lib/client/zk-crypto";

interface ZkDecryptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentName: string;
  fetchEncryptedText: () => Promise<string>;
}

/**
 * Prompts for the user's zero-knowledge passphrase and decrypts the file
 * strictly in the browser before downloading.
 */
export function ZkDecryptDialog({
  open,
  onOpenChange,
  documentName,
  fetchEncryptedText,
}: ZkDecryptDialogProps) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDecrypt(event: React.FormEvent) {
    event.preventDefault();
    if (!passphrase) return;
    setBusy(true);
    setError(null);
    try {
      const raw = await fetchEncryptedText();
      const { blob, filename } = await decryptZeroKnowledgeEnvelope(raw, passphrase);
      downloadFile(blob, filename);
      toast.success(`Decrypted and downloaded "${filename}"`);
      setPassphrase("");
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not decrypt this file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPassphrase("");
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LockKeyhole className="size-4 text-primary" aria-hidden />
            Decrypt zero-knowledge file
          </DialogTitle>
          <DialogDescription>
            “{documentName}” was encrypted in the browser. Enter the passphrase to decrypt it
            locally — the passphrase never leaves your device.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleDecrypt} className="space-y-4">
          <FormField label="Decryption passphrase" error={error ?? undefined}>
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="password"
                autoComplete="off"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter the passphrase used during upload"
                disabled={busy}
              />
            )}
          </FormField>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || passphrase.length === 0}>
              <Unlock data-icon="inline-start" />
              {busy ? "Decrypting…" : "Decrypt & download"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

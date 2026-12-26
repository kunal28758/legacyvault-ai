"use client";

import { useEffect, useRef, useState } from "react";
import { CircleDot, RotateCcw, Square, UploadCloud, Video } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UploadCancelledError, useUpload, type UploadPhase } from "@/hooks/use-documents";
import { ApiError } from "@/lib/client/api-client";
import { formatBytes } from "@/lib/format";
import type { DeliveryCondition } from "@/lib/types/video";

interface RecordVideoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DELIVERY: { value: DeliveryCondition; label: string }[] = [
  { value: "IMMEDIATE", label: "Immediately (any valid access link)" },
  { value: "DEAD_MAN_SWITCH", label: "Only on Dead Man’s Switch release" },
  { value: "EMERGENCY_ACCESS", label: "Only through emergency access" },
];

function pickMimeType(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "video/webm", extension: ".webm" };
  }
  const candidates = [
    { mimeType: "video/webm;codecs=vp9,opus", base: "video/webm", extension: ".webm" },
    { mimeType: "video/webm;codecs=vp8,opus", base: "video/webm", extension: ".webm" },
    { mimeType: "video/webm", base: "video/webm", extension: ".webm" },
    { mimeType: "video/mp4", base: "video/mp4", extension: ".mp4" },
  ];
  for (const item of candidates) {
    if (MediaRecorder.isTypeSupported(item.mimeType)) {
      return { mimeType: item.base, extension: item.extension };
    }
  }
  return { mimeType: "video/webm", extension: ".webm" };
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RecordVideoDialog({ open, onOpenChange }: RecordVideoDialogProps) {
  const upload = useUpload();
  const [title, setTitle] = useState("");
  const [delivery, setDelivery] = useState<DeliveryCondition>("DEAD_MAN_SWITCH");
  const [stage, setStage] = useState<"idle" | "recording" | "recorded" | "uploading">("idle");
  const [seconds, setSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedType, setRecordedType] = useState<{ mimeType: string; extension: string }>({
    mimeType: "video/webm",
    extension: ".webm",
  });
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>("validating");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const uploadControllerRef = useRef<AbortController | null>(null);

  function stopTracks() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function resetState() {
    uploadControllerRef.current?.abort();
    uploadControllerRef.current = null;
    stopTracks();
    setRecordedBlob(null);
    setRecordedUrl(null);
    setSeconds(0);
    setStage("idle");
    setUploadPercent(0);
    setCameraError(null);
  }

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  useEffect(() => {
    return () => {
      uploadControllerRef.current?.abort();
      stopTracks();
    };
  }, []);

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setCameraError("In-browser video recording is not supported in this browser.");
      return;
    }
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        void liveVideoRef.current.play().catch(() => undefined);
      }

      const chosen = pickMimeType();
      setRecordedType(chosen);
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream, { mimeType: chosen.mimeType });
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: chosen.mimeType });
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedUrl(url);
        setStage("recorded");
      };
      recorderRef.current = recorder;
      recorder.start(500);
      setSeconds(0);
      setStage("recording");
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      stopTracks();
      setCameraError("Camera or microphone permission was denied or no device was found.");
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  async function saveRecording() {
    if (!recordedBlob) return;
    const cleanName = (title.trim() || "video-message").replace(/[^a-z0-9-_]+/gi, "-");
    const file = new File([recordedBlob], `${cleanName}${recordedType.extension}`, {
      type: recordedType.mimeType,
    });

    const controller = new AbortController();
    uploadControllerRef.current = controller;
    setStage("uploading");
    try {
      await upload.mutateAsync({
        kind: "VIDEO",
        file,
        title: title.trim() || "Recorded video message",
        deliveryCondition: delivery,
        signal: controller.signal,
        onProgress: setUploadPercent,
        onPhase: setUploadPhase,
      });
      toast.success("Video message saved to your private vault");
      onOpenChange(false);
    } catch (error) {
      setStage("recorded");
      if (
        error instanceof UploadCancelledError ||
        (error instanceof DOMException && error.name === "AbortError") ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        toast.info("Upload cancelled");
      } else {
        toast.error(error instanceof ApiError ? error.message : "Could not upload recording.");
      }
    } finally {
      uploadControllerRef.current = null;
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && (stage === "recording" || stage === "uploading")) {
          toast.info("Stop recording or wait for the upload to finish first.");
          return;
        }
        if (!next) resetState();
        onOpenChange(next);
      }}
    >
      <DialogContent className="glass-strong sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record a video message</DialogTitle>
          <DialogDescription>
            Record directly in your browser. Nothing is uploaded until you preview and click Save to
            vault.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
            {stage === "recorded" && recordedUrl ? (
              <video src={recordedUrl} controls className="h-full w-full object-contain" />
            ) : (
              <video ref={liveVideoRef} muted playsInline className="h-full w-full object-cover" />
            )}
            {stage === "idle" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/70 p-4 text-center">
                <Video className="size-8 text-primary" aria-hidden />
                <p className="text-sm font-medium">Ready to record from your camera &amp; mic</p>
                {cameraError && <p className="text-xs text-destructive">{cameraError}</p>}
              </div>
            )}
            {stage === "recording" && (
              <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-destructive/50 bg-surface-raised/95 px-2.5 py-1 text-xs font-semibold text-destructive shadow-sm">
                <span className="size-2 rounded-full bg-destructive" />
                REC · {formatDuration(seconds)}
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Title" required>
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Message for my family"
                  disabled={stage === "uploading"}
                />
              )}
            </FormField>
            <FormField label="Deliver when">
              {(fieldProps) => (
                <Select
                  value={delivery}
                  onValueChange={(value) => setDelivery(value as DeliveryCondition)}
                  disabled={stage === "uploading"}
                  items={DELIVERY.map((item) => ({ value: item.value, label: item.label }))}
                >
                  <SelectTrigger id={fieldProps.id}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DELIVERY.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>

          {stage === "recorded" && recordedBlob && (
            <p className="text-xs text-muted-foreground">
              Recorded {formatDuration(seconds)} · {formatBytes(recordedBlob.size)} (
              {recordedType.mimeType})
            </p>
          )}
          {stage === "uploading" && (
            <p className="text-xs text-muted-foreground">
              {uploadPhase === "validating"
                ? "Preparing private upload…"
                : uploadPhase === "uploading"
                  ? `Uploading (${uploadPercent}%)…`
                  : "Verifying & saving to vault…"}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {stage === "idle" && (
              <Button type="button" onClick={() => void startRecording()}>
                <CircleDot data-icon="inline-start" />
                Start recording
              </Button>
            )}
            {stage === "recording" && (
              <Button type="button" variant="destructive" onClick={stopRecording}>
                <Square data-icon="inline-start" />
                Stop recording
              </Button>
            )}
            {stage === "recorded" && (
              <Button type="button" variant="outline" onClick={resetState}>
                <RotateCcw data-icon="inline-start" />
                Retake
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={stage === "recording"}
              onClick={() => {
                if (stage === "uploading") {
                  uploadControllerRef.current?.abort();
                } else {
                  onOpenChange(false);
                }
              }}
            >
              {stage === "uploading" ? "Cancel upload" : "Cancel"}
            </Button>
            <Button
              type="button"
              disabled={stage !== "recorded" || !recordedBlob}
              onClick={() => void saveRecording()}
            >
              <UploadCloud data-icon="inline-start" />
              Save to vault
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

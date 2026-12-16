import { precheckUpload } from "@/lib/uploads/file-types";

export const MAX_CHAT_MESSAGE_CHARS = 4_000;
/** Client-held, session-scoped history sent with each message (ADR-016 § 2). */
export const MAX_CHAT_HISTORY_TURNS = 20;

export const MAX_CHAT_ATTACHMENTS = 3;
/** Largest file sent to the model inline: an image, or a scan that needs OCR. */
export const MAX_AI_INLINE_BYTES = 20 * 1_048_576;

export const AI_READABLE_MIME_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

export const AI_ATTACHMENT_ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt,.csv,.docx,.xlsx,.pptx," +
  [...AI_READABLE_MIME_TYPES].join(",");

export const AI_ATTACHMENT_TYPES_LABEL =
  "PDF, Word, Excel, PowerPoint, text, CSV, or images (JPEG, PNG, WebP, HEIC)";

/**
 * The browser's quick answer for a chosen file: the vault's own upload rules
 * first, then whether the AI can read it. The server enforces both again.
 */
export function precheckChatAttachment(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; mimeType: string } | { ok: false; reason: string } {
  const vault = precheckUpload("DOCUMENT", file);
  if (!vault.ok) return vault;
  if (!AI_READABLE_MIME_TYPES.has(vault.mimeType)) {
    return {
      ok: false,
      reason: `The AI can't read this file type. Attach ${AI_ATTACHMENT_TYPES_LABEL}.`,
    };
  }
  if (vault.mimeType.startsWith("image/") && file.size > MAX_AI_INLINE_BYTES) {
    return { ok: false, reason: "Images must be 20 MB or smaller for the AI to read them." };
  }
  return vault;
}

export const DOCUMENT_ANALYSIS_ACTIONS = [
  "summary",
  "extract",
  "explain",
  "ocr",
  "translate",
] as const;
export type DocumentAnalysisAction = (typeof DOCUMENT_ANALYSIS_ACTIONS)[number];

export const TRANSLATION_LANGUAGES = [
  "English",
  "Hindi",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Arabic",
  "Bengali",
  "Chinese (Simplified)",
  "Japanese",
  "Tamil",
  "Telugu",
  "Marathi",
  "Gujarati",
  "Urdu",
] as const;

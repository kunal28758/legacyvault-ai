import { sanitizeFilename } from "@/lib/uploads/file-types";

/**
 * Client-side Zero-Knowledge file encryption (ADR-013, AES-256-GCM + PBKDF2-SHA256).
 *
 * Files are encrypted purely in the browser via Web Crypto API before upload.
 * The passphrase never leaves the browser. The ciphertext is stored inside a
 * UTF-8 JSON envelope with a `.zk.txt` extension (`text/plain`) so it passes
 * server-side upload validation without weakening magic-byte rules or needing a
 * separate bucket policy.
 */
export const ZK_ENVELOPE_FORMAT = "legacyvault-zk-v1";
export const ZK_ENVELOPE_FORMAT_V2 = "legacyvault-zk-v2";
export const ZK_FILE_SUFFIX = ".zk.txt";
export const MAX_ZK_SOURCE_BYTES = 35 * 1_048_576; // keeps base64 envelope under 50 MB limit

export interface ZkFileEnvelope {
  format: typeof ZK_ENVELOPE_FORMAT | typeof ZK_ENVELOPE_FORMAT_V2;
  alg: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  originalName: string;
  originalMimeType: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 310_000;
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 2_000_000;

function buildZkAad(meta: {
  format: string;
  iterations: number;
  originalName: string;
  originalMimeType: string;
}): ArrayBuffer {
  const canonical = JSON.stringify([
    meta.format,
    meta.iterations,
    meta.originalName,
    meta.originalMimeType,
  ]);
  return toArrayBuffer(new TextEncoder().encode(canonical));
}

function bytesToBase64(bytes: Uint8Array): string {
  const native = bytes as Uint8Array & { toBase64?: () => string };
  if (typeof native.toBase64 === "function") return native.toBase64();
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const Ctor = Uint8Array as typeof Uint8Array & {
    fromBase64?: (value: string) => Uint8Array;
  };
  if (typeof Ctor.fromBase64 === "function") return Ctor.fromBase64(base64);
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer as ArrayBuffer;
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is unavailable in this browser context.");
  }
  const keyMaterial = await subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: toArrayBuffer(salt),
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    usage,
  );
}

export function isZeroKnowledgeFileName(name: string): boolean {
  return name.toLowerCase().endsWith(ZK_FILE_SUFFIX);
}

export async function encryptFileZeroKnowledge(file: File, passphrase: string): Promise<File> {
  if (passphrase.length < 8) {
    throw new Error("Use a passphrase of at least 8 characters.");
  }
  if (file.size > MAX_ZK_SOURCE_BYTES) {
    throw new Error("Zero-knowledge encrypted files must be 35 MB or smaller before encryption.");
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const originalName = sanitizeFilename(file.name, "decrypted-file");
  const originalMimeType = file.type || "application/octet-stream";
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS, ["encrypt"]);
  const plaintext = new Uint8Array(await file.arrayBuffer());
  const additionalData = buildZkAad({
    format: ZK_ENVELOPE_FORMAT_V2,
    iterations: PBKDF2_ITERATIONS,
    originalName,
    originalMimeType,
  });
  const encrypted = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv), additionalData },
      key,
      toArrayBuffer(plaintext),
    ),
  );

  const envelope: ZkFileEnvelope = {
    format: ZK_ENVELOPE_FORMAT_V2,
    alg: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    originalName,
    originalMimeType,
    ciphertext: bytesToBase64(encrypted),
  };

  const baseName = originalName.replace(/\.[^.]+$/, "") || "encrypted-document";
  const json = JSON.stringify(envelope);
  return new File([json], `${baseName}${ZK_FILE_SUFFIX}`, { type: "text/plain" });
}

export function parseZkEnvelope(rawText: string): ZkFileEnvelope | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<ZkFileEnvelope>;
    if (
      (parsed.format !== ZK_ENVELOPE_FORMAT && parsed.format !== ZK_ENVELOPE_FORMAT_V2) ||
      parsed.alg !== "AES-256-GCM" ||
      parsed.kdf !== "PBKDF2-SHA256" ||
      typeof parsed.iterations !== "number" ||
      !Number.isInteger(parsed.iterations) ||
      parsed.iterations < MIN_PBKDF2_ITERATIONS ||
      parsed.iterations > MAX_PBKDF2_ITERATIONS ||
      typeof parsed.salt !== "string" ||
      typeof parsed.iv !== "string" ||
      typeof parsed.ciphertext !== "string" ||
      typeof parsed.originalName !== "string" ||
      (parsed.originalMimeType !== undefined && typeof parsed.originalMimeType !== "string")
    ) {
      return null;
    }
    return {
      ...parsed,
      originalMimeType: parsed.originalMimeType ?? "application/octet-stream",
    } as ZkFileEnvelope;
  } catch {
    return null;
  }
}

export async function decryptZeroKnowledgeEnvelope(
  rawText: string,
  passphrase: string,
): Promise<{ blob: Blob; filename: string }> {
  const envelope = parseZkEnvelope(rawText);
  if (!envelope) {
    throw new Error("This file is not a valid LegacyVault zero-knowledge envelope.");
  }
  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error("This file is not a valid LegacyVault zero-knowledge envelope.");
  }
  if (salt.length !== 16 || iv.length !== 12) {
    throw new Error("This file is not a valid LegacyVault zero-knowledge envelope.");
  }
  const key = await deriveKey(passphrase, salt, envelope.iterations, ["decrypt"]);
  const algorithm: AesGcmParams =
    envelope.format === ZK_ENVELOPE_FORMAT_V2
      ? {
          name: "AES-GCM",
          iv: toArrayBuffer(iv),
          additionalData: buildZkAad({
            format: envelope.format,
            iterations: envelope.iterations,
            originalName: envelope.originalName,
            originalMimeType: envelope.originalMimeType,
          }),
        }
      : { name: "AES-GCM", iv: toArrayBuffer(iv) };

  try {
    const decrypted = await globalThis.crypto.subtle.decrypt(
      algorithm,
      key,
      toArrayBuffer(ciphertext),
    );
    return {
      blob: new Blob([decrypted], {
        type: envelope.originalMimeType || "application/octet-stream",
      }),
      filename: sanitizeFilename(envelope.originalName, "decrypted-file"),
    };
  } catch {
    throw new Error("Incorrect passphrase or corrupted encrypted file.");
  }
}

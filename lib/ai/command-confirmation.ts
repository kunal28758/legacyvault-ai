import "server-only";

import { createHash, createHmac, hkdfSync, randomUUID, timingSafeEqual } from "node:crypto";

import { ApiError } from "@/lib/api/errors";
import { getEnvGroup } from "@/lib/config/env";
import { consumeCopilotConfirmation } from "@/lib/repositories/copilot-replay.repository";
import { SENSITIVE_COPILOT_KINDS, type CopilotCommandKind } from "@/lib/validators/ai.validators";

export { SENSITIVE_COPILOT_KINDS };

const CONFIRMATION_TTL_MS = 10 * 60 * 1000;
const CONSUMED_JTIS = new Map<string, number>();

export interface CopilotReplayStore {
  consume(jti: string, expMs: number): Promise<boolean>;
}

const postgresReplayStore: CopilotReplayStore = {
  consume: consumeCopilotConfirmation,
};

let replayStore: CopilotReplayStore = postgresReplayStore;

/** Test seam; production always uses the atomic PostgreSQL replay store. */
export function setCopilotReplayStore(next: CopilotReplayStore): void {
  replayStore = next;
}

/** Params locked at planning time so tampered payloads cannot be re-submitted. */
export const PARAM_LOCKED_COPILOT_KINDS: ReadonlySet<CopilotCommandKind> = new Set(
  SENSITIVE_COPILOT_KINDS,
);

interface SealedPayload {
  v: 1;
  jti: string;
  userId: string;
  sessionId: string;
  kind: CopilotCommandKind;
  paramsHash: string;
  exp: number;
}

function getSigningSecret(): Buffer {
  let baseKey: Buffer;
  try {
    baseKey = Buffer.from(getEnvGroup("accessCookie").ACCESS_COOKIE_KEY, "base64");
  } catch (err) {
    if (process.env.NODE_ENV === "test") {
      baseKey = Buffer.from("legacyvault-test-copilot-confirmation-signing-key");
    } else {
      throw ApiError.internal(err);
    }
  }
  return Buffer.from(
    hkdfSync("sha256", baseKey, "legacyvault-copilot-confirmation-v1", "hmac-sha256", 32),
  );
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
}

function hashParams(params: Record<string, unknown>): string {
  return createHash("sha256").update(stableJson(params)).digest("hex");
}

function signEncoded(encodedPayload: string): string {
  return createHmac("sha256", getSigningSecret()).update(encodedPayload).digest("base64url");
}

function pruneConsumed(now: number): void {
  if (CONSUMED_JTIS.size < 1_000) return;
  for (const [jti, exp] of CONSUMED_JTIS) {
    if (exp <= now) CONSUMED_JTIS.delete(jti);
  }
}

/** Binds a planned AI command to the user, session, kind, parameters, and 10-minute window. */
export function sealCopilotConfirmation(input: {
  userId: string;
  sessionId: string;
  kind: CopilotCommandKind;
  params?: Record<string, unknown>;
  nowMs?: number;
}): { token: string; expiresAt: string } {
  const now = input.nowMs ?? Date.now();
  const exp = now + CONFIRMATION_TTL_MS;
  const payload: SealedPayload = {
    v: 1,
    jti: randomUUID(),
    userId: input.userId,
    sessionId: input.sessionId,
    kind: input.kind,
    paramsHash: hashParams(input.params ?? {}),
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signEncoded(encoded);
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

/** Returns the Clerk step-up & MFA policy required before consuming a Copilot confirmation. */
export function requiredStepUpForCopilot(
  kind: CopilotCommandKind,
  params?: Record<string, unknown>,
): { mfaPolicy?: "required" | "if_enrolled"; reverification?: "strict" | "multi_factor" } {
  if (kind === "dms_control") return { mfaPolicy: "required", reverification: "multi_factor" };
  if (kind === "dms_check_in") return { mfaPolicy: "if_enrolled", reverification: "multi_factor" };
  if (
    kind === "export_account" ||
    kind === "emergency_decision" ||
    kind === "advisor_review" ||
    kind === "share_document" ||
    kind === "create_emergency_contact"
  ) {
    return { mfaPolicy: "if_enrolled", reverification: "multi_factor" };
  }
  if (
    kind === "will_action" &&
    (params?.action === undefined ||
      params.action === "confirm" ||
      params.action === "finalize_plan")
  ) {
    return { mfaPolicy: "if_enrolled", reverification: "multi_factor" };
  }
  return {};
}

/**
 * Validates a sealed confirmation envelope (without consuming its jti yet) so
 * step-up reverification can run first without burning single-use tokens on cancel.
 */
export function assertValidCopilotConfirmation(input: {
  token: string;
  userId: string;
  sessionId: string;
  kind: CopilotCommandKind;
  params?: Record<string, unknown>;
  nowMs?: number;
}): { jti: string; exp: number } {
  const parts = input.token.split(".");
  if (parts.length !== 2) {
    throw ApiError.forbidden("Invalid confirmation token format.");
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    throw ApiError.forbidden("Invalid confirmation token.");
  }

  const expectedSig = signEncoded(encoded);
  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    throw ApiError.forbidden("Confirmation signature could not be verified.");
  }

  let parsed: SealedPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SealedPayload;
  } catch {
    throw ApiError.forbidden("Malformed confirmation payload.");
  }

  const now = input.nowMs ?? Date.now();
  if (parsed.v !== 1 || !parsed.jti || typeof parsed.exp !== "number") {
    throw ApiError.forbidden("Invalid confirmation payload.");
  }
  if (parsed.exp <= now) {
    throw ApiError.conflict(
      "CONFLICT",
      "Confirmation expired. Ask the copilot to prepare this action again.",
    );
  }
  if (parsed.userId !== input.userId || parsed.sessionId !== input.sessionId) {
    throw ApiError.forbidden("Confirmation does not match the active user session.");
  }
  if (parsed.kind !== input.kind) {
    throw ApiError.forbidden("Action kind does not match the prepared confirmation.");
  }
  if (PARAM_LOCKED_COPILOT_KINDS.has(input.kind)) {
    const incomingHash = hashParams(input.params ?? {});
    if (parsed.paramsHash !== incomingHash) {
      throw ApiError.forbidden("Command parameters were modified after confirmation was prepared.");
    }
  }

  pruneConsumed(now);
  if (CONSUMED_JTIS.has(parsed.jti)) {
    throw ApiError.conflict("DUPLICATE", "This command confirmation was already used.");
  }
  return { jti: parsed.jti, exp: parsed.exp };
}

/**
 * Verifies a sealed confirmation envelope and consumes its single-use jti.
 * Rejects tampered, expired, cross-user/cross-session, parameter-modified,
 * or replayed tokens.
 */
export function verifyAndConsumeCopilotConfirmation(input: {
  token: string;
  userId: string;
  sessionId: string;
  kind: CopilotCommandKind;
  params?: Record<string, unknown>;
  nowMs?: number;
}): { jti: string } {
  const { jti, exp } = assertValidCopilotConfirmation(input);
  CONSUMED_JTIS.set(jti, exp);
  return { jti };
}

export function consumeVerifiedCopilotJti(jti: string, exp: number): void {
  if (CONSUMED_JTIS.has(jti)) {
    throw ApiError.conflict("DUPLICATE", "This command confirmation was already used.");
  }
  CONSUMED_JTIS.set(jti, exp);
}

/**
 * Atomically records a consumed confirmation `jti` across all serverless
 * instances using PostgreSQL. Fails closed (`503`) if the store is unavailable.
 */
export async function consumeVerifiedCopilotJtiAsync(jti: string, exp: number): Promise<void> {
  if (CONSUMED_JTIS.has(jti)) {
    throw ApiError.conflict("DUPLICATE", "This command confirmation was already used.");
  }
  let consumed: boolean;
  try {
    consumed = await replayStore.consume(jti, exp);
  } catch (cause) {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Confirmation replay protection is temporarily unavailable.",
      { cause },
    );
  }
  if (!consumed) {
    throw ApiError.conflict("DUPLICATE", "This command confirmation was already used.");
  }
  CONSUMED_JTIS.set(jti, exp);
}

/** Ensures sensitive credential/secret material never surfaces in AI text output. */
export function stripSecretsFromAiText(text: string): string {
  return text
    .replace(/otpauth:\/\/[^\s)"']+/gi, "[redacted-authenticator-uri]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-token]")
    .replace(
      /\b(?:sk_live|sk_test|pk_live|pk_test|whsec|re)_[A-Za-z0-9_-]{8,}\b/g,
      "[redacted-key]",
    )
    .replace(
      /\b((?:otp|one[- ]time code|verification code|backup code|recovery code|totp secret)\b[\s:=]*(?:is\b[\s:=]*)?)[A-Za-z0-9-]{4,32}\b/gi,
      "$1[redacted]",
    );
}

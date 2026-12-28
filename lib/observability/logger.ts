import "server-only";

import pino, { type Logger } from "pino";

/**
 * Structured JSON logging (task T022, constitution XVI, FR-Q017).
 *
 * Nothing sensitive may be logged: no passwords, tokens, keys, cookies,
 * encrypted envelopes, document content or access-link plaintext. Redaction is
 * applied by path, and `/access` style request paths are scrubbed because the
 * emailed link carries a bearer secret (in the `#t=` fragment; legacy links in
 * `?t=`, which `proxy.ts` redirects).
 */
const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['set-cookie']",
  "res.headers['set-cookie']",
  "headers.authorization",
  "headers.cookie",
  "err.config.headers.authorization",
  "err.request.headers.authorization",
  "password",
  "*.password",
  "token",
  "*.token",
  "tokenHash",
  "*.tokenHash",
  "token_hash",
  "*.token_hash",
  "otp",
  "*.otp",
  "otpHash",
  "*.otpHash",
  "otp_hash",
  "*.otp_hash",
  "verificationCode",
  "*.verificationCode",
  "verification_code",
  "*.verification_code",
  "verificationCodeHash",
  "*.verificationCodeHash",
  "verification_code_hash",
  "*.verification_code_hash",
  "secret",
  "*.secret",
  "apiKey",
  "*.apiKey",
  "api_key",
  "*.api_key",
  "authTag",
  "*.authTag",
  "iv",
  "*.iv",
  "signedUrl",
  "*.signedUrl",
  "downloadUrl",
  "*.downloadUrl",
  "email",
  "*.email",
  "credentials",
  "*.credentials",
  "recoveryInfo",
  "*.recoveryInfo",
  "recovery_info",
  "*.recovery_info",
  "identificationDetails",
  "*.identificationDetails",
  "identification_details",
  "*.identification_details",
  "accountNumber",
  "*.accountNumber",
  "account_number",
  "*.account_number",
  "policyNumber",
  "*.policyNumber",
  "policy_number",
  "*.policy_number",
  "ciphertext",
  "*.ciphertext",
  "content",
  "*.content",
  // AI (ADR-008/016): prompts, questions, answers and document text are
  // personal content and never belong in a log line.
  "prompt",
  "*.prompt",
  "question",
  "*.question",
  "answer",
  "*.answer",
  "history",
  "*.history",
  "documentText",
  "*.documentText",
];

/** `/access?t=…` and `/emergency-access/...` must never appear verbatim in a log. */
export function redactPath(pathname: string): string {
  if (/^\/(api\/v1\/)?access(\/|$|\?)/.test(pathname)) return "/access/[redacted]";
  if (/^\/(api\/v1\/)?emergency-access(\/|$|\?)/.test(pathname))
    return "/emergency-access/[redacted]";
  const [base] = pathname.split("?");
  return base;
}

const level = process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug");

export const logger: Logger = pino({
  level,
  redact: { paths: REDACT_PATHS, censor: "[redacted]" },
  base: { service: "legacyvault" },
  formatters: { level: (label) => ({ level: label }) },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/** Request-scoped child logger; every line carries the correlation id (NFR-OBS-001). */
export function requestLogger(correlationId: string, extra?: Record<string, unknown>): Logger {
  return logger.child({ correlationId, ...extra });
}

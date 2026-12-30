const SECRET_PATTERNS = [
  {
    pattern: /otpauth:\/\/[^\s)"']+/gi,
    brackets: "[redacted-authenticator-uri]",
    speech: "redacted authenticator link",
  },
  {
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    brackets: "[redacted-token]",
    speech: "redacted token",
  },
  {
    pattern: /\b(?:sk_live|sk_test|pk_live|pk_test|whsec|re)_[A-Za-z0-9_-]{8,}\b/g,
    brackets: "[redacted-key]",
    speech: "redacted key",
  },
  {
    pattern:
      /\b((?:otp|one[- ]time code|verification code|backup code|recovery code|totp secret)\b[\s:=]*(?:is\b[\s:=]*)?)[A-Za-z0-9-]{4,32}\b/gi,
    brackets: "$1[redacted]",
    speech: "$1redacted",
  },
] as const;

/** Redacts OTPs, JWTs, API keys, and authenticator URIs from AI text or speech output. */
export function redactSecrets(text: string, mode: "brackets" | "speech"): string {
  let out = text;
  for (const rule of SECRET_PATTERNS) {
    out = out.replace(rule.pattern, rule[mode]);
  }
  return out;
}

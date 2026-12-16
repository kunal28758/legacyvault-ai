import "server-only";

import { NextResponse } from "next/server";

import { stripSecretsFromAiText } from "@/lib/ai/command-confirmation";
import { AIProviderError, type AIStream, type AIUsage } from "@/lib/ai/provider";
import { logger } from "@/lib/observability/logger";
import { toAIApiError } from "@/lib/services/ai/errors";
import type { ChatStreamEvent } from "@/lib/types/ai";

/** Matches incomplete trailing secret patterns so chunk splits never bypass redaction. */
const MAYBE_SECRET_TAIL_RE =
  /(?:otpauth:\S*|eyJ[A-Za-z0-9._-]*|(?:sk_live|sk_test|pk_live|pk_test|whsec|re)_[A-Za-z0-9_-]*|(?:otp|one[- ]time code|verification code|backup code|recovery code|totp secret)\b[\s:=]*(?:is\b[\s:=]*)?[A-Za-z0-9-]{0,32})$/i;

/**
 * Streams model output as newline-delimited JSON (`application/x-ndjson`).
 *
 * One `ChatStreamEvent` per line: `delta` events carry text as it arrives, and
 * the stream always ends with exactly one `done` or `error` event, so the
 * browser never has to guess whether an answer finished. A provider failure
 * mid-answer becomes an `error` event with a safe message; the vendor's text
 * never reaches the client. `withApi()` adds the correlation id and no-store
 * headers to the response.
 */
export function ndjsonStreamResponse(
  stream: AIStream,
  onComplete: (usage: AIUsage) => Promise<void>,
): NextResponse {
  const encoder = new TextEncoder();
  const line = (event: ChatStreamEvent) => encoder.encode(`${JSON.stringify(event)}\n`);

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let pending = "";
      try {
        for await (const text of stream.deltas) {
          pending += text;
          const tail = pending.match(MAYBE_SECRET_TAIL_RE);
          if (tail && tail.index !== undefined && pending.length - tail.index < 512) {
            const safePrefix = stripSecretsFromAiText(pending.slice(0, tail.index));
            pending = pending.slice(tail.index);
            if (safePrefix) controller.enqueue(line({ type: "delta", text: safePrefix }));
          } else {
            const safeChunk = stripSecretsFromAiText(pending);
            pending = "";
            if (safeChunk) controller.enqueue(line({ type: "delta", text: safeChunk }));
          }
        }
        if (pending) {
          controller.enqueue(line({ type: "delta", text: stripSecretsFromAiText(pending) }));
          pending = "";
        }
        const { usage, truncated } = await stream.result;
        controller.enqueue(
          line({ type: "done", truncated, provider: stream.provider, model: stream.model }),
        );
        await onComplete(usage);
      } catch (cause) {
        if (pending) {
          try {
            controller.enqueue(line({ type: "delta", text: stripSecretsFromAiText(pending) }));
          } catch {
            // Stream closed.
          }
          pending = "";
        }
        const cancelled = cause instanceof AIProviderError && cause.kind === "CANCELLED";
        if (!cancelled) logger.warn({ err: cause }, "AI stream failed");
        const error = toAIApiError(cause);
        try {
          controller.enqueue(line({ type: "error", code: error.code, message: error.message }));
        } catch {
          // The client has gone; there is nobody to tell.
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by a cancelled client.
        }
      }
    },
  });

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      // Proxies must not buffer a streamed answer.
      "X-Accel-Buffering": "no",
    },
  });
}

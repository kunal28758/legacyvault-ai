import { scrubBreadcrumb, scrubTelemetryEvent } from "@/lib/client/sensitive-url";

/**
 * Browser observability (ADR-010, T188).
 *
 * Off unless `NEXT_PUBLIC_SENTRY_DSN` is set, and deferred past initial paint
 * so `@sentry/nextjs` does not block critical rendering on first load.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn && typeof window !== "undefined") {
  const initSentry = () => {
    void import("@sentry/nextjs").then((Sentry) => {
      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV,
        tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
        sendDefaultPii: false,
        beforeSend: scrubTelemetryEvent,
        beforeSendTransaction: scrubTelemetryEvent,
        beforeBreadcrumb: scrubBreadcrumb,
      });
    });
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(initSentry, { timeout: 3_000 });
  } else {
    globalThis.setTimeout(initSentry, 1_500);
  }
}

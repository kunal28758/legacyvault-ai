"use client";

import { useEffect } from "react";

/**
 * The last boundary: an error in the root layout itself.
 *
 * It replaces the whole document, so it ships its own `<html>` and no imports
 * from the design system — whatever failed may be the reason the rest cannot
 * render. Plain markup, honest wording, one way forward.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error)).catch(() => {});
  }, [error]);

  return (
    <html lang="en" data-theme="dark">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0b0e14",
          color: "#eaedf2",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "32rem", textAlign: "center" }}>
          <p style={{ fontSize: "13px", color: "#9aa4b5", margin: 0 }}>LegacyVault AI</p>
          <h1 style={{ fontSize: "24px", fontWeight: 500, margin: "12px 0" }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: "15px", lineHeight: "24px", color: "#9aa4b5" }}>
            Nothing in your vault was changed. Reloading usually resolves it; if it does not, the
            reference below identifies this exact failure.
          </p>
          {error.digest && (
            <p
              style={{ fontSize: "12px", color: "#9aa4b5", fontFamily: "ui-monospace, monospace" }}
            >
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "16px",
              padding: "10px 20px",
              borderRadius: "8px",
              border: "1px solid rgba(234, 237, 242, 0.16)",
              background: "#181d27",
              color: "#eaedf2",
              fontSize: "14px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}

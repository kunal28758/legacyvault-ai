/**
 * Triggers a browser download from an in-memory Blob and immediately revokes the
 * object URL so sensitive exports do not linger on the page.
 */
export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  // Defer revoke so iOS Safari/WebKit finishes reading the Blob before cleanup.
  window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

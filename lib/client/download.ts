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
  URL.revokeObjectURL(url);
}

import "server-only";

/**
 * Strips PostgREST `or=` grammar characters from user search input so filters
 * cannot inject extra operators. Wildcards and control characters become spaces.
 */
export function sanitizeSearch(term: string): string {
  return term
    .replace(/[^\p{L}\p{N}\s.@_-]/gu, " ")
    .trim()
    .slice(0, 60);
}

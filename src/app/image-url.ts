/** Model images follow the host's policy and use the same schemes as the workspace's other assets. */
export function imageUrl(value: string | undefined, base = globalThis.document?.baseURI): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    // A malformed notation image leaves the authored type label available (Req 16.1).
  }
}

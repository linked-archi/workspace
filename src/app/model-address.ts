import type { ResolvedConfig } from '../config';

/**
 * Returns the address that the host gives for a model. Returns `undefined` if the host's function throws, or if the
 * address is not an http or https address, because the workspace links to no other kind of page.
 */
export function modelAddressOf(config: ResolvedConfig, id: string, workspaceId: string): string | undefined {
  try {
    const address: unknown = config.modelAddress?.({ id, workspaceId });
    if (typeof address !== 'string' || address.trim() === '') return undefined;
    const url = new URL(address, document.baseURI);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

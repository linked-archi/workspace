import type { WorkspaceErrorCode } from '../errors';

/** The events the element dispatches. All bubble and cross the shadow root (Req 1.4). */
export interface WorkspaceEventMap {
  'la-ready': { readonly model: string | null; readonly version: string | null };
  'la-navigate': { readonly path: string };
  'la-select': { readonly iri: string | null };
  'la-dirty': { readonly dirty: boolean; readonly changes: number };
  'la-change-submitted': { readonly changeSet: string; readonly reviewId?: string };
  'la-error': { readonly code: WorkspaceErrorCode; readonly message: string };
}

export type WorkspaceEventName = keyof WorkspaceEventMap;
export type WorkspaceEvent<K extends WorkspaceEventName> = CustomEvent<WorkspaceEventMap[K]>;
export type Emit = <K extends WorkspaceEventName>(name: K, detail: WorkspaceEventMap[K]) => void;

export function emitter(target: EventTarget): Emit {
  return (name, detail) => {
    target.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  };
}

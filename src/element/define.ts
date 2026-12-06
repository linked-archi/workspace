import { LaWorkspaceElement } from './LaWorkspaceElement';

export const DEFAULT_TAG = 'la-workspace';

/**
 * Registers the element under a tag, once. Registering is the only thing the workspace does to the
 * page outside its own element (Req 1.5).
 */
export function defineLaWorkspace(tagName: string = DEFAULT_TAG): CustomElementConstructor | undefined {
  if (typeof customElements === 'undefined') return undefined;
  const existing = customElements.get(tagName);
  if (existing) return existing;
  // A constructor can be registered once; another tag gets a subclass of its own.
  const constructor = tagName === DEFAULT_TAG ? LaWorkspaceElement : class extends LaWorkspaceElement {};
  customElements.define(tagName, constructor);
  return constructor;
}

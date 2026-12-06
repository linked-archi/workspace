import { inject, type InjectionKey } from 'vue';
import type { ResolvedConfig } from '../config';
import type { Emit } from '../element/events';
import type { Translate } from '../i18n';

export interface WorkspaceContext {
  readonly config: ResolvedConfig;
  readonly emit: Emit;
  readonly t: Translate;
}

export const WorkspaceKey: InjectionKey<WorkspaceContext> = Symbol('la-workspace');

export function useWorkspace(): WorkspaceContext {
  const context = inject(WorkspaceKey);
  if (!context) throw new Error('useWorkspace() is called outside a workspace.');
  return context;
}

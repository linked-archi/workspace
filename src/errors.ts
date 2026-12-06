/** What went wrong, as the workspace reports it in its `la-error` event (Req 1.4). */
export type WorkspaceErrorCode =
  | 'config-invalid'
  | 'source-unavailable'
  | 'source-failed'
  | 'routing-taken'
  | 'internal';

export class WorkspaceError extends Error {
  constructor(readonly code: WorkspaceErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'WorkspaceError';
  }
}

export function toWorkspaceError(error: unknown, code: WorkspaceErrorCode = 'internal'): WorkspaceError {
  if (error instanceof WorkspaceError) return error;
  return new WorkspaceError(code, error instanceof Error ? error.message : String(error), { cause: error });
}

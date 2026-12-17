import type { PlatformGitStatus } from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const REF = /^refs\/heads\/(?:published|work)\/[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const STATES: readonly PlatformGitStatus['workingState'][] = ['absent', 'current', 'behind', 'ahead'];

function sshRepository(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { return new URL(value).protocol === 'ssh:'; } catch { return false; }
}

/** Checks the platform's Git status of one branch before a control acts on a commit it names (Req 9.10). */
export function readGitStatus(value: unknown, branchId: string): PlatformGitStatus {
  const status = value as Partial<PlatformGitStatus> | null;
  const commit = (id: unknown) => id === undefined || (typeof id === 'string' && COMMIT.test(id));
  if (!status || status.branchId !== branchId || typeof status.headVersion !== 'string' || !ID.test(status.headVersion) ||
      !sshRepository(status.publicationRepository) || !sshRepository(status.workingRepository) ||
      typeof status.publicationRef !== 'string' || !REF.test(status.publicationRef) ||
      typeof status.workingRef !== 'string' || !REF.test(status.workingRef) ||
      typeof status.delivered !== 'boolean' || typeof status.startsWorkingRef !== 'boolean' ||
      typeof status.modelFile !== 'string' || !status.modelFile ||
      !commit(status.publishedCommit) || !commit(status.workingCommit) ||
      !STATES.includes(status.workingState as PlatformGitStatus['workingState']) ||
      (status.workingState === 'absent') !== (status.workingCommit === undefined) ||
      (status.delivered && status.publishedCommit === undefined))
    throw new Error('The platform returned an invalid Git status for this branch.');
  return Object.freeze({ ...status }) as PlatformGitStatus;
}

/**
 * A delivery is due while the published branch lacks the branch's version, and also while the platform
 * has still to start the working branch or to move it off changes that are already reviewed.
 */
export const gitDeliveryDue = (status: PlatformGitStatus) => !status.delivered ||
  (status.startsWorkingRef && (status.workingState === 'absent' || status.workingState === 'behind'));

/**
 * The address a person pastes into a Git client for an operator's `ssh://git@host/path.git` binding: the
 * repository's page on the same host. Only a default-port address has one; any other is shown as bound.
 */
export function gitWebAddress(repository: string): string {
  try {
    const url = new URL(repository);
    if (url.protocol !== 'ssh:' || url.port) return repository;
    return `https://${url.hostname}${url.pathname.replace(/\.git$/, '')}`;
  } catch { return repository; }
}

/** `refs/heads/work/main` as the branch name a Git client asks for. */
export const gitBranchName = (ref: string) => ref.replace(/^refs\/heads\//, '');

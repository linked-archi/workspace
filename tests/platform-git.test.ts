import { describe, expect, it } from 'vitest';
import type { PlatformGitStatus } from '../src/sources/model-source';
import { gitBranchName, gitDeliveryDue, gitWebAddress, readGitStatus } from '../src/sources/platform-git';

const COMMIT = 'a'.repeat(40);
const status = () => ({
  branchId: 'work-branch', headVersion: 'first',
  publicationRepository: 'ssh://git@forge.example.test/team/shop-published.git', publicationRef: 'refs/heads/published/diagram-work',
  publishedCommit: COMMIT, delivered: true,
  workingRepository: 'ssh://git@forge.example.test/team/shop-work.git', workingRef: 'refs/heads/work/diagram-work',
  workingCommit: COMMIT, startsWorkingRef: true, modelFile: 'model.trig', workingState: 'current',
});

describe('hosted Git status (Req 9.10)', () => {
  it('accepts the status of the asked branch and freezes it', () => {
    const read = readGitStatus(status(), 'work-branch');
    expect(read).toEqual(status());
    expect(Object.isFrozen(read)).toBe(true);
    const { publishedCommit: _published, workingCommit: _working, ...none } = status();
    expect(readGitStatus({ ...none, delivered: false, workingState: 'absent' }, 'work-branch').workingState).toBe('absent');
    expect(readGitStatus({ ...status(), workingCommit: 'b'.repeat(64), workingState: 'ahead' }, 'work-branch').workingCommit)
      .toBe('b'.repeat(64));
  });

  it('refuses a status that does not hold together', () => {
    const broken: ((value: any) => void)[] = [
      value => { value.branchId = 'other-branch'; },
      value => { value.headVersion = '../first'; },
      value => { value.publicationRepository = 'https://forge.example.test/team/shop-published.git'; },
      value => { value.workingRepository = 'javascript:alert(1)'; },
      value => { value.publicationRef = 'refs/heads/main'; },
      value => { value.workingRef = 'refs/tags/work/diagram-work'; },
      value => { value.publishedCommit = 'HEAD'; },
      value => { value.workingCommit = COMMIT.slice(1); },
      value => { value.workingState = 'diverged'; },
      value => { value.workingState = 'absent'; },
      value => { delete value.workingCommit; },
      value => { delete value.publishedCommit; },
      value => { value.delivered = 'yes'; },
      value => { value.startsWorkingRef = undefined; },
      value => { value.modelFile = ''; },
    ];
    for (const change of broken) {
      const value = status();
      change(value);
      expect(() => readGitStatus(value, 'work-branch')).toThrow('invalid Git status');
    }
    expect(() => readGitStatus(null, 'work-branch')).toThrow('invalid Git status');
  });

  it('offers a delivery while a branch in Git is still to be brought to this version', () => {
    const shown = (change: Partial<PlatformGitStatus>) => ({ ...status(), ...change }) as PlatformGitStatus;
    expect(gitDeliveryDue(shown({}))).toBe(false);
    expect(gitDeliveryDue(shown({ delivered: false }))).toBe(true);
    expect(gitDeliveryDue(shown({ workingState: 'ahead' }))).toBe(false);
    // The platform starts and moves the working branch only where the binding says so.
    expect(gitDeliveryDue(shown({ workingState: 'behind' }))).toBe(true);
    expect(gitDeliveryDue(shown({ workingState: 'absent', workingCommit: undefined }))).toBe(true);
    expect(gitDeliveryDue(shown({ workingState: 'behind', startsWorkingRef: false }))).toBe(false);
  });

  it('names a repository and a branch the way a Git client asks for them', () => {
    expect(gitWebAddress('ssh://git@forge.example.test/team/shop-work.git')).toBe('https://forge.example.test/team/shop-work');
    // Another port has no web address that can be derived.
    expect(gitWebAddress('ssh://git@forge.example.test:2222/team/shop-work.git')).toBe('ssh://git@forge.example.test:2222/team/shop-work.git');
    expect(gitWebAddress('not an address')).toBe('not an address');
    expect(gitBranchName('refs/heads/work/diagram-work')).toBe('work/diagram-work');
  });
});

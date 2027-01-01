// @vitest-environment node
import { createPinia } from 'pinia';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { BundledAssetSource, dereferenceUrl, type AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { quadsOf } from '@linked.archi/kernel/model-manager/version-history.js';
import { expect, it, vi } from 'vitest';
import { useSessionStore } from '../src/stores/session';
import { createStubSource } from '../src/sources/stub-source';
import { openLocal } from '../src/sources/local-source';
import { PlatformScopeError } from '../src/sources/platform-source';
import type { ChangeSet, ModelSource, OpenModel, Page, ElementRow, PlatformGitStatus, PlatformReview, PlatformReviewInspection,
  PlatformReviewSummary, ReviewPolicy, SubmitResult, VersionRef } from '../src/sources/model-source';
import { EditableModel } from '../src/model/editor-session';
import type { MemberDirectory } from '../src/sources/workspace-members';
import type { PublishedSet, PublishedSetList } from '../src/sources/metamodel-sets';
import type { NewSharedReport, SharedReport, SharedReportAccess, SharedReportList } from '../src/sources/shared-reports';
import { fakeIndexedDb } from './fixtures/indexed-db';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

async function stubModel() {
  const source = createStubSource();
  const [summary] = await source.listModels();
  return { source, model: await source.open(summary!.ref) };
}

it('closes a late open after the session has stopped', async () => {
  const { source, model } = await stubModel();
  const entered = deferred<void>();
  const opening = deferred<OpenModel>();
  const close = vi.fn(async () => {});
  const query = vi.fn(model.query);
  const session = useSessionStore(createPinia());
  const starting = session.start({
    ...source,
    open: () => {
      entered.resolve();
      return opening.promise;
    },
  });

  await entered.promise;
  await session.stop();
  opening.resolve({ ...model, close, query });
  await starting;

  expect(close).toHaveBeenCalledOnce();
  expect(query).not.toHaveBeenCalled();
  expect(session.openModel).toBeNull();
});

it('closes an acquired candidate while its inventory request is still outstanding', async () => {
  const { source, model } = await stubModel();
  const entered = deferred<void>();
  const inventory = deferred<Page<ElementRow>>();
  const close = vi.fn(async () => {});
  const session = useSessionStore(createPinia());
  const starting = session.start({
    ...source,
    open: async () => ({
      ...model,
      close,
      query: () => {
        entered.resolve();
        return inventory.promise;
      },
    }),
  });
  await entered.promise;
  expect(session.openModel).toBeNull();
  await session.stop();
  expect(close).toHaveBeenCalledOnce();
  inventory.resolve({ items: [], total: 0, offset: 0 });
  await starting;
  expect(close).toHaveBeenCalledOnce();
  expect(session.openModel).toBeNull();
});

it('keeps the current handle when the replacement cannot be prepared', async () => {
  const { source, model } = await stubModel();
  const closeCurrent = vi.fn(async () => {});
  const closeCandidate = vi.fn(async () => {});
  const current = { ...model, close: closeCurrent };
  const session = useSessionStore(createPinia());
  await session.start({
    ...source,
    open: async () => current,
    importFile: async () => ({
      ...model,
      close: closeCandidate,
      query: async () => { throw new Error('Inventory is unavailable.'); },
    }),
  });

  await session.importFile(new File(['model'], 'model.ttl'));
  expect(session.openModel).toBe(current);
  expect(session.actionError).toBe('Inventory is unavailable.');
  expect(closeCandidate).toHaveBeenCalledOnce();
  expect(closeCurrent).not.toHaveBeenCalled();
  await session.stop();
  expect(closeCurrent).toHaveBeenCalledOnce();
});

it('clears the previous hosted snapshot when refresh can no longer open its graph scope', async () => {
  const { source, model } = await stubModel();
  const close = vi.fn(async () => {});
  const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: model.base.id };
  const platform = {
    branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
    branches: async () => [branch], review: vi.fn(), publish: vi.fn(), previewMerge: vi.fn(),
  };
  const open = vi.fn(source.open).mockResolvedValueOnce({ ...model, platform, close })
    .mockRejectedValueOnce(new PlatformScopeError('The model graph is outside your access.'));
  const session = useSessionStore(createPinia());
  const workspaces = [{ id: 'architecture', name: 'Architecture', models: [{ id: 'shop', current: true }] }];
  await session.start({ ...source, open, modelChoices: async () => workspaces });
  await session.loadModelChoices();
  expect(session.modelChoices).toEqual(workspaces);
  expect(session.openModel).not.toBeNull();

  await session.refreshVersion();

  expect(session.status).toBe('error');
  expect(session.error?.message).toBe('The model graph is outside your access.');
  expect(session.openModel).toBeNull();
  expect(session.branches).toEqual([]);
  expect(session.rows).toEqual([]);
  // The list of models goes too, and can be read again: the account may still open other models (Req 2.7).
  expect(session.modelChoices).toEqual([]);
  expect(session.offersModelChoices).toBe(true);
  expect(close).toHaveBeenCalledOnce();
  await session.stop();
  expect(close).toHaveBeenCalledOnce();
});

it('keeps hosted previews independent of the draft, redacts both sides and drops late results on close', async () => {
  const { source, model } = await stubModel();
  const fixture = await readFile(new URL('./fixtures/archimate32-seed.ttl', import.meta.url), 'utf8');
  const editor = await EditableModel.open(fixture);
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: 'newer' };
  const name = '<http://www.w3.org/2004/02/skos/core#prefLabel>';
  const reviewed = (label: string, phone: string) => parseModelText(`<urn:g> {
    <urn:concept> ${name} "${label}"@en ; <https://schema.org/telephone> "${phone}" .
  }`, 'application/trig');
  const before = reviewed('Originally submitted', '111-private');
  const after = reviewed('Proposed', '222-private');
  const inspection: PlatformReviewInspection = {
    review: { id: 'review', modelId: 'orders', branchId: branch.id, targetVersion: 'earlier',
      state: 'ready', origin: 'workspace', authorId: 'editor' },
    snapshots: { before, after }, added: after, removed: before,
  };
  const late = deferred<PlatformReviewInspection>();
  const review = vi.fn().mockResolvedValueOnce(inspection).mockReturnValueOnce(late.promise);
  const platform = { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
    branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review };
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source, open: async () => ({ ...model, editor, platform, close: async () => editor.dispose() }) });
    await session.loadPlatformReview('review');
    const pinned = session.reviewComparison('platform', false)!;
    expect(pinned.before).toEqual([`<urn:concept> ${name} "Originally submitted"@en .`]);
    expect(pinned.after).toEqual([`<urn:concept> ${name} "Proposed"@en .`]);
    expect(pinned.diff.about['urn:concept'].name).toBe('Proposed');
    expect(JSON.stringify(session.platformReviewDiff)).not.toContain('private');
    editor.rename('https://example.org/acme/orders/order-component', 'Unsubmitted draft');
    expect(session.reviewComparison('local', false)?.diff.lines.added.join()).toContain('Unsubmitted draft');
    expect(session.reviewComparison('platform', true)).toBe(pinned);
    const loading = session.loadPlatformReview('another');
    expect(session.reviewComparison('platform', false)).toBeUndefined();
    await session.stop();
    late.resolve(inspection);
    await loading;
    expect(session.platformReview).toBeUndefined();
    expect(session.reviewComparison('platform', false)).toBeUndefined();
  } finally { await session.stop(); }
}, 10_000);

it('preserves a stale-draft message when background validation starts', async () => {
  const { source, model } = await stubModel();
  const validate = vi.fn(async () => undefined);
  const editor = {
    assetDigests: {}, dataRevision: 0, writable: true,
    contents: () => ({ elements: [] }), changes: () => ({ added: [], removed: [] }),
    subscribe: () => () => {}, validate,
  } as unknown as EditableModel;
  const session = useSessionStore(createPinia());
  await session.start({ ...source, open: async () => ({ ...model, editor }) });
  session.actionError = 'The draft is still open.';

  await session.validate(true);

  expect(validate).toHaveBeenCalledOnce();
  expect(session.actionError).toBe('The draft is still open.');
  await session.stop();
});

it('keeps the newest branch review list and discards late results after close', async () => {
  const { source, model } = await stubModel();
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const summary: PlatformReviewSummary = { id: 'review', branchId: branch.id, targetVersion: model.base.id,
    authorId: 'editor', origin: 'workspace', state: 'published' };
  const older = deferred<readonly PlatformReviewSummary[]>();
  const late = deferred<readonly PlatformReviewSummary[]>();
  const reviews = vi.fn().mockReturnValueOnce(older.promise).mockResolvedValueOnce([summary]).mockReturnValueOnce(late.promise);
  const review = vi.fn().mockResolvedValue({ review: { ...summary, modelId: branch.modelId, state: 'ready' } });
  const platform = { branch, reviews, review, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
    branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn() };
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source, open: async () => ({ ...model, platform }) });
    const oldestRefresh = session.refreshPlatformReviews();
    await session.refreshPlatformReviews();
    older.resolve([{ ...summary, state: 'ready' }]);
    await oldestRefresh;
    await session.loadPlatformReview(summary.id);
    expect(session.platformReview?.state).toBe('ready');
    expect(session.finishedReview).toBe(true);
    expect(session.reviewListStatus).toBe('available');
    const lastRefresh = session.refreshPlatformReviews();
    await session.stop();
    late.resolve([summary]);
    await lastRefresh;
    expect(session.reviewsOnBranch).toEqual([]);
    expect(session.platformReview).toBeUndefined();
  } finally { await session.stop(); }
});

it('keeps a submitted review selectable if direct publication loses its policy', async () => {
  const { source, model } = await stubModel();
  const fixture = await readFile(new URL('./fixtures/archimate32-seed.ttl', import.meta.url), 'utf8');
  const editor = await EditableModel.open(fixture);
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const review = { id: 'review', modelId: 'orders', branchId: branch.id, targetVersion: model.base.id,
    state: 'ready' as const, origin: 'workspace', authorId: 'editor', candidateSha256: '1'.repeat(64) };
  let policy: ReviewPolicy = 'optional';
  const publish = vi.fn(async () => { policy = 'four-eyes'; throw new Error('Review is required again.'); });
  const submit = vi.fn().mockResolvedValue({ status: 'proposed', reviewId: review.id });
  const platform = { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
    branches: async () => [branch], reviews: async () => [review], publish, previewMerge: vi.fn(),
    review: async () => ({ review, added: quadsOf(editor.changes().added), removed: quadsOf(editor.changes().removed) }) };
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source, open: async () => ({ ...model, editor, submit, platform, close: async () => editor.dispose() }),
      capabilities: async () => ({ ...await source.capabilities(), write: 'propose',
        reviewSettings: { workspaceId: 'org', policy, directSave: policy === 'optional' } }) });
    editor.rename('https://example.org/acme/orders/order-component', 'New order name');
    expect(session.canSaveDirect).toBe(true);
    expect(session.dirty).toBe(true);
    await session.submitHosted(' Rename order ', true);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Rename order', origin: 'workspace' }));
    expect(publish).toHaveBeenCalledWith(review, 'direct');
    expect(session.dirty).toBe(false);
    expect(session.actionError).toBe('Review is required again.');
    expect(session.listedReview?.id).toBe(review.id);
    expect(session.canSaveDirect).toBe(false);
  } finally { await session.stop(); }
});

it('releases both handles if a file import finishes after shutdown', async () => {
  const { source, model } = await stubModel();
  const entered = deferred<void>();
  const importing = deferred<OpenModel>();
  const closeCurrent = vi.fn(async () => {});
  const closeCandidate = vi.fn(async () => {});
  const session = useSessionStore(createPinia());
  await session.start({
    ...source,
    open: async () => ({ ...model, close: closeCurrent }),
    importFile: () => {
      entered.resolve();
      return importing.promise;
    },
  });
  const opening = session.importFile(new File(['model'], 'model.ttl'));

  await entered.promise;
  await session.stop();
  expect(closeCurrent).toHaveBeenCalledOnce();
  importing.resolve({ ...model, close: closeCandidate });
  await opening;
  expect(closeCandidate).toHaveBeenCalledOnce();
  expect(session.openModel).toBeNull();
});

it('shows the hosted members, applies a change and reloads a list changed elsewhere (Req 14.4)', async () => {
  const { source, model } = await stubModel();
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const member = (role: 'administrator' | 'curator', self: boolean) => ({
    id: 'oidc-' + (self ? '1' : '2').repeat(64), issuer: 'https://identity.example.test',
    subject: self ? 'admin' : 'curator', self, role, grants: [],
  });
  const directory = (revision: string, own: 'administrator' | 'curator' = 'administrator'): MemberDirectory => ({
    revision: revision.repeat(64), models: [], members: [member(own, true), member('curator', false)],
  });
  let manage = true;
  const members = {
    list: vi.fn(async () => directory('a')),
    add: vi.fn(async () => directory('b')),
    update: vi.fn(async () => directory('c', 'curator')),
    remove: vi.fn(async () => { throw Object.assign(new Error('The workspace members changed.'), { status: 412 }); }),
    invite: vi.fn(async () => ({ directory: directory('e'), invitation: { id: '0f8fad5b-d9cb-469f-a165-70867728950e',
      email: 'new@example.test', link: 'https://platform.example.test/invitations/' + 'T'.repeat(43), expiresAt: '2026-12-17T10:00:00Z' } })),
    revokeInvitation: vi.fn(async () => directory('f')),
  };
  const platform = { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, members,
    branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() };
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source, open: async () => ({ ...model, platform }),
      capabilities: async () => ({ ...await source.capabilities(), administer: manage, ...(manage ? { manageMembers: true } : {}) }) });
    expect(session.canManageMembers).toBe(true);
    expect(await session.changeMembers(api => api.remove('', ''))).toBe(false);
    await session.loadMembers();
    expect(session.memberStatus).toBe('ready');
    expect(session.memberDirectory?.revision).toBe('a'.repeat(64));

    expect(await session.changeMembers((api, revision) => api.add(revision, 'editor', { role: 'editor', grants: [] }))).toBe(true);
    expect(members.add).toHaveBeenCalledWith('a'.repeat(64), 'editor', { role: 'editor', grants: [] });
    expect(session.memberDirectory?.revision).toBe('b'.repeat(64));

    // An invitation's link goes to the caller once; the list shown is the one the platform returned with it.
    let link = '';
    expect(await session.changeMembers(async (api, revision) => {
      const { directory: listed, invitation } = await api.invite(revision, 'new@example.test', { role: 'viewer', grants: [] });
      link = invitation.link;
      return listed;
    })).toBe(true);
    expect(members.invite).toHaveBeenCalledWith('b'.repeat(64), 'new@example.test', { role: 'viewer', grants: [] });
    expect(link).toMatch(/\/invitations\/T{43}$/);
    expect(session.memberDirectory?.revision).toBe('e'.repeat(64));
    expect(await session.changeMembers((api, revision) => api.revokeInvitation(revision, '0f8fad5b-d9cb-469f-a165-70867728950e'))).toBe(true);
    expect(session.memberDirectory?.revision).toBe('f'.repeat(64));

    // The platform's refusal is shown, with the list as it is now.
    members.list.mockResolvedValueOnce(directory('d'));
    expect(await session.changeMembers((api, revision) => api.remove(revision, member('curator', false).id))).toBe(false);
    expect(session.actionError).toBe('The workspace members changed.');
    expect(session.memberDirectory?.revision).toBe('d'.repeat(64));

    // Giving up the account's own administration withdraws the section.
    manage = false;
    expect(await session.changeMembers((api, revision) => api.update(revision, member('administrator', true).id, { role: 'curator', grants: [] }))).toBe(true);
    expect(session.canManageMembers).toBe(false);
    expect(session.capabilities?.administer).toBe(false);
    expect(await session.changeMembers((api, revision) => api.add(revision, 'late', { role: 'viewer', grants: [] }))).toBe(false);
    expect(members.add).toHaveBeenCalledTimes(1);
  } finally { await session.stop(); }
});

it('creates a branch, publishes it to Git and submits Git changes for review (Req 9.10)', async () => {
  const { source, model } = await stubModel();
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const work = { ...branch, id: 'work', name: 'diagram-work' };
  const commit = 'c'.repeat(40);
  const status = (state: PlatformGitStatus['workingState'], delivered = true): PlatformGitStatus => ({
    branchId: 'main', headVersion: model.base.id, delivered, startsWorkingRef: true, modelFile: 'model.trig',
    publicationRepository: 'ssh://git@forge.example.test/team/orders-published.git', publicationRef: 'refs/heads/published/main',
    workingRepository: 'ssh://git@forge.example.test/team/orders-work.git', workingRef: 'refs/heads/work/main',
    ...(delivered ? { publishedCommit: commit } : {}), ...(state === 'absent' ? {} : { workingCommit: commit }), workingState: state,
  });
  const review = { id: 'git-review', modelId: 'orders', branchId: 'main', targetVersion: model.base.id, state: 'blocked',
    origin: 'la-gram', authorId: 'author' } as const;
  const git = {
    canDeliver: true, canSubmit: true,
    status: vi.fn(async () => status('absent', false)),
    deliver: vi.fn(async () => status('current')),
    submit: vi.fn(async () => ({ review })),
  };
  const createBranch = vi.fn(async () => work);
  const opened: string[] = [];
  const platform = (current: typeof branch) => ({ branch: current, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
    branches: async () => [branch, work], reviews: async () => git.submit.mock.calls.length ? [review] : [], createBranch, git,
    publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() });
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source,
      capabilities: async () => ({ ...await source.capabilities(), write: 'propose' as const }),
      open: async ref => {
        opened.push(ref.branchId ?? 'main');
        return { ...model, ref, platform: platform(ref.branchId === 'work' ? work : branch) };
      } });
    expect(session.git).toBe(git);
    expect(session.atCleanHead).toBe(true);
    expect(session.canCreateBranch).toBe(true);

    await session.refreshGitStatus();
    expect(session.gitStatusState).toBe('ready');
    expect(session.gitStatus?.workingState).toBe('absent');
    // Nothing is submitted while the working branch holds no new commit.
    await session.submitGitChanges();
    expect(git.submit).not.toHaveBeenCalled();

    await session.deliverGit();
    expect(git.deliver).toHaveBeenCalledOnce();
    expect(session.gitStatus).toMatchObject({ delivered: true, workingState: 'current' });
    expect(session.notice).toContain('published/main');

    git.status.mockResolvedValue(status('ahead'));
    await session.refreshGitStatus();
    await session.submitGitChanges();
    expect(git.submit).toHaveBeenCalledWith(expect.objectContaining({ workingState: 'ahead', workingCommit: commit }));
    expect(session.platformReview).toMatchObject({ id: 'git-review', origin: 'la-gram' });

    // A refused delivery is shown, with the forge's state read again.
    git.deliver.mockRejectedValueOnce(new Error('The publication repository refused the push.'));
    await session.deliverGit();
    expect(session.actionError).toBe('The publication repository refused the push.');

    git.status.mockRejectedValueOnce(new Error('The Git provider cannot be reached.'));
    await session.refreshGitStatus();
    expect(session.gitStatusState).toBe('error');
    expect(session.gitError).toBe('The Git provider cannot be reached.');
    expect(session.gitStatus).toBeUndefined();

    expect(await session.createBranch('diagram-work')).toBe(true);
    expect(createBranch).toHaveBeenCalledWith('diagram-work');
    expect(opened.at(-1)).toBe('work');
    expect(session.openModel?.platform?.branch.name).toBe('diagram-work');
  } finally { await session.stop(); }
});

it('offers Members and access to an account given administration while its model is open (Req 14.4)', async () => {
  const { source, model } = await stubModel();
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const directory: MemberDirectory = { revision: 'a'.repeat(64), models: [], members: [{
    id: 'oidc-' + '1'.repeat(64), issuer: 'https://identity.example.test', subject: 'promoted', self: true, role: 'administrator', grants: [],
  }] };
  const members = { list: vi.fn(async () => directory), add: vi.fn(), update: vi.fn(), remove: vi.fn(), invite: vi.fn(), revokeInvitation: vi.fn() };
  const platform = { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, members, reviews: async () => [],
    branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() };
  let manage = false;
  const open = vi.fn(async () => ({ ...model, platform }));
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source, open, capabilities: async () => ({
      ...await source.capabilities(), administer: manage, ...(manage ? { manageMembers: true } : {}),
      reviewSettings: { workspaceId: 'architecture', policy: 'four-eyes' as const, directSave: false, manage },
    }) });
    expect(session.canManageMembers).toBe(false);
    await session.loadMembers();
    expect(members.list).not.toHaveBeenCalled();

    // Another administrator promotes the account. Its access is read again with the branch's reviews.
    manage = true;
    await session.refreshPlatformReviews();
    expect(session.capabilities?.administer).toBe(true);
    expect(session.canManageMembers).toBe(true);
    await session.loadMembers();
    expect(session.memberStatus).toBe('ready');
    expect(session.memberDirectory?.members[0]?.subject).toBe('promoted');
    expect(open).toHaveBeenCalledOnce();

    // And loses the section the same way.
    manage = false;
    await session.refreshPlatformReviews();
    expect(session.canManageMembers).toBe(false);
    expect(session.capabilities?.administer).toBe(false);
  } finally { await session.stop(); }
});

it('lists a hosted model\'s shared reports, repeats a change against a list changed elsewhere and follows a refusal (Req 12.15)', async () => {
  const { source, model } = await stubModel();
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const report = (digit: string, own: boolean): SharedReport => ({
    id: `${digit.repeat(8)}-0000-4000-8000-000000000000`, name: 'Roadmap ' + digit, assets: 'c'.repeat(64),
    definition: { kind: 'roadmap', tableOnly: false }, own, authorId: 'oidc-' + (own ? '1' : '2').repeat(64),
    createdAt: '2026-12-11T09:00:00Z',
  });
  const listed = (revision: string, ...reports: SharedReport[]): SharedReportList => ({ revision: revision.repeat(64), reports });
  const refusal = (status: number, code: string) => Object.assign(new Error('Refused.'), { status, code });
  const mine = report('1', true), theirs = report('2', false);
  const share: NewSharedReport = { name: mine.name, assets: mine.assets, definition: mine.definition! };
  let access: SharedReportAccess | undefined = { add: true, manage: false };
  const reports = {
    list: vi.fn(async () => listed('a', theirs)),
    add: vi.fn(async (_revision: string, _report: NewSharedReport) => ({ list: listed('b', mine, theirs), created: mine })),
    remove: vi.fn(async (_revision: string, _id: string) => listed('c', theirs)),
  };
  const platform = { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, sharedReports: reports,
    branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() };
  const capabilities = vi.fn(async () => ({ ...await source.capabilities(), ...(access ? { sharedReports: access } : {}) }));
  const session = useSessionStore(createPinia());
  try {
    await session.start({ ...source, open: async () => ({ ...model, platform }), capabilities });
    expect(session.sharedReportAccess).toEqual({ add: true, manage: false });
    // A change is made against the list on screen: none before it is read.
    expect(await session.shareReport(share)).toBe('failed');
    expect(reports.add).not.toHaveBeenCalled();
    const read = capabilities.mock.calls.length;
    await session.loadSharedReports();
    expect(session.sharedReportStatus).toBe('ready');
    expect(session.sharedReports).toEqual(listed('a', theirs));
    // The account's access is read with the list, so that what is offered follows its role now.
    expect(capabilities).toHaveBeenCalledTimes(read + 1);

    expect(await session.shareReport(share)).toBe('done');
    expect(reports.add).toHaveBeenCalledWith('a'.repeat(64), share);
    expect(session.sharedReports?.revision).toBe('b'.repeat(64));

    // An editor removes what it shared, not another account's; both are refused here before any request.
    expect(await session.removeSharedReport(theirs.id)).toBe('forbidden');
    expect(await session.removeSharedReport(report('9', true).id)).toBe('gone');
    expect(reports.remove).not.toHaveBeenCalled();
    expect(await session.removeSharedReport(mine.id)).toBe('done');
    expect(reports.remove).toHaveBeenCalledWith('b'.repeat(64), mine.id);
    expect(session.sharedReports?.revision).toBe('c'.repeat(64));

    // Someone else changed the list: it is read again and the change repeated once against it.
    reports.add.mockRejectedValueOnce(refusal(412, 'report_definitions_changed'));
    reports.list.mockResolvedValueOnce(listed('d', theirs, report('3', false)));
    expect(await session.shareReport(share)).toBe('done');
    expect(reports.add).toHaveBeenLastCalledWith('d'.repeat(64), share);
    expect(session.sharedReports?.revision).toBe('b'.repeat(64));
    // Changed again under the repeat: the refusal is reported with the list as it is now.
    reports.add.mockRejectedValueOnce(refusal(412, 'report_definitions_changed')).mockRejectedValueOnce(refusal(412, 'report_definitions_changed'));
    reports.list.mockResolvedValueOnce(listed('d', theirs)).mockResolvedValueOnce(listed('e', theirs));
    const adds = reports.add.mock.calls.length;
    expect(await session.shareReport(share)).toBe('changed');
    expect(reports.add).toHaveBeenCalledTimes(adds + 2);
    expect(session.sharedReports?.revision).toBe('e'.repeat(64));
    expect(session.sharedReportStatus).toBe('ready');

    // A name already shared: the list shows whose.
    reports.add.mockRejectedValueOnce(refusal(409, 'report_definition_exists'));
    reports.list.mockResolvedValueOnce(listed('f', mine, theirs));
    expect(await session.shareReport(share)).toBe('exists');
    expect(session.sharedReports?.revision).toBe('f'.repeat(64));
    // A definition someone removed first.
    reports.remove.mockRejectedValueOnce(refusal(404, 'not_found'));
    reports.list.mockResolvedValueOnce(listed('a', theirs));
    expect(await session.removeSharedReport(mine.id)).toBe('gone');
    expect(session.sharedReports?.revision).toBe('a'.repeat(64));

    // A name the platform does not take, and no answer at all, leave the list on screen as it is.
    const lists = reports.list.mock.calls.length;
    reports.add.mockRejectedValueOnce(refusal(400, 'invalid_request'));
    expect(await session.shareReport(share)).toBe('invalid');
    reports.add.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await session.shareReport(share)).toBe('failed');
    expect(reports.list).toHaveBeenCalledTimes(lists);
    expect(session.sharedReports?.revision).toBe('a'.repeat(64));
    expect(session.sharedReportBusy).toBe(false);

    // A change still in flight when another version opens says how it ended and touches nothing of the new session.
    const late = deferred<{ list: SharedReportList; created: SharedReport }>();
    reports.add.mockReturnValueOnce(late.promise);
    const sharing = session.shareReport(share);
    expect(session.sharedReportBusy).toBe(true);
    expect(await session.removeSharedReport(theirs.id)).toBe('forbidden');
    await session.refreshVersion();
    expect(session.sharedReports).toBeUndefined();
    expect(session.sharedReportStatus).toBe('idle');
    expect(session.sharedReportBusy).toBe(false);
    late.resolve({ list: listed('b', mine, theirs), created: mine });
    expect(await sharing).toBe('done');
    expect(session.sharedReports).toBeUndefined();
    await session.loadSharedReports();
    expect(session.sharedReports?.revision).toBe('a'.repeat(64));

    // A curator removes another account's definition.
    access = { add: true, manage: true };
    await session.loadSharedReports();
    expect(await session.removeSharedReport(theirs.id)).toBe('done');
    expect(reports.remove).toHaveBeenLastCalledWith('a'.repeat(64), theirs.id);

    // The account is made a viewer: the platform refuses, and the session reads what it may do now.
    access = { add: false, manage: false };
    reports.add.mockRejectedValueOnce(refusal(403, 'forbidden'));
    expect(await session.shareReport(share)).toBe('forbidden');
    expect(session.sharedReportAccess).toEqual({ add: false, manage: false });
    expect(session.sharedReportStatus).toBe('ready');
    const refused = reports.add.mock.calls.length;
    expect(await session.shareReport(share)).toBe('forbidden');
    expect(reports.add).toHaveBeenCalledTimes(refused);

    // And then limited to some of the model's graphs: the list is refused and no longer offered.
    access = undefined;
    reports.list.mockRejectedValueOnce(refusal(403, 'forbidden'));
    await session.loadSharedReports();
    expect(session.sharedReports).toBeUndefined();
    expect(session.sharedReportStatus).toBe('error');
    expect(session.sharedReportAccess).toBeUndefined();
    const after = reports.list.mock.calls.length;
    await session.loadSharedReports();
    expect(reports.list).toHaveBeenCalledTimes(after);
  } finally { await session.stop(); }
});

const SHOP = 'https://example.org/acme/shop/';
const SET_BASE = 'https://platform.qualification.example.org/meta/acme/architecture/operations/1.0.0/';
const SET_MANIFEST = SET_BASE + 'metamodel#ServiceOperations';
const BUNDLED_PIN = { id: 'la-gram-bundled', sha256: '0'.repeat(64) };

/**
 * A hosted model on the bundled assets whose workspace published one set. Every version opens with the kernel's
 * own editor; a draft on the set declares the set's metamodels as the platform source does (Req 14.6).
 */
async function adoptable(access: { adopt: boolean; directSave?: boolean } = { adopt: true }) {
  const stub = createStubSource();
  const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
  const seed = await readFile(join(kernel, 'fixtures/interoperability/shop-seed.ttl'), 'utf8');
  const documents = new Map(await Promise.all(['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(async part =>
    [SET_BASE + part, await readFile(new URL(`./fixtures/metamodel-set/service-operations-${part}.ttl`, import.meta.url), 'utf8')] as const)));
  const bundled = new BundledAssetSource();
  const assetSource: AssetSource = { kind: 'chain', fetch: async iri => {
    const text = documents.get(dereferenceUrl(iri));
    if (text === undefined) return iri.startsWith(SET_BASE) ? null : bundled.fetch(iri);
    return { documentIri: iri, text, format: 'text/turtle', origin: 'uploaded' };
  } };
  const set: PublishedSet = {
    id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: SET_BASE, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
    documents: [...documents.keys()].map(iri => ({ iri, sha256: 'd'.repeat(64) })),
    metamodels: [{ iri: SET_MANIFEST, name: 'Service operations', version: '1.0.0' }],
  };
  const pinned = { id: set.id, sha256: set.sha256 };
  const state = {
    /** The version the branch is at: `second` is the one a publication of the adoption makes. */
    head: 'first',
    adopt: access.adopt,
    /** The next opening of a version fails with this, as a platform that cannot be reached does. */
    failOpen: undefined as Error | undefined,
    /** The next request for a draft on the set is refused with this. */
    refuseAdoption: undefined as Error | undefined,
    /** Done once while the next version is being opened: what a member does in the time a request takes. */
    whileOpening: undefined as (() => void) | undefined,
    review: 'ready' as PlatformReview['state'],
    reviews: [] as PlatformReviewSummary[],
  };
  const opened: { readonly kind: 'published' | 'adopting'; readonly version: string; readonly handle: OpenModel;
    readonly close: ReturnType<typeof vi.fn> }[] = [];
  const submit = vi.fn(async (_change: ChangeSet): Promise<SubmitResult> => {
    state.reviews = [{ id: 'adoption', branchId: 'main', targetVersion: state.head, authorId: 'administrator',
      origin: 'workspace', state: state.review }];
    return { status: 'proposed', reviewId: 'adoption' };
  });
  const publish = vi.fn(async (_review: PlatformReview, _mode?: 'direct'): Promise<VersionRef> => {
    state.head = 'second';
    return { id: 'second' };
  });
  const sets = {
    list: vi.fn(async (): Promise<PublishedSetList> => ({
      publish: false, check: false, namespace: SET_BASE.replace('operations/1.0.0/', ''), sets: [set],
    })),
    publish: vi.fn(),
    check: vi.fn(),
  };

  async function open(adopted?: PublishedSet): Promise<OpenModel> {
    if (state.failOpen) {
      const failure = state.failOpen;
      state.failOpen = undefined;
      throw failure;
    }
    const editor = await EditableModel.open(seed, 'shop.ttl', { assetSource });
    if (adopted) await editor.declareMetamodels(adopted.metamodels.map(metamodel => metamodel.iri));
    const local = await openLocal(editor);
    state.whileOpening?.();
    state.whileOpening = undefined;
    const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: state.head };
    const close = vi.fn(local.close);
    const handle: OpenModel = {
      ...local, ref: { iri: editor.iri, branchId: branch.id }, base: { id: branch.headVersion }, readOnly: false, close, submit,
      platform: {
        branch, assetBundle: branch.headVersion === 'second' ? pinned : BUNDLED_PIN,
        ...(adopted ? { adoption: pinned } : {}),
        // A model takes a set once, from the bundled assets, at the head of a branch.
        ...(!adopted && branch.headVersion === 'first' ? { adoptMetamodelSet: async (chosen: PublishedSet) => {
          const refusal = state.refuseAdoption;
          state.refuseAdoption = undefined;
          if (refusal) throw refusal;
          return open(chosen);
        } } : {}),
        metamodelSets: sets,
        branches: async () => [branch],
        reviews: async () => state.reviews,
        review: async () => ({
          review: { id: 'adoption', modelId: 'shop', branchId: 'main', targetVersion: branch.headVersion, state: state.review,
            origin: 'workspace', authorId: 'administrator', ...(state.review === 'ready' ? { candidateSha256: '1'.repeat(64) } : {}),
            ...(adopted ? { assetBundle: pinned } : {}) },
          added: quadsOf(editor.changes().added), removed: quadsOf(editor.changes().removed),
        }),
        publish, previewMerge: vi.fn(),
      },
    };
    opened.push({ kind: adopted ? 'adopting' : 'published', version: branch.headVersion, handle, close });
    return handle;
  }

  const capabilities = vi.fn(async () => ({
    ...await stub.capabilities(), write: 'propose' as const, metamodelSets: { publish: false, adopt: state.adopt },
    reviewSettings: { workspaceId: 'architecture', policy: (access.directSave ? 'optional' : 'four-eyes') as ReviewPolicy,
      directSave: access.directSave === true },
  }));
  const given: ModelSource = {
    ...stub, capabilities, open: async () => open(),
    listModels: async () => [{ ref: { iri: SHOP + 'model', branchId: 'main' }, label: 'Acme online shop', latest: { id: state.head } }],
  };
  const session = useSessionStore(createPinia());
  const declarations = (store = session) => store.editor!.changes().added.filter(line => line.includes('modelConformsToMetamodel'));
  /** As the Administration screen does: the list is read for the open model, and a set of it is adopted. */
  const adopt = async (store = session) => {
    await store.loadMetamodelSets();
    return store.adoptMetamodelSet(store.metamodelSets!.sets[0]!);
  };
  // The checkpoint of a draft is written after the edit that made it.
  const written = () => new Promise<void>(resolve => setTimeout(resolve));
  return { adopt, capabilities, declarations, given, opened, pinned, publish, session, set, sets, state, submit, written };
}

it('opens a draft of a hosted model on a set of its workspace, and ends it with the version as it is published (Req 14.6)', async () => {
  const { adopt, declarations, given, opened, pinned, session, set, state } = await adoptable();
  try {
    await session.start(given);
    expect(session.offersSetAdoption).toBe(true);
    expect(session.adoption).toBeUndefined();
    // A set is adopted from the list the platform gave for this workspace, at the head of the branch, with no draft.
    expect(await session.adoptMetamodelSet(set)).toEqual({ outcome: 'failed' });
    await session.loadMetamodelSets();
    const [listed] = session.metamodelSets!.sets;
    expect(await session.adoptMetamodelSet({ ...listed! })).toEqual({ outcome: 'failed' });
    session.editor!.rename(SHOP + 'web-shop', 'Storefront');
    expect(session.atCleanHead).toBe(false);
    expect(await session.adoptMetamodelSet(listed!)).toEqual({ outcome: 'failed' });
    await session.discard();
    expect(session.dirty).toBe(false);
    expect(opened).toHaveLength(1);

    expect(await session.adoptMetamodelSet(listed!)).toEqual({ outcome: 'adopting' });
    expect(opened.map(one => one.kind)).toEqual(['published', 'adopting']);
    expect(session.openModel).toBe(opened[1]!.handle);
    expect(opened[0]!.close).toHaveBeenCalledOnce();
    expect(session.adoption).toEqual(pinned);
    // The draft is the declaration: one statement more, and the set's metamodel among those the session names.
    expect(session.dirty).toBe(true);
    expect(declarations()).toEqual([expect.stringContaining(`<${SET_MANIFEST}>`)]);
    expect(session.metamodels).toContain(SET_MANIFEST);
    expect(session.canUndo).toBe(false);
    expect(session.busy).toBe(false);
    // One set for a model: no other is offered while the draft adopts one, and the branch is not read again under it.
    expect(session.offersSetAdoption).toBe(false);
    expect(await adopt()).toEqual({ outcome: 'forbidden' });
    await session.refreshVersion();
    expect(opened).toHaveLength(2);

    // The version cannot be opened: the draft stays as it is, with its declaration and its edits.
    session.editor!.rename(SHOP + 'web-shop', 'Storefront');
    state.failOpen = new TypeError('Failed to fetch');
    await session.discard();
    expect(session.actionError).toBe('Failed to fetch');
    expect(session.openModel).toBe(opened[1]!.handle);
    expect(opened[1]!.close).not.toHaveBeenCalled();
    expect(declarations()).toHaveLength(1);
    expect(session.editor!.labelOf(SHOP + 'web-shop')).toBe('Storefront');

    // Discarding the draft ends the adoption: the version opens as it is published, and can take a set again.
    await session.discard();
    expect(session.actionError).toBe('');
    expect(opened.map(one => one.kind)).toEqual(['published', 'adopting', 'published']);
    expect(session.openModel).toBe(opened[2]!.handle);
    expect(opened[1]!.close).toHaveBeenCalledOnce();
    expect(session.adoption).toBeUndefined();
    expect(session.dirty).toBe(false);
    expect(session.metamodels).not.toContain(SET_MANIFEST);
    expect(session.editor!.labelOf(SHOP + 'web-shop')).not.toBe('Storefront');
    expect(session.offersSetAdoption).toBe(true);
    // Nothing of the ended draft is offered when the set is adopted again.
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    expect(session.recovery).toBeUndefined();
  } finally { await session.stop(); }
}, 30_000);

it('keeps the draft of an adoption for recovery on its set, and ends what was kept with the adoption (Req 14.6)', async () => {
  const { adopt, declarations, given, pinned, session, written } = await adoptable();
  try {
    await session.start(given);
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    session.editor!.rename(SHOP + 'web-shop', 'Storefront');
    await written();
  } finally { await session.stop(); }

  // A draft that a closed page left is offered where it was made: on the set, once the set is adopted again.
  const later = useSessionStore(createPinia());
  try {
    await later.start(given);
    expect(later.recovery).toBeUndefined();
    expect(await adopt(later)).toEqual({ outcome: 'adopting' });
    expect(later.recovery).toBeDefined();
    expect(later.editor!.labelOf(SHOP + 'web-shop')).not.toBe('Storefront');
    await later.recover();
    expect(later.actionError).toBe('');
    expect(later.recovery).toBeUndefined();
    expect(later.editor!.labelOf(SHOP + 'web-shop')).toBe('Storefront');
    expect(declarations(later)).toHaveLength(1);
    expect(later.adoption).toEqual(pinned);
    await written();
  } finally { await later.stop(); }

  // Offered again and not taken: ending the adoption ends what was kept of it too.
  const last = useSessionStore(createPinia());
  try {
    await last.start(given);
    expect(await adopt(last)).toEqual({ outcome: 'adopting' });
    expect(last.recovery).toBeDefined();
    await last.discard();
    expect(last.adoption).toBeUndefined();
    expect(last.recovery).toBeUndefined();
    expect(await adopt(last)).toEqual({ outcome: 'adopting' });
    expect(last.recovery).toBeUndefined();
  } finally { await last.stop(); }
}, 60_000);

it('keeps the draft of an adoption for the signed-in account, and recovers it once the set is adopted again (Req 14.6, WD-95)', async () => {
  const browser = fakeIndexedDb();
  const { adopt, declarations, given, session } = await adoptable();
  const hosted: ModelSource = { ...given, draftScope: () => ({ service: 'https://platform.example.org', account: 'oidc-ana', model: 'shop' }) };
  const later = useSessionStore(createPinia());
  try {
    await session.start(hosted);
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    session.editor!.rename(SHOP + 'web-shop', 'Storefront');
    await session.stop();
    expect(browser.keys()).toHaveLength(1);

    // The published version has other metamodels than the draft, which stays where it is.
    await later.start(hosted);
    expect(later.keptDraftFit(later.keptDrafts[0]!).otherMetamodels).toBe(true);
    expect(await adopt(later)).toEqual({ outcome: 'adopting' });
    expect(later.keptDraftFit(later.keptDrafts[0]!).otherMetamodels).toBe(false);
    await later.recoverKept(later.keptDrafts[0]!, '');
    expect(later.actionError).toBe('');
    expect(later.editor!.labelOf(SHOP + 'web-shop')).toBe('Storefront');
    expect(declarations(later)).toHaveLength(1);
    expect(browser.keys()).toHaveLength(1);

    // Ending the adoption ends its draft, which is not offered on the version that opens in its place.
    await later.discard();
    expect(later.adoption).toBeUndefined();
    expect(later.keptDrafts).toEqual([]);
    expect(browser.keys()).toEqual([]);
  } finally {
    await session.stop();
    await later.stop();
    vi.unstubAllGlobals();
  }
}, 60_000);

it('ends the draft of an adoption once its change is submitted, and keeps it while the change is held back (Req 14.6)', async () => {
  const { adopt, declarations, given, opened, pinned, session, state, submit, written } = await adoptable();
  try {
    await session.start(given);
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    session.editor!.rename(SHOP + 'web-shop', 'Storefront');
    await written();

    // A change the platform holds back is still the draft's to correct.
    state.review = 'blocked';
    await session.submitHosted(' Adopt the service operations set ');
    expect(submit).toHaveBeenCalledOnce();
    const [sent] = submit.mock.calls[0]!;
    expect(sent).toMatchObject({ intent: 'propose', origin: 'workspace', base: { id: 'first' }, message: 'Adopt the service operations set' });
    expect(sent.trig).toContain(`<${SET_MANIFEST}>`);
    expect(session.platformReview).toMatchObject({ id: 'adoption', state: 'blocked', assetBundle: pinned });
    expect(session.openModel).toBe(opened[1]!.handle);
    expect(session.adoption).toEqual(pinned);
    expect(declarations()).toHaveLength(1);

    // Ready, and the version cannot be opened: the draft stays, and the review shown is the submitted one.
    state.review = 'ready';
    state.failOpen = new TypeError('Failed to fetch');
    await session.submitHosted();
    expect(session.actionError).toBe('Failed to fetch');
    expect(session.notice).toBe('Changes submitted. Open Reviews on this branch to inspect them.');
    expect(session.openModel).toBe(opened[1]!.handle);
    expect(opened[1]!.close).not.toHaveBeenCalled();
    expect(declarations()).toHaveLength(1);
    expect(session.editor!.labelOf(SHOP + 'web-shop')).toBe('Storefront');
    expect(session.platformReview).toMatchObject({ id: 'adoption', state: 'ready' });
    // The branch's reviews are read again whether or not the version opened.
    expect(session.reviewsOnBranch.map(item => [item.id, item.state])).toEqual([['adoption', 'ready']]);
    expect(session.listedReview?.id).toBe('adoption');

    // Ready, and edited while the version was being opened: the draft is no longer what was submitted, and stays.
    state.whileOpening = () => session.editor!.rename(SHOP + 'web-shop', 'Edited while it was sent');
    await session.submitHosted();
    expect(session.actionError).toBe('');
    expect(session.openModel).toBe(opened[1]!.handle);
    expect(opened.map(one => one.kind)).toEqual(['published', 'adopting', 'published']);
    expect(opened[2]!.close).toHaveBeenCalledOnce();
    expect(opened[1]!.close).not.toHaveBeenCalled();
    expect(session.editor!.labelOf(SHOP + 'web-shop')).toBe('Edited while it was sent');
    expect(declarations()).toHaveLength(1);
    expect(session.platformReview).toMatchObject({ id: 'adoption', state: 'ready' });

    // Ready: the model is on the set once the change is published. Until then the version opens as it is
    // published, with the submitted review over it.
    await session.submitHosted();
    expect(session.actionError).toBe('');
    expect(submit).toHaveBeenCalledTimes(4);
    expect(opened.map(one => one.kind)).toEqual(['published', 'adopting', 'published', 'published']);
    expect(session.openModel).toBe(opened[3]!.handle);
    expect(opened[1]!.close).toHaveBeenCalledOnce();
    expect(session.adoption).toBeUndefined();
    expect(session.dirty).toBe(false);
    expect(session.metamodels).not.toContain(SET_MANIFEST);
    expect(session.platformReview).toMatchObject({ id: 'adoption', state: 'ready', assetBundle: pinned });
    expect(session.platformReviewDiff?.added.some(line => line.includes(SET_MANIFEST))).toBe(true);
    expect(session.reviewListStatus).toBe('available');
    expect(session.listedReview?.id).toBe('adoption');
    expect(session.notice).toBe('Changes submitted. Open Reviews on this branch to inspect them.');
    // What was submitted is no draft to recover.
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    expect(session.recovery).toBeUndefined();
  } finally { await session.stop(); }
}, 30_000);

it('opens the version that pins the set once an adoption is published directly (Req 14.6)', async () => {
  const { adopt, declarations, given, opened, pinned, publish, session, state } = await adoptable({ adopt: true, directSave: true });
  try {
    await session.start(given);
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    expect(session.canSaveDirect).toBe(true);

    // Refused, and the version cannot be opened either: the refusal is what is reported, over the draft as it was.
    publish.mockRejectedValueOnce(new Error('Review is required again.'));
    state.failOpen = new TypeError('Failed to fetch');
    await session.submitHosted('Adopt', true);
    expect(session.actionError).toBe('Review is required again.');
    expect(session.openModel).toBe(opened[1]!.handle);
    expect(declarations()).toHaveLength(1);
    expect(session.listedReview?.id).toBe('adoption');

    // Refused: the review waits on the branch, over the version as it is published.
    publish.mockRejectedValueOnce(new Error('Review is required again.'));
    await session.submitHosted('Adopt', true);
    expect(session.actionError).toBe('Review is required again.');
    expect(session.notice).toBe('Open Reviews on this branch to check the status of your submitted changes.');
    expect(opened.map(one => one.kind)).toEqual(['published', 'adopting', 'published']);
    expect(session.openModel).toBe(opened[2]!.handle);
    expect(session.adoption).toBeUndefined();
    expect(session.dirty).toBe(false);
    expect(session.platformReview).toMatchObject({ id: 'adoption', assetBundle: pinned });
    expect(session.listedReview?.id).toBe('adoption');

    // Published: the branch is at a version that pins the set, and that version is the one open.
    expect(await adopt()).toEqual({ outcome: 'adopting' });
    await session.submitHosted('Adopt', true);
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'adoption', assetBundle: pinned }), 'direct');
    expect(session.actionError).toBe('');
    expect(session.notice).toBe('Saved to branch main · second');
    expect(opened.at(-1)).toMatchObject({ kind: 'published', version: 'second' });
    expect(session.openModel).toBe(opened.at(-1)!.handle);
    expect(opened.at(-2)!.close).toHaveBeenCalledOnce();
    expect(session.openModel!.platform!.assetBundle).toEqual(pinned);
    expect(session.adoption).toBeUndefined();
    expect(session.dirty).toBe(false);
    // A model on a set takes no other.
    expect(session.offersSetAdoption).toBe(false);
    expect(await adopt()).toEqual({ outcome: 'forbidden' });
  } finally { await session.stop(); }
}, 30_000);

it('says how an adoption ended when the set is refused, and reads the account\'s access and the list again (Req 14.6)', async () => {
  const { adopt, capabilities, given, opened, session, sets, state } = await adoptable();
  try {
    await session.start(given);
    for (const [status, code, outcome] of [[403, 'forbidden', 'forbidden'], [404, 'not_found', 'gone']] as const) {
      await session.loadMetamodelSets();
      const read = [capabilities.mock.calls.length, sets.list.mock.calls.length];
      state.refuseAdoption = Object.assign(new Error('Refused.'), { status, code });
      expect(await session.adoptMetamodelSet(session.metamodelSets!.sets[0]!)).toEqual({ outcome });
      // The account's role, or the workspace's list, is not what this session showed: both are read again.
      expect([capabilities.mock.calls.length, sets.list.mock.calls.length]).toEqual([read[0]! + 1, read[1]! + 1]);
      expect(session.metamodelSetStatus).toBe('ready');
    }
    // Anything else is reported in the words it came with: a set whose documents do not load, for one.
    state.refuseAdoption = new Error('The metamodel could not be loaded. Missing shapes.');
    expect(await adopt()).toEqual({ outcome: 'failed', reason: 'The metamodel could not be loaded. Missing shapes.' });
    state.failOpen = new TypeError('Failed to fetch');
    expect(await adopt()).toEqual({ outcome: 'failed', reason: 'Failed to fetch' });
    expect(opened).toHaveLength(1);
    expect(session.openModel).toBe(opened[0]!.handle);
    expect(opened[0]!.close).not.toHaveBeenCalled();
    expect(session.busy).toBe(false);
    expect(session.actionError).toBe('');

    // An account that lost the right is offered nothing and asks for nothing.
    state.adopt = false;
    await session.refreshPlatformReviews();
    expect(session.offersSetAdoption).toBe(false);
    state.refuseAdoption = new Error('Not asked.');
    expect(await adopt()).toEqual({ outcome: 'forbidden' });
    expect(state.refuseAdoption).toBeDefined();
    state.refuseAdoption = undefined;

    // A draft that opens after the workspace was closed is released, and not reported as open.
    state.adopt = true;
    await session.refreshPlatformReviews();
    state.whileOpening = () => { void session.stop(); };
    expect(await adopt()).toEqual({ outcome: 'failed' });
    expect(opened.map(one => one.kind)).toEqual(['published', 'adopting']);
    expect(opened[1]!.close).toHaveBeenCalledOnce();
    expect(session.openModel).toBeNull();
  } finally { await session.stop(); }
}, 30_000);

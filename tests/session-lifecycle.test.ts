// @vitest-environment node
import { createPinia } from 'pinia';
import { readFile } from 'node:fs/promises';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { quadsOf } from '@linked.archi/kernel/model-manager/version-history.js';
import { expect, it, vi } from 'vitest';
import { useSessionStore } from '../src/stores/session';
import { createStubSource } from '../src/sources/stub-source';
import { PlatformScopeError } from '../src/sources/platform-source';
import type { OpenModel, Page, ElementRow, PlatformReviewInspection, PlatformReviewSummary, ReviewPolicy } from '../src/sources/model-source';
import { EditableModel } from '../src/model/editor-session';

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
  await session.start({ ...source, open });
  expect(session.openModel).not.toBeNull();

  await session.refreshVersion();

  expect(session.status).toBe('error');
  expect(session.error?.message).toBe('The model graph is outside your access.');
  expect(session.openModel).toBeNull();
  expect(session.branches).toEqual([]);
  expect(session.rows).toEqual([]);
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
});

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

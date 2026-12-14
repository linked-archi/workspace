import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import ReviewScreen from '../src/features/review/ReviewScreen.vue';
import { createTranslator } from '../src/i18n';
import type { EditableModel } from '../src/model/editor-session';
import type { PublishedSet, PublishedSetList } from '../src/sources/metamodel-sets';
import type { OpenModel, PlatformReview } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

const WORKSPACE = 'https://platform.qualification.example.org/meta/acme/architecture/';
const SET: PublishedSet = {
  id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: `${WORKSPACE}operations/1.0.0/`, publishedAt: '2026-12-11T09:00:00Z',
  documents: [{ iri: `${WORKSPACE}operations/1.0.0/metamodel#`, sha256: 'd'.repeat(64) }],
  metamodels: [{ iri: `${WORKSPACE}operations/1.0.0/metamodel#ServiceOperations`, name: 'Service operations', version: '1.0.0' }],
};
const PIN = { id: SET.id, sha256: SET.sha256 };
const DRAFT = 'Submitting it asks for the model to be put on that set. Discarding it ends the adoption.';
const EFFECT = 'Once it is published, every later version of this branch is read and checked with that set. '
  + 'Until then, terms of the set are shown here by their addresses.';

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/**
 * The Review screen over a hosted model. `adopting`: the open draft is one that adopts the set. `lists`: what
 * the workspace's list of sets answers for this account, or nothing where the account is given no list.
 * `review`: the review the platform returns.
 */
async function screen(setup: { adopting?: boolean; lists?: PublishedSetList | Error; review?: PlatformReview }) {
  const source = createStubSource();
  const [summary] = await source.listModels();
  const model = await source.open(summary!.ref);
  const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
  const sets = {
    list: vi.fn(async () => {
      if (!setup.lists || setup.lists instanceof Error) throw setup.lists ?? new Error('Not listed.');
      return setup.lists;
    }),
    publish: vi.fn(),
  };
  // Enough of an editor for the screen: a draft of one statement, as an adoption's declaration is.
  const editor = {
    assetDigests: {}, dataRevision: 0, writable: true, history: [], future: [],
    contents: () => ({ elements: [] }),
    changes: () => ({ added: setup.adopting ? ['<urn:model> <urn:conforms> <urn:metamodel> .'] : [], removed: [] }),
    draftComparison: () => undefined, subscribe: () => () => {}, dispose: () => {},
  } as unknown as EditableModel;
  const opened: OpenModel = { ...model, editor, platform: {
    branch, assetBundle: { id: 'la-gram-bundled', sha256: '0'.repeat(64) }, metamodelSets: sets,
    ...(setup.adopting ? { adoption: PIN } : {}),
    branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(),
    review: vi.fn(async () => ({ review: setup.review! })),
  } };
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({ ...source, open: async () => opened, capabilities: async () => ({
    ...await source.capabilities(), write: 'propose' as const,
    ...(setup.lists ? { metamodelSets: { publish: false, adopt: true } } : {}),
  }) });
  mounted = createApp(ReviewScreen);
  mounted.use(pinia);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const notices = () => [...root.querySelectorAll('.law-review-adoption')].map(item => item.textContent?.replace(/\s+/g, ' ').trim());
  return { notices, root, session, sets };
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

const review = (over: Partial<PlatformReview> = {}): PlatformReview => ({
  id: 'adoption', modelId: 'orders', branchId: 'main', targetVersion: 'first', state: 'ready', origin: 'workspace',
  authorId: 'administrator', candidateSha256: '1'.repeat(64), ...over,
});
const listed: PublishedSetList = { publish: false, namespace: WORKSPACE, sets: [SET] };

it('says above its actions that the open draft adopts a set, by the set\'s address where the workspace lists it (Req 14.6)', async () => {
  const named = await screen({ adopting: true, lists: listed });
  expect(named.session.dirty).toBe(true);
  // The list is read for the notice: the screen is opened without passing through Administration.
  expect(named.sets.list).toHaveBeenCalledOnce();
  expect(named.notices()).toEqual([`This draft adopts the metamodel set at ${SET.namespace}. ${DRAFT}`]);
  // The notice comes before the buttons it is about.
  const notice = named.root.querySelector('.law-review-adoption')!;
  const submit = [...named.root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Submit for review')!;
  expect(notice.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  mounted!.unmount();
  mounted = undefined;
  await stop!();

  // A list that cannot be read takes the address away, not the notice.
  const unnamed = await screen({ adopting: true, lists: new Error('The platform cannot be reached.') });
  expect(unnamed.sets.list).toHaveBeenCalledOnce();
  expect(unnamed.notices()).toEqual([`This draft adopts a metamodel set of the workspace. ${DRAFT}`]);
});

it('says in a review that the change puts the model on a set, and what a reviewer sees until then (Req 14.6)', async () => {
  // A reviewer whose account is given the workspace's list reads the set's address.
  const named = await screen({ lists: listed, review: review({ assetBundle: PIN }) });
  expect(named.notices()).toEqual([]);
  // Nothing of the workspace's sets is asked for until a set is named.
  expect(named.sets.list).not.toHaveBeenCalled();
  await named.session.loadPlatformReview('adoption');
  await settle();
  expect(named.sets.list).toHaveBeenCalledOnce();
  expect(named.notices()).toEqual([`This change puts the model on the metamodel set at ${SET.namespace}. ${EFFECT}`]);
  // The notice is part of the review it is about.
  expect(named.root.querySelector('.law-review-adoption')!.closest('section.law-panel')!.textContent).toContain('adoption');
  mounted!.unmount();
  mounted = undefined;
  await stop!();

  // An account that is given no list is told the same, without the address.
  const unnamed = await screen({ review: review({ assetBundle: PIN }) });
  await unnamed.session.loadPlatformReview('adoption');
  await settle();
  expect(unnamed.sets.list).not.toHaveBeenCalled();
  expect(unnamed.notices()).toEqual([`This change puts the model on a metamodel set of its workspace. ${EFFECT}`]);
  mounted!.unmount();
  mounted = undefined;
  await stop!();

  // A change that names no set says nothing of one, and reads nothing of the workspace's sets.
  const plain = await screen({ lists: listed, review: review() });
  await plain.session.loadPlatformReview('adoption');
  await settle();
  expect(plain.session.platformReview?.id).toBe('adoption');
  expect(plain.notices()).toEqual([]);
  expect(plain.sets.list).not.toHaveBeenCalled();
});

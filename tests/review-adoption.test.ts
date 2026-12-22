import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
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
  id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: `${WORKSPACE}operations/1.0.0/`, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
  documents: [{ iri: `${WORKSPACE}operations/1.0.0/metamodel#`, sha256: 'd'.repeat(64) }],
  metamodels: [{ iri: `${WORKSPACE}operations/1.0.0/metamodel#ServiceOperations`, name: 'Service operations', version: '1.0.0' }],
};
const PIN = { id: SET.id, sha256: SET.sha256 };
// Revision 2 at the address of the set: its form of the set's type names the tier otherwise and has the support hours.
const LATER: PublishedSet = { ...SET, id: 'e'.repeat(64), sha256: 'f'.repeat(64), revision: 2, publishedAt: '2026-12-15T09:00:00Z' };
const LATER_PIN = { id: LATER.id, sha256: LATER.sha256 };
const TYPE = `${SET.namespace}onto#SupportedApplication`;
const TIER = `${SET.namespace}onto#supportTier`;
const FORMS: Readonly<Record<string, readonly { path: string; label: string; minCount: number }[]>> = {
  [SET.id]: [{ path: TIER, label: 'Support tier', minCount: 1 }],
  [LATER.id]: [{ path: TIER, label: 'Support level', minCount: 1 }, { path: `${SET.namespace}onto#supportHours`, label: 'Support hours', minCount: 0 }],
};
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
 * `review`: the review the platform returns. `onSet`: the open version is on revision 1 of the set, and the
 * account may move it to another revision where `lists` lets it adopt.
 */
async function screen(setup: { adopting?: boolean; lists?: PublishedSetList | Error; review?: PlatformReview; onSet?: boolean;
  adopt?: boolean }) {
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
    check: vi.fn(),
  };
  // Enough of an editor for the screen, on the bundled assets or on a revision of the set: a draft of one
  // statement, as an adoption's declaration is, or of none, as a move to another revision is.
  const editorOn = (revision?: string) => ({
    assetDigests: {}, dataRevision: 0, writable: true, history: [], future: [],
    contents: () => ({ elements: [] }), types: () => (revision ? [{ iri: TYPE, label: 'Supported application' }] : []),
    labelOf: (iri: string) => iri === TYPE ? 'Supported application' : iri,
    inventoryFields: (type: string) => (type === TYPE && revision ? FORMS[revision] ?? [] : []),
    changes: () => ({ added: setup.adopting ? ['<urn:model> <urn:conforms> <urn:metamodel> .'] : [], removed: [] }),
    draftComparison: () => undefined, subscribe: () => () => {}, dispose: () => {},
  }) as unknown as EditableModel;
  // The head of the branch, as the platform source opens it: as it is published, or as the draft of a move.
  const version = (adoption?: NonNullable<OpenModel['platform']>['adoption']): OpenModel => ({
    ...model, editor: editorOn(setup.onSet ? adoption?.id ?? SET.id : undefined), close: vi.fn(async () => undefined), platform: {
      branch, assetBundle: setup.onSet ? PIN : { id: 'la-gram-bundled', sha256: '0'.repeat(64) }, metamodelSets: sets,
      ...(adoption ? { adoption } : {}),
      ...(setup.onSet && !adoption ? { moveToRevision: move } : {}),
      branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(),
      review: vi.fn(async () => ({ review: setup.review! })),
    } });
  const move = vi.fn(async (set: PublishedSet) => version({ id: set.id, sha256: set.sha256, from: PIN }));
  const opened = version(setup.adopting ? PIN : undefined);
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({ ...source, open: async () => opened, capabilities: async () => ({
    ...await source.capabilities(), write: 'propose' as const,
    ...(setup.lists ? { metamodelSets: { publish: false, adopt: setup.adopt ?? true } } : {}),
  }) });
  mounted = createApp(ReviewScreen);
  mounted.use(pinia);
  // Review reads the address's query, for a review that Home links to.
  mounted.use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] }));
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const notices = () => [...root.querySelectorAll('.law-review-adoption')].map(item => item.textContent?.replace(/\s+/g, ' ').trim());
  const forms = () => [...root.querySelectorAll('section.law-stack')].filter(item => item.querySelector('h2, h3')?.textContent ===
    'What the revision changes in the forms').map(item => ({
    heading: item.querySelector('h2, h3')!.tagName.toLowerCase(),
    lines: [...item.querySelectorAll('p, li')].map(line => line.textContent?.replace(/\s+/g, ' ').trim()),
  }));
  return { forms, move, notices, opened, root, session, sets };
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
const listed: PublishedSetList = { publish: false, check: false, namespace: WORKSPACE, sets: [SET] };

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

it('says above its actions that the open draft moves the model to another revision, and what that changes in the forms (Req 14.6, PD-16)', async () => {
  const { forms, move, notices, opened, root, session, sets } = await screen({ onSet: true, lists: { ...listed, sets: [SET, LATER] } });
  // Nothing is said of a set until one is named: the version is on its set, and no draft moves it.
  expect(notices()).toEqual([]);
  expect(forms()).toEqual([]);
  await session.loadMetamodelSets();
  expect(session.pinnedSet).toBe(SET);
  expect(session.revisionsToMoveTo).toEqual([LATER]);

  // The forms are read from the version on its revision and from the draft on the other one.
  expect(await session.moveToRevision(LATER)).toEqual({ outcome: 'moving', revision: 2 });
  await settle();
  expect(move).toHaveBeenCalledExactlyOnceWith(LATER);
  expect(session.openModel).not.toBe(opened);
  expect([session.moving, session.dirty, session.submittable]).toEqual([true, false, true]);
  expect(notices()).toEqual([`This draft moves the model from revision 1 to revision 2 of the metamodel set at ${SET.namespace}. ` +
    'Nothing else in the model changes. Submitting it asks for the move. Discarding it keeps the model on revision 1.']);
  expect(forms()).toEqual([{ heading: 'h2', lines: [
    'Supported application: Support hours is added to the form.',
    'Supported application: Support tier is now named Support level.',
  ] }]);
  // A draft that changes no statement is still submitted and discarded: it changes the pin.
  const button = (name: string) => [...root.querySelectorAll('button')].find(item => item.textContent?.trim() === name)!;
  expect(button('Submit for review').disabled).toBe(false);
  expect(button('Discard draft').disabled).toBe(false);
  expect(root.textContent).not.toContain('No unsaved changes.');
  expect(sets.list).toHaveBeenCalledTimes(2);
});

it('says in a review that the change moves the model to another revision, and what that changes in the forms (Req 14.6, PD-16)', async () => {
  const lists = { ...listed, sets: [SET, LATER] };
  // A reviewer who may move the model reads the forms of the revision from the head of the branch opened on it.
  const reviewer = await screen({ onSet: true, lists, review: review({ assetBundle: LATER_PIN }) });
  await reviewer.session.loadPlatformReview('adoption');
  await settle();
  expect(reviewer.notices()).toEqual([`This change moves the model from revision 1 to revision 2 of the metamodel set at ${SET.namespace}. ` +
    'Once it is published, every later version of this branch is read and checked with that revision.']);
  expect(reviewer.move).toHaveBeenCalledExactlyOnceWith(LATER);
  const read = await reviewer.move.mock.results[0]!.value as OpenModel;
  // The head opened for the forms is let go; the version the reviewer has open stays open.
  expect(read.close).toHaveBeenCalledOnce();
  expect(reviewer.session.openModel).toBe(reviewer.opened);
  expect(reviewer.session.moving).toBe(false);
  expect(reviewer.forms()).toEqual([{ heading: 'h3', lines: [
    'Supported application: Support hours is added to the form.',
    'Supported application: Support tier is now named Support level.',
  ] }]);
  // The forms are part of the review they are about.
  expect(reviewer.root.querySelector('h3')!.closest('section.law-panel')!.textContent).toContain('adoption');
  mounted!.unmount();
  mounted = undefined;
  await stop!();

  // A reviewer who may not move the model reads the move, without the forms.
  const reader = await screen({ onSet: true, lists, adopt: false, review: review({ assetBundle: LATER_PIN }) });
  await reader.session.loadPlatformReview('adoption');
  await settle();
  expect(reader.notices()).toEqual([expect.stringContaining('moves the model from revision 1 to revision 2')]);
  expect(reader.move).not.toHaveBeenCalled();
  expect(reader.forms()).toEqual([]);
  mounted!.unmount();
  mounted = undefined;
  await stop!();

  // Where the forms cannot be read, the move is told all the same.
  const failing = await screen({ onSet: true, lists, review: review({ assetBundle: LATER_PIN }) });
  failing.move.mockRejectedValueOnce(new Error('The platform cannot be reached.'));
  await failing.session.loadPlatformReview('adoption');
  await settle();
  expect(failing.notices()).toEqual([expect.stringContaining('moves the model from revision 1 to revision 2')]);
  expect(failing.forms()).toEqual([]);
  expect(failing.session.openModel).toBe(failing.opened);
});

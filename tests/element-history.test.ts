import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import ElementScreen from '../src/features/element/ElementScreen.vue';
import { historyItem, type HistoryContext } from '../src/features/element/history-words';
import { createTranslator } from '../src/i18n';
import { EditableModel } from '../src/model/editor-session';
import { openLocal } from '../src/sources/local-source';
import type { HistoryEntry, HistoryPage, OpenModel, PlatformReviewSummary } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

const t = createTranslator('en');
const SHOP = 'https://example.org/acme/shop/';
const AM = 'https://meta.linked.archi/archimate4/onto#';
const PAYMENTS = SHOP + 'payments';
const LABEL = 'http://www.w3.org/2004/02/skos/core#prefLabel';
const DEFINITION = 'http://www.w3.org/2004/02/skos/core#definition';
const EMAIL = 'https://schema.org/email';
const ME = 'oidc-' + 'a'.repeat(64);
const OTHER = 'oidc-' + 'c'.repeat(64);
const PROGRAM = 'svc-' + 'b'.repeat(64);
const PUBLISHED_AT = '2026-12-22T10:00:00Z';
const DATE = new Date(PUBLISHED_AT).toLocaleString('en');

describe("the words of an element's History (Req 7.7, WD-88)", () => {
  const context = (changes: Partial<HistoryContext> = {}): HistoryContext => ({
    t, formats: 'en', identity: { actorId: ME }, showContactDetails: false,
    fieldLabel: path => ({ [LABEL]: 'Name', [DEFINITION]: 'Definition', [EMAIL]: 'E-mail' })[path] ?? path,
    isContactProperty: path => path === EMAIL,
    conceptLabel: iri => ({ [SHOP + 'hosting']: 'Hosting', [SHOP + 'card-payment']: 'Card payment' })[iri] ?? iri,
    relationshipType: types => types.includes(AM + 'Serving') ? 'Serving' : undefined,
    opensReview: id => id === 'on-branch',
    ...changes,
  });
  const entry = (fields: Partial<HistoryEntry> = {}): HistoryEntry => ({ id: 'version-2', parents: ['version-1'], changes: [], ...fields });

  it('titles a version by its message, else by its origin, and says when it was published, by whom and from where', () => {
    expect(historyItem(entry({ publishedAt: PUBLISHED_AT, origin: 'workspace', authorId: ME, message: 'Rename Payments' }),
      PAYMENTS, context())).toMatchObject({ title: 'Rename Payments', line: `${DATE} · You · Workspace` });
    // Without a message, the title names the origin. A program is named by its service principal's name.
    expect(historyItem(entry({ publishedAt: PUBLISHED_AT, origin: 'la-gram', authorId: PROGRAM, authorName: 'Nightly import' }),
      PAYMENTS, context())).toMatchObject({ title: 'la-gram changes', line: `${DATE} · Nightly import (program)` });
    // Another person is named by name, and without a name as Member with the end of the id.
    expect(historyItem(entry({ origin: 'merge', authorId: OTHER, authorName: 'Robin Example' }), PAYMENTS, context()))
      .toMatchObject({ title: 'Merge changes', line: 'Robin Example' });
    expect(historyItem(entry({ origin: 'merge', authorId: OTHER }), PAYMENTS, context()).line).toBe('Member cccc');
    expect(historyItem(entry({ origin: 'merge', authorId: OTHER }), PAYMENTS, context({ showContactDetails: true })).line).toBe('Member cccc');
    // The date is written in the format that the screen gives, and in the browser's own when it gives none.
    expect(historyItem(entry({ publishedAt: PUBLISHED_AT }), PAYMENTS, context({ formats: 'de-DE' })).line)
      .toBe(new Date(PUBLISHED_AT).toLocaleString('de-DE'));
    expect(new Date(PUBLISHED_AT).toLocaleString('de-DE')).not.toBe(DATE);
    expect(historyItem(entry({ publishedAt: PUBLISHED_AT }), PAYMENTS, context({ formats: undefined })).line)
      .toBe(new Date(PUBLISHED_AT).toLocaleString());
    expect(historyItem(entry({ message: 'Imported by hand' }), PAYMENTS, context()).title).toBe('Imported by hand');
    expect(historyItem(entry(), PAYMENTS, context()).title).toBe('Published changes');
  });

  it("names the element's changed fields as its form does, without a contact field while contact details are hidden", () => {
    const changed = entry({ changes: [{ subject: PAYMENTS, kind: 'element', status: 'changed', properties: [LABEL, EMAIL, DEFINITION] }] });
    expect(historyItem(changed, PAYMENTS, context()).changes).toEqual(['Changed: Name, Definition']);
    expect(historyItem(changed, PAYMENTS, context({ showContactDetails: true })).changes).toEqual(['Changed: Name, E-mail, Definition']);
    const contactOnly = entry({ changes: [{ subject: PAYMENTS, kind: 'element', status: 'changed', properties: [EMAIL] }] });
    expect(historyItem(contactOnly, PAYMENTS, context()).changes).toEqual(['Changed']);
    expect(historyItem(entry({ changes: [{ subject: PAYMENTS, kind: 'element', status: 'removed' }] }), PAYMENTS, context()).changes)
      .toEqual(['Removed']);
  });

  it('names a relationship by its type and the element at its other end, after the change of the element itself', () => {
    const item = historyItem(entry({ changes: [
      { subject: SHOP + 'hosting-serves-payments', kind: 'relationship', status: 'added', types: [AM + 'Serving'],
        source: SHOP + 'hosting', target: PAYMENTS },
      { subject: SHOP + 'payments-realizes-card-payment', kind: 'relationship', status: 'removed', types: [AM + 'Realization'],
        source: PAYMENTS, target: SHOP + 'card-payment' },
      { subject: PAYMENTS, kind: 'element', status: 'added' },
    ] }), PAYMENTS, context());
    expect(item.changes).toEqual([
      'Added',
      'Relationship added: Serving from Hosting',
      // A type the model does not know as a relationship's: the relationship is named instead.
      `Relationship removed: ${SHOP}payments-realizes-card-payment to Card payment`,
    ]);
  });

  it('says who published a version when that was not its author', () => {
    expect(historyItem(entry({ authorId: ME, publishedBy: ME }), PAYMENTS, context()).publisher).toBeUndefined();
    expect(historyItem(entry({ authorId: OTHER, publishedBy: ME }), PAYMENTS, context()).publisher).toBe('Published by you');
    // The source gives who published a version by id alone.
    expect(historyItem(entry({ authorId: ME, publishedBy: OTHER }), PAYMENTS, context()).publisher).toBe('Published by Member cccc');
    // An id of another form, as a host's own source can give it, is shown only with contact details.
    expect(historyItem(entry({ authorId: ME, publishedBy: 'robin@example.test' }), PAYMENTS, context()).publisher)
      .toBe('Published by another member');
    expect(historyItem(entry({ authorId: ME, publishedBy: 'robin@example.test' }), PAYMENTS, context({ showContactDetails: true })).publisher)
      .toBe('Published by robin@example.test');
  });

  it("shows the element as added in the model's first version, and a version that did not record its changes", () => {
    expect(historyItem({ id: 'version-1', parents: [], publishedAt: PUBLISHED_AT }, PAYMENTS, context()))
      .toEqual({ id: 'version-1', title: "The model's first version", line: DATE, changes: ['Added'] });
    expect(historyItem({ id: 'version-2', parents: ['version-1'], origin: 'workspace', recorded: false }, PAYMENTS, context()).changes)
      .toEqual(['What this version changed was not recorded.']);
  });

  it('offers to open a review only when Review can open it', () => {
    expect(historyItem(entry({ review: 'on-branch' }), PAYMENTS, context()).review).toBe('on-branch');
    expect(historyItem(entry({ review: 'elsewhere' }), PAYMENTS, context())).not.toHaveProperty('review');
  });
});

const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const shop = readFileSync(join(kernel, 'fixtures/interoperability/archimate4-demo.trig'), 'utf8');
let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

/**
 * The fact sheet of Payments in the shop, opened as a hosted model whose source answers History with `pages`, at
 * the History tab. `history: false` opens it on a source without History. The branch lists `reviews`.
 */
async function historyTab(setup: { pages?: (element: string, before?: string) => Promise<HistoryPage>; history?: boolean;
  reviews?: readonly PlatformReviewSummary[]; element?: string }) {
  const editor = await EditableModel.open(shop, 'shop.trig');
  const stub = createStubSource();
  const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: 'first' };
  const history = vi.fn(setup.pages ?? (async () => ({ versions: [], unrecorded: false })));
  const reviews = vi.fn(async () => setup.reviews ?? []);
  const opened: OpenModel = {
    ...await openLocal(editor), ref: { iri: editor.iri, branchId: branch.id }, base: { id: 'first' }, readOnly: true, history,
    platform: {
      branch, assetBundle: { id: 'la-gram-bundled', sha256: '0'.repeat(64) }, branches: async () => [branch], reviews,
      review: vi.fn(), publish: vi.fn(), previewMerge: vi.fn(),
    },
  };
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({ ...stub, open: async () => opened, capabilities: async () => ({
    ...await stub.capabilities(), history: setup.history ?? true, identity: { actorId: ME },
  }) });
  const empty = { render: () => null };
  const router = createRouter({ history: createMemoryHistory(), routes: [
    ...['inventory', 'diagrams', 'review'].map(name => ({ path: '/' + name, name, component: empty })),
    { path: '/element', name: 'element', component: ElementScreen },
    { path: '/', component: empty },
  ] });
  await router.push({ name: 'element', query: { iri: setup.element ?? PAYMENTS, tab: 'history' } });
  mounted = createApp(ElementScreen);
  mounted.use(pinia);
  mounted.use(router);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t, emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const panel = () => root.querySelector('.law-history');
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const entries = () => [...panel()?.querySelectorAll('ol > li') ?? []].map(item => ({
    title: text(item.querySelector('h3')),
    lines: [...item.querySelectorAll(':scope > p')].map(text),
    changes: [...item.querySelectorAll('ul > li')].map(text),
    link: item.querySelector('a')?.getAttribute('href') ?? undefined,
  }));
  const older = () => [...panel()?.querySelectorAll('button') ?? []].find(button => text(button) === 'Show older changes');
  return { history, reviews, root, router, session, panel, text, entries, older };
}

describe("the fact sheet's History tab (Req 7.7, WD-88)", { timeout: 10_000 }, () => {
  it('lists what each version changed in the element, newest first, and reads older versions on request', async () => {
    const first: HistoryPage = {
      versions: [
        { id: 'version-3', parents: ['version-2'], publishedAt: PUBLISHED_AT, publishedBy: OTHER, origin: 'workspace', authorId: ME,
          message: 'Rename Payments', changes: [{ subject: PAYMENTS, kind: 'element', status: 'changed', properties: [LABEL] }] },
        { id: 'version-2', parents: ['version-1'], origin: 'la-gram', authorId: PROGRAM, authorName: 'Nightly import',
          changes: [{ subject: SHOP + 'hosting-serves-payments', kind: 'relationship', status: 'added', types: [AM + 'Serving'],
            source: SHOP + 'hosting', target: PAYMENTS }] },
      ],
      next: 'version-2', unrecorded: true,
    };
    let older: (page: HistoryPage) => void = () => {};
    const tab = await historyTab({ pages: (_element, before) => before === undefined ? Promise.resolve(first)
      : new Promise(resolve => { older = resolve; }) });
    expect(tab.history).toHaveBeenCalledWith(PAYMENTS, undefined);
    expect(tab.text(tab.panel()?.querySelector('h2'))).toBe('History');
    expect(tab.entries()).toEqual([
      { title: 'Rename Payments', lines: [`${DATE} · You · Workspace`, 'Published by Member cccc'],
        changes: ['Changed: Name'], link: undefined },
      { title: 'la-gram changes', lines: ['Nightly import (program)'], changes: ['Relationship added: Serving from Hosting'],
        link: undefined },
    ]);
    expect(tab.text(tab.panel()?.querySelector(':scope > p'))).toBe(
      'Some versions do not record what they changed, so they are not listed here. They may have changed this element too.');

    tab.older()!.click();
    await settle();
    expect(tab.history).toHaveBeenLastCalledWith(PAYMENTS, 'version-2');
    expect(tab.older()?.disabled).toBe(true);
    expect(tab.text(tab.panel()?.querySelector('[role="status"]'))).toBe('Loading changes…');
    older({ versions: [{ id: 'version-1', parents: [] }], unrecorded: false });
    await settle();
    expect(tab.entries().map(entry => [entry.title, entry.changes])).toEqual([
      ['Rename Payments', ['Changed: Name']],
      ['la-gram changes', ['Relationship added: Serving from Hosting']],
      ["The model's first version", ['Added']],
    ]);
    expect(tab.older()).toBeUndefined();
    expect(tab.history).toHaveBeenCalledTimes(2);
  });

  it('links a version to its review once the open branch lists that review', async () => {
    const listed: PlatformReviewSummary = { id: 'review-3', branchId: 'main', targetVersion: 'version-2', authorId: ME,
      origin: 'workspace', state: 'published' };
    const tab = await historyTab({ reviews: [listed], pages: async () => ({ versions: [
      { id: 'version-3', parents: ['version-2'], origin: 'workspace', authorId: ME, review: 'review-3', changes: [] },
      // A version of the branch this one was made from: its review is listed there, not here.
      { id: 'version-2', parents: ['version-1'], origin: 'workspace', authorId: ME, review: 'review-2', changes: [] },
    ], unrecorded: false }) });
    expect(tab.reviews).toHaveBeenCalledTimes(1);
    expect(tab.entries().map(entry => entry.link)).toEqual(['/review?review=review-3', undefined]);
  });

  it('says when no change is recorded, and shows a failure with the pages read so far', async () => {
    const none = await historyTab({});
    expect(none.text(none.panel()?.querySelector('p'))).toBe('No changes are recorded for this element.');
    expect(none.reviews).not.toHaveBeenCalled();
    mounted?.unmount();
    mounted = undefined;
    await stop?.();

    let fail = true;
    const failing = await historyTab({ pages: async (_element, before) => {
      if (before && fail) throw new Error('The platform returned HTTP 503.');
      return before ? { versions: [{ id: 'version-1', parents: [] }], unrecorded: false }
        : { versions: [{ id: 'version-2', parents: ['version-1'], changes: [] }], next: 'version-2', unrecorded: false };
    } });
    failing.older()!.click();
    await settle();
    expect(failing.text(failing.panel()?.querySelector('[role="alert"]'))).toBe('The platform returned HTTP 503.');
    expect(failing.entries()).toHaveLength(1);
    fail = false;
    failing.older()!.click();
    await settle();
    expect(failing.panel()?.querySelector('[role="alert"]')).toBeNull();
    expect(failing.entries()).toHaveLength(2);
  });

  it('keeps the page of the element on screen when the page of an element left earlier arrives late', async () => {
    let late: (page: HistoryPage) => void = () => {};
    const tab = await historyTab({ pages: element => element === PAYMENTS ? new Promise(resolve => { late = resolve; })
      : Promise.resolve({ versions: [{ id: 'version-1', parents: [] }], unrecorded: false }) });
    await tab.router.push({ name: 'element', query: { iri: SHOP + 'web-shop', tab: 'history' } });
    await settle();
    late({ versions: [{ id: 'version-3', parents: ['version-2'], message: 'Rename Payments', changes: [] }], unrecorded: false });
    await settle();
    expect(tab.entries().map(entry => entry.title)).toEqual(["The model's first version"]);
    expect(tab.session.elementHistory?.element).toBe(SHOP + 'web-shop');
  });

  it('says that the source does not provide History when it does not', async () => {
    const tab = await historyTab({ history: false });
    expect(tab.panel()).toBeNull();
    expect(tab.history).not.toHaveBeenCalled();
    expect(tab.root.textContent).toContain('This source does not provide element history.');
  });
});

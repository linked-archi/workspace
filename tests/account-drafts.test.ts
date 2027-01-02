// @vitest-environment node
import { createPinia } from 'pinia';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { BundledAssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { EditableModel } from '../src/model/editor-session';
import { openLocal } from '../src/sources/local-source';
import type { ModelSource, OpenModel, VersionRef } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import type { KeptDraft } from '../src/stores/account-drafts';
import { useSessionStore } from '../src/stores/session';
import { fakeIndexedDb } from './fixtures/indexed-db';

// The drafts that the browser keeps for a signed-in account (Req 9.8, WD-95). Each session store stands for a page: a
// second store on the same source is the page after a reload, or a second tab.

const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const seed = readFileSync(join(kernel, 'fixtures/interoperability/shop-seed.ttl'), 'utf8');
const SHOP = 'https://example.org/acme/shop/';
const WEB_SHOP = SHOP + 'web-shop';
const PAYMENT = SHOP + 'card-payment';
const DEFINITION = 'http://www.w3.org/2004/02/skos/core#definition';
const SERVICE = 'https://platform.example.org/api/v1/tenants/team';
const FAILED = 'Could not sign out. Try again.';
const ALREADY = 'This version already has all the changes of the draft.';
const TIMEOUT = 60_000;

/** The shop after somebody else has published a change to it. */
let renamed: { payment: string; webShop: string };
beforeAll(async () => {
  const change = async (iri: string, name: string) => {
    const model = await EditableModel.open(seed, 'shop.ttl', { assetSource: new BundledAssetSource() });
    try {
      model.rename(iri, name);
      // Another field of the element that the drafts below rename.
      if (iri !== WEB_SHOP) model.setValues(WEB_SHOP, DEFINITION, [{ kind: 'literal', value: 'Sells to customers.', language: 'en' }]);
      return model.serialize('trig');
    } finally { model.dispose(); }
  };
  renamed = { payment: await change(PAYMENT, 'Card payments'), webShop: await change(WEB_SHOP, 'Shop on the web') };
}, TIMEOUT);

let browser: ReturnType<typeof fakeIndexedDb>;
const pages: ReturnType<typeof useSessionStore>[] = [];
beforeEach(() => { browser = fakeIndexedDb(); });
afterEach(async () => {
  for (const page of pages.splice(0)) await page.stop();
  vi.unstubAllGlobals();
});

/** A platform with one model, whose branch is at `head`. */
function platform() {
  const versions = new Map([['first', { name: 'shop.ttl', text: seed }]]);
  const state = { head: 'first', opened: [] as string[], metamodels: undefined as readonly string[] | undefined };
  const stub = createStubSource();
  const open = async (_ref: unknown, version?: VersionRef): Promise<OpenModel> => {
    const id = version?.id ?? state.head;
    const { name, text } = versions.get(id)!;
    state.opened.push(id);
    const editor = await EditableModel.open(text, name, { assetSource: new BundledAssetSource() });
    const local = await openLocal(editor);
    const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: state.head };
    return {
      ...local, ref: { iri: editor.iri, branchId: branch.id }, base: { id }, readOnly: id !== state.head,
      metamodels: async () => state.metamodels ?? editor.metamodelIris(),
      submit: async () => ({ status: 'conflict', newer: { id: state.head } }),
      platform: {
        branch, assetBundle: { id: 'la-gram-bundled', sha256: '0'.repeat(64) }, branches: async () => [branch],
        reviews: async () => [], review: vi.fn(), publish: vi.fn(), previewMerge: vi.fn(),
      },
    };
  };
  const publish = (id: string, text: string) => {
    versions.set(id, { name: 'shop.trig', text });
    state.head = id;
  };
  /** A page on which this account is signed in. */
  const page = async (account = 'oidc-ana', model = 'shop') => {
    const source: ModelSource = {
      ...stub, open,
      draftScope: () => ({ service: SERVICE, account, model: `${SERVICE}/models/${model}` }),
      capabilities: async () => ({ ...await stub.capabilities(), write: 'propose' as const }),
      listModels: async () => [{ ref: { iri: SHOP + 'model', branchId: 'main' }, label: 'Acme online shop', latest: { id: state.head } }],
    };
    const session = useSessionStore(createPinia());
    pages.push(session);
    await session.start(source);
    expect(session.error).toBeNull();
    return session;
  };
  return { page, publish, state };
}
const kept = () => browser.values() as KeptDraft[];
const nameOf = (page: ReturnType<typeof useSessionStore>, iri: string) => page.editor!.labelOf(iri);
/** Edits a page and closes it without submitting. */
async function leaveDraft(page: ReturnType<typeof useSessionStore>, iri = WEB_SHOP, name = 'Storefront') {
  await page.rename(iri, name);
  await page.stop();
}

it('offers a draft again after the page is loaded again, and keeps only its changes', async () => {
  const { page } = platform();
  await leaveDraft(await page());
  const [stored] = kept();
  expect(stored!.added.length + stored!.removed.length).toBeLessThan(20);
  expect(stored!.added.join('\n')).toContain('Storefront');
  expect(JSON.stringify(stored)).not.toContain('Card payment');

  const after = await page();
  expect(after.dirty).toBe(false);
  expect(after.keptDrafts).toHaveLength(1);
  expect(after.keptDraftFit(after.keptDrafts[0]!)).toEqual({ newer: false, otherMetamodels: false, otherAssets: false });
  await after.recoverKept(after.keptDrafts[0]!, ALREADY);
  expect(after.actionError).toBe('');
  expect(nameOf(after, WEB_SHOP)).toBe('Storefront');
  expect(after.keptDrafts).toEqual([]);
  // The page that recovered the draft keeps it now, under its own identifier.
  expect(kept()).toHaveLength(1);
  expect(kept()[0]!.id).not.toBe(stored!.id);
  expect(kept()[0]!.added).toEqual(stored!.added);

  // Recovering is one step. After it is undone, nothing is left to keep.
  await after.undo();
  expect(after.dirty).toBe(false);
  await after.countAccountDrafts();
  expect(kept()).toEqual([]);
}, TIMEOUT);

it('keeps the drafts of two pages apart, and both next to new edits', async () => {
  const { page } = platform();
  const first = await page();
  const second = await page();
  await first.rename(WEB_SHOP, 'Storefront');
  await second.rename(PAYMENT, 'Pay by card');
  expect(await first.countAccountDrafts()).toBe(2);
  await first.stop();
  await second.stop();

  const after = await page();
  expect(after.keptDrafts).toHaveLength(2);
  await after.rename(SHOP + 'model', 'Shop, edited');
  for (const draft of after.keptDrafts) await after.recoverKept(draft, ALREADY);
  expect([nameOf(after, WEB_SHOP), nameOf(after, PAYMENT), nameOf(after, SHOP + 'model')]).toEqual(['Storefront', 'Pay by card', 'Shop, edited']);
  expect(await after.countAccountDrafts()).toBe(1);
}, TIMEOUT);

it('puts a draft on a newer version of the branch, with what others published since', async () => {
  const { page, publish, state } = platform();
  const before = await page();
  await before.rename(WEB_SHOP, 'Storefront');
  publish('second', renamed.payment);
  // The platform refuses a draft of an earlier version. The message says what to do.
  await before.submitHosted();
  expect(before.actionError).toBe('The branch is now at second. The draft is still open. Load the page again to put it on the newer version.');
  await before.stop();

  const after = await page();
  const [draft] = after.keptDrafts;
  expect(after.keptDraftFit(draft!)).toMatchObject({ newer: true, otherMetamodels: false });
  state.opened.length = 0;
  await after.recoverKept(draft!, ALREADY);
  expect(after.actionError).toBe('');
  expect(state.opened).toEqual(['first']);
  expect([nameOf(after, WEB_SHOP), nameOf(after, PAYMENT)]).toEqual(['Storefront', 'Card payments']);
  expect(after.editor!.snapshot().join('\n')).toContain('Sells to customers.');
  // The draft is now one of the newer version, and does not take back what others published.
  await after.countAccountDrafts();
  expect(kept()).toMatchObject([{ base: { id: 'second' } }]);
  expect(kept()[0]!.removed.join('\n')).not.toContain('Card payments');
}, TIMEOUT);

it('keeps a draft that changes the same thing as the newer version, and leaves the model as it is', async () => {
  const { page, publish } = platform();
  await leaveDraft(await page());
  publish('second', renamed.webShop);

  const after = await page();
  const [draft] = after.keptDrafts;
  await after.recoverKept(draft!, ALREADY);
  expect(after.actionError).toBe('');
  expect(after.conflictingDraft).toBe(draft!.id);
  expect(after.dirty).toBe(false);
  expect(nameOf(after, WEB_SHOP)).toBe('Shop on the web');
  expect(after.keptDrafts).toEqual([draft]);
  expect(kept()).toHaveLength(1);

  await after.discardKept(draft!);
  expect(after.keptDrafts).toEqual([]);
  expect(kept()).toEqual([]);
}, TIMEOUT);

it('says so when the open version already has the changes of a draft', async () => {
  const { page, publish } = platform();
  const before = await page();
  await before.rename(WEB_SHOP, 'Storefront');
  const same = before.editor!.serialize('trig');
  await before.stop();
  publish('second', same);

  const after = await page();
  await after.recoverKept(after.keptDrafts[0]!, ALREADY);
  expect(after.notice).toBe(ALREADY);
  expect(after.dirty).toBe(false);
  expect(kept()).toEqual([]);
}, TIMEOUT);

it('does not recover a draft that was made with other metamodels', async () => {
  const { page, state } = platform();
  state.metamodels = ['https://example.org/sets/service-operations'];
  await leaveDraft(await page());
  state.metamodels = undefined;

  const after = await page();
  expect(after.keptDraftFit(after.keptDrafts[0]!).otherMetamodels).toBe(true);
  await after.recoverKept(after.keptDrafts[0]!, ALREADY);
  expect(after.dirty).toBe(false);
  expect(after.keptDrafts).toHaveLength(1);
}, TIMEOUT);

it('keeps the earlier copy when the browser cannot write the recovered draft', async () => {
  const { page } = platform();
  await leaveDraft(await page());
  const [stored] = kept();

  const after = await page();
  browser.failure.put = new Error('The disk is full.');
  await after.recoverKept(after.keptDrafts[0]!, ALREADY);
  expect(nameOf(after, WEB_SHOP)).toBe('Storefront');
  expect(after.actionError).toContain('The disk is full.');
  expect(kept()).toEqual([stored]);
  browser.failure.put = undefined;
}, TIMEOUT);

it('offers a draft only to the account that made it, and deletes the drafts of the account that signs out', async () => {
  const { page } = platform();
  await leaveDraft(await page('oidc-ana'));
  await leaveDraft(await page('oidc-ana', 'warehouse'), PAYMENT, 'Pay by card');
  const other = await page('oidc-ben');
  expect(other.keptDrafts).toEqual([]);
  expect(await other.countAccountDrafts()).toBe(0);
  await leaveDraft(other, WEB_SHOP, 'Web store');
  expect(kept()).toHaveLength(3);

  // The drafts on the other models of the account go too. The page does not write its own again while it closes.
  const back = await page('oidc-ana');
  expect(back.keptDrafts).toHaveLength(1);
  await back.rename(SHOP + 'model', 'Shop, edited');
  expect(await back.countAccountDrafts()).toBe(3);
  const signOut = vi.fn(async () => { expect(kept()).toHaveLength(1); });
  expect(await back.signOut(signOut, FAILED)).toBe(true);
  expect(signOut).toHaveBeenCalledOnce();
  await back.stop();
  expect(browser.keys().map(key => (key as string[])[2])).toEqual(['oidc-ben']);
}, TIMEOUT);

it('puts the drafts back when signing out fails', async () => {
  const { page } = platform();
  await leaveDraft(await page());
  const after = await page();
  await after.rename(PAYMENT, 'Pay by card');
  await after.countAccountDrafts();
  const before = browser.keys();
  expect(before).toHaveLength(2);

  expect(await after.signOut(async () => {
    // An edit that arrives while signing out is not written now, and not lost either.
    await after.rename(PAYMENT, 'Pay with a card');
    throw new Error('offline');
  }, FAILED)).toBe(false);
  expect(after.actionError).toBe(FAILED);
  expect(await after.countAccountDrafts()).toBe(2);
  expect(browser.keys()).toEqual(before);
  expect(kept().map(draft => draft.added.join('\n')).join('\n')).toContain('Pay with a card');
}, TIMEOUT);

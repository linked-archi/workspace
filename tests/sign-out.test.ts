import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BundledAssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { createPinia, getActivePinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
// Importing the package defines the <la-workspace> element.
import '@linked.archi/workspace';
import type { LaWorkspaceElement, WorkspaceConfig } from '@linked.archi/workspace';
import { createStubSource } from '@linked.archi/workspace/testing';
import type { EditableSnapshot } from '../src/model/editor-session';
import { EditableModel } from '../src/model/editor-session';
import { openLocal } from '../src/sources/local-source';
import type { ModelSource } from '../src/sources/model-source';
import { useSessionStore } from '../src/stores/session';

// Tests for the Sign out button in the top bar (Req 1.11, WD-86). The workspace has no sign-out of its own.
// It shows the button when the host supplies a sign-out function, asks for confirmation if there is unsaved
// work, and then calls the host's function.
const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const seed = readFileSync(join(kernel, 'fixtures/interoperability/shop-seed.ttl'), 'utf8');
const SHOP_MODEL = 'https://example.org/acme/shop/model';
const WEB_SHOP = 'https://example.org/acme/shop/web-shop';
const FAILED = 'Could not sign out. Try again.';

/** Waits until pending promises, the router's navigation and Vue's rendering have run. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setTimeout(resolve));
}
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

/**
 * Creates a model source whose model can be edited: the kernel's shop model, held in memory only.
 * With a `sourceId`, the workspace keeps the drafts of this source in the browser's IndexedDB.
 */
function writable(sourceId?: string): ModelSource {
  const stub = createStubSource();
  return {
    ...stub,
    ...(sourceId === undefined ? {} : { sourceId }),
    capabilities: async () => ({ ...await stub.capabilities(), write: 'save' as const }),
    listModels: async () => [{ ref: { iri: SHOP_MODEL }, label: 'Acme online shop', latest: { id: 'first' } }],
    open: async () => openLocal(await EditableModel.open(seed, 'shop.ttl', { assetSource: new BundledAssetSource() })),
  };
}

let element: LaWorkspaceElement | undefined;
/** Adds a workspace with this configuration to the page and returns its shadow root. */
async function workspace(config: WorkspaceConfig): Promise<ShadowRoot> {
  element = document.createElement('la-workspace') as LaWorkspaceElement;
  element.config = config;
  document.body.append(element);
  await settle();
  return element.shadowRoot!;
}
/**
 * Adds a workspace on a model that can be edited and waits until the model is open.
 * Returns the shadow root and the session store of that workspace.
 */
async function editing(config: Omit<WorkspaceConfig, 'source'>) {
  const root = await workspace({ ...config, source: writable() });
  await vi.waitFor(() => expect(root.querySelector('.law-filebar')).not.toBeNull(), { timeout: 20_000 });
  await settle();
  return { root, session: useSessionStore(getActivePinia()) };
}
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
/** The text of the top bar's draft indicator, for example "No changes". */
const draft = (root: ShadowRoot) => text(root.querySelector('.law-status .law-chip[aria-live]'));
/** The Sign out button in the top bar. */
const signOutButton = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('.law-topbar .law-signout');
/** The confirmation shown under the top bar when there are unsaved changes. */
const confirmation = (root: ShadowRoot) => root.querySelector<HTMLElement>('.law-banner[role=group]');
const confirmationButton = (root: ShadowRoot, name: string) =>
  [...confirmation(root)!.querySelectorAll('button')].find(item => text(item) === name)!;
const alerts = (root: ShadowRoot) => [...root.querySelectorAll('[role=alert]')].map(text);
/** Returns whether the workspace asks the browser to confirm leaving the page. */
function leavingAsks(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
async function press(target: HTMLButtonElement | null | undefined): Promise<void> {
  expect(target).toBeTruthy();
  // Focus the button first, as it is for a person who clicks it or tabs to it.
  target!.focus();
  target!.click();
  await settle();
}

afterEach(async () => {
  vi.unstubAllGlobals();
  element?.remove();
  element = undefined;
  document.body.replaceChildren();
  await settle();
});

it('shows Sign out at the end of the top bar only when the host supplies a sign-out function, and calls the function once (Req 1.11)', async () => {
  expect(signOutButton(await workspace({ source: createStubSource() }))).toBeNull();
  element!.remove();

  const leaving = deferred();
  const signOut = vi.fn(() => leaving.promise);
  const root = await workspace({ source: createStubSource(), signOut });
  expect(text(signOutButton(root))).toBe('Sign out');
  expect(root.querySelector('.law-status')!.lastElementChild).toBe(signOutButton(root));
  expect(signOut).not.toHaveBeenCalled();

  await press(signOutButton(root));
  // Nothing is unsaved, so no confirmation is shown. The button is disabled because sign-out has started.
  expect(confirmation(root)).toBeNull();
  expect(signOut).toHaveBeenCalledOnce();
  expect(signOutButton(root)!.disabled).toBe(true);
  signOutButton(root)!.click();
  await settle();
  expect(signOut).toHaveBeenCalledOnce();

  // The host's function has completed. The button stays disabled while the host sends the browser to another page.
  leaving.resolve();
  await settle();
  expect(signOutButton(root)!.disabled).toBe(true);
  expect(alerts(root)).toEqual([]);
});

it('shows an error and enables Sign out again when the host\'s sign-out function fails (Req 1.11)', async () => {
  const signOut = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('The session service answered 503.'));
  const root = await workspace({ source: createStubSource(), signOut });

  await press(signOutButton(root));
  // The message is the workspace's own. The error text of the host's function is not shown.
  expect(alerts(root)).toEqual([FAILED]);
  expect(signOutButton(root)!.disabled).toBe(false);
  expect(root.activeElement).toBe(signOutButton(root));

  // The second attempt succeeds, and the error message is cleared.
  await press(signOutButton(root));
  expect(signOut).toHaveBeenCalledTimes(2);
  expect(alerts(root)).toEqual([]);
  expect(signOutButton(root)!.disabled).toBe(true);
});

it('reports a configuration error when signOut is not a function (Req 1.11)', async () => {
  const message = 'signOut must be a function that signs the person out of the host.';
  const errors: unknown[] = [];
  element = document.createElement('la-workspace') as LaWorkspaceElement;
  element.addEventListener('la-error', event => errors.push((event as CustomEvent).detail));
  element.config = { source: createStubSource(), signOut: '/logout' as unknown as () => void };
  document.body.append(element);
  await settle();
  expect(errors).toEqual([{ code: 'config-invalid', message }]);
  expect(text(element.shadowRoot!.querySelector('.law-fatal'))).toBe(message);
});

it('asks for confirmation before signing out with unsaved changes, and does not ask again while the page leaves (Req 1.11, WD-86)', async () => {
  const leaving = deferred();
  const signOut = vi.fn(() => leaving.promise);
  const { root, session } = await editing({ signOut });
  expect(draft(root)).toBe('No changes');
  expect(leavingAsks()).toBe(false);

  // Make one change, so that the draft has unsaved changes.
  await session.rename(WEB_SHOP, 'Web shop, renamed');
  await settle();
  const changed = draft(root);
  expect(changed).not.toBe('No changes');
  expect(leavingAsks()).toBe(true);

  // The confirmation appears directly under the top bar, before the host's function is called.
  // Focus moves to the confirmation's Sign out button.
  await press(signOutButton(root));
  expect(signOut).not.toHaveBeenCalled();
  const question = confirmation(root)!.querySelector('span')!;
  expect(text(question)).toBe('You have unsaved changes. Sign out anyway?');
  expect(confirmation(root)!.getAttribute('aria-labelledby')).toBe(question.id);
  expect([...confirmation(root)!.querySelectorAll('button')].map(text)).toEqual(['Sign out', 'Cancel']);
  expect(confirmation(root)!.previousElementSibling).toBe(root.querySelector('.law-topbar'));
  expect(root.activeElement).toBe(confirmationButton(root, 'Sign out'));

  // Cancel hides the confirmation, returns focus to the top bar's button and keeps the draft.
  await press(confirmationButton(root, 'Cancel'));
  expect(confirmation(root)).toBeNull();
  expect(signOut).not.toHaveBeenCalled();
  expect(root.activeElement).toBe(signOutButton(root));
  expect(draft(root)).toBe(changed);

  // Confirm this time. The host's function is called, and the `beforeunload` handler does not ask,
  // although the draft still has changes.
  await press(signOutButton(root));
  await press(confirmationButton(root, 'Sign out'));
  expect(signOut).toHaveBeenCalledOnce();
  expect(leavingAsks()).toBe(false);
  expect(signOutButton(root)!.disabled).toBe(true);
  expect(confirmationButton(root, 'Sign out').disabled).toBe(true);
  expect(confirmationButton(root, 'Cancel').disabled).toBe(true);

  // The host's function fails. The confirmation is hidden, the draft is unchanged and the `beforeunload`
  // handler asks again.
  leaving.reject(new Error('offline'));
  await settle();
  expect(alerts(root)).toEqual([FAILED]);
  expect(confirmation(root)).toBeNull();
  expect(root.activeElement).toBe(signOutButton(root));
  expect(draft(root)).toBe(changed);
  expect(leavingAsks()).toBe(true);
}, 60_000);

it('hides the confirmation when the unsaved changes are undone (Req 1.11)', async () => {
  const signOut = vi.fn(async () => {});
  const { root, session } = await editing({ signOut });
  await session.rename(WEB_SHOP, 'Web shop, renamed');
  await settle();
  await press(signOutButton(root));
  expect(confirmation(root)).not.toBeNull();

  await session.undo();
  await settle();
  expect(draft(root)).toBe('No changes');
  expect(confirmation(root)).toBeNull();
  expect(signOut).not.toHaveBeenCalled();

  // With nothing unsaved, Sign out calls the host's function without asking.
  await press(signOutButton(root));
  expect(confirmation(root)).toBeNull();
  expect(signOut).toHaveBeenCalledOnce();
}, 60_000);

it('saves the draft for recovery before it calls the host\'s sign-out function (WD-86)', async () => {
  // A fake IndexedDB. Reads complete at once. Writes complete only after `written` is resolved, so that the
  // test can check what happens while a draft write is still in progress.
  const written = deferred();
  const kept = new Map<string, EditableSnapshot>();
  const database = {
    close() {},
    transaction(_store: string, mode: IDBTransactionMode) {
      const transaction = { oncomplete: () => {}, onerror: () => {}, onabort: () => {}, error: null, objectStore: () => store };
      const request = (result: EditableSnapshot | undefined, write: () => void = () => {}) => {
        const made = { result, onsuccess: () => {} };
        void (mode === 'readwrite' ? written.promise : Promise.resolve()).then(() => { write(); made.onsuccess(); transaction.oncomplete(); });
        return made;
      };
      const store = {
        get: (key: string) => request(kept.get(key)),
        put: (value: EditableSnapshot, key: string) => request(undefined, () => { kept.set(key, value); }),
        delete: (key: string) => request(undefined, () => { kept.delete(key); }),
      };
      return transaction;
    },
  };
  vi.stubGlobal('indexedDB', {
    open() {
      const request = { result: database, onsuccess: () => {}, onerror: () => {}, onupgradeneeded: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });

  const session = useSessionStore(createPinia());
  await session.start(writable('sign-out-test'));
  try {
    expect(session.canWrite).toBe(true);
    await session.rename(WEB_SHOP, 'Web shop, renamed');
    expect(session.dirty).toBe(true);
    expect(session.unsavedWork).toBe(true);

    // Sign-out has started, but the draft write has not completed, so the host's function is not called yet.
    const signOut = vi.fn(async () => {});
    const signedOut = session.signOut(signOut, FAILED);
    await settle();
    expect(session.signingOut).toBe(true);
    expect(signOut).not.toHaveBeenCalled();
    expect(kept.size).toBe(0);

    written.resolve();
    expect(await signedOut).toBe(true);
    expect(signOut).toHaveBeenCalledOnce();
    expect([...kept.values()].map(snapshot => snapshot.model)).toEqual([SHOP_MODEL]);
    // A second call while the browser is leaving the page does nothing.
    expect(await session.signOut(signOut, FAILED)).toBe(false);
    expect(signOut).toHaveBeenCalledOnce();
  } finally {
    // `stop()` also waits for draft writes. Let them complete even if an assertion above failed, so that
    // the failure is reported at once and not as a timeout.
    written.resolve();
    await session.stop();
  }
}, 60_000);

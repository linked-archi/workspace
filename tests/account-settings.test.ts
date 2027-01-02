import { createPinia } from 'pinia';
import { createApp, h, nextTick, type App } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
// Importing the package defines the <la-workspace> element.
import '@linked.archi/workspace';
import type { LaWorkspaceElement, WorkspaceConfig, WorkspaceModels } from '@linked.archi/workspace';
import { createStubSource } from '@linked.archi/workspace/testing';
import { WorkspaceKey } from '../src/app/context';
import { useCount, useFormats } from '../src/app/formats';
import { resolveConfig } from '../src/config';
import { createTranslator } from '../src/i18n';
import type { Account, AccountChange, OwnAccount } from '../src/sources/account';
import type { ModelSource, SourceIdentity } from '../src/sources/model-source';
import { useSessionStore } from '../src/stores/session';

// Tests for the account's menu in the top bar and for the Settings screen (Req 4.7, WD-96). A source that keeps the
// account's name and settings offers them as `account`. The workspace shows them, and changes them through the source.
const ACTOR = 'oidc-' + 'a'.repeat(60) + '9f3c';
const ALEX: SourceIdentity = { actorId: ACTOR, name: 'Alex Example', address: 'alex@example.test' };
const FROM_SIGN_IN: Account = { revision: '0'.repeat(64), name: 'Alex Example', providerName: 'Alex Example', settings: {} };
const WORKSPACES: readonly WorkspaceModels[] = [
  { id: 'shop-architecture', name: 'Shop architecture', models: [{ id: 'web', label: 'Web shop' }, { id: 'imported' }] },
  { id: 'back-office', name: 'Back office', models: [{ id: 'ledger', label: 'Ledger' }] },
];
const modelAddress = ({ id }: { readonly id: string }) => `/ea/?model=${id}`;
const refusal = (status: number) => Object.assign(new Error('Refused.'), { status });

/**
 * Creates a source over the stub model that keeps an account as a platform does: a change names the revision that it
 * was prepared against, and the account has another revision afterwards. `state.refuse` makes the next requests fail
 * with that HTTP status. `state.account` can be replaced, as a change on another page replaces it.
 */
function keeping(account: Account | undefined, identity: SourceIdentity | undefined = ALEX,
  modelChoices?: () => Promise<readonly WorkspaceModels[]>) {
  const state: { account: Account | undefined; refuse?: number } = { account };
  const changes: AccountChange[] = [];
  let revisions = 0;
  const own: OwnAccount = {
    read: vi.fn(async () => {
      if (state.refuse) throw refusal(state.refuse);
      if (!state.account) throw refusal(404);
      return state.account;
    }),
    change: vi.fn(async (revision, change) => {
      if (state.refuse) throw refusal(state.refuse);
      if (!state.account) throw refusal(404);
      if (revision !== state.account.revision) throw refusal(412);
      changes.push(change);
      const chosenName = change.chosenName === undefined ? state.account.chosenName : change.chosenName ?? undefined;
      const settings = Object.fromEntries(Object.entries({ ...state.account.settings, ...change.settings })
        .filter(([, value]) => value !== null && value !== undefined)) as Account['settings'];
      const name = chosenName ?? state.account.providerName;
      state.account = {
        revision: String(++revisions).repeat(64).slice(0, 64), settings,
        ...(name ? { name } : {}), ...(chosenName ? { chosenName } : {}),
        ...(state.account.providerName ? { providerName: state.account.providerName } : {}),
      };
      return state.account;
    }),
  };
  const source: ModelSource = {
    ...createStubSource({ capabilities: identity ? { identity } : {} }), account: own, ...(modelChoices ? { modelChoices } : {}),
  };
  return { source, own, state, changes };
}

/** Waits until pending promises, the router's navigation and Vue's rendering have run. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setTimeout(resolve));
}

let element: LaWorkspaceElement | undefined;
/** Adds a workspace with this configuration to the page and returns its shadow root. */
async function workspace(config: WorkspaceConfig): Promise<ShadowRoot> {
  element?.remove();
  element = document.createElement('la-workspace') as LaWorkspaceElement;
  element.config = config;
  document.body.append(element);
  await settle();
  return element.shadowRoot!;
}
/** Adds a workspace that opens on the Settings screen. */
const settings = (config: WorkspaceConfig) => workspace({ ...config, routing: { mode: 'memory', initial: '/settings' } });
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const heading = (root: ShadowRoot) => text(root.querySelector('.law-main h1'));
const trigger = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('.law-topbar .law-account-trigger');
const panel = (root: ShadowRoot) => root.querySelector<HTMLElement>('.law-topbar .law-account-panel');
/** The form of one setting, found by its heading. */
const form = (root: ShadowRoot, title: string) =>
  [...root.querySelectorAll<HTMLFormElement>('.law-settings form')].find(item => text(item.querySelector('h2')) === title);
/** The options of a field that are in no group. */
const ungrouped = (field: HTMLSelectElement) => [...field.children].filter(item => item.tagName === 'OPTION').map(text);
const statuses = (part: ParentNode | undefined) => [...part?.querySelectorAll('[role=status]') ?? []].map(text);
const alerts = (part: ParentNode | undefined) => [...part?.querySelectorAll('[role=alert]') ?? []].map(text);
async function press(target: HTMLElement | null | undefined): Promise<void> {
  expect(target).toBeTruthy();
  target!.focus();
  target!.click();
  await settle();
}
async function type(field: HTMLInputElement, value: string): Promise<void> {
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await settle();
}
async function choose(field: HTMLSelectElement, value: string): Promise<void> {
  field.value = value;
  field.dispatchEvent(new Event('change'));
  await settle();
}
const save = (part: HTMLFormElement | undefined) => press(part?.querySelector<HTMLButtonElement>('button[type=submit]'));

afterEach(async () => {
  element?.remove();
  element = undefined;
  document.body.replaceChildren();
  await settle();
});

describe("the account's menu in the top bar (Req 4.7)", () => {
  it('shows the mark alone, as before, for a source that keeps no settings, and does not open Settings', async () => {
    const root = await settings({ source: createStubSource({ capabilities: { identity: ALEX } }) });
    const mark = root.querySelector('.law-topbar .law-avatar')!;
    expect(mark.tagName).toBe('SPAN');
    expect([text(mark), mark.getAttribute('aria-label')]).toEqual(['AE', 'Alex Example']);
    expect(trigger(root)).toBeNull();
    expect(heading(root)).toBe('Home');

    // A source that gives the address as the name, as the platform's did before it knew names, is shown as it was.
    const earlier = await workspace({ source: createStubSource({ capabilities: { identity: { actorId: ACTOR, name: 'alex@example.test' } } }) });
    expect(text(earlier.querySelector('.law-topbar .law-avatar'))).toBe('A');
    expect((await workspace({ source: createStubSource() })).querySelector('.law-topbar .law-avatar')).toBeNull();
  });

  it('turns the mark into a button that shows the name, the address and a link to Settings', async () => {
    const { source } = keeping(FROM_SIGN_IN);
    const root = await workspace({ source });
    const button = trigger(root)!;
    expect([text(button), button.getAttribute('aria-label'), button.getAttribute('aria-expanded')])
      .toEqual(['AE', 'Your account, Alex Example', 'false']);
    expect(panel(root)).toBeNull();

    await press(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(panel(root)!.id);
    expect([...panel(root)!.children].map(text)).toEqual(['Alex Example', 'alex@example.test', 'Settings']);

    // Escape closes the panel and gives the focus back to the button.
    panel(root)!.querySelector('a')!.focus();
    panel(root)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(panel(root)).toBeNull();
    expect(root.activeElement).toBe(button);

    // A press inside the panel leaves it open, and a press anywhere else on the page closes it.
    await press(button);
    panel(root)!.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    await settle();
    expect(panel(root)).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    await settle();
    expect(panel(root)).toBeNull();

    await press(button);
    await press(panel(root)!.querySelector('a'));
    expect(heading(root)).toBe('Settings');
    expect(panel(root)).toBeNull();
  });

  it('has the button also for an account without a name and without an address, which the others see as Member', async () => {
    const { source } = keeping({ revision: '0'.repeat(64), settings: {} }, { actorId: ACTOR });
    const root = await workspace({ source });
    const button = trigger(root)!;
    expect([text(button), button.getAttribute('aria-label'), button.classList.contains('law-avatar--blank')])
      .toEqual(['', 'Your account', true]);
    await press(button);
    expect([...panel(root)!.children].map(text)).toEqual(['Member 9f3c', 'Settings']);
  });

  it('has no button when the source keeps no settings for this account, or cannot say', async () => {
    const none = keeping(undefined);
    const root = await settings({ source: none.source });
    expect(trigger(root)).toBeNull();
    expect(text(root.querySelector('.law-topbar .law-avatar'))).toBe('AE');
    expect(heading(root)).toBe('Home');

    // An answer that failed for another reason can be read again from Settings.
    const failing = keeping(FROM_SIGN_IN);
    failing.state.refuse = 500;
    const later = await settings({ source: failing.source });
    expect(heading(later)).toBe('Settings');
    expect(text(later.querySelector('.law-settings [role=alert] p'))).toBe('Your settings could not be read.');
    expect(later.querySelector('.law-settings form')).toBeNull();
    failing.state.refuse = undefined;
    await press([...later.querySelectorAll<HTMLButtonElement>('.law-settings button')].find(item => text(item) === 'Try again'));
    expect(later.querySelectorAll('.law-settings form')).toHaveLength(2);
  });
});

describe('Settings (Req 4.7)', () => {
  it("changes the account's name, which the top bar then shows, and takes the name from the sign-in back", async () => {
    const { source, changes } = keeping(FROM_SIGN_IN);
    const root = await settings({ source });
    const part = form(root, 'Your name')!;
    const field = part.querySelector('input')!;
    expect([field.value, field.placeholder]).toEqual(['', 'Alex Example']);
    expect(text(root.getElementById(field.getAttribute('aria-describedby')!))).toBe(
      'Other members see this name beside your changes. Your address is shown only to you and to the administrators of '
      + 'your workspaces. Leave the field empty to use the name from your sign-in, Alex Example.');

    await type(field, '  Sam Example ');
    await save(part);
    expect(changes).toEqual([{ chosenName: 'Sam Example' }]);
    expect([statuses(part), alerts(part)]).toEqual([['Saved.'], []]);
    expect(field.value).toBe('Sam Example');
    expect(text(trigger(root))).toBe('SE');

    await type(field, '');
    await save(part);
    expect(changes[1]).toEqual({ chosenName: null });
    expect(text(trigger(root))).toBe('AE');
  });

  it('refuses a name that cannot be one without a request, and says so when the source refuses one', async () => {
    const { source, own, state } = keeping(FROM_SIGN_IN);
    const root = await settings({ source });
    const part = form(root, 'Your name')!;
    const invalid = 'Use a name of 1 to 80 characters on one line, with a letter or a digit and without the character @.';
    for (const name of ['alex@example.test', 'a'.repeat(81)]) {
      await type(part.querySelector('input')!, name);
      await save(part);
      expect([statuses(part), alerts(part)]).toEqual([[], [invalid]]);
    }
    expect(own.change).not.toHaveBeenCalled();

    state.refuse = 400;
    await type(part.querySelector('input')!, '...');
    await save(part);
    expect(own.change).toHaveBeenCalledOnce();
    expect(alerts(part)).toEqual([invalid]);
    state.refuse = 500;
    await save(part);
    expect(alerts(part)).toEqual(['The change could not be saved. Try again.']);
  });

  it('saves nothing over a change from another page: it shows that change, and keeps what was typed', async () => {
    const { source, state, changes } = keeping(FROM_SIGN_IN);
    const root = await settings({ source });
    const name = form(root, 'Your name')!;
    const formats = form(root, 'Dates and numbers')!;
    await type(name.querySelector('input')!, 'Sam Example');
    state.account = { ...FROM_SIGN_IN, revision: 'f'.repeat(64), settings: { formats: 'de-DE' } };

    await save(name);
    expect(changes).toEqual([]);
    expect(alerts(name)).toEqual(
      ['Your settings were changed on another page, so nothing was saved. They are shown here as they are now.']);
    expect(formats.querySelector('select')!.value).toBe('de-DE');
    expect(name.querySelector('input')!.value).toBe('Sam Example');

    await save(name);
    expect(changes).toEqual([{ chosenName: 'Sam Example' }]);
    expect([statuses(name), alerts(name)]).toEqual([['Saved.'], []]);
    expect(state.account.settings).toEqual({ formats: 'de-DE' });
  });

  it('offers the model that opens first only where the page can open different models', async () => {
    const listing = vi.fn(async () => WORKSPACES);
    const without = await settings({ source: keeping(FROM_SIGN_IN, ALEX, listing).source });
    expect(form(without, 'Model that opens first')).toBeUndefined();
    expect(form(await settings({ source: keeping(FROM_SIGN_IN).source, modelAddress }), 'Model that opens first')).toBeUndefined();
    expect(listing).not.toHaveBeenCalled();
  });

  it('chooses the model that opens first among those that the account can open, and shows one that it can no longer open', async () => {
    const listing = vi.fn(async () => WORKSPACES);
    const { source, changes, state } = keeping({ ...FROM_SIGN_IN, settings: { firstModel: 'retired' } }, ALEX, listing);
    const root = await settings({ source, modelAddress });
    const part = form(root, 'Model that opens first')!;
    const field = part.querySelector('select')!;
    expect(ungrouped(field)).toEqual(
      ['As set by the installation', 'retired (you can no longer open it)']);
    expect([...field.querySelectorAll('optgroup')].map(group => [group.label, ...[...group.querySelectorAll('option')].map(text)])).toEqual([
      ['Back office', 'Ledger (ledger)'], ['Shop architecture', 'imported', 'Web shop (web)'],
    ]);
    expect(field.value).toBe('retired');
    expect(statuses(part)).toEqual(
      ['You can no longer open the model retired. The model of the installation opens until you choose another one.']);

    await choose(field, 'web');
    await save(part);
    expect(changes).toEqual([{ settings: { firstModel: 'web' } }]);
    expect(statuses(part)).toEqual(['Saved.']);
    expect(ungrouped(field)).toEqual(['As set by the installation']);

    // The platform refuses a model that the account has lost since the list was read. The list is then read again.
    state.refuse = 400;
    await choose(field, 'ledger');
    await save(part);
    expect(alerts(part)).toEqual(['You can no longer open this model. Choose another one.']);
    expect(listing).toHaveBeenCalledTimes(2);

    state.refuse = undefined;
    await choose(field, '');
    await save(part);
    expect(changes[1]).toEqual({ settings: { firstModel: null } });
  });

  it('chooses how dates and numbers are written, each choice shown with a date and a number', async () => {
    const { source, changes } = keeping({ ...FROM_SIGN_IN, settings: { formats: 'bg-BG' } });
    const root = await settings({ source });
    const part = form(root, 'Dates and numbers')!;
    const field = part.querySelector('select')!;
    const options = [...field.querySelectorAll('option')];
    const number = (tag?: string) => (12345.6).toLocaleString(tag);
    expect(text(options[0])).toMatch(/^As in this browser · .+ · /);
    expect(text(options[0])!.endsWith(number())).toBe(true);
    const british = options.find(option => option.value === 'en-GB')!;
    expect(text(british)).toMatch(/^English \(United Kingdom\) · \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} · 12,345\.6$/);
    expect(text(options.find(option => option.value === 'de-DE'))!.endsWith(' · 12.345,6')).toBe(true);
    // A tag that is not in the list, set through the platform's API, stays a choice.
    expect([field.value, options.at(-1)!.value]).toEqual(['bg-BG', 'bg-BG']);

    await choose(field, 'en-GB');
    await save(part);
    expect(changes).toEqual([{ settings: { formats: 'en-GB' } }]);
    expect(statuses(part)).toEqual(['Saved.']);
    expect([...field.querySelectorAll('option')].some(option => option.value === 'bg-BG')).toBe(false);
    await choose(field, '');
    await save(part);
    expect(changes[1]).toEqual({ settings: { formats: null } });
  });
});

describe('the counts on Home and in Inventory (Req 15.3)', () => {
  // Arabic as written in Egypt has digits of its own, so a small count shows which format wrote it.
  const arabic = (count: string) => new Intl.NumberFormat('ar-EG').format(Number(count));
  const counts = async (root: ShadowRoot) => {
    const facts = [...root.querySelectorAll('.law-facts dd.law-number')].map(text);
    await press([...root.querySelectorAll<HTMLAnchorElement>('.law-nav a')].find(link => text(link) === 'Inventory'));
    return { facts, results: text(root.querySelector('.law-main .law-lede')) };
  };

  it("are written in the account's format, and in the host's locale without an account", async () => {
    const plain = await counts(await workspace({ source: createStubSource() }));
    expect(plain.facts.length).toBeGreaterThan(0);
    expect(plain.facts.every(count => /^[0-9]+$/.test(count ?? ''))).toBe(true);
    expect(plain.results).toMatch(/^[0-9]+ results$/);

    const chosen = await counts(await workspace({ source: keeping({ ...FROM_SIGN_IN, settings: { formats: 'ar-EG' } }).source }));
    expect(chosen.facts).toEqual(plain.facts.map(count => arabic(count!)));
    expect(chosen.results).toBe(`${arabic(plain.results!.split(' ')[0])} results`);
    expect(arabic('3')).not.toBe('3');

    const hosts = await counts(await workspace({ source: createStubSource(), locale: 'ar-EG' }));
    expect(hosts.facts).toEqual(chosen.facts);
    expect(hosts.results).toBe(chosen.results);
  });
});

describe('how dates and counts are written (Req 15.3)', () => {
  let mounted: App | undefined;
  let stop: (() => Promise<void>) | undefined;
  afterEach(async () => {
    mounted?.unmount();
    mounted = undefined;
    await stop?.();
    stop = undefined;
  });

  /** Mounts a component that shows the formats tag and a count, in a workspace whose host gave the locale `de`. */
  async function written(source: ModelSource) {
    const pinia = createPinia();
    const session = useSessionStore(pinia);
    stop = () => session.stop();
    await session.start(source);
    mounted = createApp({ setup() {
      const formats = useFormats();
      const count = useCount();
      return () => h('p', `${formats.value} ${count(12500)}`);
    } });
    mounted.use(pinia);
    mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'de' }, {}), t: createTranslator('de'), emit: () => {} });
    const root = document.createElement('div');
    document.body.append(root);
    mounted.mount(root);
    return { session, shown: async () => { await nextTick(); return root.textContent; } };
  }

  it("follows the host's locale for a source that keeps no settings", async () => {
    expect(await (await written(createStubSource())).shown()).toBe('de 12.500');
    await stop?.();
    expect(await (await written(keeping(undefined).source)).shown()).toBe('de 12.500');
  });

  it("follows the account's choice, and the browser when the account chose nothing", async () => {
    const { session, shown } = await written(keeping(FROM_SIGN_IN).source);
    expect(await shown()).toBe(`undefined ${new Intl.NumberFormat().format(12500)}`);
    expect(await session.changeAccount({ settings: { formats: 'en-GB' } })).toBe('done');
    expect(await shown()).toBe('en-GB 12,500');
    expect(await session.changeAccount({ settings: { formats: 'de-CH' } })).toBe('done');
    expect(await shown()).toBe(`de-CH ${new Intl.NumberFormat('de-CH').format(12500)}`);
  });
});

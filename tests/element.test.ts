import { afterEach, describe, expect, it } from 'vitest';
import { defineLaWorkspace, type LaWorkspaceElement, type WorkspaceConfig } from '@linked.archi/workspace';
import { createStubSource } from '@linked.archi/workspace/testing';
import { urlRoutingOwner } from '../src/element/routing-owner';
import { EDITOR, actor, searchServer, searchSource } from './search-server';

/** Lets microtasks, the router's navigation and the stub source's promises run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0));
}

type Recorded = { type: string; detail: unknown };

function workspace(attributes: Record<string, string> = {}, config?: WorkspaceConfig) {
  const element = document.createElement('la-workspace');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  const events: Recorded[] = [];
  for (const type of ['la-ready', 'la-navigate', 'la-dirty', 'la-error']) {
    element.addEventListener(type, event => events.push({ type, detail: (event as CustomEvent).detail }));
  }
  if (config) element.config = config;
  document.body.append(element);
  return { element, events };
}

const shadow = (element: LaWorkspaceElement) => element.shadowRoot!;
const navLabels = (element: LaWorkspaceElement) =>
  [...shadow(element).querySelectorAll('nav a')].map(link => link.textContent?.trim());
const heading = (element: LaWorkspaceElement) => shadow(element).querySelector('h1')?.textContent?.trim();

afterEach(async () => {
  document.body.replaceChildren();
  await settle();
  history.replaceState(null, '', '/');
});

describe('<la-workspace>', () => {
  it('renders the shell in its shadow root (Req 1.1, 4.1)', async () => {
    const { element } = workspace({}, { source: createStubSource() });
    await settle();
    expect(navLabels(element)).toEqual(['Home', 'Inventory', 'Reports', 'Diagrams']);
    expect(heading(element)).toBe('Home');
    expect(document.body.querySelector('nav')).toBeNull();
  });

  it('shows Administration only when the source allows it (Req 4.1)', async () => {
    const { element } = workspace({}, { source: createStubSource({ capabilities: { administer: true } }) });
    await settle();
    expect(navLabels(element)).toContain('Administration');
  });

  it('leaves out the features the host turns off', async () => {
    const { element } = workspace({}, { source: createStubSource(), features: { reports: false, diagrams: false } });
    await settle();
    expect(navLabels(element)).toEqual(['Home', 'Inventory']);
  });

  it('names the open model and version, read only, with no changes (Req 4.4)', async () => {
    const { element } = workspace({}, { source: createStubSource() });
    await settle();
    const status = shadow(element).querySelector('.law-status')?.textContent ?? '';
    expect(status).toContain('Acme online shop · stub');
    expect(status).toContain('Read only');
    expect(status).toContain('No changes');
    expect(shadow(element).querySelector('.law-facts')?.textContent).toContain('Inventory10');
  });

  it('dispatches la-ready and la-navigate, crossing the shadow root (Req 1.4)', async () => {
    const { events } = workspace({}, { source: createStubSource() });
    await settle();
    expect(events).toContainEqual({ type: 'la-navigate', detail: { path: '/' } });
    expect(events).toContainEqual({
      type: 'la-ready',
      detail: { model: 'https://example.org/acme/shop/model', version: 'stub' },
    });
  });

  it('routes through the hash when asked, and only one instance does (Req 1.8, WD-9)', async () => {
    const first = workspace({ routing: 'hash' }, { source: createStubSource() });
    const second = workspace({ routing: 'hash' }, { source: createStubSource() });
    await settle();
    expect(second.events.map(event => event.type)).toContain('la-error');
    expect(second.events.find(event => event.type === 'la-error')?.detail).toMatchObject({ code: 'routing-taken' });

    (shadow(first.element).querySelector('nav a[href$="/inventory"]') as HTMLAnchorElement).click();
    await settle();
    expect(location.hash).toBe('#/inventory');
    expect(heading(first.element)).toBe('Inventory');

    (shadow(second.element).querySelector('nav a[href$="/reports"]') as HTMLAnchorElement).click();
    await settle();
    expect(heading(second.element)).toBe('Reports');
    expect(location.hash).toBe('#/inventory');
  });

  it('offers the address of a search only in the instance that routes through the address (Req 4.3, 6.7)', async () => {
    const account = searchServer().account(actor('a'), 'Ada Example', EDITOR);
    await account.searches.add({ name: 'Orders', definition: {
      kind: 'inventory', version: 1, search: 'order', columns: { order: ['name', 'type'] },
    } });
    const first = workspace({ routing: 'hash' }, { source: searchSource(account).source });
    const second = workspace({ routing: 'hash' }, { source: searchSource(account).source });
    await settle();
    /** Shows the actions of the search in the panel of Inventory, and returns their names. */
    const actions = async (element: LaWorkspaceElement) => {
      (shadow(element).querySelector('nav a[href$="/inventory"]') as HTMLAnchorElement).click();
      await settle();
      shadow(element).querySelector<HTMLButtonElement>('.law-inventory-search-button')!.click();
      await settle();
      shadow(element).querySelector<HTMLButtonElement>('[data-search] [data-part=actions]')!.click();
      await settle();
      return [...shadow(element).querySelectorAll('.law-inventory-search-actions button')].map(button => button.textContent?.trim());
    };

    expect(await actions(first.element)).toEqual(['Rename…', 'Share', 'Copy address', 'Use when Inventory opens', 'Remove']);
    // The second instance did not get the address of the page, so a search in it has no address to copy.
    expect(second.events.find(event => event.type === 'la-error')?.detail).toMatchObject({ code: 'routing-taken' });
    expect(await actions(second.element)).toEqual(['Rename…', 'Share', 'Use when Inventory opens', 'Remove']);
  });

  it('keeps two instances independent (Req 1.8, WD-3)', async () => {
    const first = workspace({}, { source: createStubSource() });
    const second = workspace({}, { source: createStubSource() });
    await settle();
    (shadow(second.element).querySelector('nav a[href$="/diagrams"]') as HTMLAnchorElement).click();
    await settle();
    expect(heading(second.element)).toBe('Diagrams');
    expect(heading(first.element)).toBe('Home');
  });

  it('opens Administration on a deep link only when allowed (Req 4.1, 4.3)', async () => {
    const allowed = workspace({}, { source: createStubSource({ capabilities: { administer: true } }), routing: { mode: 'memory', initial: '/admin' } });
    const refused = workspace({}, { source: createStubSource(), routing: { mode: 'memory', initial: '/admin' } });
    await settle();
    expect(heading(allowed.element)).toBe('Administration');
    expect(heading(refused.element)).toBe('Home');
  });

  it('tears down when removed and releases the URL (Req 1.5)', async () => {
    const { element } = workspace({ routing: 'hash' }, { source: createStubSource() });
    await settle();
    expect(urlRoutingOwner()).toBe(element);
    element.remove();
    await settle();
    expect(shadow(element).querySelector('.law-host')?.childElementCount).toBe(0);
    expect(urlRoutingOwner()).toBeNull();
  });

  it('keeps its app through a move within the page', async () => {
    const { element, events } = workspace({}, { source: createStubSource() });
    await settle();
    (shadow(element).querySelector('nav a[href$="/inventory"]') as HTMLAnchorElement).click();
    await settle();
    const holder = document.createElement('div');
    document.body.append(holder);
    holder.append(element);
    await settle();
    // A new app would start again at Home, in memory, and be ready a second time.
    expect(heading(element)).toBe('Inventory');
    expect(events.filter(event => event.type === 'la-ready')).toHaveLength(1);
  });

  it('says when no source is configured (Req 2.6)', async () => {
    const { element, events } = workspace();
    await settle();
    expect(events.find(event => event.type === 'la-error')?.detail).toMatchObject({ code: 'source-unavailable' });
    expect(shadow(element).querySelector('[role="alert"]')?.textContent).toMatch(/No model source/);
  });

  it('says when a configuration is invalid', async () => {
    const { element, events } = workspace({ routing: 'history' }, { source: createStubSource() });
    await settle();
    expect(events.find(event => event.type === 'la-error')?.detail).toMatchObject({ code: 'config-invalid' });
    expect(shadow(element).querySelector('.law-fatal')?.textContent).toMatch(/base path/);
  });

  it('puts its styles in the shadow root and none in the document (Req 1.5, WD-8)', async () => {
    const { element } = workspace({}, { source: createStubSource() });
    await settle();
    expect(document.head.querySelectorAll('style')).toHaveLength(0);
    const inShadow = shadow(element).querySelectorAll('style').length + (shadow(element).adoptedStyleSheets?.length ?? 0);
    expect(inShadow).toBeGreaterThan(0);
  });

  it('takes a config set before the element was defined', async () => {
    const element = document.createElement('la-workspace-late') as HTMLElement & { config?: WorkspaceConfig };
    element.config = { source: createStubSource() };
    document.body.append(element);
    defineLaWorkspace('la-workspace-late');
    await settle();
    expect(element.shadowRoot?.querySelector('nav')).not.toBeNull();
  });

  it('shows the host\'s name and mark in the bar and on Home, and Linked.Archi\'s without them (Req 1.10, WD-85)', async () => {
    const plain = workspace({}, { source: createStubSource() });
    const named = workspace({}, { source: createStubSource(), branding: { name: 'Acme Architecture', mark: '/brand/mark.svg' } });
    const both = workspace({}, { source: createStubSource(), branding: { name: 'Acme', product: 'Atlas' } });
    await settle();
    const brand = (element: LaWorkspaceElement) => shadow(element).querySelector('.law-brand')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(brand(plain.element)).toBe('Linked.Archi Workspace');
    expect(brand(named.element)).toBe('Acme Architecture');
    expect(brand(both.element)).toBe('Acme Atlas');
    const logo = shadow(named.element).querySelector('img.law-brand-logo');
    expect(logo?.getAttribute('src')).toBe(new URL('/brand/mark.svg', document.baseURI).href);
    expect(logo?.getAttribute('alt')).toBe('');
    expect(shadow(named.element).querySelector('.law-brand-mark')).toBeNull();
    expect(shadow(plain.element).querySelector('.law-brand-logo')).toBeNull();
    expect(shadow(named.element).querySelector('.law-eyebrow')?.textContent).toBe('Acme Architecture');
    expect(shadow(plain.element).querySelector('.law-eyebrow')?.textContent).toBe('Linked.Archi');
  });

  it('adds the host\'s screens to the bar before Administration and shows its markup through a slot (Req 4.5, WD-85)', async () => {
    const { element, events } = workspace({}, {
      source: createStubSource({ capabilities: { administer: true } }),
      screens: [{ id: 'costs', label: 'Costs' }, { id: 'notes', label: 'Notes' }],
    });
    const costs = document.createElement('section');
    costs.slot = 'screen-costs';
    costs.innerHTML = '<h1 tabindex="-1">Running costs</h1><p>The host\'s own screen.</p>';
    element.append(costs);
    await settle();
    expect(navLabels(element)).toEqual(['Home', 'Inventory', 'Reports', 'Diagrams', 'Costs', 'Notes', 'Administration']);
    const slotFor = (id: string) => shadow(element).querySelector<HTMLSlotElement>(`slot[name="screen-${id}"]`);
    expect(slotFor('costs')).toBeNull();

    (shadow(element).querySelector('nav a[href$="/x/costs"]') as HTMLAnchorElement).click();
    await settle();
    expect(events).toContainEqual({ type: 'la-navigate', detail: { path: '/x/costs' } });
    expect(slotFor('costs')?.assignedElements()).toEqual([costs]);
    // Focus lands on the host's own heading, which the host made focusable (Req 15.1).
    expect(document.activeElement).toBe(costs.querySelector('h1'));

    (shadow(element).querySelector('nav a[href$="/x/notes"]') as HTMLAnchorElement).click();
    await settle();
    expect(slotFor('costs')).toBeNull();
    // Nothing assigned: the slot's own content names the screen.
    expect(slotFor('notes')?.assignedElements()).toEqual([]);
    expect(heading(element)).toBe('Notes');
    expect(shadow(element).querySelector('.law-host-screen-empty .law-lede')?.textContent).toMatch(/nothing on this screen/);
  });

  it('focuses the main region for a host\'s screen whose heading cannot take focus (Req 15.1)', async () => {
    const { element } = workspace({}, { source: createStubSource(), screens: [{ id: 'costs', label: 'Costs' }] });
    const costs = document.createElement('div');
    costs.slot = 'screen-costs';
    costs.innerHTML = '<h1>Running costs</h1>';
    element.append(costs);
    await settle();
    (shadow(element).querySelector('nav a[href$="/x/costs"]') as HTMLAnchorElement).click();
    await settle();
    expect(shadow(element).activeElement).toBe(shadow(element).querySelector('main'));
  });

  it('shows Nothing here for a screen the host did not give (Req 4.5)', async () => {
    const { element } = workspace({}, {
      source: createStubSource(), screens: [{ id: 'costs', label: 'Costs' }], routing: { mode: 'memory', initial: '/x/other' },
    });
    await settle();
    expect(heading(element)).toBe('Nothing here');
    expect(shadow(element).querySelector('slot')).toBeNull();
  });

  it('says when the host\'s screens are invalid', async () => {
    const { element, events } = workspace({}, { source: createStubSource(), screens: [{ id: 'Costs', label: 'Costs' }] });
    await settle();
    expect(events.find(event => event.type === 'la-error')?.detail).toMatchObject({ code: 'config-invalid' });
    expect(shadow(element).querySelector('.law-fatal')?.textContent).toMatch(/screen id/);
  });
});

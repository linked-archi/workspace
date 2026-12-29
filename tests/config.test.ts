import { describe, expect, it } from 'vitest';
import { resolveConfig } from '../src/config';
import { WorkspaceError } from '../src/errors';

describe('resolveConfig', () => {
  it('routes in memory, in English, with every feature on, unless told otherwise (WD-9)', () => {
    const config = resolveConfig(undefined, {});
    expect(config.routing).toEqual({ mode: 'memory' });
    expect(config.locale).toBe('en');
    expect(config.features).toEqual({ reports: true, diagrams: true, admin: true, import: true, export: true });
    expect(config.privacy.showContactDetails).toBe(false);
  });

  it('takes a base attribute as history routing under that base (Req 1.3)', () => {
    expect(resolveConfig(undefined, { base: '/ea/' }).routing).toEqual({ mode: 'history', base: '/ea/' });
  });

  it('lets attributes override the config', () => {
    const config = resolveConfig({ routing: { mode: 'memory' }, locale: 'de' }, { routing: 'hash', locale: 'fr' });
    expect(config.routing).toEqual({ mode: 'hash' });
    expect(config.locale).toBe('fr');
  });

  it('falls back to the page language before English', () => {
    expect(resolveConfig(undefined, {}, 'nl-BE').locale).toBe('nl-BE');
    expect(resolveConfig(undefined, {}, '').locale).toBe('en');
  });

  it('refuses history routing without a base path, and an unknown routing mode', () => {
    expect(() => resolveConfig(undefined, { routing: 'history' })).toThrow(WorkspaceError);
    expect(() => resolveConfig(undefined, { routing: 'sideways' })).toThrow(/not one of/);
  });

  it('keeps a feature the host turned off, and the rest on', () => {
    expect(resolveConfig({ features: { admin: false } }, {}).features.admin).toBe(false);
    expect(resolveConfig({ features: { admin: false } }, {}).features.reports).toBe(true);
  });

  it('reads model and version from the attributes', () => {
    const config = resolveConfig(undefined, { model: ' https://example.org/m/model ', version: '' });
    expect(config.model).toBe('https://example.org/m/model');
    expect(config.version).toBeUndefined();
  });

  it('keeps Linked.Archi\'s name and no screens of the host\'s unless given (Req 1.10, 4.5)', () => {
    const config = resolveConfig(undefined, {});
    expect(config.branding).toEqual({});
    expect(config.screens).toEqual([]);
  });

  it('takes the host\'s name, product and mark, the mark resolved against the page (Req 1.10, WD-85)', () => {
    const config = resolveConfig({ branding: { name: ' Acme Architecture ', product: 'Atlas', mark: '/brand/mark.svg' } }, {});
    expect(config.branding).toEqual({ name: 'Acme Architecture', product: 'Atlas', mark: new URL('/brand/mark.svg', document.baseURI).href });
  });

  it('refuses an empty name and a mark that is not an image address (WD-85)', () => {
    expect(() => resolveConfig({ branding: { name: ' ' } }, {})).toThrow(/branding.name/);
    expect(() => resolveConfig({ branding: { product: 7 as unknown as string } }, {})).toThrow(/branding.product/);
    expect(() => resolveConfig({ branding: { mark: 'javascript:alert(1)' } }, {})).toThrow(/branding.mark/);
    expect(() => resolveConfig({ branding: { mark: '' } }, {})).toThrow(WorkspaceError);
    expect(() => resolveConfig({ branding: 'Acme' as unknown as {} }, {})).toThrow(/branding must be/);
  });

  it('takes the host\'s screens by id and label (Req 4.5, WD-85)', () => {
    const config = resolveConfig({ screens: [{ id: 'costs', label: ' Costs ' }, { id: 'run-book-2', label: 'Run book' }] }, {});
    expect(config.screens).toEqual([{ id: 'costs', label: 'Costs' }, { id: 'run-book-2', label: 'Run book' }]);
  });

  it('refuses a screen id that cannot be a route and a slot name, a repeated id and an empty label (WD-85)', () => {
    for (const id of ['Costs', '2costs', 'costs/2', 'costs ', '', 'a'.repeat(41)]) {
      expect(() => resolveConfig({ screens: [{ id, label: 'Costs' }] }, {})).toThrow(WorkspaceError);
    }
    expect(() => resolveConfig({ screens: [{ id: 'costs', label: 'A' }, { id: 'costs', label: 'B' }] }, {})).toThrow(/twice/);
    expect(() => resolveConfig({ screens: [{ id: 'costs', label: '' }] }, {})).toThrow(/needs a label/);
    expect(() => resolveConfig({ screens: { id: 'costs' } as unknown as [] }, {})).toThrow(/list/);
  });

  it('keeps the host\'s sign-out function, and has none when the host gives none (Req 1.11, WD-86)', () => {
    const signOut = async () => {};
    expect(resolveConfig({ signOut }, {}).signOut).toBe(signOut);
    expect('signOut' in resolveConfig(undefined, {})).toBe(false);
  });

  it('refuses a signOut that is not a function (WD-86)', () => {
    expect(() => resolveConfig({ signOut: '/logout' as unknown as () => void }, {})).toThrow(/signOut must be a function/);
    expect(() => resolveConfig({ signOut: null as unknown as () => void }, {})).toThrow(WorkspaceError);
  });

  it('keeps the host\'s function for a model\'s address, and refuses one that is not a function (Req 4.6, WD-92)', () => {
    const modelAddress = ({ id }: { readonly id: string }) => `/ea/?model=${id}`;
    expect(resolveConfig({ modelAddress }, {}).modelAddress).toBe(modelAddress);
    expect('modelAddress' in resolveConfig(undefined, {})).toBe(false);
    for (const given of ['/ea/?model=', null])
      expect(() => resolveConfig({ modelAddress: given as unknown as typeof modelAddress }, {})).toThrow(/modelAddress must be a function/);
  });
});

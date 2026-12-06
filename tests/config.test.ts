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
});

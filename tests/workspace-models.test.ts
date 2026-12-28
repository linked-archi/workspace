import { describe, expect, it } from 'vitest';
import { readWorkspaceModels, readWorkspaceNames } from '../src/sources/workspace-models';

// The checks of the platform's two lists: the account's workspaces, and the models in one that the account can read
// (Req 2.7, PD-27).
const model = (id: string, fields: Record<string, unknown> = {}) =>
  ({ id, workspaceId: 'architecture', modelIri: `https://example.test/${id}/model`, ...fields });

describe('the account\'s workspaces', () => {
  it('gives the identifier and the name of each', () => {
    expect(readWorkspaceNames({ workspaces: [
      { id: 'architecture', name: 'Shop architecture', role: 'editor', reviewPolicy: 'optional' },
      { id: 'sales', name: 'Sales', role: 'viewer', reviewPolicy: 'four-eyes' },
    ] })).toEqual([{ id: 'architecture', name: 'Shop architecture' }, { id: 'sales', name: 'Sales' }]);
    expect(readWorkspaceNames({ workspaces: [] })).toEqual([]);
  });

  it('refuses an answer that is not a list of workspaces', () => {
    const workspace = { id: 'architecture', name: 'Shop architecture' };
    for (const answer of [
      null, [], {}, { workspaces: {} }, { workspaces: [null] }, { workspaces: [workspace, workspace] },
      ...[{ id: '../models' }, { id: 7 }, { name: ' ' }, { name: undefined }, { name: 'n'.repeat(121) }]
        .map(fields => ({ workspaces: [{ ...workspace, ...fields }] })),
    ]) expect(() => readWorkspaceNames(answer)).toThrow('invalid list of workspaces');
  });
});

describe('the models of a workspace', () => {
  it('names each model in the language asked for, and otherwise as the kernel chooses', () => {
    const names = [{ value: 'Kundenverwaltung', language: 'de' }, { value: 'Customer management', language: 'en' }];
    const answer = { models: [
      model('crm', { names }), model('shop', { names: [{ value: 'Shop' }] }), model('banque', { names: [{ value: 'Banque', language: 'fr' }] }),
    ] };
    const labels = (locale?: string) => readWorkspaceModels(answer, 'architecture', locale).map(({ id, label }) => [id, label]);
    expect(labels()).toEqual([['crm', 'Customer management'], ['shop', 'Shop'], ['banque', 'Banque']]);
    expect(labels('de-CH')).toEqual([['crm', 'Kundenverwaltung'], ['shop', 'Shop'], ['banque', 'Banque']]);
  });

  it('gives no label to a model without a name, and skips a name that cannot be shown', () => {
    const labels = (names: unknown) => readWorkspaceModels({ models: [model('shop', { names })] }, 'architecture');
    for (const names of [undefined, [], {}, 'Shop', [null], [{ value: ' ' }], [{ value: 7 }], [{ value: 'n'.repeat(201) }]])
      expect(labels(names)).toEqual([{ id: 'shop' }]);
    expect(labels([{ value: '', language: 'en' }, { value: 'n'.repeat(200), language: 7 }])).toEqual([{ id: 'shop', label: 'n'.repeat(200) }]);
  });

  it('refuses an answer that is not a list of models of this workspace', () => {
    for (const answer of [
      null, {}, { models: {} }, { models: [null] }, { models: [model('shop'), model('shop')] }, { models: [model('../shop')] },
      { models: [model('shop', { workspaceId: 'sales' })] }, { models: [model('shop', { workspaceId: undefined })] },
    ]) expect(() => readWorkspaceModels(answer, 'architecture')).toThrow('invalid list of models');
  });
});

import { describe, expect, it } from 'vitest';
import { failedAddition, failedManagement, readWorkspaceModel, readWorkspaceModelList, readWorkspaceModels, readWorkspaceNames } from '../src/sources/workspace-models';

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

describe('the models that Administration lists (Req 14.10)', () => {
  it('gives each model with its address, and what the account can do', () => {
    const names = [{ value: 'Kundenverwaltung', language: 'de' }, { value: 'Customer management', language: 'en' }];
    const models = [model('crm', { names }), model('shop')];
    expect(readWorkspaceModelList({ add: true, manage: true, models }, 'architecture', 'de')).toEqual({ workspaceId: 'architecture', add: true, manage: true, models: [
      { id: 'crm', iri: 'https://example.test/crm/model', label: 'Kundenverwaltung' }, { id: 'shop', iri: 'https://example.test/shop/model' },
    ] });
    // An earlier platform does not say whether models can be added or managed, and offers neither.
    expect(readWorkspaceModelList({ models: [] }, 'architecture')).toEqual({ workspaceId: 'architecture', add: false, manage: false, models: [] });
  });

  it('refuses an answer that is not a list of models of this workspace', () => {
    for (const answer of [null, {}, { models: {} }, { add: 'yes', models: [] }, { manage: 1, models: [] }, { models: [model('shop'), model('shop')] }])
      expect(() => readWorkspaceModelList(answer, 'architecture')).toThrow('invalid list of models');
    for (const fields of [{ id: '../shop' }, { workspaceId: 'sales' }, { modelIri: undefined }, { modelIri: '' }])
      expect(() => readWorkspaceModel(model('shop', fields), 'architecture')).toThrow('invalid model');
  });

  it('tells a refusal from an answer that leaves open whether the model was added', () => {
    const answer = (status: number, code = '', findings?: unknown) => failedAddition(Object.assign(new Error('The reason.'), { status, code, findings }));
    for (const status of [400, 409, 422]) expect(answer(status)).toEqual({ outcome: 'refused', reason: 'The reason.', findings: [] });
    expect(answer(403)).toEqual({ outcome: 'forbidden' });
    expect(answer(404)).toEqual({ outcome: 'gone' });
    // Only a proxy answers 413. Sending the same model again cannot help then.
    expect(answer(413)).toEqual({ outcome: 'too-large' });
    expect(answer(503, 'unavailable')).toEqual({ outcome: 'unavailable', reason: 'The reason.' });
    // A proxy that stopped waiting answers without the platform's code.
    for (const lost of [answer(503), answer(502), answer(504), answer(500), failedAddition(new TypeError('Failed to fetch')), failedAddition(undefined)])
      expect(lost).toEqual({ outcome: 'failed' });
  });

  it('tells how turning editing on, or removing a model, ended', () => {
    const answer = (status: number, code = '') => failedManagement(Object.assign(new Error('The reason.'), { status, code, findings: [] }));
    expect(answer(409, 'last_model')).toEqual({ outcome: 'refused', reason: 'The reason.' });
    expect(answer(403)).toEqual({ outcome: 'forbidden' });
    expect(answer(404)).toEqual({ outcome: 'gone' });
    expect(answer(503, 'unavailable')).toEqual({ outcome: 'unavailable', reason: 'The reason.' });
    for (const lost of [answer(503), answer(413), answer(500), failedManagement(new TypeError('Failed to fetch'))])
      expect(lost).toEqual({ outcome: 'failed' });
  });

  it('keeps the findings that can be shown', () => {
    const finding = { severity: 'Violation', message: 'A name is missing.', focusNode: 'https://example.test/a', resultPath: 'https://example.test/name' };
    expect(failedAddition({ status: 422, message: 'The reason.', findings: [
      { ...finding, sourceShape: 'https://example.test/shape', advisory: false }, { severity: 'Warning', message: 'Odd.', focusNode: 7 },
      null, { severity: 'Violation' }, { message: 'No severity.' },
    ] })).toEqual({ outcome: 'refused', reason: 'The reason.', findings: [finding, { severity: 'Warning', message: 'Odd.' }] });
    expect(failedAddition({ status: 422, message: 'The reason.', findings: 'none' })).toMatchObject({ findings: [] });
  });
});

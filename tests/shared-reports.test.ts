// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readReportDefinition, type ReportDefinition } from '../src/model/report-definition';
import {
  canRemoveSharedReport, readSharedReportList, sameReportDefinition, sharedReportRefusal, type SharedReport,
} from '../src/sources/shared-reports';

const QUESTION: ReportDefinition = {
  kind: 'question', iri: 'https://example.test/questions#unviewed', bindings: { focus: '', view: 'urn:view' }, tableOnly: true,
};
const KNOWN: readonly ReportDefinition[] = [
  QUESTION,
  { kind: 'quality', severity: '' },
  { kind: 'quality', severity: 'Warning' },
  { kind: 'roadmap', tableOnly: false },
  { kind: 'portfolio', horizontal: 'urn:field:criticality', vertical: 'urn:field:fit' },
];
const record = (over: Record<string, unknown> = {}) => ({
  id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'Unviewed elements', assets: 'a'.repeat(64),
  definition: QUESTION, authorId: 'oidc-' + '1'.repeat(64), own: true, createdAt: '2026-12-11T09:00:00Z', ...over,
});
const list = (...definitions: unknown[]) => ({ revision: 'b'.repeat(64), definitions });

describe('a report definition another account wrote (Req 12.15)', () => {
  it('is read as a copy for each kind this workspace knows', () => {
    for (const definition of KNOWN) {
      const stored = JSON.parse(JSON.stringify(definition));
      const read = readReportDefinition(stored);
      expect(read).toEqual(definition);
      expect(read).not.toBe(stored);
    }
    const stored = JSON.parse(JSON.stringify(QUESTION));
    expect((readReportDefinition(stored) as typeof QUESTION).bindings).not.toBe(stored.bindings);
  });

  it('is not a definition with an unknown kind, a missing setting, another type or a setting this version does not read', () => {
    for (const other of [
      undefined, null, 'question', 7, [], [QUESTION], {}, { kind: 'heatmap', metric: 'cost' },
      { ...QUESTION, kind: 'Question' }, { ...QUESTION, iri: '' }, { ...QUESTION, iri: 7 }, { ...QUESTION, tableOnly: 'yes' },
      { ...QUESTION, bindings: null }, { ...QUESTION, bindings: ['urn:view'] }, { ...QUESTION, bindings: { view: 7 } },
      { ...QUESTION, bindings: { view: { iri: 'urn:view' } } }, { kind: 'question', iri: QUESTION.iri, tableOnly: true },
      { ...QUESTION, sort: 'label' },
      { kind: 'quality' }, { kind: 'quality', severity: 'Fatal' }, { kind: 'quality', severity: null },
      { kind: 'quality', severity: '', tableOnly: true },
      { kind: 'roadmap' }, { kind: 'roadmap', tableOnly: 1 }, { kind: 'roadmap', tableOnly: true, from: '2027' },
      { kind: 'portfolio', horizontal: 'urn:x' }, { kind: 'portfolio', horizontal: '', vertical: 'urn:y' },
      { kind: 'portfolio', horizontal: 'urn:x', vertical: 'urn:y', size: 'urn:z' },
    ]) expect(readReportDefinition(other), JSON.stringify(other)).toBeUndefined();
  });

  it('compares as the same record whatever order a store kept its settings in', () => {
    const reordered = { tableOnly: true, bindings: { view: 'urn:view', focus: '' }, iri: QUESTION.iri, kind: 'question' } as ReportDefinition;
    expect(sameReportDefinition(QUESTION, reordered)).toBe(true);
    expect(sameReportDefinition(QUESTION, { ...QUESTION, tableOnly: false })).toBe(false);
    expect(sameReportDefinition(QUESTION, { ...QUESTION, bindings: { focus: '', view: 'urn:other' } })).toBe(false);
    expect(sameReportDefinition(QUESTION, undefined)).toBe(false);
    expect(sameReportDefinition(undefined, undefined)).toBe(false);
  });
});

describe('the platform\'s list of shared definitions (Req 12.15)', () => {
  it('keeps each record, and lists one it cannot read without a definition', () => {
    // Another account's record can name its author, so that the list says who shared it (Req 9.7).
    const other = record({ id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', name: 'Heat map', own: false, authorName: 'Robin Example',
      definition: { kind: 'heatmap', metric: 'cost' } });
    const read = readSharedReportList(list(record(), other));
    expect(read.revision).toBe('b'.repeat(64));
    expect(read.reports).toEqual([
      { id: record().id, name: 'Unviewed elements', assets: 'a'.repeat(64), definition: QUESTION, own: true,
        authorId: 'oidc-' + '1'.repeat(64), createdAt: '2026-12-11T09:00:00Z' },
      { id: other.id, name: 'Heat map', assets: 'a'.repeat(64), own: false,
        authorId: 'oidc-' + '1'.repeat(64), authorName: 'Robin Example', createdAt: '2026-12-11T09:00:00Z' },
    ]);
    expect(Object.hasOwn(read.reports[1]!, 'definition')).toBe(false);
    expect(readSharedReportList(list()).reports).toEqual([]);
  });

  it('refuses a list that is not what the platform documents', () => {
    for (const invalid of [
      undefined, null, [], {}, { revision: 'b'.repeat(64) }, { revision: 'B'.repeat(64), definitions: [] },
      { revision: 'b'.repeat(63), definitions: [] }, { revision: 'b'.repeat(64), definitions: {} },
      list(null), list('report'), list(record(), record()),
      list(record({ id: 'report-1' })), list(record({ id: record().id.toUpperCase() })),
      list(record({ name: '' })), list(record({ name: ' Padded' })), list(record({ name: 7 })),
      list(record({ assets: 'a'.repeat(63) })), list(record({ assets: undefined })),
      list(record({ definition: null })), list(record({ definition: [QUESTION] })), list(record({ definition: 'question' })),
      list(record({ definition: { iri: QUESTION.iri } })), list(record({ definition: { kind: 7 } })),
      list(record({ authorId: '' })), list(record({ own: 'yes' })), list(record({ own: undefined })),
      list(record({ authorName: ' ' })), list(record({ authorName: 'a'.repeat(121) })), list(record({ authorName: 7 })),
      list(record({ authorName: 'Robin\nExample' })),
      list(record({ createdAt: 'yesterday' })), list(record({ createdAt: 1765443600 })),
    ]) expect(() => readSharedReportList(invalid), JSON.stringify(invalid)).toThrow('invalid list of shared report definitions');
  });

  it('names why the platform refused a change, where its answer says so', () => {
    const refused = (status: number, code = '') => sharedReportRefusal(Object.assign(new Error('refused'), { status, code }));
    expect(refused(400, 'invalid_request')).toBe('invalid');
    expect(refused(412, 'report_definitions_changed')).toBe('changed');
    expect(refused(409, 'report_definition_exists')).toBe('exists');
    expect(refused(409, 'report_definition_limit')).toBe('limit');
    expect(refused(404, 'not_found')).toBe('gone');
    expect(refused(403, 'forbidden')).toBe('forbidden');
    for (const other of [refused(409, 'head_changed'), refused(500), refused(428, 'revision_required'),
      sharedReportRefusal(new Error('offline')), sharedReportRefusal(undefined), sharedReportRefusal(null), sharedReportRefusal('403')])
      expect(other).toBeUndefined();
  });

  it('lets an account remove its own definition while it can share, and any when it manages the list', () => {
    const own = { own: true } as SharedReport;
    const another = { own: false } as SharedReport;
    expect(canRemoveSharedReport(undefined, own)).toBe(false);
    expect(canRemoveSharedReport({ add: false, manage: false }, own)).toBe(false);
    expect(canRemoveSharedReport({ add: true, manage: false }, own)).toBe(true);
    expect(canRemoveSharedReport({ add: true, manage: false }, another)).toBe(false);
    expect(canRemoveSharedReport({ add: true, manage: true }, another)).toBe(true);
  });
});

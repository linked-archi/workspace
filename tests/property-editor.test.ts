import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { PropertyShape, RdfValue } from '@linked.archi/kernel/property-shapes';
import PropertyEditor from '../src/features/element/PropertyEditor.vue';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import { createTranslator } from '../src/i18n';

const session = vi.hoisted(() => ({
  revision: 0,
  selected: 'urn:example:element',
  canWrite: true,
  busy: false,
  values: vi.fn(),
  setValues: vi.fn(),
  classReferences: vi.fn(),
  propertyStatements: vi.fn(),
  labelOf: (iri: string) => iri.split('#').pop() ?? iri,
}));
vi.mock('../src/stores/session', () => ({ useSessionStore: () => session }));

const path = 'urn:example:status';
const languageString = NAMESPACES.rdf + 'langString';
let mounted: App | undefined;

function render(shape: Partial<PropertyShape>, existing: RdfValue[] = []) {
  session.values.mockReturnValue(existing);
  const field: PropertyShape = {
    path, label: 'Status', group: '', presentationIssues: [], minCount: 0,
    choices: [], languages: [], shapes: [], unsupported: [], ...shape,
  };
  mounted = createApp(PropertyEditor, { field });
  mounted.provide(WorkspaceKey, {
    config: resolveConfig({ locale: 'fr' }, {}),
    t: createTranslator('fr'),
    emit: () => {},
  });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  return root.querySelector('form')!;
}

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  document.body.replaceChildren();
  vi.clearAllMocks();
});

it('selects the authored RDF term even when a choice shares another choice’s text', async () => {
  const choices: RdfValue[] = [
    { kind: 'literal', value: 'urn:example:ready', datatype: NAMESPACES.xsd + 'string' },
    { kind: 'iri', value: 'urn:example:ready' },
    { kind: 'literal', value: 'OK', language: 'en', datatype: languageString },
    { kind: 'literal', value: 'OK', language: 'fr', datatype: languageString },
    { kind: 'literal', value: '1', datatype: NAMESPACES.xsd + 'integer' },
  ];
  const form = render({ choices }, [choices[0]]);
  const select = form.querySelector('select')!;
  expect(form.querySelectorAll('select')).toHaveLength(1);
  expect(select.value).toBe('0');
  for (const index of [1, 3, 4]) {
    select.value = String(index);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(session.setValues).toHaveBeenLastCalledWith(path, [choices[index]]);
  }
});

it.each([
  [NAMESPACES.xsd + 'date', { kind: 'literal', value: '2026-11-25Z', datatype: NAMESPACES.xsd + 'date' }, false],
  [languageString, { kind: 'literal', value: 'Actif', datatype: languageString, language: 'fr' }, true],
] as const)('adds a literal of type %s with its authored datatype', async (datatype, value, hasLanguage) => {
  const form = render({ datatype });
  form.querySelector('button')!.click();
  await nextTick();
  const text = form.querySelector(datatype === languageString ? 'textarea' : 'input[type=text]') as HTMLInputElement;
  text.value = value.value;
  text.dispatchEvent(new Event('input', { bubbles: true }));
  expect(form.querySelector('select')).toBeNull();
  expect(!!form.querySelector('.law-language')).toBe(hasLanguage);
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(session.setValues).toHaveBeenLastCalledWith(path, [value]);
});

it('offers model references while keeping an existing value outside the picker', async () => {
  const classIri = 'urn:example:service';
  const external: RdfValue = { kind: 'iri', value: 'urn:other:existing' };
  const candidate = { iri: 'urn:example:payments', label: 'Paiements' };
  session.classReferences.mockReturnValue([candidate]);
  const form = render({ classIri }, [external]);
  const existing = form.querySelector('select')!;
  expect(session.classReferences).toHaveBeenCalledWith(classIri);
  expect(existing.value).toBe(external.value);
  expect(existing.options[0].disabled).toBe(true);
  form.querySelector<HTMLButtonElement>('.law-actions button[type=button]')!.click();
  await nextTick();
  const picker = form.querySelectorAll('select')[1];
  const apply = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  expect(apply.disabled).toBe(true);
  expect(picker.options[1].text).toBe(candidate.label);
  picker.value = candidate.iri;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
  expect(apply.disabled).toBe(false);
  apply.click();
  expect(session.setValues).toHaveBeenLastCalledWith(path, [external, { kind: 'iri', value: candidate.iri }]);
});

it.each([
  ['decimal', 'decimal', '123456789.123456789'],
  ['integer', 'numeric', '9007199254740993'],
  ['anyURI', 'url', '../other/model'],
])('edits xsd:%s as text and submits its datatype and original input', async (type, inputmode, value) => {
  const datatype = NAMESPACES.xsd + type;
  const form = render({ datatype, maxCount: 1 });
  const add = form.querySelector('button')!;
  add.click();
  await nextTick();
  expect(add.disabled).toBe(true);
  const input = form.querySelector('input')!;
  expect(input.inputMode).toBe(inputmode);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  form.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
  expect(session.setValues).toHaveBeenLastCalledWith(path, [{ kind: 'literal', value, datatype }]);
});

it('offers both booleans and preserves an existing boolean term until changed', async () => {
  const datatype = NAMESPACES.xsd + 'boolean';
  const value: RdfValue = { kind: 'literal', datatype, value: '1' };
  const form = render({ datatype }, [value]);
  const select = form.querySelector('select')!;
  const apply = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  expect(select.value).toBe('1');
  apply.click();
  expect(session.setValues).toHaveBeenLastCalledWith(path, [value]);
  select.value = 'false';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
  apply.click();
  expect(session.setValues).toHaveBeenLastCalledWith(path, [{ ...value, value: 'false' }]);
});

it('links to web URI literals while keeping other schemes as editable text', async () => {
  const datatype = NAMESPACES.xsd + 'anyURI';
  const form = render({ datatype }, [{ kind: 'literal', value: 'https://example.org/model', datatype }]);
  expect(form.querySelector('a')?.href).toBe('https://example.org/model');
  const input = form.querySelector('input')!;
  input.value = 'javascript:void(0)';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  expect(form.querySelector('a')).toBeNull();
  expect(input.value).toBe('javascript:void(0)');
});

it('displays unsupported RDF terms as read-only statements', () => {
  const statement = '<urn:example:element> <urn:example:status> <<( <urn:s> <urn:p> <urn:o> )>> .';
  session.propertyStatements.mockReturnValue([statement]);
  const form = render({ unsupported: ['term'] });
  expect(form.querySelector('.law-field-statements')?.textContent).toContain(statement);
  expect(form.querySelector('button')).toBeNull();
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(session.setValues).not.toHaveBeenCalled();
});

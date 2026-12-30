import { readFile } from 'node:fs/promises';
import { IRI } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { afterEach, expect, it } from 'vitest';
// Importing the package defines the <la-workspace> element.
import '@linked.archi/workspace';
import type { LaWorkspaceElement } from '@linked.archi/workspace';
import { createStubSource } from '@linked.archi/workspace/testing';
import { EditableModel } from '../src/model/editor-session';

// Tests for giving the open model another name on Home (Req 14.11).
const SEED = 'node_modules/@linked.archi/kernel/fixtures/interoperability/shop-seed.ttl';

let element: LaWorkspaceElement | undefined;
let model: EditableModel | undefined;
afterEach(async () => {
  element?.remove();
  element = undefined;
  await settle();
  model?.dispose();
  model = undefined;
});

async function settle() {
  for (let turn = 0; turn < 8; turn++) await new Promise(resolve => setTimeout(resolve));
}
const open = async (locale?: string) => model = await EditableModel.open(await readFile(SEED, 'utf8'), 'shop.ttl', { locale });
const names = (editor: EditableModel) => editor.values(editor.iri, IRI.prefLabel).map(({ value, language }) => [value, language]).sort();
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

/** Shows Home for the model of the kernel's fixture, for an account that can or cannot change it. */
async function home(write: 'save' | 'none' = 'save') {
  const editor = await open();
  const source = createStubSource();
  element = document.createElement('la-workspace') as LaWorkspaceElement;
  element.config = { source: { ...source, capabilities: async () => ({ ...await source.capabilities(), write }),
    open: async ref => ({ ...await source.open(ref), readOnly: false, editor, get label() { return editor.label; } }) } };
  document.body.append(element);
  await settle();
  const root = element.shadowRoot!;
  const facts = () => root.querySelector('.law-facts')!;
  const button = (name: string) => [...facts().querySelectorAll('button')].find(item => text(item) === name);
  const field = () => facts().querySelector('input');
  const press = async (name: string) => {
    expect(button(name), name).toBeTruthy();
    button(name)!.click();
    await settle();
  };
  const type = async (value: string) => {
    field()!.value = value;
    field()!.dispatchEvent(new Event('input'));
    await settle();
  };
  return { button, editor, facts, field, press, root, type };
}

it('gives the model another name as a change in the draft, and shows it in the top bar', async () => {
  const { button, editor, facts, field, press, root, type } = await home();
  await press('Rename');
  expect(field()!.value).toBe('Acme online shop');
  expect(root.activeElement).toBe(field());
  await type('   ');
  expect(button('Rename')!.disabled).toBe(true);
  await type(' Web shop ');
  await press('Rename');
  expect(names(editor)).toEqual([['Web shop', 'en']]);
  expect(field()).toBeNull();
  expect(text(facts().querySelector('dd'))).toBe('Web shop Rename');
  expect(text(root.querySelector('.law-topbar .law-chip--model'))).toMatch(/^Web shop /);
  expect(root.activeElement).toBe(button('Rename'));
  // Undo takes the name back, as for every other change.
  editor.undo();
  await settle();
  expect(text(facts().querySelector('dd'))).toBe('Acme online shop Rename');
  expect(text(root.querySelector('.law-topbar .law-chip--model'))).toMatch(/^Acme online shop /);
}, 10_000);

it('changes nothing when renaming is cancelled, and is not offered for a model that the account cannot change', async () => {
  const writable = await home();
  await writable.press('Rename');
  await writable.type('Web shop');
  await writable.press('Cancel');
  expect(writable.editor.dirty).toBe(false);
  expect(writable.root.activeElement).toBe(writable.button('Rename'));
  element!.remove();
  await settle();
  model!.dispose();
  const { button, facts } = await home('none');
  expect(text(facts().querySelector('dd'))).toBe('Acme online shop');
  expect(button('Rename')).toBeUndefined();
}, 10_000);

it('changes the name that is shown, and keeps the names in other languages', async () => {
  const editor = await open('de-CH');
  const iri = editor.iri;
  // The model has no German name, so the English one is shown and changed.
  editor.renameModel('Web shop');
  expect(names(editor)).toEqual([['Web shop', 'en']]);
  editor.rename(iri, 'Webladen', 'de');
  editor.renameModel('Online-Laden');
  expect(names(editor)).toEqual([['Online-Laden', 'de'], ['Web shop', 'en']]);
  // A name without a language stays without one.
  editor.setValues(iri, IRI.prefLabel, [{ kind: 'literal', value: 'Shop' }]);
  editor.renameModel('Web shop');
  expect(names(editor)).toEqual([['Web shop', '']]);
  // A model without a name gets one in the language of the workspace.
  editor.setValues(iri, IRI.prefLabel, []);
  editor.renameModel('Laden');
  expect(names(editor)).toEqual([['Laden', 'de-ch']]);
  const before = editor.snapshot();
  editor.renameModel(' Laden ');
  expect(editor.snapshot()).toEqual(before);
  expect(() => editor.renameModel(' ')).toThrow('Enter a name');
}, 10_000);

it('is refused while a metamodel of the model is missing', async () => {
  model = await EditableModel.open(await readFile(SEED, 'utf8'), 'shop.ttl', { assetSource: { kind: 'uploaded', fetch: async () => null } });
  expect(model.writable).toBe(false);
  expect(model.canRenameModel).toBe(false);
}, 10_000);

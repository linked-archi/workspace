import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createPinia } from 'pinia';
import { createApp, nextTick, type App, type Component } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Quad } from '@rdfjs/types';
import { modelQuads } from '@linked.archi/kernel/model-manager/model-queries.js';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import DataQualityReport from '../src/features/reports/DataQualityReport.vue';
import ReviewScreen from '../src/features/review/ReviewScreen.vue';
import { createTranslator } from '../src/i18n';
import { EditableModel } from '../src/model/editor-session';
import { openLocal } from '../src/sources/local-source';
import type { OpenModel, PlatformFinding, PlatformReview } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

// A hosted review lists the platform's findings on the candidate by what they say (Req 9.4, 10.3). With contact
// details hidden, the host's default, only a finding that would reveal one is held back (WD-42, WD-54).
const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const SHOP = 'https://example.org/acme/shop/';
const AM = 'https://meta.linked.archi/archimate4/onto#';
const SKOS = 'http://www.w3.org/2004/02/skos/core#';
const SET = 'https://platform.qualification.example.org/meta/acme/architecture/operations/1.0.0/';
// The shop, with a business actor that the model names by an e-mail address.
const shop = readFileSync(join(kernel, 'fixtures/interoperability/archimate4-demo.trig'), 'utf8')
  + '\nmg:semantic { m:sales-desk a am4:BusinessActor; skos:prefLabel "sales-desk@example.org"@en; arch:inModel m:model. }\n';
// Two of the shop's own findings, from the shapes' SPARQL-based rules, as the platform's codec sends them.
const [payments, hosting] = (JSON.parse(readFileSync(join(kernel, 'fixtures/interoperability/expected-findings.json'), 'utf8')) as
  { focusNode: string; message: string; sourceShape: string }[])
  .filter(finding => [SHOP + 'payments', SHOP + 'hosting'].includes(finding.focusNode))
  .map(({ focusNode, message, sourceShape }): PlatformFinding => ({ severity: 'Info', message, focusNode, sourceShape, advisory: 'true' }));
const term = `The metamodel set this version is pinned to does not define <${SET}onto#LoyaltyScheme>.`;

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/**
 * The Review screen over the shop as a hosted model, its `editor` or a new one, with `review` loaded as the platform
 * answers it. `snapshots`: the RDF of the review's target version and candidate, which the platform gives for a
 * review ready to publish. Closing the model at the end disposes the editor.
 */
async function reviewScreen(review: Omit<PlatformReview, 'id' | 'modelId' | 'branchId' | 'targetVersion' | 'origin' | 'authorId'>,
  options: { editor?: EditableModel; showContactDetails?: boolean; snapshots?: { before: Quad[]; after: Quad[] } } = {}) {
  const editor = options.editor ?? await EditableModel.open(shop, 'shop.trig');
  const stub = createStubSource();
  const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: 'first' };
  const answer: PlatformReview = {
    id: 'findings', modelId: 'shop', branchId: 'main', targetVersion: 'first', origin: 'workspace', authorId: 'editor', ...review,
  };
  const opened: OpenModel = {
    ...await openLocal(editor), ref: { iri: editor.iri, branchId: branch.id }, base: { id: 'first' }, readOnly: false,
    platform: {
      branch, assetBundle: { id: 'la-gram-bundled', sha256: '0'.repeat(64) },
      branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(),
      review: vi.fn(async () => ({ review: answer, ...(options.snapshots ? { snapshots: options.snapshots } : {}) })),
    },
  };
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({ ...stub, open: async () => opened, capabilities: async () => ({ ...await stub.capabilities(), write: 'propose' as const }) });
  mounted = createApp(ReviewScreen);
  mounted.use(pinia);
  // Review reads the address's query, for a review that Home links to.
  mounted.use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] }));
  mounted.provide(WorkspaceKey, {
    config: resolveConfig({ locale: 'en', privacy: { showContactDetails: options.showContactDetails ?? false } }, {}),
    t: createTranslator('en'), emit: () => {},
  });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  await session.loadPlatformReview('findings');
  await settle();
  expect(session.platformReview?.id).toBe('findings');
  const list = [...root.querySelectorAll('h3')].find(heading => heading.textContent === 'Validation findings')?.nextElementSibling;
  return { list, items: () => [...list?.querySelectorAll('li') ?? []].map(item => item.textContent?.replace(/\s+/g, ' ').trim()), root };
}

async function unmount() {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
}

afterEach(unmount);

describe('a hosted review\'s validation findings', { timeout: 10_000 }, () => {
  it('says what each finding says and what it is about, and holds back only a finding that would reveal a contact detail (WD-42, WD-54)', async () => {
    const findings: PlatformFinding[] = [
      payments!, hosting!,
      // No message: its severity and the element it is about.
      { severity: 'Warning', focusNode: SHOP + 'web-shop', resultPath: SKOS + 'definition' },
      // About a resource the blocked change adds: the review cannot name it. A message is text, whatever it holds.
      { severity: 'Violation', message: term, focusNode: SHOP + 'loyalty-programme' },
      // A contact field of the resource: its message says nothing of the address, its path does.
      { severity: 'Violation', message: 'More than 1 values', focusNode: SHOP + 'payments', resultPath: 'https://schema.org/email' },
      // A resource the model names by an e-mail address.
      { severity: 'Violation', message: 'Less than 1 values', focusNode: SHOP + 'sales-desk', resultPath: SKOS + 'definition' },
      // A resource whose IRI is a contact address.
      { severity: 'Info', message: 'Business actor has no relationships.', focusNode: 'mailto:orders@example.org' },
      // A line of a validator's report, which names the resource in its message alone.
      { severity: 'Violation', message: 'sales-desk@example.org (Business actor) · Name: Less than 1 values' },
    ];
    const hidden = await reviewScreen({ state: 'blocked', findings });
    const named = [
      `Info · Payments · ${payments!.message}`,
      `Info · Hosting · ${hosting!.message}`,
      'Warning · Web shop',
      `Violation · ${term}`,
    ];
    const held = 'A contact detail has a validation finding.';
    expect(hidden.items()).toEqual([...named, `Violation · ${held}`, `Violation · ${held}`, `Info · ${held}`, `Violation · ${held}`]);
    expect(hidden.list?.querySelectorAll('li > :not(strong)')).toHaveLength(0);
    for (const word of ['More than 1 values', 'sales-desk@example.org', 'orders@example.org', 'no relationships']) {
      expect(hidden.root.textContent).not.toContain(word);
    }
    await unmount();

    // A host that shows contact details is shown every finding whole.
    const shown = await reviewScreen({ state: 'blocked', findings }, { showContactDetails: true });
    expect(shown.items()).toEqual([
      ...named,
      'Violation · Payments · More than 1 values',
      'Violation · sales-desk@example.org · Less than 1 values',
      'Info · Business actor has no relationships.',
      'Violation · sales-desk@example.org (Business actor) · Name: Less than 1 values',
    ]);
  });

  it('names what a finding is about by the review\'s versions first, as it names its changes (Req 9.4)', async () => {
    const editor = await EditableModel.open(shop, 'shop.trig');
    // The candidate renames Payments and adds a component; the open model is the target version, without them.
    const before = modelQuads(editor.store);
    editor.rename(SHOP + 'payments', 'Payment gateway');
    const loyalty = editor.create(AM + 'ApplicationComponent', 'Loyalty programme');
    const after = modelQuads(editor.store);
    editor.discard();
    expect(editor.labelOf(SHOP + 'payments')).toBe('Payments');
    const { items } = await reviewScreen({ state: 'ready', candidateSha256: '1'.repeat(64), findings: [
      payments!,
      { severity: 'Warning', message: 'Less than 1 values', focusNode: loyalty, resultPath: SKOS + 'definition' },
      // A resource the change does not touch is named by the open model.
      hosting!,
    ] }, { editor, snapshots: { before, after } });
    expect(items()).toEqual([
      `Info · Payment gateway · ${payments!.message}`,
      'Warning · Loyalty programme · Less than 1 values',
      `Info · Hosting · ${hosting!.message}`,
    ]);
  });

  it('says what a finding about no resource of the model says: a blank node, a literal, a path of several steps (Req 10.3)', async () => {
    const SKOSXL = 'http://www.w3.org/2008/05/skos-xl#';
    const { items } = await reviewScreen({ state: 'blocked', findings: [
      // A label or a picture written as a blank node, which the codec sends by its id.
      { severity: 'Warning', message: 'Less than 1 values', focusNode: 'b0', resultPath: SKOSXL + 'literalForm' },
      { severity: 'Violation', message: 'More than 1 values', focusNode: '_:b1', resultPath: 'https://schema.org/email' },
      // A literal given where a label resource belongs: a shape that targets the objects of a property finds it.
      { severity: 'Violation', message: 'Not a label', focusNode: 'Order: sales desk', resultPath: SKOSXL + 'literalForm' },
      // A path of several steps, which the codec sends by the id of the blank node that writes it.
      { severity: 'Violation', message: 'Value does not conform', focusNode: SHOP + 'payments', resultPath: 'n3-4' },
    ] });
    expect(items()).toEqual([
      'Warning · Less than 1 values',
      'Violation · A contact detail has a validation finding.',
      'Violation · Not a label',
      'Violation · Payments · Value does not conform',
    ]);
  });

  it('holds back every finding of a model opened without its RDF, which the rule cannot be applied to (WD-42)', async () => {
    const stub = createStubSource();
    const [summary] = await stub.listModels();
    const model = await stub.open(summary!.ref);
    const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: 'stub' };
    const review: PlatformReview = { id: 'findings', modelId: 'shop', branchId: 'main', targetVersion: 'stub', state: 'blocked',
      origin: 'workspace', authorId: 'editor', findings: [payments!] };
    const session = useSessionStore(createPinia());
    stop = () => session.stop();
    await session.start({ ...stub, open: async () => ({ ...model, platform: {
      branch, assetBundle: { id: 'la-gram-bundled', sha256: '0'.repeat(64) }, branches: async () => [branch],
      publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn(async () => ({ review })),
    } }) });
    await session.loadPlatformReview('findings');
    expect(session.editor).toBeUndefined();
    expect(session.platformFindings(false)).toEqual([{ severity: 'Info', contact: true }]);
    expect(session.platformFindings(true)).toEqual([{ severity: 'Info', message: payments!.message, concept: undefined, contact: false }]);
  });
});

// A local validation's findings are named by the hosted findings' rule (Req 10.3): a finding names what it is about
// where that is a resource of the model, and says what it says otherwise.
describe('a local validation\'s findings', { timeout: 30_000 }, () => {
  const SKOSXL = 'http://www.w3.org/2008/05/skos-xl#';
  const SHAPE = 'https://meta.linked.archi/core-shapes#PresentationNameShape';
  const MESSAGE = 'A SKOS-XL label has exactly one skosxl:literalForm, language tagged: "pgw-svc"@en.';
  // Names for a presentation context given as strings, where SKOS-XL labels belong: the core shapes target the
  // objects of skosxl:altLabel, so each string is the focus of a finding, which the kernel's report gives as a
  // named node, and no resource of the model.
  const names = `@prefix skosxl: <${SKOSXL}>.\nmg:semantic {
    m:payments skosxl:altLabel "Payments desk"@en. m:hosting skosxl:altLabel "hosting@example.org"@en. }\n`;

  /** `component` over the shop with `names`, opened as a local model and validated, with contact details hidden. */
  async function localScreen(component: Component, props?: Record<string, unknown>) {
    const opened = await openLocal(await EditableModel.open(shop + names, 'shop.trig'));
    const pinia = createPinia();
    const session = useSessionStore(pinia);
    stop = () => session.stop();
    await session.start({ ...createStubSource(), open: async () => opened });
    mounted = createApp(component, props);
    mounted.use(pinia);
    const empty = { render: () => null };
    mounted.use(createRouter({ history: createMemoryHistory(), routes: [
      { path: '/', component: empty }, { path: '/element', name: 'element', component: empty },
    ] }));
    mounted.provide(WorkspaceKey, {
      config: resolveConfig({ locale: 'en', privacy: { showContactDetails: false } }, {}), t: createTranslator('en'), emit: () => {},
    });
    const root = document.createElement('div');
    document.body.append(root);
    mounted.mount(root);
    await session.validate();
    await settle();
    return root;
  }

  it('says what a finding about a string where a resource belongs says, with no name (Req 10.3)', async () => {
    const root = await localScreen(ReviewScreen);
    const list = [...root.querySelectorAll('h2')].find(heading => heading.textContent === 'Validation findings')?.parentElement;
    const items = [...list?.querySelectorAll('li') ?? []].map(item => item.textContent?.replace(/\s+/g, ' ').trim());
    expect(items.filter(item => item?.endsWith(SHAPE)).sort()).toEqual([
      `Violation · ${MESSAGE} ${SHAPE}`,
      // An e-mail address is held back, as any finding that would reveal a contact detail (WD-42).
      `Violation · A contact detail has a validation finding. ${SHAPE}`,
    ]);
    // A finding about a resource of the model is named by it.
    expect(items.some(item => item?.startsWith('Info · Payments · Application component Payments is deployed'))).toBe(true);
  });

  it('shows a finding about a string by the string in the data quality report, with no IRI (Req 10.3)', async () => {
    const root = await localScreen(DataQualityReport, { severity: '' });
    const rows = [...root.querySelectorAll('tbody tr')].map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent?.trim()));
    const violations = rows.filter(([severity]) => severity === 'Violation');
    expect(violations).toHaveLength(2);
    expect(violations).toEqual(expect.arrayContaining([
      ['Violation', 'Payments desk', MESSAGE, SHAPE, '—'],
      ['Violation', '—', 'A contact detail has a validation finding.', '—', '—'],
    ]));
    expect(rows.find(row => row[4] === SHOP + 'payments')?.[1]).toBe('Payments');
  });
});

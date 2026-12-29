import type { AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { detectFormat } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { BUNDLED_METAMODELS, getBundledMetamodel } from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import { ModelIO, parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { OxigraphElementManager } from '@linked.archi/kernel/model-manager/element-manager.js';
import { ModelSession } from '@linked.archi/kernel/model-manager/model-session.js';
import { modelNameOf } from '@linked.archi/kernel/model-manager/model-queries.js';
import { OxigraphRelationshipManager } from '@linked.archi/kernel/model-manager/relationship-manager.js';
import { OxigraphViewManager } from '@linked.archi/kernel/model-manager/view-manager.js';
import { DEFAULT_MODEL_BASE, ensureNamespace, isPathNamespace } from '@linked.archi/kernel/rdf-engine/iri.js';
import { ObservableRdfStore } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { OxigraphRdfStore } from '@linked.archi/kernel/rdf-engine/rdf-store.js';
import type { Term } from '@rdfjs/types';
import { latestRevision, type PublishedSet, type PublishedSetList } from '../sources/metamodel-sets';
import type { PlatformFinding } from '../sources/model-source';
import { isContactFinding, mentionsContactAddress } from './contact-details';
import { EditableModel } from './editor-session';

/** The platform's limit for a model as TriG (PD-29). */
export const NEW_MODEL_BYTES = 32 * 1024 * 1024;

/** The file types for a file field that takes a model in one of the RDF formats that the kernel reads. */
export const MODEL_FILE_TYPES = '.ttl,.trig,.nt,.nq,.jsonld,.json,.rdf,.xml,.owl';

/** The longest identifier of a model on the platform. */
export const MODEL_ID_LENGTH = 128;

/** A language that a new model can have: one that comes with the installation, or one of a published set. */
export interface NewModelLanguage {
  /** The IRI of its metamodel, or of the first metamodel of its set. */
  readonly iri: string;
  readonly label: string;
  /** The latest revision of the published set that has the language. Absent for a language of the installation. */
  readonly set?: PublishedSet;
}

/** Why a file cannot be added as a model. */
export type NewModelProblem =
  /** `count` resources have no IRI. A stored model needs one for each resource, because a later change names it. */
  | { readonly kind: 'blank-nodes'; readonly count: number }
  /** The file declares the metamodels `iris`, which neither the installation nor one of the published sets has. */
  | { readonly kind: 'language'; readonly iris: readonly string[] }
  /** The file declares metamodels of several published sets. A model is on one set. */
  | { readonly kind: 'several-sets'; readonly iris: readonly string[] }
  /** The model has more bytes as TriG than the platform takes. */
  | { readonly kind: 'too-large' }
  /** The kernel cannot read the file, or cannot load its metamodel. `reason` is the kernel's sentence. */
  | { readonly kind: 'unreadable'; readonly reason: string };

export class NewModelError extends Error {
  constructor(readonly problem: NewModelProblem) { super(problem.kind); }
}

export interface DescribedFinding {
  readonly severity: string;
  /** Whether the finding is about a contact detail that the host hides. It then has no message and no name. */
  readonly contact: boolean;
  readonly message?: string;
  /** The name of the resource that the finding is about, or its IRI when it has no name. */
  readonly about?: string;
}

/** A model that was read or made in the browser and can be sent to the platform. */
export interface NewModelDraft {
  readonly trig: string;
  readonly iri: string;
  readonly label: string;
  /** The names of the metamodels that the model declares. */
  readonly languages: readonly string[];
  readonly set?: PublishedSet;
  readonly elements: number;
  readonly relationships: number;
  readonly diagrams: number;
  /** Number of statements that the kernel added to the file's when it read it, and that it took out. */
  readonly completed: { readonly added: number; readonly removed: number };
  /**
   * Describes what the platform found in this model, violations first: each finding with the name of what it is about.
   * Without `showContactDetails`, a finding that would reveal a contact detail has only its severity (WD-42).
   */
  describe(findings: readonly PlatformFinding[], showContactDetails: boolean): readonly DescribedFinding[];
  /** Frees the model's memory. `describe` then names nothing. The other members can still be read. */
  close(): void;
}

/** Where the metamodels of a new model come from: the installation's own, with those of `set` when it is given. */
export type NewModelAssets = (set?: PublishedSet) => Promise<AssetSource>;

const reasonOf = (error: unknown) => error instanceof Error ? error.message : String(error);
const unreadable = (error: unknown) => error instanceof NewModelError ? error
  : new NewModelError({ kind: 'unreadable', reason: reasonOf(error) });

/** Returns the languages for an empty model: those of the installation, then the latest revision of each published set. */
export function newModelLanguages(sets: PublishedSetList | undefined): readonly NewModelLanguage[] {
  const latest = (sets?.sets ?? []).filter(set => latestRevision(sets, set.namespace)?.id === set.id);
  return [
    ...BUNDLED_METAMODELS.map(({ metamodelIri, label }) => ({ iri: metamodelIri, label })),
    ...latest.map(set => ({ iri: set.metamodels[0]!.iri, label: set.metamodels.map(({ name }) => name).join(', '), set }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
}

/** Latin letters that Unicode does not split into a plain letter and a mark. */
const LETTERS: Readonly<Record<string, string>> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l' };

/**
 * Returns an identifier for a model with this name: *Payments platform* gives `payments-platform`. If the identifier is
 * in `taken`, a number follows it. Returns an empty string for a name without a Latin letter or a digit.
 */
export function proposeModelId(name: string, taken: ReadonlySet<string> = new Set()): string {
  const words = name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[ßæœøđł]/g, letter => LETTERS[letter]!).replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '');
  const cut = (length: number) => words.slice(0, length).replace(/-+$/, '');
  const id = cut(MODEL_ID_LENGTH);
  if (!id || !taken.has(id)) return id;
  for (let number = 2; ; number++) {
    const next = `${cut(MODEL_ID_LENGTH - `-${number}`.length)}-${number}`;
    if (!taken.has(next)) return next;
  }
}

/**
 * Returns the namespace that the form proposes for an empty model: the installation's own address with `/models/`,
 * because nobody else makes names there. `address` is any address of the installation. A computer that only the person
 * at it can reach gets the kernel's example address, because the address of a trial is not worth keeping.
 */
export function proposeNamespace(address: string): string {
  const { origin, hostname, protocol } = new URL(address);
  const ownComputer = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '[::1]' || /^127\./.test(hostname);
  return ownComputer || !['http:', 'https:'].includes(protocol) ? DEFAULT_MODEL_BASE : `${origin}/models/`;
}

/** Whether the kernel can make a model's namespace under `base`: a web address without a query and a fragment. */
export function isNamespaceBase(base: string): boolean {
  return base.trim() !== '' && isPathNamespace(ensureNamespace(base));
}

function countBlankNodes(text: string, name: string): number {
  const found = new Set<string>();
  const visit = (term: Term): void => {
    if (term.termType === 'BlankNode') found.add(term.value);
    if (term.termType === 'Quad') { visit(term.subject); visit(term.object); }
  };
  try {
    for (const quad of parseModelText(text, detectFormat(null, name))) { visit(quad.subject); visit(quad.object); visit(quad.graph); }
  } catch { /* The file cannot be parsed, so it is refused for that reason. */ }
  return found.size;
}

function draftOf(model: EditableModel, set: PublishedSet | undefined): NewModelDraft {
  const trig = model.serialize('trig');
  if (new TextEncoder().encode(trig).byteLength > NEW_MODEL_BYTES) throw new NewModelError({ kind: 'too-large' });
  const { elements, relationships, unclassified } = model.contents();
  let open = true;
  return {
    trig, iri: model.iri, label: model.label, ...(set ? { set } : {}),
    languages: model.metamodelIris().map(iri => getBundledMetamodel(iri)?.label
      ?? set?.metamodels.find(metamodel => metamodel.iri === iri)?.name ?? iri),
    elements: elements.length + unclassified.length, relationships: relationships.length, diagrams: model.views.getViews().length,
    completed: { added: model.normalization.added.length, removed: model.normalization.removed.length },
    describe: (findings, showContactDetails) => {
      const rank = (severity?: string) => severity === 'Violation' ? 0 : 1;
      return [...findings].sort((a, b) => rank(a.severity) - rank(b.severity)).map((finding): DescribedFinding => {
        const { severity = '', message = '', focusNode = '', resultPath = '' } = finding;
        const about = (open && focusNode ? modelNameOf(model.store, focusNode, model.locale) : undefined) ?? focusNode;
        const contact = !showContactDetails &&
          (!open || isContactFinding(model, focusNode, about, resultPath) || mentionsContactAddress(message));
        return contact ? { severity, contact } : { severity, contact, message, ...(about ? { about } : {}) };
      });
    },
    close: () => { if (open) { open = false; model.dispose(); } },
  };
}

/** Returns the latest revision of the published set that has all of the metamodels `iris`. Throws when there is none. */
function setWith(iris: readonly string[], sets: PublishedSetList | undefined): PublishedSet {
  const offered = newModelLanguages(sets).flatMap(({ set }) => set ? [set] : []);
  const has = (set: PublishedSet, iri: string) => set.metamodels.some(metamodel => metamodel.iri === iri);
  const unknown = iris.filter(iri => !offered.some(set => has(set, iri)));
  if (unknown.length) throw new NewModelError({ kind: 'language', iris: unknown });
  const set = offered.find(candidate => iris.every(iri => has(candidate, iri)));
  if (!set) throw new NewModelError({ kind: 'several-sets', iris });
  return set;
}

/**
 * Reads a file as the Workspace reads a local file: the kernel adds what an older or a converted file leaves out, and
 * writes the model in its canonical form. A file in the language of a published set opens on the set's latest revision.
 * Throws `NewModelError` when the file cannot be added.
 */
export async function readNewModel(text: string, name: string,
  { assets, sets, locale }: { assets: NewModelAssets; sets?: PublishedSetList; locale?: string }): Promise<NewModelDraft> {
  let model: EditableModel | undefined;
  try {
    model = await EditableModel.open(text, name, { assetSource: await assets(), locale });
    const further = model.metamodelIris().filter(iri => !getBundledMetamodel(iri));
    let set: PublishedSet | undefined;
    if (further.length) {
      set = setWith(further, sets);
      model.dispose();
      model = undefined;
      model = await EditableModel.open(text, name, { assetSource: await assets(set), locale });
    }
    if (!model.writable) throw new Error(model.errors.join(' '));
    return draftOf(model, set);
  } catch (error) {
    model?.dispose();
    const count = error instanceof NewModelError ? 0 : countBlankNodes(text, name);
    throw count ? new NewModelError({ kind: 'blank-nodes', count }) : unreadable(error);
  }
}

/** Writes a model with one empty diagram, as the kernel makes it, as TriG. */
async function writeEmptyModel(label: string, metamodelIris: string[], base: string): Promise<string> {
  const store = new ObservableRdfStore(await OxigraphRdfStore.create());
  try {
    const session = new ModelSession(store, new OxigraphElementManager(store), new OxigraphViewManager(store), undefined,
      { relationships: new OxigraphRelationshipManager(store) });
    const { modelIri } = session.newModel({ label, metamodelIris, base });
    return new ModelIO(store).serialize(modelIri, { format: 'trig' });
  } finally {
    store.dispose();
  }
}

/**
 * Makes a model without elements, with one empty diagram. Its addresses begin with `base`. On a published set that
 * extends a language of the installation, the model declares that language too, as a model does that adopts the set
 * (Req 14.6). Throws `NewModelError` when the language cannot be loaded.
 */
export async function makeEmptyModel({ label, language, base }: { label: string; language: NewModelLanguage; base: string },
  { assets, locale }: { assets: NewModelAssets; locale?: string }): Promise<NewModelDraft> {
  let model: EditableModel | undefined;
  try {
    const { set } = language;
    const assetSource = await assets(set);
    const open = async (iris: string[]) => EditableModel.open(await writeEmptyModel(label, iris, base), 'model.trig', { assetSource, locale });
    const own = set ? set.metamodels.map(({ iri }) => iri) : [language.iri];
    model = await open(own);
    const extended = set ? model.extendedLanguages().filter(iri => !own.includes(iri)) : [];
    if (extended.length) {
      model.dispose();
      model = undefined;
      model = await open([...extended, ...own]);
    }
    if (!model.writable) throw new Error(model.errors.join(' '));
    return draftOf(model, set);
  } catch (error) {
    model?.dispose();
    throw unreadable(error);
  }
}

/** Complete RDF editing session. UI projections never become the saved model (workspace Req 11). */
import { DataFactory } from 'n3';
import { replacePropertyValues, replaceResourceType, serializeChangeSet } from '@linked.archi/kernel/model-manager/resource-edits.js';
import type { Literal, Quad, NamedNode, Term } from '@rdfjs/types';
import { OxigraphRdfStore } from '@linked.archi/kernel/rdf-engine/rdf-store.js';
import { ObservableRdfStore, quadKey, type RdfDiff } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { N3TtlParser } from '@linked.archi/kernel/rdf-engine/ttl-parser.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import { SingleValued } from '@linked.archi/kernel/rdf-engine/single-valued.js';
import { encodeQuads } from '@linked.archi/kernel/rdf-engine/term-codec.js';
import type { ValidationReport } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { createValidationService, type ValidationService } from '@linked.archi/kernel/rdf-engine/validation-service.js';
import { N3MetamodelLoader } from '@linked.archi/kernel/metamodel-manager/metamodel-loader.js';
import { createAssetSource, ChainedAssetSource, UploadedAssetSource, detectFormat, type AssetDocument, type AssetFormat, type AssetSource, type AssetMode } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { BUNDLED_ASSETS, DEFAULT_METAMODEL, getBundledMetamodel, type BundledAssetRole } from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import { SparqlPaletteGenerator } from '@linked.archi/kernel/metamodel-manager/palette-generator.js';
import type { LoadedMetamodel, PaletteDefinition } from '@linked.archi/kernel/metamodel-manager/interfaces.js';
import { OxigraphElementManager } from '@linked.archi/kernel/model-manager/element-manager.js';
import { OxigraphRelationshipManager } from '@linked.archi/kernel/model-manager/relationship-manager.js';
import { OxigraphViewManager } from '@linked.archi/kernel/model-manager/view-manager.js';
import { ModelSession } from '@linked.archi/kernel/model-manager/model-session.js';
import { ModelIO, MODEL_FORMATS, formatInfo, parseModelText, partitionGraphs, type ModelFormat } from '@linked.archi/kernel/import-export/model-io.js';
import { snapshotOf, quadsOf, diffSnapshots } from '@linked.archi/kernel/model-manager/version-history.js';
import { mergeSnapshots } from '@linked.archi/kernel/model-manager/model-merge.js';
import { diffByElement } from '@linked.archi/kernel/model-manager/model-diff.js';
import { findModelIri, modelQuads, readModelContents, labelOf, typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { readModelNamespace } from '@linked.archi/kernel/model-manager/model-namespace.js';
import { readPermittedPermissions } from '@linked.archi/kernel/model-manager/direct-permissions.js';
import { EditProvenance } from '@linked.archi/kernel/model-manager/provenance.js';
import { listQuestions, type ModelQuestion } from '@linked.archi/kernel/model-manager/questions.js';
import { IRI, T, nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { isQualifiedPredicate } from '@linked.archi/kernel/model-manager/cascade.js';
import { derivationStatus } from '@linked.archi/kernel/model-manager/derivations.js';
import { comparePropertyShapes, propertyShapesForType, termOf, valueOf, type RdfValue, type PropertyShape } from '@linked.archi/kernel/property-shapes';
import { contactPaths, isContactAddress, isContactField, withoutContactDetails } from './contact-details';
import { createViewFromPlan } from './view-draft';

export interface ModelOptions {
  assetBase?: string;
  assetSource?: AssetSource;
  assetMode?: AssetMode;
  locale?: string;
  software?: { iri: string; name: string; version?: string };
  readOnlyProjection?: { modelIri: string };
}
export interface EditStep extends RdfDiff { label: string }
export interface EditableSnapshot { model: string; text: string; format: ModelFormat; base: string[]; current: string[]; metamodels: string[]; assets: Record<string,string> }
const CORE = 'https://meta.linked.archi/core#';
const RESERVED = new Set([IRI.rdfType, IRI.inModel, IRI.inView, IRI.source, IRI.target, CORE+'modelConformsToMetamodel', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#reifies']);
const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;
const REQUIRED_CORE_ROLES = new Set<BundledAssetRole>(['coreOntology', 'coreVisOntology', 'coreShapes']);

function inspectInput(text: string, mediaType: AssetFormat): Set<string> {
  function inspectTerm(term: Term): void {
    if (term.termType === 'BlankNode') throw new Error('Editable model data must use named resources, not blank nodes.');
    if (term.termType === 'Literal' && term.datatype.value === NAMESPACES.rdf + 'dirLangString') {
      throw new Error('The current RDF store cannot preserve directional language-tagged strings.');
    }
    if (term.termType === 'Quad') {
      inspectTerm(term.subject);
      inspectTerm(term.object);
    }
  }
  const graphs = new Set<string>();
  for (const quad of parseModelText(text, mediaType)) {
    inspectTerm(quad.subject);
    inspectTerm(quad.object);
    if (quad.graph.termType === 'BlankNode') throw new Error('Editable datasets must use named graph IRIs.');
    if (quad.graph.termType === 'NamedNode') graphs.add(quad.graph.value);
  }
  return graphs;
}

export class EditableModel {
  readonly elements: OxigraphElementManager;
  readonly relationships: OxigraphRelationshipManager;
  readonly views: OxigraphViewManager;
  readonly session: ModelSession;
  readonly io: ModelIO;
  readonly loader: N3MetamodelLoader;
  readonly uploaded = new UploadedAssetSource();
  readonly loaded: LoadedMetamodel[] = [];
  readonly errors: string[] = [];
  readonly assetDigests: Record<string,string> = {};
  private readonly assetDocuments = new Map<string, AssetDocument>();
  readonly history: EditStep[] = [];
  readonly future: EditStep[] = [];
  palette: PaletteDefinition = { elementGroups: [], relationshipTypes: [] };
  base: string[] = [];
  normalization: ReturnType<typeof diffSnapshots> = { added: [], removed: [] };
  format: ModelFormat = 'turtle';
  name = 'model.ttl';
  originalFile?: Readonly<{ text: string; name: string; format: ModelFormat; bytes?: Blob }>;
  report?: ValidationReport;
  private unadoptedModelIri?: string;
  private metamodelPins: string[] = [];
  private readonly metamodelLoads = new Map<string, { asset?: LoadedMetamodel; error?: string }>();
  private core: Partial<Record<BundledAssetRole,string[]>> = {};
  private provenance: EditProvenance;
  private validator?: ValidationService;
  private proposalValidator?: ValidationService;
  private validationRevision = 0;
  private validationRequest = 0;
  private contentRevision = 0;
  private contentsCache?: ReturnType<typeof readModelContents>;
  private elementTypes?: Map<string, string>;
  private authoredShapes = new Map<string, readonly PropertyShape[]>();
  private reviewCardinality?: SingleValued;
  private snapshotCache?: string[];
  private listeners = new Set<() => void>();
  private unsubscribe?: () => void;
  private constructor(readonly store: ObservableRdfStore, readonly options: ModelOptions) {
    this.elements = new OxigraphElementManager(store); this.relationships = new OxigraphRelationshipManager(store);
    this.views = new OxigraphViewManager(store); this.session = new ModelSession(store, this.elements, this.views, undefined, { relationships: this.relationships });
    this.io = new ModelIO(store);
    const source = options.assetSource ? new ChainedAssetSource([this.uploaded, options.assetSource]) : createAssetSource(options.assetMode ?? (typeof document === 'undefined' ? 'offline' : 'bundled-first'), this.uploaded, undefined, {baseUrl:options.assetBase});
    this.loader = new N3MetamodelLoader(new N3TtlParser(), store, {kind: 'chain', fetch: async iri => {
      const doc = await source.fetch(iri);
      if (doc) {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(doc.text));
        this.assetDigests[doc.documentIri] = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
        this.assetDocuments.set(iri, doc);
      }
      return doc;
    }});
    this.provenance = new EditProvenance(store, {
      modelIri: () => this.session.modelIri, namespace: () => this.session.namespace()?.namespace, editor: () => undefined,
      software: options.software ?? { iri: 'https://app.linked.archi/workspace/v0.0.0', name: 'Linked.Archi Workspace', version: '0.0.0' },
    });
    store.onEveryWrite(() => {
      this.contentRevision++;
      this.contentsCache = undefined;
      this.elementTypes = undefined;
      this.authoredShapes.clear();
      this.snapshotCache = undefined;
    });
  }
  static async open(text: string, name = 'model.ttl', options: ModelOptions = {}): Promise<EditableModel> {
    const projection = options.readOnlyProjection;
    if (projection && !options.assetSource) throw new Error('A scoped model requires a pinned metamodel source.');
    const model = new EditableModel(new ObservableRdfStore(await OxigraphRdfStore.create()), options);
    try {
    const mediaType = detectFormat(null, name);
    const format = MODEL_FORMATS.find(info => info.mediaType === mediaType) ?? MODEL_FORMATS[0];
    // Inspect RDF terms and graph names before the kernel converts the model to its editing graph.
    const inputGraphs = inspectInput(text, mediaType);
    model.io.load(text, mediaType); model.name = name; model.format = format.id;
    const before = model.snapshot();
    if (projection) {
      const identities = model.store.getQuads(null, T.rdfType, T.Model, MODEL_GRAPH);
      if (identities.length !== 1 || identities[0]?.subject.termType !== 'NamedNode' ||
          identities[0].subject.value !== projection.modelIri) {
        throw new Error('The scoped RDF does not identify the requested model.');
      }
      model.unadoptedModelIri = projection.modelIri;
    }
    const declarationSubject = projection ? nn(projection.modelIri) : null;
    const declarationTerms = [T.modelConformsToMetamodel, nn(IRI.legacyConformsToMetamodel)].flatMap(predicate =>
      model.store.getQuads(declarationSubject, predicate, null, MODEL_GRAPH).map(q => q.object));
    if (projection && declarationTerms.some(term => term.termType !== 'NamedNode')) {
      throw new Error('The scoped model contains an invalid metamodel declaration.');
    }
    const declarations = declarationTerms.flatMap(term => term.termType === 'NamedNode' ? [term.value] : []);
    model.metamodelPins = declarations.length ? [...new Set(declarations)] : [DEFAULT_METAMODEL.metamodelIri];
    model.core = await model.loader.loadCoreAssets();
    for (const asset of BUNDLED_ASSETS) {
      if (REQUIRED_CORE_ROLES.has(asset.role) && !model.core[asset.role]?.includes(asset.ontologyIri)) {
        model.errors.push(`${asset.ontologyIri}: Required core asset could not be loaded.`);
      }
    }
    for (const iri of model.metamodelPins) await model.loadMetamodel(iri);
    if (model.writable) {
      model.session.adopt({ fallbackLabel: name, metamodelIris: model.metamodelPins });
    } else if (!projection) {
      // Adoption repairs memberships, reifiers and geometry using the loaded classes. A partial
      // metamodel cannot determine those repairs. Keep the input data and export bytes untouched.
      model.originalFile = { text, name, format: format.id };
      model.unadoptedModelIri = findModelIri(model.store);
      if (!model.unadoptedModelIri) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(before.join('\n')));
        model.unadoptedModelIri = 'urn:sha256:' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      }
    }
    // ModelIO accepts Linked.Archi partitions, not arbitrary RDF datasets. Refuse graph loss explicitly.
    const graphs = new Set(Object.values(partitionGraphs(readModelNamespace(model.store, model.iri).namespace)));
    if ([...inputGraphs].some(graph => !graphs.has(graph))) {
      throw new Error('This dataset contains named graphs outside the Linked.Archi model partitions. Importing it would lose their identities.');
    }
    model.palette = model.generatePalette();
    // Finish the kernel's pending local writes before the inventory becomes interactive (Req 6.8).
    model.store.giveAll();
    model.base = model.snapshot();
    model.normalization = diffSnapshots(before, model.base);
    // Adoption and edit provenance never run on a graph-scoped projection.
    if (projection) return model;
    model.store.setStamper(diff => model.provenance.stamp(diff));
    model.unsubscribe = model.store.subscribe(change => {
      model.validationRevision++;
      model.report = undefined;
      try {
        model.validator?.apply(encodeQuads(change.added), encodeQuads(change.removed));
      } catch {
        // A failed transfer invalidates the worker's copy. The next validation starts from the store.
        model.resetValidation();
      }
      for (const listener of model.listeners) listener();
    });
    return model;
    } catch (error) { model.dispose(); throw error; }
  }
  get iri(): string { return this.session.modelIri ?? this.unadoptedModelIri!; }
  get label(): string { return this.iri === this.unadoptedModelIri && this.iri.startsWith('urn:sha256:') ? this.name : this.labelOf(this.iri); }
  metamodelIris(): string[] { return [...this.metamodelPins]; }
  metamodelLoad(iri: string) { return this.metamodelLoads.get(iri); }
  editingAssets(): Array<[string, AssetDocument]> { return [...this.assetDocuments]; }
  get locale(): string { return this.options.locale ?? 'en'; }
  get dataRevision(): number { return this.contentRevision; }
  get dirty(): boolean { const d=this.changes(); return d.added.length+d.removed.length>0; }
  get writable(): boolean { return !this.options.readOnlyProjection && this.errors.length === 0; }

  private assertCompleteModel(): void {
    if (this.options.readOnlyProjection) throw new Error('A complete model is required for this operation.');
  }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  contents() {
    if (!this.contentsCache) {
      const views = this.views.getViews().map(view => ({ ...view, label: this.labelOf(view.iri) }));
      this.contentsCache = readModelContents(this.store, views, undefined, this.locale);
    }
    return this.contentsCache;
  }
  snapshot(): string[] { return (this.snapshotCache ??= snapshotOf(modelQuads(this.store))).slice(); }
  changes() { return diffSnapshots(this.base, this.snapshot()); }
  /** The properties that take one value, by the loaded metamodels. */
  private singleValued(): SingleValued {
    return this.reviewCardinality ??= SingleValued.from({
      getQuads: (s, p, o) => this.store.getQuads(s, p, o).filter(q => q.graph.termType !== 'DefaultGraph'),
    });
  }
  compareVersions(before: readonly string[], after: readonly string[]) {
    const diff = diffByElement(before, after, { language: this.locale, singleValued: this.singleValued() });
    return { before, after, diff };
  }
  draftComparison(showContactDetails: boolean) {
    if (showContactDetails) return this.compareVersions(this.base, this.snapshot());
    return this.compareVersions(snapshotOf(withoutContactDetails(this, quadsOf(this.base))),
      snapshotOf(withoutContactDetails(this, modelQuads(this.store))));
  }
  review(showContactDetails = true) {
    return this.draftComparison(showContactDetails).diff;
  }
  labelOf(iri: string, language = this.locale): string { return labelOf(this.store, iri, language); }
  types() { return this.palette.elementGroups.flatMap(g => g.elements).filter(e => !e.isAbstract); }
  private elementTypeIndex(): ReadonlyMap<string, string> {
    return this.elementTypes ??= new Map(this.contents().elements.map(({ iri, typeIri }) => [iri, typeIri]));
  }
  typeOf(iri: string): string {
    return this.elementTypeIndex().get(iri) ?? this.contents().relationships.find(row => row.iri === iri)?.typeIri
      ?? this.contents().unclassified.find(row => row.iri === iri)?.typeIri ?? '';
  }
  private generatePalette(): PaletteDefinition {
    return new SparqlPaletteGenerator(this.store).generatePalette(undefined, {
      metamodelIris: this.metamodelIris(),
      defaultNotationSetIris: this.loaded.flatMap(metamodel => metamodel.notationSetIri ? [metamodel.notationSetIri] : []),
      preferredLanguage: this.locale,
    });
  }
  /**
   * Declare further metamodels, which this session's asset source serves, beside those the model declares
   * (Req 14.6). Each is loaded as at opening. The statement is the kernel's, as la-gram writes it, and it is no
   * step of the history: undo keeps it, and discarding the draft takes it back with every other change.
   * A metamodel that does not load is the error, and leaves this session for its caller to dispose.
   */
  async declareMetamodels(iris: readonly string[]): Promise<void> {
    this.assertCompleteModel();
    if (!this.writable) throw new Error('Load all declared metamodels before editing.');
    const identity = (iri: string) => getBundledMetamodel(iri)?.metamodelIri ?? iri;
    const declared = new Set(this.metamodelPins.map(identity));
    const further = [...new Set(iris)].filter(iri => !declared.has(identity(iri)));
    if (!further.length) throw new Error('The model declares these metamodels already.');
    for (const iri of further) await this.loadMetamodel(iri);
    if (this.errors.length) throw new Error(`The metamodel could not be loaded. ${this.errors[0]}`);
    this.metamodelPins = [...this.metamodelPins, ...further];
    this.palette = this.generatePalette();
    this.store.batch(() => this.session.setMetamodels(this.metamodelPins));
    // As at opening: the kernel's pending writes are finished before the inventory reads the model again.
    this.store.giveAll();
  }
  /**
   * Returns the languages of the installation that the loaded metamodels extend. An extension names each one in its
   * manifest as a requirement: `dcterms:requires`, with `dcterms:isVersionOf` for the metamodel.
   */
  extendedLanguages(): string[] {
    const found = this.loaded.flatMap(({ metamodelIri }) => this.store.getQuads(nn(metamodelIri), nn(NAMESPACES.dcterms + 'requires'), null))
      .flatMap(({ object }) => object.termType === 'Literal' ? [] : this.store.getQuads(object as NamedNode, nn(NAMESPACES.dcterms + 'isVersionOf'), null))
      .flatMap(({ object }) => getBundledMetamodel(object.value)?.metamodelIri ?? []);
    return [...new Set(found)];
  }
  async loadMetamodel(iri: string): Promise<void> {
    this.resetValidation();
    const bundled = getBundledMetamodel(iri);
    try {
      const loaded = await this.loader.loadMetamodelByIri(bundled?.metamodelIri ?? iri);
      this.loaded.push(loaded);
      this.metamodelLoads.set(iri, { asset: loaded });
      for (const asset of loaded.assets) if (asset.outcome === 'error' || asset.outcome === 'unavailable') {
        this.errors.push(`${iri}: ${asset.documentIri} — ${asset.message ?? asset.outcome}`);
      }
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.metamodelLoads.set(iri, { error: message });
      this.errors.push(`${iri}: ${message}`);
    }
    finally {
      this.reviewCardinality = undefined;
      this.contentRevision++;
      this.contentsCache = undefined;
      this.elementTypes = undefined;
      this.authoredShapes.clear();
    }
  }
  values(iri: string, path: string): RdfValue[] {
    return this.propertyTerms(iri, path).map(valueOf);
  }
  propertyTerms(iri: string, path: string): Term[] {
    return this.store.getQuads(nn(iri), nn(path), null, MODEL_GRAPH).map(quad => quad.object);
  }
  /**
   * Whether the model has `value` as a resource: the subject of a statement, or an IRI one refers to (Req 10.3). The
   * kernel's validation report gives every finding's focus as a named node, a string given where a resource belongs
   * too. The model graph is read from the store's copy, which takes any value: the store itself takes IRIs alone.
   */
  holdsResource(value: string): boolean {
    const term = nn(value);
    return this.store.getQuads(term, null, null, MODEL_GRAPH).length > 0
      || this.store.getQuads(null, null, term, MODEL_GRAPH).length > 0;
  }
  propertyStatements(iri: string, path: string, showContactDetails = true): string[] {
    const quads = this.store.getQuads(nn(iri), nn(path), null, MODEL_GRAPH);
    return snapshotOf(showContactDetails ? quads : withoutContactDetails(this, quads));
  }
  private authoredFields(type: string): readonly PropertyShape[] {
    const cached = this.authoredShapes.get(type);
    if (cached) return cached;
    const fields = propertyShapesForType(this.store, type, this.locale);
    this.authoredShapes.set(type, fields);
    return fields;
  }
  inventoryFields(type: string, language = this.locale): readonly PropertyShape[] {
    // Inventory columns come from authored shapes. The fact-sheet fallback also exposes unshaped RDF.
    const fields = language === this.locale ? this.authoredFields(type) : propertyShapesForType(this.store, type, language);
    const contacts = contactPaths(this);
    return fields.filter(field => field.path !== IRI.prefLabel && !RESERVED.has(field.path) && !contacts.has(field.path));
  }
  inventoryValue(iri: string, path: string, locale = this.locale): string {
    return this.inventoryLabels(iri, path, locale).join(' · ');
  }
  /**
   * Returns the labels of a property's values as `inventoryValue` shows them, sorted and without duplicates. A
   * resource is shown by its label. A literal without a language tag is always included, and a tagged one only in
   * the language that best matches `locale`.
   */
  inventoryLabels(iri: string, path: string, locale = this.locale): string[] {
    const terms = this.propertyTerms(iri, path);
    const tagged = terms.filter((term): term is Literal => term.termType === 'Literal' && !!term.language);
    const language = selectLocalizedLiteral(tagged, locale)?.language.toLowerCase();
    const labels = new Set<string>();
    for (const term of terms) {
      if (term.termType === 'NamedNode') labels.add(this.labelOf(term.value, locale));
      else if (term.termType === 'Literal' && (!term.language || term.language.toLowerCase() === language)) {
        labels.add(term.value);
      }
    }
    return [...labels].sort();
  }
  classReferences(classIri: string, elements = this.contents().elements) {
    const ancestors = typeClosure(this.store);
    const matching = new Set<string>();
    // An element can assert more than one type. Its inventory type is only a display choice.
    for (const { subject, object } of this.store.getQuads(null, T.rdfType, null, DataFactory.defaultGraph() as unknown as NamedNode)) {
      if (object.termType === 'NamedNode' && ancestors(object.value).includes(classIri)) matching.add(subject.value);
    }
    return elements.filter(({ iri }) => matching.has(iri));
  }
  fields(iri: string): PropertyShape[] {
    const fields = this.authoredFields(this.typeOf(iri));
    const byPath = new Map(fields.map(field => [field.path, { ...field, unsupported: [...field.unsupported] }]));
    const statements = this.store.getQuads(nn(iri), null, null, DataFactory.defaultGraph() as unknown as NamedNode);
    for (const path of [IRI.prefLabel, IRI.definition, ...statements.map(q => q.predicate.value)]) {
      if (!byPath.has(path)) byPath.set(path,{ path, label: this.labelOf(path), group:'', minCount:0, choices:[], languages:[],shapes:[],unsupported:[],presentationIssues:[] });
    }
    // The flat editor handles IRIs and literals. Preserve nested resources and RDF triple terms.
    const structuredPaths = new Set(statements
      .filter(q => q.object.termType !== 'NamedNode' && q.object.termType !== 'Literal')
      .map(q => q.predicate.value));
    for (const field of byPath.values()) {
      if (field.nodeShapes?.length || field.nodeShape) field.unsupported.push('node');
      if (structuredPaths.has(field.path)) field.unsupported.push('term');
    }
    const relationPredicates = new Set(this.store.getQuads(null,nn(CORE+'unqualifiedForm')).map(q=>q.object.value));
    const qualified = new Set(this.store.getQuads(null,nn(CORE+'qualifiedForm')).map(q=>q.object.value));
    return [...byPath.values()].filter(f=> !RESERVED.has(f.path) && !relationPredicates.has(f.path) && !qualified.has(f.path) && !isQualifiedPredicate(this.store,f.path) && !f.path.startsWith('http://www.w3.org/ns/prov#')
      && !isContactField(this, iri, f.path) && !f.choices.some(value => isContactAddress(value.value))).sort(comparePropertyShapes);
  }

  unknownTypeIris(iri: string): string[] {
    return this.store.getQuads(nn(iri), T.rdfType, null, MODEL_GRAPH)
      .filter(q => q.object.termType === 'NamedNode' && !this.isLoadedClass(q.object.value))
      .map(q => q.object.value);
  }

  private isLoadedClass(iri: string): boolean {
    const type = nn(iri);
    const assertedInAssets = (predicate: NamedNode, object?: NamedNode) =>
      this.store.getQuads(type, predicate, object).some(q => q.graph.termType !== 'DefaultGraph');
    return assertedInAssets(T.rdfType, nn(NAMESPACES.owl + 'Class'))
      || assertedInAssets(T.rdfType, nn(NAMESPACES.rdfs + 'Class'))
      || assertedInAssets(T.subClassOf);
  }

  canEditElement(iri: string): boolean {
    return this.writable && this.elementTypeIndex().has(iri)
      && !!this.store.getQuads(nn(iri), T.inModel, nn(this.iri), MODEL_GRAPH).length
      && !this.unknownTypeIris(iri).length && !derivationStatus(this.store, iri);
  }

  elementRdf(iri: string, showContactDetails = true): string {
    const quads = this.store.getQuads(nn(iri), null, null, MODEL_GRAPH);
    return this.io.serializeQuads(showContactDetails ? quads : withoutContactDetails(this, quads), this.iri);
  }

  inspectionRdf(showContactDetails: boolean): string {
    this.assertCompleteModel();
    return showContactDetails ? this.serialize('turtle') : this.io.serializeQuads(withoutContactDetails(this, modelQuads(this.store)), this.iri);
  }

  private preservesUnknownData(quads: readonly Quad[]): boolean {
    const { elements, relationships, unclassified } = this.contents();
    const concepts = new Set([...elements, ...relationships, ...unclassified].map(concept => concept.iri));
    const inspected = new Set<string>();
    const isUnknown = (term: Term): boolean => {
      if (term.termType === 'Quad') return isUnknown(term.subject) || isUnknown(term.object);
      if (term.termType !== 'NamedNode' || !concepts.has(term.value) || inspected.has(term.value)) return false;
      inspected.add(term.value);
      return this.unknownTypeIris(term.value).length > 0;
    };
    return !quads.some(q => isUnknown(q.subject) || isUnknown(q.object));
  }

  canDeleteElement(iri: string): boolean {
    return this.canEditElement(iri) && this.preservesUnknownData(this.elements.collectElementQuads(iri));
  }

  canEditRelationship(iri: string): boolean {
    return this.writable && !!this.relationships.getRelationship(iri)
      && !!this.store.getQuads(nn(iri), T.inModel, nn(this.iri), MODEL_GRAPH).length
      && !this.unknownTypeIris(iri).length && !derivationStatus(this.store, iri);
  }

  canRemoveRelationship(iri: string): boolean {
    return this.canEditRelationship(iri)
      && this.preservesUnknownData(this.relationships.collectRelationshipQuads(iri));
  }

  private assertConcept(iri: string): void {
    if (iri !== this.iri && !this.store.getQuads(nn(iri),T.inModel,nn(this.iri),DataFactory.defaultGraph() as unknown as NamedNode).length) throw new Error('The resource does not belong to this model.');
  }
  private assertEditableElement(iri: string): void {
    this.assertCompleteModel();
    this.assertConcept(iri);
    if (!this.writable) throw new Error('Load all declared metamodels before editing.');
    if (!this.canEditElement(iri)) throw new Error('The selected element type has no supported editor.');
  }
  edit<T>(label: string, fn: () => T): T {
    this.assertCompleteModel();
    if (!this.writable) throw new Error('Load all declared metamodels before editing.');
    const before = this.snapshot();
    try {
      const result = this.store.record(fn);
      if (result.added.length || result.removed.length) { this.history.push({ label, added:result.added,removed:result.removed }); this.future.length=0; }
      for(const listener of this.listeners) listener();
      return result.result;
    } catch(error) { this.replace(before); throw error; }
  }
  create(type: string,label: string): string {
    if (!this.types().some(t=>t.iri===type)) throw new Error('Choose an element type from the loaded metamodel.');
    return this.edit('Create element',()=>this.elements.createElement(type,this.iri,{label,language:this.locale}).value);
  }
  createInventoryCatalog(name: string, members: readonly string[]): string {
    const label = name.trim();
    if (!label) throw new Error('Enter a catalog name.');
    const concepts = [...new Set(members)];
    if (concepts.some(iri => !this.canEditElement(iri))) {
      throw new Error('Filter to editable elements before saving a catalog.');
    }
    return createViewFromPlan(this, { elements: concepts, relationships: [] }, 'Catalog', label, undefined, 'Create inventory catalog');
  }
  rename(iri: string, text: string, language=this.locale): void {
    this.setValues(iri,IRI.prefLabel,[...this.values(iri,IRI.prefLabel).filter(v=>v.language!==language),{kind:'literal',value:text,language}]);
  }
  /** Whether the model can get another name with the metamodels that are loaded. */
  get canRenameModel(): boolean {
    return this.writable && this.fields(this.iri).some(field => field.path === IRI.prefLabel && !field.unsupported.length);
  }
  /**
   * Gives the model the name `text`, in the language of the name that is shown now. Its names in other languages stay.
   * Does nothing if the model has this name already. Throws if `text` is blank.
   *
   * The kernel's `renameModel` is not used, because it replaces the names in all languages by one in English.
   */
  renameModel(text: string): void {
    const name = text.trim();
    if (!name) throw new Error('Enter a name for the model.');
    const names = this.store.getQuads(nn(this.iri), T.prefLabel, null, MODEL_GRAPH).map(quad => quad.object as Literal);
    const shown = selectLocalizedLiteral(names, this.locale);
    if (shown?.value !== name) this.rename(this.iri, name, shown ? shown.language : this.locale);
  }
  setValues(iri: string,path: string, values: RdfValue[]): void {
    if (iri !== this.iri) this.assertEditableElement(iri);
    this.setPropertyValues(iri, path, values, this.fields(iri));
  }
  relationshipFields(iri: string): PropertyShape[] {
    return this.canEditRelationship(iri) ? this.fields(iri).filter(field => field.shapes.length > 0) : [];
  }
  setRelationshipValues(iri: string, path: string, values: RdfValue[]): void {
    this.setPropertyValues(iri, path, values, this.relationshipFields(iri));
  }
  private setPropertyValues(iri: string, path: string, values: RdfValue[], fields: readonly PropertyShape[]): void {
    if (RESERVED.has(path)) throw new Error('Use the model or relationship operation to edit this property.');
    if (contactPaths(this).has(path) || values.some(value => isContactAddress(value.value))) {
      throw new Error('Contact details are read-only.');
    }
    const field=fields.find(f=>f.path===path);
    if (!field || field.unsupported.length) throw new Error('This property has no supported editor.');
    if (field.maxCount !== undefined && values.length>field.maxCount) throw new Error(`At most ${field.maxCount} value(s) allowed.`);
    this.edit(`Edit ${field.label}`,()=>replacePropertyValues(this.store,iri,path,values.map(termOf)));
  }
  typeChangeConflicts(iri: string, type: string) {
    if (!iri || !type) return [];
    const types = new Map(this.contents().elements.map(element => [element.iri, element.typeIri]));
    if (types.get(iri) === type) return [];
    return this.relationships.getRelationshipsOf(iri).filter(relation => {
      const source = relation.sourceIri === iri ? type : types.get(relation.sourceIri);
      const target = relation.targetIri === iri ? type : types.get(relation.targetIri);
      return source && target
        && !this.relationships.getValidRelationships(source, target).some(candidate => candidate.iri === relation.classIri);
    });
  }
  changeType(iri: string, type: string): void {
    this.assertEditableElement(iri); if(!this.types().some(t=>t.iri===type)) throw new Error('Unknown element type.');
    const previous=this.typeOf(iri);
    this.edit('Change element type',()=>replaceResourceType(this.store,iri,previous,type));
  }
  delete(iri: string): void {
    if (iri === this.iri) throw new Error('Cannot delete the open model.');
    this.assertEditableElement(iri);
    const quads = this.elements.collectElementQuads(iri);
    if (!this.preservesUnknownData(quads)) throw new Error('Deleting this element would remove RDF associated with an unknown type.');
    this.edit('Delete element', () => this.store.removeQuads(quads));
  }
  permitted(source: string,target: string) {
    return this.canEditElement(source) && this.canEditElement(target)
      ? this.relationships.getValidRelationships(this.typeOf(source), this.typeOf(target)) : [];
  }
  relate(source: string,target: string,type: string): string {
    this.assertEditableElement(source);this.assertEditableElement(target);
    if(!this.permitted(source,target).some(t=>t.iri===type)) throw new Error('The metamodel does not permit this relationship.');
    return this.edit('Add relationship',()=>this.relationships.createQualifiedRelationship({sourceIri:source,targetIri:target,typeIri:type,modelIri:this.iri}).iri);
  }
  relateNewElement(source: string, type: string, targetType: string, label: string): string {
    this.assertEditableElement(source);
    if (!label.trim()) throw new Error('Enter a name for the element.');
    if (!this.types().some(candidate => candidate.iri === targetType)
      || !this.relationships.getValidRelationships(this.typeOf(source), targetType).some(candidate => candidate.iri === type)) {
      throw new Error('The metamodel does not permit this relationship.');
    }
    // Creating the target and relating it is a single draft change (Req 8.2, 9.2).
    return this.edit('Create related element', () => this.store.batch(() => {
      const target = this.elements.createElement(targetType, this.iri, { label: label.trim(), language: this.locale }).value;
      this.relationships.createQualifiedRelationship({ sourceIri: source, targetIri: target, typeIri: type, modelIri: this.iri });
      return target;
    }));
  }
  reconnectRelationship(iri: string, source: string, target: string): void {
    const relationship = this.relationships.getRelationship(iri);
    if (!relationship || !this.canRemoveRelationship(iri)
      || !this.permitted(source, target).some(candidate => candidate.iri === relationship.classIri)) {
      throw new Error('The metamodel does not permit these relationship ends.');
    }
    // Use the same model and placement updates as a reconnect in the modeller.
    this.edit('Reconnect relationship', () => this.store.batch(() => {
      this.relationships.reconnectRelationship(iri, source, target);
      this.views.refreshLinksOf(iri);
    }));
  }
  unrelate(iri: string): void {
    this.assertConcept(iri);
    if (!this.canRemoveRelationship(iri)) throw new Error('This relationship cannot be removed with the loaded metamodels.');
    this.edit('Remove relationship', () => this.relationships.deleteRelationship(iri));
  }
  undo(): void { this.assertCompleteModel(); const step=this.history.pop();if(step){this.store.applyDiff(step,true);this.future.push(step); for(const fn of this.listeners) fn();} }
  redo(): void { this.assertCompleteModel(); const step=this.future.pop();if(step){this.store.applyDiff(step,false);this.history.push(step); for(const fn of this.listeners) fn();} }
  private replace(lines: string[]): void { this.store.applyDiff({removed:modelQuads(this.store),added:quadsOf(lines)}); }
  discard(): void { this.assertCompleteModel(); this.replace(this.base);this.history.length=0;this.future.length=0;this.provenance.endActivity(); for(const fn of this.listeners) fn(); }
  serialize(format=this.format): string {
    this.assertCompleteModel();
    if (format === 'json-ld' && modelQuads(this.store).some(q => q.object.termType === 'Quad' || q.subject.termType === 'Quad')) {
      throw new Error('JSON-LD cannot preserve RDF triple terms. Save as Turtle, TriG, N-Triples, N-Quads or RDF/XML.');
    }
    const text = this.io.serialize(this.iri, { format });
    if (format === 'json-ld' || format === 'rdf-xml') {
      const reread = snapshotOf(parseModelText(text, formatInfo(format).mediaType));
      const diff = diffSnapshots(this.snapshot(), reread);
      if (diff.added.length || diff.removed.length) {
        throw new Error(`${formatInfo(format).label} cannot preserve this model's RDF terms. Save as TriG to keep them.`);
      }
    }
    return text;
  }
  markSaved(): void { this.assertCompleteModel(); this.base=this.snapshot();this.history.length=0;this.future.length=0;this.provenance.endActivity();for(const fn of this.listeners) fn(); }
  checkpoint(): EditableSnapshot { return {model:this.iri,text:this.serialize('trig'),format:this.format,base:this.base,current:this.snapshot(),metamodels:this.metamodelIris(),assets:{...this.assetDigests}}; }
  recover(checkpoint: EditableSnapshot): void {
    this.assertCompleteModel();
    if(checkpoint.model!==this.iri || JSON.stringify(checkpoint.base)!==JSON.stringify(this.base) || JSON.stringify(checkpoint.metamodels)!==JSON.stringify(this.metamodelIris()) || JSON.stringify(Object.entries(checkpoint.assets ?? {}).sort())!==JSON.stringify(Object.entries(this.assetDigests).sort())) throw new Error('The saved draft belongs to a different base version or metamodel assets.');
    // The draft as it was saved, in place of what this session holds: its own edits, and the stamps of a
    // declaration made at opening (Req 14.6), would stand beside the saved ones otherwise. One step, which undo takes back.
    const diff=diffSnapshots(this.snapshot(),checkpoint.current);
    this.edit('Recover draft',()=>this.store.withoutStamps(()=>this.store.applyDiff({removed:quadsOf(diff.removed),added:quadsOf(diff.added)})));
  }
  /**
   * Puts the changes of a draft into the model as one step that undo takes back. `base` is the snapshot of the version
   * that the draft was made on. The open version can be a newer one, and it can have edits of its own: the kernel merges
   * the draft with both (WD-95).
   *
   * Returns `conflict` and changes nothing if the draft and the open model changed the same thing. Returns `unchanged`
   * if the open model already has all the changes.
   *
   * The merge does not count how often a property may occur. If both sides added a value, validation reports the
   * property that has too many.
   */
  applyDraft(draft: { readonly added: readonly string[]; readonly removed: readonly string[] },
    base: readonly string[] = this.base): 'applied' | 'unchanged' | 'conflict' {
    this.assertCompleteModel();
    const removed = new Set(draft.removed);
    const edited = [...new Set([...base.filter(line => !removed.has(line)), ...draft.added])].sort();
    const current = this.snapshot();
    const result = mergeSnapshots(base, edited, current, { singleValued: this.singleValued() });
    if (result.conflicts.length) return 'conflict';
    const diff = diffSnapshots(current, result.merged);
    if (!diff.added.length && !diff.removed.length) return 'unchanged';
    // The draft has the records of its own edits, so the store adds none for this step.
    this.edit('Recover draft', () => this.store.withoutStamps(() =>
      this.store.applyDiff({ removed: quadsOf(diff.removed), added: quadsOf(diff.added) })));
    return 'applied';
  }
  changeSet(id: string): string {
    this.assertCompleteModel();
    return serializeChangeSet(this.changes(),id);
  }

  private startValidation(quads = modelQuads(this.store)): ValidationService {
    const graphs = new Set([...(this.core.coreShapes ?? []), ...this.loaded.flatMap(m => m.graphsByRole.shapes ?? [])]);
    const shapes = [...graphs].flatMap(graph => this.store.getQuads(null, null, null, nn(graph)));
    const context = this.store.getQuads().filter(q => q.graph.termType !== 'DefaultGraph');
    const tables = readPermittedPermissions(this.store);
    const validator = createValidationService();
    try {
      validator.setup({
        preferredLanguage: this.locale,
        shapes: encodeQuads(shapes),
        hierarchy: encodeQuads(context.filter(q => q.predicate.value === 'http://www.w3.org/2000/01/rdf-schema#subClassOf')),
        outsideTypes: encodeQuads(context.filter(q => q.predicate.value === IRI.rdfType)),
        unqualifiedForms: context.filter(q => q.predicate.value === CORE+'unqualifiedForm').map(q => [q.subject.value, q.object.value]),
        tables: tables.size ? tables.toPlain() : null,
        sparqlContext: encodeQuads(context),
      });
      validator.load(encodeQuads(quads));
      return validator;
    } catch (error) {
      validator.dispose();
      throw error;
    }
  }

  async validate(): Promise<ValidationReport | undefined> {
    this.assertCompleteModel();
    if (!this.writable) throw new Error('Load all declared metamodels before validating.');
    const validator = this.validator ??= this.startValidation();
    const revision = this.validationRevision;
    const request = ++this.validationRequest;
    const report = await validator.validate();
    if (validator !== this.validator || revision !== this.validationRevision || request !== this.validationRequest) return undefined;
    if (!report) {
      this.resetValidation();
      throw new Error('The validation worker did not return a report. Try validation again.');
    }
    this.report = report;
    return report;
  }

  async validateProposal(diff: RdfDiff): Promise<{ before: ValidationReport; after: ValidationReport }> {
    this.assertCompleteModel();
    if (!this.writable) throw new Error('Load all declared metamodels before validating.');
    const baseline = modelQuads(this.store);
    const remove = new Set(diff.removed.map(quadKey));
    const proposed = baseline.filter(quad => !remove.has(quadKey(quad))).concat(diff.added);
    // Check both complete states in an independent worker. The live draft and its findings stay current.
    this.proposalValidator?.dispose();
    const validator = this.proposalValidator = this.startValidation(baseline);
    try {
      const before = await validator.validate();
      if (!before) throw new Error('The validation worker did not check the spreadsheet. Try previewing again.');
      validator.load(encodeQuads(proposed));
      const after = await validator.validate();
      if (!after) throw new Error('The validation worker did not check the spreadsheet. Try previewing again.');
      return { before, after };
    } finally {
      if (this.proposalValidator === validator) {
        this.proposalValidator = undefined;
        validator.dispose();
      }
    }
  }

  private resetValidation(): void {
    this.validator?.dispose();
    this.validator = undefined;
    this.report = undefined;
  }
  questions(): ModelQuestion[] { return listQuestions(this.store); }
  query(sparql: string) { if(!/^\s*(PREFIX\s+[^\n]+\s*)*(SELECT|ASK|CONSTRUCT)\b/i.test(sparql)) throw new Error('Only read queries are supported.');return this.store.query(sparql); }
  dispose(): void {
    this.resetValidation();
    this.proposalValidator?.dispose();
    this.proposalValidator = undefined;
    this.unsubscribe?.();
    this.listeners.clear();
    this.snapshotCache = undefined;
    this.contentsCache = undefined;
    this.elementTypes = undefined;
    this.authoredShapes.clear();
    this.store.setStamper(null);
    this.store.dispose();
  }
}

import { DataFactory } from 'n3';
import type { NamedNode } from '@rdfjs/types';
import { EditableModel } from '../model/editor-session';
import { modelQuads } from '@linked.archi/kernel/model-manager/model-queries.js';
import { IRI, nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { MODEL_SOURCE_INTERFACE_VERSION, type ModelSource, type ModelRef, type ModelSummary, type OpenModel, type ElementRow, type InventoryQuery, type SourceCapabilities, type VersionRef } from './model-source';
import { matchingRelationSources } from './inventory-relations';
import { inventoryTypeCounts, inventoryTypeMatcher } from './inventory-types';
import { inventoryLifecycleStages, matchingLifecycleElements } from './inventory-lifecycle';
import { inventoryOrigins, matchingOriginElements } from './inventory-origins';
import { inventoryTagCounts, matchingTaggedElements } from './inventory-tags';
import { inventoryStatuses, matchingStatusElements } from './inventory-status';
import { filterInventoryProperties } from './inventory-properties';

export async function digest(text: string): Promise<string> {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export const LOCAL_CAPABILITIES: SourceCapabilities = {write:'save',publish:false,administer:true,history:false,comments:false,todos:false,resources:false,serverQuery:false,live:false};
// An element's identifier is the one its source gave it, its dcterms:identifier. A model converted before the
// converters wrote that holds it as its skos:notation, which is read where there is no identifier (Req 4.2, 6.3).
const identifier = NAMESPACES.dcterms + 'identifier';
const notation = NAMESPACES.skos + 'notation';
const searchPaths = [IRI.prefLabel, IRI.rdfsLabel, IRI.dctermsTitle, IRI.altLabel, identifier, notation];
const defaultGraph = DataFactory.defaultGraph() as unknown as NamedNode;
const inventories = new WeakMap<EditableModel, { revision: number; entries: { row: ElementRow; search: string[] }[] }>();

function inventoryFor(editor: EditableModel) {
  const cached = inventories.get(editor);
  if (cached?.revision === editor.dataRevision) return cached.entries;
  const { elements, unclassified } = editor.contents();
  const byIri = new Map([...elements, ...unclassified].map(({ iri, label, typeIri }) => [iri, {
    iri, label, type: typeIri, notation: undefined as string | undefined,
    search: [label.toLocaleLowerCase(), iri.toLocaleLowerCase()],
  }]));
  for (const path of searchPaths) {
    for (const { subject, object } of editor.store.getQuads(null, nn(path), null, defaultGraph)) {
      const entry = byIri.get(subject.value);
      if (!entry) continue;
      entry.search.push(object.value.toLocaleLowerCase());
      // The identifier's path is read before the notation's, so the first value found is the identifier's.
      if (path === identifier || path === notation) entry.notation ??= object.value;
    }
  }
  const labelOwners = new Map<string, string[]>();
  for (const { subject, object } of editor.store.getQuads(null, nn(IRI.skosxlAltLabel), null, defaultGraph)) {
    if (object.termType !== 'NamedNode' || !byIri.has(subject.value)) continue;
    const owners = labelOwners.get(object.value) ?? [];
    owners.push(subject.value);
    labelOwners.set(object.value, owners);
  }
  for (const { subject, object } of editor.store.getQuads(null, nn(IRI.skosxlLiteralForm), null, defaultGraph)) {
    if (object.termType !== 'Literal') continue;
    for (const owner of labelOwners.get(subject.value) ?? []) {
      byIri.get(owner)?.search.push(object.value.toLocaleLowerCase());
    }
  }
  const entries = [...byIri.values()].map(({ search, ...row }) => ({ row, search }));
  inventories.set(editor, { revision: editor.dataRevision, entries });
  return entries;
}

export function rowsFor(editor: EditableModel, query: InventoryQuery) {
  const text = query.text?.toLocaleLowerCase() ?? '';
  const matchesType = inventoryTypeMatcher(editor, query.types ?? []);
  const related = query.relations?.length ? matchingRelationSources(editor, query.relations) : undefined;
  const lifecycle = query.lifecycleStages?.length ? matchingLifecycleElements(editor, query.lifecycleStages) : undefined;
  const origins = query.sourceOrigins?.length ? matchingOriginElements(editor, query.sourceOrigins) : undefined;
  const tags = query.tags?.length ? matchingTaggedElements(editor, query.tags) : undefined;
  const statuses = query.statuses?.length ? matchingStatusElements(editor, query.statuses) : undefined;
  const key = query.sort?.by ?? 'label';
  const direction = query.sort?.direction === 'desc' ? -1 : 1;
  const rows = inventoryFor(editor)
    .filter(({ row, search }) => matchesType(row) && (!related || related.has(row.iri)) && (!lifecycle || lifecycle.has(row.iri))
      && (!origins || origins.has(row.iri)) && (!tags || tags.has(row.iri)) && (!statuses || statuses.has(row.iri))
      && (!text || search.some(value => value.includes(text))))
    .map(({ row }) => row);
  return filterInventoryProperties(editor, rows, query.properties ?? [])
    .sort((a, b) => direction * (a[key].localeCompare(b[key]) || a.iri.localeCompare(b.iri)));
}
export async function openLocal(editor: EditableModel): Promise<OpenModel> {
  const initialId = await digest(editor.base.join('\n')).catch(error => {
    editor.dispose();
    throw error;
  });
  let base: VersionRef = Object.freeze({ id: initialId, label: 'Local file' });
  let closed = false;
  return {
    editor,ref:{iri:editor.iri},get label(){return editor.label;},get base(){return base;},
    async metamodels(){return editor.metamodelIris();},
    async query(q){const rows=rowsFor(editor,q),offset=q.offset??0;return {items:rows.slice(offset,q.limit===undefined?undefined:offset+q.limit),total:rows.length,offset};},
    async facets(query) {
      const rows = rowsFor(editor, query);
      const stageRows = query.lifecycleStages?.length ? rowsFor(editor, { ...query, lifecycleStages: undefined }) : rows;
      const stages = inventoryLifecycleStages(editor, stageRows);
      const originRows = query.sourceOrigins?.length ? rowsFor(editor, { ...query, sourceOrigins: undefined }) : rows;
      const origins = inventoryOrigins(editor, originRows);
      const tagRows = query.tags?.length ? rowsFor(editor, { ...query, tags: undefined }) : rows;
      const tags = inventoryTagCounts(editor, tagRows);
      const statusRows = query.statuses?.length ? rowsFor(editor, { ...query, statuses: undefined }) : rows;
      const statuses = inventoryStatuses(editor, statusRows);
      return {
        types: Object.fromEntries(inventoryTypeCounts(editor, rows)),
        ...(stages.length ? { lifecycleStages: Object.fromEntries(stages.map(stage => [stage.iri, stage.count])) } : {}),
        ...(origins.length ? { sourceOrigins: Object.fromEntries(origins.map(origin => [origin.iri, origin.count])) } : {}),
        ...(Object.keys(tags).length ? { tags } : {}),
        ...(statuses.length ? { statuses: Object.fromEntries(statuses.map(status => [status.iri, status.count])) } : {}),
      };
    },
    async element(iri){return {iri,quads:modelQuads(editor.store).filter(q=>q.subject.value===iri||q.object.value===iri)};},
    async submit(change) {
      if (closed || change.model.iri !== editor.iri || change.intent !== 'save') {
        return { status: 'refused', reason: 'This local source saves only its open model.' };
      }
      if (!editor.writable) return { status: 'refused', reason: 'Load the declared metamodel assets before saving changes.' };
      const baseId = change.base.id;
      if (baseId !== base.id) return { status: 'conflict', newer: base };
      const draftAtStart = editor.changeSet(change.id);
      if (change.trig !== draftAtStart) {
        return { status: 'refused', reason: 'The submitted change does not match the current draft.' };
      }
      const [checksum, newBaseId] = await Promise.all([
        digest(change.trig),
        digest(editor.snapshot().join('\n')),
      ]);
      // Hashing can overlap another save or edit. Publish the new base and notify the editor together.
      if (closed) return { status: 'refused', reason: 'The local model is closed.' };
      if (baseId !== base.id) return { status: 'conflict', newer: base };
      if (checksum !== change.sha256 || draftAtStart !== editor.changeSet(change.id)) {
        return { status: 'refused', reason: 'The submitted change does not match the current draft.' };
      }
      base = Object.freeze({ id: newBaseId, label: base.label });
      editor.markSaved();
      return { status: 'saved' };
    },
    async close() {
      if (closed) return;
      closed = true;
      editor.dispose();
    },
  };
}

interface LocalFile {
  snapshot: readonly string[];
  originalFile: EditableModel['originalFile'];
  name: string;
  format: EditableModel['format'];
  normalization: EditableModel['normalization'];
  summary: ModelSummary;
}

function describe(model: OpenModel): LocalFile {
  const editor = model.editor!;
  return {
    snapshot: editor.base.slice(),
    originalFile: editor.originalFile,
    name: editor.name,
    format: editor.format,
    normalization: editor.normalization,
    summary: { ref: model.ref, label: model.label, latest: model.base },
  };
}

export class LocalModelSource implements ModelSource {
  readonly interfaceVersion=MODEL_SOURCE_INTERFACE_VERSION;
  readonly sourceId?: string;
  private file?: Promise<LocalFile>;
  constructor(private readonly options:{sourceId?:string;assetBase?:string;locale?:string;assetMode?:'bundled-first'|'remote-first'|'offline';initial?:{text:string;name:string}}={}){
    this.sourceId = options.sourceId;
  }
  async capabilities(){return LOCAL_CAPABILITIES;}
  private async initial(){
    if(this.options.initial)return this.options.initial;
    const response=await fetch(new URL('fixtures/interoperability/archimate4-demo.trig',this.options.assetBase??document.baseURI));
    if(!response.ok)throw new Error(`Demo could not be loaded (${response.status}).`);
    return {text:await response.text(),name:'archimate4-demo.trig'};
  }
  private async make(text: string, name: string): Promise<EditableModel> {
    return EditableModel.open(text, name, {
      assetBase: this.options.assetBase, locale: this.options.locale, assetMode: this.options.assetMode,
    });
  }

  private currentFile(): Promise<LocalFile> {
    return this.file ?? this.remember(this.prepare());
  }

  private remember(loading: Promise<LocalFile>): Promise<LocalFile> {
    this.file = loading;
    void loading.catch(() => { if (this.file === loading) this.file = undefined; });
    return loading;
  }

  private async openInitial(): Promise<OpenModel> {
    const file = await this.initial();
    return openLocal(await this.make(file.text, file.name));
  }

  private async prepare(): Promise<LocalFile> {
    const model = await this.openInitial();
    try {
      // Normalization can mint IRIs. Keep its RDF and base, and release the temporary editor.
      return describe(model);
    } finally {
      await model.close();
    }
  }

  async listModels(): Promise<ModelSummary[]> {
    return [(await this.currentFile()).summary];
  }

  private checkVersion(file: LocalFile, ref?: ModelRef, version?: VersionRef) {
    if (ref && file.summary.ref.iri !== ref.iri) throw new Error('No such model in this file.');
    if (version && version.id !== file.summary.latest?.id) throw new Error('This file does not contain that version.');
  }

  /** Transfer the first local editor and its summary together to avoid parsing the same file twice. */
  async openCurrent(ref?: ModelRef, version?: VersionRef): Promise<{ opened: OpenModel; summary: ModelSummary }> {
    if (this.file) {
      const file = await this.file;
      this.checkVersion(file, ref, version);
      return { opened: await this.reopen(file), summary: file.summary };
    }
    const opening = this.openInitial();
    const prepared = this.remember(opening.then(describe));
    const opened = await opening;
    try {
      const file = await prepared;
      this.checkVersion(file, ref, version);
      return { opened, summary: file.summary };
    } catch (error) {
      await opened.close();
      throw error;
    }
  }

  async open(ref: ModelRef, version?: VersionRef): Promise<OpenModel> {
    const file = await this.currentFile();
    this.checkVersion(file, ref, version);
    return this.reopen(file);
  }

  private async reopen(file: LocalFile): Promise<OpenModel> {
    const editor = file.originalFile
      ? await this.make(file.originalFile.text, file.originalFile.name)
      : await this.make(file.snapshot.join('\n'), 'model.nt');
    editor.name = file.name;
    editor.format = file.format;
    editor.normalization = file.normalization;
    if (editor.originalFile && file.originalFile) editor.originalFile = file.originalFile;
    const model = await openLocal(editor);
    if (model.base.id !== file.summary.latest?.id) {
      await model.close();
      throw new Error('The prepared model changed while reopening.');
    }
    return model;
  }

  async importFile(text: string, name: string, input?: Blob): Promise<OpenModel> {
    const model = await openLocal(await this.make(text, name));
    try {
      if (input && model.editor?.originalFile) {
        model.editor.originalFile = { ...model.editor.originalFile, bytes: input };
      }
      this.file = Promise.resolve(describe(model));
      return model;
    } catch (error) {
      await model.close();
      throw error;
    }
  }
}

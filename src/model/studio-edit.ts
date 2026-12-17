import type { StudioHostDocument, StudioHostOpen } from '@linked.archi/metamodel-studio/host';
import type { PublishedSet, PublishedSetList, SetDocument } from '../sources/metamodel-sets';
import type { EditableModel } from './editor-session';
import type { SetFile } from './metamodel-set-files';

/**
 * The session Administration has open in the Metamodel Studio's page (Req 14.2, PD-21). The page keeps nothing
 * itself, so the session is kept here until its documents are published or it is discarded: closing its dialog
 * hides the studio's frame, and opening another screen leaves it as it was.
 */
export interface StudioEdit {
  /** Which session this is: another one gets another frame. */
  readonly id: number;
  /** What the page was opened with. */
  readonly input: StudioHostOpen;
  /** The set whose next revision is edited. Absent for a new extension. */
  readonly set?: PublishedSet;
  /** Whether its dialog is shown. */
  readonly shown: boolean;
  /** The documents the studio handed over last: they wait to be published. */
  readonly files?: readonly StudioHostDocument[];
}

// What the Metamodel Studio reads the language an extension extends from: its manifest, and the ontology and the
// taxonomy that the manifest names. The kernel gives the core ontology they import a role of its own.
const BASE_ROLES: ReadonlySet<string | undefined> = new Set(['manifest', 'ontology', 'taxonomy']);

/**
 * The documents of a metamodel of the open model that the Metamodel Studio reads as the language an extension
 * extends (Req 14.2, PD-21): its manifest, and the ontology and taxonomy the manifest names, as the kernel fetched
 * them for this session. None unless the manifest is one of the installation's own. The platform reads a
 * published set beside its bundled metamodels alone, so an extension of another published set would not load there.
 */
export function studioBaseDocuments(model: EditableModel, metamodelIri: string): StudioHostDocument[] {
  const loaded = model.metamodelLoad(metamodelIri)?.asset;
  if (!loaded) return [];
  const fetched = new Map(model.editingAssets());
  const documents: StudioHostDocument[] = [];
  let bundled = false;
  for (const asset of loaded.assets) {
    if (!BASE_ROLES.has(asset.role)) continue;
    const document = fetched.get(asset.documentIri);
    if (!document) continue;
    if (asset.role === 'manifest') bundled = document.origin === 'bundled';
    // The file's own name: the studio names a document it cannot read by it.
    documents.push({ name: document.location?.split('/').pop() || `${asset.role}.ttl`, text: document.text });
  }
  return bundled ? documents : [];
}

/**
 * What the Metamodel Studio's page is opened with (Req 14.2, PD-21; protocol 1 of its host contract): the address
 * the workspace's sets are under, the language to extend and the addresses that hold a set already. With
 * `revision`, the documents of a set's latest revision under the file names they were stored with, to edit its
 * next revision; without it, a new extension.
 */
export function studioEditInput(list: PublishedSetList & { readonly namespace: string }, base: readonly StudioHostDocument[],
  revision?: { readonly set: PublishedSet; readonly documents: readonly SetDocument[] }): StudioHostOpen {
  return {
    type: 'metamodel-studio:open',
    protocol: 1,
    address: list.namespace,
    base: [...base],
    ...(revision ? {
      revision: { number: revision.set.revision, documents: revision.documents.map(({ name, content }) => ({ name, text: content })) },
    } : {}),
    published: [...new Set(list.sets.map(set => set.namespace))],
    // The workspace has one look, a light one, and the studio's page follows the system's without this.
    theme: 'light',
  };
}

/**
 * The documents the Metamodel Studio handed over, as files chosen from a disk are: the same steps read them, show
 * them and send them (Req 14.5). A document's bytes are its text in UTF-8, which is how the studio's own export
 * writes it.
 */
export function studioSetFiles(files: readonly StudioHostDocument[]): SetFile[] {
  const encoder = new TextEncoder();
  return files.map(({ name, text }) => {
    const bytes = encoder.encode(text);
    return { name, size: bytes.length, bytes };
  });
}

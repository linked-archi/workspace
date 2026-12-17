import { UploadedAssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { SET_BYTES, SET_DOCUMENT_BYTES, SET_DOCUMENT_LIMIT, SET_FILE_NAME, type SetDocument } from '../sources/metamodel-sets';

/** A file the member chose. */
export interface SetFile {
  readonly name: string;
  /** Its size on disk. */
  readonly size: number;
  /** As it is on disk. Absent for a file that was not read: one over a limit, or one of a choice that is. */
  readonly bytes?: Uint8Array;
}

/** What stands in the way of publishing the chosen files. Each is said in words, with the file it concerns. */
export type SetProblem =
  | { readonly kind: 'name' | 'large' | 'encoding' | 'empty' | 'model' | 'unnamed'; readonly file: string }
  | { readonly kind: 'unreadable'; readonly file: string; readonly detail: string }
  | { readonly kind: 'same-name' | 'same-address'; readonly file: string; readonly other: string }
  | { readonly kind: 'outside'; readonly file: string; readonly iri: string }
  | { readonly kind: 'none' | 'many' | 'total' | 'no-metamodel' | 'apart' };

/** A document of the draft: what would be sent, and where it would be answered. */
export interface SetDraftDocument extends SetDocument {
  /** Its IRI without the fragment. */
  readonly address: string;
}

/** The chosen files as a set to publish (Req 14.5). */
export interface SetDraft {
  /** The address the documents share: the set's, which holds one set. Absent while they share none. */
  readonly namespace?: string;
  readonly documents: readonly SetDraftDocument[];
  /** The metamodels the files declare, each with the name the kernel gives it. */
  readonly metamodels: readonly { readonly iri: string; readonly label: string }[];
  /** Empty: the documents can be sent. The platform still decides. */
  readonly problems: readonly SetProblem[];
}

const within = (files: readonly { readonly size: number }[]) =>
  files.length <= SET_DOCUMENT_LIMIT && files.reduce((total, file) => total + file.size, 0) <= SET_BYTES;

/**
 * Takes the chosen files off the disk. A choice over the platform's limits is told, not loaded: the member
 * may have chosen a folder's worth of files, or one of any size.
 */
export function chosenSetFiles(
  files: readonly { readonly name: string; readonly size: number; arrayBuffer(): Promise<ArrayBuffer> }[],
): Promise<SetFile[]> {
  const read = within(files);
  return Promise.all(files.map(async file => ({
    name: file.name, size: file.size,
    ...(read && file.size > 0 && file.size <= SET_DOCUMENT_BYTES ? { bytes: new Uint8Array(await file.arrayBuffer()) } : {}),
  })));
}

/**
 * Reads the files as the kernel reads an uploaded metamodel: its index names the document each file is and the
 * metamodels they declare, which is what a model that declares one of them would load. Nothing is rewritten: a
 * file is sent as it was chosen. `namespace` is the address the workspace's sets are under, when the platform gave it.
 */
export function readSetFiles(files: readonly SetFile[], namespace?: string): SetDraft {
  if (!files.length) return { documents: [], metamodels: [], problems: [{ kind: 'none' }] };
  if (files.length > SET_DOCUMENT_LIMIT) return { documents: [], metamodels: [], problems: [{ kind: 'many' }] };
  const problems: SetProblem[] = [];
  if (!within(files)) problems.push({ kind: 'total' });

  const texts = new Map<string, string>();
  const names = new Map<string, string>();
  for (const file of [...files].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const other = names.get(file.name.toLowerCase());
    if (other !== undefined) { problems.push({ kind: 'same-name', file: file.name, other }); continue; }
    names.set(file.name.toLowerCase(), file.name);
    const size = file.bytes?.length ?? file.size;
    if (!SET_FILE_NAME.test(file.name)) { problems.push({ kind: 'name', file: file.name }); continue; }
    if (!size) { problems.push({ kind: 'empty', file: file.name }); continue; }
    if (size > SET_DOCUMENT_BYTES) { problems.push({ kind: 'large', file: file.name }); continue; }
    if (!file.bytes) continue;
    try {
      // What is sent is what the file holds, a byte order mark included: a file that is not UTF-8 would be sent changed.
      texts.set(file.name, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file.bytes));
    } catch {
      problems.push({ kind: 'encoding', file: file.name });
    }
  }

  const report = new UploadedAssetSource().addFiles([...texts].map(([path, text]) => ({ path, text })));
  for (const { path, message } of report.unreadable) problems.push({ kind: 'unreadable', file: path, detail: message });
  for (const path of report.leftOut) problems.push({ kind: 'empty', file: path });
  for (const path of report.models) problems.push({ kind: 'model', file: path });
  const documents: SetDraftDocument[] = [];
  const addresses = new Map<string, string>();
  for (const { path, documentIri } of report.documents) {
    if (!documentIri) { problems.push({ kind: 'unnamed', file: path }); continue; }
    const address = documentIri.split('#')[0];
    const other = addresses.get(address);
    if (other !== undefined) { problems.push({ kind: 'same-address', file: path, other }); continue; }
    addresses.set(address, path);
    if (namespace !== undefined && !documentIri.startsWith(namespace)) problems.push({ kind: 'outside', file: path, iri: documentIri });
    documents.push({ iri: documentIri, name: path, content: texts.get(path)!, address });
  }
  // Without a manifest there is no metamodel a model could declare.
  if (texts.size && !report.metamodels.length) problems.push({ kind: 'no-metamodel' });
  // One set is one metamodel in one version: its documents are beside each other.
  const folders = new Set(documents.map(document => document.address.slice(0, document.address.lastIndexOf('/') + 1)));
  if (folders.size > 1) problems.push({ kind: 'apart' });
  return {
    ...(folders.size === 1 ? { namespace: [...folders][0] } : {}),
    documents, metamodels: report.metamodels.map(({ iri, label }) => ({ iri, label })), problems,
  };
}

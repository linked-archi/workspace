/** A document of a published set, as its index lists it. */
export interface PublishedSetDocument {
  readonly iri: string;
  readonly sha256: string;
}

/** A metamodel the platform's kernel loaded from a published set: what a model declares to conform to it. */
export interface PublishedMetamodel {
  readonly iri: string;
  readonly name: string;
  /** The language version its manifest states. */
  readonly version: string;
}

/**
 * A metamodel set the hosted workspace published (Req 14.5): the documents of an extension, kept by the
 * platform as they were sent and answered at their IRIs. A model version pins one by `id` and `sha256`.
 */
export interface PublishedSet {
  readonly id: string;
  readonly sha256: string;
  /**
   * The address every document of the set is under. Its version is the extension's language version, so the
   * revisions of one extension share it (PD-16).
   */
  readonly namespace: string;
  /** The set's number among the revisions published at its address, from 1, in the order they were published. */
  readonly revision: number;
  readonly documents: readonly PublishedSetDocument[];
  readonly metamodels: readonly PublishedMetamodel[];
  readonly publishedAt: string;
}

export interface PublishedSetList {
  /** May the account publish a set for this workspace, as the platform said with the list. */
  readonly publish: boolean;
  /**
   * May the account check the sets with the platform's kernel, as the platform said with the list (Req 14.7). False
   * where the platform says nothing of it.
   */
  readonly check: boolean;
  /** The address the sets of this workspace are under. Absent where the installation answers none. */
  readonly namespace?: string;
  readonly sets: readonly PublishedSet[];
}

/**
 * What the platform's kernel made of a stored set (Req 14.7, WD-80): whether it loads, as a version pinned to it is
 * read, and the reason when it does not. A set that does not load fails when a version on it is read.
 */
export interface SetCheck {
  readonly id: string;
  readonly loads: boolean;
  /** The kernel's or the platform's sentence about documents another account published: shown as text. */
  readonly reason?: string;
}

/** What the account may do with the workspace's sets beyond reading the list, as the editing access says it. */
export interface MetamodelSetAccess {
  readonly publish: boolean;
  /** May the account put the open model on a set, or on another revision of its set, by a change that names it (Req 14.6). */
  readonly adopt: boolean;
}

/**
 * A document as it is sent, and as a stored set gives it back: the IRI the kernel asks for it at, its file's name
 * and its Turtle.
 */
export interface SetDocument {
  readonly iri: string;
  readonly name: string;
  readonly content: string;
}

/**
 * The sets of the open model's workspace. A set is published once and never changed: sending the same
 * documents again answers the stored set, with `created` false. Other documents at the address of a set are
 * its next revision, which the platform takes when they keep what the latest revision defines (PD-16).
 */
export interface MetamodelSets {
  list(): Promise<PublishedSetList>;
  /** Publishes the documents of one set. Anyone who has a document's address can read it afterwards. */
  publish(documents: readonly SetDocument[]): Promise<{ readonly set: PublishedSet; readonly created: boolean }>;
  /** Asks the platform whether its kernel loads the stored set `id` (Req 14.7). Nothing is stored or changed. */
  check(id: string): Promise<SetCheck>;
  /**
   * The documents of a listed set as the platform keeps them, each under the file name it was sent with, to edit
   * the set's next revision (Req 14.2, PD-21). Absent where the source gives no stored set back: its next revision
   * is then published from files.
   */
  documents?(set: PublishedSet): Promise<readonly SetDocument[]>;
}

/** The file names the platform takes: a Turtle file, in no folder. */
export const SET_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,123}\.ttl$/;
/** The platform's limits for one set. */
export const SET_DOCUMENT_LIMIT = 64;
export const SET_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const SET_BYTES = 8 * 1024 * 1024;

const SHA = /^[a-f0-9]{64}$/;
const ADDRESS = /^https?:\/\/[^\s/]+\/\S*$/;

/**
 * Why the platform did not store a set. `refused`: it gave a reason, about the documents, about what the kernel
 * reads from them, or about what they change from the latest revision at their address.
 */
export type SetRefusal = 'refused' | 'forbidden' | 'gone' | 'unavailable';
/** How a publication ended. `failed`: no answer from the platform, or one that says nothing of the set. */
export type SetPublication =
  | { readonly outcome: 'published' | 'unchanged'; readonly set: PublishedSet }
  | { readonly outcome: SetRefusal | 'failed'; readonly reason?: string };

/**
 * How opening a draft on a set ended (Req 14.6): `adopting` a set, or `moving` to another revision of the set
 * the model is on. `failed`: the set, or the model on it, could not be opened; the reason is the platform's or
 * the kernel's own sentence.
 */
export type SetAdoption =
  | { readonly outcome: 'adopting' }
  | { readonly outcome: 'moving'; readonly revision: number }
  | { readonly outcome: 'forbidden' | 'gone' | 'failed'; readonly reason?: string };

/**
 * How opening the Metamodel Studio's page for an extension ended (Req 14.2, PD-21). `open`: the page is shown, in
 * a frame. `failed`: the set's documents, or the language it extends, could not be read; the reason is the
 * platform's or the workspace's own sentence.
 */
export type StudioStart =
  | { readonly outcome: 'open' }
  | { readonly outcome: 'forbidden' | 'gone' | 'unavailable' | 'failed'; readonly reason?: string };

/**
 * How a check of the listed sets ended (Req 14.7). `checked`: each set has its answer. Otherwise the check stopped at
 * the first answer that was not about a set, and the sets it reached keep theirs: `forbidden`, the account no longer
 * checks the workspace's sets; `gone`, the workspace is no longer there for it; `unavailable`, the platform checks no
 * set now; `failed`, no answer, or one that says nothing of the set.
 */
export interface SetCheckRun {
  readonly outcome: 'checked' | 'forbidden' | 'gone' | 'unavailable' | 'failed';
}

export function setRefusal(error: unknown): { readonly outcome: SetRefusal; readonly reason?: string } | undefined {
  const { status, message } = (error ?? {}) as { status?: unknown; message?: unknown };
  // The reason is the platform's own sentence, about this account's documents. It is shown as text.
  if (status === 422 || status === 400) return { outcome: 'refused', ...(typeof message === 'string' && message ? { reason: message } : {}) };
  if (status === 403) return { outcome: 'forbidden' };
  if (status === 404) return { outcome: 'gone' };
  if (status === 503) return { outcome: 'unavailable' };
}

const invalid = () => new Error('The platform returned an invalid list of metamodel sets.');

/** One stored set. Its names come from documents another account published: checked here, rendered as text. */
export function readPublishedSet(result: unknown): PublishedSet {
  const { id, sha256, namespace, revision, documents, metamodels, publishedAt } = (result ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !SHA.test(id) || typeof sha256 !== 'string' || !SHA.test(sha256)
    || typeof namespace !== 'string' || !ADDRESS.test(namespace) || !namespace.endsWith('/')
    || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1
    || !Array.isArray(documents) || !documents.length || documents.length > SET_DOCUMENT_LIMIT
    || !Array.isArray(metamodels) || !metamodels.length || metamodels.length > 16
    || typeof publishedAt !== 'string' || !Number.isFinite(Date.parse(publishedAt))) throw invalid();
  const seen = new Set<string>();
  return {
    id, sha256, namespace, revision, publishedAt,
    documents: documents.map((item: unknown): PublishedSetDocument => {
      const { iri, sha256: digest } = (item ?? {}) as Record<string, unknown>;
      if (typeof iri !== 'string' || !iri.startsWith(namespace) || /\s/.test(iri) || seen.has(iri)
        || typeof digest !== 'string' || !SHA.test(digest)) throw invalid();
      seen.add(iri);
      return { iri, sha256: digest };
    }),
    metamodels: metamodels.map((item: unknown): PublishedMetamodel => {
      const { iri, name, version } = (item ?? {}) as Record<string, unknown>;
      if (typeof iri !== 'string' || !iri.startsWith(namespace) || /\s/.test(iri)
        || typeof name !== 'string' || !name.trim() || typeof version !== 'string') throw invalid();
      return { iri, name, version };
    }),
  };
}

/** The platform's list, with what the account may do there. */
export function readPublishedSetList(result: unknown): PublishedSetList {
  const { publish, check, namespace, bundles } = (result ?? {}) as Record<string, unknown>;
  if (typeof publish !== 'boolean' || !Array.isArray(bundles) || (check !== undefined && typeof check !== 'boolean')
    || (namespace !== undefined && (typeof namespace !== 'string' || !ADDRESS.test(namespace) || !namespace.endsWith('/')))) throw invalid();
  const sets = bundles.map(readPublishedSet);
  if (new Set(sets.map(set => set.id)).size !== sets.length
    || new Set(sets.map(set => `${set.revision} ${set.namespace}`)).size !== sets.length
    || (namespace !== undefined && sets.some(set => !set.namespace.startsWith(namespace)))) throw invalid();
  // A platform that says nothing of checking offers none.
  return { publish, check: check === true, ...(namespace === undefined ? {} : { namespace }), sets };
}

/** The platform's answer for the set `id`. A set that does not load comes with the reason the platform gave. */
export function readSetCheck(result: unknown, id: string): SetCheck {
  const { id: checked, loads, reason, bundledAssetsSha256 } = (result ?? {}) as Record<string, unknown>;
  if (checked !== id || typeof loads !== 'boolean' || typeof bundledAssetsSha256 !== 'string' || !SHA.test(bundledAssetsSha256)
    || (reason !== undefined && typeof reason !== 'string') || (!loads && !reason))
    throw new Error('The platform returned an invalid check of a metamodel set.');
  return loads ? { id, loads } : { id, loads, reason: reason as string };
}

/** The latest revision the list has at an address, which the next set published there follows (PD-16). */
export function latestRevision(list: PublishedSetList | undefined, namespace: string): PublishedSet | undefined {
  return list?.sets.filter(set => set.namespace === namespace)
    .reduce<PublishedSet | undefined>((latest, set) => !latest || set.revision > latest.revision ? set : latest, undefined);
}

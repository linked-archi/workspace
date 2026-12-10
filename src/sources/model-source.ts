import type { EditableModel } from '../model/editor-session';
import type { Quad } from '@rdfjs/types';
import type { RdfValue } from '@linked.archi/kernel/property-shapes';

/**
 * The model-source interface: the workspace's only dependency on where models live (Req 2.1,
 * design: Model-source interface). Version 1 is a draft until the first release; it is frozen at W05.
 */
export const MODEL_SOURCE_INTERFACE_VERSION = 1 as const;

export interface ModelRef {
  readonly iri: string;
  readonly branchId?: string;
}

export interface VersionRef {
  readonly id: string;
  readonly label?: string;
}

export interface ModelSummary {
  readonly ref: ModelRef;
  readonly label: string;
  readonly latest?: VersionRef;
}

export interface SourceIdentity {
  readonly iri: string;
  readonly name: string;
}

export type ReviewPolicy = 'four-eyes' | 'self-publish' | 'optional';

export interface WorkspaceReviewSettings {
  readonly workspaceId: string;
  readonly policy: ReviewPolicy;
  readonly directSave: boolean;
}

/** What a source can do. The UI offers an action only when its capability says so (WD-5, Req 2.6). */
export interface SourceCapabilities {
  /** The hosted workspace's current policy and the signed-in member's ability to save directly. */
  readonly reviewSettings?: WorkspaceReviewSettings;
  /** none: read only; save: written directly, as a file; propose: change sets for review. */
  readonly write: 'none' | 'save' | 'propose';
  /** May this user publish a reviewed change set. */
  readonly publish: boolean;
  /** May this user open Administration (Req 4.1). */
  readonly administer: boolean;
  readonly history: boolean;
  readonly comments: boolean;
  readonly todos: boolean;
  readonly resources: boolean;
  /** Inventory queries run at the source, paged. */
  readonly serverQuery: boolean;
  /** watch() reports other people's changes. */
  readonly live: boolean;
  /** Who the user is, for subscriptions on Home. */
  readonly identity?: SourceIdentity;
}

/** A structured inventory query; sources never receive SPARQL from the UI (WD-4). Grows in W03. */
export interface InventoryQuery {
  readonly text?: string;
  /** Class IRIs: OR between them, AND with the other facets. Local RDF queries include subclasses. */
  readonly types?: readonly string[];
  /** Outgoing relation clauses: OR between them, AND with the other facets. */
  readonly relations?: readonly InventoryRelationFilter[];
  /** Named current lifecycle stages, matched by OR. */
  readonly lifecycleStages?: readonly string[];
  /** Named RDF origins, matched by OR. */
  readonly sourceOrigins?: readonly string[];
  /** Named tags, matched by OR across groups. */
  readonly tags?: readonly string[];
  /** Named workflow statuses, matched by OR. */
  readonly statuses?: readonly string[];
  /** Conditions on applicable SHACL fields. Every condition must hold. */
  readonly properties?: readonly InventoryPropertyFilter[];
  readonly sort?: { readonly by: 'label' | 'type'; readonly direction: 'asc' | 'desc' };
  readonly offset?: number;
  readonly limit?: number;
}

export interface InventoryRelationFilter {
  readonly typeIri: string;
  readonly target: { readonly kind: 'element' | 'type'; readonly iri: string };
}

export type InventoryPropertyFilter = { readonly path: string } & (
  | { readonly test: 'any' | 'none' }
  | { readonly test: 'is'; readonly value: RdfValue }
  | { readonly test: 'contains'; readonly value: string }
);

export interface ElementRow {
  readonly iri: string;
  readonly label: string;
  /** The element's class IRI. */
  readonly type: string;
  /** Its identifier, skos:notation. */
  readonly notation?: string;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly offset: number;
}

export interface FacetCounts {
  /** Local RDF counts include matching descendants and can overlap across classes. */
  readonly types: Readonly<Record<string, number>>;
  readonly lifecycleStages?: Readonly<Record<string, number>>;
  readonly sourceOrigins?: Readonly<Record<string, number>>;
  readonly tags?: Readonly<Record<string, number>>;
  readonly statuses?: Readonly<Record<string, number>>;
}

/** An element, its relationships and its nested resources. */
export interface ElementQuads {
  readonly iri: string;
  readonly quads: readonly Quad[];
}

export type ChangeOrigin = 'workspace' | 'la-gram' | 'git' | 'import' | 'agent';
export type SubmitIntent = 'save' | 'propose' | 'publish';

/** A change set as platform decision PD-08 defines it: the envelope, and the TriG it describes. */
export interface ChangeSet {
  readonly id: string;
  readonly model: ModelRef;
  readonly base: VersionRef;
  readonly author?: SourceIdentity;
  readonly origin: ChangeOrigin;
  readonly intent: SubmitIntent;
  readonly message?: string;
  /** TriG 1.2 with the graphs {id}#added and {id}#removed. */
  readonly trig: string;
  readonly sha256: string;
}

export type SubmitResult =
  | { readonly status: 'saved' }
  | { readonly status: 'proposed'; readonly reviewId: string }
  | { readonly status: 'published'; readonly version: VersionRef }
  | { readonly status: 'conflict'; readonly newer: VersionRef }
  | { readonly status: 'refused'; readonly reason: string };

export interface PlatformBranch {
  readonly id: string;
  readonly name: string;
  readonly modelId: string;
  readonly headVersion: string;
}

export type PlatformMergeSide = 'target' | 'source';

export interface PlatformResolutionChoice {
  readonly id: string;
  readonly side: PlatformMergeSide;
}

export interface PlatformResolutionGroup {
  readonly id: string;
  readonly conflictIndexes: readonly number[];
  readonly target: readonly string[];
  readonly source: readonly string[];
}

export interface PlatformReview {
  readonly id: string;
  readonly modelId: string;
  readonly branchId: string;
  readonly targetVersion: string;
  readonly sourceVersion?: string;
  readonly state: 'ready' | 'conflicted' | 'blocked';
  readonly origin: string;
  readonly authorId: string;
  readonly candidateSha256?: string;
  readonly message?: string;
  readonly conflicts?: readonly { kind: string; subject: string; graph: string; predicate?: string }[];
  readonly findings?: readonly { severity?: string; message?: string }[];
  readonly resolution?: {
    readonly sourceBranchId: string;
    readonly sourceHeadVersion: string;
    readonly groups: readonly PlatformResolutionGroup[];
  };
  readonly resolvedFrom?: string;
}

export interface PlatformReviewSummary {
  readonly id: string;
  readonly branchId: string;
  readonly targetVersion: string;
  readonly authorId: string;
  readonly origin: string;
  readonly state: PlatformReview['state'] | 'published' | 'stale';
  readonly createdAt?: string;
  readonly message?: string;
}

export interface PlatformReviewInspection {
  readonly review: PlatformReview;
  readonly added?: readonly Quad[];
  readonly removed?: readonly Quad[];
  /** Complete, digest-verified RDF for the review's target version and candidate. */
  readonly snapshots?: { readonly before: readonly Quad[]; readonly after: readonly Quad[] };
}

export type PlatformGraphRole = 'model' | 'semantic' | 'views' | 'provenance';

export interface PlatformBranchSession {
  readonly branch: PlatformBranch;
  readonly assetBundle: { readonly id: string; readonly sha256: string };
  /** Present when this session exposes a read-only subset of the model's graphs. */
  readonly visibleGraphRoles?: readonly PlatformGraphRole[];
  branches(): Promise<readonly PlatformBranch[]>;
  /** A legacy source can still offer inspections by ID without listing reviews. */
  reviews?(): Promise<readonly PlatformReviewSummary[] | undefined>;
  setReviewPolicy?(current: WorkspaceReviewSettings, policy: ReviewPolicy): Promise<void>;
  review(id: string): Promise<PlatformReviewInspection>;
  publish(review: PlatformReview, mode?: 'direct'): Promise<VersionRef>;
  previewMerge(source: PlatformBranch): Promise<PlatformReviewInspection>;
  resolveMerge?(review: PlatformReview, choices: readonly PlatformResolutionChoice[]): Promise<PlatformReviewInspection>;
}

export interface OpenModel {
  /** The kernel-backed model or read-only projection, if available from this source. */
  readonly editor?: EditableModel;
  readonly readOnly?: boolean;
  readonly platform?: PlatformBranchSession;
  readonly ref: ModelRef;
  readonly label: string;
  /** The version a draft is made against. */
  readonly base: VersionRef;
  /** Metamodel IRIs; the kernel loads them from the host's asset base. */
  metamodels(): Promise<readonly string[]>;
  query(query: InventoryQuery): Promise<Page<ElementRow>>;
  facets(query: InventoryQuery): Promise<FacetCounts>;
  element(iri: string): Promise<ElementQuads>;
  submit(change: ChangeSet): Promise<SubmitResult>;
  watch?(onChange: (version: VersionRef) => void): () => void;
  close(): Promise<void>;
}

export interface ModelSource {
  readonly interfaceVersion: typeof MODEL_SOURCE_INTERFACE_VERSION;
  /** Stable, non-secret ID for durable draft recovery. */
  readonly sourceId?: string;
  importFile?(text: string, name: string): Promise<OpenModel>;
  capabilities(): Promise<SourceCapabilities>;
  listModels(): Promise<readonly ModelSummary[]>;
  /** Transfer one model session to the caller. Each successful open has its own close lifecycle. */
  open(model: ModelRef, version?: VersionRef): Promise<OpenModel>;
}

export function isModelSource(value: unknown): value is ModelSource {
  if (typeof value !== 'object' || value === null) return false;
  const source = value as Partial<ModelSource>;
  return typeof source.capabilities === 'function' && typeof source.listModels === 'function'
    && typeof source.open === 'function';
}

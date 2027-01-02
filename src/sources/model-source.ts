import type { WorkspaceMembers } from './workspace-members';
import type { WorkspaceModelRegister } from './workspace-models';
import type { WorkspaceServicePrincipals } from './workspace-service-principals';
import type { SharedReportAccess, SharedReports } from './shared-reports';
import type { ModelSearches, SearchAccess } from './model-searches';
import type { MetamodelSetAccess, MetamodelSets, PublishedSet } from './metamodel-sets';
import type { OwnAccount } from './account';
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

/** A model that the account can open, as the list behind the model's name in the top bar shows it (Req 2.7). */
export interface ModelChoice {
  /** The source's identifier of the model. The list shows it under the name, because two models can have the same name. */
  readonly id: string;
  /** The model's name, in the language of the workspace when it has one. Absent when the source does not know a name. */
  readonly label?: string;
  /** `true` for the model that this source opens. */
  readonly current?: boolean;
}

/** A workspace of the source, with the models in it that the account can open (Req 2.7). */
export interface WorkspaceModels {
  readonly id: string;
  readonly name: string;
  readonly models: readonly ModelChoice[];
}

/**
 * The signed-in account, as far as the source knows it. A hosted platform knows the account's id, the person's name
 * when the account has one, and the address when the identity provider verified one. A source that maps the account to
 * a resource of the model gives that resource's IRI.
 */
export interface SourceIdentity {
  /**
   * The resource in the model that stands for the account, for a source that knows it. When it is given, Home lists
   * the fact sheets that this resource subscribes to (Req 5.1).
   */
  readonly iri?: string;
  /** The id that the account's own reviews carry as `authorId`. Review and Home find one's own reviews by it. */
  readonly actorId?: string;
  /**
   * The name to show for the account in the top bar: the person's name. A source that gives no `address` can give an
   * e-mail address here, and Home then finds the subscriber by it, as it does by `address`.
   */
  readonly name?: string;
  /**
   * The account's e-mail address, for a hosted platform the one that the identity provider verified. If `iri` is
   * absent, Home lists the fact sheets of the subscriber with this address (Req 5.1, WD-89). The top bar shows the
   * address to the account itself and to nobody else.
   */
  readonly address?: string;
}

/** Whose drafts the browser keeps, and of which model, for a source with a signed-in account (WD-95). */
export interface DraftScope {
  /** The address of the service. Signing out deletes the account's drafts of all the models of this service. */
  readonly service: string;
  /** An id that stands for the account and says nothing about the person, so not a name or an e-mail address. */
  readonly account: string;
  /** The address of the model in the service. */
  readonly model: string;
}

export type ReviewPolicy = 'four-eyes' | 'self-publish' | 'optional';

export interface WorkspaceReviewSettings {
  readonly workspaceId: string;
  readonly policy: ReviewPolicy;
  readonly directSave: boolean;
  /** May this member change the policy. Absent: as `administer` says. */
  readonly manage?: boolean;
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
  /** May this user read and change the hosted workspace's members and their model access (Req 14.4). */
  readonly manageMembers?: boolean;
  /** May this user read and change the hosted workspace's service principals and their keys (Req 14.8). */
  readonly manageServicePrincipals?: boolean;
  /** Present when this user reads the hosted model's shared report definitions: what else it may do (Req 12.15). */
  readonly sharedReports?: SharedReportAccess;
  /**
   * What the account may do with the searches of the open model, beyond reading the shared ones. Present when the
   * source keeps searches for the model and the account reads them (Req 6.7).
   */
  readonly searches?: SearchAccess;
  /** Present when the hosted workspace lists the metamodel sets it published: what else this user may do (Req 14.5). */
  readonly metamodelSets?: MetamodelSetAccess;
  /** The open model's `history()` lists what each version changed in an element (Req 7.7). */
  readonly history: boolean;
  readonly comments: boolean;
  readonly todos: boolean;
  readonly resources: boolean;
  /** Inventory queries run at the source, paged. */
  readonly serverQuery: boolean;
  /** watch() reports other people's changes. */
  readonly live: boolean;
  /** Who is signed in: the name and the address in the top bar, one's own reviews, and subscriptions on Home. */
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
  /** Its identifier: its dcterms:identifier, else its skos:notation, as a model converted earlier holds it. */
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

/**
 * What one version changed in one concept, as History lists it (Req 7.7). It names what changed, not the values:
 * those are in the version and the one before it.
 */
export interface HistoryChange {
  /** The concept that changed: the element itself, or a relationship with an end at it. */
  readonly subject: string;
  readonly kind: 'model' | 'element' | 'relationship' | 'view' | 'folder' | 'other';
  readonly status: 'added' | 'changed' | 'removed';
  /** For a changed concept: the properties whose values changed. */
  readonly properties?: readonly string[];
  /** For a relationship: its types. */
  readonly types?: readonly string[];
  /** For a relationship: its source, in the later of the two versions that has the relationship. */
  readonly source?: string;
  /** For a relationship: its target, in the later of the two versions that has the relationship. */
  readonly target?: string;
}

/** One version in an element's History (Req 7.7). */
export interface HistoryEntry {
  readonly id: string;
  /** The version's parents: none for the model's first version, two for a merge. */
  readonly parents: readonly string[];
  /** When the version was published, as an ISO 8601 date and time. */
  readonly publishedAt?: string;
  /** The id of the account that published the version, as reviews name their authors. */
  readonly publishedBy?: string;
  /** Where the change came from, as its review says: `workspace`, `la-gram`, `merge`, `import` or `agent`. */
  readonly origin?: string;
  /** Who proposed the change, as its review says. */
  readonly authorId?: string;
  /** The name of whoever proposed the change: a person's name, or a program's (PD-23). Absent for a person without a name. */
  readonly authorName?: string;
  readonly message?: string;
  /** When the change was proposed, as an ISO 8601 date and time. */
  readonly createdAt?: string;
  /** The review the version was published from. Present only when the account may open that review. */
  readonly review?: string;
  /**
   * What the version changed in the element and in the relationships with an end at it. Absent for the model's
   * first version, which already held the element, and for a version whose changes were not recorded.
   */
  readonly changes?: readonly HistoryChange[];
  /** `false` when the source did not record what the version changed. */
  readonly recorded?: false;
}

/** A page of an element's History, newest first (Req 7.7). */
export interface HistoryPage {
  readonly versions: readonly HistoryEntry[];
  /** Present when the History may go on: pass it as `before` to read the next, older page. */
  readonly next?: string;
  /**
   * True when the page passed versions whose changes were not recorded. Such a version is not listed, and it may
   * have changed the element too.
   */
  readonly unrecorded: boolean;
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

/**
 * A finding of the platform's validation of a review's candidate, as the platform sends it: a SHACL result, or a
 * term the pinned set does not define, which has no path or shape. Every field is optional (Req 9.4, 10.3).
 */
export interface PlatformFinding {
  /** `Violation`, `Warning` or `Info`. */
  readonly severity?: string;
  readonly message?: string;
  /** What the finding is about, as the validation gives it: a resource's IRI, a blank node's id or a literal. */
  readonly focusNode?: string;
  /** The IRI of the property it is about; a path of several steps comes as the id of the blank node writing it. */
  readonly resultPath?: string;
  /** The shape it comes from, as the validation names it: an inline shape by its blank node. */
  readonly sourceShape?: string;
  /** `'true'` for a finding that does not block publication, such as a SHACL-SPARQL rule's. */
  readonly advisory?: string;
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
  /**
   * The name of whoever proposed the change: a person's name, or the name of a program's service principal (PD-23).
   * Absent for a person without a name.
   */
  readonly authorName?: string;
  readonly candidateSha256?: string;
  readonly message?: string;
  readonly conflicts?: readonly { kind: string; subject: string; graph: string; predicate?: string }[];
  readonly findings?: readonly PlatformFinding[];
  readonly resolution?: {
    readonly sourceBranchId: string;
    readonly sourceHeadVersion: string;
    readonly groups: readonly PlatformResolutionGroup[];
  };
  readonly resolvedFrom?: string;
  /** The published metamodel set this change puts the model on (Req 14.6). */
  readonly assetBundle?: { readonly id: string; readonly sha256: string };
}

export interface PlatformReviewSummary {
  readonly id: string;
  readonly branchId: string;
  readonly targetVersion: string;
  readonly authorId: string;
  /** As for `PlatformReview.authorName`. */
  readonly authorName?: string;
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

/** What the model's Git repositories hold for the open branch, read from the forge by the platform. */
export interface PlatformGitStatus {
  readonly branchId: string;
  readonly headVersion: string;
  readonly publicationRepository: string;
  readonly publicationRef: string;
  readonly publishedCommit?: string;
  /** The publication ref holds the branch head. */
  readonly delivered: boolean;
  readonly workingRepository: string;
  readonly workingRef: string;
  readonly workingCommit?: string;
  /** A delivery starts the working ref, so editors need no Git command before their first commit. */
  readonly startsWorkingRef: boolean;
  /** The model's file in both repositories. */
  readonly modelFile: string;
  /** `ahead`: the working ref holds a commit that is not reviewed yet. */
  readonly workingState: 'absent' | 'current' | 'behind' | 'ahead';
}

/** Git delivery and submission for a model with a Git binding (Req 9.10). */
export interface PlatformGit {
  readonly canDeliver: boolean;
  readonly canSubmit: boolean;
  status(): Promise<PlatformGitStatus>;
  /** Publishes the open branch head to its protected Git ref. */
  deliver(): Promise<PlatformGitStatus>;
  /** Submits the working ref's commit, as the status showed it, for review. */
  submit(status: PlatformGitStatus): Promise<PlatformReviewInspection>;
}

export interface PlatformBranchSession {
  readonly branch: PlatformBranch;
  /** Reads the name of the hosted workspace that the model belongs to. Administration shows it in its title (Req 14.9). */
  workspaceName?(): Promise<string>;
  /** Present when the signed-in member manages the workspace's members (Req 14.4). */
  readonly members?: WorkspaceMembers;
  /** Present when the signed-in member manages the workspace's service principals (Req 14.8). */
  readonly servicePrincipals?: WorkspaceServicePrincipals;
  /** The models of the hosted workspace, present when the signed-in member manages the workspace's members (Req 14.10). */
  readonly models?: WorkspaceModelRegister;
  /** The model's shared report definitions, where the platform keeps them and the session reads the whole model (Req 12.15). */
  readonly sharedReports?: SharedReports;
  /** The searches of the model, where the source keeps them and the session reads the whole model (Req 6.7). */
  readonly searches?: ModelSearches;
  /** The metamodel sets the model's workspace published, where the platform keeps them (Req 14.5). */
  readonly metamodelSets?: MetamodelSets;
  readonly assetBundle: { readonly id: string; readonly sha256: string };
  /**
   * The published set the draft of this session adopts, or the revision it moves to: its submission names it
   * (Req 14.6). `from` is the revision a move leaves, the version's own pin (PD-16).
   */
  readonly adoption?: {
    readonly id: string; readonly sha256: string;
    readonly from?: { readonly id: string; readonly sha256: string };
  };
  /**
   * Opens the head of this branch as a draft on a set the workspace published, with the set's metamodels
   * declared (Req 14.6). Present for a complete model on the bundled assets, opened at its branch head.
   */
  adoptMetamodelSet?(set: PublishedSet): Promise<OpenModel>;
  /**
   * Opens the head of this branch as a draft on another revision of the set it is on, which the workspace
   * published at the same address (Req 14.6, PD-16). The draft changes nothing but the pin, and can be
   * submitted as it is. Present for a complete model on a published set, opened at its branch head.
   */
  moveToRevision?(set: PublishedSet): Promise<OpenModel>;
  /** Present when this session exposes a read-only subset of the model's graphs. */
  readonly visibleGraphRoles?: readonly PlatformGraphRole[];
  branches(): Promise<readonly PlatformBranch[]>;
  /** Starts a branch at the open version. Present when the member can propose changes. */
  createBranch?(name: string): Promise<PlatformBranch>;
  /** Present when the model has a Git binding and the member can deliver to it or submit from it. */
  readonly git?: PlatformGit;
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
  /**
   * Reads a page of an element's History: the versions of the open branch that changed the element or a
   * relationship with an end at it, newest first (Req 7.7). `before` is the `next` of the page before; without
   * it the page starts at the branch's latest version. Used only while `capabilities()` reports `history`.
   */
  history?(element: string, before?: string): Promise<HistoryPage>;
  submit(change: ChangeSet): Promise<SubmitResult>;
  watch?(onChange: (version: VersionRef) => void): () => void;
  close(): Promise<void>;
}

export interface ModelSource {
  readonly interfaceVersion: typeof MODEL_SOURCE_INTERFACE_VERSION;
  /** Stable, non-secret ID for durable draft recovery. */
  readonly sourceId?: string;
  /**
   * Returns whose drafts the browser keeps until the account signs out (Req 9.8, WD-95). Returns `undefined` while the
   * source does not know the account. `sourceId` then says how drafts are kept, as for a source without this method.
   */
  draftScope?(): DraftScope | undefined;
  /**
   * The signed-in account's own name and settings, for a source that keeps them (Req 4.7). With it, the account's mark
   * in the top bar opens a menu with **Settings**. A source without it, such as a local file, has no such menu.
   */
  readonly account?: OwnAccount;
  importFile?(text: string, name: string): Promise<OpenModel>;
  capabilities(): Promise<SourceCapabilities>;
  /** Lists the models that this source can open itself. The session starts with the first one, or with the host's. */
  listModels(): Promise<readonly ModelSummary[]>;
  /**
   * Lists the models that the account can open, each on a page of its own (Req 2.7). The top bar calls this method each
   * time a person opens the list of models. A source without the method has no such list, and the model's name in the
   * top bar is then only a text.
   */
  modelChoices?(): Promise<readonly WorkspaceModels[]>;
  /** Transfer one model session to the caller. Each successful open has its own close lifecycle. */
  open(model: ModelRef, version?: VersionRef): Promise<OpenModel>;
}

export function isModelSource(value: unknown): value is ModelSource {
  if (typeof value !== 'object' || value === null) return false;
  const source = value as Partial<ModelSource>;
  return typeof source.capabilities === 'function' && typeof source.listModels === 'function'
    && typeof source.open === 'function';
}

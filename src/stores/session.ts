import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { toWorkspaceError, WorkspaceError } from '../errors';
import type { ModelSource, ModelSummary, ModelRef, OpenModel, SourceCapabilities, ElementRow, HistoryEntry, InventoryPropertyFilter, InventoryRelationFilter, PlatformBranch, PlatformFinding, PlatformGitStatus, PlatformGraphRole, PlatformResolutionChoice, PlatformReview, PlatformReviewInspection, PlatformReviewSummary, ReviewPolicy, VersionRef, WorkspaceModels } from '../sources/model-source';
import { isPlatformAccessLost } from '../sources/platform-source';
import { isMemberListStale, type MemberDirectory, type WorkspaceMembers } from '../sources/workspace-members';
import { accountRefusal, type Account, type AccountChange, type AccountOutcome } from '../sources/account';
import {
  isServicePrincipalListStale, type ServicePrincipalDirectory, type WorkspaceServicePrincipals,
} from '../sources/workspace-service-principals';
import {
  canRemoveSharedReport, sharedReportRefusal, type NewSharedReport, type SharedReportList, type SharedReportOutcome, type SharedReports,
} from '../sources/shared-reports';
import {
  latestRevision, setRefusal, type PublishedSet, type PublishedSetList, type SetAdoption, type SetCheck, type SetCheckRun,
  type SetDocument, type SetPublication, type StudioStart,
} from '../sources/metamodel-sets';
import {
  failedAddition, failedManagement, type ModelAddition, type ModelManagement, type NewModelAccess, type WorkspaceModelList, type WorkspaceModelRegister,
} from '../sources/workspace-models';
import type { EditableModel, EditableSnapshot } from '../model/editor-session';
import {
  NewModelError, makeEmptyModel, newModelLanguages as languagesFor, proposeNamespace, readNewModel,
  type NewModelDraft, type NewModelLanguage, type NewModelProblem,
} from '../model/new-model';
import { formChanges, formTypes, readForms, type FormChange } from '../model/revision-forms';
import type { SessionOpen, SessionSnapshot } from '@linked.archi/la-gram-session';
import { stagedEditDiff, stagedEditInput } from '../model/staged-edit';
import type { StudioHostDocument } from '@linked.archi/metamodel-studio/host';
import { studioBaseDocuments, studioEditInput, type StudioEdit } from '../model/studio-edit';
import { readCapabilityReport } from '../model/capability-report';
import { readDependencyMatrix } from '../model/dependency-matrix';
import { readInterfaceFlow } from '../model/interface-flow';
import { REPORT_ROW_LIMIT } from '../model/report-answer';
import { contactPaths, isContactFinding, mentionsContactAddress, withoutContactDetails } from '../model/contact-details';
import { reviewConceptNames } from '../model/review-presentation';
import {
  applyInventoryBulkEdit as applyBulkValues, archivedValue, inventoryBulkArchiveFields as commonBulkArchiveFields,
  inventoryBulkFields as commonBulkFields, inventoryBulkTagFields as commonBulkTagFields,
  previewInventoryBulkEdit as prepareBulkEdit,
  type InventoryBulkOperation, type InventoryBulkPreview,
} from '../model/inventory-bulk';
import type { SpreadsheetColumns, SpreadsheetPreview } from '../model/inventory-spreadsheet';
import { createViewFromPlan, describeViewDraft, reportConceptIris, viewKinds, viewPlanFor, type ViewDraft } from '../model/view-draft';
import { quadKey, type RdfDiff } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { addNestedResource, nestedField as readNestedField, removeNestedValue, setNestedValues, type NestedTrail } from '../model/nested-forms';
import type { SparqlResult, ValidationReport, ValidationResult, ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { type PropertyShape, type RdfValue } from '@linked.archi/kernel/property-shapes';
import { formatInfo, parseModelText, type ModelFormat } from '@linked.archi/kernel/import-export/model-io.js';
import { snapshotOf } from '@linked.archi/kernel/model-manager/version-history.js';
import { serializeChangeSet } from '@linked.archi/kernel/model-manager/resource-edits.js';
import { assetUrl } from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import type { ElementTypeInfo } from '@linked.archi/kernel/metamodel-manager/interfaces.js';
import { conceptTypeAmong, IRI } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { buildQuery, viewpointOfAnswer, type ModelQuestion } from '@linked.archi/kernel/model-manager/questions.js';
import type { ViewKind } from '@linked.archi/kernel/model-manager/interfaces.js';
import { readElementHeader } from '../sources/element-header';
import { hasDatedLifecycleFields, readElementLifecycle } from '../sources/element-lifecycle';
import { readLifecycleRoadmap } from '../sources/lifecycle-roadmap';
import { compatiblePortfolioAxes, readPortfolio, readPortfolioProfile } from '../sources/portfolio-report';
import { readAccountSubscriptions, readElementSubscriptions } from '../sources/element-subscriptions';
import { readElementHierarchy, readElementRelations, readRelationChoices, readReparentOptions } from '../sources/element-relations';
import { relationshipGraph, mostSpecificType } from '@linked.archi/kernel/model-manager/relationship-graph.js';
import { typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { derivationDetails } from '@linked.archi/kernel/model-manager/derivations.js';
import { digest, LocalModelSource, rowsFor } from '../sources/local-source';
import { inventoryRelationTypes, matchingRelationSources } from '../sources/inventory-relations';
import { inventoryFieldOptions, inventoryFieldsByType, inventoryPropertyValueLabel, inventoryPropertyValues } from '../sources/inventory-properties';
import { inventoryLifecycleStages, matchingLifecycleElements, type InventoryLifecycleStage } from '../sources/inventory-lifecycle';
import { elementOrigins, inventoryOrigins, matchingOriginElements, type InventoryOrigin } from '../sources/inventory-origins';
import { inventoryStatuses as statusOptions, matchingStatusElements, type InventoryStatus } from '../sources/inventory-status';
import { inventoryTagGroups, matchingTaggedElements, type InventoryTagGroup } from '../sources/inventory-tags';
import { inventoryTypeCounts, inventoryTypeFacets, inventoryTypeMatcher, inventoryTypesInUse, type InventoryTypeFacetGroup } from '../sources/inventory-types';
import { canChangeSearch, SEARCH_DESCRIPTION_LENGTH, SEARCH_NAME_LENGTH, type SearchMark } from '../sources/model-searches';
import { AccountDrafts, canKeepDrafts, type KeptDraft } from './account-drafts';
import { draftStorageForSource } from './draft-storage';
import { defaultInventoryView } from './inventory-columns';
import { sameSearchSettings } from './inventory-search-definition';
import {
  browserSearches, fitsSearchText, inventorySearchRefusal, sortedSearches, sourceSearches,
  type InventorySearch, type InventorySearchChange, type InventorySearchOutcome, type InventorySearchStore, type SearchesKept,
} from './inventory-searches';
import { copyInventoryViewSettings, savedInventoryViewsForModel, type InventoryViewSettings } from './saved-inventory-views';
import { savedReportsForModel, type SavedReportScope } from './saved-reports';

export type SessionStatus='idle'|'opening'|'open'|'error';
/** The pages of an element's History read so far, from the open model they were read for (Req 7.7, WD-88). */
export interface ElementHistory {
  readonly model: OpenModel;
  readonly element: string;
  /** `loading` while a page is on its way; `error` when the last page could not be read. */
  readonly status: 'loading' | 'ready' | 'error';
  /** The versions of the pages read so far, newest first. */
  readonly versions: readonly HistoryEntry[];
  /** Where the next, older page starts. Absent once the History has been read to its end. */
  readonly next?: string;
  /** True when a page read so far passed versions that do not record what they changed. */
  readonly unrecorded: boolean;
  /** Why the last page could not be read. */
  readonly error?: string;
}
type InventorySearchesStatus = 'unavailable' | 'loading' | 'ready' | 'error';
/** The state of a search that this session opened or last saved. Changes to the open search are measured against it. */
interface OpenedSearch {
  readonly id: string;
  /** The revision of that state, for a search that a source keeps. */
  readonly revision?: string;
  readonly settings: InventoryViewSettings;
}
interface DraftTarget {
  readonly opened: OpenModel;
  readonly model: EditableModel;
  readonly revision: number;
  readonly base: string;
  readonly assets: string;
}
export const useSessionStore=defineStore('session',()=>{
  const status=ref<SessionStatus>('idle'),capabilities=shallowRef<SourceCapabilities|null>(null),models=shallowRef<readonly ModelSummary[]>([]),openModel=shallowRef<OpenModel|null>(null);
  const metamodels=shallowRef<readonly string[]>([]),elementCount=ref<number|null>(null),draftChanges=ref(0),error=shallowRef<WorkspaceError|null>(null);
  const sourceRows=shallowRef<readonly ElementRow[]>([]);
  const hosted = computed(() => openModel.value?.platform !== undefined);
  const visibleGraphRoles = computed(() => openModel.value?.platform?.visibleGraphRoles);
  const scoped = computed(() => visibleGraphRoles.value !== undefined);
  const canPublishHosted = computed(() => !scoped.value && capabilities.value?.publish === true);
  function hasGraphRole(role: PlatformGraphRole): boolean {
    return visibleGraphRoles.value?.includes(role) ?? true;
  }
  const branches = shallowRef<readonly PlatformBranch[]>([]);
  const activeBranchId = computed(() => openModel.value?.platform?.branch.id ?? '');
  const reviewsOnBranch = shallowRef<readonly PlatformReviewSummary[]>([]);
  const reviewListStatus = ref<'idle' | 'loading' | 'available' | 'unavailable' | 'error'>('idle');
  const reviewListError = ref('');
  let reviewListRequest = 0;
  // The selected element's History, as far as it has been read (Req 7.7). The source keeps the versions; the
  // session keeps the pages of one element, for the open model only.
  const elementHistory = shallowRef<ElementHistory>();
  let historyRequest = 0;
  let settingsRequest = 0;
  const reviewSettings = computed(() => capabilities.value?.reviewSettings);
  const canManageReviewPolicy = computed(() => !!reviewSettings.value && !scoped.value &&
    (reviewSettings.value.manage ?? capabilities.value?.administer === true));
  // The hosted workspace's name, for the title of Administration (Req 14.9).
  const workspaceName = ref<string>();
  let workspaceNameRequest = 0;
  // The models that the account can open, each on a page of its own (Req 2.7). The list belongs to the source and not to
  // the open model, so it can be read also while no model is open.
  const offersModelChoices = ref(false);
  const modelChoices = shallowRef<readonly WorkspaceModels[]>([]);
  const modelChoicesStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const modelChoicesError = ref('');
  let modelChoicesRequest = 0;
  // The signed-in account's own name and settings, where the source keeps them (Req 4.7, WD-96). They belong to the
  // source and not to the open model, as the list of models does. `none`: the source keeps none for this account.
  const account = shallowRef<Account>();
  const accountStatus = ref<'none' | 'loading' | 'ready' | 'error'>('none');
  const accountBusy = ref(false);
  let accountRequest = 0;
  // Whether the source keeps settings for this account. It is known once the source has answered, and stays while the
  // settings are read again, so the account's button does not come and go in the top bar.
  const offersAccount = ref(false);
  // The hosted workspace's members (Req 14.4). The list is the platform's; nothing of it is kept between sessions.
  const memberDirectory = shallowRef<MemberDirectory>();
  const memberStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const memberError = ref('');
  let memberRequest = 0;
  // The hosted workspace's models, for its administrators (Req 14.10). The list is the platform's; nothing of it is
  // kept between sessions.
  const workspaceModels = shallowRef<WorkspaceModelList>();
  const workspaceModelStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const workspaceModelError = ref('');
  const addingModel = ref(false);
  const managingModel = ref(false);
  let workspaceModelRequest = 0;
  // The hosted workspace's service principals (Req 14.8). The list is the platform's, and a key it issues is the
  // caller's to show: neither is kept here or between sessions (Req 16.2).
  const servicePrincipalDirectory = shallowRef<ServicePrincipalDirectory>();
  const servicePrincipalStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const servicePrincipalError = ref('');
  let servicePrincipalRequest = 0;
  // The hosted model's shared report definitions (Req 12.15). The list is the platform's; nothing of it is kept here.
  const sharedReports = shallowRef<SharedReportList>();
  const sharedReportStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const sharedReportBusy = ref(false);
  let sharedReportRequest = 0;
  // The metamodel sets the hosted workspace published (Req 14.5). The list is the platform's; nothing of it is kept here.
  const metamodelSets = shallowRef<PublishedSetList>();
  const metamodelSetStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const metamodelSetBusy = ref(false);
  let metamodelSetRequest = 0;
  // What the platform's kernel made of each set the last check reached, until the list is read again (Req 14.7).
  const metamodelSetChecks = shallowRef<ReadonlyMap<string, SetCheck>>(new Map());
  // The check under way: how many of the listed sets it has asked about, of how many.
  const metamodelSetChecking = shallowRef<{ readonly done: number; readonly total: number }>();
  /** Whether the open model's workspace lists its published sets to this session. */
  const listsMetamodelSets = computed(() => !!openModel.value?.platform?.metamodelSets && !!capabilities.value?.metamodelSets);
  // The session Administration has open in the Metamodel Studio's page (Req 14.2, PD-21). The studio keeps nothing
  // itself, so the session stays here while another screen, branch or version is opened, and what was made there
  // is lost with this page alone: the element says so before it is unloaded or mounted again, as it does for a draft.
  const studioEdit = shallowRef<StudioEdit>();
  const studioEditOpen = computed(() => !!studioEdit.value);
  let studioEdits = 0;
  // It ends with the listing: without it Administration has no place to continue it, or to publish from.
  watch(listsMetamodelSets, lists => { if (!lists) studioEdit.value = undefined; }, { flush: 'sync' });
  /** Whether the open model's source gives a stored set back, for its next revision to be edited (Req 14.2). */
  const readsSetDocuments = computed(() => listsMetamodelSets.value && !!openModel.value?.platform?.metamodelSets?.documents);
  /** The published set the open draft adopts, or the revision it moves to: its submission names it (Req 14.6). */
  const adoption = computed(() => openModel.value?.platform?.adoption);
  /** Whether the open model can take a set of its workspace, and the platform offers that to the account (Req 14.6). */
  const offersSetAdoption = computed(() => listsMetamodelSets.value && capabilities.value?.metamodelSets?.adopt === true &&
    !!openModel.value?.platform?.adoptMetamodelSet && canWrite.value);
  /** The published set the open version is on, as the workspace's list gives it. None on the bundled assets. */
  const pinnedSet = computed(() => {
    const id = openModel.value?.platform?.assetBundle.id;
    return id === undefined ? undefined : metamodelSets.value?.sets.find(set => set.id === id);
  });
  /**
   * The revisions the open model can move to: the others its workspace published at the address of the set it
   * is on, where the platform offers moving to the account (Req 14.6, PD-16).
   */
  const revisionsToMoveTo = computed(() => {
    const pinned = pinnedSet.value;
    if (!pinned || !listsMetamodelSets.value || capabilities.value?.metamodelSets?.adopt !== true ||
        !openModel.value?.platform?.moveToRevision || !canWrite.value) return [];
    return metamodelSets.value?.sets.filter(set => set.namespace === pinned.namespace && set.id !== pinned.id) ?? [];
  });
  /** The open draft moves the model to another revision of its set, which changes the pin and nothing else (PD-16). */
  const moving = computed(() => !!adoption.value?.from);
  // What a move changes in the forms of the model's types, for the open model and the revision it was read for:
  // read when the draft of a move opens, and when a review of one is shown (Req 14.6).
  const moveForms = shallowRef<{
    readonly model: OpenModel; readonly set: string;
    readonly status: 'loading' | 'ready' | 'unavailable'; readonly changes: readonly FormChange[];
  }>();
  const revisionFormChanges = computed(() => moveForms.value?.model === openModel.value ? moveForms.value : undefined);
  /** What the account may do with the shared list beyond reading it. Absent where the session does not read it. */
  const sharedReportAccess = computed(() => scoped.value || !openModel.value?.platform?.sharedReports
    ? undefined : capabilities.value?.sharedReports);
  const gitStatus = shallowRef<PlatformGitStatus>();
  const gitStatusState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const gitError = ref('');
  let gitRequest = 0;
  /** The open branch's Git controls, for a model with a Git binding (Req 9.10). */
  const git = computed(() => scoped.value ? undefined : openModel.value?.platform?.git);
  const canManageMembers = computed(() => capabilities.value?.manageMembers === true && !scoped.value &&
    !!openModel.value?.platform?.members);
  /** Whether Administration lists the workspace's models (Req 14.10). The list says whether the account can add one. */
  const listsWorkspaceModels = computed(() => canManageMembers.value && !!openModel.value?.platform?.models);
  const canManageServicePrincipals = computed(() => capabilities.value?.manageServicePrincipals === true && !scoped.value &&
    !!openModel.value?.platform?.servicePrincipals);
  const canSaveDirect = computed(() => canWrite.value && reviewSettings.value?.directSave === true);
  const inspectedPlatformReview = shallowRef<{
    review: PlatformReview;
    statements?: { added: readonly string[]; removed: readonly string[] };
    comparison?: ReturnType<EditableModel['compareVersions']>;
  }>();
  const platformReview = computed(() => inspectedPlatformReview.value?.review);
  const platformReviewDiff = computed(() => inspectedPlatformReview.value?.statements);
  const listedReview = computed(() => reviewsOnBranch.value.find(item => item.id === platformReview.value?.id));
  const finishedReview = computed(() => listedReview.value?.state === 'published' || listedReview.value?.state === 'stale');
  const reviewStateKnown = computed(() => !openModel.value?.platform?.reviews || reviewListStatus.value === 'unavailable'
    || (reviewListStatus.value === 'available' && !!listedReview.value));
  const submittedChange = shallowRef<{ changeSet: string; reviewId: string }>();
  const revision=ref(0),busy=ref(false),actionError=ref(''),notice=ref(''),search=ref(''),selected=ref('');
  // True from the moment sign-out starts. The host's sign-out function sends the browser to another page, so
  // while this is true the workspace does not ask again about unsaved work (Req 1.11, WD-86).
  const signingOut = ref(false);
  const selectedTypes = ref<string[]>([]);
  const relationFilters = ref<InventoryRelationFilter[]>([]);
  const propertyFilters = ref<InventoryPropertyFilter[]>([]);
  const selectedLifecycleStages = ref<string[]>([]);
  const selectedOrigins = ref<string[]>([]);
  const selectedTags = ref<string[]>([]);
  const selectedStatuses = ref<string[]>([]);
  const inventoryView = ref(defaultInventoryView());
  const findingsOnly = ref(false);
  const selectedFindingSeverities = ref<ValidationSeverity[]>([]);
  const recovery=shallowRef<EditableSnapshot>(),validation=shallowRef<ValidationReport>();
  /** The drafts of the signed-in account that earlier pages left on the open branch, the latest first (WD-95). */
  const keptDrafts = shallowRef<readonly KeptDraft[]>([]);
  /** The identifier of the kept draft that conflicts with the open version. Known after a try to recover it. */
  const conflictingDraft = ref('');
  const validationRun = shallowRef<{ model: EditableModel; revision: number; done: Promise<ValidationReport | undefined> }>();
  const bulkPreviews = new WeakMap<InventoryBulkPreview, {
    model: EditableModel; revision: number; iris: string[]; path: string; value: RdfValue; operation: InventoryBulkOperation;
  }>();
  const spreadsheetPreviews = new WeakMap<SpreadsheetPreview, {
    target: DraftTarget; diff: RdfDiff; blocked: boolean;
  }>();
  const viewDrafts = new WeakMap<ViewDraft, DraftTarget>();
  const stagedEdit = shallowRef<{ input: SessionOpen; target: DraftTarget }>();
  const stagedEditOpen = computed(() => !!stagedEdit.value);
  const editor=computed(()=>openModel.value?.editor),canWrite=computed(()=>capabilities.value?.write!=='none' && capabilities.value!==null && !openModel.value?.readOnly && !scoped.value && (editor.value?.writable??true));
  /** The open model's name as the draft has it, or an empty text while no model is open. */
  const modelLabel = computed(() => { revision.value; return openModel.value?.label ?? ''; });
  const canRenameModel = computed(() => canWrite.value && editor.value?.canRenameModel === true);
  const canSaveInventoryCatalog = computed(() => !!editor.value && canWrite.value);
  // The searches of Inventory for the open model, in the order of their list (Req 6.7, WD-97).
  const inventorySearches = shallowRef<readonly InventorySearch[]>([]);
  const inventorySearchesStatus = ref<InventorySearchesStatus>('unavailable');
  /** Who keeps the searches of the open model: this browser, this page until it is closed, or the source. */
  const inventorySearchesKept = ref<SearchesKept>('page');
  const inventorySearchesBusy = ref(false);
  // The open search, in the state that this session opened or last saved. "Modified" and a save are measured
  // against this state and not against the latest one in the list. A save on top of a change that somebody else
  // made in the meantime is then refused by the source, and not made without a word (WD-97).
  const openedSearch = shallowRef<OpenedSearch>();
  /**
   * The search that Inventory shows, as the list has it.
   * - `modified`: the filters or the columns on the screen differ from the state of the search that this session
   *   opened or last saved.
   * - `outdated`: the list has a later state of the search than the one that this session opened, because somebody
   *   changed the search since. Inventory still shows the earlier state.
   */
  const activeInventorySearch = computed(() => {
    const opened = openedSearch.value;
    const listed = opened && inventorySearches.value.find(item => item.id === opened.id);
    return opened && listed ? {
      ...listed, modified: !sameSearchSettings(inventoryViewSettings(), opened.settings),
      outdated: listed.revision !== opened.revision,
    } : undefined;
  });
  const savedReportScope = shallowRef<SavedReportScope>();
  const validating = computed(() => !!editor.value && validationRun.value?.model === editor.value);
  const contents=computed(()=>{revision.value;return editor.value?.contents();});
  const allRows = computed(() => {
    revision.value;
    return editor.value ? rowsFor(editor.value, {}) : sourceRows.value;
  });
  const inventoryTotal = computed(() => allRows.value.length);
  function findRows(query: string): readonly ElementRow[] {
    const text = query.trim().toLocaleLowerCase();
    if (!text) return allRows.value;
    if (editor.value) {
      revision.value;
      return rowsFor(editor.value, { text });
    }
    return sourceRows.value.filter(row => [row.label, row.iri, row.notation].some(value => value?.toLocaleLowerCase().includes(text)));
  }
  const findingsByElement = computed(() => {
    const byElement = new Map<string, Set<ValidationSeverity>>();
    for (const { focusNode, severity } of validation.value?.results ?? []) {
      const severities = byElement.get(focusNode.value) ?? new Set<ValidationSeverity>();
      severities.add(severity);
      byElement.set(focusNode.value, severities);
    }
    return byElement;
  });
  const relationTypes = computed(() => {
    revision.value;
    return editor.value ? inventoryRelationTypes(editor.value) : [];
  });
  const textRelationPropertyRows = computed(() => {
    const model = editor.value;
    if (model && (relationFilters.value.length || propertyFilters.value.length)) {
      revision.value;
      return rowsFor(model, { text: search.value.trim(), relations: relationFilters.value, properties: propertyFilters.value });
    }
    return findRows(search.value);
  });
  const findingsRows = computed(() => {
    if (!findingsOnly.value) return textRelationPropertyRows.value;
    const selectedSeverities = selectedFindingSeverities.value;
    const findings = findingsByElement.value;
    return textRelationPropertyRows.value.filter(row => {
      const severities = findings.get(row.iri);
      return severities && (!selectedSeverities.length || selectedSeverities.some(severity => severities.has(severity)));
    });
  });
  const lifecycleMatches = computed(() => {
    revision.value;
    if (!selectedLifecycleStages.value.length) return undefined;
    return editor.value ? matchingLifecycleElements(editor.value, selectedLifecycleStages.value) : new Set<string>();
  });
  const originMatches = computed(() => {
    revision.value;
    if (!selectedOrigins.value.length) return undefined;
    return editor.value ? matchingOriginElements(editor.value, selectedOrigins.value) : new Set<string>();
  });
  const tagMatches = computed(() => {
    revision.value;
    if (!selectedTags.value.length) return undefined;
    return editor.value ? matchingTaggedElements(editor.value, selectedTags.value) : new Set<string>();
  });
  const statusMatches = computed(() => {
    revision.value;
    if (!selectedStatuses.value.length) return undefined;
    return editor.value ? matchingStatusElements(editor.value, selectedStatuses.value) : new Set<string>();
  });
  function filterFacetRows(result: readonly ElementRow[], ...matches: (ReadonlySet<string> | undefined)[]) {
    const active = matches.filter(set => set !== undefined);
    return active.length ? result.filter(row => active.every(set => set.has(row.iri))) : result;
  }
  const searchRows = computed(() => filterFacetRows(
    findingsRows.value, lifecycleMatches.value, originMatches.value, tagMatches.value, statusMatches.value,
  ));
  function filterInventoryTypes(result: readonly ElementRow[]) {
    const types = selectedTypes.value;
    return types.length ? result.filter(inventoryTypeMatcher(editor.value, types)) : result;
  }
  const rows = computed(() => filterInventoryTypes(searchRows.value));
  const lifecycleStages = computed<InventoryLifecycleStage[]>(() => {
    const model = editor.value;
    const scope = filterFacetRows(findingsRows.value, originMatches.value, tagMatches.value, statusMatches.value);
    return model ? inventoryLifecycleStages(model, filterInventoryTypes(scope), selectedLifecycleStages.value)
      : selectedLifecycleStages.value.map(iri => ({ iri, label: iri, count: 0 }));
  });
  const inventorySources = computed<InventoryOrigin[]>(() => {
    const model = editor.value;
    const scope = filterFacetRows(findingsRows.value, lifecycleMatches.value, tagMatches.value, statusMatches.value);
    return model ? inventoryOrigins(model, filterInventoryTypes(scope), selectedOrigins.value)
      : selectedOrigins.value.map(iri => ({ iri, label: iri, count: 0 }));
  });
  const tagGroups = computed<InventoryTagGroup[]>(() => {
    const model = editor.value;
    const scope = filterFacetRows(findingsRows.value, lifecycleMatches.value, originMatches.value, statusMatches.value);
    if (model) return inventoryTagGroups(model, filterInventoryTypes(scope), selectedTags.value);
    const tags = selectedTags.value.map(iri => ({ iri, label: iri, count: 0 }));
    return tags.length ? [{ iri: '', label: '', tags }] : [];
  });
  const inventoryStatuses = computed<InventoryStatus[]>(() => {
    const model = editor.value;
    const scope = filterFacetRows(findingsRows.value, lifecycleMatches.value, originMatches.value, tagMatches.value);
    return model ? statusOptions(model, filterInventoryTypes(scope), selectedStatuses.value)
      : selectedStatuses.value.map(iri => ({ iri, label: iri, count: 0 }));
  });
  const inventoryFindingSeverities = computed(() => {
    const counts: Record<ValidationSeverity, number> = { Violation: 0, Warning: 0, Info: 0 };
    const findings = findingsByElement.value;
    // Count each severity once per element, within the other active facets (Req 6.1).
    const scope = filterFacetRows(
      textRelationPropertyRows.value, lifecycleMatches.value, originMatches.value, tagMatches.value, statusMatches.value,
    );
    for (const { iri } of filterInventoryTypes(scope)) {
      for (const severity of findings.get(iri) ?? []) counts[severity]++;
    }
    return (['Violation', 'Warning', 'Info'] as const).map(severity => ({ severity, count: counts[severity] }));
  });
  function setInventoryFindings(enabled: boolean, severities: readonly ValidationSeverity[] = []) {
    findingsOnly.value = enabled;
    if (selectedFindingSeverities.value.length || severities.length) {
      selectedFindingSeverities.value = enabled ? [...severities] : [];
    }
  }
  function clearInventoryFilters() {
    search.value = '';
    selectedTypes.value = [];
    relationFilters.value = [];
    propertyFilters.value = [];
    selectedLifecycleStages.value = [];
    selectedOrigins.value = [];
    selectedTags.value = [];
    selectedStatuses.value = [];
    setInventoryFindings(false);
  }
  const inventoryColumnFieldsByType = computed(() => {
    const model = editor.value;
    return model ? inventoryFieldsByType(model, rows.value) : new Map<string, ReadonlyMap<string, PropertyShape>>();
  });
  const inventoryFields = computed(() => inventoryFieldOptions(inventoryColumnFieldsByType.value));
  const inventoryPropertyFilterRows = computed(() => filterInventoryTypes(allRows.value));
  const inventoryFilterFields = computed(() => {
    const model = editor.value;
    return model ? inventoryFieldOptions(inventoryFieldsByType(model, inventoryPropertyFilterRows.value),
      field => field.maxCount !== 0) : [];
  });
  function inventoryFilterValues(path: string) {
    const model = editor.value;
    return model ? inventoryPropertyValues(model, inventoryPropertyFilterRows.value, path) : [];
  }
  function inventoryFilterValueLabel(value: RdfValue) {
    revision.value;
    return editor.value ? inventoryPropertyValueLabel(editor.value, value) : value.value;
  }
  function inventoryValue(row: ElementRow, path: string): string {
    revision.value;
    return inventoryColumnFieldsByType.value.get(row.type)?.has(path)
      ? editor.value?.inventoryValue(row.iri, path) ?? ''
      : '';
  }
  function inventoryEditField(row: Pick<ElementRow, 'iri'>, columnId: string): PropertyShape | undefined {
    const model = editor.value;
    if (columnId === 'type' || columnId === 'iri' || !canWrite.value || !model?.canEditElement(row.iri)) return;
    const path = columnId === 'name' ? IRI.prefLabel : columnId;
    return model.fields(row.iri).find(field => field.path === path && field.shapes.length && !field.unsupported.length);
  }
  function inventoryValues(iri: string, path: string): RdfValue[] {
    revision.value;
    return editor.value?.values(iri, path) ?? [];
  }
  function inventoryBulkFields(rows: readonly Pick<ElementRow, 'iri'>[]): PropertyShape[] {
    revision.value;
    const model = editor.value;
    return model && canWrite.value ? commonBulkFields(model, rows.map(row => row.iri)) : [];
  }
  function inventoryBulkTagFields(rows: readonly Pick<ElementRow, 'iri'>[]) {
    revision.value;
    const model = editor.value;
    return model && canWrite.value ? commonBulkTagFields(model, rows.map(row => row.iri)) : [];
  }
  function inventoryBulkArchiveFields(rows: readonly Pick<ElementRow, 'iri'>[]): PropertyShape[] {
    revision.value;
    const model = editor.value;
    return model && canWrite.value ? commonBulkArchiveFields(model, rows.map(row => row.iri)) : [];
  }
  function previewInventoryBulkEdit(
    rows: readonly Pick<ElementRow, 'iri'>[], path: string, value: RdfValue, operation: InventoryBulkOperation = 'replace',
  ): InventoryBulkPreview {
    const model = editor.value;
    if (!model || !canWrite.value || busy.value) throw new Error('This model is unavailable for editing.');
    const iris = rows.map(row => row.iri);
    const preview = prepareBulkEdit(model, iris, path, value, operation);
    bulkPreviews.set(preview, { model, revision: model.dataRevision, iris, path, value: { ...value }, operation });
    return preview;
  }
  function previewInventoryArchive(rows: readonly Pick<ElementRow, 'iri'>[], path: string): InventoryBulkPreview {
    return previewInventoryBulkEdit(rows, path, archivedValue, 'archive');
  }
  const types=computed(()=>{revision.value;return editor.value?.types()??[];});
  const paletteTypes = computed(() => {
    const descriptions = new Map<string, ElementTypeInfo>();
    revision.value;
    for (const group of editor.value?.palette.elementGroups ?? []) {
      for (const type of group.elements) descriptions.set(type.iri, type);
    }
    return descriptions;
  });
  const typeLabels = computed(() => {
    const labels = new Map([...paletteTypes.value].map(([iri, type]) => [iri, type.label]));
    const content = contents.value;
    for (const element of [...(content?.elements ?? []), ...(content?.unclassified ?? [])]) {
      if (!labels.has(element.typeIri)) labels.set(element.typeIri, element.typeLabel);
    }
    return labels;
  });
  function groupPrimaryTypes(counts: ReadonlyMap<string, number>) {
    const remaining = new Set(allRows.value.map(row => row.type));
    const entry = (iri: string) => ({ iri, label: typeLabels.value.get(iri) ?? labelOf(iri), count: counts.get(iri) ?? 0 });
    const groups = (editor.value?.palette.elementGroups ?? []).map(group => ({
      label: group.category,
      types: group.elements.filter(type => remaining.delete(type.iri)).map(type => entry(type.iri)),
    })).filter(group => group.types.length);
    if (remaining.size) groups.push({ label: '', types: [...remaining].map(entry) });
    return groups;
  }
  const typeFacets = computed<InventoryTypeFacetGroup[]>(() => {
    const model = editor.value;
    if (model) return inventoryTypeFacets(model, searchRows.value);
    return groupPrimaryTypes(primaryTypeCounts(searchRows.value)).map(group => ({
      ...group, types: group.types.map(type => ({ ...type, children: [], otherParents: [] })),
    }));
  });
  function primaryTypeCounts(rows: readonly ElementRow[]) {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
    return counts;
  }
  const modelTypeGroups = computed(() => {
    const model = editor.value;
    const all = allRows.value;
    const counts = model ? inventoryTypeCounts(model, all) : primaryTypeCounts(all);
    return groupPrimaryTypes(counts).map(group => ({
      ...group, count: all.filter(inventoryTypeMatcher(model, group.types.map(type => type.iri))).length,
    }));
  });
  const selectedSourceRow = computed(() => editor.value ? undefined : sourceRows.value.find(row => row.iri === selected.value));

  function typeAppearance(iri: string) {
    const type = paletteTypes.value.get(iri);
    const symbol = type?.iconSymbol ?? type?.prefVisNotation;
    const glyph = symbol?.bundledPath ? assetUrl(symbol.bundledPath, { baseUrl: editor.value?.options.assetBase }) : symbol?.url;
    return { glyph, fillColor: type?.style?.fillColor };
  }

  function jumpResults(text: string, limit = 12) {
    if (!text.trim()) return [];
    return findRows(text).slice(0, limit).map(row => ({
      ...row, typeLabel: typeLabels.value.get(row.type) ?? labelOf(row.type), glyph: typeAppearance(row.type).glyph,
    }));
  }
  const views=computed(()=>contents.value?.views??[]);
  const elementViews = computed(() => {
    revision.value;
    if (!editor.value || !selected.value) return [];
    const membership = new Set(editor.value.views.viewsContaining(selected.value));
    return views.value.filter(view => membership.has(view.iri));
  });
  const elementSources = computed(() => {
    revision.value;
    return editor.value && selected.value ? elementOrigins(editor.value, selected.value) : [];
  });
  function elementHeader(type: string, language?: string) {
    revision.value;
    if (editor.value && selected.value && type) return readElementHeader(editor.value, selected.value, type, language);
  }
  function elementLifecycle(type: string) {
    revision.value;
    if (editor.value && selected.value && type) return readElementLifecycle(editor.value, selected.value, type);
  }
  const lifecycleRoadmapAvailable = computed(() => {
    revision.value;
    return !!editor.value && hasDatedLifecycleFields(editor.value);
  });
  const lifecycleRoadmap = computed(() => {
    revision.value;
    return lifecycleRoadmapAvailable.value && editor.value ? readLifecycleRoadmap(editor.value) : [];
  });
  const portfolioProfile = computed(() => {
    revision.value;
    return editor.value && readPortfolioProfile(editor.value);
  });
  const portfolioAxes = computed(() => portfolioProfile.value?.axes ?? []);
  function verticalPortfolioAxes(path: string) {
    const profile = portfolioProfile.value;
    return profile ? compatiblePortfolioAxes(profile, path) : [];
  }
  function portfolio(x: string, y: string) {
    const profile = portfolioProfile.value;
    return profile && editor.value ? readPortfolio(editor.value, profile, x, y) : { rows: [], omitted: 0 };
  }
  function elementSubscriptions(type: string, showContactDetails: boolean) {
    revision.value;
    if (editor.value && selected.value && type) return readElementSubscriptions(editor.value, selected.value, type, showContactDetails);
  }
  // The fact sheets the signed-in account subscribes to, for Home (Req 5.1, WD-89). Undefined when the source names
  // neither a resource nor an e-mail address for the account, or when no fact sheet's form has a field of
  // subscription records.
  const accountSubscriptions = computed(() => {
    revision.value;
    return editor.value ? readAccountSubscriptions(editor.value, capabilities.value?.identity) : undefined;
  });
  function elementRdf(showContactDetails: boolean) {
    revision.value;
    return editor.value && selected.value ? editor.value.elementRdf(selected.value, showContactDetails) : '';
  }
  const elementRelations = computed(() => {
    revision.value;
    const model = editor.value;
    return model && selected.value ? readElementRelations(model, selected.value) : [];
  });
  const elementHierarchy = computed(() => {
    revision.value;
    const model = editor.value;
    if (model && selected.value) return readElementHierarchy(model, selected.value);
  });
  const relationChoices = computed(() => {
    revision.value;
    const model = editor.value;
    if (model?.canEditElement(selected.value)) return readRelationChoices(model, selected.value);
  });
  const elementDerivation = computed(() => {
    revision.value;
    if (editor.value && selected.value) return derivationDetails(editor.value.store, selected.value);
  });
  function elementGraph(depth: number) {
    revision.value;
    const model = editor.value;
    if (!model || !selected.value) return;
    const graph = relationshipGraph(model.store, { rootIri: selected.value, depth }, {}, mostSpecificType(typeClosure(model.store)));
    return {
      nodes: graph.nodes.map(node => ({ ...node, label: model.labelOf(node.iri), typeLabel: node.typeIri && model.labelOf(node.typeIri) })),
      edges: graph.edges.map(edge => ({ ...edge, typeLabel: edge.typeIri && model.labelOf(edge.typeIri),
        label: edge.label && model.labelOf(edge.iri) })),
    };
  }
  const fields=computed(()=>{revision.value;return selected.value?editor.value?.fields(selected.value)??[]:[];});
  const elementLabel = computed(() => editor.value?.labelOf(IRI.Element));
  const fieldGroups = computed(() => {
    const groups = new Map<string, { iri: string; label: string; fields: typeof fields.value }>();
    for (const field of fields.value) {
      const iri = field.groupIri ?? '';
      const group = groups.get(iri) ?? { iri, label: field.group, fields: [] };
      group.fields.push(field);
      groups.set(iri, group);
    }
    return [...groups.values()];
  });
  const dirty=computed(()=>draftChanges.value>0),canUndo=computed(()=>{revision.value;return !!editor.value?.history.length;}),canRedo=computed(()=>{revision.value;return !!editor.value?.future.length;});
  // True when leaving the page would lose work: the draft has changes, the editing session of a view is open,
  // or an extension is open in Metamodel Studio. Such an extension exists only in this page until its
  // documents are published (PD-21).
  const unsavedWork = computed(() => dirty.value || stagedEditOpen.value || studioEditOpen.value);
  /** The open draft has something to submit: changes, or the revision it moves the model to (PD-16). */
  const submittable = computed(() => dirty.value || moving.value);
  let source:ModelSource|undefined,stopped=false,unsubscribe:(()=>void)|undefined;
  let openRequest = 0;
  let stopping: Promise<void> | undefined;
  const pending = new Set<OpenModel>();
  const closing = new WeakMap<OpenModel, Promise<void>>();
  let draftStorage: ReturnType<typeof draftStorageForSource> | undefined;
  // For a source with a signed-in account, the browser keeps the open draft here instead of in `draftStorage` (WD-95).
  let ownDrafts: AccountDrafts | undefined;
  const ownDraftId = crypto.randomUUID();
  let ownDraftFailed = false;
  // Whoever keeps the searches of the open model: the browser or the source (WD-97).
  let searchStore: InventorySearchStore | undefined;
  let searchesAtSource = false;
  let searchRequest = 0;
  // The reading of the list of searches that was started last. A reading that it replaced ends with it (WD-97).
  let searchReading: Promise<void> | undefined;
  // True from the opening of a model until Inventory is first shown for it. The search that the account chose for
  // Inventory to open with applies then, and not again (Req 6.7).
  let firstSearchDue = false;
  let key='';let assetPin='';let markStarted:()=>void=()=>undefined;const started=new Promise<void>(r=>markStarted=r);
  function fail(failure:unknown){if(!stopped){error.value=toWorkspaceError(failure,'source-failed');status.value='error';}markStarted();}
  function updateValidation(report?: ValidationReport) {
    validation.value = report;
    if (!report) setInventoryFindings(false);
  }
  function refresh(){
    revision.value++;
    if(editor.value){
      elementCount.value=contents.value?.elements.length??0;
      const changes=editor.value.changes();
      draftChanges.value=changes.added.length+changes.removed.length;
    }
    // Saving moves the draft base. The report remains current until the editor's RDF or shapes change.
    updateValidation(editor.value?.report);
  }
  let persistence=Promise.resolve();
  function recoveryKey(opened: OpenModel, pins: readonly string[], assets: string): string {
    if (opened.platform) return JSON.stringify([opened.ref.iri, opened.platform.branch.id, opened.base.id,
      opened.platform.assetBundle.sha256, pins, assets]);
    return `${opened.ref.iri}|${opened.base.id}|${pins.join(',')}|${assets}`;
  }
  function persist(){
    const opened = openModel.value;
    const model = opened?.editor;
    if (opened && model?.writable && ownDrafts) return persistOwn(opened, model, ownDrafts);
    const storage = draftStorage;
    if (!opened || !model?.writable || !key || !storage) return persistence;
    const previousKey = key;
    const nextKey = recoveryKey(opened, metamodels.value, assetPin);
    key = nextKey;
    const snapshot = model.dirty ? model.checkpoint() : null;
    // On save, retire the old checkpoint before the next edit queues another write.
    // A clean rekey leaves any draft already recorded against the new base available.
    if (!snapshot && previousKey === nextKey && recovery.value) return persistence;
    persistence = persistence.then(async () => {
      if (snapshot || previousKey === nextKey) await storage(nextKey, snapshot);
      if (previousKey !== nextKey) await storage(previousKey, null);
    }).catch(e => { actionError.value = `Draft recovery unavailable: ${String(e)}`; });
    return persistence;
  }
  /** Writes the changes of the open draft for the signed-in account, or deletes them if the draft has none (WD-95). */
  function persistOwn(opened: OpenModel, model: EditableModel, drafts: AccountDrafts): Promise<void> {
    // Sign-out has deleted the drafts of the account. An edit, or the end of the page, must not write one again.
    if (signingOut.value) return persistence;
    const branch = opened.platform!.branch.id;
    const { added, removed } = model.changes();
    const changes = added.length || removed.length
      ? { base: opened.base, metamodels: [...metamodels.value], assets: assetPin, added, removed } : undefined;
    persistence = persistence
      .then(() => changes ? drafts.save(branch, ownDraftId, changes) : drafts.remove(branch, ownDraftId))
      .then(() => { ownDraftFailed = false; }, e => {
        ownDraftFailed = true;
        actionError.value = `Draft recovery unavailable: ${String(e)}`;
      });
    return persistence;
  }
  function changed(){refresh();void persist();}
  function isCurrent(request: number): boolean {
    return !stopped && request === openRequest;
  }

  function release(opened: OpenModel): Promise<void> {
    let work = closing.get(opened);
    if (!work) {
      work = Promise.resolve().then(() => opened.close());
      closing.set(opened, work);
    }
    return work;
  }

  /**
   * Chooses who keeps the searches of a model, and reads them (WD-97). The source keeps them if it offers to and
   * says what the account may do with them. Otherwise the browser keeps them. An account that reads only a part of
   * the model has no searches. Without a model, there are none.
   *
   * `offered` is what the source offers for the model. The caller has just read it.
   */
  function setInventorySearchScope(owner?: ModelSource, opened?: OpenModel | null,
    offered: SourceCapabilities | null = capabilities.value) {
    const kept = offered?.searches ? opened?.platform?.searches : undefined;
    let store: InventorySearchStore | undefined;
    if (owner && opened && opened.platform?.visibleGraphRoles === undefined) {
      store = kept ? sourceSearches(kept) : browserSearches(savedInventoryViewsForModel(owner, opened.ref.iri));
    }
    searchStore = store;
    searchesAtSource = !!store && !!kept;
    searchRequest++;
    inventorySearches.value = [];
    openedSearch.value = undefined;
    inventorySearchesBusy.value = false;
    inventorySearchesKept.value = store?.kept ?? 'page';
    inventorySearchesStatus.value = store ? 'loading' : 'unavailable';
    if (store) void loadInventorySearches(false);
  }
  // What the account may do with the searches is read again with their list. If the source then no longer offers
  // searches, or offers them now, the list moves to whoever keeps them from then on.
  watch(() => !!capabilities.value?.searches && !!openModel.value?.platform?.searches, atSource => {
    if (searchStore && atSource !== searchesAtSource) setInventorySearchScope(source, openModel.value);
  }, { flush: 'sync' });
  /**
   * Reads the searches of the open model again (Req 6.7). The list on the screen stays until the new one is there,
   * and also if the new one cannot be read. With `access`, what the account may do with the searches is read again
   * as well, because its role may have changed since.
   *
   * Resolves when the list on the screen is at least as new as this call, or when that list could not be read. A
   * later reading replaces a reading that is on its way, so the earlier call ends with the later one. A change to
   * the searches that ends meanwhile replaces the reading too. The list is then read once more, because the answer
   * that was on its way may be from before the change (WD-97).
   */
  function loadInventorySearches(access = true): Promise<void> {
    const reading: Promise<void> = readInventorySearches(access).then(replaced => {
      if (!replaced) return undefined;
      return searchReading === reading ? loadInventorySearches(access) : searchReading;
    });
    searchReading = reading;
    return reading;
  }
  /**
   * Reads the list of searches once. Returns whether something took the place of this reading, so that its list was
   * not used: a later reading, a change to the searches, or the searches of another model.
   */
  async function readInventorySearches(access: boolean): Promise<boolean> {
    const store = searchStore;
    if (!store || stopped) return false;
    const request = ++searchRequest;
    const current = () => !stopped && searchStore === store && request === searchRequest;
    if (inventorySearchesStatus.value !== 'ready') inventorySearchesStatus.value = 'loading';
    try {
      const [list] = await Promise.all([store.list(), access && store.kept === 'source' ? refreshReviewSettings() : undefined]);
      if (current()) {
        inventorySearches.value = sortedSearches(list);
        // A search that is no longer listed was removed, or is no longer shared with the account.
        const opened = openedSearch.value;
        if (opened && !list.some(item => item.id === opened.id)) openedSearch.value = undefined;
        inventorySearchesKept.value = store.kept;
        inventorySearchesStatus.value = 'ready';
      }
    } catch {
      if (current()) inventorySearchesStatus.value = 'error';
    }
    return request !== searchRequest;
  }

  /**
   * `endsDraft`: the model replaces a draft that ends with it, the draft of an adoption (WD-76). That draft is
   * given up when the replacement is ready and not before, so that a replacement that fails leaves it open.
   * The function says, at that moment, whether the draft is still the one to give up.
   *
   * `offered` is what the source offers for the model, from a caller that has just read it and puts it on the
   * screen only after the model is open. Without it, what the session already knows of the source applies.
   */
  async function attach(opened: OpenModel, request: number, owner: ModelSource, endsDraft?: () => boolean,
    offered?: SourceCapabilities) {
    if (!isCurrent(request)) {
      if (opened !== openModel.value) await release(opened);
      return;
    }
    if (opened === openModel.value) return;

    const projection = opened.platform?.visibleGraphRoles !== undefined;
    const scope = !projection && opened.platform && canKeepDrafts() ? owner.draftScope?.() : undefined;
    const drafts = scope && new AccountDrafts(scope);
    const storage = projection || drafts ? undefined : draftStorageForSource(owner);
    pending.add(opened);
    try {
      const [pins, initial, assets, offeredBranches] = await Promise.all([
        opened.metamodels(),
        opened.editor ? undefined : opened.query({}),
        opened.editor ? digest(JSON.stringify(Object.entries(opened.editor.assetDigests).sort())) : '',
        opened.platform?.branches(),
      ]);
      if (!isCurrent(request)) return;
      const nextKey = recoveryKey(opened, pins, assets);
      const editable = opened.editor?.writable && !opened.readOnly;
      const savedDraft = storage && editable ? await storage(nextKey).catch(() => undefined) : undefined;
      const savedDrafts = drafts && editable ? await drafts.list(opened.platform!.branch.id).catch(() => []) : [];
      if (!isCurrent(request)) return;
      const previous = openModel.value;
      if (previous?.editor?.dirty) {
        if (!endsDraft) throw new Error('Save or discard the current draft before opening another file.');
        // Edited since: the draft stays open, and the replacement is released below.
        if (!endsDraft()) return;
        // Its checkpoint goes with it: the editor's notice of the discard records the draft as ended.
        recovery.value = undefined;
        previous.editor.discard();
      }

      // Publish the candidate only after its source calls succeed. The current editor remains usable meanwhile.
      unsubscribe?.();
      pending.delete(opened);
      openModel.value = opened;
      clearReviewList();
      branches.value = offeredBranches ?? [];
      inspectedPlatformReview.value = undefined;
      if (projection) {
        submittedChange.value = undefined;
        notice.value = '';
      }
      metamodels.value = pins;
      sourceRows.value = initial?.items ?? [];
      elementCount.value = initial?.total ?? null;
      selected.value = '';
      clearInventoryFilters();
      inventoryView.value = defaultInventoryView();
      setInventorySearchScope(owner, opened, offered ?? capabilities.value);
      firstSearchDue = true;
      savedReportScope.value = opened.editor && !projection
        ? { assets, reports: savedReportsForModel(owner, opened.ref.iri) }
        : undefined;
      assetPin = assets;
      key = nextKey;
      draftStorage = storage;
      ownDrafts = drafts;
      recovery.value = savedDraft;
      // The draft of this page is never offered. It has ended if another model opens in its place.
      keptDrafts.value = savedDrafts.filter(draft => draft.id !== ownDraftId);
      conflictingDraft.value = '';
      unsubscribe = opened.editor?.subscribe(changed);
      refresh();
      if (previous) await release(previous);
    } finally {
      if (pending.delete(opened)) await release(opened);
    }
  }

  async function start(given: ModelSource, wanted: {model?:string; version?:string} = {}) {
    if (stopped) return;
    const request = ++openRequest;
    source = given;
    clearModelChoices();
    offersModelChoices.value = given.modelChoices !== undefined;
    status.value = 'opening';
    try {
      // The account's settings are read before the model opens, because they say how the screens write dates
      // (Req 4.7). The read does not reject, so a source that cannot answer it still opens its model.
      const [offered] = await Promise.all([given.capabilities(), loadAccount(true)]);
      if (!isCurrent(request)) return;
      const version = wanted.version ? { id: wanted.version } : undefined;
      let available: readonly ModelSummary[];
      if (given instanceof LocalModelSource) {
        const { opened, summary } = await given.openCurrent(wanted.model ? { iri: wanted.model } : undefined, version);
        await attach(opened, request, given, undefined, offered);
        available = [summary];
      } else {
        available = await given.listModels();
        if (!isCurrent(request)) return;
        const summary = wanted.model ? available.find(model => model.ref.iri === wanted.model) : available[0];
        if (wanted.model && !summary) throw new WorkspaceError('source-failed', `The source has no model ${wanted.model}.`);
        if (summary) await attach(await given.open(summary.ref, version), request, given, undefined, offered);
      }
      if (!isCurrent(request)) return;
      capabilities.value = offered;
      models.value = available;
      status.value = 'open';
    } catch (error) {
      if (isCurrent(request)) fail(error);
    } finally {
      if (isCurrent(request)) markStarted();
    }
  }

  async function act(fn:()=>unknown|Promise<unknown>){actionError.value='';busy.value=true;try{await fn();}catch(e){actionError.value=e instanceof Error?e.message:String(e);}finally{busy.value=false;}}
  /**
   * Signs the person out by calling `hostSignOut`, the host's sign-out function (Req 1.11, WD-86).
   *
   * Waits first until the draft has been saved for recovery. The host's function sends the browser to another
   * page, and a write that is still in progress then would be lost. The drafts that the browser keeps for a
   * signed-in account are deleted instead, because other people may use the same browser (WD-95).
   *
   * Returns `true` if the host's function completed. `signingOut` then stays `true`, because the browser is
   * leaving the page. Returns `false` if sign-out was already in progress, or if the host's function threw or
   * rejected. After such a failure the store shows `failed` as its error message, the drafts are kept as before,
   * and sign-out can be tried again.
   */
  async function signOut(hostSignOut: () => void | Promise<void>, failed: string): Promise<boolean> {
    if (signingOut.value) return false;
    actionError.value = '';
    signingOut.value = true;
    let putBack: (() => Promise<void>) | undefined;
    try {
      await persistence;
      // A browser that cannot delete the drafts must not keep the person from signing out.
      putBack = await accountDrafts()?.clear().catch(() => undefined);
      await hostSignOut();
      return true;
    } catch {
      await putBack?.().catch(() => undefined);
      signingOut.value = false;
      actionError.value = failed;
      // The draft may have been edited while signing out, when nothing was written.
      if (ownDrafts) void persist();
      return false;
    }
  }
  /** The drafts that the browser keeps for the account that is signed in to the source, on all its models. */
  function accountDrafts(): AccountDrafts | undefined {
    const scope = canKeepDrafts() ? source?.draftScope?.() : undefined;
    return scope && new AccountDrafts(scope);
  }
  /** Counts the drafts that signing out deletes. Returns 0 if the browser keeps none for a signed-in account. */
  async function countAccountDrafts(): Promise<number> {
    await persistence;
    return await accountDrafts()?.count().catch(() => 0) ?? 0;
  }
  async function importFile(file: File) {
    if (stopped || busy.value || status.value !== 'open') return;
    await act(async () => {
      if (dirty.value) throw new Error('Save or discard the current draft before opening another file.');
      const currentSource = source;
      if (!currentSource?.importFile) throw new Error('This source does not open local files.');
      const request = ++openRequest;
      const text = await file.text();
      if (!isCurrent(request)) return;
      const opened = currentSource instanceof LocalModelSource
        ? await currentSource.importFile(text, file.name, file)
        : await currentSource.importFile(text, file.name);
      await attach(opened, request, currentSource);
    });
  }
  function inventoryViewSettings() {
    return copyInventoryViewSettings({
      search: search.value, types: selectedTypes.value, relations: relationFilters.value,
      properties: propertyFilters.value,
      lifecycleStages: selectedLifecycleStages.value,
      sourceOrigins: selectedOrigins.value,
      tags: selectedTags.value,
      statuses: selectedStatuses.value,
      findingsOnly: findingsOnly.value, findingSeverities: selectedFindingSeverities.value, columns: inventoryView.value,
    });
  }
  /** Puts a search into the list on the screen, in place of the one with its identifier. */
  function listInventorySearch(listed: InventorySearch) {
    inventorySearches.value = sortedSearches([...inventorySearches.value.filter(item => item.id !== listed.id), listed]);
  }
  /** Takes a search off the list on the screen. It is then not the open one either. */
  function unlistInventorySearch(id: string) {
    inventorySearches.value = inventorySearches.value.filter(item => item.id !== id);
    if (openedSearch.value?.id === id) openedSearch.value = undefined;
  }
  /** Makes a search the open one, in the state that `listed` has. A search that cannot be read is never the open one. */
  function openAs(listed: InventorySearch) {
    openedSearch.value = listed.settings ? { id: listed.id, revision: listed.revision, settings: listed.settings } : undefined;
  }
  /**
   * What the account may do with a search where the searches are kept (Req 6.7):
   * - `add`: keep a new search of its own;
   * - `change`: save to the search, rename it and remove it;
   * - `share` and `unshare`: start and stop its sharing;
   * - `mark`: mark it as a favourite, and as the search that Inventory opens with.
   *
   * The browser keeps no marks and shares nothing. A source says what the account may do.
   */
  function inventorySearchRights(listed: Pick<InventorySearch, 'shared' | 'own'>) {
    if (inventorySearchesKept.value !== 'source') return { add: true, change: true, share: false, unshare: false, mark: false };
    const access = capabilities.value?.searches;
    const change = canChangeSearch(access, listed);
    return {
      add: access?.add === true, change, share: change && !listed.shared && access?.share === true,
      unshare: change && listed.shared, mark: access?.add === true,
    };
  }
  /**
   * Sends one change to whoever keeps the searches, applies the answer with `apply`, and says how the change ended
   * (WD-97). A refusal that has the search as it is now puts that search into the list, and `refused` gets it. After
   * another refusal which shows that the list or the account's role is not what the screen showed, both are read
   * again.
   */
  async function changeInventorySearches<Answer>(send: (store: InventorySearchStore) => Promise<Answer>,
    apply: (answer: Answer) => void, refused?: (latest: InventorySearch) => void): Promise<InventorySearchOutcome> {
    const store = searchStore;
    if (!store || inventorySearchesStatus.value !== 'ready' || inventorySearchesBusy.value) return 'failed';
    const current = () => !stopped && searchStore === store;
    inventorySearchesBusy.value = true;
    try {
      const answer = await send(store);
      if (current()) {
        // A list that was asked for before this change must not put the earlier state back on the screen.
        searchRequest++;
        apply(answer);
        inventorySearchesKept.value = store.kept;
      }
      return 'done';
    } catch (failure) {
      const { outcome, current: latest } = inventorySearchRefusal(failure);
      if (current()) {
        if (latest) {
          searchRequest++;
          listInventorySearch(latest);
          refused?.(latest);
        } else if (outcome === 'changed' || outcome === 'gone' || outcome === 'forbidden') await loadInventorySearches();
      }
      return outcome;
    } finally {
      if (current()) inventorySearchesBusy.value = false;
    }
  }
  /**
   * Keeps the filters, the columns and the sort of Inventory as a new search of the account's own, and makes it the
   * open search (Req 6.7). A source also keeps the description. The browser keeps none.
   */
  async function saveInventorySearchAs(name: string, description = ''): Promise<InventorySearchOutcome> {
    const title = name.trim();
    const about = description.trim();
    if (!fitsSearchText(title, SEARCH_NAME_LENGTH) || (about !== '' && !fitsSearchText(about, SEARCH_DESCRIPTION_LENGTH))) return 'invalid';
    const settings = inventoryViewSettings();
    return changeInventorySearches(store => store.add(title, settings, about || undefined), added => {
      listInventorySearch(added);
      openAs(added);
    });
  }
  /**
   * Saves the filters, the columns and the sort of Inventory to the open search. The search is changed in place, so
   * that its address stays (Req 6.7). The change is sent against the state of the search that this session opened.
   * If somebody else changed the search since, the source refuses, the list gets their version, and the next save
   * is measured against it.
   */
  async function saveInventorySearch(): Promise<InventorySearchOutcome> {
    const opened = openedSearch.value;
    const listed = opened && inventorySearches.value.find(item => item.id === opened.id);
    if (!opened || !listed || !inventorySearchRights(listed).change) return 'failed';
    const settings = inventoryViewSettings();
    return changeInventorySearches(store => store.change({ ...listed, revision: opened.revision }, { settings }), saved => {
      if (!saved) return unlistInventorySearch(opened.id);
      listInventorySearch(saved);
      openAs(saved);
    }, openAs);
  }
  /**
   * Renames a search, changes its description, or starts or stops its sharing (Req 6.7). What the search looks for
   * stays as it is. `description: null`, or an empty one, takes the description away.
   */
  async function changeInventorySearch(id: string, change: Omit<InventorySearchChange, 'settings'>): Promise<InventorySearchOutcome> {
    const listed = inventorySearches.value.find(item => item.id === id);
    if (!listed) return 'gone';
    const name = change.name?.trim();
    const description = change.description === undefined ? undefined : change.description?.trim() || null;
    if ((name !== undefined && !fitsSearchText(name, SEARCH_NAME_LENGTH))
        || (typeof description === 'string' && !fitsSearchText(description, SEARCH_DESCRIPTION_LENGTH))) return 'invalid';
    const wanted: Omit<InventorySearchChange, 'settings'> = {
      ...(name === undefined || name === listed.name ? {} : { name }),
      ...(description === undefined || description === (listed.description ?? null) ? {} : { description }),
      ...(change.shared === undefined || change.shared === listed.shared ? {} : { shared: change.shared }),
    };
    if (!Object.keys(wanted).length) return 'done';
    return changeInventorySearches(store => store.change(listed, wanted), changed => {
      // The account stopped the sharing of somebody else's search, which it then no longer sees.
      if (!changed) return unlistInventorySearch(id);
      listInventorySearch(changed);
      // The open search stays measured against the state that this session opened. Its revision follows only if
      // that state was the one that this change was made to.
      const opened = openedSearch.value;
      if (opened?.id === id && opened.revision === listed.revision) openedSearch.value = { ...opened, revision: changed.revision };
    });
  }
  /** Keeps a listed search as a new search of the account's own, under `name` (Req 6.7). The open search stays. */
  async function copyInventorySearch(id: string, name: string): Promise<InventorySearchOutcome> {
    const listed = inventorySearches.value.find(item => item.id === id);
    if (!listed) return 'gone';
    const { settings, description } = listed;
    if (!settings) return 'unreadable';
    const title = name.trim();
    if (!fitsSearchText(title, SEARCH_NAME_LENGTH)) return 'invalid';
    return changeInventorySearches(store => store.add(title, settings, description), listInventorySearch);
  }
  async function removeInventorySearch(id: string): Promise<InventorySearchOutcome> {
    const listed = inventorySearches.value.find(item => item.id === id);
    if (!listed) return 'gone';
    return changeInventorySearches(store => store.remove(listed), () => unlistInventorySearch(id));
  }
  /**
   * Sets or clears one of the account's own marks on a search: a favourite, or the search that Inventory opens with
   * (Req 6.7). Inventory opens with one search, so choosing one takes that mark off the search that had it.
   */
  async function markInventorySearch(id: string, mark: SearchMark, set: boolean): Promise<InventorySearchOutcome> {
    const listed = inventorySearches.value.find(item => item.id === id);
    if (!listed) return 'gone';
    return changeInventorySearches(async store => {
      if (!store.mark) throw new Error('The browser keeps no marks on a search.');
      await store.mark(listed, mark, set);
    }, () => {
      inventorySearches.value = inventorySearches.value.map(item => item.id === id ? { ...item, [mark]: set }
        : mark === 'opensFirst' && set && item.opensFirst ? { ...item, opensFirst: false } : item);
    });
  }
  /**
   * Shows a search in Inventory: its filters, its columns and its sort (Req 6.7). The model is validated first for
   * a search that filters by validation findings. Says why the search was not opened otherwise: `gone` for a search
   * that is not in the list, `unreadable` for one that this version of the workspace cannot read, and `findings` if
   * the model could not be validated.
   */
  async function openInventorySearch(id: string): Promise<InventorySearchOutcome> {
    const store = searchStore;
    if (!store || inventorySearchesBusy.value) return 'failed';
    const listed = inventorySearches.value.find(item => item.id === id);
    if (!listed) return inventorySearchesStatus.value === 'ready' ? 'gone' : 'failed';
    if (!listed.settings) return 'unreadable';
    inventorySearchesBusy.value = true;
    try {
      if (listed.settings.findingsOnly && !validation.value) {
        await validate();
        if (searchStore !== store) return 'failed';
        if (!validation.value) return 'findings';
      }
      const settings = copyInventoryViewSettings(listed.settings);
      search.value = settings.search;
      selectedTypes.value = [...settings.types];
      relationFilters.value = [...settings.relations];
      propertyFilters.value = [...(settings.properties ?? [])];
      selectedLifecycleStages.value = [...(settings.lifecycleStages ?? [])];
      selectedOrigins.value = [...(settings.sourceOrigins ?? [])];
      selectedTags.value = [...(settings.tags ?? [])];
      selectedStatuses.value = [...(settings.statuses ?? [])];
      setInventoryFindings(settings.findingsOnly, settings.findingSeverities);
      inventoryView.value = settings.columns;
      openAs(listed);
      return 'done';
    } finally {
      if (searchStore === store) inventorySearchesBusy.value = false;
    }
  }
  /**
   * Opens the search that the account chose for Inventory to open with (Req 6.7). It is opened the first time that
   * Inventory is shown for the open model and the searches are read, and never later. `plain` says that the address
   * of the screen names no search and no filter. The search is not opened if the address names one, if a search is
   * open, or if a filter or a column was changed already.
   *
   * Returns how opening ended, or `undefined` if no search was to be opened.
   */
  async function openFirstInventorySearch(plain: boolean): Promise<InventorySearchOutcome | undefined> {
    if (!firstSearchDue || inventorySearchesStatus.value !== 'ready') return;
    firstSearchDue = false;
    const first = inventorySearches.value.find(item => item.opensFirst);
    const untouched = sameSearchSettings(inventoryViewSettings(),
      { search: '', types: [], relations: [], findingsOnly: false, columns: defaultInventoryView() });
    if (!plain || !first || openedSearch.value || !untouched) return;
    return openInventorySearch(first.id);
  }
  /**
   * Closes the open search (Req 6.7). The filters and the columns of Inventory then belong to no search. With
   * `reset`, Inventory also goes back to no filters and to its own columns. Does nothing while a change to the
   * searches is on its way, because the answer to a save makes the saved search the open one.
   */
  function closeInventorySearch(reset = false) {
    if (inventorySearchesBusy.value || !openedSearch.value) return;
    openedSearch.value = undefined;
    if (!reset) return;
    clearInventoryFilters();
    inventoryView.value = defaultInventoryView();
  }
  /**
   * The favourite searches that *Jump to…* offers under the elements: those whose name has the text, or all of them
   * if there is no text (Req 4.2, 6.7). A search that this version of the workspace cannot read is left out.
   */
  function jumpSearches(text: string, limit = 8) {
    const wanted = text.trim().toLocaleLowerCase();
    return inventorySearches.value
      .filter(item => item.favourite && item.settings && (!wanted || item.name.toLocaleLowerCase().includes(wanted)))
      .slice(0, limit).map(({ id, name }) => ({ id, name }));
  }
  /**
   * The filters that no element of the open model can meet, whatever the other filters are (Req 6.7): a type, a
   * lifecycle stage, a tag, a status or a source that no element has, a relationship that the model does not have,
   * and a property that no type of the model has. A search can have such a filter if it was made for an earlier
   * state of the model.
   *
   * Each is named by its facet and its IRI, such as `type:<IRI>`. A relationship or property filter is named by its
   * place among the filters of its kind, such as `relation:0`.
   */
  const emptyInventoryFilters = computed(() => {
    revision.value;
    const model = editor.value;
    const empty = new Set<string>();
    const typesInUse = model ? inventoryTypesInUse(model) : new Set(sourceRows.value.map(row => row.type));
    for (const iri of selectedTypes.value) if (!typesInUse.has(iri)) empty.add(`type:${iri}`);
    if (!model) return empty;
    const facets = [
      ['lifecycle', selectedLifecycleStages.value, matchingLifecycleElements],
      ['source', selectedOrigins.value, matchingOriginElements],
      ['tag', selectedTags.value, matchingTaggedElements],
      ['status', selectedStatuses.value, matchingStatusElements],
    ] as const;
    for (const [facet, chosen, matching] of facets) {
      for (const iri of chosen) if (!matching(model, [iri]).size) empty.add(`${facet}:${iri}`);
    }
    relationFilters.value.forEach((filter, index) => {
      if (!matchingRelationSources(model, [filter]).size) empty.add(`relation:${index}`);
    });
    if (propertyFilters.value.length) {
      const paths = new Set(inventoryFieldOptions(inventoryFieldsByType(model, allRows.value), field => field.maxCount !== 0)
        .map(field => field.path));
      propertyFilters.value.forEach((filter, index) => { if (!paths.has(filter.path)) empty.add(`property:${index}`); });
    }
    return empty;
  });
  async function saveInventoryCatalog(name: string): Promise<boolean> {
    const model = editor.value;
    if (!model || !canSaveInventoryCatalog.value || busy.value) return false;
    let saved = false;
    await act(() => {
      model.createInventoryCatalog(name, rows.value.map(row => row.iri));
      saved = true;
    });
    return saved;
  }
  function prepareInventoryView(iris: readonly string[]): ViewDraft | undefined {
    const target = currentDraftTarget();
    if (!target || !iris.length) return;
    const plan = viewPlanFor(target.model, iris, true);
    const included = new Set(plan.elements);
    if (iris.some(iri => !included.has(iri))) throw new Error('Select editable elements to create a view.');
    const draft = describeViewDraft(target.model, plan);
    viewDrafts.set(draft, target);
    return draft;
  }
  function prepareReportView(result: SparqlResult, question: ModelQuestion, bindings: Record<string, string>): ViewDraft | undefined {
    const target = currentDraftTarget();
    if (!target) return;
    const iris = reportConceptIris(result);
    if (!iris.length) return;
    const plan = viewPlanFor(target.model, iris);
    if (!plan.elements.length) return;
    const draft = describeViewDraft(target.model, plan, viewpointOfAnswer(question, bindings));
    viewDrafts.set(draft, target);
    return draft;
  }
  async function createDraftView(draft: ViewDraft, kind: ViewKind, name: string, viewpoint: string): Promise<string | undefined> {
    if (busy.value) return;
    let iri: string | undefined;
    await act(() => {
      const target = viewDrafts.get(draft);
      if (!target || !matchesDraftTarget(target)) {
        throw new Error('The model changed. Choose the selection or run the report again.');
      }
      if (!viewKinds.includes(kind) || (viewpoint && !draft.viewpoints.some(item => item.iri === viewpoint && item.kinds.includes(kind)))) {
        throw new Error('Choose a viewpoint available for this kind of view.');
      }
      iri = createViewFromPlan(target.model, draft.members, kind, name, viewpoint || undefined);
      viewDrafts.delete(draft);
    });
    return iri;
  }
  function select(iri:string){selected.value=iri;}
  async function create(type:string,label:string){await act(()=>{if(!label.trim())throw new Error('Enter a name for the element.');selected.value=editor.value!.create(type,label);});}
  async function rename(iri:string,label:string,language?:string){await act(()=>editor.value!.rename(iri,label,language));}
  /** Renames the open model, as a change in the draft (Req 14.11). Resolves to whether the model has the name now. */
  async function renameModel(name: string): Promise<boolean> {
    if (!canRenameModel.value || busy.value) return false;
    let renamed = false;
    await act(() => { editor.value!.renameModel(name); renamed = true; });
    return renamed;
  }
  async function setValues(path: string, values: RdfValue[], trail?: NestedTrail) {
    await act(() => trail?.length
      ? setNestedValues(editor.value!, selected.value, trail, path, values)
      : editor.value!.setValues(selected.value, path, values));
  }
  async function setInventoryValues(row: Pick<ElementRow, 'iri'>, columnId: string, values: RdfValue[]): Promise<boolean> {
    const model = editor.value;
    if (!model || busy.value) return false;
    let applied = false;
    await act(() => {
      const field = inventoryEditField(row, columnId);
      if (!field) throw new Error('This cell has no supported editor.');
      model.setValues(row.iri, field.path, values);
      applied = true;
    });
    return applied;
  }
  async function applyInventoryBulkEdit(preview: InventoryBulkPreview): Promise<boolean> {
    if (busy.value) return false;
    let applied = false;
    await act(() => {
      const saved = bulkPreviews.get(preview);
      if (!saved || editor.value !== saved.model || saved.model.dataRevision !== saved.revision || !canWrite.value) {
        throw new Error('The model changed. Preview the selected rows again.');
      }
      const current = prepareBulkEdit(saved.model, saved.iris, saved.path, saved.value, saved.operation);
      if (!current.changes.length) return;
      applyBulkValues(saved.model, current, saved.operation);
      bulkPreviews.delete(preview);
      applied = true;
    });
    return applied;
  }
  function currentDraftTarget(): DraftTarget | undefined {
    const opened = openModel.value;
    const model = opened?.editor;
    if (stopped || !opened || !model || !canWrite.value) return;
    return { opened, model, revision: model.dataRevision, base: opened.base.id, assets: JSON.stringify(model.assetDigests) };
  }
  function matchesDraftTarget(target: DraftTarget): boolean {
    return !stopped && canWrite.value && openModel.value === target.opened && target.opened.base.id === target.base
      && target.model.dataRevision === target.revision && JSON.stringify(target.model.assetDigests) === target.assets;
  }
  function prepareStagedEdit(viewIri: string): SessionOpen | undefined {
    const target = currentDraftTarget();
    if (!target || busy.value || stagedEdit.value || !target.model.views.getView(viewIri)) return;
    const input = stagedEditInput(target.model, viewIri);
    stagedEdit.value = { input, target };
    return input;
  }
  function closeStagedEdit(input: SessionOpen): void {
    if (stagedEdit.value?.input === input) stagedEdit.value = undefined;
  }
  async function applyStagedEdit(input: SessionOpen, snapshot: SessionSnapshot): Promise<boolean> {
    if (busy.value) return false;
    let applied = false;
    await act(() => {
      const target = stagedEdit.value?.input === input ? stagedEdit.value.target : undefined;
      if (!target || !matchesDraftTarget(target)) {
        throw new Error('The workspace draft changed. You can download the session RDF in la-gram.');
      }
      const diff = stagedEditDiff(input, snapshot);
      if (diff.added.length || diff.removed.length) {
        // Replay the authored diff with its original provenance.
        target.model.edit('Edit in la-gram', () => target.model.store.applyDiff(diff));
      }
      closeStagedEdit(input);
      applied = true;
    });
    return applied;
  }
  function requireSpreadsheetTarget(target: DraftTarget): void {
    if (!matchesDraftTarget(target)) throw new Error('The model changed. Preview the spreadsheet again.');
  }
  async function previewSpreadsheet(file: File, columns: SpreadsheetColumns): Promise<SpreadsheetPreview | undefined> {
    const target = currentDraftTarget();
    if (!target || busy.value) return;
    const { model } = target;
    let preview: SpreadsheetPreview | undefined;
    await act(async () => {
      const [{ readInventorySpreadsheet }, { prepareSpreadsheetEdits, addedSpreadsheetFindings }] = await Promise.all([
        import('../sources/inventory-spreadsheet'), import('../model/inventory-spreadsheet'),
      ]);
      const sheet = await readInventorySpreadsheet(file);
      requireSpreadsheetTarget(target);
      const { changes, diff } = prepareSpreadsheetEdits(model, sheet, columns);
      let findings: ValidationResult[] = [];
      if (changes.length) {
        const { before, after } = await model.validateProposal(diff);
        findings = addedSpreadsheetFindings(before.results, after.results);
      }
      requireSpreadsheetTarget(target);
      preview = Object.freeze({ name: file.name, changes, findings });
      spreadsheetPreviews.set(preview, { target, diff, blocked: findings.some(finding => finding.severity === 'Violation') });
    });
    return preview;
  }
  async function applySpreadsheet(preview: SpreadsheetPreview): Promise<boolean> {
    if (busy.value) return false;
    let applied = false;
    await act(() => {
      const saved = spreadsheetPreviews.get(preview);
      if (!saved) throw new Error('Preview the spreadsheet again.');
      requireSpreadsheetTarget(saved.target);
      if (saved.blocked) throw new Error('Correct the spreadsheet findings before applying.');
      if (!saved.diff.added.length) return;
      const model = saved.target.model;
      model.edit('Import spreadsheet', () => model.store.batch(() => {
        model.store.removeQuads(saved.diff.removed);
        model.store.addQuads(saved.diff.added);
      }));
      spreadsheetPreviews.delete(preview);
      applied = true;
    });
    return applied;
  }
  async function changeType(type:string){await act(()=>editor.value!.changeType(selected.value,type));}
  function typeChangeConflicts(type: string) {
    revision.value;
    return editor.value?.typeChangeConflicts(selected.value, type) ?? [];
  }
  async function remove(iri:string){await act(()=>{editor.value!.delete(iri);selected.value='';});}
  async function relate(target:string,type:string){await act(()=>editor.value!.relate(selected.value,target,type));}
  async function relateNew(targetType: string, type: string, label: string) {
    await act(() => editor.value!.relateNewElement(selected.value, type, targetType, label));
  }
  function reparentOptions(iri: string) {
    revision.value;
    if (editor.value && iri) return readReparentOptions(editor.value, iri)?.candidates ?? [];
    return [];
  }
  async function reparent(iri: string, parent: string) {
    await act(() => {
      const model = editor.value!;
      const choices = readReparentOptions(model, iri);
      if (!choices?.candidates.some(candidate => candidate.iri === parent)) throw new Error('Choose a possible parent.');
      const { relation } = choices;
      model.reconnectRelationship(iri, relation.parentAtSource ? parent : relation.child, relation.parentAtSource ? relation.child : parent);
    });
  }
  function relationshipFields(iri: string) {
    revision.value;
    return editor.value?.relationshipFields(iri) ?? [];
  }
  async function setRelationshipValues(iri: string, path: string, values: RdfValue[]) {
    await act(() => editor.value!.setRelationshipValues(iri, path, values));
  }
  async function unrelate(iri:string){await act(()=>editor.value!.unrelate(iri));}
  function values(path: string, trail?: NestedTrail) {
    revision.value;
    return editor.value?.values(trail?.at(-1)?.childIri ?? selected.value, path) ?? [];
  }
  function propertyStatements(path: string, trail?: NestedTrail, showContactDetails = false, iri = selected.value) {
    revision.value;
    return editor.value?.propertyStatements(trail?.at(-1)?.childIri ?? iri, path, showContactDetails) ?? [];
  }
  function nestedField(path: string, trail?: NestedTrail, showContactDetails = false) {
    revision.value;
    if (editor.value) return readNestedField(editor.value, selected.value, trail ?? [], path, showContactDetails);
  }
  async function addNested(path: string, trail: NestedTrail = []) {
    await act(() => addNestedResource(editor.value!, selected.value, trail, path));
  }
  async function removeNested(path: string, iri: string, trail: NestedTrail = []) {
    await act(() => removeNestedValue(editor.value!, selected.value, trail, path, iri));
  }
  function classReferences(classIri: string) {
    return editor.value?.classReferences(classIri, contents.value?.elements) ?? [];
  }
  async function undo(){await act(()=>editor.value?.undo());}async function redo(){await act(()=>editor.value?.redo());}
  async function discard(){await act(async()=>{
    const model=openModel.value;
    if(model?.platform?.adoption){await endAdoption(model);return;}
    editor.value?.discard();recovery.value=undefined;await persist();
  });}
  /**
   * Open the branch as it is published in place of the draft of an adoption, which ends with it: the draft holds
   * the set's declaration, which the model needs while it is open on the set (Req 14.6, WD-76). The draft stays
   * open if the version cannot be opened, or if `unchanged` says that it has been edited since.
   */
  async function endAdoption(model: OpenModel, unchanged: () => boolean = () => true) {
    await reopenBranch(model.ref, unchanged);
    await persistence;
  }
  async function recover(){await act(()=>{if(recovery.value)editor.value!.recover(recovery.value);recovery.value=undefined;});}
  /**
   * What the open version means for a kept draft (WD-95):
   * - `newer`: the draft was made on an earlier version of the branch;
   * - `otherMetamodels`: the draft was made with other metamodels, for example while it adopted a set, so its
   *   statements do not belong on this version;
   * - `otherAssets`: the files of the metamodels have changed since.
   */
  function keptDraftFit(draft: KeptDraft) {
    return {
      newer: draft.base.id !== openModel.value?.base.id,
      otherMetamodels: JSON.stringify([...draft.metamodels].sort()) !== JSON.stringify([...metamodels.value].sort()),
      otherAssets: draft.assets !== assetPin,
    };
  }
  /** Puts a kept draft on the open version. A draft that conflicts with the version stays as it is (WD-95). */
  async function recoverKept(draft: KeptDraft, alreadyThere: string) {
    await act(async () => {
      const model = openModel.value;
      if (!model?.editor || keptDraftFit(draft).otherMetamodels) return;
      const base = keptDraftFit(draft).newer ? await snapshotOfVersion(model, draft.base) : undefined;
      if (stopped || openModel.value !== model) return;
      const outcome = model.editor.applyDraft(draft, base);
      if (outcome === 'conflict') {
        conflictingDraft.value = draft.id;
        return;
      }
      if (outcome === 'unchanged') notice.value = alreadyThere;
      // The changes are part of this page's draft now. The kept draft goes only after this page's draft has been
      // written, so that the browser always has one of the two.
      await persistence;
      if (!ownDraftFailed) await forgetKept(draft);
    });
  }
  async function discardKept(draft: KeptDraft) { await act(() => forgetKept(draft)); }
  async function forgetKept(draft: KeptDraft) {
    const drafts = ownDrafts, branch = openModel.value?.platform?.branch.id;
    if (!drafts || branch === undefined) return;
    await drafts.remove(branch, draft.id);
    keptDrafts.value = keptDrafts.value.filter(item => item.id !== draft.id);
  }
  /** Reads an earlier version of the open branch, as the editor has it when it opens. */
  async function snapshotOfVersion(model: OpenModel, version: VersionRef): Promise<readonly string[]> {
    const earlier = await source!.open(model.ref, version);
    try {
      if (!earlier.editor) throw new Error('The version that the draft was made on cannot be read.');
      return earlier.editor.snapshot();
    } finally {
      await earlier.close();
    }
  }
  function downloadKept(draft: KeptDraft) {
    download(serializeChangeSet({ added: [...draft.added], removed: [...draft.removed] }, `urn:uuid:${draft.id}`),
      `draft-${draft.savedAt.slice(0, 10)}.trig`, formatInfo('trig').mediaType);
  }
  function download(content:string|Blob,name:string,type='text/plain'){const url=URL.createObjectURL(new Blob([content],{type}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function downloadOriginal() {
    const original = editor.value?.originalFile;
    if (original) download(original.bytes ?? original.text, original.name, formatInfo(original.format).mediaType);
  }
  async function save(format?:ModelFormat){await act(async()=>{
    const model = openModel.value, e = editor.value;
    if (!model || !e || !canWrite.value) throw new Error('The open model is read-only.');
    const chosen=format??e.format;const text=e.serialize(chosen),id=`urn:uuid:${crypto.randomUUID()}`,trig=e.changeSet(id);
    const info = formatInfo(chosen);
    const base = model.base;
    const result=await model.submit({id,model:model.ref,base,origin:'workspace',intent:'save',trig,sha256:await digest(trig)});
    if(result.status!=='saved')throw new Error(result.status==='refused'?result.reason:'The source version changed; reload or resolve the conflict.');
    download(text,e.name.replace(/\.[^.]+$/,'')+'.'+info.extension,info.mediaType);
    notice.value='Model downloaded. Open this file in la-gram to continue editing.';await persistence;
  });}
  async function reopenBranch(ref: ModelRef, endsDraft?: () => boolean) {
    const owner = source;
    if (!owner || stopped) return;
    const request = ++openRequest;
    try {
      const offered = await owner.capabilities();
      if (!isCurrent(request)) return;
      await attach(await owner.open(ref), request, owner, endsDraft, offered);
      if (isCurrent(request)) capabilities.value = offered;
    } catch (failure) {
      if (!isCurrent(request) || !isPlatformAccessLost(failure)) throw failure;
      const previous = openModel.value;
      unsubscribe?.();
      unsubscribe = undefined;
      openModel.value = null;
      capabilities.value = null;
      branches.value = [];
      clearReviewList();
      clearModelChoices();
      inspectedPlatformReview.value = undefined;
      submittedChange.value = undefined;
      notice.value = '';
      models.value = [];
      metamodels.value = [];
      selected.value = '';
      sourceRows.value = [];
      elementCount.value = null;
      draftChanges.value = 0;
      clearInventoryFilters();
      setInventorySearchScope();
      savedReportScope.value = undefined;
      recovery.value = undefined;
      keptDrafts.value = [];
      draftStorage = undefined;
      ownDrafts = undefined;
      updateValidation();
      fail(failure);
      if (previous) await release(previous);
    }
  }
  async function switchBranch(id: string) {
    const model = openModel.value;
    if (!model?.platform || dirty.value || busy.value || stagedEditOpen.value || !branches.value.some(branch => branch.id === id)) return;
    await act(() => reopenBranch({ iri: model.ref.iri, branchId: id }));
  }
  async function refreshVersion() {
    const model = openModel.value;
    if (!model?.platform || dirty.value || busy.value || stagedEditOpen.value) return;
    await act(() => reopenBranch(model.ref));
  }
  function showPlatformReview(inspected: PlatformReviewInspection, model: OpenModel) {
    if (stopped || openModel.value !== model) return;
    const current = model.editor;
    const statements = current && inspected.added && inspected.removed ? {
      added: withoutContactDetails(current, inspected.added).map(quadKey),
      removed: withoutContactDetails(current, inspected.removed).map(quadKey),
    } : undefined;
    const comparison = current && inspected.snapshots && inspected.review.state === 'ready'
      ? current.compareVersions(snapshotOf(withoutContactDetails(current, inspected.snapshots.before)),
          snapshotOf(withoutContactDetails(current, inspected.snapshots.after)))
      : undefined;
    inspectedPlatformReview.value = { review: inspected.review, statements, comparison };
  }
  function clearReviewList() {
    gitRequest++;
    gitStatus.value = undefined;
    gitStatusState.value = 'idle';
    gitError.value = '';
    workspaceNameRequest++;
    workspaceName.value = undefined;
    memberRequest++;
    memberDirectory.value = undefined;
    memberStatus.value = 'idle';
    memberError.value = '';
    workspaceModelRequest++;
    workspaceModels.value = undefined;
    workspaceModelStatus.value = 'idle';
    workspaceModelError.value = '';
    servicePrincipalRequest++;
    servicePrincipalDirectory.value = undefined;
    servicePrincipalStatus.value = 'idle';
    servicePrincipalError.value = '';
    sharedReportRequest++;
    sharedReports.value = undefined;
    sharedReportStatus.value = 'idle';
    sharedReportBusy.value = false;
    metamodelSetRequest++;
    metamodelSets.value = undefined;
    metamodelSetStatus.value = 'idle';
    metamodelSetBusy.value = false;
    metamodelSetChecks.value = new Map();
    metamodelSetChecking.value = undefined;
    reviewListRequest++;
    reviewsOnBranch.value = [];
    reviewListError.value = '';
    reviewListStatus.value = 'idle';
    historyRequest++;
    elementHistory.value = undefined;
  }
  /** Whether the open model's source lists what each version changed in an element (Req 7.7). */
  const offersHistory = computed(() => capabilities.value?.history === true && !!openModel.value?.history);
  /**
   * Reads the first page of the selected element's History, unless it is read already for the open model or on its
   * way. With `older`, reads the page after the pages read so far, and keeps them (Req 7.7, WD-88).
   */
  async function loadElementHistory(older = false) {
    const model = openModel.value;
    const element = selected.value;
    const shown = elementHistory.value;
    const read = shown?.model === model && shown.element === element ? shown : undefined;
    if (!model?.history || !offersHistory.value || !element || read?.status === 'loading' ||
        (older ? read?.next === undefined : read?.status === 'ready')) return;
    const request = ++historyRequest;
    const kept = older ? read : undefined;
    const earlier = { versions: kept?.versions ?? [], unrecorded: kept?.unrecorded ?? false, ...(kept?.next ? { next: kept.next } : {}) };
    elementHistory.value = { model, element, status: 'loading', ...earlier };
    const current = () => !stopped && request === historyRequest && model === openModel.value;
    try {
      const page = await model.history(element, kept?.next);
      if (!current()) return;
      elementHistory.value = {
        model, element, status: 'ready', versions: [...earlier.versions, ...page.versions],
        unrecorded: earlier.unrecorded || page.unrecorded, ...(page.next === undefined ? {} : { next: page.next }),
      };
    } catch (error) {
      if (!current()) return;
      elementHistory.value = { model, element, status: 'error', ...earlier, error: error instanceof Error ? error.message : String(error) };
    }
  }
  async function refreshPlatformReviews() {
    const model = openModel.value;
    const platform = model?.platform;
    const request = ++reviewListRequest;
    if (!platform?.reviews || scoped.value) {
      reviewsOnBranch.value = [];
      reviewListStatus.value = 'unavailable';
      return;
    }
    const current = () => !stopped && model === openModel.value && request === reviewListRequest;
    reviewListStatus.value = 'loading';
    reviewListError.value = '';
    try {
      const [reviews] = await Promise.all([platform.reviews(), refreshReviewSettings()]);
      if (!current()) return;
      reviewsOnBranch.value = reviews ?? [];
      reviewListStatus.value = reviews ? 'available' : 'unavailable';
      if (reviews && platformReview.value?.branchId === platform.branch.id &&
          !reviews.some(item => item.id === platformReview.value?.id)) inspectedPlatformReview.value = undefined;
    } catch (error) {
      if (!current()) return;
      reviewsOnBranch.value = [];
      if (isPlatformAccessLost(error)) inspectedPlatformReview.value = undefined;
      reviewListStatus.value = 'error';
      reviewListError.value = error instanceof Error ? error.message : String(error);
    }
  }
  async function refreshReviewSettings() {
    const model = openModel.value;
    if (!model?.platform || !source || (!reviewSettings.value && !capabilities.value?.manageMembers &&
        !capabilities.value?.manageServicePrincipals && !capabilities.value?.sharedReports && !capabilities.value?.metamodelSets &&
        !capabilities.value?.searches)) return;
    const request = ++settingsRequest;
    const offered = await source.capabilities();
    if (!stopped && model === openModel.value && request === settingsRequest) capabilities.value = offered;
  }
  async function setReviewPolicy(policy: ReviewPolicy) {
    const platform = openModel.value?.platform;
    const current = reviewSettings.value;
    if (!platform?.setReviewPolicy || !current || current.policy === policy || !canManageReviewPolicy.value ||
        busy.value || stagedEditOpen.value) return;
    await act(async () => {
      try {
        await platform.setReviewPolicy!(current, policy);
      } finally {
        await refreshReviewSettings();
      }
    });
  }
  /**
   * Reads the name of the open model's hosted workspace (Req 14.9). A source without one, or a name that cannot be
   * read, leaves `workspaceName` as it is: the title of Administration does not need it.
   */
  async function loadWorkspaceName() {
    const model = openModel.value;
    const request = ++workspaceNameRequest;
    try {
      const name = await model?.platform?.workspaceName?.();
      if (name && !stopped && model === openModel.value && request === workspaceNameRequest) workspaceName.value = name;
    } catch { /* The title stays without the name. */ }
  }
  function clearModelChoices() {
    modelChoicesRequest++;
    modelChoices.value = [];
    modelChoicesStatus.value = 'idle';
    modelChoicesError.value = '';
  }
  /**
   * Reads the models that the account can open (Req 2.7). The earlier list goes first, because the account's access or
   * the signed-in account can have changed since it was read.
   */
  async function loadModelChoices() {
    const owner = source;
    if (stopped || !owner?.modelChoices) return;
    clearModelChoices();
    const request = modelChoicesRequest;
    const current = () => !stopped && request === modelChoicesRequest;
    modelChoicesStatus.value = 'loading';
    try {
      const choices = await owner.modelChoices();
      if (!current()) return;
      modelChoices.value = choices;
      modelChoicesStatus.value = 'ready';
    } catch (failure) {
      if (!current()) return;
      modelChoicesError.value = failure instanceof Error ? failure.message : String(failure);
      modelChoicesStatus.value = 'error';
    }
  }
  /**
   * Reads the account's own name and settings from the source (Req 4.7). With `fresh`, what an earlier source answered
   * goes first. A source that keeps none for this account says so, and the workspace then offers no settings. Does not
   * reject.
   */
  async function loadAccount(fresh = false): Promise<void> {
    const owner = source;
    const own = owner?.account;
    const request = ++accountRequest;
    if (fresh) {
      account.value = undefined;
      offersAccount.value = false;
    }
    if (stopped || !own) {
      accountStatus.value = 'none';
      offersAccount.value = false;
      return;
    }
    const current = () => !stopped && owner === source && request === accountRequest;
    accountStatus.value = 'loading';
    try {
      const read = await own.read();
      if (!current()) return;
      account.value = read;
      accountStatus.value = 'ready';
      offersAccount.value = true;
    } catch (failure) {
      if (!current()) return;
      const none = accountRefusal(failure) === 'none';
      if (none) account.value = undefined;
      accountStatus.value = none ? 'none' : 'error';
      // After any other failure the source may still keep settings, and Settings offers to read them again.
      offersAccount.value = !none;
    }
  }
  /**
   * Changes the account's name or settings against the revision on the screen, and says how the source answered
   * (Req 4.7). If the account was changed on another page since it was read, nothing is changed here. The account is
   * read again instead, so that the person sees what is there before saving over it.
   */
  async function changeAccount(change: AccountChange): Promise<AccountOutcome> {
    const owner = source;
    const own = owner?.account;
    const shown = account.value;
    if (stopped || !own || !shown || accountBusy.value || accountStatus.value !== 'ready') return 'failed';
    const current = () => !stopped && owner === source;
    accountBusy.value = true;
    try {
      const changed = await own.change(shown.revision, change);
      if (current()) {
        accountRequest++;
        account.value = changed;
        accountStatus.value = 'ready';
      }
      return 'done';
    } catch (failure) {
      const refusal = accountRefusal(failure);
      if ((refusal === 'changed' || refusal === 'none') && current()) await loadAccount();
      return refusal ?? 'failed';
    } finally {
      accountBusy.value = false;
    }
  }
  async function loadMembers() {
    const model = openModel.value;
    const members = model?.platform?.members;
    const request = ++memberRequest;
    if (!members || !canManageMembers.value) return;
    const current = () => !stopped && model === openModel.value && request === memberRequest;
    memberStatus.value = 'loading';
    memberError.value = '';
    try {
      const directory = await members.list();
      if (!current()) return;
      memberDirectory.value = directory;
      memberStatus.value = 'ready';
    } catch (error) {
      if (!current()) return;
      memberDirectory.value = undefined;
      memberStatus.value = 'error';
      memberError.value = error instanceof Error ? error.message : String(error);
      // The account's own role may be what changed.
      await refreshReviewSettings().catch(() => undefined);
    }
  }
  /** Apply one change against the list on screen. Resolves to whether the platform accepted it. */
  async function changeMembers(change: (members: WorkspaceMembers, revision: string) => Promise<MemberDirectory>): Promise<boolean> {
    const model = openModel.value;
    const members = model?.platform?.members;
    const shown = memberDirectory.value;
    if (!members || !shown || !canManageMembers.value || busy.value) return false;
    let accepted = false;
    await act(async () => {
      try {
        const directory = await change(members, shown.revision);
        accepted = true;
        if (model !== openModel.value) return;
        memberRequest++;
        memberDirectory.value = directory;
        // A change to the account's own membership changes what this session offers.
        if (directory.members.find(member => member.self)?.role !== shown.members.find(member => member.self)?.role)
          await refreshReviewSettings();
      } catch (error) {
        // Someone else changed the list: show theirs beside the refusal.
        if (isMemberListStale(error)) await loadMembers();
        throw error;
      }
    });
    return accepted;
  }
  async function loadWorkspaceModels() {
    const model = openModel.value;
    const register = model?.platform?.models;
    const request = ++workspaceModelRequest;
    if (!register || !listsWorkspaceModels.value) return;
    const current = () => !stopped && model === openModel.value && request === workspaceModelRequest;
    workspaceModelStatus.value = 'loading';
    workspaceModelError.value = '';
    try {
      const list = await register.list();
      if (!current()) return;
      workspaceModels.value = list;
      workspaceModelStatus.value = 'ready';
    } catch (error) {
      if (!current()) return;
      workspaceModels.value = undefined;
      workspaceModelStatus.value = 'error';
      workspaceModelError.value = error instanceof Error ? error.message : String(error);
      // The account's own role may be what changed.
      await refreshReviewSettings().catch(() => undefined);
    }
  }
  /** The languages that an empty model can have: the installation's, and those of the workspace's published sets. */
  const newModelLanguages = computed(() => languagesFor(metamodelSets.value));
  /**
   * The namespace that the form proposes for an empty model (Req 14.10). The platform names its public address in the
   * list of its sets. Without it, the address of this page is the installation's.
   */
  const newModelNamespace = computed(() => proposeNamespace(metamodelSets.value?.namespace ?? location.href));
  /**
   * Reads a file, or makes an empty model, for Administration to add to the workspace (Req 14.10). Nothing is sent. The
   * caller closes the draft. Returns the problem instead when the file cannot be added.
   */
  async function prepareNewModel(from: { readonly file: File } | {
    readonly label: string; readonly language: NewModelLanguage; readonly base: string;
  }): Promise<NewModelDraft | { readonly problem: NewModelProblem }> {
    const register = openModel.value?.platform?.models;
    const locale = editor.value?.locale;
    try {
      if (!register || !listsWorkspaceModels.value) throw new Error('This account does not administer this workspace.');
      const assets = (set?: PublishedSet) => register.assets(set);
      if (!('file' in from)) return await makeEmptyModel(from, { assets, locale });
      // The section of the published sets reads their list too. The file can be chosen before that list is there.
      const sets = metamodelSets.value ?? (listsMetamodelSets.value
        ? await openModel.value?.platform?.metamodelSets?.list().catch(() => undefined) : undefined);
      return await readNewModel(await from.file.text(), from.file.name, { assets, sets, locale });
    } catch (error) {
      return { problem: error instanceof NewModelError ? error.problem
        : { kind: 'unreadable', reason: error instanceof Error ? error.message : String(error) } };
    }
  }
  /**
   * Adds a model that `prepareNewModel` returned (Req 14.10, WD-93). The platform checks it and decides. The list is
   * read again unless the platform gave its reason for refusing the model, and with it the members' access.
   */
  async function addWorkspaceModel(draft: NewModelDraft, id: string, access: NewModelAccess): Promise<ModelAddition> {
    const model = openModel.value;
    const register = model?.platform?.models;
    if (!register || !listsWorkspaceModels.value || !workspaceModels.value?.add) return { outcome: 'forbidden' };
    if (addingModel.value) return { outcome: 'failed' };
    addingModel.value = true;
    let result: ModelAddition;
    try {
      const added = await register.add({ id, rdf: draft.trig, access,
        ...(draft.set ? { set: { id: draft.set.id, sha256: draft.set.sha256 } } : {}) });
      result = { outcome: added.created ? 'added' : 'present', model: added.model };
    } catch (error) {
      result = failedAddition(error);
    } finally {
      addingModel.value = false;
    }
    if (result.outcome !== 'refused' && !stopped && model === openModel.value) await loadModelSettings();
    return result;
  }
  /**
   * Reads the workspace's models again, with the members and the service principals. Access is given by model, so their
   * forms list the models too.
   */
  async function loadModelSettings() {
    await Promise.all([loadWorkspaceModels(), loadMembers(), loadServicePrincipals()]);
  }
  /**
   * Sends a request about one of the workspace's models, and returns how it ended. The lists are read again unless the
   * platform refused the request with a reason, because only then is it certain that they are still right.
   */
  async function manageModel(send: (register: WorkspaceModelRegister) => Promise<void>, done?: () => Promise<void>): Promise<ModelManagement> {
    const model = openModel.value;
    const register = model?.platform?.models;
    if (!register || !listsWorkspaceModels.value || !workspaceModels.value?.manage) return { outcome: 'forbidden' };
    if (managingModel.value) return { outcome: 'failed' };
    managingModel.value = true;
    let result: ModelManagement = { outcome: 'done' };
    try {
      try {
        await send(register);
      } catch (error) {
        result = failedManagement(error);
      }
      if (result.outcome === 'refused' || stopped || model !== openModel.value) return result;
      if (result.outcome === 'done') await done?.();
      await loadModelSettings();
      return result;
    } finally {
      managingModel.value = false;
    }
  }
  /**
   * Turns editing on for a model of the workspace (Req 14.11). The open model is opened again, because the session has
   * read what the account can do with it.
   */
  async function enableModelEditing(id: string): Promise<ModelManagement> {
    return manageModel(register => register.enableEditing(id), async () => {
      if (openModel.value?.platform?.branch.modelId === id) await refreshVersion();
    });
  }
  /**
   * Removes a model from the workspace (Req 14.11). The open model cannot be removed, because this page would be left
   * without a model, and an unsent draft would be lost.
   */
  async function removeWorkspaceModel(id: string): Promise<ModelManagement> {
    if (openModel.value?.platform?.branch.modelId === id) return { outcome: 'refused', reason: '' };
    return manageModel(register => register.remove(id));
  }
  async function loadServicePrincipals() {
    const model = openModel.value;
    const principals = model?.platform?.servicePrincipals;
    const request = ++servicePrincipalRequest;
    if (!principals || !canManageServicePrincipals.value) return;
    const current = () => !stopped && model === openModel.value && request === servicePrincipalRequest;
    servicePrincipalStatus.value = 'loading';
    servicePrincipalError.value = '';
    try {
      const directory = await principals.list();
      if (!current()) return;
      servicePrincipalDirectory.value = directory;
      servicePrincipalStatus.value = 'ready';
    } catch (error) {
      if (!current()) return;
      servicePrincipalDirectory.value = undefined;
      servicePrincipalStatus.value = 'error';
      servicePrincipalError.value = error instanceof Error ? error.message : String(error);
      // The account's own role may be what changed.
      await refreshReviewSettings().catch(() => undefined);
    }
  }
  /**
   * Apply one change against the list on screen (Req 14.8). Resolves to whether the platform accepted it. A key the
   * change issues stays with the caller, which shows it once.
   */
  async function changeServicePrincipals(
    change: (principals: WorkspaceServicePrincipals, revision: string) => Promise<ServicePrincipalDirectory>): Promise<boolean> {
    const model = openModel.value;
    const principals = model?.platform?.servicePrincipals;
    const shown = servicePrincipalDirectory.value;
    if (!principals || !shown || !canManageServicePrincipals.value || busy.value) return false;
    let accepted = false;
    await act(async () => {
      try {
        const directory = await change(principals, shown.revision);
        accepted = true;
        if (model !== openModel.value) return;
        servicePrincipalRequest++;
        servicePrincipalDirectory.value = directory;
      } catch (error) {
        // Someone else changed the list: show theirs beside the refusal, never overwrite it.
        if (isServicePrincipalListStale(error)) await loadServicePrincipals();
        throw error;
      }
    });
    return accepted;
  }
  async function loadSharedReports() {
    const model = openModel.value;
    const reports = model?.platform?.sharedReports;
    const request = ++sharedReportRequest;
    if (!reports || !sharedReportAccess.value) return;
    const current = () => !stopped && model === openModel.value && request === sharedReportRequest;
    sharedReportStatus.value = 'loading';
    try {
      // The account's role may have changed since its access was read: what the list offers follows the latest.
      const [list] = await Promise.all([reports.list(), refreshReviewSettings()]);
      if (!current()) return;
      sharedReports.value = list;
      sharedReportStatus.value = 'ready';
    } catch {
      if (!current()) return;
      sharedReports.value = undefined;
      sharedReportStatus.value = 'error';
      await refreshReviewSettings().catch(() => undefined);
    }
  }
  /**
   * Apply one change to the shared list on screen and say how the platform answered. A list that changed since
   * it was read is read again and the change repeated once: a definition is never changed in place, so adding
   * one, or removing one by its identifier, means the same whatever else was shared meanwhile (WD-72).
   */
  async function changeSharedReports(change: (reports: SharedReports, revision: string) => Promise<SharedReportList>):
    Promise<SharedReportOutcome> {
    const model = openModel.value;
    const reports = model?.platform?.sharedReports;
    const shown = sharedReports.value;
    if (!reports || !shown || !sharedReportAccess.value || sharedReportBusy.value || sharedReportStatus.value !== 'ready')
      return 'failed';
    const current = () => !stopped && model === openModel.value;
    sharedReportBusy.value = true;
    try {
      let list: SharedReportList;
      try {
        list = await change(reports, shown.revision);
      } catch (error) {
        if (sharedReportRefusal(error) !== 'changed') throw error;
        const latest = await reports.list();
        if (current()) sharedReports.value = latest;
        list = await change(reports, latest.revision);
      }
      if (current()) {
        sharedReportRequest++;
        sharedReports.value = list;
        sharedReportStatus.value = 'ready';
      }
      return 'done';
    } catch (error) {
      const refusal = sharedReportRefusal(error);
      // The list, or the account's role, is not what this session showed: read both again.
      if (refusal && refusal !== 'invalid' && current()) await loadSharedReports();
      return refusal ?? 'failed';
    } finally {
      if (current()) sharedReportBusy.value = false;
    }
  }
  async function loadMetamodelSets() {
    const model = openModel.value;
    const sets = model?.platform?.metamodelSets;
    const request = ++metamodelSetRequest;
    if (!sets || !listsMetamodelSets.value) return;
    const current = () => !stopped && model === openModel.value && request === metamodelSetRequest;
    metamodelSetStatus.value = 'loading';
    try {
      const list = await sets.list();
      if (!current()) return;
      metamodelSets.value = list;
      metamodelSetStatus.value = 'ready';
      // A check answered for the list as it was: the sets, or the kernel, may be others now.
      metamodelSetChecks.value = new Map();
      // An extension open in the studio is made for the address it was opened with: under another one, or
      // under none, its documents could not be published.
      if (studioEdit.value && studioEdit.value.input.address !== list.namespace) studioEdit.value = undefined;
    } catch {
      if (!current()) return;
      metamodelSets.value = undefined;
      metamodelSetStatus.value = 'error';
      metamodelSetChecks.value = new Map();
      // The account's own role may be what changed.
      await refreshReviewSettings().catch(() => undefined);
    }
  }
  /**
   * Check every listed set with the platform's kernel, one request at a time (Req 14.7, WD-80): the platform loads
   * each as it loads it to read a version pinned to it, and changes nothing. The run stops at the first answer that
   * is not about a set, and the sets it reached keep their answers. Where the account or the workspace is no longer
   * what the list said, the list is read again.
   */
  async function checkMetamodelSets(): Promise<SetCheckRun> {
    const model = openModel.value;
    const sets = model?.platform?.metamodelSets;
    const list = metamodelSets.value;
    if (!sets || !listsMetamodelSets.value || !list?.check) return { outcome: 'forbidden' };
    if (metamodelSetBusy.value || metamodelSetStatus.value !== 'ready' || !list.sets.length) return { outcome: 'failed' };
    const current = () => !stopped && model === openModel.value;
    metamodelSetBusy.value = true;
    metamodelSetChecks.value = new Map();
    try {
      for (const [done, set] of list.sets.entries()) {
        metamodelSetChecking.value = { done, total: list.sets.length };
        let checked: SetCheck;
        try {
          checked = await sets.check(set.id);
        } catch (error) {
          const refusal = setRefusal(error)?.outcome;
          if (!current()) return { outcome: 'failed' };
          if (refusal === 'forbidden' || refusal === 'gone') {
            metamodelSetChecking.value = undefined;
            await loadMetamodelSets();
          }
          return { outcome: refusal === 'forbidden' || refusal === 'gone' || refusal === 'unavailable' ? refusal : 'failed' };
        }
        if (!current()) return { outcome: 'failed' };
        metamodelSetChecks.value = new Map([...metamodelSetChecks.value, [set.id, checked]]);
      }
      return { outcome: 'checked' };
    } finally {
      if (current()) {
        metamodelSetChecking.value = undefined;
        metamodelSetBusy.value = false;
      }
    }
  }
  /**
   * Publish the documents of one set for the workspace (Req 14.5). The caller has shown the member that anyone
   * who has a document's address can read it. The platform decides; the list is read again unless the platform
   * gave its reason for refusing these documents.
   */
  async function publishMetamodelSet(documents: readonly SetDocument[]): Promise<SetPublication> {
    const model = openModel.value;
    const sets = model?.platform?.metamodelSets;
    if (!sets || !listsMetamodelSets.value || !metamodelSets.value?.publish) return { outcome: 'forbidden' };
    if (metamodelSetBusy.value || metamodelSetStatus.value !== 'ready' || !documents.length) return { outcome: 'failed' };
    const current = () => !stopped && model === openModel.value;
    metamodelSetBusy.value = true;
    try {
      const { set, created } = await sets.publish(documents);
      if (current()) await loadMetamodelSets();
      return { outcome: created ? 'published' : 'unchanged', set };
    } catch (error) {
      const refusal = setRefusal(error);
      // Without the platform's reason nothing says whether the set was stored: the list does.
      if (current() && refusal?.outcome !== 'refused') await loadMetamodelSets();
      return refusal ?? { outcome: 'failed' };
    } finally {
      if (current()) metamodelSetBusy.value = false;
    }
  }
  /**
   * Opens the Metamodel Studio's page (Req 14.2, PD-21) on a new extension of `base`, a metamodel of the open
   * model, or with `set` on the next revision of that set, the latest at its address, whose documents are read
   * from the platform as it keeps them. Nothing is sent, and the studio's documents are published as chosen
   * files are. One session is open at a time, for an account the list says may publish, where the platform named
   * the address of the workspace's sets.
   */
  async function startStudioEdit(base: string, set?: PublishedSet): Promise<StudioStart> {
    const model = openModel.value;
    const sets = model?.platform?.metamodelSets;
    const list = metamodelSets.value;
    const namespace = list?.namespace;
    if (!model || !sets || !listsMetamodelSets.value || !list?.publish || namespace === undefined) return { outcome: 'forbidden' };
    const language = model.editor ? studioBaseDocuments(model.editor, base) : [];
    if (studioEdit.value || metamodelSetBusy.value || metamodelSetStatus.value !== 'ready' || !language.length) return { outcome: 'failed' };
    // A revision follows the latest one the list has at its address.
    if (set && (!sets.documents || latestRevision(list, set.namespace) !== set)) return { outcome: 'failed' };
    const current = () => !stopped && model === openModel.value && list === metamodelSets.value && !studioEdit.value;
    let stored: readonly SetDocument[] | undefined;
    if (set) {
      metamodelSetBusy.value = true;
      try {
        stored = await sets.documents!(set);
      } catch (error) {
        const refusal = setRefusal(error)?.outcome;
        if (model !== openModel.value || stopped) return { outcome: 'failed' };
        // The account's role, or the workspace's list, is not what this session showed: read the list again.
        if (refusal === 'forbidden' || refusal === 'gone') {
          metamodelSetBusy.value = false;
          await loadMetamodelSets();
          return { outcome: refusal };
        }
        return refusal === 'unavailable' ? { outcome: refusal }
          : { outcome: 'failed', reason: error instanceof Error ? error.message : String(error) };
      } finally {
        if (!stopped && model === openModel.value) metamodelSetBusy.value = false;
      }
      if (!current()) return { outcome: 'failed' };
    }
    const input = studioEditInput({ ...list, namespace }, language, set && stored ? { set, documents: stored } : undefined);
    studioEdit.value = { id: ++studioEdits, input, ...(set ? { set } : {}), shown: true };
    return { outcome: 'open' };
  }
  /** Shows the studio's dialog again, as it was left. */
  function showStudioEdit(): void {
    if (studioEdit.value) studioEdit.value = { ...studioEdit.value, shown: true };
  }
  /**
   * The dialog of session `id` was closed. `changed`: the studio holds changes made since it opened. The session
   * goes on, hidden, unless there is nothing to keep: nothing made there, and no documents taken from it.
   */
  function hideStudioEdit(id: number, changed: boolean): void {
    const edit = studioEdit.value;
    if (edit?.id === id) studioEdit.value = changed || edit.files ? { ...edit, shown: false } : undefined;
  }
  /**
   * The studio of session `id` handed its documents over: they wait in Administration to be published, as chosen
   * files do (Req 14.5).
   */
  function takeStudioFiles(id: number, files: readonly StudioHostDocument[]): void {
    const edit = studioEdit.value;
    if (edit?.id === id) studioEdit.value = { ...edit, files, shown: false };
  }
  /** The session in the studio has ended: its documents were published, or it was discarded. */
  function endStudioEdit(): void {
    studioEdit.value = undefined;
  }
  /**
   * Open the head of the branch as a draft on a set of the workspace (Req 14.6, WD-76). Nothing is sent: the
   * draft declares the set's metamodels, and its submission names the set for the platform to decide.
   */
  async function adoptMetamodelSet(set: PublishedSet): Promise<SetAdoption> {
    const model = openModel.value;
    const owner = source;
    const adopt = model?.platform?.adoptMetamodelSet;
    if (!model || !owner || !adopt || !offersSetAdoption.value) return { outcome: 'forbidden' };
    // The set is one the platform listed for this workspace, and the branch has nothing unsaved or unread.
    if (!atCleanHead.value || !metamodelSets.value?.sets.includes(set)) return { outcome: 'failed' };
    return openDraftOnSet(model, owner, () => adopt.call(model.platform, set), () => ({ outcome: 'adopting' }));
  }
  /**
   * Open the head of the branch as a draft on another revision of the set it is on (Req 14.6, PD-16). Nothing is
   * sent: the draft changes the pin alone, and its submission names the revision. What the revision changes in
   * the forms of the model's types is read from both, before the version on its own revision is let go.
   */
  async function moveToRevision(set: PublishedSet): Promise<SetAdoption> {
    const model = openModel.value;
    const owner = source;
    const move = model?.platform?.moveToRevision;
    if (!model || !owner || !move || !revisionsToMoveTo.value.length) return { outcome: 'forbidden' };
    if (!atCleanHead.value || !revisionsToMoveTo.value.includes(set)) return { outcome: 'failed' };
    const types = model.editor ? formTypes(model.editor, set.namespace) : [];
    const before = model.editor ? readForms(model.editor, types) : undefined;
    return openDraftOnSet(model, owner, () => move.call(model.platform, set), draft => {
      moveForms.value = before && draft.editor
        ? { model: draft, set: set.id, status: 'ready', changes: formChanges(before, readForms(draft.editor, types)) }
        : undefined;
      return { outcome: 'moving', revision: set.revision };
    });
  }
  /**
   * What moving to `set` changes in the forms of the open model's types, for a review that moves the model to
   * it (Req 14.6, PD-16). The head of the branch opens on that revision beside the open version, is read and is
   * let go. Where the account cannot open it, the review is shown without the forms.
   */
  async function readMoveForms(set: PublishedSet) {
    const model = openModel.value;
    const move = model?.platform?.moveToRevision;
    if (!model?.editor || (moveForms.value?.model === model && moveForms.value.set === set.id)) return;
    if (!move || !revisionsToMoveTo.value.includes(set)) {
      moveForms.value = { model, set: set.id, status: 'unavailable', changes: [] };
      return;
    }
    const asked = { model, set: set.id, status: 'loading', changes: [] } as const;
    moveForms.value = asked;
    const current = () => !stopped && openModel.value === model && moveForms.value === asked;
    let other: OpenModel | undefined;
    try {
      const types = formTypes(model.editor, set.namespace);
      const before = readForms(model.editor, types);
      other = await move.call(model.platform, set);
      if (current()) moveForms.value = other.editor
        ? { model, set: set.id, status: 'ready', changes: formChanges(before, readForms(other.editor, types)) }
        : { model, set: set.id, status: 'unavailable', changes: [] };
    } catch {
      if (current()) moveForms.value = { model, set: set.id, status: 'unavailable', changes: [] };
    } finally {
      if (other) await release(other).catch(() => undefined);
    }
  }
  /** Opens a draft of the head of the branch on a set or on a revision of one, and says how that ended (Req 14.6). */
  async function openDraftOnSet(model: OpenModel, owner: ModelSource, open: () => Promise<OpenModel>,
    opened: (draft: OpenModel) => SetAdoption): Promise<SetAdoption> {
    const request = ++openRequest;
    actionError.value = '';
    busy.value = true;
    try {
      const draft = await open();
      await attach(draft, request, owner);
      return openModel.value === draft ? opened(draft) : { outcome: 'failed' };
    } catch (error) {
      const refusal = setRefusal(error)?.outcome;
      if (refusal === 'forbidden' || refusal === 'gone') {
        // The account's role, or the workspace's list, is not what this session showed: read both again.
        if (!stopped && openModel.value === model) {
          await refreshReviewSettings().catch(() => undefined);
          await loadMetamodelSets();
        }
        return { outcome: refusal };
      }
      return { outcome: 'failed', reason: error instanceof Error ? error.message : String(error) };
    } finally {
      busy.value = false;
    }
  }
  /** Share a definition, under its name, with the members who open this model (Req 12.15). */
  async function shareReport(report: NewSharedReport): Promise<SharedReportOutcome> {
    if (!sharedReportAccess.value?.add) return 'forbidden';
    return changeSharedReports(async (reports, revision) => (await reports.add(revision, report)).list);
  }
  async function removeSharedReport(id: string): Promise<SharedReportOutcome> {
    const report = sharedReports.value?.reports.find(item => item.id === id);
    if (!report) return 'gone';
    if (!canRemoveSharedReport(sharedReportAccess.value, report)) return 'forbidden';
    return changeSharedReports((reports, revision) => reports.remove(revision, id));
  }
  async function submitHosted(message?: string, direct = false) {
    const model = openModel.value;
    const current = model?.editor;
    if (!model?.platform || !current || capabilities.value?.write !== 'propose' || !canWrite.value ||
        !submittable.value || busy.value || stagedEditOpen.value || (direct && !canSaveDirect.value)) return;
    await act(async () => {
      const id = `urn:uuid:${crypto.randomUUID()}`;
      const trig = current.changeSet(id);
      const result = await model.submit({ id, model: model.ref, base: model.base, origin: 'workspace',
        intent: 'propose', trig, sha256: await digest(trig), ...(message?.trim() ? { message: message.trim() } : {}) });
      if (stopped || openModel.value !== model) return;
      if (result.status === 'conflict') throw new Error(`The branch is now at ${result.newer.id}. The draft is still open.`
        + (ownDrafts ? ' Load the page again to put it on the newer version.' : ''));
      if (result.status !== 'proposed') throw new Error(result.status === 'refused' ? result.reason : 'Proposal submission failed.');
      submittedChange.value = { changeSet: id, reviewId: result.reviewId };
      inspectedPlatformReview.value = undefined;
      notice.value = model.platform!.reviews && reviewListStatus.value !== 'unavailable'
        ? 'Changes submitted. Open Reviews on this branch to inspect them.'
        : `Review ${result.reviewId} was submitted.`;
      const inspected = await model.platform!.review(result.reviewId);
      showPlatformReview(inspected, model);
      if (stopped || openModel.value !== model) return;
      if (inspected.review.state !== 'ready') {
        if (direct) notice.value = 'The changes need attention before they can be published. Your draft is still open.';
        await refreshPlatformReviews();
        return;
      }
      if (direct && (!platformReviewDiff.value || !inspected.review.candidateSha256)) {
        await refreshPlatformReviews();
        throw new Error('The review candidate could not be verified. Your draft is still open.');
      }
      const submitted = () => current.changeSet(id) === trig;
      // What was submitted is no longer a draft. The draft of an adoption ends with the version that replaces it.
      const adopting = !!model.platform!.adoption && submitted();
      if (!adopting && submitted()) {
        current.discard();
        await persist();
      }
      // The model is on the set once the change is published. Until then the version opens as it is published,
      // with the submitted review over it (Req 14.6).
      const showOverPublished = async () => {
        await endAdoption(model, submitted);
        const reopened = openModel.value;
        if (reopened && reopened !== model) showPlatformReview(inspected, reopened);
      };
      if (direct) {
        if (stopped || openModel.value !== model) return;
        let version: VersionRef;
        try {
          version = await model.platform!.publish(inspected.review, 'direct');
        } catch (error) {
          if (stopped || openModel.value !== model) return;
          notice.value = 'Open Reviews on this branch to check the status of your submitted changes.';
          // The review waits on the branch, as after a submission for review. The refusal is what is reported.
          if (adopting) await showOverPublished().catch(() => undefined);
          await refreshPlatformReviews();
          throw error;
        }
        if (stopped || openModel.value !== model) return;
        notice.value = `Saved to branch ${model.platform!.branch.name} · ${version.id}`;
        if (adopting) await endAdoption(model, submitted);
        else if (!current.dirty) await reopenBranch(model.ref);
      } else {
        try {
          if (adopting) await showOverPublished();
        } finally {
          await refreshPlatformReviews();
        }
      }
    });
  }
  async function loadPlatformReview(id: string) {
    const model = openModel.value;
    if (!model?.platform || scoped.value || busy.value || stagedEditOpen.value) return;
    await act(async () => {
      inspectedPlatformReview.value = undefined;
      showPlatformReview(await model.platform!.review(id.trim()), model);
    });
  }
  async function previewPlatformMerge(sourceId: string) {
    const model = openModel.value;
    const platform = model?.platform;
    const sourceBranch = branches.value.find(branch => branch.id === sourceId && branch.id !== platform?.branch.id);
    if (!model || !platform || !sourceBranch || !canWrite.value || dirty.value || busy.value || stagedEditOpen.value) return;
    await act(async () => {
      inspectedPlatformReview.value = undefined;
      showPlatformReview(await platform.previewMerge(sourceBranch), model);
      if (openModel.value === model) await refreshPlatformReviews();
    });
  }
  /**
   * A branch and its Git refs move only from the current head, with no draft and no edit in progress. The
   * draft of a move to another revision is a draft although nothing in it changed (PD-16).
   */
  const atCleanHead = computed(() => {
    const model = openModel.value;
    return !!model?.platform && model.base.id === model.platform.branch.headVersion && !model.platform.adoption &&
      !dirty.value && !busy.value && !stagedEditOpen.value;
  });
  const canCreateBranch = computed(() => !!openModel.value?.platform?.createBranch && canWrite.value && !scoped.value);
  async function createBranch(name: string): Promise<boolean> {
    const model = openModel.value;
    const create = model?.platform?.createBranch;
    if (!model || !create || !canCreateBranch.value || !atCleanHead.value) return false;
    let created = false;
    await act(async () => {
      const branch = await create.call(model.platform, name);
      created = true;
      if (stopped || openModel.value !== model) return;
      await reopenBranch({ iri: model.ref.iri, branchId: branch.id });
      notice.value = `Branch ${branch.name} starts at ${branch.headVersion}.`;
    });
    return created;
  }
  async function refreshGitStatus() {
    const model = openModel.value;
    const controls = git.value;
    const request = ++gitRequest;
    if (!controls) {
      gitStatus.value = undefined;
      gitStatusState.value = 'idle';
      return;
    }
    const current = () => !stopped && model === openModel.value && request === gitRequest;
    gitStatusState.value = 'loading';
    gitError.value = '';
    try {
      const status = await controls.status();
      if (!current()) return;
      gitStatus.value = status;
      gitStatusState.value = 'ready';
    } catch (error) {
      if (!current()) return;
      gitStatus.value = undefined;
      gitStatusState.value = 'error';
      gitError.value = error instanceof Error ? error.message : String(error);
    }
  }
  async function deliverGit() {
    const model = openModel.value;
    const controls = git.value;
    if (!model || !controls?.canDeliver || !atCleanHead.value) return;
    await act(async () => {
      const request = ++gitRequest;
      try {
        const status = await controls.deliver();
        if (stopped || openModel.value !== model || request !== gitRequest) return;
        gitStatus.value = status;
        gitStatusState.value = 'ready';
        gitError.value = '';
        notice.value = `Published to Git: ${status.publicationRef.replace('refs/heads/', '')} at ${status.publishedCommit?.slice(0, 12)}.`;
      } catch (error) {
        // The forge may have moved: show what it holds now beside the failure.
        if (!stopped && openModel.value === model) void refreshGitStatus();
        throw error;
      }
    });
  }
  async function submitGitChanges() {
    const model = openModel.value;
    const controls = git.value;
    const shown = gitStatus.value;
    if (!model || !controls?.canSubmit || !shown || shown.workingState !== 'ahead' || !atCleanHead.value) return;
    await act(async () => {
      try {
        inspectedPlatformReview.value = undefined;
        showPlatformReview(await controls.submit(shown), model);
        if (stopped || openModel.value !== model) return;
        notice.value = 'Git changes submitted for review.';
        await refreshPlatformReviews();
      } finally {
        if (!stopped && openModel.value === model) void refreshGitStatus();
      }
    });
  }
  const canResolveHostedMerge = computed(() => {
    const model = openModel.value;
    const review = platformReview.value;
    return !!model?.platform?.resolveMerge && review?.state === 'conflicted' && reviewStateKnown.value && !finishedReview.value && !!review.resolution &&
      review.branchId === model.platform.branch.id && review.targetVersion === model.base.id &&
      model.base.id === model.platform.branch.headVersion && capabilities.value?.write === 'propose' &&
      canWrite.value && !dirty.value && !busy.value && !stagedEditOpen.value;
  });
  function platformResolutionOptions(showContactDetails: boolean) {
    const model = editor.value;
    const resolution = platformReview.value?.resolution;
    if (!model || !resolution || scoped.value) return;
    const visible = (lines: readonly string[]) => {
      const statements = parseModelText(lines.join('\n'), 'application/n-triples');
      const allowed = showContactDetails ? statements : withoutContactDetails(model, statements);
      return { statements: snapshotOf(allowed), hasHiddenContactDetails: allowed.length < statements.length };
    };
    try {
      return resolution.groups.map(group => ({
        id: group.id, conflictIndexes: group.conflictIndexes,
        target: visible(group.target), source: visible(group.source),
      }));
    } catch { return undefined; }
  }
  async function resolveHostedMerge(choices: readonly PlatformResolutionChoice[]) {
    const model = openModel.value;
    const platform = model?.platform;
    const resolveMerge = platform?.resolveMerge;
    const review = platformReview.value;
    if (!model || !resolveMerge || !review || !canResolveHostedMerge.value) return;
    await act(async () => {
      showPlatformReview(await resolveMerge.call(platform, review, choices), model);
      if (openModel.value === model) await refreshPlatformReviews();
    });
  }
  async function publishHosted() {
    const model = openModel.value;
    const platform = model?.platform;
    const review = platformReview.value;
    if (!model || !platform || review?.state !== 'ready' || review.branchId !== platform.branch.id ||
        !platformReviewDiff.value || !reviewStateKnown.value || finishedReview.value || !canPublishHosted.value || dirty.value || busy.value || stagedEditOpen.value) return;
    await act(async () => {
      const version = await platform.publish(review);
      if (stopped || openModel.value !== model) return;
      notice.value = `Published version ${version.id}.`;
      await reopenBranch(model.ref);
    });
  }
  async function validate(background = false) {
    const model = editor.value;
    if (!model?.writable || scoped.value) return;
    const revision = model.dataRevision;
    if (validationRun.value?.model === model && validationRun.value.revision === revision) return validationRun.value.done;
    // Review can start validation while a hosted proposal is reporting a stale base.
    if (!background) actionError.value = '';
    const done = model.validate().catch(error => {
      if (editor.value === model && (!background || !actionError.value))
        actionError.value = error instanceof Error ? error.message : String(error);
      return undefined;
    }).finally(() => {
      if (editor.value === model) updateValidation(model.report);
      if (validationRun.value?.done === done) validationRun.value = undefined;
    });
    validationRun.value = { model, revision, done };
    return done;
  }
  function downloadChanges(){if(editor.value && !scoped.value)download(editor.value.changeSet(`urn:uuid:${crypto.randomUUID()}`),'changes.trig','application/trig');}
  async function exportCsv(filename: 'inventory.csv' | 'report.csv' | 'data-quality.csv' | 'lifecycle-roadmap.csv' | 'portfolio.csv',
    table: readonly (readonly string[])[]) {
    await act(async () => {
      const { tableCsv } = await import('../sources/inventory-export');
      download(tableCsv(table), filename, 'text/csv;charset=utf-8');
    });
  }
  async function exportReportImage(name: string, format: 'svg' | 'png', render: () => string | Promise<Blob>) {
    const current = openModel.value;
    if (!current || busy.value) return;
    await act(async () => {
      const result = await render();
      if (!stopped && openModel.value === current) {
        download(result, name + '.' + format, format === 'svg' ? 'image/svg+xml;charset=utf-8' : 'image/png');
      }
    });
  }
  async function exportInventory(format: 'csv' | 'xlsx', table: readonly (readonly string[])[]) {
    if (format === 'csv') return exportCsv('inventory.csv', table);
    await act(async () => {
      const { inventoryExcel } = await import('../sources/inventory-export');
      const file = inventoryExcel(table);
      download(file, 'inventory.xlsx', file.type);
    });
  }
  function labelOf(iri:string){revision.value;return editor.value?.labelOf(iri)??iri;}
  // A type's ancestors, which name a relationship's type in History.
  const typeAncestors = computed(() => { revision.value; return editor.value && typeClosure(editor.value.store); });
  /**
   * Returns the name of a relationship's type: the most specific of `types`, as the fact sheet's relationships name
   * it. Returns `undefined` when the open model does not know any of them as a relationship's type.
   */
  function relationshipTypeLabel(types: readonly string[]): string | undefined {
    const closure = typeAncestors.value;
    const type = closure && types.length ? conceptTypeAmong(types, closure) : undefined;
    return type === undefined ? undefined : labelOf(type);
  }
  /** Returns true for a property that the open model recognizes as holding contact details (WD-42). */
  function isContactProperty(path: string): boolean {
    revision.value;
    return !!editor.value && contactPaths(editor.value).has(path);
  }
  const metamodelInventory = computed(() => {
    revision.value;
    return metamodels.value.map(iri => {
      const result = editor.value?.metamodelLoad(iri);
      const asset = result?.asset;
      const incomplete = asset?.assets.some(document =>
        document.outcome === 'not-bundled' || document.outcome === 'unavailable' || document.outcome === 'error');
      const status: 'unavailable' | 'incomplete' | 'loaded' | 'declared' =
        result?.error ? 'unavailable' : incomplete ? 'incomplete' : asset ? 'loaded' : 'declared';
      const label = asset ? labelOf(asset.metamodelIri) : iri;
      return { iri, label: label === asset?.metamodelIri ? asset.info.name || label : label, asset, error: result?.error, status };
    });
  });
  /**
   * The languages an extension made in Administration can extend (Req 14.2, PD-21): the metamodels of the open
   * model that came from the installation's own assets, each with its language version.
   */
  const extensionBases = computed(() => {
    const model = editor.value;
    if (!model) return [];
    return metamodelInventory.value.filter(entry => studioBaseDocuments(model, entry.iri).length > 0)
      .map(entry => ({ iri: entry.iri, label: entry.label, version: entry.asset?.info.version ?? '' }));
  });
  function placements(view:string){revision.value;return editor.value?.views.getNodes(view)??[];}
  function viewLinks(view: string) {
    revision.value;
    return editor.value?.views.getLinks(view) ?? [];
  }
  function viewMembers(view: string) {
    revision.value;
    return editor.value?.views.getMembers(view) ?? [];
  }
  function rdf(showContactDetails: boolean) { revision.value; return scoped.value ? '' : editor.value?.inspectionRdf(showContactDetails) ?? ''; }
  function review(showContactDetails: boolean) {
    return reviewComparison('local', showContactDetails)?.diff;
  }
  function reviewComparison(origin: 'local' | 'platform', showContactDetails: boolean) {
    if (scoped.value) return;
    if (origin === 'platform') return inspectedPlatformReview.value?.comparison;
    revision.value;
    return dirty.value ? editor.value?.draftComparison(showContactDetails) : undefined;
  }
  /**
   * The name of what a local finding is about, where that is one of the model's resources, as a hosted finding is
   * named (Req 10.3); none for a string given where a resource belongs, which the core shapes find as the object of
   * a property: a SKOS-XL label or a picture written as a literal. It has no name, and the store cannot be asked.
   */
  function findingName(result: ValidationResult): string | undefined {
    revision.value;
    const focus = result.focusNode.value;
    return editor.value?.holdsResource(focus) ? labelOf(focus) : undefined;
  }
  function privateFinding(result: ValidationResult, showContactDetails: boolean) {
    return !showContactDetails && !!editor.value
      && isContactFinding(editor.value, result.focusNode.value, findingName(result) ?? '', result.resultPath.value);
  }
  /**
   * The platform's findings on the review on screen, by what they say (Req 9.4, 10.3): each with its message, and
   * the concept it is about where the review can name it, as it names its changes. A finding that would reveal a
   * contact detail the host hides gives its severity alone (WD-42, WD-54), by the local findings' rule over the
   * strings the platform sends, with the name the review shows. The open model may not hold what a finding is about
   * (a blocked review's candidate is not sent), and a message can quote a name or a value, so its message is read too.
   */
  function platformFindings(showContactDetails: boolean) {
    revision.value;
    const model = editor.value;
    const inspected = inspectedPlatformReview.value;
    const findings: readonly unknown[] = Array.isArray(inspected?.review.findings) ? inspected.review.findings : [];
    const names = model && findings.length ? reviewConceptNames(model, inspected?.comparison?.diff) : undefined;
    // The platform's answer is read as text alone: a field of another kind counts as absent.
    const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;
    return findings.map(item => {
      const finding: PlatformFinding = typeof item === 'object' && item !== null ? item : {};
      const severity = text(finding.severity);
      const message = text(finding.message);
      const focus = text(finding.focusNode) ?? '';
      const path = text(finding.resultPath) ?? '';
      const concept = focus ? names?.(focus) : undefined;
      // Without the open model the rule cannot be applied, and every finding is held back.
      const contact = !showContactDetails && (!model || isContactFinding(model, focus, concept ?? '', path)
        || mentionsContactAddress(message ?? ''));
      return contact ? { severity, contact } : { severity, message, concept, contact };
    });
  }
  function questions(){revision.value;return editor.value?.questions()??[];}
  function reportBindings(question: ModelQuestion, settings: Readonly<Record<string, string>>) {
    const values: Record<string, string | undefined> = {
      focus: selected.value, view: editor.value?.session.activeViewIri, ...settings,
    };
    return Object.fromEntries(question.parameters
      .filter(param => param.name !== 'model')
      .map(param => [param.name, Object.hasOwn(values, param.name) ? values[param.name] ?? '' : '']));
  }
  function runQuestion(iri: string, bindings: Readonly<Record<string, string>> = {}) {
    const model = editor.value;
    const question = questions().find(q => q.iri === iri);
    if (!question || !model) throw new Error('Question not found.');
    return model.query(buildQuery(question, { model: model.iri, ...reportBindings(question, bindings) }, { limit: REPORT_ROW_LIMIT }));
  }
  function visualReport(question: ModelQuestion, answer: SparqlResult) {
    const opened = openModel.value;
    if (opened?.editor) return readCapabilityReport(opened.editor, opened.base.id, question, answer)
      ?? readDependencyMatrix(opened.editor, question, answer)
      ?? readInterfaceFlow(opened.editor, question, answer);
  }
  function stop(): Promise<void> {
    if (stopping) return stopping;
    stopped = true;
    clearReviewList();
    clearModelChoices();
    accountRequest++;
    inspectedPlatformReview.value = undefined;
    stagedEdit.value = undefined;
    markStarted();
    unsubscribe?.();
    unsubscribe = undefined;
    const checkpoint = persist();
    const owned = [...pending];
    if (openModel.value) owned.push(openModel.value);
    pending.clear();
    openModel.value = null;
    setInventorySearchScope();
    savedReportScope.value = undefined;
    stopping = Promise.all([checkpoint, ...owned.map(release)]).then(() => undefined);
    return stopping;
  }
  return {status,capabilities,models,openModel,metamodels,elementCount,draftChanges,error,canWrite,editor,revision,busy,actionError,notice,search,selectedTypes,relationFilters,relationTypes,selectedLifecycleStages,lifecycleStages,selectedOrigins,inventorySources,selectedTags,tagGroups,selectedStatuses,inventoryStatuses,findingsOnly,selectedFindingSeverities,inventoryFindingSeverities,setInventoryFindings,selected,selectedSourceRow,recovery,validation,validating,contents,rows,inventoryFields,inventoryValue,inventoryEditField,inventoryValues,inventoryBulkFields,inventoryBulkTagFields,inventoryBulkArchiveFields,inventoryView,types,typeLabels,typeFacets,modelTypeGroups,views,fields,elementLabel,fieldGroups,dirty,canUndo,canRedo,
    propertyFilters, inventoryFilterFields, inventoryFilterValues, inventoryFilterValueLabel, clearInventoryFilters,
    inventoryTotal, emptyInventoryFilters,
    canSaveInventoryCatalog,
    inventorySearches, inventorySearchesStatus, inventorySearchesKept, inventorySearchesBusy, activeInventorySearch,
    inventorySearchRights, loadInventorySearches, openInventorySearch, openFirstInventorySearch, closeInventorySearch,
    saveInventorySearchAs,
    saveInventorySearch, changeInventorySearch, copyInventorySearch, removeInventorySearch, markInventorySearch, jumpSearches,
    savedReportScope, reportBindings, exportReportImage,
    sharedReportAccess, sharedReports, sharedReportStatus, sharedReportBusy, loadSharedReports, shareReport, removeSharedReport,
    listsMetamodelSets, metamodelSets, metamodelSetStatus, metamodelSetBusy, loadMetamodelSets, publishMetamodelSet,
    extensionBases, readsSetDocuments, studioEdit, studioEditOpen, startStudioEdit, showStudioEdit, hideStudioEdit,
    takeStudioFiles, endStudioEdit,
    metamodelSetChecks, metamodelSetChecking, checkMetamodelSets,
    adoption, offersSetAdoption, adoptMetamodelSet,
    pinnedSet, revisionsToMoveTo, moving, submittable, moveToRevision, readMoveForms, revisionFormChanges,
    elementViews, elementSources, elementHeader, elementLifecycle, lifecycleRoadmapAvailable, lifecycleRoadmap,
    portfolioAxes, verticalPortfolioAxes, portfolio,
    elementSubscriptions, accountSubscriptions, elementRdf, typeAppearance, viewMembers, viewLinks, review, reviewComparison, findingName, privateFinding,
    platformFindings, prepareStagedEdit, applyStagedEdit, closeStagedEdit, stagedEditOpen,
    elementRelations, elementHierarchy, relationChoices, elementDerivation, elementGraph, relateNew, reparentOptions, reparent, relationshipFields, setRelationshipValues,
    elementHistory,offersHistory,loadElementHistory,relationshipTypeLabel,isContactProperty,
    hosted,scoped,visibleGraphRoles,hasGraphRole,canPublishHosted,branches,activeBranchId,platformReview,platformReviewDiff,listedReview,finishedReview,reviewStateKnown,reviewsOnBranch,reviewListStatus,reviewListError,refreshPlatformReviews,reviewSettings,canManageReviewPolicy,canSaveDirect,setReviewPolicy,submittedChange,
    workspaceName,loadWorkspaceName,
    offersModelChoices,modelChoices,modelChoicesStatus,modelChoicesError,loadModelChoices,
    offersAccount,account,accountStatus,accountBusy,loadAccount,changeAccount,
    canManageMembers,memberDirectory,memberStatus,memberError,loadMembers,changeMembers,
    listsWorkspaceModels,workspaceModels,workspaceModelStatus,workspaceModelError,loadWorkspaceModels,
    newModelLanguages,newModelNamespace,prepareNewModel,addingModel,addWorkspaceModel,
    managingModel,loadModelSettings,enableModelEditing,removeWorkspaceModel,modelLabel,canRenameModel,renameModel,
    canManageServicePrincipals,servicePrincipalDirectory,servicePrincipalStatus,servicePrincipalError,loadServicePrincipals,
    changeServicePrincipals,git,gitStatus,gitStatusState,gitError,atCleanHead,canCreateBranch,createBranch,refreshGitStatus,deliverGit,submitGitChanges,switchBranch,refreshVersion,submitHosted,loadPlatformReview,publishHosted,previewPlatformMerge,
    canResolveHostedMerge,platformResolutionOptions,resolveHostedMerge,
    start,stop,fail,whenStarted:()=>started,act,unsavedWork,signingOut,signOut,countAccountDrafts,
    keptDrafts, conflictingDraft, keptDraftFit, recoverKept, discardKept, downloadKept,
    importFile,select,jumpResults,create,rename,setValues,setInventoryValues,previewInventoryBulkEdit,previewInventoryArchive,applyInventoryBulkEdit,previewSpreadsheet,applySpreadsheet,saveInventoryCatalog,prepareInventoryView,prepareReportView,createDraftView,changeType,typeChangeConflicts,remove,relate,unrelate,values,propertyStatements,nestedField,addNested,removeNested,classReferences,undo,redo,discard,recover,save,validate,downloadOriginal,downloadChanges,exportCsv,exportInventory,labelOf,metamodelInventory,placements,rdf,questions,runQuestion,visualReport};
});

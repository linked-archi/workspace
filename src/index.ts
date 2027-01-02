import { defineLaWorkspace } from './element/define';
import type { LaWorkspaceElement } from './element/LaWorkspaceElement';

export { LaWorkspaceElement } from './element/LaWorkspaceElement';
export { defineLaWorkspace, DEFAULT_TAG } from './element/define';
export { WorkspaceError, type WorkspaceErrorCode } from './errors';
export type {
  ElementAttributes,
  FeatureName,
  PlatformSourceConfig,
  RoutingConfig,
  SourceConfig,
  WorkspaceBranding,
  WorkspaceConfig,
  WorkspaceScreen,
} from './config';
export type { WorkspaceEvent, WorkspaceEventMap, WorkspaceEventName } from './element/events';
export type { Account, AccountChange, AccountSettings, OwnAccount } from './sources/account';
export {
  MODEL_SOURCE_INTERFACE_VERSION,
  isModelSource,
  type ChangeOrigin,
  type ChangeSet,
  type ElementQuads,
  type ElementRow,
  type FacetCounts,
  type HistoryChange,
  type HistoryEntry,
  type HistoryPage,
  type InventoryPropertyFilter,
  type InventoryQuery,
  type InventoryRelationFilter,
  type ModelChoice,
  type ModelRef,
  type ModelSource,
  type ModelSummary,
  type OpenModel,
  type Page,
  type SourceCapabilities,
  type SourceIdentity,
  type SubmitIntent,
  type SubmitResult,
  type VersionRef,
  type WorkspaceModels,
} from './sources/model-source';

// Loading the bundle registers <la-workspace>, so one script tag is enough (Req 1.1).
defineLaWorkspace();

declare global {
  interface HTMLElementTagNameMap {
    'la-workspace': LaWorkspaceElement;
  }
}

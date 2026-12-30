import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import type { AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import type { PublishedSet } from './metamodel-sets';
import type { ModelChoice, PlatformFinding } from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
// The longest name of a workspace and the longest name of a model that the platform sends.
const MAX_WORKSPACE_NAME = 120;
const MAX_MODEL_NAME = 200;

const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
const isName = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;

/** A model of the hosted workspace that the account can read, as Administration lists it (Req 14.10). */
export interface WorkspaceModel {
  readonly id: string;
  readonly iri: string;
  /** The model's name, in the language of the workspace when it has one. */
  readonly label?: string;
}

export interface WorkspaceModelList {
  readonly workspaceId: string;
  /** Whether the account can add a model, as the platform said with the list. */
  readonly add: boolean;
  /** Whether the account can turn editing on for a model and remove one, as the platform said with the list. */
  readonly manage: boolean;
  readonly models: readonly WorkspaceModel[];
}

/** Who can open a model once it is added: every member of the workspace, or the administrator who adds it. */
export const newModelAccess = ['members', 'self'] as const;
export type NewModelAccess = typeof newModelAccess[number];

/** A model to add to the workspace. */
export interface NewModelRequest {
  /** The model's identifier, which is part of its address and cannot be changed later. */
  readonly id: string;
  readonly rdf: string;
  readonly access: NewModelAccess;
  /** The published set that has the model's language. Absent for a language of the installation. */
  readonly set?: { readonly id: string; readonly sha256: string };
}

/** The models of the open model's workspace, for its administrators (Req 14.10). */
export interface WorkspaceModelRegister {
  list(): Promise<WorkspaceModelList>;
  /** Returns the metamodels for reading a new model: the installation's, with those of `set` when it is given. */
  assets(set?: PublishedSet): Promise<AssetSource>;
  /**
   * Adds a model. `created` is false if the workspace has the same model under this identifier already, for example
   * because the answer to the first request was lost. The same request can be sent again.
   */
  add(request: NewModelRequest): Promise<{ readonly model: WorkspaceModel; readonly created: boolean }>;
  /**
   * Lets members change the model `id`, as their access to it allows. Does nothing if editing is on already. Editing
   * cannot be turned off again here (PD-30).
   */
  enableEditing(id: string): Promise<void>;
  /** Hides the model `id` from everybody. The platform keeps its data, and an operator can bring it back (PD-30). */
  remove(id: string): Promise<void>;
}

/**
 * How adding a model ended.
 * - `added`: the workspace has the model now.
 * - `present`: the workspace had the same model under this identifier already.
 * - `refused`: the platform gave a `reason`, and `findings` if the model breaks a rule of its metamodel.
 * - `forbidden` and `gone`: the account no longer administers the workspace, or no longer sees it.
 * - `too-large`: a server between the browser and the platform does not let a model of this size through.
 * - `unavailable`: the platform cannot add the model now, for the `reason` it gave.
 * - `failed`: the platform did not answer, or the answer does not say what happened. It can have added the model.
 */
export type ModelAddition =
  | { readonly outcome: 'added' | 'present'; readonly model: WorkspaceModel }
  | { readonly outcome: 'refused'; readonly reason: string; readonly findings: readonly PlatformFinding[] }
  | { readonly outcome: 'forbidden' | 'gone' | 'too-large' | 'failed' }
  | { readonly outcome: 'unavailable'; readonly reason: string };

/**
 * How turning editing on for a model, or removing one, ended.
 * - `done`: the platform did it, or it had been done before.
 * - `refused`: the platform gave a `reason`, and nothing changed.
 * - `forbidden`: the account no longer administers the workspace.
 * - `gone`: the workspace no longer has the model, or the account no longer sees the workspace.
 * - `unavailable`: the platform cannot do it now, for the `reason` it gave.
 * - `failed`: the platform did not answer, or the answer does not say what happened. It can have done it.
 */
export type ModelManagement =
  | { readonly outcome: 'done' | 'forbidden' | 'gone' | 'failed' }
  | { readonly outcome: 'refused' | 'unavailable'; readonly reason: string };

/** Returns how turning editing on for a model, or removing one, ended when it ended with `error`. */
export function failedManagement(error: unknown): ModelManagement {
  // The platform refuses these requests with the same statuses as an addition.
  const ended = failedAddition(error);
  switch (ended.outcome) {
    case 'refused': case 'unavailable': return { outcome: ended.outcome, reason: ended.reason };
    case 'forbidden': case 'gone': return { outcome: ended.outcome };
    default: return { outcome: 'failed' };
  }
}

/** Returns how adding a model ended when it ended with `error`. */
export function failedAddition(error: unknown): ModelAddition {
  const { status, message, findings, code } = (error ?? {}) as { status?: unknown; message?: unknown; findings?: unknown; code?: unknown };
  // The reason is the platform's own sentence, and is shown as text.
  const reason = typeof message === 'string' ? message : '';
  if (status === 400 || status === 409 || status === 422) return { outcome: 'refused', reason, findings: readFindings(findings) };
  if (status === 403) return { outcome: 'forbidden' };
  if (status === 404) return { outcome: 'gone' };
  // The platform itself never answers 413. It answers 422 with a reason when a model is too large for it.
  if (status === 413) return { outcome: 'too-large' };
  // A proxy in front of the platform answers 503 too, without the platform's code. Only the platform says why.
  if (status === 503 && code === 'unavailable') return { outcome: 'unavailable', reason };
  return { outcome: 'failed' };
}

function readFindings(findings: unknown): readonly PlatformFinding[] {
  if (!Array.isArray(findings)) return [];
  const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : undefined;
  return findings.flatMap((item: unknown): PlatformFinding[] => {
    const { severity, message, focusNode, resultPath } = (item ?? {}) as Record<string, unknown>;
    if (!text(severity) || !text(message)) return [];
    return [{ severity: text(severity)!, message: text(message)!, ...(text(focusNode) ? { focusNode: text(focusNode)! } : {}),
      ...(text(resultPath) ? { resultPath: text(resultPath)! } : {}) }];
  });
}

/**
 * Reads the platform's list of the workspaces that the account belongs to, and returns their identifiers and names
 * (Req 2.7). Throws when the answer is not such a list.
 */
export function readWorkspaceNames(answer: unknown): readonly { readonly id: string; readonly name: string }[] {
  const invalid = () => new Error('The platform returned an invalid list of workspaces.');
  const { workspaces } = (answer ?? {}) as { workspaces?: unknown };
  if (!Array.isArray(workspaces)) throw invalid();
  const ids = new Set<string>();
  return workspaces.map((item: unknown) => {
    const { id, name } = (item ?? {}) as Record<string, unknown>;
    if (!isId(id) || ids.has(id) || !isName(name, MAX_WORKSPACE_NAME)) throw invalid();
    ids.add(id);
    return { id, name };
  });
}

/**
 * Reads the platform's list of the models in a workspace that the account can read (Req 2.7, PD-27).
 *
 * The platform sends every name that a model gives itself, with its language. The kernel chooses the one to show for
 * `locale`, as it does for the name of the open model. A name that is not text of a usable length is skipped. A model
 * without a name gets no label, for example when its latest version was stored before the platform recorded names.
 *
 * Throws when the answer is not a list of models of this workspace.
 */
export function readWorkspaceModels(answer: unknown, workspaceId: string, locale?: string): readonly ModelChoice[] {
  const invalid = () => new Error('The platform returned an invalid list of models.');
  const { models } = (answer ?? {}) as { models?: unknown };
  if (!Array.isArray(models)) throw invalid();
  const ids = new Set<string>();
  return models.map((item: unknown): ModelChoice => {
    const { id, workspaceId: owner, names } = (item ?? {}) as Record<string, unknown>;
    if (!isId(id) || ids.has(id) || owner !== workspaceId) throw invalid();
    ids.add(id);
    const label = shownName(names, locale);
    return label === undefined ? { id } : { id, label };
  });
}

/** Returns the name to show for `locale` among the names that a model gives itself. The kernel chooses it. */
function shownName(names: unknown, locale?: string): string | undefined {
  const literals = (Array.isArray(names) ? names : []).flatMap((entry: unknown) => {
    const { value, language } = (entry ?? {}) as Record<string, unknown>;
    return isName(value, MAX_MODEL_NAME)
      ? [{ termType: 'Literal', value, language: typeof language === 'string' ? language : '' }] : [];
  });
  return selectLocalizedLiteral(literals, locale)?.value;
}

/** Reads one model of the workspace `workspaceId`, as the platform describes it in its list and when it adds one. */
export function readWorkspaceModel(answer: unknown, workspaceId: string, locale?: string): WorkspaceModel {
  const { id, workspaceId: owner, modelIri, names } = (answer ?? {}) as Record<string, unknown>;
  if (!isId(id) || owner !== workspaceId || typeof modelIri !== 'string' || !modelIri)
    throw new Error('The platform returned an invalid model.');
  const label = shownName(names, locale);
  return { id, iri: modelIri, ...(label === undefined ? {} : { label }) };
}

/**
 * Reads the platform's list of a workspace's models for Administration (Req 14.10). A platform that says nothing about
 * adding or managing models does not offer it. Throws when the answer is not a list of models of this workspace.
 */
export function readWorkspaceModelList(answer: unknown, workspaceId: string, locale?: string): WorkspaceModelList {
  const { models, add, manage } = (answer ?? {}) as { models?: unknown; add?: unknown; manage?: unknown };
  const invalid = () => new Error('The platform returned an invalid list of models.');
  if (!Array.isArray(models) || [add, manage].some(flag => flag !== undefined && typeof flag !== 'boolean')) throw invalid();
  const read = models.map(model => readWorkspaceModel(model, workspaceId, locale));
  if (new Set(read.map(({ id }) => id)).size !== read.length) throw invalid();
  return { workspaceId, add: add === true, manage: manage === true, models: read };
}

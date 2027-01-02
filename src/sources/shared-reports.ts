import { readReportDefinition, type ReportDefinition } from '../model/report-definition';
import { AUTHOR_NAME_LENGTH, isShownName } from './account';

/** The longest name the platform keeps for a shared definition. */
export const SHARED_REPORT_NAME_LENGTH = 120;

/** A report definition the members of a hosted workspace share for one model (Req 12.15). */
export interface SharedReport {
  readonly id: string;
  readonly name: string;
  /** The digest of the asset set the definition was made with, as a private definition carries it. */
  readonly assets: string;
  /** Absent for a record whose kind or settings this workspace does not read: it is listed and never opened. */
  readonly definition?: ReportDefinition;
  /** The signed-in account shared it. */
  readonly own: boolean;
  readonly authorId: string;
  /** The name of whoever shared it: a person's name, or a program's (PD-23, PD-31). Absent for a person without a name. */
  readonly authorName?: string;
  readonly createdAt: string;
}

export interface SharedReportList {
  readonly revision: string;
  readonly reports: readonly SharedReport[];
}

/** What the account may do with the list beyond reading it. */
export interface SharedReportAccess {
  /** Share a definition, and remove one it shared. */
  readonly add: boolean;
  /** Remove any account's definition. */
  readonly manage: boolean;
}

export interface NewSharedReport {
  readonly name: string;
  readonly assets: string;
  readonly definition: ReportDefinition;
}

/**
 * The shared definitions of the open model. As for members, a change names the revision of the list it was
 * prepared against and answers with the list as it is afterwards. A definition is added and removed, never
 * changed in place.
 */
export interface SharedReports {
  list(): Promise<SharedReportList>;
  add(revision: string, report: NewSharedReport): Promise<{ readonly list: SharedReportList; readonly created: SharedReport }>;
  remove(revision: string, id: string): Promise<SharedReportList>;
}

export const SHARED_REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA = /^[a-f0-9]{64}$/;

/** Why the platform refused a change to the list, where its answer says so. */
export type SharedReportRefusal = 'invalid' | 'changed' | 'exists' | 'limit' | 'gone' | 'forbidden';
/** How a change to the list ended. `failed`: no answer from the platform, or one that says nothing of the list. */
export type SharedReportOutcome = 'done' | 'failed' | SharedReportRefusal;

export function sharedReportRefusal(error: unknown): SharedReportRefusal | undefined {
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  if (status === 400) return 'invalid';
  if (status === 412) return 'changed';
  if (status === 409) return code === 'report_definition_exists' ? 'exists' : code === 'report_definition_limit' ? 'limit' : undefined;
  if (status === 404) return 'gone';
  if (status === 403) return 'forbidden';
}

/** May the account remove this definition: its own while it can share, any when it manages the list. */
export function canRemoveSharedReport(access: SharedReportAccess | undefined, report: SharedReport): boolean {
  return !!access && (access.manage || (access.add && report.own));
}

/** JSON with each object's keys in order, so that two records compare whatever order a store kept them in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, part: unknown) => part && typeof part === 'object' && !Array.isArray(part)
    ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : part);
}

export function sameReportDefinition(a: ReportDefinition | undefined, b: ReportDefinition | undefined): boolean {
  return !!a && !!b && canonical(a) === canonical(b);
}

/** The platform's list. Text in it is another account's: it is checked here and rendered as text. */
export function readSharedReportList(result: unknown): SharedReportList {
  const invalid = () => new Error('The platform returned an invalid list of shared report definitions.');
  const { revision, definitions } = (result ?? {}) as { revision?: unknown; definitions?: unknown };
  if (typeof revision !== 'string' || !SHA.test(revision) || !Array.isArray(definitions)) throw invalid();
  const ids = new Set<string>();
  const reports = definitions.map((item: unknown): SharedReport => {
    const { id, name, assets, definition, authorId, authorName, own, createdAt } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !SHARED_REPORT_ID.test(id) || ids.has(id)
      || typeof name !== 'string' || !name || name !== name.trim()
      || typeof assets !== 'string' || !SHA.test(assets)
      || typeof definition !== 'object' || definition === null || Array.isArray(definition)
      || typeof (definition as { kind?: unknown }).kind !== 'string'
      || typeof authorId !== 'string' || !authorId || typeof own !== 'boolean'
      || (authorName !== undefined && !isShownName(authorName, AUTHOR_NAME_LENGTH))
      || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) throw invalid();
    ids.add(id);
    const read = readReportDefinition(definition);
    return { id, name, assets, ...(read ? { definition: read } : {}), own, authorId,
      ...(authorName === undefined ? {} : { authorName: authorName as string }), createdAt };
  });
  return { revision, reports };
}

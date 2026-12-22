import type { HistoryChange, HistoryEntry, HistoryPage } from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
// The id of an account's or a program's changes: `oidc-` or `svc-` and a digest (PD-23).
const ACTOR_ID = /^(oidc|svc)-[a-f0-9]{64}$/;
const KINDS: readonly HistoryChange['kind'][] = ['model', 'element', 'relationship', 'view', 'folder', 'other'];
const STATUSES: readonly HistoryChange['status'][] = ['added', 'changed', 'removed'];
// The most versions on one page of History, the longest origin word and the longest name of a service principal
// that the platform sends.
const MAX_PAGE = 100;
const MAX_ORIGIN = 64;
const MAX_AUTHOR_NAME = 120;
const INVALID = 'The platform returned an invalid list of versions for this element.';

const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
const isTime = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const isIri = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isText = (value: unknown, max: number) => typeof value === 'string' && value.trim() !== '' && value.length <= max;
const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value);
const iris = (value: unknown) => Array.isArray(value) && value.every(isIri);

/** Copies the fields of a change that History shows, or throws when the change does not concern `element`. */
function readChange(value: unknown, element: string): HistoryChange {
  const change = value as Partial<Record<keyof HistoryChange, unknown>> | null;
  if (!change || !isIri(change.subject) || !KINDS.includes(change.kind as HistoryChange['kind']) ||
      !STATUSES.includes(change.status as HistoryChange['status']) || !optional(change.properties, iris) ||
      !optional(change.types, iris) || !optional(change.source, isIri) || !optional(change.target, isIri) ||
      ![change.subject, change.source, change.target].includes(element))
    throw new Error(INVALID);
  const { subject, kind, status, properties, types, source, target } = change as HistoryChange;
  return Object.freeze({
    subject, kind, status,
    ...(properties ? { properties: Object.freeze([...properties]) } : {}),
    ...(types ? { types: Object.freeze([...types]) } : {}),
    ...(source === undefined ? {} : { source }),
    ...(target === undefined ? {} : { target }),
  });
}

function readEntry(value: unknown, element: string): HistoryEntry {
  const entry = value as Partial<Record<keyof HistoryEntry, unknown>> | null;
  if (!entry || !isId(entry.id) || !Array.isArray(entry.parents) || entry.parents.length > 2 ||
      !entry.parents.every(isId) || new Set(entry.parents).size !== entry.parents.length ||
      !optional(entry.publishedAt, isTime) || !optional(entry.publishedBy, id => typeof id === 'string' && ACTOR_ID.test(id)) ||
      !optional(entry.origin, origin => isText(origin, MAX_ORIGIN)) || !optional(entry.authorId, isId) ||
      !optional(entry.authorName, name => isText(name, MAX_AUTHOR_NAME)) ||
      !optional(entry.message, message => typeof message === 'string') || !optional(entry.createdAt, isTime) ||
      !optional(entry.review, isId) || !optional(entry.recorded, recorded => recorded === false) ||
      !optional(entry.changes, Array.isArray) || (entry.changes !== undefined && entry.recorded !== undefined))
    throw new Error(INVALID);
  const { id, parents, publishedAt, publishedBy, origin, authorId, authorName, message, createdAt, review, recorded } =
    entry as HistoryEntry;
  return Object.freeze({
    id, parents: Object.freeze([...parents]),
    ...(publishedAt === undefined ? {} : { publishedAt }),
    ...(publishedBy === undefined ? {} : { publishedBy }),
    ...(origin === undefined ? {} : { origin }),
    ...(authorId === undefined ? {} : { authorId }),
    ...(authorName === undefined ? {} : { authorName }),
    ...(message === undefined ? {} : { message }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(review === undefined ? {} : { review }),
    ...(entry.changes === undefined ? {} : {
      changes: Object.freeze((entry.changes as unknown[]).map(change => readChange(change, element))),
    }),
    ...(recorded === false ? { recorded } : {}),
  });
}

/**
 * Checks a page of the platform's list of a branch's versions, asked for `element` (Req 7.7, PD-24), and copies
 * what History shows. Throws when the page is not one: a field of the wrong type, more than 100 versions, or a
 * change that concerns neither the element nor a relationship with an end at it.
 */
export function readVersionHistory(value: unknown, element: string): HistoryPage {
  const page = value as { versions?: unknown; next?: unknown; unrecorded?: unknown } | null;
  if (!page || !Array.isArray(page.versions) || page.versions.length > MAX_PAGE || !optional(page.next, isId) ||
      typeof page.unrecorded !== 'boolean')
    throw new Error(INVALID);
  return Object.freeze({
    versions: Object.freeze(page.versions.map(entry => readEntry(entry, element))),
    ...(page.next === undefined ? {} : { next: page.next as string }),
    unrecorded: page.unrecorded,
  });
}

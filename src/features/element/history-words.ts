import type { Translate } from '../../i18n';
import type { HistoryChange, HistoryEntry, SourceIdentity } from '../../sources/model-source';
import { authorWord, originWord, reviewTitle } from '../review/review-words';

/** What the History tab shows for one version (Req 7.7, WD-88). */
export interface HistoryItem {
  readonly id: string;
  /** The change's message, or the words for changes from its origin. */
  readonly title: string;
  /** When the version was published, who proposed the change and where it came from, as far as each is shown. */
  readonly line: string;
  /** Who published the version, when that was not the change's author. */
  readonly publisher?: string;
  /** What the version changed in the element and in its relationships, one sentence each. */
  readonly changes: readonly string[];
  /** The id of the version's review, when Review can open it. */
  readonly review?: string;
}

/** What the words for a version need from the open model, the session and the host. */
export interface HistoryContext {
  readonly t: Translate;
  /** The language tag whose way of writing dates is used. `undefined` is the browser's own. */
  readonly formats: string | undefined;
  /** The signed-in account. Its own changes are "You". */
  readonly identity: SourceIdentity | undefined;
  /** Whether the host shows contact details: a contact field is then named, and so is an author whose id is not the platform's. */
  readonly showContactDetails: boolean;
  /** Returns the name of a field of the element, as the element's form shows it. */
  fieldLabel(path: string): string;
  /** Returns true for a property that holds contact details, such as an e-mail address (WD-42). */
  isContactProperty(path: string): boolean;
  /** Returns the name of a concept, such as the element at the other end of a relationship. */
  conceptLabel(iri: string): string;
  /** Returns the name of a relationship's type, from the types it has. Returns `undefined` when none is known. */
  relationshipType(types: readonly string[]): string | undefined;
  /** Returns true when Review can open the review with this id, because the open branch lists it. */
  opensReview(id: string): boolean;
}

/**
 * Returns the sentence for one change. A change of the element itself is "Added", "Removed", or "Changed:" with
 * the names of its fields. A contact field is left out while the host hides contact details (WD-42). A change of a
 * relationship names the relationship's type and the element at its other end.
 */
function changeText(change: HistoryChange, element: string, context: HistoryContext): string {
  const { t } = context;
  if (change.subject === element) {
    if (change.status !== 'changed') return t(`review.change.${change.status}`);
    const fields = [...new Set((change.properties ?? [])
      .filter(path => context.showContactDetails || !context.isContactProperty(path))
      .map(path => context.fieldLabel(path)))];
    return fields.length ? t('element.historyChangedFields', { fields: fields.join(', ') }) : t('review.change.changed');
  }
  const outgoing = change.source === element;
  const other = outgoing ? change.target : change.source;
  const type = context.relationshipType(change.types ?? []) ?? context.conceptLabel(change.subject);
  const relation = other === undefined ? type
    : t(outgoing ? 'element.historyRelationTo' : 'element.historyRelationFrom', { type, other: context.conceptLabel(other) });
  return t(`element.historyRelation.${change.status}`, { relation });
}

/**
 * Returns "Published by …" for a version that someone other than its author published. The signed-in account is
 * "you". The source gives the id of who published a version and no name, so another person is "Member" with four
 * characters of that id, as Review shows an author without a name (WD-96).
 * Returns `undefined` when the author published the version, or when the source does not say who published it.
 */
function publisherText(entry: HistoryEntry, context: HistoryContext): string | undefined {
  const { t, identity } = context;
  const publisher = entry.publishedBy;
  if (publisher === undefined || publisher === entry.authorId) return undefined;
  if (identity?.actorId !== undefined && publisher === identity.actorId) return t('element.historyPublishedByYou');
  const name = authorWord(t, { authorId: publisher }, identity, context.showContactDetails);
  return name ? t('element.historyPublishedBy', { name }) : t('element.historyPublishedByMember');
}

/**
 * Returns what the History tab shows for one version of `element`'s History. The model's first version, which
 * already held the element, shows that it was added there.
 */
export function historyItem(entry: HistoryEntry, element: string, context: HistoryContext): HistoryItem {
  const { t } = context;
  const first = entry.parents.length === 0;
  const title = first ? t('element.historyFirstVersion')
    : entry.origin !== undefined ? reviewTitle(t, { origin: entry.origin, message: entry.message })
      : entry.message || t('element.historyUntitled');
  const author = entry.authorId === undefined ? undefined
    : authorWord(t, { authorId: entry.authorId, authorName: entry.authorName }, context.identity, context.showContactDetails);
  // Without a message, the title already names the origin.
  const origin = entry.origin !== undefined && entry.message ? originWord(t, entry.origin) : undefined;
  const date = entry.publishedAt === undefined ? undefined : new Date(entry.publishedAt).toLocaleString(context.formats);
  const own = entry.changes?.filter(change => change.subject === element) ?? [];
  const relationships = entry.changes?.filter(change => change.subject !== element) ?? [];
  const changes = first ? [t('review.change.added')]
    : entry.recorded === false ? [t('element.historyNotRecorded')]
      : [...own, ...relationships].map(change => changeText(change, element, context));
  const publisher = publisherText(entry, context);
  return {
    id: entry.id, title, line: [date, author, origin].filter((part): part is string => !!part).join(' · '), changes,
    ...(publisher ? { publisher } : {}),
    ...(entry.review !== undefined && context.opensReview(entry.review) ? { review: entry.review } : {}),
  };
}

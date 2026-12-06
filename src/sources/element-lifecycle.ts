import { nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { propertyShapesForNodeShapes, type PropertyShape } from '@linked.archi/kernel/property-shapes';
import type { EditableModel } from '../model/editor-session';
import { lifecycleNamespace, lifecycleStagePath } from './inventory-lifecycle';
import { applicableNamedFields, authoredPropertyFamily } from './inventory-named-values';

const followsLifecycle = lifecycleNamespace + 'followsLifecycle';
const hasStage = nn(lifecycleNamespace + 'hasStage');
const partOfLifecycle = nn(lifecycleNamespace + 'partOfLifecycle');
const stageOrder = nn(lifecycleNamespace + 'stageOrder');
const nextStage = nn(lifecycleNamespace + 'nextStage');
const previousStage = nn(lifecycleNamespace + 'previousStage');
const dateDatatype = NAMESPACES.xsd + 'date';
const schemaNamespaces = [NAMESPACES.schema, 'http://schema.org/'];
export const lifecycleDateRoots = {
  start: schemaNamespaces.map(namespace => namespace + 'startDate'),
  end: schemaNamespaces.map(namespace => namespace + 'endDate'),
};
const phaseDatePaths = [...lifecycleDateRoots.start, ...lifecycleDateRoots.end];

export interface PhaseDate {
  path: string;
  label: string;
  lexical: string;
  day?: string;
}

interface DatedPhase {
  iri: string;
  dates: PhaseDate[];
}

interface LifecycleStage {
  iri: string;
  label: string;
  current: boolean;
  phases: DatedPhase[];
}

export interface LifecycleProgression {
  iri: string;
  label?: string;
  stages: LifecycleStage[];
}

function namedValues(editor: EditableModel, iri: string, fields: readonly PropertyShape[]): string[] {
  return fields.flatMap(field => editor.propertyTerms(iri, field.path))
    .filter(term => term.termType === 'NamedNode').map(term => term.value);
}

function calendarDay(lexical: string): string | undefined {
  // Format the recorded calendar day in UTC. A date's optional offset belongs to its RDF value.
  const day = /^(\d{4}-\d{2}-\d{2})(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))?$/.exec(lexical)?.[1];
  if (day && !day.startsWith('0000')) {
    const date = new Date(`${day}T00:00:00Z`);
    if (Number.isFinite(date.valueOf()) && date.toISOString().startsWith(day)) return day;
  }
}

function phaseDates(editor: EditableModel, iri: string, fields: readonly PropertyShape[]): PhaseDate[] {
  return fields.flatMap(({ path, label }) => editor.propertyTerms(iri, path)
    .filter(term => term.termType === 'Literal' && term.datatype.value === dateDatatype)
    .map(term => ({ path, label, lexical: term.value, day: calendarDay(term.value) })));
}

function lifecycleMembership(editor: EditableModel, iri: string, direction: 'models' | 'stages'): string[] {
  const [outgoing, inverse] = direction === 'stages' ? [hasStage, partOfLifecycle] : [partOfLifecycle, hasStage];
  const resource = nn(iri);
  const links = [
    ...editor.store.getQuads(resource, outgoing).map(quad => quad.object),
    ...editor.store.getQuads(null, inverse, resource).map(quad => quad.subject),
  ];
  return links.filter(term => term.termType === 'NamedNode').map(term => term.value);
}

function orderedStages(editor: EditableModel, stages: ReadonlySet<string>, phases: ReadonlyMap<string, DatedPhase[]>): string[] {
  const ranks = new Map<string, number>();
  const earliestDay = new Map<string, string>();
  for (const iri of stages) {
    const ranksForStage = new Set(editor.store.getQuads(nn(iri), stageOrder)
      .filter(({ object }) => object.termType === 'Literal' && object.datatype.value === NAMESPACES.xsd + 'integer'
        && /^\+?\d+$/.test(object.value))
      .map(({ object }) => Number(object.value)).filter(rank => Number.isSafeInteger(rank) && rank > 0));
    if (ranksForStage.size === 1) ranks.set(iri, [...ranksForStage][0]);
    const days = phases.get(iri)?.flatMap(phase => phase.dates.flatMap(date => date.day ?? []));
    if (days?.length) earliestDay.set(iri, days.sort()[0]);
  }
  const fallback = [...stages].sort((a, b) => ((ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity))
    || Number(earliestDay.has(b)) - Number(earliestDay.has(a))
    || (earliestDay.get(a) ?? '').localeCompare(earliestDay.get(b) ?? '') || a.localeCompare(b));
  if (ranks.size === stages.size && new Set(ranks.values()).size === stages.size) return fallback;

  // Complete ordinal orders take priority. Otherwise use successor edges wherever they can be followed.
  const prerequisites = new Map(fallback.map(iri => [iri, new Set<string>()]));
  for (const iri of fallback) {
    for (const { object } of editor.store.getQuads(nn(iri), nextStage)) {
      if (object.termType === 'NamedNode') prerequisites.get(object.value)?.add(iri);
    }
    for (const { object } of editor.store.getQuads(nn(iri), previousStage)) {
      if (object.termType === 'NamedNode' && stages.has(object.value)) prerequisites.get(iri)?.add(object.value);
    }
  }
  const pending = new Set(fallback);
  const result: string[] = [];
  while (pending.size) {
    const ready = [...pending].find(iri => [...prerequisites.get(iri)!].every(parent => !pending.has(parent)));
    if (!ready) return [...result, ...pending];
    pending.delete(ready);
    result.push(ready);
  }
  return result;
}

function datedPhaseFields(
  editor: EditableModel, fields: readonly PropertyShape[], stagePaths: ReadonlySet<string>, datePaths: ReadonlySet<string>,
) {
  return fields.flatMap(field => {
    if (field.maxCount === 0 || field.unsupported.length || !field.nodeShapes?.length) return [];
    const nested = propertyShapesForNodeShapes(editor.store, field.nodeShapes, editor.locale);
    if (nested.unsupported.length) return [];
    const stages = applicableNamedFields(nested.fields, stagePaths);
    const dates = applicableNamedFields(nested.fields, datePaths).filter(date => date.datatype === dateDatatype);
    return stages.length && dates.length ? [{ field, stages, dates }] : [];
  });
}

/** Report availability follows the same nested fields as the fact sheet, including types with no instances. */
export function hasDatedLifecycleFields(editor: EditableModel): boolean {
  const datePaths = authoredPropertyFamily(editor, phaseDatePaths);
  const shapePath = nn(NAMESPACES.sh + 'path');
  if (![...datePaths].some(path => editor.store.getQuads(null, shapePath, nn(path)).length)) return false;
  const stagePaths = authoredPropertyFamily(editor, [lifecycleStagePath]);
  const { elements, unclassified } = editor.contents();
  const types = new Set([
    ...elements.map(element => element.typeIri),
    ...unclassified.map(element => element.typeIri),
    ...editor.types().map(type => type.iri),
  ]);
  return [...types].some(type => datedPhaseFields(editor, editor.inventoryFields(type), stagePaths, datePaths).length);
}

export function readElementLifecycle(editor: EditableModel, iri: string, type: string): LifecycleProgression[] | undefined {
  const fields = editor.inventoryFields(type);
  const stagePaths = authoredPropertyFamily(editor, [lifecycleStagePath]);
  const stageFields = applicableNamedFields(fields, stagePaths);
  const modelFields = applicableNamedFields(fields, authoredPropertyFamily(editor, [followsLifecycle]));
  const datePaths = authoredPropertyFamily(editor, phaseDatePaths);
  const phaseFields = datedPhaseFields(editor, fields, stagePaths, datePaths);
  if (!stageFields.length && !modelFields.length && !phaseFields.length) return;

  const current = new Set(namedValues(editor, iri, stageFields));
  const dated = new Map<string, DatedPhase[]>();
  for (const { field, stages, dates } of phaseFields) {
    for (const phase of namedValues(editor, iri, [field])) {
      const phaseStages = new Set(namedValues(editor, phase, stages));
      const values = phaseDates(editor, phase, dates);
      if (phaseStages.size !== 1 || !values.length) continue;
      const [stage] = phaseStages;
      const entries = dated.get(stage) ?? [];
      const existing = entries.find(entry => entry.iri === phase);
      if (existing) {
        for (const date of values) {
          if (!existing.dates.some(value => value.path === date.path && value.lexical === date.lexical)) existing.dates.push(date);
        }
      } else {
        entries.push({ iri: phase, dates: values });
      }
      dated.set(stage, entries);
    }
  }

  const assigned = new Set(namedValues(editor, iri, modelFields));
  const recordedStages = new Set([...current, ...dated.keys()]);
  if (!assigned.size) {
    const models = new Set([...recordedStages].flatMap(stage => lifecycleMembership(editor, stage, 'models')));
    if (models.size === 1) assigned.add([...models][0]);
  }
  const remaining = new Set(recordedStages);
  const stageList = (stages: ReadonlySet<string>): LifecycleStage[] => orderedStages(editor, stages, dated).map(stage => ({
    iri: stage,
    label: editor.labelOf(stage),
    current: current.has(stage),
    phases: dated.get(stage) ?? [],
  }));
  const progressions: LifecycleProgression[] = [];
  for (const model of assigned) {
    const stages = new Set(lifecycleMembership(editor, model, 'stages'));
    if (!stages.size) continue;
    for (const stage of stages) remaining.delete(stage);
    progressions.push({ iri: model, label: editor.labelOf(model), stages: stageList(stages) });
  }
  if (remaining.size) progressions.push({ iri: '', stages: stageList(remaining) });
  return progressions;
}

import type { ModelQuestion } from '@linked.archi/kernel/model-manager/questions.js';
import { nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { SparqlResult } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { EditableModel } from './editor-session';

export const REPORT_ROW_LIMIT = 200;
const resultKey = nn(NAMESPACES.arch + 'resultKey');

export function reportBindings(model: EditableModel, question: ModelQuestion, answer: SparqlResult, key: string) {
  if (question.form !== 'select' || answer.type !== 'bindings') return;
  const questionGraphs = new Set(model.loaded.flatMap(item => item.graphsByRole.questions ?? []));
  const declared = model.store.getQuads(nn(question.iri), resultKey).some(({ object, graph }) =>
    questionGraphs.has(graph.value) && object.termType === 'Literal' && object.value === key);
  if (declared) return answer.results;
}

export function namedIri(term?: { value: string }): string | undefined {
  return term && 'termType' in term && term.termType === 'NamedNode' ? term.value : undefined;
}

export function reportElementIris(model: EditableModel): Set<string> {
  const { elements, unclassified } = model.contents();
  return new Set([...elements, ...unclassified].map(item => item.iri));
}

import type { ModelQuestion } from '@linked.archi/kernel/model-manager/questions.js';
import { modelNameOf } from '@linked.archi/kernel/model-manager/model-queries.js';
import type { SparqlResult } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import type { EditableModel } from './editor-session';
import { namedIri, reportBindings, reportElementIris, REPORT_ROW_LIMIT } from './report-answer';

interface FlowEnd {
  iri: string;
  label: string;
  local: boolean;
}

export interface InterfaceFlow {
  kind: 'interface-flow';
  flows: { iri: string; source: FlowEnd; target: FlowEnd; label: string }[];
  truncated: boolean;
}

/** Use the directed endpoints and relationship identity supplied by the authored SELECT (Req 12.10, WD-55). */
export function readInterfaceFlow(
  model: EditableModel, question: ModelQuestion, answer: SparqlResult,
): InterfaceFlow | undefined {
  const results = reportBindings(model, question, answer, 'interfaceFlows');
  if (!results) return;
  const local = reportElementIris(model);
  const endpoint = (iri: string): FlowEnd => ({ iri, label: model.labelOf(iri), local: local.has(iri) });
  const flows = new Map<string, InterfaceFlow['flows'][number]>();
  for (const row of results) {
    const source = namedIri(row.source);
    const target = namedIri(row.target);
    const iri = namedIri(row.flow);
    if (!source || !target || !iri) continue;
    const key = JSON.stringify([source, iri, target]);
    if (flows.has(key)) continue;
    const kind = namedIri(row.kind);
    flows.set(key, {
      iri,
      source: endpoint(source),
      target: endpoint(target),
      label: modelNameOf(model.store, iri, model.locale) ?? model.labelOf(kind ?? iri),
    });
  }
  if (results.length && !flows.size) return;
  return { kind: 'interface-flow', flows: [...flows.values()], truncated: results.length >= REPORT_ROW_LIMIT };
}

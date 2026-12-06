import type { Capability, CapabilityData, MapDefinition } from '@linked.archi/view-contracts';
import type { ModelQuestion } from '@linked.archi/kernel/model-manager/questions.js';
import type { SparqlResult } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { readHierarchyLinks } from '../sources/element-relations';
import type { EditableModel } from './editor-session';
import { namedIri, reportBindings, reportElementIris, REPORT_ROW_LIMIT } from './report-answer';

interface ConceptLink { iri: string; label: string }

export interface CapabilityReport {
  kind: 'capability-map';
  data: CapabilityData;
  definition: MapDefinition;
  supporters: Map<string, ConceptLink[]>;
}

/** Project the authored question's answer into the shared renderer's contract (Req 12, WD-52). */
export function readCapabilityReport(
  model: EditableModel, base: string, question: ModelQuestion, answer: SparqlResult,
): CapabilityReport | undefined {
  const results = reportBindings(model, question, answer, 'capabilities');
  if (!results || (results.length && !results.some(row => namedIri(row.capability)))) return;

  const known = reportElementIris(model);
  const capabilities = new Map<string, Capability>();
  const supportIds = new Map<string, Set<string>>();
  for (const row of results) {
    const iri = namedIri(row.capability);
    if (!iri || !known.has(iri)) continue;
    if (!capabilities.has(iri)) {
      capabilities.set(iri, { iri, label: model.labelOf(iri), description: '', parentIds: [], values: {} });
      supportIds.set(iri, new Set());
    }
    const supporter = namedIri(row.realizer);
    if (supporter && known.has(supporter)) supportIds.get(iri)!.add(supporter);
  }
  if (capabilities.size) {
    for (const { parent, child } of readHierarchyLinks(model)) {
      const capability = capabilities.get(child);
      if (capability && capabilities.has(parent) && !capability.parentIds.includes(parent)) {
        capability.parentIds.push(parent);
      }
    }
  }
  const supporters = new Map([...supportIds].map(([iri, ids]) => [
    iri, [...ids].map(id => ({ iri: id, label: model.labelOf(id) })),
  ]));

  return {
    kind: 'capability-map',
    data: {
      capabilities: [...capabilities.values()],
      overlays: [],
      evidence: {
        datasetId: model.iri, revision: `${base}:${model.dataRevision}`,
        synthetic: false, truncated: results.length >= REPORT_ROW_LIMIT, warnings: [],
      },
    },
    definition: {
      schemaVersion: 1, kind: 'capability-map', title: model.labelOf(question.iri), layout: 'landscape', overlayId: null,
    },
    supporters,
  };
}

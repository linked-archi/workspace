import type { ModelQuestion } from '@linked.archi/kernel/model-manager/questions.js';
import type { SparqlResult } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import type { EditableModel } from './editor-session';
import { namedIri, reportBindings, reportElementIris, REPORT_ROW_LIMIT } from './report-answer';

interface MatrixElement { iri: string; label: string }
interface Dependency {
  label: string;
  via?: { label: string; link?: string };
}
interface MatrixCell {
  span: number;
  paths?: Dependency[];
}
type DependenciesByConsumer = Map<string, Map<string, Dependency>>;

export interface DependencyMatrix {
  kind: 'dependency-matrix';
  columns: MatrixElement[];
  rows: { provider: MatrixElement; cells: MatrixCell[] }[];
  truncated: boolean;
}

function rowCells(columns: readonly MatrixElement[], byConsumer: DependenciesByConsumer): MatrixCell[] {
  const cells: MatrixCell[] = [];
  let empty = 0;
  for (const { iri } of columns) {
    const paths = byConsumer.get(iri);
    if (!paths) {
      empty++;
      continue;
    }
    if (empty) cells.push({ span: empty });
    cells.push({ span: 1, paths: [...paths.values()] });
    empty = 0;
  }
  if (empty) cells.push({ span: empty });
  return cells;
}

/** Pivot the authored provider-to-consumer answer without resolving relationships again (Req 12.8, WD-53). */
export function readDependencyMatrix(
  model: EditableModel, question: ModelQuestion, answer: SparqlResult,
): DependencyMatrix | undefined {
  const results = reportBindings(model, question, answer, 'applicationDependencies');
  if (!results || (results.length && !results.some(row => namedIri(row.provider) && namedIri(row.consumer) && row.how?.value))) return;

  const known = reportElementIris(model);
  const providers = new Map<string, DependenciesByConsumer>();
  const consumers = new Set<string>();
  for (const row of results) {
    const provider = namedIri(row.provider);
    const consumer = namedIri(row.consumer);
    const how = row.how?.value;
    if (!provider || !consumer || !how || !known.has(provider) || !known.has(consumer)) continue;

    consumers.add(consumer);
    const byConsumer: DependenciesByConsumer = providers.get(provider) ?? new Map();
    providers.set(provider, byConsumer);
    const paths: Map<string, Dependency> = byConsumer.get(consumer) ?? new Map();
    byConsumer.set(consumer, paths);
    const howIri = namedIri(row.how);
    const viaIri = namedIri(row.via);
    const identity = JSON.stringify([howIri, how, viaIri]);
    if (!paths.has(identity)) {
      paths.set(identity, {
        label: howIri ? model.labelOf(howIri) : how,
        via: viaIri ? { label: model.labelOf(viaIri), link: known.has(viaIri) ? viaIri : undefined } : undefined,
      });
    }
  }
  const columns = [...consumers].map(iri => ({ iri, label: model.labelOf(iri) }));
  return {
    kind: 'dependency-matrix',
    columns,
    rows: [...providers].map(([iri, byConsumer]) => ({
      provider: { iri, label: model.labelOf(iri) }, cells: rowCells(columns, byConsumer),
    })),
    truncated: results.length >= REPORT_ROW_LIMIT,
  };
}

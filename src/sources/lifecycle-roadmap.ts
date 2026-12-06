import type { EditableModel } from '../model/editor-session';
import { lifecycleDateRoots, readElementLifecycle, type PhaseDate } from './element-lifecycle';
import { authoredPropertyFamily } from './inventory-named-values';

interface RoadmapDate {
  values: string[];
  day?: string;
}

export interface LifecycleRoadmapRow {
  element: { iri: string; label: string };
  stage: { label: string; current: boolean };
  phaseIri: string;
  start: RoadmapDate;
  end: RoadmapDate;
}

function endpoint(dates: readonly PhaseDate[], paths: ReadonlySet<string>): RoadmapDate {
  const terms = dates.filter(date => paths.has(date.path));
  const days = new Set(terms.map(date => date.day));
  return {
    values: [...new Set(terms.map(date => date.lexical))].sort(),
    day: days.size === 1 ? terms[0]?.day : undefined,
  };
}

/** Collect the same phase records shown on fact sheets (Req 12.11, WD-56). */
export function readLifecycleRoadmap(editor: EditableModel): LifecycleRoadmapRow[] {
  const startPaths = authoredPropertyFamily(editor, lifecycleDateRoots.start);
  const endPaths = authoredPropertyFamily(editor, lifecycleDateRoots.end);
  const { elements, unclassified } = editor.contents();
  const rows: LifecycleRoadmapRow[] = [];
  for (const element of [...elements, ...unclassified]) {
    const seen = new Set<string>();
    const progressions = readElementLifecycle(editor, element.iri, element.typeIri) ?? [];
    for (const { stages } of progressions) {
      for (const { iri: stageIri, label, current, phases } of stages) {
        for (const phase of phases) {
          const key = JSON.stringify([stageIri, phase.iri]);
          if (seen.has(key)) continue;
          seen.add(key);
          rows.push({
            element: { iri: element.iri, label: element.label },
            stage: { label, current },
            phaseIri: phase.iri,
            start: endpoint(phase.dates, startPaths),
            end: endpoint(phase.dates, endPaths),
          });
        }
      }
    }
  }
  return rows;
}

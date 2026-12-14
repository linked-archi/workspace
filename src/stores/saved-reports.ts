import type { ReportDefinition } from '../model/report-definition';
import { savedViewList, type SavedViewList } from './saved-view-list';

export type { ReportDefinition };

export interface SavedReport {
  readonly id: string;
  readonly name: string;
  readonly assets: string;
  readonly definition: ReportDefinition;
}

export interface SavedReportScope {
  readonly assets: string;
  readonly reports: SavedViewList<SavedReport>;
}

function copyReport(report: SavedReport): SavedReport {
  const definition = report.definition;
  return { ...report, definition: definition.kind === 'question'
    ? { ...definition, bindings: { ...definition.bindings } }
    : { ...definition } };
}

export const savedReportsForModel = savedViewList('linked-archi-workspace-reports', 'definitions', copyReport);

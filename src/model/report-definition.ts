import type { ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';

/** What a report's controls were set to: enough to show the same report again (Req 12.13). */
export type ReportDefinition =
  | { kind: 'question'; iri: string; bindings: Readonly<Record<string, string>>; tableOnly: boolean }
  | { kind: 'quality'; severity: ValidationSeverity | '' }
  | { kind: 'roadmap'; tableOnly: boolean }
  | { kind: 'portfolio'; horizontal: string; vertical: string };

const SEVERITIES: readonly unknown[] = ['', 'Violation', 'Warning', 'Info'] satisfies (ValidationSeverity | '')[];

/**
 * Reads a definition that another account, or another version of the workspace, wrote (Req 12.15). The answer
 * is a definition only for a kind this workspace knows with exactly that kind's settings: a record with a
 * setting this version does not read would otherwise open as a different report under the same name.
 */
export function readReportDefinition(value: unknown): ReportDefinition | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
  const record = value as Record<string, unknown>;
  const only = (...settings: string[]) => Object.keys(record).length === settings.length + 1
    && settings.every(setting => Object.hasOwn(record, setting));
  const text = (setting: unknown): setting is string => typeof setting === 'string' && setting !== '';
  switch (record.kind) {
    case 'question': {
      const { iri, bindings, tableOnly } = record;
      if (!only('iri', 'bindings', 'tableOnly') || !text(iri) || typeof tableOnly !== 'boolean'
        || typeof bindings !== 'object' || bindings === null || Array.isArray(bindings)
        || Object.values(bindings).some(binding => typeof binding !== 'string')) return;
      return { kind: 'question', iri, bindings: Object.fromEntries(Object.entries(bindings as Record<string, string>)), tableOnly };
    }
    case 'quality': {
      const { severity } = record;
      if (!only('severity') || !SEVERITIES.includes(severity)) return;
      return { kind: 'quality', severity: severity as ValidationSeverity | '' };
    }
    case 'roadmap': {
      const { tableOnly } = record;
      if (!only('tableOnly') || typeof tableOnly !== 'boolean') return;
      return { kind: 'roadmap', tableOnly };
    }
    case 'portfolio': {
      const { horizontal, vertical } = record;
      if (!only('horizontal', 'vertical') || !text(horizontal) || !text(vertical)) return;
      return { kind: 'portfolio', horizontal, vertical };
    }
  }
}

import type { Literal, Term } from '@rdfjs/types';
import { IRI, nn, triple } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { termOf, valueOf, type PropertyShape, type RdfValue } from '@linked.archi/kernel/property-shapes';
import type { RdfDiff } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import type { ValidationResult } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { InventorySpreadsheet } from '../sources/inventory-spreadsheet';
import { csvCellText } from '../sources/inventory-export';
import { isContactAddress } from './contact-details';
import type { EditableModel } from './editor-session';

export interface SpreadsheetColumns {
  readonly identity: string;
  readonly name: string;
  readonly type: string;
}

export interface SpreadsheetChange {
  readonly iri: string;
  readonly label: string;
  readonly row: number;
  readonly field: string;
  readonly path: string;
  readonly before?: RdfValue;
  readonly after: RdfValue;
}

export interface SpreadsheetPreview {
  readonly name: string;
  readonly changes: readonly SpreadsheetChange[];
  readonly findings: readonly ValidationResult[];
}

export function addedSpreadsheetFindings(before: readonly ValidationResult[], after: readonly ValidationResult[]): ValidationResult[] {
  const key = (finding: ValidationResult) => JSON.stringify([
    finding.focusNode.value, finding.resultPath.value, (finding.withinShape ?? finding.sourceShape).value,
    finding.sourceConstraintComponent?.value, finding.severity, finding.message,
  ]);
  const baseline = new Map<string, number>();
  for (const finding of before) {
    const id = key(finding);
    baseline.set(id, (baseline.get(id) ?? 0) + 1);
  }
  return after.filter(finding => {
    const id = key(finding);
    const count = baseline.get(id) ?? 0;
    if (!count) return true;
    baseline.set(id, count - 1);
    return false;
  });
}

const headingKey = (text: string) => text.trim().toLowerCase();
const langString = NAMESPACES.rdf + 'langString';

function literalValue(text: string, field: PropertyShape, existing: readonly Literal[], locale: string): Term {
  if (field.choices.length) {
    const matches = field.choices.filter(value => value.kind === 'literal' && value.value === text);
    if (matches.length !== 1) throw new Error('Enter one of the literal values allowed for this field.');
    return termOf(matches[0]);
  }
  const displayed = selectLocalizedLiteral(existing.filter(value => value.language), locale);
  const datatype = field.datatype ?? displayed?.datatype.value ?? existing[0]?.datatype.value;
  if (datatype && datatype !== langString) {
    const value = datatype === NAMESPACES.xsd + 'boolean' ? text.trim().toLowerCase() : text;
    return termOf({ kind: 'literal', value, datatype });
  }
  // Edit the language shown in the inventory and keep other translations as separate RDF terms.
  const requested = displayed?.language ?? locale;
  const tag = requested.toLowerCase();
  const permitted = !field.languages.length || field.languages.some(range =>
    range === '*' || tag === range.toLowerCase() || tag.startsWith(range.toLowerCase() + '-'));
  const language = permitted ? requested : field.languages[0];
  return termOf({ kind: 'literal', value: text, language });
}

export function prepareSpreadsheetEdits(model: EditableModel, sheet: InventorySpreadsheet, labels: SpreadsheetColumns) {
  const [header, ...rows] = sheet.rows;
  const titles = (header?.cells ?? []).map(text => text.trim());
  const keys = titles.map(headingKey);
  const identity = keys.flatMap((key, index) => key === headingKey(labels.identity) || key === 'iri' ? [index] : []);
  if (identity.length !== 1) throw new Error('The spreadsheet must have exactly one Identity or IRI column.');
  if (keys.some(key => !key) || new Set(keys).size !== keys.length) {
    throw new Error('Give each spreadsheet column one unique heading.');
  }
  if (!rows.length) throw new Error('The spreadsheet has no data rows.');

  const targets = new Set<string>();
  const mappedColumns = new Map<number, string>();
  const changes: SpreadsheetChange[] = [];
  const diff: RdfDiff = { added: [], removed: [] };
  for (const row of rows) {
    const iri = row.cells[identity[0]]?.trim();
    if (!iri || !model.canEditElement(iri)) {
      throw new Error('Row ' + row.number + ' must identify an editable element in the open model.');
    }
    if (targets.has(iri)) throw new Error('Row ' + row.number + ' repeats an element identity.');
    targets.add(iri);
    const fields = model.fields(iri);
    const seenFields = new Set<string>();
    const label = model.labelOf(iri);
    for (const [index, text] of row.cells.entries()) {
      if (!text.trim() || index === identity[0] || keys[index] === headingKey(labels.type)) continue;
      try {
        const title = titles[index];
        if (!title) throw new Error('Add a column heading for this cell.');
        const namedPath = keys[index] === headingKey(labels.name) ? IRI.prefLabel : title;
        const exact = fields.find(field => field.path === namedPath);
        const matches = exact ? [exact] : fields.filter(field => headingKey(field.label) === keys[index]);
        if (matches.length !== 1 || !matches[0].shapes.length) {
          throw new Error('Use a field label or property IRI declared for this element.');
        }
        const field = matches[0];
        if (seenFields.has(field.path) || (mappedColumns.has(index) && mappedColumns.get(index) !== field.path)) {
          throw new Error('Use a separate property IRI heading for each field.');
        }
        seenFields.add(field.path);
        mappedColumns.set(index, field.path);
        const display = field.path === IRI.prefLabel ? label : model.inventoryValue(iri, field.path);
        if (text === display || (sheet.format === 'csv' && text === csvCellText(display))) continue;

        const existing = model.propertyTerms(iri, field.path);
        if (field.unsupported.length || field.classIri || field.maxCount === 0
          || existing.some(term => term.termType !== 'Literal')) {
          throw new Error('Use the fact sheet to edit structured or reference values.');
        }
        if (isContactAddress(text)) throw new Error('Contact details are read-only.');
        const value = literalValue(text, field, existing as Literal[], model.locale);
        if (value.termType !== 'Literal') throw new Error('Enter a literal value.');
        const subject = nn(iri), predicate = nn(field.path);
        const proposal = triple(subject, predicate, value);
        const added = model.store.inner.canonical?.([proposal])[0] ?? proposal;
        const replaced = existing.filter(term => term.termType === 'Literal' && term.language === value.language);
        if (replaced.length > 1 || (!value.language && replaced.length !== existing.length)) {
          throw new Error('Use the fact sheet to edit multiple values.');
        }
        if (replaced[0]?.equals(added.object)) continue;
        diff.added.push(added);
        if (replaced.length) diff.removed.push(triple(subject, predicate, replaced[0]));
        changes.push({ iri, label, row: row.number, field: field.label, path: field.path,
          before: replaced.length ? valueOf(replaced[0]) : undefined, after: valueOf(added.object) });
      } catch (error) {
        const location = titles[index] || 'column ' + (index + 1);
        throw new Error('Row ' + row.number + ', ' + location + '. ' + (error instanceof Error ? error.message : String(error)));
      }
    }
  }
  model.store.inner.check?.(diff.added);
  return { changes, diff };
}

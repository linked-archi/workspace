import { fitsDatatype } from '@linked.archi/kernel/model-manager/custom-properties.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { PropertyShape } from '@linked.archi/kernel/property-shapes';
import type { EditableModel } from '../model/editor-session';

const numericDatatypes = new Set([
  'decimal', 'float', 'double', 'integer', 'long', 'int', 'short', 'byte',
  'nonNegativeInteger', 'positiveInteger', 'nonPositiveInteger', 'negativeInteger',
  'unsignedLong', 'unsignedInt', 'unsignedShort', 'unsignedByte',
].map(name => NAMESPACES.xsd + name));

export interface PortfolioAxis {
  path: string;
  label: string;
}

interface PortfolioProfile {
  axes: PortfolioAxis[];
  fieldsByType: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

interface PortfolioNumber {
  lexical: string;
  value: number;
}

export interface PortfolioRow {
  iri: string;
  label: string;
  x: PortfolioNumber;
  y: PortfolioNumber;
}

function numericField(field: PropertyShape): field is PropertyShape & { datatype: string } {
  return !!field.datatype && numericDatatypes.has(field.datatype) && field.maxCount !== 0 && !field.unsupported.length;
}

/** A pair is available only if the authored shapes allow both fields on a common element type (WD-57). */
export function readPortfolioProfile(editor: EditableModel): PortfolioProfile {
  const { elements, unclassified } = editor.contents();
  const types = new Set([
    ...editor.types().map(type => type.iri),
    ...elements.map(element => element.typeIri),
    ...unclassified.map(element => element.typeIri),
  ]);
  const axes = new Map<string, PortfolioAxis>();
  const fieldsByType = new Map<string, ReadonlyMap<string, string>>();
  for (const type of types) {
    const fields = editor.inventoryFields(type).filter(numericField);
    const datatypes = new Map(fields.map(field => [field.path, field.datatype]));
    if (datatypes.size < 2) continue;
    fieldsByType.set(type, datatypes);
    for (const { path, label } of fields) if (!axes.has(path)) axes.set(path, { path, label });
  }
  return { axes: [...axes.values()].sort((a, b) => a.label.localeCompare(b.label) || a.path.localeCompare(b.path)), fieldsByType };
}

export function compatiblePortfolioAxes(profile: PortfolioProfile, path: string): PortfolioAxis[] {
  const compatible = new Set<string>();
  for (const fields of profile.fieldsByType.values()) {
    if (fields.has(path)) for (const other of fields.keys()) compatible.add(other);
  }
  compatible.delete(path);
  return profile.axes.filter(axis => compatible.has(axis.path));
}

function readNumber(editor: EditableModel, iri: string, path: string, datatype: string): PortfolioNumber | undefined {
  const terms = editor.propertyTerms(iri, path);
  const term = terms[0];
  if (terms.length !== 1 || term?.termType !== 'Literal' || term.datatype.value !== datatype) return;
  const text = term.value.trim();
  if (!fitsDatatype(text, datatype)) return;
  const number = Number(text);
  const value = datatype === NAMESPACES.xsd + 'float' ? Math.fround(number) : number;
  if (Number.isFinite(value)) return { value, lexical: term.value };
}

export function readPortfolio(editor: EditableModel, profile: PortfolioProfile, x: string, y: string) {
  const rows: PortfolioRow[] = [];
  if (x === y) return { rows, omitted: 0 };
  let omitted = 0;
  const { elements, unclassified } = editor.contents();
  for (const { iri, label, typeIri } of [...elements, ...unclassified]) {
    const fields = profile.fieldsByType.get(typeIri);
    const xType = fields?.get(x);
    const yType = fields?.get(y);
    if (!xType || !yType) continue;
    const horizontal = readNumber(editor, iri, x, xType);
    const vertical = readNumber(editor, iri, y, yType);
    if (horizontal && vertical) rows.push({ iri, label, x: horizontal, y: vertical });
    else omitted++;
  }
  return { rows, omitted };
}

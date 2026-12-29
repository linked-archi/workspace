import { unzipSync } from 'fflate';

export interface SpreadsheetRow {
  readonly number: number;
  readonly cells: readonly string[];
}

export interface InventorySpreadsheet {
  readonly format: 'csv' | 'xlsx';
  readonly rows: readonly SpreadsheetRow[];
}

const byteLimit = 8 * 1024 * 1024;
const xmlLimit = 24 * 1024 * 1024;
const rowLimit = 10_001; // One header and the 10,000 elements of the local inventory target (Req 6.8).
const columnLimit = 256;

/**
 * Returns the character between the cells of a CSV file: a comma, a semicolon or a tab. Excel saves semicolons where
 * the comma is the decimal mark, as in most of Europe. The first line that has one of the three outside quotation marks
 * decides, by the one it has most often. Returns a comma if no line has one.
 */
function csvSeparator(text: string): string {
  const counts = new Map([[',', 0], [';', 0], ['\t', 0]]);
  let quoted = false;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    if (quoted) continue;
    const count = counts.get(character);
    if (count !== undefined) counts.set(character, count + 1);
    else if ((character === '\n' || character === '\r') && [...counts.values()].some(Boolean)) break;
  }
  return [...counts].reduce((most, next) => next[1] > most[1] ? next : most)[0];
}

function readCsv(text: string): SpreadsheetRow[] {
  const rows: SpreadsheetRow[] = [];
  const separator = csvSeparator(text);
  const field = new RegExp('"(?:[^"]|"")*"|[^"' + separator + '\\r\\n]*', 'y');
  let offset = 0;
  while (offset < text.length) {
    const cells: string[] = [];
    for (;;) {
      field.lastIndex = offset;
      const value = field.exec(text)?.[0] ?? '';
      offset += value.length;
      cells.push(value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value);
      if (cells.length > columnLimit) throw new Error('The spreadsheet has more than 256 columns.');
      const delimiter = text[offset++];
      if (delimiter === separator) continue;
      if (delimiter === '\r' && text[offset] === '\n') offset++;
      if (delimiter !== undefined && delimiter !== '\r' && delimiter !== '\n') {
        throw new Error('Invalid CSV quoting on row ' + (rows.length + 1) + '.');
      }
      break;
    }
    rows.push({ number: rows.length + 1, cells });
    if (rows.length > rowLimit) throw new Error('The spreadsheet has more than 10,000 data rows.');
  }
  return rows;
}

function child(element: Element | undefined, name: string): Element | undefined {
  return Array.from(element?.children ?? []).find(item => item.localName === name);
}

function readXml(bytes: Uint8Array | undefined, root: string): Element {
  if (!bytes) throw new Error('The workbook is missing its ' + root + ' XML.');
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/<!DOCTYPE/i.test(xml)) throw new Error('XML document type declarations are not supported.');
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.documentElement.localName !== root || document.getElementsByTagNameNS('*', 'parsererror').length) {
    throw new Error('Invalid ' + root + ' XML in the workbook.');
  }
  return document.documentElement;
}

function workbookPart(relation: Element): string {
  const target = relation.getAttribute('Target');
  if (!target || relation.getAttribute('TargetMode') === 'External') {
    throw new Error('The workbook needs a local worksheet and local strings.');
  }
  const url = new URL(target, 'https://workbook.invalid/xl/workbook.xml');
  if (url.origin !== 'https://workbook.invalid' || url.search || url.hash || !url.pathname.startsWith('/xl/')) {
    throw new Error('The workbook refers to an unsupported package path.');
  }
  return decodeURIComponent(url.pathname.slice(1));
}

function excelText(element: Element | undefined): string {
  // Read plain and rich text in order. Phonetic annotations are separate from the cell value.
  const text = Array.from(element?.children ?? []).map(item => {
    if (item.localName === 't') return item.textContent;
    if (item.localName === 'r') return child(item, 't')?.textContent;
    return '';
  }).join('');
  return text.replace(/_x([\da-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function readCells(row: Element, number: number, strings: readonly string[]): string[] {
  const cells: string[] = [];
  for (const cell of row.children) {
    if (cell.localName !== 'c') continue;
    const reference = cell.getAttribute('r');
    const coordinate = reference && /^([A-Z]{1,3})([1-9]\d*)$/.exec(reference);
    if (reference && (!coordinate || Number(coordinate[2]) !== number)) {
      throw new Error('Invalid Excel cell address on row ' + number + '.');
    }
    const column = coordinate
      ? [...coordinate[1]].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1
      : cells.length;
    if (column < cells.length || column >= columnLimit) {
      throw new Error('Excel columns must be in order and within the first 256 columns.');
    }
    const type = cell.getAttribute('t');
    if (child(cell, 'f') || type === 'e') throw new Error('Replace the formula or cell error on row ' + number + ' with its value.');
    const raw = child(cell, 'v')?.textContent ?? '';
    if (type === 'inlineStr') cells[column] = excelText(child(cell, 'is'));
    else if (type === 's') {
      if (!/^\d+$/.test(raw) || Number(raw) >= strings.length) throw new Error('Invalid Excel shared string on row ' + number + '.');
      cells[column] = strings[Number(raw)];
    } else if (type === 'b') {
      if (raw !== '0' && raw !== '1') throw new Error('Invalid Excel boolean on row ' + number + '.');
      cells[column] = raw === '1' ? 'true' : 'false';
    } else cells[column] = raw;
  }
  return Array.from(cells, value => value ?? '');
}

function readExcel(bytes: Uint8Array): SpreadsheetRow[] {
  if (bytes.length < 22) throw new Error('Open a valid XLSX workbook.');
  let remaining = xmlLimit;
  function unpack(paths: readonly string[]) {
    const seen = new Set<string>();
    return unzipSync(bytes, { filter: ({ name, originalSize, size }) => {
      if (!paths.includes(name)) return false;
      if (seen.has(name)) throw new Error('The workbook has duplicate XML parts.');
      seen.add(name);
      remaining -= Math.max(originalSize, size);
      if (remaining < 0) throw new Error('The workbook expands beyond the 24 MiB import limit.');
      return true;
    } });
  }

  const workbookPath = 'xl/workbook.xml';
  const relationsPath = 'xl/_rels/workbook.xml.rels';
  const parts = unpack([workbookPath, relationsPath]);
  const sheets = Array.from(child(readXml(parts[workbookPath], 'workbook'), 'sheets')?.children ?? []);
  if (sheets.length !== 1 || sheets[0].localName !== 'sheet') throw new Error('Import an XLSX workbook with one worksheet.');
  const sheetId = Array.from(sheets[0].attributes).find(attribute => attribute.localName === 'id' && attribute.namespaceURI)?.value;
  const relations = Array.from(readXml(parts[relationsPath], 'Relationships').children);
  const relation = relations.find(item => item.getAttribute('Id') === sheetId && item.getAttribute('Type')?.endsWith('/worksheet'));
  if (!relation) throw new Error('The workbook has no readable worksheet.');
  const sheetPath = workbookPart(relation);
  const shared = relations.find(item => item.getAttribute('Type')?.endsWith('/sharedStrings'));
  const sharedPath = shared ? workbookPart(shared) : undefined;
  const data = unpack(sharedPath ? [sheetPath, sharedPath] : [sheetPath]);
  const strings = sharedPath ? Array.from(readXml(data[sharedPath], 'sst').children)
    .filter(item => item.localName === 'si').map(excelText) : [];
  const sheetData = child(readXml(data[sheetPath], 'worksheet'), 'sheetData');
  const rows: SpreadsheetRow[] = [];
  let previous = 0;
  for (const row of sheetData?.children ?? []) {
    if (row.localName !== 'row') continue;
    const number = Number(row.getAttribute('r') ?? previous + 1);
    if (!Number.isSafeInteger(number) || number <= previous || number > 1_048_576) {
      throw new Error('Invalid Excel row numbering.');
    }
    rows.push({ number, cells: readCells(row, number, strings) });
    if (rows.length > rowLimit) throw new Error('The spreadsheet has more than 10,000 data rows.');
    previous = number;
  }
  return rows;
}

export async function readInventorySpreadsheet(file: Pick<File, 'name' | 'size' | 'arrayBuffer'>): Promise<InventorySpreadsheet> {
  if (file.size > byteLimit) throw new Error('The spreadsheet exceeds the 8 MiB import limit.');
  const format = file.name.toLowerCase().split('.').at(-1);
  if (format !== 'csv' && format !== 'xlsx') throw new Error('Choose a CSV or XLSX file.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const rows = format === 'xlsx' ? readExcel(bytes) : readCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  return { format, rows: rows.filter(row => row.cells.some(value => value.trim())) };
}

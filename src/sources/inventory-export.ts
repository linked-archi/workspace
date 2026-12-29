import { strToU8, zipSync } from 'fflate';

type Rows = readonly (readonly string[])[];

export function csvCellText(value: string): string {
  // Spreadsheet applications can treat values in CSV as formulas (Req 6.6).
  return /^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" + value : value;
}

/**
 * Returns the text of a CSV file with one line for each row. The text starts with a byte order mark, because Excel
 * reads accented letters wrongly in a CSV file without one (Req 6.6).
 */
export function tableCsv(rows: Rows): string {
  const cell = (value: string) => '"' + csvCellText(value).replaceAll('"', '""') + '"';
  return '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}

export { tableCsv as inventoryCsv };

const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships';
const contents = 'http://schemas.openxmlformats.org/package/2006/content-types';

function cellText(value: string): string {
  return value.replace(/_x[\da-f]{4}_/gi, match => `_x005F_${match.slice(1)}`)
    .replace(/[\u0000-\u0008\u000b-\u000d\u000e-\u001f\ufffe\uffff]/g,
      char => `_x${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function inventoryExcel(rows: Rows): Blob {
  // Explicit inline strings retain the displayed values, including IDs with leading zeros.
  const sheetRows = rows.map(row => '<row>' + row.map(value =>
    `<c t="inlineStr"><is><t xml:space="preserve">${cellText(value)}</t></is></c>`).join('') + '</row>').join('');
  const parts = {
    '[Content_Types].xml': `<Types xmlns="${contents}">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageRelations}">
      <Relationship Id="rId1" Type="${relations}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${spreadsheet}" xmlns:r="${relations}">
      <sheets><sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageRelations}">
      <Relationship Id="rId1" Type="${relations}/worksheet" Target="worksheets/sheet1.xml"/>
    </Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${spreadsheet}"><sheetData>${sheetRows}</sheetData></worksheet>`,
  };
  const archive = zipSync(Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)])));
  return new Blob([new Uint8Array(archive)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

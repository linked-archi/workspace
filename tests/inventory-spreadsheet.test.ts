import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { inventoryCsv, inventoryExcel } from '../src/sources/inventory-export';
import { readInventorySpreadsheet } from '../src/sources/inventory-spreadsheet';

function fromBytes(name: string, bytes: Uint8Array): Pick<File, 'name' | 'size' | 'arrayBuffer'> {
  return { name, size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}

function bytesOf(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

function workbook(sheet: string) {
  const namespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zipSync({
    'xl/workbook.xml': strToU8('<workbook xmlns:r="' + namespace + '"><sheets><sheet r:id="sheet"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships>'
      + '<Relationship Id="sheet" Type="' + namespace + '/worksheet" Target="/xl/worksheets/data.xml"/>'
      + '<Relationship Id="strings" Type="' + namespace + '/sharedStrings" Target="text.xml"/>'
      + '</Relationships>'),
    'xl/text.xml': strToU8('<sst><si><t>IRI</t></si><si><r><t>Plain</t></r><r><t> text</t></r></si></sst>'),
    'xl/worksheets/data.xml': strToU8('<worksheet><sheetData>' + sheet + '</sheetData></worksheet>'),
  });
}

describe('inventory spreadsheet readers', () => {
  it('reads the workspace CSV with a BOM, quoted commas, embedded quotes and newlines', async () => {
    const rows = [['Identity', 'Name'], ['urn:item', 'Entrée, "sud"\r\nBruxelles']];
    const file = fromBytes('shop.CSV', strToU8('\ufeff' + inventoryCsv(rows)));
    expect(await readInventorySpreadsheet(file)).toEqual({
      format: 'csv', rows: rows.map((cells, index) => ({ cells, number: index + 1 })),
    });
    await expect(readInventorySpreadsheet(fromBytes('bad.csv', strToU8('IRI,Name\nurn:item,"unclosed'))))
      .rejects.toThrow(/row 2/);
  });

  it('reads the workspace XLSX inline strings without changing whitespace, Unicode or escaped text', async () => {
    const rows = [['Identity', 'Name'], ['urn:item', '  Déjà vu\r\n_x000D_ & < >  ']];
    const bytes = new Uint8Array(await bytesOf(inventoryExcel(rows)));
    expect(await readInventorySpreadsheet(fromBytes('inventory.xlsx', bytes))).toEqual({
      format: 'xlsx', rows: rows.map((cells, index) => ({ cells, number: index + 1 })),
    });
  });

  it('resolves workbook relations, shared text, sparse columns and boolean cells', async () => {
    const bytes = workbook('<row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c></row>'
      + '<row r="5"><c r="A5" t="inlineStr"><is><t>urn:item</t></is></c><c r="C5" t="b"><v>0</v></c></row>');
    expect((await readInventorySpreadsheet(fromBytes('excel.xlsx', bytes))).rows).toEqual([
      { number: 2, cells: ['IRI', '', 'Plain text'] },
      { number: 5, cells: ['urn:item', '', 'false'] },
    ]);
    const formula = workbook('<row><c><f>1+1</f><v>2</v></c></row>');
    await expect(readInventorySpreadsheet(fromBytes('formula.xlsx', formula))).rejects.toThrow(/formula.*row 1/);
  });
});

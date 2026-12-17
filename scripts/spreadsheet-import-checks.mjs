import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** The Shop names the import changes, by the name each element has before it. */
export const importedNames = { Customer: 'Shop customer', 'Gift wrapping': 'Gift wrapping service' };

/**
 * Export the inventory as CSV, change two names in the file and import it. The preview lists the two field
 * changes, and applying them is one edit of the draft (Req 6.6).
 */
export async function importShopNames(workspace) {
  const page = workspace.page();
  await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  const control = workspace.getByRole('button', { name: 'Spreadsheet', exact: true });
  await control.click();
  const pending = page.waitForEvent('download');
  await workspace.getByRole('button', { name: 'Export CSV', exact: true }).click();
  let sheet = (await readFile(await (await pending).path())).toString('utf8');
  for (const [before, after] of Object.entries(importedNames)) {
    const cell = `"${before}"`;
    assert.equal(sheet.split(cell).length, 2, `The export names ${before} once`);
    sheet = sheet.replace(cell, `"${after}"`);
  }

  await control.click();
  await workspace.getByRole('button', { name: 'Import…', exact: true }).click();
  const dialog = workspace.getByRole('dialog', { name: 'Import spreadsheet', exact: true });
  await dialog.getByLabel('Spreadsheet file', { exact: true }).setInputFiles({
    name: 'inventory.csv', mimeType: 'text/csv', buffer: Buffer.from(sheet),
  });
  await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();
  await dialog.getByRole('heading', { name: 'Review spreadsheet changes', exact: true }).waitFor();
  await dialog.getByText('2 field changes to review', { exact: true }).waitFor();
  for (const after of Object.values(importedNames)) {
    await dialog.getByRole('cell', { name: `${after} (en)`, exact: true }).waitFor();
  }
  await dialog.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await checkImportedNames(workspace);
}

/** A session shows the imported names in Inventory: the draft's after the import, a version's after publication. */
export async function checkImportedNames(workspace) {
  for (const after of Object.values(importedNames)) {
    await workspace.getByRole('link', { name: after, exact: true }).waitFor();
  }
}

/** A reviewer sees each imported value beside the value it replaces. Review words a text value in quotation marks. */
export async function checkImportInReview(workspace) {
  const cell = text => workspace.page().getByRole('cell', { name: `“${text}”`, exact: true });
  for (const [before, after] of Object.entries(importedNames)) {
    const change = workspace.locator('.law-review-change').filter({
      has: workspace.page().getByRole('heading', { name: after, exact: true }),
    });
    await change.getByRole('row').filter({ has: cell(before) }).filter({ has: cell(after) }).waitFor();
  }
}

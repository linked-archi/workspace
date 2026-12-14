import assert from 'node:assert/strict';

// Two questions of the bundled ArchiMate 4.0 metamodel whose answers on the Shop follow the version that is
// open: the seed shows Hosting and Shop server in no view, and one application provides for another.
const unshown = 'Which elements appear in no view?';
const dependencies = 'Which applications depend on which?';
const definition = 'Elements in no view';
const unshownInSeed = ['Hosting', 'Shop server'];

async function ask(workspace, question) {
  await workspace.getByRole('link', { name: 'Reports', exact: true }).click();
  await workspace.getByRole('combobox', { name: 'Model question', exact: true }).selectOption({ label: question });
  await workspace.getByRole('button', { name: 'Run report', exact: true }).click();
}

async function checkProvider(workspace, provider) {
  await ask(workspace, dependencies);
  const matrix = workspace.getByRole('table', { name: 'Application dependency matrix', exact: true });
  await matrix.getByRole('rowheader', { name: provider, exact: true }).waitFor();
  await matrix.getByRole('columnheader', { name: 'Web shop', exact: true }).waitFor();
  await matrix.getByRole('link', { name: 'Card payment', exact: true }).waitFor();
  assert.equal(await matrix.getByRole('rowheader').count(), 1, 'One application provides for another');
}

/**
 * A session answers from the version it has open, whatever has been published since (Req 12.2). On the seed,
 * Payments provides for Web shop and two elements are in no view. The second question is kept as a private
 * definition (Req 12.13).
 */
export async function checkSeedReports(workspace) {
  await checkProvider(workspace, 'Payments');
  await ask(workspace, unshown);
  await workspace.getByText('2 rows (at most 200)', { exact: true }).waitFor();
  for (const label of unshownInSeed) await workspace.getByRole('cell', { name: label, exact: true }).waitFor();
  const saved = workspace.getByRole('region', { name: 'Saved reports', exact: true });
  await saved.getByRole('textbox', { name: 'Report name', exact: true }).fill(definition);
  await saved.getByRole('button', { name: 'Save definition', exact: true }).click();
  await saved.getByText(`Saved ${definition}.`, { exact: true }).waitFor();
}

/**
 * After a refresh the kept definition answers from the published version: the diagram made from Hosting and
 * Shop server leaves no element out of every view, and the provider carries its new name.
 */
export async function checkPublishedReports(workspace, provider) {
  await workspace.getByRole('link', { name: 'Reports', exact: true }).click();
  const saved = workspace.getByRole('region', { name: 'Saved reports', exact: true });
  await saved.getByRole('combobox', { name: 'Saved report', exact: true }).selectOption({ label: definition });
  await saved.getByRole('button', { name: 'Open report', exact: true }).click();
  await saved.getByText(`Opened ${definition}. Run the report to see the current result.`, { exact: true }).waitFor();
  await workspace.getByRole('button', { name: 'Run report', exact: true }).click();
  await workspace.getByText('0 rows (at most 200)', { exact: true }).waitFor();
  await workspace.getByText('No rows returned.', { exact: true }).waitFor();
  await checkProvider(workspace, provider);
}

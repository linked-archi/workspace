import assert from 'node:assert/strict';

// The members of a hosted workspace share report definitions for a model (Req 12.15). The question is one of the
// bundled ArchiMate 4.0 metamodel whose answer on the Shop follows the version that is open.
const unshown = 'Which elements appear in no view?';
export const sharedReportName = 'Elements in no view, for the team';

const saved = workspace => workspace.getByRole('region', { name: 'Saved reports', exact: true });
const shared = workspace => workspace.getByRole('region', { name: 'Shared reports', exact: true });
const choice = list => list.getByRole('combobox', { name: 'Shared report', exact: true });
/** Returns `text` as a pattern that matches that text and nothing else. */
const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * The line that says who shared the selected definition. With `sharer`, it names that member as the other members see
 * the account. Without it, it names anybody but the account itself.
 */
const sharedBy = (list, sharer) => list.getByText(sharer === undefined ? /^(?!You )\S.* shared this on /
  : new RegExp(`^${literal(sharer)} shared this on `));

async function reload(workspace) {
  await workspace.getByRole('link', { name: 'Reports', exact: true }).click();
  const list = shared(workspace);
  await list.getByRole('button', { name: 'Reload shared reports', exact: true }).click();
  return list;
}

/**
 * An account that may share answers a question, keeps it as a private definition and shares that with the
 * model's members. The shared list then names the definition as this account's own, which it may remove.
 */
export async function shareUnshownElements(workspace) {
  await workspace.getByRole('link', { name: 'Reports', exact: true }).click();
  await workspace.getByRole('combobox', { name: 'Model question', exact: true }).selectOption({ label: unshown });
  await workspace.getByRole('button', { name: 'Run report', exact: true }).click();
  await workspace.getByText(/^\d+ rows \(at most 200\)$/).waitFor();
  const kept = saved(workspace);
  await kept.getByRole('textbox', { name: 'Report name', exact: true }).fill(sharedReportName);
  await kept.getByRole('button', { name: 'Save definition', exact: true }).click();
  await kept.getByText(`Saved ${sharedReportName}.`, { exact: true }).waitFor();
  await kept.getByRole('button', { name: 'Share report', exact: true }).click();
  await kept.getByText(`Shared ${sharedReportName} with the members who can open this model.`, { exact: true }).waitFor();
  const list = shared(workspace);
  await choice(list).selectOption({ label: sharedReportName });
  await list.getByText(/^You shared this on /).waitFor();
  await list.getByRole('button', { name: 'Remove shared report', exact: true }).waitFor();
}

/**
 * A member who only reads the model finds the definition, opens it and runs it on the version that member has
 * open, where `rows` elements are in no view. The list says who shared it: `sharer`, when the caller gives the name
 * that the other members see. The member is offered no way to share or to remove.
 */
export async function checkSharedReport(workspace, rows, sharer) {
  const list = await reload(workspace);
  await choice(list).selectOption({ label: sharedReportName });
  await sharedBy(list, sharer).waitFor();
  assert.equal(await list.getByRole('button', { name: 'Remove shared report', exact: true }).count(), 0);
  assert.equal(await saved(workspace).getByRole('button', { name: 'Share report', exact: true }).count(), 0);
  await list.getByRole('button', { name: 'Open shared report', exact: true }).click();
  await list.getByText(`Opened ${sharedReportName}. Run the report to see the current result.`, { exact: true }).waitFor();
  await workspace.getByRole('button', { name: 'Run report', exact: true }).click();
  await workspace.getByText(`${rows} rows (at most 200)`, { exact: true }).waitFor();
}

/** An account that manages the list removes another account's definition, in two steps. */
export async function removeSharedReport(workspace, sharer) {
  const list = await reload(workspace);
  await choice(list).selectOption({ label: sharedReportName });
  await sharedBy(list, sharer).waitFor();
  await list.getByRole('button', { name: 'Remove shared report', exact: true }).click();
  await list.getByRole('button', { name: 'Remove for all members', exact: true }).click();
  await list.getByText(`Removed ${sharedReportName} from the shared reports.`, { exact: true }).waitFor();
  await list.getByText('No shared reports for this model.', { exact: true }).waitFor();
}

/** Another member's list no longer offers the definition once it is read again. */
export async function checkSharedReportRemoved(workspace) {
  const list = await reload(workspace);
  await list.getByText('No shared reports for this model.', { exact: true }).waitFor();
}

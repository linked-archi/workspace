import assert from 'node:assert/strict';

// An administrator of a hosted workspace publishes, in Administration, a metamodel set that an authoring tool
// generated under the workspace's address (Req 14.5), and puts a model on a published set by a change of that
// model (Req 14.6). A file is given as Playwright takes it: a path, or `{ name, mimeType, buffer }`.
const notice = 'Anyone who has a document\'s address can read the document there, without signing in. ' +
  'A published set cannot be changed or removed on this screen.';
const held = 'This address already holds a set. The same documents again change nothing. Different documents are refused.';
const adoptHelp = 'Adopting a set opens a draft of this branch that declares the set\'s metamodels. Nothing is sent until the ' +
  'draft is submitted, and the model is on the set once that change is published. A model takes one set.';
const adopting = 'The draft declares the metamodels of this set. Check it under Review changes and submit it: the model is ' +
  'on the set once the change is published. Discarding the draft ends the adoption.';
const untilPublished = 'Once it is published, every later version of this branch is read and checked with that set. ' +
  'Until then, terms of the set are shown here by their addresses.';

const section = workspace => workspace.getByRole('region', { name: 'Metamodel sets', exact: true });
const publish = panel => panel.getByRole('button', { name: 'Publish', exact: true });
const confirmation = panel => panel.getByRole('checkbox', { name: 'These documents may be read by anyone', exact: true });
const table = (panel, column) => panel.getByRole('table')
  .filter({ has: panel.page().getByRole('columnheader', { name: column, exact: true }) });
const rows = async list => (await list.getByRole('row').evaluateAll(found =>
  found.map(row => [...row.children].map(cell => cell.textContent.replace(/\s+/g, ' ').trim())))).slice(1);
const reload = panel => panel.getByRole('button', { name: 'Reload sets', exact: true });
const adopt = panel => panel.getByRole('button', { name: /^Adopt the set at / });
// The row of the published set at an address.
const published = (panel, namespace) => table(panel, 'Published').getByRole('row')
  .filter({ has: panel.page().getByRole('cell', { name: namespace, exact: true }) });

const texts = async found => (await found.allInnerTexts()).map(text => text.replace(/\s+/g, ' ').trim());

/** The section says this, and nothing else, in the given role. */
async function said(panel, role, text) {
  await panel.getByText(text, { exact: true }).waitFor();
  assert.deepEqual(await texts(panel.getByRole(role)), [text]);
}

async function choose(workspace, files) {
  const panel = section(workspace);
  await panel.getByLabel('Turtle files', { exact: true }).setInputFiles(files);
  return panel;
}

/** Administration's section, with the list as the platform has it now. */
export async function openMetamodelSets(workspace) {
  await workspace.getByRole('link', { name: 'Administration', exact: true }).click();
  const panel = section(workspace);
  await reload(panel).click();
  await reload(panel).and(panel.locator('button:enabled')).waitFor();
  return panel;
}

/** A workspace that has published nothing, for an account that may publish: where a set's documents belong. */
export async function checkNoMetamodelSets(workspace, workspaceNamespace) {
  const panel = await openMetamodelSets(workspace);
  await panel.getByText('This workspace has published no metamodel set.', { exact: true }).waitFor();
  await panel.getByText(`Each document's address is under ${workspaceNamespace}, as extension/version/document.`).waitFor();
  assert.equal(await panel.getByRole('table').count(), 0);
  assert.equal(await publish(panel).count(), 0);
  assert.equal(await confirmation(panel).count(), 0);
}

/** Files that are not a set are told in the section, each problem in words, and nothing is offered to send. */
export async function checkMetamodelSetProblems(workspace, files, problems) {
  const panel = await choose(workspace, files);
  const told = panel.getByRole('alert').getByRole('listitem');
  await told.first().waitFor();
  assert.deepEqual(await told.allInnerTexts(), problems);
  assert.equal(await publish(panel).count(), 0);
  assert.equal(await confirmation(panel).count(), 0);
  assert.equal(await panel.getByText(notice, { exact: true }).count(), 0);
}

/**
 * Chooses the files and reads what the section says they are before anything is sent: the metamodel they
 * declare, the address of the set and each file with the address it is answered at. Sending is offered once
 * the public reading is confirmed. Returns the control that sends the files.
 */
export async function chooseMetamodelSet(workspace, files, { metamodel, manifestIri, namespace, documents, addressHeld = false }) {
  const panel = await choose(workspace, files);
  const summary = panel.getByRole('definition');
  await summary.filter({ hasText: manifestIri }).waitFor();
  assert.deepEqual(await texts(summary), [`${metamodel} ${manifestIri}`, namespace]);
  assert.deepEqual(await rows(table(panel, 'Answered at')),
    [...documents].sort((left, right) => left.name < right.name ? -1 : 1).map(({ name, address }) => [name, address]));
  assert.equal(await panel.getByRole('alert').count(), 0);
  assert.equal(await panel.getByText(held, { exact: true }).count(), addressHeld ? 1 : 0);
  await panel.getByText(notice, { exact: true }).waitFor();
  const send = publish(panel);
  assert.equal(await confirmation(panel).isChecked(), false);
  assert.equal(await send.isDisabled(), true, 'Nothing is sent before the public reading is confirmed');
  await confirmation(panel).check();
  assert.equal(await send.isEnabled(), true);
  return send;
}

/** The platform holds the set: the section says where, lists it once and has let go of the files. */
export async function checkMetamodelSetPublished(workspace, { metamodel, version, manifestIri, namespace, documents }, again = false) {
  const panel = section(workspace);
  await said(panel, 'status', again ? `This set is already published at ${namespace}.` : `Published at ${namespace}.`);
  const listed = await rows(table(panel, 'Published'));
  assert.equal(listed.length, 1);
  assert.deepEqual(listed[0].slice(0, 3), [`${metamodel}, version ${version} ${manifestIri}`, namespace, String(documents.length)]);
  // No model of the workspace is on the set yet.
  assert.equal(await panel.getByText('The open version uses this set', { exact: true }).count(), 0);
  assert.equal(await table(panel, 'Answered at').count(), 0);
  assert.equal(await confirmation(panel).count(), 0);
  assert.equal(await panel.getByRole('alert').count(), 0);
}

/** The platform did not take the set and said why: its sentence is on the screen, and the files stay. */
export async function checkMetamodelSetRefused(workspace, reason) {
  const panel = section(workspace);
  await panel.getByText(reason, { exact: true }).waitFor();
  assert.deepEqual(await texts(panel.getByRole('alert')), [`The platform did not take the set. ${reason}`]);
  assert.equal(await confirmation(panel).isChecked(), true);
  assert.equal(await table(panel, 'Answered at').count(), 1);
}

/** The address holds other documents: the platform keeps what it has, and the section says so. */
export async function checkMetamodelSetTaken(workspace) {
  const panel = section(workspace);
  await said(panel, 'alert', 'The set\'s address already holds different documents. A set is published once at its address.');
  assert.equal((await rows(table(panel, 'Published'))).length, 1);
}

/** The section lists the set and offers the open model none: by this account, or because the model is on a set. */
async function checkNoAdoption(panel, namespace) {
  await published(panel, namespace).waitFor();
  assert.equal(await adopt(panel).count(), 0);
  assert.equal(await panel.getByRole('columnheader', { name: 'Open model', exact: true }).count(), 0);
  assert.equal(await panel.getByText(adoptHelp, { exact: true }).count(), 0);
}

/** An account or a model that takes no set is offered none, and the set is listed all the same. */
export async function checkAdoptionNotOffered(workspace, namespace) {
  const panel = await openMetamodelSets(workspace);
  await checkNoAdoption(panel, namespace);
  assert.equal(await panel.getByText('The open version uses this set', { exact: true }).count(), 0);
}

/**
 * Adopt opens a draft of the open model on the set at this address. The section says what adopting does before
 * it is asked for, and what follows once the draft is open: the draft is checked and submitted under Review
 * changes. The row of the set says that the open draft adopts it, and no set is offered to that draft.
 */
export async function adoptMetamodelSet(workspace, namespace) {
  const panel = await openMetamodelSets(workspace);
  await panel.getByText(adoptHelp, { exact: true }).waitFor();
  assert.equal(await panel.getByText('The open version uses this set', { exact: true }).count(), 0);
  const control = panel.getByRole('button', { name: `Adopt the set at ${namespace} for the open model`, exact: true });
  assert.equal(await control.innerText(), 'Adopt');
  await control.click();
  await panel.getByText(adopting, { exact: true }).waitFor();
  // The list is read again for the draft, which is another open model.
  await reload(panel).and(panel.locator('button:enabled')).waitFor();
  await said(panel, 'status', adopting);
  await published(panel, namespace).getByText('The open draft adopts this set', { exact: true }).waitFor();
  assert.equal(await adopt(panel).count(), 0);
  assert.equal(await panel.getByRole('alert').count(), 0);
}

/** Review changes says, above its actions, that the open draft adopts the set at this address. */
export async function checkAdoptionDraft(workspace, namespace) {
  await workspace.getByRole('link', { name: /^Review\b/ }).click();
  await workspace.getByText(`This draft adopts the metamodel set at ${namespace}. Submitting it asks for the model to be ` +
    'put on that set. Discarding it ends the adoption.', { exact: true }).waitFor();
}

/**
 * A review of an adoption says which set the change puts the model on, and what a reviewer sees until it is
 * published. For whoever submitted it, the draft ends once the version has opened again as it is published:
 * the review stays on the screen, and nothing there speaks of a draft that adopts a set any more.
 */
export async function checkAdoptionReview(workspace, namespace) {
  const review = workspace.getByText(`This change puts the model on the metamodel set at ${namespace}. ${untilPublished}`, { exact: true });
  await review.waitFor();
  await workspace.getByText(/^This draft adopts /).waitFor({ state: 'detached' });
  await review.waitFor();
}

/** The open version is on the set at this address: the section marks the set, and offers the model no other. */
export async function checkMetamodelSetPinned(workspace, namespace) {
  const panel = await openMetamodelSets(workspace);
  await published(panel, namespace).getByText('The open version uses this set', { exact: true }).waitFor();
  await checkNoAdoption(panel, namespace);
}

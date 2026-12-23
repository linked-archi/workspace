import assert from 'node:assert/strict';

// An administrator of a hosted workspace publishes, in Administration, a metamodel set that an authoring tool
// generated under the workspace's address (Req 14.5), and later revisions of it at the same address (PD-16). The
// set, or its next revision, can be made in the Metamodel Studio's own page, framed in the section (Req 14.2,
// PD-21). A model is put on a published set, and moved to another revision of it, by a change of that model
// (Req 14.6). A file is given as Playwright takes it: a path, or `{ name, mimeType, buffer }`.
const notice = 'Anyone who has a document\'s address can read the document there, without signing in. ' +
  'A published set cannot be changed or removed on this screen.';
// What the section says of files for an address whose latest revision is `latest`.
const nextRevision = latest => `Revision ${latest} of a set is published at this address. These files become its revision ` +
  `${latest + 1} if they keep its metamodels with their language versions and every type, field, viewpoint and concept ` +
  'it defines, and give each changed document a new version. Files of a published revision change nothing.';
const adoptHelp = 'Adopting a set opens a draft of this branch that declares the set\'s metamodels. Nothing is sent until the ' +
  'draft is submitted, and the model is on the set once that change is published. A model takes one set.';
const adopting = 'The draft declares the metamodels of this set. Check it under Review changes and submit it: the model is ' +
  'on the set once the change is published. Discarding the draft ends the adoption.';
const untilPublished = 'Once it is published, every later version of this branch is read and checked with that set. ' +
  'Until then, terms of the set are shown here by their addresses.';
const moveHelp = 'A model on a set moves to another revision of it by a change of its own. Use this revision opens a draft ' +
  'of this branch on that revision: nothing in the model changes, and nothing is sent until the draft is submitted. The ' +
  'model is on that revision once the change is published.';
const moving = revision => `The draft is on revision ${revision} of this set. Check it under Review changes and submit it: ` +
  'the model is on that revision once the change is published. Discarding the draft keeps the revision the model is on.';
const formsHeading = 'What the revision changes in the forms';
const checkHelp = 'The check loads each set as the platform loads it to read a version pinned to it, with the kernel the ' +
  'platform runs now. A newer kernel may not load a set an earlier one loaded. Nothing is changed.';
const kernelColumn = 'This platform\'s kernel';
const studioHelp = 'Metamodel Studio opens here to define an extension of a language of this installation: its types, ' +
  'relationships, fields and viewpoints. Nothing is sent from it. The documents it makes are shown below and published as ' +
  'chosen files are.';
const studioEditHelp = 'Edit next revision opens the latest revision of a set in Metamodel Studio, as an extension of the ' +
  'language chosen below. Metamodel Studio opens a set only when it can write the set\'s documents again as they are, ' +
  'apart from the descriptions it writes in its own words. These are the descriptions of the viewpoint catalog, of the ' +
  'metamodel and of every document except the ontology. In the next revision, Metamodel Studio replaces these ' +
  'descriptions with its current wording, also where they were edited or added by hand.';
const studioKept = 'It is kept until its documents are published, it is discarded or this page is closed. Files are chosen ' +
  'once it has ended.';
// What the section says of an open session: what is open, then how long it is kept, in one paragraph.
const studioOpen = what => `${what} ${studioKept}`;
const studioTaken = 'These documents were made in Metamodel Studio. Continue there to change them.';

const section = workspace => workspace.getByRole('region', { name: 'Metamodel sets', exact: true });
const publish = panel => panel.getByRole('button', { name: 'Publish', exact: true });
const confirmation = panel => panel.getByRole('checkbox', { name: 'These documents may be read by anyone', exact: true });
const table = (panel, column) => panel.getByRole('table')
  .filter({ has: panel.page().getByRole('columnheader', { name: column, exact: true }) });
const rows = async list => (await list.getByRole('row').evaluateAll(found =>
  found.map(row => [...row.children].map(cell => cell.textContent.replace(/\s+/g, ' ').trim())))).slice(1);
const reload = panel => panel.getByRole('button', { name: 'Reload sets', exact: true });
const adopt = panel => panel.getByRole('button', { name: /^Adopt the set at / });
const check = panel => panel.getByRole('button', { name: 'Check with this platform\'s kernel', exact: true });
// The row of the published set at an address, in the given revision: the third column.
const published = (panel, namespace, revision = 1) => table(panel, 'Published').getByRole('row')
  .filter({ has: panel.page().getByRole('cell', { name: namespace, exact: true }) })
  .filter({ has: panel.page().locator(`td:nth-child(3):text-is("${revision}")`) });
const newExtension = panel => panel.getByRole('button', { name: 'New extension', exact: true });
const continueStudio = panel => panel.getByRole('button', { name: 'Continue in Metamodel Studio', exact: true });
const filesInput = panel => panel.getByLabel('Turtle files', { exact: true });
// The dialog of the session in Metamodel Studio, named by its heading while it is shown, and the studio's page in it.
const studioDialog = (workspace, heading) => workspace.getByRole('dialog', { name: heading, exact: true });
const studioPage = dialog => dialog.frameLocator('iframe[title="Metamodel Studio"]');
const take = dialog => dialog.getByRole('button', { name: 'Use these documents', exact: true });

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
 * declare, the address of the set, each file with the address it is answered at, and, where the address has
 * a set, the revision the files would be. Sending is offered once the public reading is confirmed. Returns the
 * control that sends the files.
 */
export async function chooseMetamodelSet(workspace, files, shown) {
  return toPublish(await choose(workspace, files), shown);
}

/** What the section says of documents to publish, chosen or made in Metamodel Studio: see chooseMetamodelSet. */
async function toPublish(panel, { metamodel, manifestIri, namespace, documents, latestRevision = 0 }) {
  const summary = panel.getByRole('definition');
  await summary.filter({ hasText: manifestIri }).waitFor();
  assert.deepEqual(await texts(summary), [`${metamodel} ${manifestIri}`, namespace]);
  assert.deepEqual(await rows(table(panel, 'Answered at')),
    [...documents].sort((left, right) => left.name < right.name ? -1 : 1).map(({ name, address }) => [name, address]));
  assert.equal(await panel.getByRole('alert').count(), 0);
  assert.equal(await panel.getByText(/ of a set is published at this address\. /).count(), latestRevision ? 1 : 0);
  if (latestRevision) await panel.getByText(nextRevision(latestRevision), { exact: true }).waitFor();
  await panel.getByText(notice, { exact: true }).waitFor();
  const send = publish(panel);
  assert.equal(await confirmation(panel).isChecked(), false);
  assert.equal(await send.isDisabled(), true, 'Nothing is sent before the public reading is confirmed');
  await confirmation(panel).check();
  assert.equal(await send.isEnabled(), true);
  return send;
}

/**
 * The platform holds the set as this revision of its address: the section says where, lists every revision of
 * the address once and has let go of the files. `again`: the platform answered a revision it had.
 */
export async function checkMetamodelSetPublished(workspace, { metamodel, version, manifestIri, namespace, documents },
  { again = false, revision = 1 } = {}) {
  const panel = section(workspace);
  const where = revision > 1 ? `${namespace} as revision ${revision}` : namespace;
  await said(panel, 'status', again ? `This set is already published at ${where}.` : `Published at ${where}.`);
  const listed = (await rows(table(panel, 'Published'))).filter(row => row[1] === namespace);
  assert.deepEqual(listed.map(row => row.slice(0, 4)), Array.from({ length: revision }, (_, index) =>
    [`${metamodel}, version ${version} ${manifestIri}`, namespace, String(index + 1), String(documents.length)]));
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

/**
 * An administrator checks the published sets with the kernel the platform runs now (Req 14.7). The section says what
 * the check does before it is asked for. Once every set is checked, it says of each revision at this address that it
 * loads, and that every set does; nothing else is shown as wrong, and the check can be asked for again.
 */
export async function checkMetamodelSetsLoad(workspace, namespace, revisions) {
  const panel = await openMetamodelSets(workspace);
  await panel.getByText(checkHelp, { exact: true }).waitFor();
  // A list read again has no answer from an earlier check.
  assert.equal(await panel.getByRole('columnheader', { name: kernelColumn, exact: true }).count(), 0);
  await check(panel).click();
  const summary = panel.getByText('Every set loads with this platform\'s kernel.', { exact: true });
  await summary.waitFor();
  assert.equal(await summary.getAttribute('role'), 'status');
  const list = table(panel, 'Published');
  const column = (await texts(list.getByRole('columnheader'))).indexOf(kernelColumn);
  assert.notEqual(column, -1, 'The list has a column for the check');
  assert.deepEqual((await rows(list)).filter(row => row[1] === namespace).map(row => [row[2], row[column]]),
    revisions.map(revision => [String(revision), 'Loads']));
  assert.equal(await panel.getByText(/^Checking set \d+ of \d+…$/).count(), 0);
  assert.equal(await panel.getByRole('alert').count(), 0);
  await check(panel).and(panel.locator('button:enabled')).waitFor();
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

/**
 * The open version is on this revision of the set at this address: the section marks it, and offers the model no
 * other set. `others`: the other revisions of the address, each offered to move to.
 */
export async function checkMetamodelSetPinned(workspace, namespace, { revision = 1, others = [] } = {}) {
  const panel = await openMetamodelSets(workspace);
  await published(panel, namespace, revision).getByText('The open version uses this set', { exact: true }).waitFor();
  assert.equal(await panel.getByText('The open version uses this set', { exact: true }).count(), 1);
  assert.equal(await adopt(panel).count(), 0);
  assert.equal(await panel.getByText(adoptHelp, { exact: true }).count(), 0);
  assert.deepEqual(await panel.getByRole('button', { name: /^Use revision \d+ of the set at / }).evaluateAll(found =>
    found.map(control => control.getAttribute('aria-label'))),
  others.map(other => `Use revision ${other} of the set at ${namespace} for the open model`));
  assert.equal(await panel.getByText(moveHelp, { exact: true }).count(), others.length ? 1 : 0);
  if (!others.length) assert.equal(await panel.getByRole('columnheader', { name: 'Open model', exact: true }).count(), 0);
}

/**
 * Use this revision opens a draft of the open model, which is on another revision of the set at this address, on
 * revision `to`. The section says what moving does before it is asked for, and what follows once the draft is
 * open: the draft is checked and submitted under Review changes. The row of the revision says that the open
 * draft moves to it, the version's own revision is still marked, and nothing more is offered to that draft.
 */
export async function moveToRevision(workspace, namespace, from, to) {
  const panel = await openMetamodelSets(workspace);
  await panel.getByText(moveHelp, { exact: true }).waitFor();
  await published(panel, namespace, from).getByText('The open version uses this set', { exact: true }).waitFor();
  const control = panel.getByRole('button', { name: `Use revision ${to} of the set at ${namespace} for the open model`, exact: true });
  assert.equal(await control.innerText(), 'Use this revision');
  await control.click();
  await panel.getByText(moving(to), { exact: true }).waitFor();
  // The list is read again for the draft, which is another open model.
  await reload(panel).and(panel.locator('button:enabled')).waitFor();
  await said(panel, 'status', moving(to));
  await published(panel, namespace, to).getByText('The open draft moves to this revision', { exact: true }).waitFor();
  await published(panel, namespace, from).getByText('The open version uses this set', { exact: true }).waitFor();
  assert.equal(await panel.getByRole('button', { name: /^Use revision / }).count(), 0);
  assert.equal(await adopt(panel).count(), 0);
  assert.equal(await panel.getByRole('alert').count(), 0);
}

/** What a move says it changes in the forms of the model's types, under the heading of that list. */
async function checkMoveForms(scope, level, forms) {
  const named = { name: formsHeading, exact: true, level };
  await scope.getByRole('heading', named).waitFor();
  // The section of the list: the innermost one with its heading.
  const list = scope.locator('section.law-stack').filter({ has: scope.page().getByRole('heading', named) }).last();
  if (forms.length) {
    await list.getByRole('listitem').first().waitFor();
    assert.deepEqual(await texts(list.getByRole('listitem')), forms);
  } else await list.getByText('The forms of this model\'s types are the same in both revisions.', { exact: true }).waitFor();
}

/**
 * Review changes says, above its actions, that the open draft moves the model from revision `from` to revision
 * `to` of the set at this address and changes nothing else, and what the move changes in the forms.
 */
export async function checkMoveDraft(workspace, namespace, from, to, forms) {
  await workspace.getByRole('link', { name: /^Review\b/ }).click();
  await workspace.getByText(`This draft moves the model from revision ${from} to revision ${to} of the metamodel set at ` +
    `${namespace}. Nothing else in the model changes. Submitting it asks for the move. Discarding it keeps the model on ` +
    `revision ${from}.`, { exact: true }).waitFor();
  await checkMoveForms(workspace, 2, forms);
  assert.equal(await workspace.getByText('No unsaved changes.', { exact: true }).count(), 0);
}

/**
 * A review of a move says which revisions the change moves the model between, what a reviewer sees once it is
 * published, and what the move changes in the forms. For whoever submitted it, the draft ends once the version
 * has opened again as it is published: nothing on the screen speaks of a draft that moves the model any more.
 */
export async function checkMoveReview(workspace, namespace, from, to, forms) {
  const review = workspace.getByText(`This change moves the model from revision ${from} to revision ${to} of the metamodel set ` +
    `at ${namespace}. Once it is published, every later version of this branch is read and checked with that revision.`, { exact: true });
  await review.waitFor();
  await workspace.getByText(/^This draft moves /).waitFor({ state: 'detached' });
  // The forms are part of the review they are about.
  const panel = workspace.locator('section.law-panel').filter({ has: workspace.page().getByText(/^This change moves the model /) });
  await checkMoveForms(panel, 3, forms);
}

/**
 * The dialog of the session in Metamodel Studio, once the studio is ready: its documents may be asked for, and the
 * dialog says nothing is wrong or waiting.
 */
async function studioReady(workspace, heading) {
  const dialog = studioDialog(workspace, heading);
  await take(dialog).and(dialog.locator('button:enabled')).waitFor();
  assert.equal(await dialog.getByRole('alert').count(), 0);
  assert.equal(await dialog.getByRole('status').count(), 0);
  return dialog;
}

/**
 * New extension opens Metamodel Studio in a dialog, on a blank extension of the chosen language under the address of
 * the workspace's sets (PD-21). The section says what its block does before it is asked for, and offers as languages
 * to extend those the open model declares, by their labels. While the studio is open, the section says so and takes
 * no files, and nothing else is started.
 */
export async function startNewExtension(workspace, languages) {
  const panel = await openMetamodelSets(workspace);
  await panel.getByRole('heading', { name: 'Make an extension in Metamodel Studio', exact: true }).waitFor();
  await panel.getByText(studioHelp, { exact: true }).waitFor();
  const choice = panel.getByRole('combobox', { name: 'Language to extend', exact: true });
  assert.deepEqual(await choice.locator('option').evaluateAll(options => options.map(option => option.textContent.trim())),
    languages);
  await newExtension(panel).click();
  await studioReady(workspace, 'New extension');
  await panel.getByText(studioOpen('A new extension is open in Metamodel Studio.'), { exact: true }).waitFor();
  assert.equal(await newExtension(panel).isDisabled(), true);
  assert.equal(await filesInput(panel).isDisabled(), true);
}

/**
 * Edit next revision, beside the latest revision of the set at this address alone, opens that revision in Metamodel
 * Studio as the platform keeps it (PD-21). The section says what the action does before it is asked for. The dialog is
 * headed with the set's address. The studio answers that it is ready only if it can write the revision's documents again
 * as they are, apart from the descriptions it writes in its own words.
 */
export async function editNextRevision(workspace, namespace, revision) {
  const panel = await openMetamodelSets(workspace);
  await panel.getByText(studioEditHelp, { exact: true }).waitFor();
  const name = `Edit the next revision of the set at ${namespace} in Metamodel Studio`;
  assert.equal(await panel.getByRole('button', { name, exact: true }).count(), 1);
  const control = published(panel, namespace, revision).getByRole('button', { name, exact: true });
  assert.equal(await control.innerText(), 'Edit next revision');
  await control.click();
  await studioReady(workspace, `Next revision of ${namespace}`);
  await panel.getByText(studioOpen(`The next revision of the set at ${namespace} is open in Metamodel Studio.`), { exact: true })
    .waitFor();
}

/**
 * Edit next revision is offered beside the latest revision of each address, and nowhere else. `latest`: each address
 * with its latest revision, as `[namespace, revision]`.
 */
export async function checkNextRevisionOffered(workspace, latest) {
  const panel = await openMetamodelSets(workspace);
  const offered = panel.getByRole('button', { name: /^Edit the next revision of the set at / });
  assert.deepEqual((await offered.evaluateAll(found => found.map(control => control.getAttribute('aria-label')))).sort(),
    latest.map(([namespace]) => `Edit the next revision of the set at ${namespace} in Metamodel Studio`).sort());
  for (const [namespace, revision] of latest)
    await published(panel, namespace, revision).getByRole('button', { name: /^Edit the next revision of the set at / }).waitFor();
}

/**
 * Use these documents hands nothing over while Metamodel Studio says why it cannot: the dialog lists the studio's
 * sentences and stays open, and the section has no documents.
 */
export async function checkStudioBlocked(workspace, heading, problems) {
  const dialog = studioDialog(workspace, heading);
  await take(dialog).click();
  const told = dialog.getByRole('alert');
  await told.getByRole('listitem').first().waitFor();
  assert.deepEqual(await texts(told.getByRole('listitem')), problems);
  assert.deepEqual(await texts(told), [`Metamodel Studio cannot hand its documents over yet: ${problems.join(' ')}`]);
  assert.equal(await dialog.isVisible(), true);
  assert.equal(await table(section(workspace), 'Answered at').count(), 0);
}

/**
 * In Metamodel Studio, the document version of what is open is set to `version`. The studio then has nothing against
 * handing the documents over, and the dialog's list of what stops it empties by itself.
 */
export async function setStudioDocumentVersion(workspace, heading, version) {
  const dialog = studioDialog(workspace, heading);
  const field = studioPage(dialog).getByLabel('Document version');
  await field.fill(version);
  await field.press('Tab');
  await dialog.getByRole('alert').waitFor({ state: 'detached' });
}

/**
 * In Metamodel Studio, the new extension gets a title, a file slug and one element type under a type of the language
 * it extends, through the fields of the studio's page (the version the workspace pins). Answers what the section is to
 * say of its documents: the studio puts an extension at the address of the workspace's sets, `namespace`, with its slug
 * and language version, names its metamodel after its title and writes six documents.
 */
export async function makeExtensionInStudio(workspace, namespace, { title, slug, element }) {
  const studio = studioPage(studioDialog(workspace, 'New extension'));
  const main = studio.locator('#main');
  await main.getByRole('textbox', { name: /^Title\b/ }).fill(title);
  const file = main.getByRole('textbox', { name: /^File slug\b/ });
  await file.fill(slug);
  await file.press('Tab');
  await studio.locator('#sidebar').getByRole('button', { name: /^Elements\b/ }).click();
  await main.getByRole('button', { name: '+ Element', exact: true }).click();
  const id = main.getByLabel(/^Element id\b/);
  await id.fill(element.id);
  await id.press('Tab');
  await main.getByLabel('Label (skos:prefLabel)', { exact: true }).fill(element.label);
  const parent = main.getByPlaceholder('Add parent type…');
  await parent.fill(element.parent);
  await parent.press('Enter');
  const address = `${namespace}${slug}/1.0/`;
  return {
    metamodel: `${title} Metamodel`, version: '1.0', manifestIri: `${address}metamodel#Extension`, namespace: address,
    documents: ['metamodel', 'notation', 'onto', 'shapes', 'tax', 'viewpoints']
      .map(part => ({ name: `${slug}-${part}.ttl`, address: address + part })),
  };
}

/**
 * Use these documents hands what Metamodel Studio made to the section. The dialog closes; the section shows the
 * documents as it shows chosen files, says that they come from the studio, offers no Clear and takes no files while
 * the session lasts. `shown` is what the section is to say of them, as for chooseMetamodelSet. Returns the control
 * that sends them, enabled once the public reading is confirmed.
 */
export async function useStudioDocuments(workspace, heading, shown) {
  const dialog = studioDialog(workspace, heading);
  await take(dialog).click();
  await dialog.waitFor({ state: 'hidden' });
  const panel = section(workspace);
  await panel.getByText(studioTaken, { exact: true }).waitFor();
  assert.equal(await panel.getByRole('button', { name: 'Clear', exact: true }).count(), 0);
  assert.equal(await filesInput(panel).isDisabled(), true);
  await continueStudio(panel).waitFor();
  return toPublish(panel, shown);
}

/**
 * Continue in Metamodel Studio shows the session's dialog again, with the same page in it: the document version set
 * there is still `version`. Closed again, the session is kept, with the documents it handed over.
 */
export async function continueInStudio(workspace, heading, version) {
  const panel = section(workspace);
  await continueStudio(panel).click();
  const dialog = studioDialog(workspace, heading);
  await dialog.waitFor();
  assert.equal(await studioPage(dialog).getByLabel('Document version').inputValue(), version);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await continueStudio(panel).waitFor();
  await panel.getByText(studioTaken, { exact: true }).waitFor();
}

/**
 * The session in Metamodel Studio has ended: its page is gone, and the section says nothing of it and offers to start
 * another and to choose files.
 */
export async function checkStudioEnded(workspace) {
  const panel = section(workspace);
  await workspace.locator('iframe[title="Metamodel Studio"]').waitFor({ state: 'detached' });
  assert.equal(await continueStudio(panel).count(), 0);
  assert.equal(await panel.getByText(studioKept).count(), 0);
  assert.equal(await panel.getByText(studioTaken, { exact: true }).count(), 0);
  assert.equal(await newExtension(panel).isEnabled(), true);
  assert.equal(await filesInput(panel).isEnabled(), true);
}

/**
 * Discard ends a session whose documents were handed over: they leave the section with it, nothing is sent, and the
 * focus is on New extension.
 */
export async function discardStudioSession(workspace) {
  const panel = section(workspace);
  await panel.getByRole('button', { name: 'Discard', exact: true }).click();
  await checkStudioEnded(workspace);
  assert.equal(await table(panel, 'Answered at').count(), 0);
  assert.equal(await publish(panel).count(), 0);
  assert.equal(await newExtension(panel).evaluate(control => control.getRootNode().activeElement === control), true);
}

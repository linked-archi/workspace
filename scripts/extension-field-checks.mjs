import assert from 'node:assert/strict';

// A model that declares an extension of its metamodel (Req 2.3, 14.2): on the Shop, Payments is of a type the
// extension adds, with one required field in a group of its own. The names are the extension's, so a screen
// that shows them has loaded the extension's documents.
export const extension = {
  element: 'Payments', type: 'Supported application', group: 'Service support', field: 'Support tier', value: 'Standard',
  // The diagram that shows the element, and the fill the extension's notation gives its type.
  view: 'How the shop serves its customers', fill: '#bce0de',
};

const field = (workspace, path) => workspace.locator(`form.law-field[data-path="${path}"]`);
const tier = (workspace, path) => field(workspace, path).getByRole('textbox', { name: extension.field, exact: true });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function validate(workspace) {
  await button(workspace, 'Validate').click();
  await workspace.getByRole('navigation', { name: 'Fact sheet tabs', exact: true })
    .getByRole('link', { name: 'Validation', exact: true }).click();
  await workspace.getByRole('heading', { name: 'Validation findings', exact: true }).waitFor();
  return workspace.getByRole('listitem').filter({ has: button(workspace.page(), `Go to ${extension.field}`) });
}

/** The fact sheet of an element of the extension's type names the type, the group and the field as the extension does. */
async function openFactSheet(workspace, path, element) {
  await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await workspace.getByRole('link', { name: element, exact: true }).click();
  await workspace.locator('.law-eyebrow').getByText(extension.type, { exact: true }).waitFor();
  await workspace.getByRole('heading', { name: extension.group, exact: true }).waitFor();
  await field(workspace, path).getByRole('heading', { name: new RegExp(`^${extension.field}\\b`) }).waitFor();
}

/**
 * The open element has no value for the field, which the extension's shape requires: the draft has a violation
 * at the field, which leads back to it. With a value the draft has none.
 */
async function giveRequiredField(workspace, path, value) {
  const property = field(workspace, path);
  const finding = await validate(workspace);
  await finding.getByText('Violation', { exact: true }).waitFor();
  await button(finding, `Go to ${extension.field}`).click();
  assert.equal(await tier(workspace, path).count(), 0);
  await button(property, 'Add value').click();
  await tier(workspace, path).fill(value);
  await button(property, 'Apply').click();
  const report = workspace.locator('section.law-panel').filter({
    has: workspace.page().getByRole('heading', { name: 'Validation findings', exact: true }),
  });
  await validate(workspace);
  await report.getByRole('list').or(report.getByText('No validation findings for this element.', { exact: true })).waitFor();
  assert.equal(await finding.count(), 0);
}

/** The fact sheet names the element's type, the group and the field as the extension does, with the field's value. */
export async function checkExtensionField(workspace, path, value = extension.value, element = extension.element) {
  await openFactSheet(workspace, path, element);
  await tier(workspace, path).waitFor();
  assert.equal(await tier(workspace, path).inputValue(), value);
}

/**
 * A diagram draws the element with the notation the extension gives its type: in the preview, and in the staged
 * la-gram editor, which is handed the metamodel documents this session loaded (Req 13.1).
 */
export async function checkExtensionNotation(workspace, elementIri) {
  await workspace.getByRole('link', { name: 'Diagrams', exact: true }).click();
  await workspace.getByRole('combobox', { name: 'View', exact: true }).selectOption({ label: extension.view });
  const shape = `[data-element-id="${elementIri}"] .la-shape-body`;
  const preview = workspace.locator(`la-gram-diagram-preview ${shape}`);
  await preview.waitFor();
  assert.equal(await preview.getAttribute('fill'), extension.fill);
  await button(workspace, 'Edit in la-gram').click();
  const editing = workspace.getByRole('dialog', { name: 'Edit in la-gram', exact: true });
  const staged = editing.frameLocator('iframe').locator(shape);
  await staged.waitFor();
  assert.equal(await staged.getAttribute('fill'), extension.fill);
  await button(editing, 'Cancel').click();
  await editing.waitFor({ state: 'hidden' });
}

/**
 * The extension's shape requires the field. A draft without it has a violation at the field, which leads back
 * to it; with another value the draft has none. The edit stays in the draft.
 */
export async function replaceRequiredField(workspace, path, value) {
  await checkExtensionField(workspace, path);
  const property = field(workspace, path);
  await button(property, 'Remove').click();
  await button(property, 'Apply').click();
  await giveRequiredField(workspace, path, value);
}

/**
 * Inventory offers the type the extension adds under the extension's name for it. An element made of that type
 * has the extension's group and field on its fact sheet, and the violation of a required field without a value
 * until it is given one. The element stays in the draft.
 */
export async function createExtensionElement(workspace, type, path, name, value) {
  await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await button(workspace, 'Create').click();
  const create = workspace.locator('form.law-inventory-create');
  await create.getByLabel('Name', { exact: true }).fill(name);
  const types = create.getByLabel('Type', { exact: true });
  assert.equal((await types.locator(`option[value="${type}"]`).textContent()).trim(), extension.type);
  await types.selectOption(type);
  await button(create, 'Create').click();
  await create.waitFor({ state: 'detached' });
  await openFactSheet(workspace, path, name);
  await giveRequiredField(workspace, path, value);
}

/**
 * A reviewer sees the element under the extension's type and the field under the extension's name, with the
 * value it had and the one proposed (Req 9.4).
 */
export async function checkExtensionFieldInReview(workspace, value, previous = extension.value, element = extension.element) {
  const page = workspace.page();
  const cell = text => page.getByRole('cell', { name: `“${text}”`, exact: true });
  const change = workspace.locator('.law-review-change').filter({
    has: page.getByRole('heading', { name: element, exact: true }),
  });
  await change.waitFor();
  try {
    await change.locator('header').getByText(extension.type, { exact: true }).waitFor({ timeout: 15_000 });
    await change.getByRole('row').filter({ has: page.getByRole('rowheader', { name: extension.field, exact: true }) })
      .filter({ has: cell(previous) }).filter({ has: cell(value) }).waitFor({ timeout: 15_000 });
  } catch {
    assert.fail(`Review does not show ${extension.field} of the ${extension.type} ${element} changing from ${previous} to ${value}:\n${await change.innerText()}`);
  }
}

/**
 * A reviewer sees an element the change adds under the extension's type, and its field under the extension's
 * name with the value given (Req 9.4).
 */
export async function checkExtensionElementInReview(workspace, name, value) {
  const page = workspace.page();
  const change = workspace.locator('.law-review-change').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await change.waitFor();
  try {
    await change.locator('header').getByText('Added', { exact: true }).waitFor({ timeout: 15_000 });
    await change.locator('header').getByText(extension.type, { exact: true }).waitFor({ timeout: 15_000 });
    await change.getByRole('row').filter({ has: page.getByRole('rowheader', { name: extension.field, exact: true }) })
      .filter({ has: page.getByRole('cell', { name: `“${value}”`, exact: true }) }).waitFor({ timeout: 15_000 });
  } catch {
    assert.fail(`Review does not show the added ${extension.type} ${name} with ${extension.field} ${value}:\n${await change.innerText()}`);
  }
}

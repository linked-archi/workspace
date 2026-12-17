import assert from 'node:assert/strict';

const shop = 'https://example.org/acme/shop/';

/** The diagram the check creates: two Shop elements and the realization between them. */
export const createdDiagram = {
  name: 'Hosting on the shop server',
  rows: ['Hosting', 'Shop server'],
  elements: [shop + 'hosting', shop + 'shop-server'],
};

export const shapeOf = element => `.djs-shape[data-element-id="${element}"]`;

/**
 * Where the preview draws the created diagram's elements: the saved placements, whatever the zoom. The preview's
 * region carries the view's name, so a drawing of the view shown before is never read.
 */
async function drawn(workspace) {
  const preview = workspace.getByRole('region', { name: createdDiagram.name, exact: true }).locator('la-gram-diagram-preview');
  const placements = {};
  for (const element of createdDiagram.elements) {
    const shape = preview.locator(shapeOf(element));
    await shape.waitFor();
    placements[element] = await shape.getAttribute('transform');
    assert.ok(placements[element], `The preview places ${element}`);
  }
  return placements;
}

/** Create a diagram from checked Inventory rows and the relationship between them, as one draft edit (Req 13.3). */
export async function createShopDiagram(workspace) {
  await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await workspace.getByRole('button', { name: 'Select rows', exact: true }).click();
  for (const row of createdDiagram.rows) {
    await workspace.getByRole('checkbox', { name: `Select ${row}`, exact: true }).check();
  }
  await workspace.getByRole('button', { name: 'Create view…', exact: true }).click();
  const dialog = workspace.getByRole('dialog', { name: 'Create view', exact: true });
  await dialog.getByRole('textbox', { name: 'View name', exact: true }).fill(createdDiagram.name);
  await dialog.getByRole('combobox', { name: 'View type', exact: true }).selectOption('Diagram');
  await dialog.getByText('Elements 2 · Relationships 1', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await workspace.getByRole('heading', { level: 1, name: 'Diagrams', exact: true }).waitFor();
  const chooser = workspace.getByRole('combobox', { name: 'View', exact: true });
  const iri = await chooser.inputValue();
  assert.equal(await chooser.locator('option:checked').textContent(), createdDiagram.name);
  assert.ok(iri.startsWith(shop), 'The new view is a resource of the model');
  return { iri, placements: await drawn(workspace) };
}

/** A reviewer sees the new view among the changes, as a resource the change adds. */
export async function checkShopDiagramInReview(workspace) {
  const change = workspace.locator('.law-review-change').filter({
    has: workspace.page().getByRole('heading', { name: createdDiagram.name, exact: true }),
  });
  await change.getByText('Added', { exact: true }).waitFor();
}

/** Another session opens the diagram by its IRI and draws it where its author saw it. */
export async function checkShopDiagram(workspace, created) {
  await workspace.getByRole('link', { name: 'Diagrams', exact: true }).click();
  await workspace.getByRole('combobox', { name: 'View', exact: true }).selectOption(created.iri);
  assert.deepEqual(await drawn(workspace), created.placements);
}

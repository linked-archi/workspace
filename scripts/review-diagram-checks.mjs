import assert from 'node:assert/strict';

const viewName = 'How the shop serves its customers';
const shape = '.djs-shape[data-element-id="https://example.org/acme/shop/online-ordering"]';

/** Read the original position, then move Online ordering in the embedded modeller. */
export async function stageShopDiagramMove(workspace) {
  const page = workspace.page();
  await page.setViewportSize({ width: 1600, height: 1000 });
  await workspace.getByRole('link', { name: 'Diagrams', exact: true }).click();
  await workspace.getByRole('combobox', { name: 'View', exact: true }).selectOption({ label: viewName });
  const saved = await workspace.locator('la-gram-diagram-preview').locator(shape).getAttribute('transform');
  assert.ok(saved);

  await workspace.getByRole('button', { name: 'Edit in la-gram', exact: true }).click();
  const editing = workspace.getByRole('dialog', { name: 'Edit in la-gram', exact: true });
  await editing.locator('iframe:not([inert])').waitFor();
  const moving = editing.frameLocator('iframe').locator(shape);
  await moving.hover();
  const box = await moving.boundingBox();
  assert.ok(box);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Extend the drawing's bounds so fitting each snapshot independently would make the comparison misleading.
  await page.mouse.move(x + 360, y + 36, { steps: 15 });
  await page.mouse.up();
  const proposed = await moving.getAttribute('transform');
  assert.ok(proposed && proposed !== saved, 'The edit must move Online ordering');
  await editing.getByRole('button', { name: 'Apply & close', exact: true }).click();
  await editing.waitFor({ state: 'detached' });
  return { saved, proposed };
}

/** Inspect the two actual canvases, including when a separate curator opened the review. */
export async function checkShopDiagramComparison(workspace, { saved, proposed }) {
  const change = workspace.locator('.law-review-change').filter({
    has: workspace.page().getByRole('heading', { name: viewName, exact: true }),
  });
  await change.getByRole('listitem').filter({ hasText: /moved Online ordering\b/ }).waitFor();
  await change.getByText('Compare diagram', { exact: true }).click();
  const before = change.getByRole('figure', { name: /^Before\b/ });
  const after = change.getByRole('figure', { name: /^After\b/ });
  const beforeSvg = before.getByRole('img');
  const afterSvg = after.getByRole('img');
  assert.equal(await beforeSvg.locator(shape).getAttribute('transform'), saved);
  assert.equal(await afterSvg.locator(shape).getAttribute('transform'), proposed);
  for (const pane of [before, after]) await pane.getByRole('button', { name: 'Fit', exact: true }).click();
  const frame = svg => {
    const { x, y, width, height } = svg.viewBox.baseVal;
    return [x, y, width, height];
  };
  const originalFrame = await beforeSvg.evaluate(frame);
  const candidateFrame = await afterSvg.evaluate(frame);
  // CSS grid may give one column the last pixel of an odd-width area.
  assert.ok(originalFrame.every((value, i) => Math.abs(value - candidateFrame[i]) <= 1),
    `The before and after drawings need a common frame: ${originalFrame} vs ${candidateFrame}`);
}

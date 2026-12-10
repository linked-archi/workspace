import assert from 'node:assert/strict';

/** Open the option a curator sees on the active branch and verify the fetched review identity. */
export async function inspectListedReview(actor, path, id, title) {
  const selector = actor.workspace.getByRole('combobox', { name: 'Review to inspect', exact: true });
  const option = selector.locator(`option[value="${id}"]`);
  await option.waitFor({ state: 'attached' });
  assert.equal(await actor.workspace.getByRole('textbox', { name: 'Review ID', exact: true }).count(), 0);
  const label = await option.textContent();
  if (title) assert.ok(label.includes(title), label);
  const [response] = await Promise.all([
    actor.page.waitForResponse(item => new URL(item.url()).pathname === path && item.request().method() === 'GET'),
    selector.selectOption({ label }),
  ]);
  assert.equal(response.status(), 200);
  const review = await response.json();
  assert.equal(review.id, id);
  return review;
}

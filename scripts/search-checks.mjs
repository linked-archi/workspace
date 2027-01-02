// The searches of Inventory (Req 6.7): the steps that the browser checks share. They are the same whether the browser
// keeps the searches or the source of the model does.

/** The button of Inventory that shows the panel of searches. It names the open search. */
export const searchesButton = workspace => workspace.getByRole('button', { name: /^(Searches$|Search: )/ });

export const searchesPanel = workspace => workspace.getByRole('region', { name: 'Searches', exact: true });

/** The entry of the search `name` in the panel. */
export const searchEntry = (panel, name) => panel.locator('li[data-search]')
  .filter({ has: panel.page().getByRole('button', { name, exact: true }) });

/** Shows the panel of searches, from Inventory or from another screen, and returns it. */
export async function showSearches(workspace) {
  const panel = searchesPanel(workspace);
  if (await panel.isVisible()) return panel;
  const button = searchesButton(workspace);
  if (!await button.isVisible()) await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await button.click();
  await panel.waitFor();
  return panel;
}

/**
 * Keeps the filters, the columns and the sort of Inventory as a new search of the account's own, and returns the
 * panel. Give a description only where the source keeps the searches: the browser keeps none.
 */
export async function keepSearch(workspace, name, description) {
  const panel = await showSearches(workspace);
  await panel.getByRole('button', { name: 'Save as…', exact: true }).click();
  await panel.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  if (description) await panel.getByRole('textbox', { name: 'Description (optional)', exact: true }).fill(description);
  await panel.getByRole('button', { name: 'Save search', exact: true }).click();
  await panel.getByText(`Saved ${name}.`, { exact: true }).waitFor();
  return panel;
}

/** Takes one of the actions that the panel offers for the search `name`, and returns the panel. */
export async function searchAction(workspace, name, action) {
  const panel = await showSearches(workspace);
  const entry = searchEntry(panel, name);
  const more = entry.getByRole('button', { name: `Actions for ${name}`, exact: true });
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  await entry.getByRole('button', { name: action, exact: true }).click();
  return panel;
}

/** Opens the search `name` from the panel. The panel closes, and the button of Inventory names the search. */
export async function openSearch(workspace, name) {
  const panel = await showSearches(workspace);
  await searchEntry(panel, name).getByRole('button', { name, exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await workspace.getByRole('button', { name: `Search: ${name}`, exact: true }).waitFor();
}

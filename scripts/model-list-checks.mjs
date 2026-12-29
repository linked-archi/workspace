// The list of models behind the model's name in the top bar (Req 4.6, WD-92), as a person reads and uses it.

const dialog = workspace => workspace.getByRole('dialog', { name: 'Models', exact: true });

/**
 * Opens the list and waits until it has been read. Returns the dialog. The button's name is the open model's name
 * followed by its version, so `modelName` finds it.
 */
export async function openModelList(workspace, modelName) {
  const trigger = workspace.locator('.law-topbar').getByRole('button').filter({ hasText: `${modelName} · ` });
  await trigger.click();
  const list = dialog(workspace);
  await list.getByRole('link').first().waitFor();
  return list;
}

/**
 * Returns what the open list shows, in its order: the workspaces, each with its models. For a model it returns the name
 * and the identifier, and whether the list marks it as the open one. A model without a name has its identifier as both.
 */
export async function readModelList(workspace) {
  return dialog(workspace).evaluate(list => [...list.querySelectorAll('h3')].map(heading => ({
    workspace: heading.textContent,
    models: [...list.querySelector(`ul[aria-labelledby="${heading.id}"]`).querySelectorAll('a')].map(link => {
      const name = link.querySelector('.law-models-name').textContent;
      return { name, id: link.querySelector('small')?.textContent ?? name, open: link.getAttribute('aria-current') === 'page' };
    }),
  })));
}

/** Clicks a model in the open list, by its identifier. */
export async function chooseModel(workspace, id) {
  await dialog(workspace).getByRole('link').filter({ has: workspace.page().getByText(id, { exact: true }) }).click();
}

/** Closes the list without choosing a model. */
export async function closeModelList(workspace) {
  const list = dialog(workspace);
  await list.getByRole('button', { name: 'Close', exact: true }).click();
  await list.waitFor({ state: 'hidden' });
}

// The Models section of Administration (Req 14.10, 14.11) and renaming on Home, as a person reads and uses them.

/** The section, for a workspace whose Administration is open. */
export const modelsSection = workspace => workspace.locator('.law-models-admin');

const form = workspace => modelsSection(workspace).getByRole('form', { name: 'Add model', exact: true });

/** Waits for the list, and returns its rows: for each model the name, the identifier, and whether editing is on. */
export async function readModelsSection(workspace) {
  await modelsSection(workspace).locator('tbody tr').first().waitFor();
  return modelsSection(workspace).locator('tbody tr').evaluateAll(rows => rows.map(row => {
    // The first text of the cell is the name, in a link or without one.
    const name = document.createTreeWalker(row.querySelector('th'), NodeFilter.SHOW_TEXT, node =>
      node.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT).nextNode().data.trim();
    return { name, id: row.querySelector('code')?.textContent ?? name, editing: row.querySelector('td').textContent.trim() === 'On' };
  }));
}

/** Opens the form, and returns it. */
export async function openAddition(workspace) {
  await modelsSection(workspace).getByRole('button', { name: 'Add model', exact: true }).click();
  await form(workspace).waitFor();
  return form(workspace);
}

/**
 * Chooses a file in the open form and waits until it has been read. `file` is what Playwright takes: a path, or a name
 * with a type and the bytes. Returns what the form says that the file has. Throws with the form's own words if the file
 * cannot be added.
 */
export async function chooseModelFile(workspace, file) {
  await form(workspace).getByLabel('Model file', { exact: true }).setInputFiles(file);
  const found = form(workspace).getByRole('status', { name: 'What the file has', exact: true });
  const refused = form(workspace).getByRole('alert');
  await found.or(refused).first().waitFor({ timeout: 60_000 });
  if (await refused.count()) throw new Error((await refused.innerText()).trim());
  return found.locator('dl').evaluate(list => Object.fromEntries([...list.querySelectorAll('dt')]
    .map(term => [term.textContent, term.nextElementSibling.textContent])));
}

/** Fills the open form in for an empty model. Without `language` or `namespace`, the form keeps the one that it proposes. */
export async function describeEmptyModel(workspace, { name, language, namespace }) {
  await form(workspace).getByRole('radio', { name: 'Empty model', exact: true }).check();
  await form(workspace).getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  if (language) await form(workspace).getByRole('combobox', { name: 'Language', exact: true }).selectOption({ label: language });
  if (namespace) await form(workspace).getByRole('textbox', { name: 'Address of its contents', exact: true }).fill(namespace);
}

/**
 * Sends the open form and waits for the platform's answer. Returns the sentence that the section then shows, and the
 * address of the link to the new model. Throws with the form's own words if the model was not added.
 */
export async function submitAddition(workspace, { id, access } = {}) {
  if (id) await form(workspace).getByRole('textbox', { name: 'Identifier', exact: true }).fill(id);
  if (access) await form(workspace).getByRole('radio', { name: access, exact: true }).check();
  await form(workspace).getByRole('button', { name: 'Add to workspace', exact: true }).click();
  const link = modelsSection(workspace).getByRole('status').getByRole('link');
  const refused = form(workspace).getByRole('alert');
  await link.or(refused).first().waitFor({ timeout: 90_000 });
  if (await refused.count()) throw new Error((await refused.innerText()).trim());
  return { text: (await link.locator('..').innerText()).trim(), address: await link.getAttribute('href') };
}

/**
 * Presses the button `name` in the row of a model, and the button `answer` below the question that then opens. Returns the
 * question and the sentence that the section shows afterwards. Throws with that sentence if the platform refused.
 */
async function manageModel(workspace, name, answer) {
  const section = modelsSection(workspace);
  await section.locator('tbody').getByRole('button', { name, exact: true }).click();
  const group = section.getByRole('group', { name, exact: true });
  const question = (await group.locator('p').allInnerTexts()).join(' ');
  await group.getByRole('button', { name: answer, exact: true }).click();
  const done = section.locator(':scope > [role="status"]');
  const refused = section.locator(':scope > [role="alert"]');
  await group.waitFor({ state: 'detached' });
  await done.or(refused).first().waitFor();
  if (await refused.count()) throw new Error((await refused.innerText()).trim());
  return { question, text: (await done.innerText()).trim() };
}

/** Turns editing on for the model with this name. If several have it, the section adds the identifier: `Shop (shop-2)`. */
export const enableModelEditing = (workspace, name) => manageModel(workspace, `Turn on editing of ${name}`, 'Turn on editing');

/** Removes the model with this name, given as for `enableModelEditing`. */
export const removeModel = (workspace, name) => manageModel(workspace, `Remove ${name}`, 'Remove');

/** Gives the open model another name on Home, which changes the draft only. Home has to be open. */
export async function renameOpenModel(workspace, name) {
  await workspace.getByRole('button', { name: 'Rename the model', exact: true }).click();
  const field = workspace.getByRole('textbox', { name: 'New name of the model', exact: true });
  await field.fill(name);
  await workspace.getByRole('button', { name: 'Rename', exact: true }).click();
  await field.waitFor({ state: 'detached' });
}

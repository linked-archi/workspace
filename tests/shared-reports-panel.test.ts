import { createPinia } from 'pinia';
import { createApp, nextTick, type App, type Component } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import SavedReports from '../src/features/reports/SavedReports.vue';
import SharedReports from '../src/features/reports/SharedReports.vue';
import { createTranslator } from '../src/i18n';
import type { NewSharedReport, SharedReport, SharedReportAccess, SharedReportList } from '../src/sources/shared-reports';
import { createStubSource } from '../src/sources/stub-source';
import type { ReportDefinition, SavedReport } from '../src/stores/saved-reports';
import { useSessionStore } from '../src/stores/session';

const ASSETS = 'c'.repeat(64);
const ROADMAP: ReportDefinition = { kind: 'roadmap', tableOnly: true };
const shared = (digit: string, name: string, over: Partial<SharedReport> = {}): SharedReport => ({
  id: `${digit.repeat(8)}-0000-4000-8000-000000000000`, name, assets: ASSETS, definition: ROADMAP, own: false,
  authorId: 'oidc-' + digit.repeat(64), createdAt: '2026-12-11T09:00:00Z', ...over,
});
const OWN = shared('1', 'Roadmap as a table', { own: true });
const QUESTION = shared('2', 'Unviewed elements', {
  definition: { kind: 'question', iri: 'https://example.test/questions#unviewed', bindings: {}, tableOnly: false },
});
const UNREAD = (({ definition: _unread, ...rest }) => rest)(shared('3', 'Heat map'));
const EARLIER = shared('4', 'Earlier asset set', { assets: 'd'.repeat(64), authorName: 'Robin Example' });
const listed = (revision: string, ...reports: SharedReport[]): SharedReportList => ({ revision: revision.repeat(64), reports });
const refusal = (status: number, code: string) => Object.assign(new Error('Refused.'), { status, code });

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** A hosted session over the stub model, with the shared list the platform would keep for it. */
async function hosted(access: SharedReportAccess | undefined, component: Component, props: Record<string, unknown>,
  privateReports: SavedReport[] = []) {
  const source = createStubSource();
  const reports = {
    list: vi.fn(async () => listed('a', OWN, QUESTION, UNREAD, EARLIER)),
    add: vi.fn(async (_revision: string, report: NewSharedReport) => {
      const created = shared('5', report.name, { own: true, definition: report.definition });
      return { list: listed('b', OWN, QUESTION, UNREAD, EARLIER, created), created };
    }),
    remove: vi.fn(async (_revision: string, id: string) =>
      listed('c', ...[OWN, QUESTION, UNREAD, EARLIER].filter(report => report.id !== id))),
  };
  const state = { access };
  // As the platform source does, each reading of the account's access is a new record.
  const capabilities = vi.fn(async () => ({ ...await source.capabilities(), ...(state.access ? { sharedReports: { ...state.access } } : {}) }));
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({
    ...source, capabilities,
    open: async ref => {
      const model = await source.open(ref);
      const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
      return { ...model, platform: { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, sharedReports: reports,
        branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() } };
    },
  });
  // The stub has no editor, and with it no private list: give the session the scope a hosted model has.
  session.savedReportScope = { assets: ASSETS, reports: {
    durable: false, list: async () => [...privateReports], save: async () => [...privateReports], remove: async () => [],
  } };
  mounted = createApp(component, props);
  mounted.use(pinia);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const button = (name: string) => [...root.querySelectorAll('button')].find(item => item.textContent?.trim() === name);
  const choose = async (id: string) => {
    const select = root.querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change'));
    await nextTick();
  };
  const said = () => ({
    status: [...root.querySelectorAll('[role=status]')].map(item => item.textContent?.trim()),
    alert: [...root.querySelectorAll('[role=alert]')].map(item => item.textContent?.trim()),
  });
  return { button, capabilities, choose, reports, root, said, session, state };
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

it('lists the model\'s shared reports and opens one under the rule of a private definition (Req 12.15)', async () => {
  const restore = vi.fn(() => true);
  const { button, choose, reports, root, said } = await hosted({ add: false, manage: false }, SharedReports, { restore });
  const region = root.querySelector('section')!;
  expect(region.getAttribute('aria-label')).toBe('Shared reports');
  // Reading the list reads the account's access again, which must not read the list again.
  expect(reports.list).toHaveBeenCalledOnce();
  expect([...root.querySelectorAll('option')].map(option => option.textContent)).toEqual(
    ['', 'Roadmap as a table', 'Unviewed elements', 'Heat map', 'Earlier asset set']);
  expect(button('Open shared report')!.disabled).toBe(true);

  await choose(OWN.id);
  expect(root.textContent).toContain('You shared this on');
  button('Open shared report')!.click();
  await nextTick();
  expect(restore).toHaveBeenCalledWith(ROADMAP);
  expect(said()).toEqual({ status: ['Opened Roadmap as a table.'], alert: [] });

  await choose(QUESTION.id);
  expect(said()).toEqual({ status: [], alert: [] });
  // Another member is named by name, and without a name as Member with the end of the account's id (Req 9.7).
  expect(root.textContent).toContain('Member 2222 shared this on');
  await choose(EARLIER.id);
  expect(root.textContent).toContain('Robin Example shared this on');
  await choose(QUESTION.id);
  button('Open shared report')!.click();
  await nextTick();
  expect(said().status).toEqual(['Opened Unviewed elements. Run the report to see the current result.']);

  // A question, field or selection the open model no longer has.
  restore.mockReturnValueOnce(false);
  button('Open shared report')!.click();
  await nextTick();
  expect(said()).toEqual({ status: [], alert: ['This definition uses a question, field, or selection that is unavailable in the open model.'] });

  // A record this version cannot read is listed and not opened.
  const opened = restore.mock.calls.length;
  await choose(UNREAD.id);
  button('Open shared report')!.click();
  await nextTick();
  expect(said().alert).toEqual(['This version of the workspace cannot read this shared definition.']);
  expect(restore).toHaveBeenCalledTimes(opened);

  // One made with other assets, such as the bundled set of an earlier kernel, opens where its settings still
  // apply, and says that the metamodel has changed (WD-79). Where they do not, it says which of the two it is.
  await choose(EARLIER.id);
  button('Open shared report')!.click();
  await nextTick();
  expect(restore).toHaveBeenLastCalledWith(EARLIER.definition);
  expect(said()).toEqual({ status: ['Opened Earlier asset set. The metamodel has changed since this definition was saved.'], alert: [] });
  restore.mockReturnValueOnce(false);
  button('Open shared report')!.click();
  await nextTick();
  expect(said()).toEqual({ status: [], alert: [
    'This definition was made with another metamodel, and its question, a field, or a selection is unavailable in the open model.',
  ] });

  // A viewer removes nothing, and reads the list again when asked.
  for (const report of [OWN, QUESTION]) {
    await choose(report.id);
    expect(button('Remove shared report')).toBeUndefined();
  }
  reports.list.mockResolvedValueOnce(listed('d', QUESTION));
  button('Reload shared reports')!.click();
  await settle();
  expect(reports.list).toHaveBeenCalledTimes(2);
  expect([...root.querySelectorAll('option')].map(option => option.textContent)).toEqual(['', 'Unviewed elements']);
  expect(root.querySelector('select')!.value).toBe(QUESTION.id);
});

it('removes a shared report after a second step, for the account that may (Req 12.15)', async () => {
  const { button, choose, reports, root, said, session, state } = await hosted({ add: true, manage: false }, SharedReports, { restore: () => true });
  // An editor removes what it shared.
  await choose(QUESTION.id);
  expect(button('Remove shared report')).toBeUndefined();
  await choose(OWN.id);
  button('Remove shared report')!.click();
  await nextTick();
  expect(button('Open shared report')).toBeUndefined();
  button('Cancel')!.click();
  await nextTick();
  expect(reports.remove).not.toHaveBeenCalled();
  button('Remove shared report')!.click();
  await nextTick();
  button('Remove for all members')!.click();
  await settle();
  expect(reports.remove).toHaveBeenCalledWith('a'.repeat(64), OWN.id);
  expect(said()).toEqual({ status: ['Removed Roadmap as a table from the shared reports.'], alert: [] });
  expect(root.querySelector('select')!.value).toBe('');
  expect([...root.querySelectorAll('option')].map(option => option.textContent)).not.toContain('Roadmap as a table');

  // A curator removes another account's; a definition removed first by someone else is said to be gone.
  state.access = { add: true, manage: true };
  reports.list.mockResolvedValueOnce(listed('c', QUESTION, UNREAD, EARLIER));
  button('Reload shared reports')!.click();
  await settle();
  expect(session.sharedReportAccess).toEqual({ add: true, manage: true });
  await choose(QUESTION.id);
  reports.remove.mockRejectedValueOnce(refusal(404, 'not_found'));
  reports.list.mockResolvedValueOnce(listed('e', UNREAD, EARLIER));
  button('Remove shared report')!.click();
  await nextTick();
  button('Remove for all members')!.click();
  await settle();
  expect(said()).toEqual({ status: [], alert: ['This shared report is no longer in the list.'] });
  expect(root.querySelector('select')!.value).toBe('');
  expect(button('Remove for all members')).toBeUndefined();

  // A list that cannot be read says so, and is not offered once the account no longer reads the whole model.
  reports.list.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  button('Reload shared reports')!.click();
  await settle();
  expect(said().alert).toEqual(['Could not load the shared reports.']);
  expect(root.querySelector('select')).toBeNull();
  state.access = undefined;
  reports.list.mockRejectedValueOnce(refusal(403, 'forbidden'));
  button('Reload shared reports')!.click();
  await settle();
  expect(root.querySelector('section')).toBeNull();
});

it('shares a private definition under its name, where the account may (Req 12.15)', async () => {
  const kept: SavedReport = { id: 'private-1', name: 'Roadmap for the board', assets: ASSETS, definition: ROADMAP };
  const { button, choose, reports, said, session } = await hosted({ add: true, manage: false }, SavedReports,
    { restore: () => true }, [kept]);
  // Sharing is a change to the shared list, which Reports reads beside the private one.
  expect(button('Share report')!.disabled).toBe(true);
  await session.loadSharedReports();
  await choose(kept.id);
  expect(button('Share report')!.disabled).toBe(false);
  button('Share report')!.click();
  await settle();
  expect(reports.add).toHaveBeenCalledWith('a'.repeat(64), { name: kept.name, assets: ASSETS, definition: ROADMAP });
  expect(said()).toEqual({ status: ['Shared Roadmap for the board with the members who can open this model.'], alert: [] });
  expect(session.sharedReports?.reports.map(report => report.name)).toContain(kept.name);

  for (const [status, code, message] of [
    [409, 'report_definition_exists', 'A shared report already has this name.'],
    [409, 'report_definition_limit', 'This model has as many shared reports as it keeps. Remove one first.'],
    [400, 'invalid_request', 'The platform did not accept this definition. A shared report\'s name has at most 120 characters.'],
    [500, 'internal', 'Could not change the shared reports.'],
  ] as const) {
    reports.add.mockRejectedValueOnce(refusal(status, code));
    button('Share report')!.click();
    await settle();
    expect(said()).toEqual({ status: [], alert: [message] });
  }
});

it('opens a private definition made with other assets where its settings still apply (Req 12.13, WD-79)', async () => {
  const restore = vi.fn(() => true);
  // Kept with the digest of other assets than the open model's: the bundled set of an earlier kernel, for one.
  const kept: SavedReport = { id: 'private-1', name: 'Roadmap for the board', assets: 'd'.repeat(64), definition: ROADMAP };
  const current: SavedReport = { id: 'private-2', name: 'Roadmap today', assets: ASSETS, definition: ROADMAP };
  const { button, choose, said } = await hosted({ add: false, manage: false }, SavedReports, { restore }, [kept, current]);

  await choose(kept.id);
  button('Open report')!.click();
  await nextTick();
  expect(restore).toHaveBeenLastCalledWith(ROADMAP);
  expect(said()).toEqual({ status: ['Opened Roadmap for the board. The metamodel has changed since this definition was saved.'], alert: [] });
  restore.mockReturnValueOnce(false);
  button('Open report')!.click();
  await nextTick();
  expect(said()).toEqual({ status: [], alert: [
    'This definition was made with another metamodel, and its question, a field, or a selection is unavailable in the open model.',
  ] });

  // One made with the open model's assets says nothing of the metamodel, opened or not.
  await choose(current.id);
  button('Open report')!.click();
  await nextTick();
  expect(said()).toEqual({ status: ['Opened Roadmap today.'], alert: [] });
  restore.mockReturnValueOnce(false);
  button('Open report')!.click();
  await nextTick();
  expect(said()).toEqual({ status: [], alert: ['This definition uses a question, field, or selection that is unavailable in the open model.'] });
});

it('offers no sharing to an account that only reads the shared list', async () => {
  const kept: SavedReport = { id: 'private-1', name: 'Roadmap for the board', assets: ASSETS, definition: ROADMAP };
  const { button, choose } = await hosted({ add: false, manage: false }, SavedReports, { restore: () => true }, [kept]);
  await choose(kept.id);
  expect(button('Open report')!.disabled).toBe(false);
  expect(button('Share report')).toBeUndefined();
});

it('shows no shared list where the source keeps none', async () => {
  const { reports, root } = await hosted(undefined, SharedReports, { restore: () => true });
  expect(root.querySelector('section')).toBeNull();
  expect(reports.list).not.toHaveBeenCalled();
});

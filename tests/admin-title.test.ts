import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import AdminScreen from '../src/features/admin/AdminScreen.vue';
import { createTranslator } from '../src/i18n';
import type { ModelSource, OpenModel } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** The stub model as a hosted one, whose workspace gives its name as `workspaceName` says. */
function hostedSource(workspaceName?: () => Promise<string>): ModelSource {
  const source = createStubSource();
  return {
    ...source, capabilities: async () => ({ ...await source.capabilities(), administer: true }),
    open: async (ref): Promise<OpenModel> => {
      const model = await source.open(ref);
      const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
      return { ...model, platform: { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
        ...(workspaceName ? { workspaceName } : {}),
        branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() } };
    },
  };
}

async function administration(source: ModelSource) {
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start(source);
  mounted = createApp(AdminScreen);
  mounted.use(pinia);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  return { session, title: () => root.querySelector('h1')!.textContent };
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

it('names the hosted workspace in the title of Administration (Req 14.9)', async () => {
  const name = vi.fn(async () => 'Shop architecture');
  const { title } = await administration(hostedSource(name));
  expect(name).toHaveBeenCalledOnce();
  expect(title()).toBe('Administration of Shop architecture');
});

it('keeps the plain title for a source without a workspace, and when the name cannot be read (Req 14.9)', async () => {
  const { title } = await administration(createStubSource());
  expect(title()).toBe('Administration');
  mounted!.unmount();
  await stop!();
  const refused = await administration(hostedSource(async () => { throw new Error('The platform returned HTTP 503.'); }));
  expect(refused.title()).toBe('Administration');
  expect(refused.session.actionError).toBe('');
});

it('shows the name of the open model’s workspace only, also when an earlier one answers late (Req 14.9)', async () => {
  let answer: (name: string) => void = () => {};
  const { session, title } = await administration(hostedSource(() => new Promise(resolve => { answer = resolve; })));
  expect(title()).toBe('Administration');
  const late = answer;
  await session.start(hostedSource(async () => 'Second workspace'));
  await settle();
  expect(title()).toBe('Administration of Second workspace');
  late('First workspace');
  await settle();
  expect(title()).toBe('Administration of Second workspace');
  // The name goes with the model it was read for.
  await session.start(hostedSource());
  await settle();
  expect(title()).toBe('Administration');
});

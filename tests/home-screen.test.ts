import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import HomeScreen from '../src/features/home/HomeScreen.vue';
import ReviewScreen from '../src/features/review/ReviewScreen.vue';
import { createTranslator } from '../src/i18n';
import type { OpenModel, PlatformReview, PlatformReviewSummary, SourceIdentity } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

const ME = 'oidc-' + 'a'.repeat(64);
const PROGRAM = 'svc-' + 'b'.repeat(64);
const SIGNED_IN: SourceIdentity = { actorId: ME, name: 'alex@example.test' };
const REVIEWS: PlatformReviewSummary[] = [
  { id: 'own', branchId: 'main', targetVersion: 'v2', authorId: ME, origin: 'workspace', state: 'ready', message: 'Rename Payments' },
  { id: 'imported', branchId: 'main', targetVersion: 'v2', authorId: PROGRAM, authorName: 'Nightly import', origin: 'workspace', state: 'ready' },
  { id: 'earlier', branchId: 'main', targetVersion: 'v1', authorId: PROGRAM, authorName: 'Nightly import', origin: 'la-gram',
    state: 'published', message: 'Add Billing' },
];

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/**
 * A screen over the open branch of a hosted model, for an account that may or may not publish, with the address
 * at `path`. Home is the screen unless `screen` names another. The branch lists `REVIEWS` unless `list` gives the
 * list.
 */
async function mount(setup: { publish: boolean; identity?: SourceIdentity; screen?: typeof ReviewScreen; path?: string;
  list?: () => Promise<PlatformReviewSummary[]> }) {
  const source = createStubSource();
  const [summary] = await source.listModels();
  const model = await source.open(summary!.ref);
  const reviews = vi.fn(setup.list ?? (async () => REVIEWS));
  const review = vi.fn(async (id: string) => ({ review: { ...REVIEWS.find(item => item.id === id)!, modelId: 'orders',
    state: 'ready' } as PlatformReview }));
  const opened: OpenModel = { ...model, platform: {
    branch: { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id },
    assetBundle: { id: 'la-gram-bundled', sha256: '0'.repeat(64) }, reviews,
    branches: async () => [], review, publish: vi.fn(), previewMerge: vi.fn(),
  } };
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({ ...source, open: async () => opened, capabilities: async () => ({
    ...await source.capabilities(), write: 'propose' as const, publish: setup.publish,
    ...(setup.identity ? { identity: setup.identity } : {}),
  }) });
  const empty = { render: () => null };
  const router = createRouter({ history: createMemoryHistory(), routes: ['home', 'inventory', 'diagrams', 'review']
    .map(name => ({ path: name === 'home' ? '/' : '/' + name, name, component: empty })) });
  await router.push(setup.path ?? '/');
  mounted = createApp(setup.screen ?? HomeScreen);
  mounted.use(pinia);
  mounted.use(router);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const section = root.querySelector('.law-home-reviews');
  const groups = Object.fromEntries([...section?.querySelectorAll('section') ?? []].map(group => [
    group.querySelector('h3')?.textContent,
    [...group.querySelectorAll('a')].map(link => [link.textContent?.trim(), link.getAttribute('href')]),
  ]));
  return { reviews, review, router, root, section, groups };
}
const home = (setup: { publish: boolean; identity?: SourceIdentity }) => mount(setup);

it("lists the open branch's reviews: waiting for review, the account's own, and the latest published", async () => {
  const { reviews, section, groups } = await home({ publish: true, identity: SIGNED_IN });
  expect(reviews).toHaveBeenCalled();
  expect(section?.querySelector('h2')?.textContent).toBe('Changes and reviews');
  expect(section?.textContent).toContain('On the branch main.');
  expect(groups).toEqual({
    // A review without a time ends with the last eight characters of its id.
    'Waiting for review': [['Workspace changes · Nightly import (program) · Ready to publish · imported', '/review?review=imported']],
    'Your proposals': [['Rename Payments · Ready to publish · own', '/review?review=own']],
    'Published recently': [['Add Billing · Nightly import (program) · Published · earlier', '/review?review=earlier']],
  });
});

it('says that the reviews are loading until the list arrives', async () => {
  let arrive: (reviews: PlatformReviewSummary[]) => void = () => {};
  const { section } = await mount({ publish: true, identity: SIGNED_IN, list: () => new Promise(resolve => { arrive = resolve; }) });
  expect(section?.querySelector('[role="status"]')?.textContent).toBe('Loading reviews…');
  arrive(REVIEWS);
  await settle();
  expect(section?.querySelector('[role="status"]')).toBeNull();
  expect(section?.querySelectorAll('li')).toHaveLength(3);
});

it('shows nothing waiting to an account that may not publish, and no proposals when the source names no account', async () => {
  expect(Object.keys((await home({ publish: false, identity: SIGNED_IN })).groups)).toEqual(['Your proposals', 'Published recently']);
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  expect(Object.keys((await home({ publish: true })).groups)).toEqual(['Waiting for review', 'Published recently']);
});

it('opens the review that a link from Home names, and then drops it from the address', async () => {
  const { review, router, root } = await mount({ publish: true, identity: SIGNED_IN, screen: ReviewScreen, path: '/review?review=imported' });
  expect(review).toHaveBeenCalledWith('imported');
  expect(router.currentRoute.value.query).toEqual({});
  expect(root.textContent).toContain('Author Nightly import (program)');
  expect(root.textContent).toContain('Origin Workspace');
});

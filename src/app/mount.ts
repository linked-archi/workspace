import { createApp, watch } from 'vue';
import { createPinia } from 'pinia';
import {
  createMemoryHistory,
  createRouter,
  createWebHashHistory,
  createWebHistory,
  type RouterHistory,
} from 'vue-router';
import App from './App.vue';
import { ROUTES } from './routes';
import { WorkspaceKey } from './context';
import { createTranslator } from '../i18n';
import { useSessionStore } from '../stores/session';
import { resolveSource } from '../sources/resolve';
import { claimUrlRouting, releaseUrlRouting } from '../element/routing-owner';
import type { ResolvedConfig, RoutingConfig } from '../config';
import type { Emit } from '../element/events';

export interface WorkspaceHandle {
  unmount(): void;
  isDirty(): boolean;
}

function createHistory(routing: RoutingConfig): RouterHistory {
  switch (routing.mode) {
    case 'history':
      return createWebHistory(routing.base);
    case 'hash':
      return createWebHashHistory(routing.base);
    case 'memory': {
      const history = createMemoryHistory();
      if (routing.initial !== undefined && routing.initial !== '/') history.replace(routing.initial);
      return history;
    }
  }
}

/**
 * One workspace application: its own Pinia, router and translator, so instances share nothing (WD-3).
 * `owner` is the element, which claims the URL when the routing asks for it (WD-9).
 */
export function mountWorkspace(container: Element, config: ResolvedConfig, emit: Emit, owner: object): WorkspaceHandle {
  const t = createTranslator(config.locale);
  let alive = true;
  let routing: RoutingConfig = config.routing;
  if (routing.mode !== 'memory' && !claimUrlRouting(owner)) {
    emit('la-error', { code: 'routing-taken', message: t('error.routingTaken') });
    routing = { mode: 'memory' };
  }

  const app = createApp(App);
  app.config.errorHandler = error => {
    emit('la-error', { code: 'internal', message: error instanceof Error ? error.message : String(error) });
  };
  const pinia = createPinia();
  app.use(pinia);
  const session = useSessionStore(pinia);

  const history = createHistory(routing);
  const router = createRouter({ history, routes: ROUTES });
  router.beforeEach(async to => {
    if (!to.meta.requiresAdmin && !to.meta.requiresAccount) return true;
    await session.whenStarted();
    if (to.meta.requiresAccount) return session.offersAccount ? true : { name: 'home' };
    return config.features.admin && session.capabilities?.administer === true ? true : { name: 'home' };
  });
  router.afterEach((to, _from, failure) => {
    if (!failure && alive) emit('la-navigate', { path: to.fullPath });
  });
  app.use(router);
  // The context has the routing that is in effect, so that a screen offers an address only if the page has one.
  app.provide(WorkspaceKey, { config: routing === config.routing ? config : { ...config, routing }, emit, t });

  const stopDirtyWatch = watch(() => session.draftChanges, (now, before) => {
    if ((now > 0) !== (before > 0) && alive) emit('la-dirty', { dirty: now > 0, changes: now });
  });
  const stopSubmissionWatch = watch(() => session.submittedChange, detail => {
    if (alive && detail) emit('la-change-submitted', detail);
  });

  app.mount(container);

  try {
    const source = resolveSource(config.source, config);
    void session.start(source, { model: config.model, version: config.version }).then(() => {
      if (!alive) return;
      if (session.status === 'open') {
        emit('la-ready', { model: session.openModel?.ref.iri ?? null, version: session.openModel?.base.id ?? null });
      } else if (session.error) {
        emit('la-error', { code: session.error.code, message: session.error.message });
      }
    });
  } catch (failure) {
    session.fail(failure);
    if (session.error) emit('la-error', { code: session.error.code, message: session.error.message });
  }

  const isDirty = () => session.unsavedWork;
  const beforeUnload = (event: BeforeUnloadEvent) => {
    // Do not ask during sign-out. The top bar has already asked about unsaved work, before the host ended the
    // session (Req 1.11, WD-86).
    if (isDirty() && !session.signingOut) { event.preventDefault(); event.returnValue = ''; }
  };
  window.addEventListener('beforeunload', beforeUnload);
  // After sign-out the browser can restore this page from its back/forward cache, for example when the person
  // goes back. The restored page would show the model to a person who has signed out, so the page is loaded
  // again, and the host answers as it does for a browser that is not signed in (Req 1.11, WD-86).
  const pageShow = (event: PageTransitionEvent) => {
    if (event.persisted && session.signingOut) window.location.reload();
  };
  window.addEventListener('pageshow', pageShow);
  return {
    isDirty,
    unmount() {
      alive = false;
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('pageshow', pageShow);
      stopDirtyWatch();
      stopSubmissionWatch();
      app.unmount();
      history.destroy();
      if (routing.mode !== 'memory') releaseUrlRouting(owner);
      void session.stop().catch(() => undefined);
    },
  };
}

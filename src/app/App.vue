<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from './TopBar.vue';
import FileBar from './FileBar.vue';
import MetamodelStudioDialog from '../features/admin/MetamodelStudioDialog.vue';
import { useWorkspace } from './context';
import { useSessionStore } from '../stores/session';

const { t, config } = useWorkspace();
const session = useSessionStore();
const router = useRouter();
const main = ref<HTMLElement | null>(null);

watch([() => session.revision, () => router.currentRoute.value.name, () => router.currentRoute.value.query.tab],
  ([, screen, tab], _previous, onCleanup) => {
    if (screen !== 'review' && !(screen === 'element' && tab === 'validation')) return;
    if (!session.editor?.writable || session.validation) return;
    // Keep visible findings current while allowing a sequence of draft edits to settle (Req 10.1).
    const timer = setTimeout(() => { if (!session.validation) void session.validate(true); }, 120);
    onCleanup(() => clearTimeout(timer));
  }, { immediate: true });

// After a navigation, move focus to the new screen's heading, so keyboard and screen-reader users
// land on what changed (Req 15.1). Not on the first screen: opening the workspace must not take focus.
let first = true;
router.afterEach(async (_to, _from, failure) => {
  if (failure) return;
  if (first) {
    first = false;
    return;
  }
  await nextTick();
  routeHeading()?.focus();
});

function routeHeading(): HTMLElement | null {
  const region = main.value;
  if (!region) return null;
  // A host's screen shows the host's markup through a slot (Req 4.5, WD-85): its first heading when the
  // host made it focusable, else the main region. The workspace does not change the host's markup.
  for (const slot of region.querySelectorAll('slot')) {
    const assigned = slot.assignedElements({ flatten: true });
    if (assigned.length === 0) continue;
    const heading = assigned.map(element => (element.matches('h1') ? element : element.querySelector('h1')))
      .find(element => element !== null);
    return heading instanceof HTMLElement && heading.hasAttribute('tabindex') ? heading : region;
  }
  return region.querySelector<HTMLElement>('[data-law-route-heading]') ?? region.querySelector<HTMLElement>('h1');
}

function skipToContent(): void {
  main.value?.focus();
}
</script>

<template>
  <div class="law-root" :lang="config.locale">
    <button type="button" class="law-skip" @click="skipToContent">{{ t('skip') }}</button>
    <TopBar />
    <FileBar />
    <main ref="main" class="law-main" tabindex="-1">
      <section v-if="session.status === 'error'" class="law-screen">
        <h1 tabindex="-1">{{ t('error.title') }}</h1>
        <p class="law-alert" role="alert">{{ session.error?.message }}</p>
      </section>
      <RouterView v-else />
    </main>
    <!-- Here, not in Administration: what is made in the Metamodel Studio is kept while another screen is open (Req 14.2, PD-21). -->
    <MetamodelStudioDialog v-if="session.studioEdit" :key="session.studioEdit.id" :edit="session.studioEdit" />
  </div>
</template>

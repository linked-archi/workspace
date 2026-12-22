<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWorkspace } from '../../app/context';
import { imageUrl } from '../../app/image-url';
import { useSessionStore } from '../../stores/session';
import ElementLifecycle from './ElementLifecycle.vue';
import ElementSubscriptions from './ElementSubscriptions.vue';
import ElementRelations from './ElementRelations.vue';
import ElementGraph from './ElementGraph.vue';
import DerivationDetails from './DerivationDetails.vue';
import ElementViewList from './ElementViewList.vue';
import ElementHistory from './ElementHistory.vue';
import PropertyEditor from './PropertyEditor.vue';
import NestedPropertyEditor from './NestedPropertyEditor.vue';

const session = useSessionStore();
const { config, t } = useWorkspace();
const route = useRoute();
const router = useRouter();
const newType = ref('');
const confirmDelete = ref(false);
const copyStatus = ref('');
const propertyColumn = ref<HTMLElement>();
const labelLanguage = ref<string>();

const sourceDetailTabs = ['comments', 'todos', 'resources', 'history'] as const;
type DetailTab = 'element' | 'subscriptions' | typeof sourceDetailTabs[number] | 'views' | 'graph' | 'validation' | 'rdf';

watch(() => route.query.iri, iri => session.select(typeof iri === 'string' ? iri : ''), { immediate: true });
const modelElement = computed(() => session.contents?.elements.find(element => element.iri === session.selected)
  ?? session.contents?.unclassified.find(element => element.iri === session.selected));
const element = computed(() => {
  if (modelElement.value) return modelElement.value;
  const row = session.selectedSourceRow;
  if (row) return { ...row, typeIri: row.type, typeLabel: session.typeLabels.get(row.type) ?? row.type };
});
const header = computed(() => session.elementHeader(modelElement.value?.typeIri ?? '', labelLanguage.value));
const lifecycle = computed(() => session.elementLifecycle(modelElement.value?.typeIri ?? ''));
const canReadSemantic = computed(() => session.editor?.writable || (session.scoped && session.hasGraphRole('semantic')));
const subscriptions = computed(() => canReadSemantic.value
  ? session.elementSubscriptions(modelElement.value?.typeIri ?? '', config.privacy.showContactDetails) : undefined);
const displayName = computed(() => header.value?.label ?? element.value?.label ?? '');
const canShowEditors = computed(() => {
  session.revision;
  return !!modelElement.value && !!session.editor?.canEditElement(modelElement.value.iri);
});
const canDelete = computed(() => {
  session.revision;
  return session.canWrite && !!modelElement.value && !!session.editor?.canDeleteElement(modelElement.value.iri);
});
const unknownTypes = computed(() => {
  session.revision;
  return modelElement.value ? session.editor?.unknownTypeIris(modelElement.value.iri) ?? [] : [];
});
const canShowFields = computed(() => canShowEditors.value
  || (session.scoped && canReadSemantic.value && !!modelElement.value && !unknownTypes.value.length));
const appearance = computed(() => session.typeAppearance(element.value?.typeIri ?? ''));
const glyph = computed(() => imageUrl(appearance.value.glyph));
const fillColor = computed(() => {
  const color = appearance.value.fillColor;
  return color && globalThis.CSS?.supports('color', color) ? color : undefined;
});
const firstDiagram = computed(() => session.elementViews.find(view => view.type === 'Diagram'));
const tabs = computed(() => {
  const items: { id: DetailTab; label: string }[] = [
    { id: 'element', label: session.elementLabel ?? t('element.details') },
  ];
  if (subscriptions.value) items.push({ id: 'subscriptions', label: t('element.subscriptions') });
  items.push(...sourceDetailTabs.map(id => ({ id, label: t(`element.${id}`) })));
  items.push({ id: 'views', label: t('element.views') });
  if (canReadSemantic.value) items.push({ id: 'graph', label: t('element.graph') });
  if (session.editor?.writable) items.push({ id: 'validation', label: t('element.validation') });
  items.push({ id: 'rdf', label: t('element.rdfTab') });
  return items;
});
const activeTab = computed(() => modelElement.value ? tabs.value.find(tab => tab.id === route.query.tab)?.id ?? 'element' : 'element');
const sourceDetailTab = computed(() => sourceDetailTabs.find(id => id === activeTab.value));
const turtle = computed(() => activeTab.value === 'rdf' ? session.elementRdf(config.privacy.showContactDetails) : '');
const findings = computed(() => session.validation?.results.filter(result => result.focusNode.value === session.selected).map(result => ({
  result, contact: session.privateFinding(result, config.privacy.showContactDetails),
})) ?? []);
const fieldLabels = computed(() => new Map(canShowEditors.value ? session.fields.map(field => [field.path, field.label]) : []));
const typeConflicts = computed(() => !canShowEditors.value || newType.value === element.value?.typeIri
  ? []
  : session.typeChangeConflicts(newType.value));

watch([() => element.value?.iri, () => element.value?.typeIri], ([, type]) => {
  newType.value = type ?? '';
  confirmDelete.value = false;
  copyStatus.value = '';
}, { immediate: true });
watch([() => session.openModel, () => session.selected], () => { labelLanguage.value = undefined; });

function tabLocation(tab: DetailTab) {
  return { name: 'element', query: { iri: element.value?.iri, tab: tab === 'element' ? undefined : tab } };
}

async function showFindingField(path: string) {
  const iri = element.value?.iri;
  if (await router.push(tabLocation('element'))) return;
  await nextTick();
  if (iri !== element.value?.iri) return;
  const heading = propertyColumn.value?.querySelector<HTMLElement>(
    `:scope > .law-panel > [data-path="${CSS.escape(path)}"] > h3`,
  );
  heading?.focus();
}

async function copyIri() {
  const iri = element.value?.iri;
  if (!iri) return;
  let message = t('element.iriCopied');
  try {
    await navigator.clipboard.writeText(iri);
  } catch {
    message = t('element.copyFailed');
  }
  if (iri === element.value?.iri) copyStatus.value = message;
}

async function remove() {
  if (!canDelete.value) return;
  await session.remove(session.selected);
  if (!session.actionError) await router.push({ name: 'inventory' });
}
</script>

<template>
  <section class="law-screen law-wide law-fact-sheet">
    <template v-if="element">
      <div class="law-fact-breadcrumb">
        <RouterLink :to="{ name: 'inventory' }" class="law-link" :aria-label="t('element.backToInventory')">{{ t('inventory.title') }}</RouterLink>
        <span aria-hidden="true"> › </span> <span :lang="header?.nameLanguage">{{ displayName }}</span>
      </div>
      <header class="law-fact-header">
        <span v-if="glyph || fillColor" class="law-fact-glyph" aria-hidden="true">
          <svg v-if="fillColor" width="44" height="44" viewBox="0 0 44 44">
            <rect width="44" height="44" :fill="fillColor" />
          </svg>
          <img v-if="glyph" :src="glyph" alt="" width="26" height="26" decoding="async" referrerpolicy="no-referrer">
        </span>
        <div class="law-fact-heading">
          <div class="law-fact-title">
            <h1 tabindex="-1" :lang="header?.nameLanguage">{{ displayName }}</h1>
            <label v-if="header && header.languages.length > 1" class="law-fact-language">
              {{ t('element.language') }}
              <select :value="header.nameLanguage" @change="labelLanguage = ($event.target as HTMLSelectElement).value">
                <option v-for="language in header.languages" :key="language" :value="language">
                  {{ language || t('element.untagged') }}
                </option>
              </select>
            </label>
          </div>
          <p class="law-eyebrow">{{ header?.typeLabel ?? element.typeLabel }}</p>
          <p v-if="header?.parentTypes.length" class="law-fact-subtypes">
            {{ t('inventory.subtypeOf', { parents: header.parentTypes.join(', ') }) }}
          </p>
          <p v-if="header?.definition" class="law-fact-definition">{{ header.definition }}</p>
          <dl v-if="header?.fields.length" class="law-fact-summary">
            <div v-for="field in header.fields" :key="field.path" :data-path="field.path">
              <dt>{{ field.label }}</dt>
              <dd>
                <ul role="list">
                  <li v-for="value in field.values" :key="value.iri" :title="value.iri">
                    {{ value.label }}
                    <small v-if="value.groups.length">{{ value.groups.join(' · ') }}</small>
                  </li>
                </ul>
              </dd>
            </div>
          </dl>
          <div class="law-actions law-fact-actions">
            <details v-if="canShowEditors" class="law-fact-change-type" :key="element.iri">
              <summary class="law-button">{{ t('element.changeType') }}</summary>
              <form class="law-stack" @submit.prevent="session.changeType(newType)">
                <label>{{ t('inventory.type') }}
                  <select v-model="newType" :aria-label="t('inventory.type')">
                    <option v-for="type in session.types" :key="type.iri" :value="type.iri">{{ type.label }}</option>
                  </select>
                </label>
                <div v-if="typeConflicts.length" class="law-alert" role="status">
                  <p>{{ t('element.typeConflicts') }}</p>
                  <ul>
                    <li v-for="relation in typeConflicts" :key="relation.iri">
                      {{ session.labelOf(relation.classIri) }} · {{ session.labelOf(relation.sourceIri) }} → {{ session.labelOf(relation.targetIri) }}
                    </li>
                  </ul>
                </div>
                <button type="submit" :disabled="!session.canWrite || session.busy || !newType || newType === element.typeIri">
                  {{ t('action.apply') }}
                </button>
              </form>
            </details>
            <RouterLink v-if="config.features.diagrams && firstDiagram" :to="{ name: 'diagrams', query: { view: firstDiagram.iri } }" class="law-button">
              {{ t('element.openInDiagrams') }}
            </RouterLink>
            <button type="button" @click="copyIri">{{ t('element.copyIri') }}</button>
            <button v-if="modelElement" type="button" :disabled="!canDelete" @click="confirmDelete = true">{{ t('action.delete') }}</button>
          </div>
          <p class="law-fact-copy-status" role="status">{{ copyStatus }}</p>
        </div>
      </header>
      <div v-if="confirmDelete && canDelete" class="law-alert">
        <p>{{ t('action.confirmDelete', { name: displayName }) }}</p>
        <button @click="remove">{{ t('action.delete') }}</button>
        <button @click="confirmDelete = false">{{ t('action.cancel') }}</button>
      </div>
      <nav v-if="modelElement" class="law-fact-tabs" :aria-label="t('element.tabs')">
        <RouterLink v-for="tab in tabs" :key="tab.id" :to="tabLocation(tab.id)" custom v-slot="{ href, navigate }">
          <a :href="href" :aria-current="activeTab === tab.id ? 'page' : undefined" @click="navigate">{{ tab.label }}</a>
        </RouterLink>
      </nav>
      <div class="law-fact-columns">
        <div v-if="modelElement" :hidden="activeTab !== 'element'" ref="propertyColumn" class="law-fact-main">
          <template v-if="canShowFields">
            <p v-if="session.fields.some(field => field.presentationIssues.length)" class="law-alert">
              {{ t('element.presentationIssue') }}
            </p>
            <section v-for="group in session.fieldGroups" :key="group.iri" class="law-panel">
              <h2>{{ group.label || t('element.properties') }}</h2>
              <template v-for="field in group.fields" :key="field.path">
                <NestedPropertyEditor v-if="field.nodeShapes?.length" :field="field" />
                <PropertyEditor v-else :field="field" />
              </template>
            </section>
          </template>
          <div v-else-if="unknownTypes.length" class="law-alert" role="status">
            <p>{{ t('element.unknownType') }}</p>
            <code v-for="typeIri in unknownTypes" :key="typeIri" class="law-iri">{{ typeIri }}</code>
          </div>
          <DerivationDetails v-if="session.elementDerivation" :derivation="session.elementDerivation" />
          <ElementLifecycle v-if="canReadSemantic" :progressions="lifecycle" />
          <ElementRelations v-if="canShowEditors || session.elementRelations.length" :editable="canShowEditors" />
        </div>
        <div v-if="activeTab === 'subscriptions' && subscriptions" class="law-fact-main">
          <ElementSubscriptions :rows="subscriptions" />
        </div>
        <div v-else-if="sourceDetailTab === 'history' && session.offersHistory" class="law-fact-main">
          <ElementHistory :element="element.iri" />
        </div>
        <div v-else-if="sourceDetailTab" class="law-fact-main">
          <section class="law-panel">
            <h2 tabindex="-1" data-law-route-heading>{{ t(`element.${sourceDetailTab}`) }}</h2>
            <p class="law-muted">{{ t(session.capabilities?.[sourceDetailTab]
              ? 'element.sourceDetailUnavailable' : `element.${sourceDetailTab}Unavailable`) }}</p>
          </section>
        </div>
        <div v-else-if="activeTab === 'views'" class="law-fact-main">
          <section class="law-panel">
            <h2 tabindex="-1" data-law-route-heading>{{ t('element.views') }}</h2>
            <ElementViewList />
          </section>
        </div>
        <div v-else-if="activeTab === 'graph'" class="law-fact-main">
          <ElementGraph />
        </div>
        <div v-else-if="activeTab === 'validation'" class="law-fact-main">
          <section class="law-panel" aria-live="polite">
            <h2 tabindex="-1" data-law-route-heading>{{ t('validation.title') }}</h2>
            <p v-if="session.validating" class="law-muted">{{ t('action.validating') }}</p>
            <p v-else-if="!session.validation" class="law-muted">{{ t('element.validationPending') }}</p>
            <p v-else-if="!findings.length" class="law-muted">{{ t('element.validationClean') }}</p>
            <ul v-else class="law-fact-list">
              <li v-for="({ result: finding, contact }, index) in findings" :key="index">
                <p class="law-finding-message"><strong>{{ finding.severity }}</strong> · {{ contact ? t('validation.contactPrivate') : finding.message }}</p>
                <code class="law-iri">{{ (finding.withinShape ?? finding.sourceShape).value }}</code>
                <button v-if="fieldLabels.has(finding.resultPath.value)" type="button" @click="showFindingField(finding.resultPath.value)">
                  {{ t('element.showField', { name: fieldLabels.get(finding.resultPath.value) ?? '' }) }}
                </button>
              </li>
            </ul>
          </section>
        </div>
        <div v-else-if="activeTab === 'rdf'" class="law-fact-main">
          <section class="law-panel">
            <h2 tabindex="-1" data-law-route-heading>{{ t('element.rdf') }}</h2>
            <pre class="law-fact-rdf">{{ turtle }}</pre>
          </section>
        </div>
        <aside class="law-fact-rail" :aria-label="t('element.context')">
          <section v-if="modelElement && canReadSemantic && activeTab !== 'subscriptions'" class="law-panel">
            <h2>{{ t('element.subscriptions') }}</h2>
            <p v-if="!subscriptions" class="law-muted">{{ t('element.noSubscriptionFields') }}</p>
            <p v-else-if="!subscriptions.length" class="law-muted">{{ t('element.noSubscriptions') }}</p>
            <RouterLink v-else :to="tabLocation('subscriptions')" class="law-link">
              {{ t('element.viewSubscriptions', { count: subscriptions.length }) }}
            </RouterLink>
          </section>
          <section v-if="modelElement" class="law-panel">
            <h2>{{ t('element.sources') }}</h2>
            <ul v-if="session.elementSources.length" class="law-fact-list">
              <li v-for="source in session.elementSources" :key="source.iri">
                {{ source.label }} <code class="law-iri">{{ source.iri }}</code>
              </li>
            </ul>
            <p v-else class="law-muted">{{ t(session.hasGraphRole('provenance') ? 'element.noSources' : 'element.scopedSources') }}</p>
          </section>
          <section v-if="modelElement && activeTab !== 'views'" class="law-panel">
            <h2>{{ t('element.appearsInViews') }}</h2>
            <ElementViewList />
          </section>
          <section class="law-panel">
            <h2>{{ t('element.iri') }}</h2>
            <code class="law-iri">{{ element.iri }}</code>
          </section>
        </aside>
      </div>
    </template>
    <template v-else>
      <h1 tabindex="-1">{{ session.elementLabel ?? t('inventory.title') }}</h1>
      <p>{{ t('element.empty') }}</p>
    </template>
  </section>
</template>

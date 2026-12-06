<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { termOf, type PropertyShape, type RdfValue } from '@linked.archi/kernel/property-shapes';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import type { NestedTrail } from '../../model/nested-forms';

const props = defineProps<{
  field: PropertyShape;
  trail?: NestedTrail;
  inventoryCell?: { iri: string; columnId: string };
  relationshipIri?: string;
  singleValue?: boolean;
}>();
const emit = defineEmits<{ applied: []; cancel: []; preview: [value: RdfValue] }>();
const session = useSessionStore();
const { t, config } = useWorkspace();
const values = ref<RdfValue[]>([]);
const languageString = NAMESPACES.rdf + 'langString';
const stringDatatype = NAMESPACES.xsd + 'string';
const inputModes = { date: 'text', integer: 'numeric', decimal: 'decimal', uri: 'url', boolean: 'text' } as const;
const datatypeEditor = computed(() => {
  switch (props.field.datatype) {
    case NAMESPACES.xsd + 'boolean': return 'boolean';
    case NAMESPACES.xsd + 'date': return 'date';
    case NAMESPACES.xsd + 'integer': return 'integer';
    case NAMESPACES.xsd + 'decimal': return 'decimal';
    case NAMESPACES.xsd + 'anyURI': return 'uri';
  }
});
const canEdit = computed(() => session.canWrite && !session.busy && !props.field.unsupported.length);
const classPicker = computed(() => !props.field.choices.length ? props.field.classIri : undefined);
const candidates = computed(() => classPicker.value ? session.classReferences(classPicker.value) : []);
const candidateIris = computed(() => new Set(candidates.value.map(({ iri }) => iri)));
const statements = computed(() => props.field.unsupported.length
  ? session.propertyStatements(props.field.path, props.trail, config.privacy.showContactDetails, props.relationshipIri) : []);
const readOnlyMessage = computed(() => props.field.unsupported.includes('node') ? t('field.nestedReadOnly') : t('field.unsupported'));
const canApply = computed(() => canEdit.value && values.value.every(value => value.kind !== 'iri' || !!value.value.trim()));
const canAdd = computed(() => canEdit.value && (!classPicker.value || !!candidates.value.length)
  && (props.field.maxCount === undefined || values.value.length < props.field.maxCount));

watch([
  () => props.singleValue ? undefined : session.revision,
  () => props.singleValue ? undefined : props.relationshipIri ?? props.inventoryCell?.iri ?? session.selected,
  () => props.field.path,
  () => props.trail,
  () => props.singleValue,
], () => {
  if (props.singleValue) {
    values.value = [newValue()];
    return;
  }
  const cell = props.inventoryCell;
  const iri = props.relationshipIri ?? cell?.iri;
  const stored = iri ? session.inventoryValues(iri, props.field.path) : session.values(props.field.path, props.trail);
  values.value = stored.map(value => ({ ...value }));
}, { immediate: true });

async function apply() {
  if (!canApply.value) return;
  if (props.singleValue) {
    const value = values.value[0];
    emit('preview', value.kind === 'iri' ? { kind: 'iri', value: value.value } : { ...value });
    return;
  }
  const cell = props.inventoryCell;
  if (cell) {
    if (await session.setInventoryValues(cell, cell.columnId, values.value)) emit('applied');
    return;
  }
  if (props.relationshipIri) return session.setRelationshipValues(props.relationshipIri, props.field.path, values.value);
  if (props.trail) return session.setValues(props.field.path, values.value, props.trail);
  return session.setValues(props.field.path, values.value);
}

function choiceIndex(value: RdfValue): number {
  const term = termOf(value);
  return props.field.choices.findIndex(choice => termOf(choice).equals(term));
}

function choiceLabel(value: RdfValue): string {
  if (value.kind === 'iri') return session.labelOf(value.value);
  if (value.language) return `${value.value} (${value.language})`;
  if (value.datatype && value.datatype !== stringDatatype) return `${value.value} (${session.labelOf(value.datatype)})`;
  return value.value;
}

function choose(index: number, event: Event): void {
  const choice = props.field.choices[Number((event.target as HTMLSelectElement).value)];
  if (choice) values.value[index] = { ...choice };
}

function chooseReference(index: number, event: Event): void {
  const iri = (event.target as HTMLSelectElement).value;
  if (candidateIris.value.has(iri)) values.value[index] = { kind: 'iri', value: iri };
}

function safeHref(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (['https:', 'http:', 'mailto:'].includes(url.protocol)) return url.href;
  } catch { /* Relative RDF URI literals remain editable. */ }
}

function newValue(): RdfValue {
  const { choices, classIri, datatype, languages } = props.field;
  if (choices.length) return { ...choices[0] };
  if (classIri) return { kind: 'iri', value: '' };
  if (datatype && datatype !== languageString) return { kind: 'literal', value: '', datatype };
  const locale = config.locale.toLowerCase();
  const preferred = languages.some(range => {
    const tag = range.toLowerCase();
    return tag === '*' || locale === tag || locale.startsWith(`${tag}-`);
  });
  const language = props.singleValue && !preferred ? languages[0] ?? config.locale : config.locale;
  return { kind: 'literal', value: '', datatype, language };
}
</script>
<template>
<form class="law-field" :data-path="field.path" @submit.prevent="apply">
  <h3 tabindex="-1">{{field.label}} <span v-if="field.minCount" :aria-label="t('field.required')">*</span></h3><code class="law-field-path">{{field.path}}</code>
  <template v-if="field.unsupported.length">
    <p class="law-muted">{{readOnlyMessage}}</p>
    <ul v-if="statements.length" class="law-field-statements">
      <li v-for="statement in statements" :key="statement"><code>{{statement}}</code></li>
    </ul>
  </template>
  <template v-else>
    <div v-for="(value, index) in values" :key="index" class="law-value-row">
      <select v-if="field.choices.length" :value="choiceIndex(value)" :aria-label="field.label" :disabled="!canEdit" @change="choose(index, $event)">
        <option v-if="choiceIndex(value) < 0" value="-1" disabled>{{choiceLabel(value)}}</option>
        <option v-for="(choice, i) in field.choices" :key="i" :value="i">{{choiceLabel(choice)}}</option>
      </select>
      <select v-else-if="classPicker" :value="value.kind === 'iri' ? value.value : ''" :aria-label="field.label" :disabled="!canEdit" @change="chooseReference(index, $event)">
        <option v-if="value.kind !== 'iri' || !candidateIris.has(value.value)" :value="value.kind === 'iri' ? value.value : ''" disabled>
          {{value.value ? choiceLabel(value) : t('field.chooseReference')}}
        </option>
        <option v-for="candidate in candidates" :key="candidate.iri" :value="candidate.iri">{{candidate.label}}</option>
      </select>
      <select v-else-if="datatypeEditor === 'boolean' && value.kind === 'literal' && value.datatype === field.datatype"
        v-model="value.value" :aria-label="field.label" :disabled="!canEdit" required>
        <option v-if="!['true', 'false', '1', '0'].includes(value.value)" :value="value.value" disabled>{{value.value}}</option>
        <option :value="value.value === '1' ? '1' : 'true'">{{t('field.true')}}</option>
        <option :value="value.value === '0' ? '0' : 'false'">{{t('field.false')}}</option>
      </select>
      <template v-else-if="datatypeEditor && value.kind === 'literal' && value.datatype === field.datatype">
        <input v-model="value.value" type="text" :aria-label="field.label" :disabled="!canEdit"
          :inputmode="inputModes[datatypeEditor]"
          :placeholder="datatypeEditor === 'date' ? t('field.dateFormat') : undefined">
        <a v-if="datatypeEditor === 'uri' && safeHref(value.value)" :href="safeHref(value.value)" target="_blank" rel="noopener noreferrer">
          {{t('field.openLink')}}
        </a>
      </template>
      <template v-else>
        <textarea v-model="value.value" rows="2" :aria-label="field.label" :disabled="!canEdit"></textarea>
        <select v-if="!field.classIri && !field.datatype" v-model="value.kind" :aria-label="t('field.kind')" :disabled="!canEdit">
          <option value="literal">{{t('field.literal')}}</option>
          <option value="iri">{{t('field.iri')}}</option>
        </select>
        <input v-if="value.kind === 'literal' && (!field.datatype || field.datatype === languageString)"
          v-model="value.language" class="law-language" :aria-label="t('field.language')"
          :placeholder="t('field.language')" :required="value.datatype === languageString" :disabled="!canEdit">
      </template>
      <button v-if="!singleValue" type="button" @click="values.splice(index, 1)" :disabled="!canEdit">{{t('action.remove')}}</button>
    </div>
    <div class="law-actions">
      <button v-if="!singleValue" type="button" @click="values.push(newValue())" :disabled="!canAdd">
        {{t('action.add')}}
      </button>
      <button type="submit" :disabled="!canApply">{{t(singleValue ? 'inventory.previewChanges' : 'action.apply')}}</button>
      <button v-if="inventoryCell" type="button" :disabled="session.busy" @click="emit('cancel')">{{t('action.cancel')}}</button>
    </div>
  </template>
</form>
</template>

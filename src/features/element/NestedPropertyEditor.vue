<script setup lang="ts">
import { computed } from 'vue';
import type { PropertyShape } from '@linked.archi/kernel/property-shapes';
import { useWorkspace } from '../../app/context';
import type { NestedTrail } from '../../model/nested-forms';
import { useSessionStore } from '../../stores/session';
import PropertyEditor from './PropertyEditor.vue';

const props = defineProps<{ field: PropertyShape; trail?: NestedTrail }>();
const { config, t } = useWorkspace();
const session = useSessionStore();
const resourceField = computed(() => session.nestedField(props.field.path, props.trail, config.privacy.showContactDetails));
</script>

<template>
  <section class="law-field law-nested-field" :data-path="field.path">
    <h3 tabindex="-1">{{ field.label }} <span v-if="field.minCount" :aria-label="t('field.required')">*</span></h3>
    <code class="law-field-path">{{ field.path }}</code>
    <template v-if="resourceField?.unsupported">
      <p class="law-muted">{{ t('field.nestedReadOnly') }}</p>
      <ul v-if="resourceField.statements.length" class="law-field-statements">
        <li v-for="statement in resourceField.statements" :key="statement"><code>{{ statement }}</code></li>
      </ul>
    </template>
    <template v-else-if="resourceField">
      <article v-for="record in resourceField.records" :key="record.iri" class="law-nested-record" :aria-label="record.iri">
        <code class="law-iri">{{ record.iri }}</code>
        <template v-if="record.editable">
          <template v-for="child in record.fields" :key="child.path">
            <NestedPropertyEditor v-if="child.nodeShapes?.length" :field="child" :trail="record.trail" />
            <PropertyEditor v-else :field="child" :trail="record.trail" />
          </template>
        </template>
        <template v-else>
          <p class="law-muted">{{ t('field.sharedResource') }}</p>
          <details v-if="record.rdf">
            <summary>{{ t('element.rdf') }}</summary>
            <pre>{{ record.rdf }}</pre>
          </details>
        </template>
        <button v-if="record.removal" type="button" :disabled="session.busy || !session.canWrite"
          @click="session.removeNested(field.path, record.iri, trail)">
          {{ t(record.removal === 'remove' ? 'field.removeResource' : 'field.unlinkResource') }}
        </button>
      </article>
      <button type="button" :disabled="session.busy || !session.canWrite || !resourceField.canAdd"
        @click="session.addNested(field.path, trail)">{{ t('field.addResource') }}</button>
    </template>
  </section>
</template>

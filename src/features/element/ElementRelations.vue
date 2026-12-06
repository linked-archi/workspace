<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import { imageUrl } from '../../app/image-url';
import { useSessionStore } from '../../stores/session';
import DerivationDetails from './DerivationDetails.vue';
import ElementHierarchyBranch from './ElementHierarchyBranch.vue';
import PropertyEditor from './PropertyEditor.vue';

const props = defineProps<{ editable: boolean }>();
const { t } = useWorkspace();
const session = useSessionStore();
const addOpen = ref(false);
const relationship = ref('');
const target = ref('');
const newTarget = ref(false);
const targetType = ref('');
const targetName = ref('');
const editRelation = ref('');
const parentRelation = ref('');
const newParent = ref('');

const canWrite = computed(() => props.editable && session.canWrite && !session.busy);
const choices = computed(() => addOpen.value && props.editable ? session.relationChoices : undefined);
const allowed = computed(() => choices.value?.relations.find(choice => choice.iri === relationship.value)?.types);
const targets = computed(() => choices.value?.elements.filter(element => allowed.value?.has(element.typeIri)) ?? []);
const targetTypes = computed(() => choices.value?.types.filter(type => allowed.value?.has(type.iri)) ?? []);
const parentChoices = computed(() => session.reparentOptions(parentRelation.value));
const relationFields = computed(() => editRelation.value ? session.relationshipFields(editRelation.value) : []);

watch(() => session.selected, () => {
  addOpen.value = false;
  relationship.value = target.value = targetType.value = targetName.value = editRelation.value = parentRelation.value = newParent.value = '';
  newTarget.value = false;
});
watch(relationship, () => {
  target.value = '';
  targetType.value = '';
});

function selectParent(iri: string) {
  parentRelation.value = parentRelation.value === iri ? '' : iri;
  newParent.value = '';
}

async function reparent() {
  await session.reparent(parentRelation.value, newParent.value);
  if (!session.actionError) selectParent(parentRelation.value);
}

async function add() {
  if (newTarget.value) await session.relateNew(targetType.value, relationship.value, targetName.value);
  else await session.relate(target.value, relationship.value);
  if (!session.actionError) {
    target.value = targetName.value = '';
    newTarget.value = false;
  }
}
</script>

<template>
  <section class="law-panel">
    <h2>{{ t('element.relationships') }}</h2>
    <p v-if="!session.elementRelations.length" class="law-muted">{{ t('element.noRelationships') }}</p>
    <section v-for="group in session.elementRelations" :key="group.key" class="law-relation-group">
      <h3>{{ group.type }} <small>{{ t(group.outgoing ? 'element.outgoing' : 'element.incoming') }}</small></h3>
      <ul class="law-relations">
        <li v-for="row in group.rows" :key="row.iri" :data-relationship="row.iri">
          <div class="law-relation-line">
            <img v-if="imageUrl(session.typeAppearance(row.type).glyph)" width="20" height="20" alt=""
              :src="imageUrl(session.typeAppearance(row.type).glyph)" decoding="async" referrerpolicy="no-referrer">
            <RouterLink :to="{ name: 'element', query: { iri: row.other } }">{{ row.label }}</RouterLink>
            <small>{{ row.typeLabel }}</small>
            <span v-if="row.ownLabel">{{ row.ownLabel }}</span>
            <div v-if="editable && !row.derivation" class="law-actions">
              <button v-if="session.relationshipFields(row.iri).length" type="button" :disabled="!canWrite"
                :aria-expanded="editRelation === row.iri" @click="editRelation = editRelation === row.iri ? '' : row.iri">
                {{ t('element.relationshipAttributes') }}
              </button>
              <button type="button" :disabled="!canWrite || !session.editor?.canRemoveRelationship(row.iri)"
                @click="session.unrelate(row.iri)">{{ t('action.remove') }}</button>
            </div>
          </div>
          <DerivationDetails v-if="row.derivation" :derivation="row.derivation" />
          <template v-if="editRelation === row.iri">
            <PropertyEditor v-for="field in relationFields" :key="field.path" :field="field" :relationship-iri="row.iri" />
          </template>
        </li>
      </ul>
    </section>
    <details v-if="editable && session.canWrite" class="law-add-relation" :open="addOpen"
      @toggle="addOpen = ($event.target as HTMLDetailsElement).open">
      <summary>{{ t('element.openAddRelation') }}</summary>
      <form v-if="addOpen" class="law-stack" @submit.prevent="add">
        <div class="law-relation-picker">
          <label>{{ t('element.relationType') }}
            <select v-model="relationship" :aria-label="t('element.relationType')" required>
              <option value=""></option>
              <option v-for="type in choices?.relations" :key="type.iri" :value="type.iri">{{ type.label }}</option>
            </select>
          </label>
          <div class="law-stack">
            <label v-if="!newTarget">{{ t('element.target') }}
              <select v-model="target" :aria-label="t('element.target')" :disabled="!relationship" required>
                <option value=""></option>
                <option v-for="element in targets" :key="element.iri" :value="element.iri">
                  {{ element.label }} · {{ element.typeLabel }}{{ choices?.existing.get(relationship)?.has(element.iri) ? ' · ' + t('element.alreadyRelated') : '' }}
                </option>
              </select>
            </label>
            <label v-if="targetTypes.length" class="law-check">
              <input v-model="newTarget" type="checkbox"> {{ t('element.newTarget') }}
            </label>
            <template v-if="newTarget">
              <label>{{ t('element.targetType') }}
                <select v-model="targetType" :aria-label="t('element.targetType')" required>
                  <option value=""></option>
                  <option v-for="type in targetTypes" :key="type.iri" :value="type.iri">{{ type.label }}</option>
                </select>
              </label>
              <label>{{ t('element.targetName') }} <input v-model="targetName" type="text" required></label>
            </template>
          </div>
        </div>
        <div class="law-actions">
          <button class="law-primary" :disabled="!canWrite || !allowed || (newTarget ? !targetType || !targetName.trim() : !target)">
            {{ t('element.addRelation') }}
          </button>
        </div>
      </form>
    </details>
    <details v-if="session.elementHierarchy?.parents.length || session.elementHierarchy?.children.length" class="law-hierarchy">
      <summary>{{ t('element.hierarchy') }}</summary>
      <ul v-if="session.elementHierarchy?.parents.length" class="law-hierarchy-tree" :aria-label="t('element.parents')">
        <li v-for="parent in session.elementHierarchy.parents" :key="parent.iri">
          <RouterLink class="law-link" :to="{ name: 'element', query: { iri: parent.parent } }">{{ parent.label }}</RouterLink>
          <small>{{ parent.typeLabel }}</small>
          <button v-if="editable && session.canWrite" type="button" :disabled="!canWrite || !session.editor?.canRemoveRelationship(parent.iri)"
            :aria-expanded="parentRelation === parent.iri" @click="selectParent(parent.iri)">{{ t('element.changeParent') }}</button>
          <form v-if="parentRelation === parent.iri" class="law-stack" @submit.prevent="reparent">
            <label>{{ t('element.newParent') }}
              <select v-model="newParent" :aria-label="t('element.newParent')" required>
                <option value=""></option>
                <option v-for="element in parentChoices" :key="element.iri" :value="element.iri">{{ element.label }} · {{ element.typeLabel }}</option>
              </select>
            </label>
            <p v-if="!parentChoices.length" class="law-muted">{{ t('element.noParents') }}</p>
            <div class="law-actions"><button :disabled="!canWrite || !newParent">{{ t('action.apply') }}</button></div>
          </form>
        </li>
      </ul>
      <ElementHierarchyBranch v-if="session.elementHierarchy?.children.length" :branches="session.elementHierarchy.children" />
    </details>
  </section>
</template>

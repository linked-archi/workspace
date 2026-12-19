<script setup lang="ts">
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
const {t,config}=useWorkspace(),session=useSessionStore();
</script>
<template>
  <section class="law-screen">
    <p class="law-eyebrow">{{config.branding.name??'Linked.Archi'}}</p><h1 tabindex="-1">{{t('home.title')}}</h1>
    <p class="law-lede">{{session.status==='opening'?t('action.loading'):t('home.local')}}</p>
    <dl v-if="session.openModel" class="law-facts">
      <dt>{{t('home.model')}}</dt><dd>{{session.openModel.label}}</dd>
      <dt>{{t('home.version')}}</dt><dd>{{session.openModel.base.label??session.openModel.base.id}}</dd>
      <dt>{{session.elementLabel ?? t('inventory.title')}}</dt><dd class="law-number">{{session.elementCount??'—'}}</dd>
      <dt>{{t('home.metamodels')}}</dt><dd><code v-for="iri in session.metamodels" :key="iri" class="law-iri">{{iri}}</code></dd>
    </dl>
    <div v-if="session.editor" class="law-cards">
      <RouterLink :to="{name:'inventory'}" class="law-card"><strong>{{session.elementCount}}</strong><span>{{session.elementLabel}}</span></RouterLink>
      <RouterLink :to="{name:'inventory'}" class="law-card"><strong>{{session.contents?.relationships.length}}</strong><span>{{t('home.relationships')}}</span></RouterLink>
      <RouterLink :to="{name:'diagrams'}" class="law-card"><strong>{{session.views.length}}</strong><span>{{t('home.views')}}</span></RouterLink>
    </div>
    <section v-if="session.modelTypeGroups.length" class="law-panel">
      <h2>{{ t('home.summary') }}</h2>
      <div class="law-home-type-summary">
        <section v-for="group in session.modelTypeGroups" :key="group.types[0].iri">
          <h3><RouterLink class="law-link" :to="{ name: 'inventory', query: { type: group.types.map(type => type.iri) } }">
            {{ group.label || t('inventory.otherTypes') }} · {{ group.count }}
          </RouterLink></h3>
          <ul>
            <li v-for="type in group.types" :key="type.iri">
              <RouterLink class="law-link" :to="{ name: 'inventory', query: { type: type.iri } }">{{ type.label }} · {{ type.count }}</RouterLink>
            </li>
          </ul>
        </section>
      </div>
      <RouterLink v-if="session.validation" class="law-link" :to="{ name: 'inventory', query: { findings: '1' } }">
        {{ t('validation.title') }} · {{ session.validation.results.length }}
      </RouterLink>
    </section>
    <details v-if="session.editor&&(session.editor.normalization.added.length||session.editor.normalization.removed.length)" class="law-panel"><summary>{{t('home.normalized')}}</summary><pre>{{session.editor.normalization}}</pre></details>
    <section v-if="session.validation" class="law-panel"><h2>{{t('validation.title')}}</h2><p v-if="!session.validation.results.length">{{t('validation.clean')}}</p><ul><li v-for="(finding,i) in session.validation.results" :key="i"><strong>{{finding.severity}}</strong> {{finding.message}}</li></ul></section>
  </section>
</template>

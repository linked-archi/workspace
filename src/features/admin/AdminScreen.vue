<script setup lang="ts">
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';

const session = useSessionStore();
const { t } = useWorkspace();
</script>
<template>
  <section class="law-screen law-wide">
    <h1 tabindex="-1">{{ t('admin.title') }}</h1>
    <p class="law-lede">{{ t('admin.lede.loaded') }}</p>
    <p v-if="!session.metamodelInventory.length">{{ t('admin.none') }}</p>
    <section v-for="entry in session.metamodelInventory" :key="entry.iri" class="law-panel">
      <h2>{{ entry.label }}</h2>
      <code class="law-iri">{{ entry.iri }}</code>
      <dl>
        <dt>{{ t('admin.version') }}</dt>
        <dd>{{ entry.asset?.info.version || t('admin.versionUnknown') }}</dd>
        <dt>{{ t('admin.status') }}</dt>
        <dd>{{ t(`admin.load.${entry.status}`) }}</dd>
      </dl>
      <p v-if="entry.error">{{ entry.error }}</p>
      <table v-if="entry.asset?.assets.length" class="law-table">
        <thead><tr><th scope="col">{{ t('admin.document') }}</th><th scope="col">{{ t('admin.status') }}</th></tr></thead>
        <tbody>
          <tr v-for="(document, index) in entry.asset.assets" :key="index">
            <td><code class="law-iri">{{ document.documentIri }}</code></td>
            <td>{{ document.outcome }} {{ document.message }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <details v-if="session.editor" class="law-panel">
      <summary>{{ t('admin.digest') }}</summary>
      <dl>
        <template v-for="(hash, iri) in session.editor.assetDigests" :key="iri">
          <dt><code class="law-iri">{{ iri }}</code></dt>
          <dd><code class="law-iri">{{ hash }}</code></dd>
        </template>
      </dl>
    </details>
  </section>
</template>

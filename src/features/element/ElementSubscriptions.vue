<script setup lang="ts">
import { useId } from 'vue';
import { useWorkspace } from '../../app/context';
import type { ElementSubscription } from '../../sources/element-subscriptions';

defineProps<{ rows: readonly ElementSubscription[] }>();
const { config, t } = useWorkspace();
const heading = useId();
</script>

<template>
  <section class="law-panel" :aria-labelledby="heading">
    <h2 :id="heading" tabindex="-1" data-law-route-heading>{{ t('element.subscriptions') }}</h2>
    <p v-if="!rows.length" class="law-muted">{{ t('element.noSubscriptions') }}</p>
    <div v-else class="law-table-wrap law-subscription-table">
      <table class="law-table" :aria-labelledby="heading">
        <thead>
          <tr>
            <th scope="col">{{ t('element.subscriber') }}</th>
            <th scope="col">{{ t('element.subscriptionType') }}</th>
            <th scope="col">{{ t('element.subscriptionRoles') }}</th>
            <th v-if="config.privacy.showContactDetails" scope="col">{{ t('element.subscriptionContacts') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key">
            <td>{{ row.subscriber ?? t('element.unnamedSubscriber') }}</td>
            <td>{{ row.types.join(' · ') }}</td>
            <td>{{ row.roles.join(' · ') }}</td>
            <td v-if="config.privacy.showContactDetails">{{ row.contacts.join(' · ') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

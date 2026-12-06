<script setup lang="ts">
import { useId } from 'vue';
import { useWorkspace } from '../../app/context';
import type { LifecycleProgression } from '../../sources/element-lifecycle';

defineProps<{ progressions: LifecycleProgression[] | undefined }>();

const { config, t } = useWorkspace();
const heading = useId();
const dateOptions = { dateStyle: 'medium', timeZone: 'UTC' } as const;
let dateFormat: Intl.DateTimeFormat;
try {
  dateFormat = new Intl.DateTimeFormat(config.locale, dateOptions);
} catch {
  dateFormat = new Intl.DateTimeFormat('en', dateOptions);
}
</script>

<template>
  <section class="law-panel" :aria-labelledby="heading">
    <h2 :id="heading">{{ t('element.lifecycle') }}</h2>
    <p v-if="!progressions" class="law-muted">{{ t('element.noLifecycleFields') }}</p>
    <p v-else-if="!progressions.length" class="law-muted">{{ t('element.noLifecycleStages') }}</p>
    <div v-for="progression in progressions" :key="progression.iri" class="law-lifecycle-progression">
      <h3 v-if="progression.label">{{ progression.label }}</h3>
      <ol class="law-lifecycle-stages" role="list" :aria-label="progression.label">
        <li v-for="stage in progression.stages" :key="stage.iri" :aria-current="stage.current ? 'step' : undefined">
          <strong>{{ stage.label }}</strong>
          <p v-if="stage.current" class="law-lifecycle-current">{{ t('element.currentStage') }}</p>
          <dl v-for="phase in stage.phases" :key="phase.iri" class="law-lifecycle-dates">
            <div v-for="date in phase.dates" :key="date.path + ' ' + date.lexical">
              <dt>{{ date.label }}</dt>
              <dd>
                <time v-if="date.day" :datetime="date.day" :title="date.lexical">
                  {{ dateFormat.format(new Date(date.day + 'T00:00:00Z')) }}
                </time>
                <span v-else>{{ date.lexical }}</span>
              </dd>
            </div>
          </dl>
        </li>
      </ol>
    </div>
  </section>
</template>

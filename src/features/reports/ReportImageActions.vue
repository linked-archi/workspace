<script setup lang="ts">
import { renderReportImage, rasterizeReportImage } from '@linked.archi/report-view';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';

const props = defineProps<{ result?: HTMLElement; title: string; filename: string; question?: string }>();
const { config, t } = useWorkspace();
const session = useSessionStore();

function download(format: 'svg' | 'png') {
  const region = props.result;
  const model = session.openModel;
  if (!config.features.export || !region || !model) return;
  const chart = region.querySelector<SVGSVGElement>('svg[data-report-plot]');
  const table = region.querySelector('table');
  const cards = [...region.querySelectorAll<HTMLElement>('.capability-module .cap-card')];
  const source = chart ?? table ?? (cards.length ? cards : undefined);
  if (!source) return;
  return session.exportReportImage(props.filename, format, () => {
    const revision = session.editor?.dataRevision ?? session.revision;
    const notes = [...region.querySelectorAll<HTMLElement>('.law-banner, .capability-module .notice, [data-report-image-note]')]
      .map(note => note.innerText.trim()).filter(Boolean);
    const axisLabels = chart?.getAttribute('aria-label');
    const captions = [
      t('reports.imageSource', { model: model.label, revision: model.base.id }),
      ...(session.dirty ? [t('reports.imageDraft', { revision })] : []),
      ...(axisLabels ? [axisLabels] : []),
      ...notes,
    ];
    const image = renderReportImage(source, {
      title: props.title, captions,
      evidence: {
        model: model.ref.iri, base: model.base.id, question: props.question,
        draft: session.dirty, revision, metamodels: session.metamodels,
        assetDigest: session.savedReportScope?.assets, notes,
      },
    });
    return format === 'svg' ? image.svg : rasterizeReportImage(image);
  });
}
</script>

<template>
  <template v-if="config.features.export">
    <button type="button" :disabled="!result || session.busy" @click="download('svg')">{{ t('reports.downloadSvg') }}</button>
    <button type="button" :disabled="!result || session.busy" @click="download('png')">{{ t('reports.downloadPng') }}</button>
  </template>
</template>

import { defineComponent, h, onMounted, shallowRef, watch, type Plugin, type PropType } from 'vue';
import { defineLaWorkspace, type LaWorkspaceElement, type WorkspaceConfig } from '@linked.archi/workspace';

type Relayed = 'ready' | 'navigate' | 'select' | 'dirty' | 'change-submitted' | 'error';

/**
 * <LaWorkspace> for Vue hosts: a thin wrapper around the <la-workspace> element, so a Vue host gets
 * the same isolation as any other page (WD-1). The element bundle brings its own Vue.
 */
export const LaWorkspace = defineComponent({
  name: 'LaWorkspace',
  props: {
    config: { type: Object as PropType<WorkspaceConfig>, default: undefined },
    model: { type: String, default: undefined },
    version: { type: String, default: undefined },
    base: { type: String, default: undefined },
    routing: { type: String, default: undefined },
    locale: { type: String, default: undefined },
  },
  emits: ['ready', 'navigate', 'select', 'dirty', 'change-submitted', 'error'],
  setup(props, { emit, slots }) {
    defineLaWorkspace();
    const element = shallowRef<LaWorkspaceElement | null>(null);
    const pushConfig = () => {
      if (element.value) element.value.config = props.config;
    };
    onMounted(pushConfig);
    watch(() => props.config, pushConfig);
    const relay = (name: Relayed) => (event: Event) => emit(name, (event as CustomEvent).detail);
    return () => h('la-workspace', {
      ref: element,
      model: props.model,
      version: props.version,
      base: props.base,
      routing: props.routing,
      locale: props.locale,
      onLaReady: relay('ready'),
      onLaNavigate: relay('navigate'),
      onLaSelect: relay('select'),
      onLaDirty: relay('dirty'),
      onLaChangeSubmitted: relay('change-submitted'),
      onLaError: relay('error'),
      // Children go into the element, so a Vue host fills its own screens with `slot="screen-<id>"` (Req 4.5).
    }, slots.default?.());
  },
});

export const LaWorkspacePlugin: Plugin = {
  install(app) {
    app.component('LaWorkspace', LaWorkspace);
  },
};

export default LaWorkspacePlugin;

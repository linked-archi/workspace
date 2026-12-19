import { computed, defineComponent, h } from 'vue';
import { useRoute } from 'vue-router';
import { useWorkspace } from './context';
import NotFoundScreen from '../features/common/NotFoundScreen.vue';

/**
 * A screen of the host's own (Req 4.5, WD-85): a native slot, `screen-<id>`, that the host fills with
 * markup of its own, children of the element, which stay in the host's document and in its styles.
 * A render function, because `<slot>` in a Vue template is Vue's own slot, not the element.
 */
export default defineComponent({
  name: 'HostScreen',
  setup() {
    const { config, t } = useWorkspace();
    const route = useRoute();
    const screen = computed(() => config.screens.find(item => item.id === route.params.id));
    return () => {
      const current = screen.value;
      if (current === undefined) return h(NotFoundScreen);
      // What the slot shows when the host has assigned nothing to it.
      const empty = h('div', { class: 'law-screen law-host-screen-empty' }, [
        h('h1', { tabindex: '-1' }, current.label),
        h('p', { class: 'law-lede' }, t('hostScreen.empty')),
      ]);
      return h('section', { class: 'law-host-screen', key: current.id },
        [h('slot', { name: `screen-${current.id}` }, [empty])]);
    };
  },
});

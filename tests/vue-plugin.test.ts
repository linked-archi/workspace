import { afterEach, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { createStubSource } from '@linked.archi/workspace/testing';
import { LaWorkspace } from '../src/vue';

afterEach(() => document.body.replaceChildren());

it('passes the children of <LaWorkspace> into the element, for the host\'s own screens (Req 4.5, WD-85)', () => {
  const holder = document.createElement('div');
  document.body.append(holder);
  const config = { source: createStubSource(), screens: [{ id: 'costs', label: 'Costs' }] };
  const app = createApp({
    render: () => h(LaWorkspace, { config }, { default: () => [h('section', { slot: 'screen-costs' }, 'Running costs')] }),
  });
  app.mount(holder);
  const element = holder.querySelector('la-workspace');
  expect(element?.children).toHaveLength(1);
  expect(element?.firstElementChild?.getAttribute('slot')).toBe('screen-costs');
  expect(element?.firstElementChild?.textContent).toBe('Running costs');
  app.unmount();
});

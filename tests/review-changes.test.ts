import { createApp, nextTick } from 'vue';
import { expect, it } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import ReviewChanges from '../src/features/review/ReviewChanges.vue';
import { createTranslator } from '../src/i18n';
import type { EditableModel } from '../src/model/editor-session';

it('preserves the inspectable graph-aware RDF supplied by an older review source', async () => {
  const added = '<urn:subject> <urn:field> "new" <urn:semantic>';
  const app = createApp(ReviewChanges, { statements: { added: [added], removed: [] }, model: {} as EditableModel });
  app.provide(WorkspaceKey, { config: resolveConfig({}, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  app.mount(root);
  try {
    expect(root.textContent).not.toContain('Changes by element');
    expect(root.textContent).not.toContain(added);
    const disclosure = root.querySelector('details')!;
    expect(disclosure.querySelector('summary')?.textContent).toBe('RDF statements');
    disclosure.open = true;
    disclosure.dispatchEvent(new Event('toggle'));
    await nextTick();
    expect(disclosure.querySelector('pre')?.textContent).toBe(added);
  } finally { app.unmount(); }
});

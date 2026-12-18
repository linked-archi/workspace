// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { diffByElement } from '@linked.archi/kernel/model-manager/model-diff.js';
import { EditableModel } from '../src/model/editor-session';
import { comparisonFrame, isReviewDiagram, openReviewView } from '../src/model/review-diagram';

const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const shop = readFileSync(join(kernel, 'fixtures/interoperability/archimate4-demo.trig'), 'utf8');
const root = 'https://example.org/acme/shop/';
const diagram = root + 'view-service-realization';
const catalog = root + 'view-who-is-who';

it('draws the recorded coordinates and names from each read-only snapshot with its pinned notation', async () => {
  const live = await EditableModel.open(shop, 'shop.trig');
  const opened: EditableModel[] = [];
  try {
    const element = root + 'online-ordering';
    const before = live.snapshot();
    live.views.updateNodeBounds(diagram, element, { x: 564, y: 145, width: 120, height: 55 });
    live.rename(element, 'Proposed name');
    const after = live.snapshot();
    live.rename(element, 'A later edit');

    const previous = await openReviewView(live, before, diagram);
    opened.push(previous.model);
    const proposed = await openReviewView(live, after, diagram);
    opened.push(proposed.model);
    expect(previous.model.views.getNode(diagram, element)?.bounds).toMatchObject({ x: 240, y: 160 });
    expect(proposed.model.views.getNode(diagram, element)?.bounds).toMatchObject({ x: 564, y: 145 });
    expect(previous.model.labelOf(element)).toBe('Online ordering');
    expect(proposed.model.labelOf(element)).toBe('Proposed name');
    expect(proposed.model.assetDigests).toEqual(live.assetDigests);
    expect(proposed.model.palette.elementGroups).toEqual(live.palette.elementGroups);
    expect(proposed.model.writable).toBe(false);
    expect(proposed.model.dirty).toBe(false);
    expect(proposed.drawn).toBe(true);
    expect(live.labelOf(element)).toBe('A later edit');
    const diff = diffByElement(before, after);
    expect(isReviewDiagram(diff.changes.find(change => change.subject === diagram)!, diff.about)).toBe(true);
  } finally {
    opened.forEach(model => model.dispose());
    live.dispose();
  }
}, 10_000);

// It opens three models, as the test above does: 4 to 5 seconds on CI, past Vitest's default limit at
// times.
it('reads catalog membership and identifies a view absent from the other version', async () => {
  const live = await EditableModel.open(shop, 'shop.trig');
  const opened: EditableModel[] = [];
  try {
    const before = live.snapshot();
    live.views.deleteView(catalog);
    const after = live.snapshot();
    const previous = await openReviewView(live, before, catalog);
    opened.push(previous.model);
    const removed = await openReviewView(live, after, catalog);
    opened.push(removed.model);
    expect(previous.label).toBe('Who is who');
    expect(previous.members.map(member => member.label)).toEqual(['Customer', 'Shop team']);
    expect(removed.view).toBeUndefined();
    const diff = diffByElement(before, after);
    expect(isReviewDiagram(diff.changes.find(change => change.subject === catalog)!, diff.about)).toBe(false);
  } finally {
    opened.forEach(model => model.dispose());
    live.dispose();
  }
}, 10_000);

it('fits displaced and negatively positioned geometry to a common coordinate frame', () => {
  const before = { x: -180, y: 135, width: 160, height: 95 };
  const after = { x: 544, y: 125, width: 160, height: 95 };
  expect(comparisonFrame(before, after)).toBe('-180 125 884 105');
  expect(comparisonFrame(before)).toBeUndefined();
});

it('abandons a closed preview during load and keeps the live model usable', async () => {
  const live = await EditableModel.open(shop, 'shop.trig');
  try {
    const snapshot = live.snapshot();
    const controller = new AbortController();
    const opening = openReviewView(live, snapshot, diagram, controller.signal);
    controller.abort();
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
    await expect(openReviewView(live, [], diagram, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(live.views.getView(diagram)?.type).toBe('Diagram');
    expect(live.snapshot()).toEqual(snapshot);
  } finally {
    live.dispose();
  }
});

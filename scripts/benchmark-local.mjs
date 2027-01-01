// Run after npm run build. Measures the production workspace under the host CSP (Req 6.8).
// Cold times start at navigation. Warm opens remount the same local source in the current page.
// Open/filter timings end two animation frames after readiness. Scroll timing samples browser
// requestAnimationFrame cadence during two gestures of trusted wheel input and estimates missed refresh
// slots. The second gesture is measured against the target; the page's first is reported beside it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { arch, cpus, platform, totalmem, version } from 'node:os';
import { DataFactory, Parser, Writer } from 'n3';
import { chromium } from 'playwright';
import { start } from './serve.mjs';

const root = new URL('../', import.meta.url);
const kernel = new URL('node_modules/@linked.archi/kernel/', root);
const seedNamespace = 'https://example.org/acme/shop/';
const namespace = 'https://example.org/linked-archi/benchmark/';
const core = 'https://meta.linked.archi/core#';
const coreVis = 'https://meta.linked.archi/core-vis#';
const rdf = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const skos = 'http://www.w3.org/2004/02/skos/core#';
const applicationComponent = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
const businessActor = 'https://meta.linked.archi/archimate4/onto#BusinessActor';
const count = 10_000;
const shopsPerView = 25;
const maxRenderedRows = 80;
const number = value => String(value).padStart(4, '0');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const { literal, namedNode, quad } = DataFactory;

async function benchmarkFixture() {
  const seed = await readFile(new URL('fixtures/interoperability/archimate4-demo.trig', kernel), 'utf8');
  const triples = new Parser({ format: 'TriG' }).parse(seed);
  const seedModel = seedNamespace + 'model';
  const views = new Set(triples.filter(q =>
    q.predicate.value === rdf + 'type' && q.object.value === core + 'View',
  ).map(q => q.subject.value));
  const relationships = new Set(triples.filter(q => q.predicate.value === rdf + 'reifies').map(q => q.subject.value));
  // Inventory includes the shop's unplaced Technology elements (Req 6.8).
  const elements = new Set(triples.filter(q =>
    q.predicate.value === core + 'inModel' && q.object.value === seedModel
    && !views.has(q.subject.value) && !relationships.has(q.subject.value),
  ).map(q => q.subject.value));
  const placements = triples.filter(q => q.predicate.value === coreVis + 'archElement');
  const serviceRealization = seedNamespace + 'view-service-realization';
  const diagramDrawings = new Set(triples.filter(q =>
    q.predicate.value === coreVis + 'view' && q.object.value === serviceRealization,
  ).map(q => q.subject.value));
  const shops = count / elements.size;
  assert.ok(Number.isInteger(shops) && shops % shopsPerView === 0, 'The shop fixture scales to 10,000 elements');
  const elementsOfType = type => shops * new Set(triples.filter(q =>
    q.predicate.value === rdf + 'type' && q.object.value === type && elements.has(q.subject.value),
  ).map(q => q.subject.value)).size;
  const gridRows = [];
  const writer = new Writer({ format: 'TriG', prefixes: { m: namespace, mg: namespace + 'graph/' } });
  const groups = shops / shopsPerView;
  for (let shop = 0; shop < shops; shop++) {
    const group = Math.floor(shop / shopsPerView);
    const position = shop % shopsPerView;
    function rename(term) {
      if (term.termType === 'Quad') return quad(rename(term.subject), term.predicate, rename(term.object));
      if (term.termType !== 'NamedNode' || !term.value.startsWith(seedNamespace)) return term;
      const relative = term.value.slice(seedNamespace.length);
      if (relative === 'model' || relative.startsWith('graph/')) return namedNode(namespace + relative);
      if (views.has(term.value)) return namedNode(`${namespace}view/${number(group)}/${relative}`);
      return namedNode(`${namespace}shop/${number(shop)}/${relative}`);
    }
    for (const { subject, predicate, object, graph } of triples) {
      if (subject.value === seedModel && shop) continue;
      const view = views.has(subject.value);
      if (view && position) continue;
      let value = rename(object);
      if (predicate.value === skos + 'prefLabel') {
        if (subject.value === seedModel) value = literal('ArchiMate inventory benchmark', 'en');
        else value = literal(`${object.value} ${number(view ? group : shop)}`, object.language);
        if (elements.has(subject.value)) gridRows.push({ iri: rename(subject).value, label: value.value });
      }
      // Offset the shop's elements within their shared diagram instead of stacking them.
      if (predicate.value === coreVis + 'bounds-x') value = literal(String(Number(object.value) + (position % 5) * 650), object.datatype);
      if (predicate.value === coreVis + 'bounds-y') value = literal(String(Number(object.value) + Math.floor(position / 5) * 550), object.datatype);
      writer.addQuad(quad(rename(subject), predicate, value, rename(graph)));
    }
    for (const element of elements) {
      const subject = rename(namedNode(element));
      writer.addQuad(quad(subject, namedNode(namespace + 'extensions#registryCode'), literal(`EU-${number(shop)}`), namedNode(namespace + 'graph/semantic')));
    }
    writer.addQuad(quad(rename(namedNode(seedNamespace + 'payments')), namedNode(skos + 'altLabel'), literal(`Zahlungsdienst ${number(shop)}`, 'de'), namedNode(namespace + 'graph/semantic')));
  }
  const text = await new Promise((resolve, reject) => writer.end((error, output) => error ? reject(error) : resolve(output)));
  assert.equal(gridRows.length, count);
  return {
    text,
    relationships: shops * relationships.size,
    placements: shops * placements.length,
    placementsPerDiagram: shopsPerView * placements.filter(q => diagramDrawings.has(q.subject.value)).length,
    linksPerDiagram: shopsPerView * triples.filter(q =>
      q.predicate.value === coreVis + 'archRelationship' && diagramDrawings.has(q.subject.value),
    ).length,
    views: groups * views.size,
    applications: elementsOfType(applicationComponent),
    actors: elementsOfType(businessActor),
    gridRows: gridRows.sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri)),
  };
}

async function updateFilter(control, { value, checked, event, expected }) {
  return control.evaluate((input, { value, checked, event, expected }) => new Promise((resolve, reject) => {
    const root = input.getRootNode();
    const observer = new MutationObserver(onChange);
    const timeout = setTimeout(() => {
      observer.disconnect();
      reject(new Error(`Timed out waiting for ${expected}; saw ${root.querySelector('.law-lede')?.textContent}`));
    }, 30_000);
    observer.observe(root.querySelector('.law-lede'), { childList: true, subtree: true, characterData: true });
    const started = performance.now();
    if (checked === undefined) input.value = value;
    else input.checked = checked;
    input.dispatchEvent(new Event(event, { bubbles: true }));
    function onChange() {
      if (root.querySelector('.law-lede')?.textContent !== expected) return;
      observer.disconnect();
      clearTimeout(timeout);
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - started)));
    }
  }), { value, checked, event, expected });
}

function milliseconds(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return { samples: samples.map(Math.round), median: Math.round(sorted[Math.floor(sorted.length / 2)]) };
}

async function scrollToFraction(viewport, fraction) {
  await viewport.evaluate((port, fraction) => new Promise(resolve => {
    port.scrollTop = (port.scrollHeight - port.clientHeight) * fraction;
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }), fraction);
}

async function checkGridWindow(viewport, rows) {
  const window = await viewport.evaluate(port => {
    const header = port.querySelector('thead th');
    const bounds = port.getBoundingClientRect();
    const start = Math.max(bounds.top + port.clientTop, header.getBoundingClientRect().bottom);
    const end = bounds.top + port.clientTop + port.clientHeight;
    const rendered = [...port.querySelectorAll('tbody tr[aria-rowindex]')];
    return {
      scrollTop: port.scrollTop,
      rendered: rendered.length,
      rowHeight: rendered[0]?.getBoundingClientRect().height,
      configuredHeight: Number.parseFloat(getComputedStyle(port).getPropertyValue('--law-inventory-row-height')),
      start,
      end,
      visible: rendered.flatMap(row => {
        const rect = row.getBoundingClientRect();
        if (rect.top >= end || rect.bottom <= start) return [];
        const link = row.querySelector('a');
        return [{
          index: Number(row.getAttribute('aria-rowindex')),
          iri: new URLSearchParams(link.hash.split('?')[1]).get('iri'),
          label: link.textContent,
          top: rect.top,
          bottom: rect.bottom,
        }];
      }),
    };
  });
  assert.ok(window.rendered <= maxRenderedRows, `${window.rendered} rows exceeded the rendered DOM limit`);
  assert.ok(window.visible.length > 0, 'The viewport always has visible model rows');
  const { visible, rowHeight, scrollTop } = window;
  const geometry = `scrollTop=${scrollTop}, rowHeight=${rowHeight}, first=${visible[0].index} at ${visible[0].top}–${visible[0].bottom}, last=${visible.at(-1).index} at ${visible.at(-1).bottom}, viewport=${window.start}–${window.end}`;
  assert.equal(rowHeight, window.configuredHeight, `Rendered row height matches the virtual stride (${geometry})`);
  assert.ok(Math.abs((visible[0].index - 2) * rowHeight - scrollTop) <= rowHeight,
    `The viewport renders a row at the expected scroll offset (${geometry})`);
  assert.ok(visible[0].top <= window.start + 1 && visible.at(-1).bottom >= window.end - 1,
    `Rendered rows cover the viewport without a blank edge (${geometry})`);
  const expected = rows.slice(visible[0].index - 2, visible.at(-1).index - 1);
  assert.deepEqual(visible.map(({ iri, label }) => ({ iri, label })), expected, 'Every visible row matches the RDF fixture');
  return { firstRow: visible[0].index, lastRow: visible.at(-1).index, rendered: window.rendered };
}

async function sampleWheelScroll(page, viewport) {
  const refreshSamples = await page.evaluate(() => new Promise(resolve => {
    const times = [];
    function tick(now) {
      times.push(now);
      if (times.length < 25) requestAnimationFrame(tick);
      else resolve(times.slice(1).map((time, index) => time - times[index]));
    }
    requestAnimationFrame(tick);
  }));
  const refresh = refreshSamples.sort((a, b) => a - b)[12];
  await viewport.hover();
  const recorder = await viewport.evaluateHandle(port => {
    const timestamps = [];
    const start = port.scrollTop;
    let wheelEvents = 0;
    let firstWheel;
    let firstScrolled;
    let min = start;
    let max = min;
    let frame;
    const onWheel = event => {
      if (!event.isTrusted) return;
      wheelEvents++;
      firstWheel ??= event.timeStamp;
    };
    const tick = time => {
      timestamps.push(time);
      if (firstScrolled === undefined && port.scrollTop !== start) firstScrolled = time;
      min = Math.min(min, port.scrollTop);
      max = Math.max(max, port.scrollTop);
      frame = requestAnimationFrame(tick);
    };
    port.addEventListener('wheel', onWheel, { passive: true });
    frame = requestAnimationFrame(tick);
    return { stop() {
      cancelAnimationFrame(frame);
      port.removeEventListener('wheel', onWheel);
      return { timestamps, wheelEvents, travelled: max - min, firstScrollMs: firstScrolled - firstWheel };
    } };
  });
  for (let wheel = 0; wheel < 28; wheel++) {
    await page.mouse.wheel(0, 280);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  }
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const { timestamps, wheelEvents, travelled, firstScrollMs } = await recorder.evaluate(value => value.stop());
  await recorder.dispose();
  assert.ok(wheelEvents >= 10 && travelled > 2_000, 'Trusted wheel inputs scroll through several viewports');
  const intervals = timestamps.slice(1).map((time, index) => time - timestamps[index]);
  assert.ok(intervals.length >= 20, 'Collected a continuous scroll frame sample');
  const sorted = [...intervals].sort((a, b) => a - b);
  return {
    trustedWheelEvents: wheelEvents,
    distancePx: travelled,
    sampledFrames: intervals.length,
    idleRefreshMs: Math.round(refresh * 10) / 10,
    meanFps: Math.round(1_000 * intervals.length / (timestamps.at(-1) - timestamps[0]) * 10) / 10,
    p95FrameIntervalMs: Math.round(sorted[Math.ceil(sorted.length * .95) - 1] * 10) / 10,
    longestFrameIntervalMs: Math.round(sorted.at(-1) * 10) / 10,
    estimatedMissedFrames: intervals.reduce((sum, time) => sum + Math.max(0, Math.round(time / refresh) - 1), 0),
    // From the first trusted wheel event to the first animation frame that shows the scroll.
    firstScrolledFrameMs: Math.round(firstScrollMs * 10) / 10,
  };
}

async function checkVirtualGrid(page, workspace, rows) {
  const grid = workspace.getByRole('grid', { name: 'Inventory', exact: true });
  const viewport = workspace.locator('.law-inventory-viewport');
  const resultRows = grid.locator('tbody tr[aria-rowindex]');
  assert.equal(await grid.getAttribute('aria-rowcount'), String(rows.length + 1));
  assert.match(await grid.ariaSnapshot(), /grid "Inventory"[\s\S]*columnheader "Name"[\s\S]*gridcell/);
  assert.equal(await grid.locator('[tabindex="0"]').count(), 1, 'Only one grid item is in the Tab order');

  const top = await checkGridWindow(viewport, rows);
  assert.equal(top.firstRow, 2);
  // In Chromium a page's first wheel gesture usually has one late frame after its first scrolled frame, on
  // a plain scroll box outside the workspace as well. The target is the next gesture's cadence (Req 6.8).
  const firstGesture = await sampleWheelScroll(page, viewport);
  await page.waitForTimeout(1_000);
  const steady = await sampleWheelScroll(page, viewport);
  const wheeled = await checkGridWindow(viewport, rows);
  assert.ok(wheeled.firstRow > top.lastRow);
  const tabRow = await grid.locator('[tabindex="0"]').evaluate(element => Number(element.closest('tr').getAttribute('aria-rowindex')));
  assert.ok(tabRow >= wheeled.firstRow && tabRow <= wheeled.lastRow, 'The Tab stop remains visible after passive wheel scrolling');
  await scrollToFraction(viewport, .53);
  const middle = await checkGridWindow(viewport, rows);
  assert.ok(middle.firstRow > rows.length / 2 && middle.firstRow < rows.length * .6);
  await scrollToFraction(viewport, 1);
  const bottom = await checkGridWindow(viewport, rows);
  assert.equal(bottom.lastRow, rows.length + 1);

  await scrollToFraction(viewport, 0);
  await grid.getByRole('link', { name: rows[0].label, exact: true }).focus();
  const focus = () => grid.evaluate(table => {
    const cell = table.getRootNode().activeElement?.closest('td, th');
    return cell ? {
      row: Number(cell.parentElement.getAttribute('aria-rowindex')),
      column: cell.cellIndex + 1,
    } : null;
  });
  assert.deepEqual(await focus(), { row: 2, column: 1 });
  await scrollToFraction(viewport, .53);
  assert.deepEqual(await focus(), { row: 2, column: 1 }, 'Offscreen scrolling preserves DOM focus');
  assert.ok((await checkGridWindow(viewport, rows)).firstRow > rows.length / 2);
  await scrollToFraction(viewport, 0);
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await focus(), { row: 2, column: 2 });
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await focus(), { row: 3, column: 2 });
  await page.keyboard.press('PageDown');
  const paged = await focus();
  assert.ok(paged.row > 9 && paged.row < 100 && paged.column === 2);
  await page.keyboard.press('PageUp');
  assert.deepEqual(await focus(), { row: 3, column: 2 });
  assert.equal(await resultRows.last().getAttribute('aria-rowindex') === String(rows.length + 1), false);
  await page.keyboard.press('Control+End');
  assert.deepEqual(await focus(), { row: rows.length + 1, column: 3 });
  await page.keyboard.press('Control+Home');
  assert.deepEqual(await focus(), { row: 2, column: 1 });

  const selectRows = workspace.getByRole('button', { name: 'Select rows', exact: true });
  await selectRows.click();
  await grid.getByRole('checkbox', { name: `Select ${rows[0].label}`, exact: true }).focus();
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await focus(), { row: 1, column: 1 }, 'Arrow Up reaches the selection header');
  assert.equal(await grid.locator('[tabindex="0"]').count(), 1);
  await page.keyboard.press('Space');
  await workspace.getByText(`${rows.length} selected`, { exact: true }).waitFor();
  await page.keyboard.press('Control+End');
  assert.deepEqual(await focus(), { row: rows.length + 1, column: 4 });
  assert.equal(await grid.getByRole('checkbox', { name: `Select ${rows.at(-1).label}`, exact: true }).isChecked(), true,
    'Select all covers rows that were outside the rendered window');
  await page.keyboard.press('Control+Home');
  assert.deepEqual(await focus(), { row: 2, column: 1 });
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await focus(), { row: 1, column: 1 });
  await selectRows.click();
  await grid.getByRole('link', { name: rows[0].label, exact: true }).focus();

  await page.keyboard.press('Control+End');
  await page.keyboard.press('Home');
  assert.deepEqual(await focus(), { row: rows.length + 1, column: 1 });
  await page.keyboard.press('Enter');
  await workspace.getByRole('heading', { level: 1, name: rows.at(-1).label, exact: true }).waitFor();

  return { windows: { top, wheeled, middle, bottom }, scroll: { steady, firstGesture } };
}

async function checkNarrowGrid(page, workspace, firstLabel) {
  await page.setViewportSize({ width: 390, height: 840 });
  await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  const rail = workspace.getByRole('complementary', { name: 'Inventory filters', exact: true });
  const filters = workspace.getByRole('button', { name: 'Filters', exact: true });
  await filters.waitFor();
  assert.equal(await rail.isVisible(), false);
  await filters.click();
  await rail.waitFor();
  const grid = workspace.getByRole('grid', { name: 'Inventory', exact: true });
  const first = grid.getByRole('link', { name: firstLabel, exact: true });
  await first.focus();
  await page.keyboard.press('End');
  const layout = await grid.evaluate(table => {
    const root = table.getRootNode();
    const rail = root.querySelector('.law-inventory-facets').getBoundingClientRect();
    const port = table.parentElement;
    const viewport = port.getBoundingClientRect();
    const active = root.activeElement;
    const focused = active.getBoundingClientRect();
    const left = viewport.left + port.clientLeft;
    return {
      railAboveGrid: rail.bottom <= viewport.top,
      horizontalScroll: port.scrollWidth > port.clientWidth && port.scrollLeft > 0,
      focusedIdentityVisible: active.getAttribute('aria-colindex') === '3'
        && focused.left >= left - 1 && focused.right <= left + port.clientWidth + 1,
    };
  });
  assert.deepEqual(layout, { railAboveGrid: true, horizontalScroll: true, focusedIdentityVisible: true });
  await filters.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  return layout;
}

if (!existsSync(new URL('dist-site/index.html', root))) throw new Error('Run npm run build first');
const fixture = await benchmarkFixture();
const server = await start(0);
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(60_000);
  const errors = [];
  const assets = new Set();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const { pathname } = new URL(response.url());
    if (response.ok() && pathname.startsWith('/dist-site/assets/') && pathname.endsWith('.ttl')) assets.add(pathname.slice(1));
  });
  await page.route('**/fixtures/interoperability/archimate4-demo.trig', route => route.fulfill({
    contentType: 'application/trig; charset=utf-8', body: fixture.text,
  }));
  await page.addInitScript(iri => {
    document.addEventListener('la-ready', event => {
      if (event.detail.model === iri) requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('benchmark-ready')));
    });
  }, namespace + 'model');
  const cdp = await page.context().newCDPSession(page);
  async function memory() {
    // CDP reports renderer heap counters. These do not cover the browser process or all WebAssembly memory.
    await cdp.send('HeapProfiler.collectGarbage');
    return cdp.send('Runtime.getHeapUsage');
  }
  const url = `http://127.0.0.1:${server.address().port}/dist-site/#/inventory`;
  await page.goto(url);
  const workspace = page.locator('la-workspace');
  // Home and Inventory write a count in the format of the page's language, which is English on this site (Req 15.3).
  const written = value => new Intl.NumberFormat('en').format(value);
  const allResults = `${written(count)} results`;
  const initial = workspace.locator('.law-lede').getByText(allResults, { exact: true });
  await initial.waitFor();
  await page.waitForFunction(() => performance.getEntriesByName('benchmark-ready').length > 0);
  const cold = await page.evaluate(() => performance.getEntriesByName('benchmark-ready')[0].startTime);
  const coldMemory = await memory();
  console.log(`Cold startup: ${Math.round(cold)} ms`);
  const warm = [];
  for (let run = 0; run < 3; run++) {
    warm.push(await workspace.evaluate((element, run) => new Promise((resolve, reject) => {
      const listeners = new AbortController();
      const timer = setTimeout(() => {
        listeners.abort();
        reject(new Error('Reopen did not become ready'));
      }, 60_000);
      element.addEventListener('la-error', event => {
        clearTimeout(timer);
        listeners.abort();
        reject(new Error(event.detail.message));
      }, { signal: listeners.signal });
      element.addEventListener('la-ready', () => {
        clearTimeout(timer);
        listeners.abort();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - started)));
      }, { signal: listeners.signal });
      const started = performance.now();
      element.config = { ...element.config, source: { kind: 'local', sourceId: `benchmark-${run}` } };
    }), run));
    await initial.waitFor();
    console.log(`Warm open ${run + 1}: ${Math.round(warm[run])} ms`);
  }
  const warmMemory = await memory();
  const typeFilter = workspace.locator(`.law-inventory-facets input[type=checkbox][value="${applicationComponent}"]`);
  const actorFilter = workspace.locator(`.law-inventory-facets input[type=checkbox][value="${businessActor}"]`);
  const textFilter = workspace.locator('.law-filters input[type=search]');
  const types = [];
  const searches = [];
  // A filtered list also names the model's total (`inventory.filteredResults`).
  const filtered = shown => `${written(shown)} of ${written(count)} results`;
  const applicationResults = filtered(fixture.applications);
  const actorResults = filtered(fixture.actors);
  const combinedResults = filtered(fixture.applications + fixture.actors);
  for (let run = 0; run < 5; run++) {
    types.push(await updateFilter(typeFilter, { checked: true, event: 'change', expected: applicationResults }));
    await updateFilter(typeFilter, { checked: false, event: 'change', expected: allResults });
    searches.push(await updateFilter(textFilter, { value: 'Zahlungsdienst 0732', event: 'input', expected: filtered(1) }));
    assert.equal(await workspace.locator('tbody a').textContent(), 'Payments 0732');
    await updateFilter(textFilter, { value: '', event: 'input', expected: allResults });
  }
  await updateFilter(typeFilter, { checked: true, event: 'change', expected: applicationResults });
  await updateFilter(actorFilter, { checked: true, event: 'change', expected: combinedResults });
  await updateFilter(textFilter, { value: 'Zahlungsdienst 0732', event: 'input', expected: filtered(1) });
  assert.equal(await workspace.locator('tbody a').textContent(), 'Payments 0732');
  await updateFilter(typeFilter, { checked: false, event: 'change', expected: filtered(0) });
  assert.equal(await workspace.locator('tbody a').count(), 0);
  await updateFilter(textFilter, { value: '', event: 'input', expected: actorResults });
  await updateFilter(actorFilter, { checked: false, event: 'change', expected: allResults });
  const virtualGrid = await checkVirtualGrid(page, workspace, fixture.gridRows);
  virtualGrid.narrowLayout = await checkNarrowGrid(page, workspace, fixture.gridRows[0].label);
  const { steady, firstGesture } = virtualGrid.scroll;
  console.log(`Virtual grid: ${steady.meanFps} rAF/s, p95 ${steady.p95FrameIntervalMs} ms, ${steady.estimatedMissedFrames} missed during wheel scrolling`);
  console.log(`First wheel gesture: ${firstGesture.meanFps} rAF/s, ${firstGesture.estimatedMissedFrames} missed, longest frame ${firstGesture.longestFrameIntervalMs} ms, first scrolled frame after ${firstGesture.firstScrolledFrameMs} ms`);
  await workspace.getByRole('link', { name: 'Home', exact: true }).click();
  await workspace.getByRole('heading', { name: 'Home', exact: true }).waitFor();
  assert.deepEqual(await workspace.locator('.law-card strong').allTextContents(), [count, fixture.relationships, fixture.views].map(written));
  await workspace.getByRole('link', { name: 'Diagrams', exact: true }).click();
  await workspace.getByLabel('View', { exact: true }).selectOption(namespace + 'view/0000/view-service-realization');
  const diagramTable = workspace.locator('.law-diagrams-contents table');
  assert.equal(await diagramTable.locator('tbody tr a').count(), fixture.placementsPerDiagram);
  assert.equal(await diagramTable.locator('tbody tr').count(), fixture.placementsPerDiagram + fixture.linksPerDiagram);
  assert.deepEqual(errors, []);
  assert.ok(assets.size > 0, 'Read the actual ArchiMate and core assets from the production server');
  const servedAssets = {};
  for (const asset of [...assets].sort()) servedAssets[asset] = sha256(await readFile(new URL(asset, root)));
  const kernelPackage = JSON.parse(await readFile(new URL('package.json', kernel), 'utf8'));
  const workspacePackage = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  const kernelPin = workspacePackage.dependencies[kernelPackage.name];
  const archiveDigest = kernelPin.startsWith('file:') && kernelPin.endsWith('.tgz')
    ? sha256(await readFile(new URL(kernelPin.slice('file:'.length), root)))
    : undefined;
  console.log(JSON.stringify({
    environment: { system: `${platform()} ${arch()} (${version()})`, cpu: cpus()[0]?.model, memoryGiB: totalmem() / 2 ** 30, node: process.versions.node, chromium: browser.version() },
    fixture: { elements: count, relationships: fixture.relationships, placements: fixture.placements, views: fixture.views, bytes: Buffer.byteLength(fixture.text), sha256: sha256(fixture.text) },
    kernel: { version: kernelPackage.version, pin: kernelPin, archiveDigest },
    assetSha256: sha256(JSON.stringify(servedAssets)),
    timingMs: { coldStart: Math.round(cold), warmOpen: milliseconds(warm), typeFilter: milliseconds(types), textSearch: milliseconds(searches) },
    virtualGrid,
    rendererHeapAfterGc: { cold: coldMemory, warm: warmMemory },
  }, null, 2));
} finally {
  await browser?.close();
  server.close();
}

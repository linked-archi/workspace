// The host test page in a real browser, under the strict Content Security Policy of scripts/serve.mjs:
// two workspaces on a page with no Vue and no build step (Req 1.9). Run `npm run build` first.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { chromium } from 'playwright';
import { start, STUDIO_CSP } from './serve.mjs';
import { serveHostedSession } from './hosted-session-fixture.mjs';
import {
  chooseModelFile, describeEmptyModel, enableModelEditing, modelsSection, openAddition, readModelsSection, removeModel, renameOpenModel, submitAddition,
} from './model-addition-checks.mjs';
import { checkReportImages, checkReportSvg } from './report-image-checks.mjs';
import { checkShopDiagramComparison, stageShopDiagramMove } from './review-diagram-checks.mjs';
import { keepSearch, openSearch, searchAction, searchEntry, searchesButton, searchesPanel, showSearches } from './search-checks.mjs';

const shopFindings = JSON.parse(await readFile(new URL(
  '../node_modules/@linked.archi/kernel/fixtures/interoperability/expected-findings.json', import.meta.url,
), 'utf8'));

const server = await start(Number(process.env.PORT ?? 5186));
const { port } = server.address();
const origin = `http://127.0.0.1:${port}`;
const systemChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.BROWSER_EXECUTABLE ?? (existsSync(systemChrome) ? systemChrome : undefined);
const browser = await chromium.launch({ headless: true, executablePath });
const failed = [];
const errors = [];

async function check(name, run) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failed.push(name);
    console.log(`FAIL  ${name}\n      ${error.message.split('\n').join('\n      ')}`);
  }
}

async function open(path) {
  const page = await browser.newPage();
  // No favicon request reaches the server: the page declares an empty icon, so a 404 here is a real error.
  page.on('console', message => { if (message.type() === 'error') errors.push(`${path}: ${message.text()}`); });
  page.on('pageerror', error => errors.push(`${path}: ${error.message}`));
  await page.goto(`${origin}${path}`);
  await page.waitForFunction(() => {
    const log = document.getElementById('log')?.textContent ?? '';
    return log.includes('first la-ready') && log.includes('second la-ready');
  }, null, { timeout: 15000 });
  return page;
}

const filterPicker = workspace => workspace.getByRole('dialog', { name: 'Filter picker', exact: true });

async function chooseOption(picker, search, value) {
  await picker.getByRole('searchbox', { name: search, exact: true }).fill(value);
  const options = picker.getByRole('list', { name: 'Filter options', exact: true }).getByRole('button');
  await options.first().click();
}

async function applyRelation(workspace, opener, type, kind, target) {
  await opener.click();
  const picker = filterPicker(workspace);
  await chooseOption(picker, 'Find a filter', type);
  await picker.getByRole('combobox', { name: 'Target', exact: true }).selectOption(kind);
  await chooseOption(picker, 'Search targets', target);
  await picker.waitFor({ state: 'hidden' });
}

try {
  const page = await open('/host-test/');
  const first = page.locator('#first');
  const second = page.locator('#second');
  const log = () => page.locator('#log').textContent();

  await check('renders the shell in each shadow root (Req 1.1)', async () => {
    assert.equal(await first.getByRole('navigation', { name: 'Main' }).count(), 1);
    assert.equal(await second.getByRole('navigation', { name: 'Main' }).count(), 1);
  });

  await check('shows Administration only where the source allows it (Req 4.1)', async () => {
    assert.equal(await first.getByRole('link', { name: 'Administration' }).count(), 1);
    assert.equal(await second.getByRole('link', { name: 'Administration' }).count(), 0);
  });

  await check('shows the loaded metamodel version and documents in Administration (Req 14.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const text = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    try {
      await local.evaluate((element, text) => new Promise(resolve => {
        element.addEventListener('la-ready', resolve, { once: true });
        element.config = {
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'admin.trig', text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }), text);
      await local.getByRole('link', { name: 'Administration', exact: true }).press('Enter');
      await local.getByRole('heading', { level: 1, name: 'Administration', exact: true }).waitFor();
      const model = local.locator('section.law-panel').filter({
        has: localPage.getByText('https://meta.linked.archi/archimate4/metamodel#ArchiMate4', { exact: true }),
      });
      assert.deepEqual(await model.locator('dl dd').allTextContents(), ['4.0', 'Loaded']);
      await model.getByRole('columnheader', { name: 'Status', exact: true }).waitFor();
      const digests = local.getByText('SHA-256', { exact: true });
      await digests.press('Enter');
      const digest = local.locator('details[open] dd code').first();
      assert.match(await digest.textContent(), /^[a-f0-9]{64}$/);
    } finally {
      await localPage.close();
    }
  });

  await check("leaves the host's styles unchanged and adds none to the document (Req 1.5)", async () => {
    const host = await page.evaluate(() => ({
      title: getComputedStyle(document.getElementById('host-title')).color,
      button: getComputedStyle(document.getElementById('host-button')).fontSize,
      sheets: document.styleSheets.length,
      styleElements: document.querySelectorAll('style').length,
    }));
    assert.deepEqual(host, { title: 'rgb(200, 0, 0)', button: '30px', sheets: 1, styleElements: 0 });
  });

  await check("keeps the host's styles out of the workspace (Req 1.5)", async () => {
    const color = await first.getByRole('link', { name: 'Inventory' }).evaluate(link => getComputedStyle(link).color);
    assert.notEqual(color, 'rgb(0, 128, 0)');
  });

  await check('styles itself under the strict CSP, with its theme from --law-* custom properties (Req 1.6, 1.7)', async () => {
    const look = await page.evaluate(() => {
      const root = document.getElementById('first').shadowRoot;
      const bar = getComputedStyle(root.querySelector('.law-topbar'));
      return {
        background: bar.backgroundColor,
        accent: bar.getPropertyValue('--law-accent').trim(),
        // Home's name above its title: no colour of the workspace's own is left outside the theme.
        eyebrow: getComputedStyle(root.querySelector('.law-eyebrow')).color,
      };
    });
    assert.deepEqual(look, { background: 'rgb(16, 31, 46)', accent: 'rgb(255, 0, 255)', eyebrow: 'rgb(0, 0, 255)' });
  });

  await check('routes one instance through the URL and the other in memory (Req 1.8, 4.3)', async () => {
    await first.getByRole('link', { name: 'Inventory' }).click();
    await page.waitForFunction(() => location.hash === '#/inventory');
    await second.getByRole('link', { name: 'Reports' }).click();
    await second.getByRole('heading', { level: 1, name: 'Reports' }).waitFor();
    assert.equal(await page.evaluate(() => location.hash), '#/inventory');
    assert.equal(await first.getByRole('heading', { level: 1 }).textContent(), 'Inventory');
    const events = await log();
    assert.match(events, /first la-navigate \{"path":"\/inventory"\}/);
    assert.match(events, /second la-navigate \{"path":"\/reports"\}/);
  });

  await check('allows one Tab stop in the inventory grid under the host CSP (Req 15.1)', async () => {
    const grid = first.getByRole('grid', { name: 'Inventory', exact: true });
    const lastFacet = first.getByRole('complementary', { name: 'Inventory filters' }).getByRole('checkbox').last();
    await lastFacet.focus();
    await page.keyboard.press('Tab');
    const focusIsInGrid = () => grid.evaluate(table => table.contains(table.getRootNode().activeElement));
    assert.equal(await focusIsInGrid(), true);
    await page.keyboard.press('Tab');
    assert.equal(await focusIsInGrid(), false);
  });

  await check('navigates from the keyboard and moves focus to the new heading (Req 15.1)', async () => {
    await first.getByRole('link', { name: 'Diagrams' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#/diagrams');
    const focused = await page.evaluate(() => document.getElementById('first').shadowRoot.activeElement?.tagName);
    assert.equal(focused, 'H1');
  });

  await check('fits, zooms and pans saved diagrams independently under the host CSP (Req 13.5, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const other = localPage.locator('#second');
    const view = 'https://example.org/acme/shop/view-service-realization';
    const catalog = 'https://example.org/acme/shop/view-who-is-who';
    const chooser = local.getByRole('combobox', { name: 'View', exact: true });
    const preview = local.locator('la-gram-diagram-preview');
    const name = 'How the shop serves its customers';
    const drawing = preview.getByRole('img', { name, exact: true });
    const controls = local.getByRole('group', { name: 'Diagram navigation' });
    const region = local.getByRole('region', { name, exact: true });
    const readViewBox = svg => {
      const { x, y, width, height } = svg.viewBox.baseVal;
      return { x, y, width, height };
    };
    try {
      await localPage.setViewportSize({ width: 690, height: 560 });
      for (const workspace of [local, other]) {
        await workspace.evaluate(element => {
          element.config = { source: { kind: 'local', assetMode: 'offline' }, assetBase: new URL('/dist/', location.href).href };
        });
        await workspace.getByText('Acme online shop', { exact: false }).first().waitFor();
        await workspace.getByRole('link', { name: 'Diagrams', exact: true }).click();
        await workspace.getByRole('group', { name: 'Diagram navigation' }).waitFor();
      }
      await chooser.selectOption(view);
      await drawing.waitFor();
      const visible = await drawing.evaluate(svg => {
        const body = svg.querySelector('.la-shape-body');
        return svg.viewBox.baseVal.width > 0 && !!body && body.getBoundingClientRect().width > 0;
      });
      assert.equal(visible, true);
      assert.ok(await drawing.locator('.la-connection').count() > 0);
      const otherDrawing = other.getByRole('img', { name, exact: true });
      const otherViewBox = await otherDrawing.evaluate(readViewBox);

      const fit = controls.getByRole('button', { name: 'Fit', exact: true });
      const actualSize = controls.getByRole('button', { name: 'Actual size', exact: true });
      const zoomIn = controls.getByRole('button', { name: 'Zoom in', exact: true });
      const fitted = await drawing.evaluate(readViewBox);
      await actualSize.press('Enter');
      assert.equal((await drawing.evaluate(readViewBox)).width, await region.evaluate(element => element.clientWidth));
      await zoomIn.press('Enter');
      const zoomed = await drawing.evaluate(readViewBox);
      assert.ok(zoomed.width < fitted.width);
      await localPage.keyboard.press('Tab');
      assert.equal(await region.evaluate(element => element === element.getRootNode().activeElement), true);
      await localPage.keyboard.press('ArrowDown');
      const panned = await drawing.evaluate(readViewBox);
      assert.ok(panned.y > zoomed.y);
      assert.equal(panned.width, zoomed.width);
      await region.scrollIntoViewIfNeeded();
      const box = await region.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await localPage.mouse.move(x, y);
      await localPage.mouse.down();
      await localPage.mouse.move(x + 35, y, { steps: 4 });
      await localPage.mouse.up();
      assert.ok((await drawing.evaluate(readViewBox)).x < panned.x);
      await fit.press('Enter');
      assert.deepEqual(await drawing.evaluate(readViewBox), fitted);
      assert.deepEqual(await otherDrawing.evaluate(readViewBox), otherViewBox);

      await chooser.selectOption(catalog);
      await preview.waitFor({ state: 'detached' });
      await local.getByRole('table').waitFor();
      await chooser.selectOption(view);
      await controls.waitFor();
      assert.deepEqual(await drawing.evaluate(readViewBox), fitted);

      const edit = local.getByRole('button', { name: 'Edit in la-gram', exact: true });
      await edit.press('Enter');
      const editing = local.getByRole('dialog', { name: 'Edit in la-gram', exact: true });
      const child = editing.frameLocator('iframe');
      await editing.locator('iframe:not([inert])').waitFor();
      await child.locator('.djs-shape').first().waitFor();
      assert.equal(await local.evaluate(element => {
        const before = element.config;
        element.config = { ...before, locale: 'fr' };
        return element.config === before;
      }), true);
      await child.locator('app-toolbar button.brand').click();
      await child.getByRole('menuitem', { name: 'About la-gram', exact: true }).click();
      await child.getByRole('dialog', { name: 'About la-gram', exact: true }).waitFor();
      await editing.getByRole('button', { name: 'Apply & close', exact: true }).click();
      await editing.getByRole('alert').filter({ hasText: 'Finish the open la-gram dialog' }).waitFor();
      await editing.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
      await editing.waitFor({ state: 'detached' });
      assert.equal(await edit.evaluate(button => button.getRootNode().activeElement === button), true);
    } finally {
      await localPage.close();
    }
  });

  await check('compares the saved diagram with an edit applied from la-gram in Review', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    try {
      await local.evaluate(element => {
        element.config = { source: { kind: 'local', assetMode: 'offline' }, assetBase: new URL('/dist/', location.href).href };
      });
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      const positions = await stageShopDiagramMove(local);
      await local.getByRole('link', { name: /^Review\b/ }).click();
      await checkShopDiagramComparison(local, positions);
    } finally {
      await localPage.close();
    }
  });

  await check('stores no token or anything else in the browser (Req 16.2)', async () => {
    const stored = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    assert.deepEqual(stored, { local: 0, session: 0, cookie: '' });
  });

  await check('tears down a removed instance and leaves the other working (Req 1.5)', async () => {
    await page.getByRole('button', { name: 'Remove the second workspace' }).click();
    assert.equal(await page.locator('la-workspace').count(), 1);
    await first.getByRole('link', { name: 'Home' }).click();
    await page.waitForFunction(() => location.hash === '#/');
  });

  await check('shows Skip to content only while it has focus, inside the element (Req 15.1)', async () => {
    const skipPage = await open('/host-test/');
    try {
      const box = () => skipPage.evaluate(() => {
        const element = document.getElementById('first');
        const skip = element.shadowRoot.querySelector('.law-skip');
        const outer = element.getBoundingClientRect();
        const rect = skip.getBoundingClientRect();
        const hit = element.shadowRoot.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          inside: rect.top >= outer.top && rect.left >= outer.left && rect.bottom <= outer.bottom && rect.right <= outer.right,
          hit: hit === skip,
          width: rect.width,
        };
      });
      const hidden = await box();
      assert.equal(hidden.inside, true, 'the unfocused button lies outside the element, over the host page');
      assert.equal(hidden.hit, false, 'the unfocused button can be seen and clicked');
      await skipPage.locator('#first').getByRole('button', { name: 'Skip to content' }).focus();
      const shown = await box();
      assert.deepEqual({ inside: shown.inside, hit: shown.hit }, { inside: true, hit: true });
      assert.ok(shown.width > 40);
    } finally {
      await skipPage.close();
    }
  });

  await check("shows the host's name and its own screen in the host's styles under the strict CSP (Req 1.10, 4.5, 1.5)", async () => {
    const hostPage = await open('/host-test/');
    const host = hostPage.locator('#first');
    try {
      await host.evaluate(async element => {
        const { createStubSource } = await import('/dist/testing.js');
        const ready = new Promise(resolve => element.addEventListener('la-ready', resolve, { once: true }));
        const mark = 'data:image/svg+xml,' + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#c00"/></svg>');
        element.config = {
          source: createStubSource(),
          branding: { name: 'Acme Architecture', mark },
          screens: [{ id: 'costs', label: 'Costs' }],
        };
        const costs = document.createElement('section');
        costs.slot = 'screen-costs';
        costs.id = 'host-costs';
        costs.innerHTML = '<h1 tabindex="-1">Running costs</h1><a href="#costs-detail">A host link</a>';
        element.append(costs);
        await ready;
      });
      assert.equal((await host.locator('.law-brand').textContent()).replace(/\s+/g, ' ').trim(), 'Acme Architecture');
      const logo = host.locator('img.law-brand-logo');
      await hostPage.waitForFunction(() => document.getElementById('first').shadowRoot.querySelector('img.law-brand-logo')?.complete);
      assert.equal(await logo.evaluate(image => image.naturalWidth), 20);
      const costs = hostPage.locator('#host-costs');
      assert.equal(await costs.isVisible(), false);
      await host.getByRole('link', { name: 'Costs', exact: true }).click();
      await hostPage.waitForFunction(() => location.hash === '#/x/costs');
      assert.equal(await costs.isVisible(), true);
      const look = await costs.evaluate(section => ({
        heading: getComputedStyle(section.querySelector('h1')).color,
        link: getComputedStyle(section.querySelector('a')).color,
        focused: document.activeElement === section.querySelector('h1'),
      }));
      assert.deepEqual(look, { heading: 'rgb(200, 0, 0)', link: 'rgb(0, 128, 0)', focused: true });
      assert.match(await hostPage.locator('#log').textContent(), /first la-navigate \{"path":"\/x\/costs"\}/);
      await host.getByRole('link', { name: 'Home', exact: true }).click();
      await hostPage.waitForFunction(() => location.hash === '#/');
      assert.equal(await costs.isVisible(), false);
    } finally {
      await hostPage.close();
    }
  });

  await check("signs out through the host's function, and asks first when the draft has changes (Req 1.11, WD-86)", async () => {
    const hostPage = await open('/host-test/');
    const host = hostPage.locator('#first');
    // Record the browser's own dialogs and dismiss them. A `beforeunload` dialog means that the workspace
    // asked the browser to confirm leaving the page. Dismissing that dialog keeps the page open.
    const dialogs = [];
    hostPage.on('dialog', async dialog => { dialogs.push(dialog.type()); await dialog.dismiss(); });
    const calls = () => hostPage.evaluate(() => sessionStorage.getItem('sign-out-calls'));
    const focused = locator => locator.evaluate(element => element.getRootNode().activeElement === element);
    const fixture = await readFile(new URL('../tests/fixtures/archimate4-format-seed.ttl', import.meta.url), 'utf8');
    try {
      await host.evaluate((element, text) => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'sign-out.ttl', text } },
          assetBase: new URL('/dist/', location.href).href,
          // Stands in for a host's sign-out function: it counts the call and then leaves for another page.
          signOut: async () => {
            sessionStorage.setItem('sign-out-calls', String(Number(sessionStorage.getItem('sign-out-calls') ?? 0) + 1));
            location.assign('/host-test/?signed-out');
          },
        };
      }, fixture);
      await host.locator('.law-status').getByText('Acme format sample', { exact: false }).waitFor();
      const signOut = host.locator('.law-topbar').getByRole('button', { name: 'Sign out', exact: true });
      const look = await signOut.evaluate(button => {
        const bar = getComputedStyle(button.closest('.law-topbar'));
        const own = getComputedStyle(button);
        return { onBar: own.backgroundColor === bar.backgroundColor, text: own.color === bar.color, last: button.nextElementSibling === null };
      });
      assert.deepEqual(look, { onBar: true, text: true, last: true });

      // Create an element, so that the draft has changes.
      await host.getByRole('link', { name: 'Inventory', exact: true }).click();
      await host.getByRole('button', { name: 'Create', exact: true }).click();
      const create = host.locator('form.law-inventory-create');
      await create.getByLabel('Name', { exact: true }).fill('Sign-out check');
      await create.getByRole('button', { name: 'Create', exact: true }).click();
      await create.waitFor({ state: 'detached' });
      await host.locator('.law-status').getByText(/^Draft · \d+ changes?$/).waitFor();

      // Leaving the page with these changes makes the browser ask. This also shows that a `beforeunload`
      // dialog is recorded here, so an empty list below means that the browser did not ask.
      await hostPage.evaluate(() => { location.assign('/host-test/?elsewhere'); });
      await hostPage.waitForFunction(() => true);
      assert.deepEqual(dialogs, ['beforeunload']);
      assert.equal(new URL(hostPage.url()).search, '');
      dialogs.length = 0;

      // Sign out asks under the top bar, before the host's function is called. Cancel keeps everything.
      await signOut.click();
      const confirmation = host.getByRole('group', { name: 'You have unsaved changes. Sign out anyway?', exact: true });
      const confirm = confirmation.getByRole('button', { name: 'Sign out', exact: true });
      await confirm.waitFor();
      assert.equal(await focused(confirm), true);
      assert.equal(await calls(), null);
      await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
      await confirmation.waitFor({ state: 'detached' });
      assert.equal(await focused(signOut), true);
      assert.equal(await calls(), null);

      // Confirming calls the host's function once. The browser leaves the page without asking again.
      await signOut.click();
      await confirm.click();
      await hostPage.waitForURL(url => url.search === '?signed-out');
      assert.equal(await calls(), '1');
      assert.deepEqual(dialogs, []);
    } finally {
      await hostPage.close();
    }
  });

  await check('loads the page again when the browser restores it after sign-out (Req 1.11, WD-86)', async () => {
    const hostPage = await open('/host-test/');
    const host = hostPage.locator('#first');
    // The browser sends `pageshow` with `persisted` when it restores a page from its back/forward cache.
    const restore = persisted => hostPage.evaluate(flag => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: flag }));
    }, persisted);
    // The mark is gone once the page has been loaded again. A page that is loaded again while this waits makes
    // the evaluation fail, which fails the check.
    const marked = () => hostPage.evaluate(async () => {
      await new Promise(resolve => setTimeout(resolve, 250));
      return window.restoredPageMark === true;
    });
    const fixture = await readFile(new URL('../tests/fixtures/archimate4-format-seed.ttl', import.meta.url), 'utf8');
    try {
      await host.evaluate((element, text) => {
        window.restoredPageMark = true;
        element.config = {
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'sign-out.ttl', text } },
          assetBase: new URL('/dist/', location.href).href,
          // Stands in for a host's sign-out function whose page the browser keeps: it ends nothing and stays.
          signOut: async () => {},
        };
      }, fixture);
      await host.locator('.law-status').getByText('Acme format sample', { exact: false }).waitFor();
      const signOut = host.locator('.law-topbar').getByRole('button', { name: 'Sign out', exact: true });

      // Before sign-out a restored page stays as it is: the person is still signed in.
      await restore(true);
      assert.equal(await marked(), true);
      assert.equal(await signOut.isEnabled(), true);

      await signOut.click();
      await hostPage.waitForFunction(button => button.disabled, await signOut.elementHandle());
      // A page that the browser shows for another reason is not loaded again.
      await restore(false);
      assert.equal(await marked(), true);

      // After sign-out a restored page is loaded again, so it no longer shows the model. The evaluation that
      // sends the event can end with the page it ran in.
      await Promise.all([hostPage.waitForEvent('load'), restore(true).catch(() => undefined)]);
      assert.equal(await marked(), false);
    } finally {
      await hostPage.close();
    }
  });

  await check("lists the models behind the model's name, and loads the page of the one that is chosen (Req 4.6, WD-92)", async () => {
    const hostPage = await open('/host-test/');
    const host = hostPage.locator('#first');
    const focused = locator => locator.evaluate(element => element.getRootNode().activeElement === element);
    try {
      await host.evaluate(async element => {
        const { createStubSource } = await import('/dist/testing.js');
        const models = Array.from({ length: 9 }, (_, index) => ({ id: `region-${index}`, label: `Region ${index}` }));
        const ready = new Promise(resolve => element.addEventListener('la-ready', resolve, { once: true }));
        element.config = {
          source: {
            ...createStubSource(),
            modelChoices: async () => [
              { id: 'regions', name: 'Regions', models },
              { id: 'architecture', name: 'Architecture', models: [
                { id: 'demo', current: true }, { id: 'web-shop', label: 'Web shop with a name that is much longer than the names of the other models' },
              ] },
            ],
          },
          modelAddress: ({ id, workspaceId }) => `?workspace=${workspaceId}&model=${id}`,
        };
        await ready;
      });
      const name = host.locator('.law-topbar').getByRole('button', { name: / · stub/ });
      const look = await name.evaluate(button => {
        const bar = getComputedStyle(button.closest('.law-topbar'));
        const own = getComputedStyle(button);
        return { onBar: own.backgroundColor === bar.backgroundColor, text: own.color === bar.color };
      });
      assert.deepEqual(look, { onBar: true, text: true });

      // The keyboard opens the list, reaches its entries in order and closes it again.
      await name.press('Enter');
      const list = host.getByRole('dialog', { name: 'Models', exact: true });
      await list.getByRole('link', { name: 'Region 0 region-0', exact: true }).waitFor();
      assert.deepEqual(await list.getByRole('heading', { level: 3 }).allTextContents(), ['Architecture', 'Regions']);
      assert.equal(await list.getByRole('list', { name: 'Regions', exact: true }).getByRole('link').count(), 9);
      assert.equal(await focused(list.getByRole('button', { name: 'Close', exact: true })), true);
      await hostPage.keyboard.press('Tab');
      assert.equal(await focused(list.getByRole('searchbox', { name: 'Search models', exact: true })), true);
      await hostPage.keyboard.press('Tab');
      const open = list.locator('a[aria-current=page]');
      assert.equal(await focused(open), true);
      assert.match(await open.textContent(), /Open now/);
      // Choosing the model that is open closes the list and stays on the page.
      await hostPage.keyboard.press('Enter');
      await list.waitFor({ state: 'hidden' });
      assert.equal(await focused(name), true);
      assert.equal(new URL(hostPage.url()).search, '');

      // The dialog fits a narrow window, and a long name wraps in it.
      await hostPage.setViewportSize({ width: 360, height: 640 });
      await name.click();
      const long = list.getByRole('link', { name: /^Web shop with a name/ });
      await long.waitFor();
      const fit = await list.evaluate(dialog => {
        const box = dialog.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && dialog.scrollWidth <= dialog.clientWidth;
      });
      assert.equal(fit, true);
      await hostPage.keyboard.press('Escape');
      await list.waitFor({ state: 'hidden' });
      assert.equal(await focused(name), true);
      await hostPage.setViewportSize({ width: 1280, height: 720 });

      // Another model is a link to the host's address for it, and the browser loads that page.
      await name.click();
      await list.getByRole('searchbox', { name: 'Search models', exact: true }).fill('web');
      await list.getByText('Showing 1 of 11', { exact: true }).waitFor();
      await long.click();
      await hostPage.waitForURL(url => url.search === '?workspace=architecture&model=web-shop');
      await hostPage.waitForLoadState();
    } finally {
      await hostPage.close();
    }
  });

  await check('opens a deep link (Req 4.3)', async () => {
    const deep = await open('/host-test/#/admin');
    await deep.locator('#first').getByRole('heading', { level: 1, name: 'Administration' }).waitFor();
    await deep.close();
  });

  await check('uses RDF Jump-to results and scopes shortcuts to the focused workspace (Req 4.2, 15.1)', async () => {
    const jumpPage = await open('/host-test/');
    try {
      const primary = jumpPage.locator('#first');
      const secondary = jumpPage.locator('#second');
      const fixture = await readFile(new URL('../tests/fixtures/archimate4-format-seed.ttl', import.meta.url), 'utf8');
      const rdf = fixture + '\nsample:billing skos:altLabel "Abrechnung"@de ; skos:notation "AC-FIN-17" .\n';
      await primary.evaluate((element, text) => {
        element.config = {
          locale: 'en',
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'jump-to.ttl', text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }, rdf);
      await secondary.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await primary.locator('.law-status').getByText('Acme format sample', { exact: false }).waitFor();
      await secondary.getByRole('button', { name: 'Save RDF', exact: true }).waitFor();

      const componentType = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
      const summaryLink = primary.locator('.law-home-type-summary').getByRole('link', { name: /Application Component/ });
      const summaryHash = new URL(await summaryLink.getAttribute('href'), origin).hash;
      assert.equal(new URLSearchParams(summaryHash.split('?')[1]).get('type'), componentType);
      await summaryLink.click();
      const grid = primary.getByRole('grid', { name: 'Inventory', exact: true });
      await grid.getByRole('link', { name: 'Billing', exact: true }).waitFor();
      assert.equal(await grid.getByRole('link', { name: 'Posting service', exact: true }).count(), 0);
      assert.equal(await primary.locator(`input[type="checkbox"][value="${componentType}"]`).isChecked(), true);

      const dialog = work => work.getByRole('dialog', { name: 'Jump to…', exact: true });
      const opener = primary.getByRole('button', { name: 'Jump to…', exact: true });
      const isFocused = locator => locator.evaluate(element => element.getRootNode().activeElement === element);
      const hostButton = jumpPage.locator('#host-button');
      await hostButton.focus();
      assert.equal(await hostButton.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'k', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
      }))), true, 'Jump to leaves the host key event uncancelled');
      assert.equal(await dialog(primary).count(), 0);
      assert.equal(await dialog(secondary).count(), 0);

      const secondaryLink = secondary.getByRole('link', { name: 'Home', exact: true });
      await secondaryLink.focus();
      await jumpPage.keyboard.press('Meta+k');
      await dialog(secondary).waitFor();
      assert.equal(await dialog(primary).count(), 0);
      const secondarySearch = dialog(secondary).getByRole('searchbox', { name: 'Search elements', exact: true });
      await secondarySearch.fill('Web shop');
      await dialog(secondary).getByRole('button', { name: /^Web shop\b/ }).waitFor();
      await jumpPage.keyboard.press('Escape');
      await dialog(secondary).waitFor({ state: 'hidden' });
      assert.equal(await isFocused(secondaryLink), true, 'Escape restores the previous workspace focus');

      await opener.click();
      const search = dialog(primary).getByRole('searchbox', { name: 'Search elements', exact: true });
      assert.equal(await isFocused(search), true);
      await hostButton.evaluate(button => button.focus());
      assert.equal(await isFocused(search), true, 'The open modal keeps the host content out of the focus order');
      await jumpPage.keyboard.press('Shift+Tab');
      assert.equal(await isFocused(dialog(primary).getByRole('button', { name: 'Close', exact: true })), true);
      await jumpPage.keyboard.press('Tab');
      assert.equal(await isFocused(search), true);
      const status = dialog(primary).locator('[role="status"]');
      assert.equal(await status.count(), 1, 'The live region is present before the first search');
      assert.equal(await search.getAttribute('aria-controls'), await status.getAttribute('id'));
      assert.equal(await status.getAttribute('aria-atomic'), 'true');
      const liveRegion = await status.elementHandle();
      assert.equal(await status.textContent(), '');
      const billing = dialog(primary).getByRole('button', { name: /^Billing\b/ });
      for (const query of ['Facturation', 'Abrechnung', 'AC-FIN-17']) {
        await search.fill('no result for this fixture');
        await billing.waitFor({ state: 'hidden' });
        assert.match(await status.ariaSnapshot(), /status[\s\S]*No matching elements\./);
        assert.equal(await isFocused(search), true);
        await search.fill(query);
        await billing.waitFor();
        assert.equal(await billing.getByText('Application Component', { exact: true }).count(), 1);
        assert.equal(await status.evaluate((element, original) => element === original, liveRegion), true);
        assert.match(await status.ariaSnapshot(), /status[\s\S]*Showing 1/);
        assert.equal(await isFocused(search), true);
      }
      await liveRegion.dispose();
      assert.equal(await billing.locator('img').evaluate(async image => {
        await image.decode();
        return image.naturalWidth > 0;
      }), true, 'Jump to shows the authored type glyph');
      await jumpPage.keyboard.press('ArrowDown');
      assert.equal(await isFocused(billing), true);
      await jumpPage.keyboard.press('Enter');
      await dialog(primary).waitFor({ state: 'hidden' });
      const heading = primary.getByRole('heading', { level: 1, name: 'Billing', exact: true });
      await heading.waitFor();
      assert.equal(await isFocused(heading), true, 'Opening the fact sheet transfers focus to its heading');
      const hash = new URL(jumpPage.url()).hash;
      assert.match(hash, /^#\/element\?/);
      assert.equal(new URLSearchParams(hash.split('?')[1]).get('iri'), 'https://example.org/acme/format-check/billing');

      await jumpPage.keyboard.press('Control+k');
      await dialog(primary).waitFor();
      assert.equal(await dialog(secondary).count(), 0);
      await jumpPage.keyboard.press('Escape');
      await dialog(primary).waitFor({ state: 'hidden' });
      assert.equal(await isFocused(heading), true);
    } finally {
      await jumpPage.close();
    }
  });

  await check('shows the fixed fact sheet with authored labels, language choices and accessible details (Req 7, 15.1)', async () => {
    const factPage = await open('/host-test/');
    const local = factPage.locator('#first');
    const fixture = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    const shopIri = 'https://example.org/acme/shop/web-shop';
    const sourceIri = 'https://example.org/acme/shop/source-register';
    const input = fixture + `
@prefix prov: <http://www.w3.org/ns/prov#>.
mg:semantic {
  m:web-shop skos:prefLabel "Boutique"@fr, "Shop without language" ;
    skos:definition "Boutique de vente en ligne"@fr, "Online store"@en .
}
mg:provenance {
  m:web-shop prov:wasDerivedFrom m:source-register .
  m:source-register a prov:Entity ; skos:prefLabel "Registre source"@fr, "Source registry"@en .
}
`;
    try {
      await local.evaluate((element, text) => {
        element.config = {
          locale: 'fr',
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'fact-sheet.trig', text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }, input);
      await local.getByRole('button', { name: 'Save RDF', exact: true }).waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      await local.getByRole('grid').getByRole('link', { name: 'Boutique', exact: true }).click();
      await local.getByRole('heading', { level: 1, name: 'Boutique', exact: true }).waitFor();
      const tabs = local.getByRole('navigation', { name: 'Fact sheet tabs', exact: true });
      assert.equal(await tabs.count(), 1, 'The fact sheet has its own navigation');
      const header = local.locator('.law-fact-header');
      assert.equal(await header.locator('.law-eyebrow').textContent(), 'Application Component');
      assert.equal(await header.getByText('Boutique de vente en ligne', { exact: true }).count(), 1);
      assert.equal(await header.getByText('Online store', { exact: true }).count(), 0);
      assert.ok(await header.locator('img').evaluate(async image => {
        await image.decode();
        return image.naturalWidth;
      }));
      assert.ok(await header.locator('rect[fill]').count(), 'The badge uses the authored notation colour');
      const lifecycle = local.getByRole('region', { name: 'Lifecycle', exact: true });
      assert.equal(await lifecycle.count(), 1, 'The bundled model uses the mock lifecycle region');
      await lifecycle.getByText('No lifecycle fields declared.', { exact: true }).waitFor();
      assert.equal(await lifecycle.getByRole('list').count(), 0);

      const rail = local.getByRole('complementary', { name: 'Element context', exact: true });
      assert.equal(await rail.getByText('No subscription fields declared.', { exact: true }).count(), 1,
        'The default fact sheet shows the mock subscription empty state');
      assert.equal(await tabs.getByRole('link', { name: 'Subscriptions', exact: true }).count(), 0);
      await rail.getByText('Registre source').waitFor();
      await rail.getByText(sourceIri, { exact: true }).waitFor();
      await rail.getByText(shopIri, { exact: true }).waitFor();
      await factPage.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
      await header.getByRole('button', { name: 'Copy IRI', exact: true }).click();
      await header.getByRole('status').getByText('IRI copied.', { exact: true }).waitFor();
      assert.equal(await factPage.evaluate(() => navigator.clipboard.readText()), shopIri);
      const diagram = rail.getByRole('link', { name: 'How the shop serves its customers', exact: true });
      const viewIri = 'https://example.org/acme/shop/view-service-realization';
      assert.equal(new URLSearchParams(new URL(await diagram.getAttribute('href'), origin).hash.split('?')[1]).get('view'), viewIri);
      assert.equal(await rail.getByRole('heading', { name: 'Relationships', exact: true }).count(), 0);
      const relations = local.getByRole('heading', { name: 'Relationships', exact: true });
      await relations.waitFor();
      assert.ok((await rail.boundingBox()).x > (await relations.boundingBox()).x);
      const graphTab = tabs.getByRole('link', {name: 'Graph', exact: true});
      await graphTab.press('Enter');
      const graphHeading = local.getByRole('heading', {name: 'Graph', exact: true});
      await graphHeading.waitFor();
      assert.ok(await graphHeading.evaluate(heading => heading.getRootNode().activeElement === heading));
      await local.getByRole('table', {name: 'Relationship graph', exact: true}).waitFor();
      await tabs.getByRole('link').first().click();

      const definition = local.locator('form[data-path="http://www.w3.org/2004/02/skos/core#definition"]')
        .getByRole('textbox', { name: 'Definition', exact: true }).first();
      await definition.fill('Unapplied draft text');
      const activity = [
        ['Comments', 'This source does not provide comments.'],
        ['To-dos', 'This source does not provide to-dos.'],
        ['Resources', 'This source does not provide resources.'],
        ['History', 'This source does not provide element history.'],
      ];
      const links = tabs.getByRole('link');
      assert.deepEqual((await links.allTextContents()).slice(1),
        [...activity.map(([label]) => label), 'Views', 'Graph', 'Validation', 'RDF'],
        'Source detail tabs follow the mock order after the element tab');
      for (const [label, message] of activity) {
        await tabs.getByRole('link', { name: label, exact: true }).press('Enter');
        const heading = local.getByRole('heading', { name: label, exact: true });
        await heading.waitFor();
        await local.getByText(message, { exact: true }).waitFor();
        assert.ok(await heading.evaluate(element => element.getRootNode().activeElement === element));
        assert.equal(await tabs.locator('[aria-current="page"]').textContent(), label);
      }
      await factPage.goBack();
      await local.getByText(activity[2][1], { exact: true }).waitFor();
      assert.equal(await tabs.locator('[aria-current="page"]').textContent(), 'Resources');
      await links.first().click();
      assert.equal(await definition.inputValue(), 'Unapplied draft text');
      const language = header.getByRole('combobox', { name: 'Label language', exact: true });
      assert.equal(await language.count(), 1, 'The header offers only languages from the element label');
      assert.deepEqual((await language.getByRole('option').allTextContents()).map(text => text.trim()), ['No language tag', 'en', 'fr']);
      assert.equal(await language.inputValue(), 'fr');
      await language.focus();
      await language.selectOption('en');
      const english = header.getByRole('heading', { name: 'Web shop', exact: true });
      await english.waitFor();
      assert.equal(await english.getAttribute('lang'), 'en');
      assert.ok(await language.evaluate(select => select.getRootNode().activeElement === select));
      await header.getByText('Online store', { exact: true }).waitFor();
      assert.equal(await definition.inputValue(), 'Unapplied draft text');
      await language.selectOption('');
      await header.getByRole('heading', { name: 'Shop without language', exact: true }).waitFor();
      await language.selectOption('fr');
      await header.getByRole('heading', { name: 'Boutique', exact: true }).waitFor();
      await tabs.getByRole('link', { name: 'Views', exact: true }).press('Enter');
      const views = local.getByRole('heading', { name: 'Views', exact: true });
      await views.waitFor();
      assert.ok(await views.evaluate(heading => heading.getRootNode().activeElement === heading));
      assert.equal(await tabs.locator('[aria-current="page"]').textContent(), 'Views');
      await tabs.getByRole('link', { name: 'RDF', exact: true }).click();
      const turtle = local.locator('.law-fact-rdf');
      await turtle.getByText(/Boutique de vente en ligne/).waitFor();
      assert.doesNotMatch(await turtle.textContent(), /Unapplied draft text/);
      await tabs.getByRole('link').first().click();
      assert.equal(await definition.inputValue(), 'Unapplied draft text');
      assert.equal(await language.inputValue(), 'fr');
      await local.getByText('No changes', { exact: true }).waitFor();
      await factPage.setViewportSize({ width: 650, height: 900 });
      assert.ok((await rail.boundingBox()).y > (await relations.boundingBox()).y, 'The rail stacks below the main column');
    } finally {
      await factPage.close();
    }
  });

  await check('validates RDF in a worker and filters by current finding severity (K02a, Req 6.1 and 10)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const fixture = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    // Two authored warnings on one focus node should count as one matching element.
    const text = fixture + `
@prefix skosxl: <http://www.w3.org/2008/05/skos-xl#>.
mg:semantic {
  m:web-shop skosxl:altLabel m:shop-name-one, m:shop-name-two.
  m:shop-name-one a skosxl:Label; skosxl:literalForm "Website"@en.
  m:shop-name-two a skosxl:Label; skosxl:literalForm "Online store"@en.
}
`;
    try {
      await local.evaluate((element, text) => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'severity-check.trig', text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }, text);
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      const [worker] = await Promise.all([
        localPage.waitForEvent('worker', { timeout: 15000 }),
        local.getByRole('button', { name: 'Validate', exact: true }).click(),
      ]);
      assert.equal(new URL(worker.url()).origin, origin);
      // These findings require Oxigraph's WASM to run the SHACL SPARQL rules inside the worker.
      for (const { message } of shopFindings) {
        await local.getByText(message, { exact: false }).waitFor();
      }
      assert.equal(await local.getByText('Info', { exact: true }).count(), 3);
      assert.equal(await local.getByText('Warning', { exact: true }).count(), 2);

      await local.getByRole('link', { name: 'Validation findings · 5', exact: true }).click();
      const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
      const names = () => grid.getByRole('link').allTextContents();
      const facet = local.getByRole('group', { name: 'Validation findings', exact: true });
      const findings = facet.getByRole('checkbox', { name: 'Elements with findings', exact: true });
      const info = facet.getByRole('checkbox', { name: /^Info\b/ });
      const warning = facet.getByRole('checkbox', { name: /^Warning\b/ });
      const violation = facet.getByRole('checkbox', { name: /^Violation\b/ });
      const count = async control => Number(await control.locator('xpath=..').locator('.law-inventory-facet-count').textContent());
      assert.equal(await findings.isChecked(), true);
      assert.deepEqual((await names()).sort(), ['Hosting', 'Payments', 'Web shop']);
      assert.deepEqual(await Promise.all([count(violation), count(warning), count(info)]), [0, 1, 3]);
      await warning.check();
      assert.deepEqual(await names(), ['Web shop']);
      await local.getByRole('link', { name: 'Web shop', exact: true }).click();
      const nameField = local.locator('.law-field').filter({
        has: localPage.locator('.law-field-path').filter({ hasText: 'http://www.w3.org/2004/02/skos/core#prefLabel' }),
      });
      await nameField.getByRole('button', { name: 'Remove', exact: true }).click();
      await nameField.getByRole('button', { name: 'Apply', exact: true }).click();
      await local.getByRole('heading', { name: 'Validation findings', exact: true }).waitFor({ state: 'detached' });
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      assert.equal(await findings.count(), 0);
      await local.getByRole('button', { name: 'Validate', exact: true }).click();
      await findings.check();
      assert.equal(await warning.isChecked(), false, 'A fresh validation starts without stale severity selections');
      assert.deepEqual(await Promise.all([count(violation), count(warning), count(info)]), [1, 1, 3]);
      await violation.check();
      const links = grid.getByRole('link');
      const webShopRow = grid.locator('a[href*="web-shop"]');
      assert.equal(await links.count(), 1);
      assert.equal(await webShopRow.count(), 1);
      await warning.check();
      assert.equal(await links.count(), 1, 'The same element appears once when two severities match');
      await info.check();
      assert.equal(await links.count(), 3, 'Selected severities combine with OR');

      const service = local.locator(`input[type="checkbox"][value="${am4}Service"]`);
      await service.check();
      assert.deepEqual(await names(), ['Hosting']);
      assert.deepEqual(await Promise.all([count(violation), count(warning), count(info)]), [0, 0, 1]);
      const search = local.getByRole('searchbox', { name: 'Search', exact: true });
      await search.fill('Host');
      assert.deepEqual(await names(), ['Hosting']);
      assert.equal(await count(info), 1);
      await search.clear();
      await service.uncheck();
      const relation = local.getByRole('group', { name: 'Relation', exact: true });
      await applyRelation(local, relation.getByRole('button', { name: 'Add relation filter…', exact: true }),
        am4 + 'Serving', 'element', 'https://example.org/acme/shop/web-shop');
      assert.deepEqual(await names(), ['Hosting']);
      assert.deepEqual(await Promise.all([count(violation), count(warning), count(info)]), [0, 0, 1]);
      await local.getByRole('button', { name: /^Remove Serving filter/ }).click();

      await local.getByRole('link', { name: 'Home', exact: true }).click();
      await local.getByText('must have at least one skos:prefLabel', { exact: false }).waitFor();
      await local.getByRole('link', { name: 'Validation findings · 6', exact: true }).click();
      assert.equal(await findings.isChecked(), true);
      assert.deepEqual(await Promise.all([violation.isChecked(), warning.isChecked(), info.isChecked()]), [false, false, false]);
      assert.equal(await links.count(), 3);
      assert.deepEqual(localPage.workers(), [worker]);

      await Promise.all([
        worker.waitForEvent('close', { timeout: 15000 }),
        local.evaluate(element => element.remove()),
      ]);
    } finally {
      await localPage.close();
    }
  });

  await check('filters inventory by outgoing relations under the host CSP (Req 6.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    try {
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
      const rows = async () => (await grid.getByRole('link').allTextContents()).sort();
      const relations = local.getByRole('group', { name: 'Relation', exact: true });
      const add = relations.getByRole('button', { name: 'Add relation filter…', exact: true });

      async function selectRelation(type, kind, target) {
        await applyRelation(local, add, am4 + type, kind, target);
        assert.equal(await add.evaluate(button => button.getRootNode().activeElement === button), true);
      }

      await selectRelation('Realization', 'element', 'https://example.org/acme/shop/gift-wrapping');
      assert.deepEqual(await rows(), ['Payments']);
      await local.getByRole('button', { name: 'Edit filter Realization → Gift wrapping', exact: true }).click();
      await chooseOption(filterPicker(local), 'Search targets', 'Online ordering');
      assert.deepEqual(await rows(), ['Web shop']);
      await local.getByRole('button', { name: 'Edit filter Realization → Online ordering', exact: true }).click();
      await chooseOption(filterPicker(local), 'Search targets', 'Gift wrapping');
      await selectRelation('Assignment', 'type', am4 + 'Process');
      assert.deepEqual(await rows(), ['Customer', 'Payments']);
      const application = local.locator(`input[type="checkbox"][value="${am4}ApplicationComponent"]`);
      await application.check();
      assert.deepEqual(await rows(), ['Payments']);
      const search = local.getByRole('searchbox').first();
      await search.fill('Customer');
      assert.deepEqual(await rows(), []);
      await application.uncheck();
      assert.deepEqual(await rows(), ['Customer']);
      await search.fill('');
      await local.getByRole('button', { name: 'Remove Assignment filter for Process', exact: true }).click();
      assert.deepEqual(await rows(), ['Payments']);
      await local.getByRole('button', { name: 'Validate', exact: true }).click();
      const findings = local.getByRole('checkbox', { name: 'Elements with findings', exact: true });
      await findings.check();
      assert.deepEqual(await rows(), ['Payments']);
      await findings.uncheck();
      assert.deepEqual(await rows(), ['Payments']);
    } finally {
      await localPage.close();
    }
  });

  await check('finds and edits filters by keyboard while keeping the grid in view (Req 6.10, 6.11, 15.1)', async () => {
    const filterPage = await open('/host-test/');
    const local = filterPage.locator('#first');
    try {
      await filterPage.setViewportSize({ width: 1440, height: 900 });
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.locator('.law-status').getByText('Acme online shop').waitFor();
      const fixture = await readFile(new URL(
        '../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url,
      ), 'utf8');
      const rdf = fixture.replace('Acme online shop', 'Inventory filter example') + `
        mg:semantic {
          m:payments skos:definition "Pilot launch"@en ; skos:notation "PAY-01" .
          m:web-shop skos:definition "Order intake"@en .
        }`;
      await local.locator('input[type=file]:enabled').setInputFiles({
        name: 'filter-example.trig', mimeType: 'application/trig', buffer: Buffer.from(rdf),
      });
      await local.locator('.law-status').getByText('Inventory filter example').waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
      const rows = () => grid.getByRole('link').allTextContents();
      const rail = local.getByRole('complementary', { name: 'Inventory filters', exact: true });
      const type = rail.locator('summary').filter({ hasText: /^Type$/ });
      const app = rail.locator('input[type="checkbox"][value="https://meta.linked.archi/archimate4/onto#ApplicationComponent"]');
      await type.press('Enter');
      assert.equal(await app.isVisible(), false);
      await type.press('Enter');
      await app.press('Space');
      assert.deepEqual(await rows(), ['Payments', 'Web shop']);

      const add = local.getByRole('button', { name: 'Add filter…', exact: true });
      const picker = filterPicker(local);
      const findFilter = picker.getByRole('searchbox', { name: 'Find a filter', exact: true });
      const condition = picker.getByRole('combobox', { name: 'Condition', exact: true });
      const apply = picker.getByRole('button', { name: 'Apply filter', exact: true });
      const top = (await grid.boundingBox()).y;
      await add.press('Enter');
      assert.equal((await grid.boundingBox()).y, top);
      assert.equal(await findFilter.evaluate(input => input.getRootNode().activeElement === input), true);
      await findFilter.fill('missing-property');
      await picker.getByText('No matching options.', { exact: true }).waitFor();
      await chooseOption(picker, 'Find a filter', 'http://www.w3.org/2004/02/skos/core#definition');
      await condition.selectOption('is');
      const values = picker.getByRole('searchbox', { name: 'Search values', exact: true });
      await values.fill('launch');
      await values.press('ArrowDown');
      const exactValue = picker.getByRole('button', { name: 'Pilot launch @en', exact: true });
      assert.equal(await exactValue.evaluate(button => button.getRootNode().activeElement === button), true);
      await exactValue.press('Enter');
      assert.equal(await add.evaluate(button => button.getRootNode().activeElement === button), true);
      assert.deepEqual(await rows(), ['Payments']);
      const identity = grid.getByRole('gridcell', { name: 'PAY-01', exact: true });
      assert.equal(await identity.getAttribute('title'), 'https://example.org/acme/shop/payments');

      const edit = local.getByRole('button', { name: 'Edit filter Definition is Pilot launch @en', exact: true });
      await edit.press('Enter');
      assert.equal(await condition.inputValue(), 'is');
      await condition.selectOption('contains');
      await picker.getByRole('textbox', { name: 'Value', exact: true }).fill('intake');
      await apply.press('Enter');
      assert.equal(await edit.count(), 0);
      assert.deepEqual(await rows(), ['Web shop']);
      await local.getByText('1 of 10 results', { exact: true }).waitFor();

      const search = local.getByRole('searchbox', { name: 'Search', exact: true });
      await search.fill('customer');
      assert.deepEqual(await rows(), []);
      await local.getByRole('button', { name: 'Clear all filters', exact: true }).press('Enter');
      assert.equal(await search.inputValue(), '');
      assert.equal(await search.evaluate(input => input.getRootNode().activeElement === input), true);
      assert.equal(await app.isChecked(), false);
      assert.equal((await rows()).length, 10);
      await add.press('Enter');
      await chooseOption(picker, 'Find a filter', 'Application Component');
      await chooseOption(picker, 'Search values', 'Application Component');
      assert.deepEqual(await rows(), ['Payments', 'Web shop']);

      await filterPage.setViewportSize({ width: 390, height: 844 });
      const filters = local.getByRole('button', { name: 'Filters', exact: true });
      await filters.waitFor();
      assert.equal(await rail.isVisible(), false);
      await filters.press('Enter');
      await rail.waitFor();
      assert.equal(await filters.getAttribute('aria-expanded'), 'true');
      await filters.press('Enter');
      assert.equal(await rail.isVisible(), false);
      assert.deepEqual(await rows(), ['Payments', 'Web shop']);
    } finally {
      await filterPage.close();
    }
  });

  await check('configures and exports current inventory columns under the host CSP (Req 6.2, 6.6)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    try {
      await localPage.setViewportSize({ width: 1440, height: 900 });
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
      const headers = grid.getByRole('columnheader');
      const column = headers.filter({ hasText: 'Definition' });
      const columns = local.getByRole('button', { name: 'Columns', exact: true });
      await columns.focus();
      await localPage.keyboard.press('Enter');
      const panel = local.getByRole('region', { name: 'Columns', exact: true });
      await panel.getByRole('checkbox', { name: 'Definition', exact: true }).check();
      await column.waitFor();
      await panel.getByRole('button', { name: 'Move Definition left', exact: true }).click();
      assert.deepEqual(await headers.allTextContents(), ['Name', 'Type', 'Definition', 'Identity']);

      const originalWidth = await column.evaluate(cell => cell.getBoundingClientRect().width);
      const width = panel.getByRole('spinbutton', { name: 'Definition width (pixels)', exact: true });
      await width.fill('250');
      await width.press('Tab');
      assert.ok(await column.evaluate(cell => cell.getBoundingClientRect().width) >= originalWidth + 60);
      await panel.getByRole('combobox', { name: 'Frozen column', exact: true }).selectOption({ label: 'Definition' });
      assert.ok(await headers.first().evaluate(cell => cell.hasAttribute('data-frozen')));
      assert.equal(await headers.first().textContent(), 'Definition');

      await panel.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption({ label: 'Name' });
      const direction = panel.getByRole('combobox', { name: 'Sort direction', exact: true });
      await direction.selectOption('descending');
      assert.equal(await grid.locator('[aria-sort]').getAttribute('aria-sort'), 'descending');
      const names = await grid.getByRole('link').allTextContents();
      assert.deepEqual(names, [...names].sort((a, b) => b.localeCompare(a)));
      await direction.press('Escape');
      await panel.waitFor({ state: 'hidden' });
      assert.equal(await columns.evaluate(button => button.getRootNode().activeElement === button), true);
      await local.getByRole('searchbox', { name: 'Search', exact: true }).fill('payment');
      const resultNames = await grid.getByRole('link').allTextContents();
      assert.deepEqual(resultNames, ['Payments', 'Card payment']);
      const download = async name => {
        await local.getByRole('button', { name: 'Spreadsheet', exact: true }).click();
        const pending = localPage.waitForEvent('download');
        await local.getByRole('button', { name, exact: true }).click();
        const file = await pending;
        return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
      };
      const csv = await download('Export CSV');
      assert.equal(csv.name, 'inventory.csv');
      const csvRows = csv.bytes.toString('utf8').split('\r\n');
      assert.equal(csvRows[0], '\ufeff"Definition","Name","Type","Identity"');
      assert.equal(csvRows.length, 3);
      assert.match(csvRows[1], /"Payments"/);
      assert.match(csvRows[2], /"Card payment"/);
      const excel = await download('Export Excel');
      assert.equal(excel.name, 'inventory.xlsx');
      const workbook = unzipSync(excel.bytes);
      const sheet = strFromU8(workbook['xl/worksheets/sheet1.xml']);
      const workbookRows = await localPage.evaluate(xml => {
        const sheet = new DOMParser().parseFromString(xml, 'application/xml');
        return [...sheet.getElementsByTagName('row')].map(row => [...row.getElementsByTagName('t')].map(cell => cell.textContent));
      }, sheet);
      assert.deepEqual(workbookRows[0], ['Definition', 'Name', 'Type', 'Identity']);
      assert.deepEqual(workbookRows.slice(1).map(row => row[1]), resultNames);
      assert.deepEqual(workbookRows.slice(1).map(row => row[3]), [
        'https://example.org/acme/shop/payments', 'https://example.org/acme/shop/card-payment',
      ]);
      assert.doesNotMatch(sheet, /<f[>\s]/);
      assert.ok(await local.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), 'Exports leave the draft unchanged');
    } finally {
      await localPage.close();
    }
  });

  await check('reviews an edited Excel export and applies it as one undoable draft edit (Req 6.6, 9.2)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    try {
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      const pending = localPage.waitForEvent('download');
      const control = local.getByRole('button', { name: 'Spreadsheet', exact: true });
      await control.click();
      await local.getByRole('button', { name: 'Export Excel', exact: true }).click();
      const file = await pending;
      const workbook = unzipSync(await readFile(await file.path()));
      const part = 'xl/worksheets/sheet1.xml';
      const sheet = strFromU8(workbook[part]);
      const edited = sheet.replace('>Web shop</t>', '>Reviewed web shop</t>').replace('>Payments</t>', '>Reviewed payments</t>');
      assert.notEqual(sheet, edited);
      workbook[part] = strToU8(edited);

      await control.press('Enter');
      await local.getByRole('button', { name: 'Import…', exact: true }).press('Enter');
      const dialog = local.getByRole('dialog', { name: 'Import spreadsheet', exact: true });
      await dialog.getByLabel('Spreadsheet file', { exact: true }).setInputFiles({
        name: 'review.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(zipSync(workbook)),
      });
      await dialog.getByRole('button', { name: 'Preview changes', exact: true }).press('Enter');
      const heading = dialog.getByRole('heading', { name: 'Review spreadsheet changes', exact: true });
      await heading.waitFor();
      assert.equal(await heading.evaluate(element => element.getRootNode().activeElement === element), true);
      await dialog.getByText('2 field changes to review', { exact: true }).waitFor();
      await dialog.getByRole('cell', { name: 'Reviewed web shop (en)', exact: true }).waitFor();
      const undo = local.getByRole('button', { name: 'Undo', exact: true });
      assert.equal(await undo.isDisabled(), true);

      await dialog.getByRole('button', { name: 'Apply changes', exact: true }).press('Enter');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await control.evaluate(button => button.getRootNode().activeElement === button), true);
      await local.getByRole('link', { name: 'Reviewed web shop', exact: true }).waitFor();
      await local.getByRole('link', { name: 'Reviewed payments', exact: true }).waitFor();
      await undo.press('Enter');
      await local.getByRole('link', { name: 'Web shop', exact: true }).waitFor();
      await local.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      assert.equal(await undo.isDisabled(), true);
    } finally {
      await localPage.close();
    }
  });

  await check('edits a shaped grid cell by keyboard and keeps the normal element link (Req 6.4, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    try {
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
      const name = grid.getByRole('link', { name: 'Web shop', exact: true });
      const row = grid.getByRole('row').filter({ has: localPage.getByRole('link', { name: 'Web shop', exact: true }) });
      const type = row.getByRole('gridcell', { name: 'Application Component', exact: true });
      const editor = local.getByRole('dialog', { name: 'Edit Name', exact: true });
      const input = editor.getByRole('textbox', { name: 'Name', exact: true });
      const focused = locator => locator.evaluate(element => element.getRootNode().activeElement === element);

      await type.press('F2');
      assert.equal(await local.getByRole('dialog').count(), 0, 'Type is a structural column');
      await name.press('F2');
      await editor.waitFor();
      await input.fill('Abandoned edit');
      await input.press('Escape');
      await editor.waitFor({ state: 'hidden' });
      assert.ok(await focused(name));
      assert.equal(await grid.getByRole('link', { name: 'Abandoned edit', exact: true }).count(), 0);

      await name.press('F2');
      await editor.waitFor();
      await input.fill('Grid shop');
      await editor.getByRole('button', { name: 'Apply', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      const edited = grid.getByRole('link', { name: 'Grid shop', exact: true });
      await edited.waitFor();
      assert.ok(await focused(edited));
      await edited.click();
      await local.getByRole('heading', { name: 'Grid shop', level: 1 }).waitFor();
      await local.getByRole('button', { name: 'Undo', exact: true }).click();
      await local.getByRole('heading', { name: 'Web shop', level: 1 }).waitFor();
    } finally {
      await localPage.close();
    }
  });

  await check('previews a bulk property edit and undoes the entire draft change at once (Req 6.5, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const fixture = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    const original = 'Original payments definition';
    const french = 'Définition des paiements';
    const replacement = 'Shared component definition';
    const text = `${fixture}\nmg:semantic { m:payments skos:definition "${original}"@en, "${french}"@fr. }`;
    try {
      await local.evaluate((element, text) => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'bulk-edit.trig', text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }, text);
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
      const row = (scope, name) => scope.getByRole('row').filter({ hasText: name });
      const columns = local.getByRole('button', { name: 'Columns', exact: true });
      await columns.click();
      await local.getByRole('region', { name: 'Columns', exact: true }).getByRole('checkbox', { name: 'Definition', exact: true }).check();
      await columns.click();
      await row(grid, 'Payments').getByRole('gridcell', { name: original, exact: true }).waitFor();

      const selectRows = local.getByRole('button', { name: 'Select rows', exact: true });
      const selectAll = grid.getByRole('checkbox', { name: 'Select all results', exact: true });
      const gridTabStops = () => grid.evaluate(table => [table, ...table.querySelectorAll('a, input, [tabindex]')]
        .filter(element => element.tabIndex === 0 && !element.disabled).length);
      assert.equal(await selectAll.count(), 0);
      assert.equal(await gridTabStops(), 1, 'The grid has one Tab stop');
      await selectRows.click();
      assert.equal(await grid.getAttribute('aria-multiselectable'), 'true');
      assert.equal(await gridTabStops(), 1, 'Selection mode has one grid Tab stop');
      const firstSelection = grid.locator('tbody input[tabindex="0"]');
      await firstSelection.focus();
      await localPage.keyboard.press('ArrowUp');
      assert.equal(await selectAll.evaluate(checkbox => checkbox.getRootNode().activeElement === checkbox), true,
        'Arrow Up from the first row reaches Select all');
      assert.equal(await gridTabStops(), 1);
      await localPage.keyboard.press('Space');
      assert.equal(await grid.getByRole('checkbox', { name: 'Select Web shop', exact: true }).isChecked(), true);
      await localPage.keyboard.press('Tab');
      assert.equal(await grid.evaluate(table => table.contains(table.getRootNode().activeElement)), false,
        'Tab leaves the grid from its header control');
      await localPage.keyboard.press('Shift+Tab');
      assert.equal(await selectAll.evaluate(checkbox => checkbox.getRootNode().activeElement === checkbox), true);
      await localPage.keyboard.press('Enter');
      assert.equal(await selectAll.isChecked(), false);
      await localPage.keyboard.press('ArrowDown');
      assert.equal(await firstSelection.evaluate(checkbox => checkbox.getRootNode().activeElement === checkbox), true);

      const bulk = local.getByRole('button', { name: 'Bulk edit…', exact: true });
      const paymentSelection = grid.getByRole('checkbox', { name: 'Select Payments', exact: true });
      await paymentSelection.press('Space');
      assert.equal(await paymentSelection.isChecked(), true);
      assert.equal(await bulk.isDisabled(), true);
      await grid.getByRole('checkbox', { name: 'Select Web shop', exact: true }).check();
      assert.equal(await selectAll.evaluate(checkbox => checkbox.indeterminate), true);
      await bulk.click();

      const editor = local.getByRole('dialog', { name: 'Bulk edit', exact: true });
      await editor.getByRole('combobox', { name: 'Property', exact: true }).selectOption({ label: 'Definition' });
      await editor.getByRole('textbox', { name: 'Definition', exact: true }).fill(replacement);
      await editor.getByRole('textbox', { name: 'Language', exact: true }).fill('en');
      await editor.getByRole('button', { name: 'Preview changes', exact: true }).click();

      const review = editor.getByRole('table');
      const payments = row(review, 'Payments').getByRole('cell');
      const webShop = row(review, 'Web shop').getByRole('cell');
      assert.equal(await payments.nth(1).getByText(`${original} (en)`, { exact: true }).count(), 1);
      assert.equal(await payments.nth(2).getByText(`${french} (fr)`, { exact: true }).count(), 1);
      assert.equal(await payments.nth(2).getByText(`${replacement} (en)`, { exact: true }).count(), 1);
      assert.equal(await webShop.nth(1).getByText('No value', { exact: true }).count(), 1);
      assert.equal(await webShop.nth(2).getByText(`${replacement} (en)`, { exact: true }).count(), 1);
      assert.equal(await local.getByText('No changes', { exact: true }).count(), 1);
      assert.equal(await grid.getByText(replacement, { exact: true }).count(), 0);

      await editor.getByRole('button', { name: 'Apply changes', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      assert.equal(await bulk.evaluate(button => button.getRootNode().activeElement === button), true);
      for (const name of ['Payments', 'Web shop']) {
        await row(grid, name).getByRole('gridcell', { name: replacement, exact: true }).waitFor();
      }
      const undo = local.getByRole('button', { name: 'Undo', exact: true });
      await undo.click();
      await local.getByText('No changes', { exact: true }).waitFor();
      await row(grid, 'Payments').getByRole('gridcell', { name: original, exact: true }).waitFor();
      assert.equal(await grid.getByText(replacement, { exact: true }).count(), 0);
      assert.equal(await undo.isDisabled(), true);

      const search = local.getByRole('searchbox', { name: 'Search', exact: true });
      await search.fill('Web shop');
      await local.getByText('1 selected', { exact: true }).waitFor();
      assert.equal(await bulk.isDisabled(), true);
      await search.clear();
      assert.equal(await paymentSelection.isChecked(), false);
      assert.equal(await grid.getByRole('checkbox', { name: 'Select Web shop', exact: true }).isChecked(), true);
    } finally {
      await localPage.close();
    }
  });

  await check('creates a local catalog from a selected row and undoes it as one edit (Req 13.3, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    try {
      await local.evaluate(element => {
        element.config = { source: { kind: 'local', assetMode: 'offline' }, assetBase: new URL('/dist/', location.href).href };
      });
      await local.getByText('Acme online shop', { exact: false }).first().waitFor();
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      await local.getByRole('button', { name: 'Select rows', exact: true }).press('Enter');
      await local.getByRole('checkbox', { name: 'Select Payments', exact: true }).press('Space');
      const control = local.getByRole('button', { name: 'Create view…', exact: true });
      await control.press('Enter');
      const dialog = local.getByRole('dialog', { name: 'Create view', exact: true });
      const name = dialog.getByRole('textbox', { name: 'View name', exact: true });
      assert.equal(await name.evaluate(input => input.getRootNode().activeElement === input), true, 'The create dialog focuses the view name');
      await name.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.equal(await control.evaluate(button => button.getRootNode().activeElement === button), true, 'Cancel restores focus to Create view');

      await control.press('Enter');
      await name.fill('Selected payment catalog');
      await dialog.getByRole('combobox', { name: 'View type', exact: true }).selectOption('Catalog');
      await dialog.getByText('Elements 1 · Relationships 0', { exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Create', exact: true }).press('Enter');
      const heading = local.getByRole('heading', { level: 1, name: 'Diagrams', exact: true });
      await heading.waitFor();
      assert.equal(await heading.evaluate(title => title.getRootNode().activeElement === title), true, 'Creation focuses the Diagrams heading');
      const chooser = local.getByRole('combobox', { name: 'View', exact: true });
      const catalog = chooser.getByRole('option', { name: 'Selected payment catalog', exact: true });
      assert.equal(await chooser.inputValue(), await catalog.getAttribute('value'));
      assert.equal(await local.getByRole('table').getByRole('row').count(), 2);
      await local.getByRole('table').getByRole('cell', { name: 'Payments', exact: true }).waitFor();

      const undo = local.getByRole('button', { name: 'Undo', exact: true });
      await undo.press('Enter');
      await catalog.waitFor({ state: 'detached' });
      assert.equal(await undo.isDisabled(), true);
    } finally {
      await localPage.close();
    }
  });

  await check('keeps private searches of Inventory in the browser and isolates named sources under the host CSP (Req 6.7, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const source = 'searches-primary';
    const name = 'Payment components';
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const searches = searchesButton(local);
    const kept = searchesPanel(local);
    const entry = searchEntry(kept, name);
    const columns = local.getByRole('button', { name: 'Columns', exact: true });
    const columnPanel = local.getByRole('region', { name: 'Columns', exact: true });
    const grid = local.getByRole('grid', { name: 'Inventory', exact: true });
    const headers = grid.getByRole('columnheader');
    const search = local.getByRole('searchbox', { name: 'Search', exact: true });
    const component = local.locator(`input[type="checkbox"][value="${am4}ApplicationComponent"]`);
    const relation = local.getByRole('group', { name: 'Relation', exact: true });
    const removeClause = local.getByRole('button', { name: 'Remove Realization filter for Gift wrapping', exact: true });
    const removeProperty = local.getByRole('button', { name: 'Remove Definition has no value filter', exact: true });
    const width = columnPanel.getByRole('spinbutton', { name: 'Definition width (pixels)', exact: true });
    const noSearches = kept.getByText('No searches yet.', { exact: true });
    const noChanges = local.getByText('No changes', { exact: true });

    async function openSource(sourceId) {
      await local.evaluate((element, sourceId) => new Promise((resolve, reject) => {
        const signal = AbortSignal.timeout(15000);
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        element.addEventListener('la-ready', () => resolve(), { once: true, signal });
        element.config = {
          source: { kind: 'local', sourceId, assetMode: 'offline' },
          assetBase: new URL('/dist/', location.href).href,
        };
      }), sourceId);
      await local.getByRole('link', { name: 'Inventory', exact: true }).click();
      await searches.click();
    }

    try {
      await localPage.setViewportSize({ width: 1440, height: 900 });
      await openSource(source);
      await noSearches.waitFor();
      await kept.getByText('Your searches are kept in this browser. Nobody else sees them.', { exact: true }).waitFor();
      await search.fill('Pay');
      await component.check();
      await applyRelation(local, relation.getByRole('button', { name: 'Add relation filter…', exact: true }),
        am4 + 'Realization', 'element', 'https://example.org/acme/shop/gift-wrapping');
      await local.getByRole('button', { name: 'Add filter…', exact: true }).click();
      await chooseOption(filterPicker(local), 'Find a filter', 'http://www.w3.org/2004/02/skos/core#definition');
      await local.getByRole('combobox', { name: 'Condition', exact: true }).selectOption('none');
      await local.getByRole('button', { name: 'Apply filter', exact: true }).click();
      await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      await columns.click();
      await columnPanel.getByRole('checkbox', { name: 'Definition', exact: true }).check();
      await columnPanel.getByRole('button', { name: 'Move Definition left', exact: true }).click();
      await width.fill('253');
      await width.press('Tab');
      await columnPanel.getByRole('combobox', { name: 'Frozen column', exact: true }).selectOption({ label: 'Type' });
      await columnPanel.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption({ label: 'Name' });
      await columnPanel.getByRole('combobox', { name: 'Sort direction', exact: true }).selectOption('descending');
      const beforeSettings = (await grid.boundingBox()).y;
      await searches.click();
      assert.equal(await columnPanel.isVisible(), false);
      assert.equal((await grid.boundingBox()).y, beforeSettings);
      await kept.getByRole('button', { name: 'Save as…', exact: true }).click();
      // The browser keeps a name with a search, and no description.
      assert.equal(await kept.getByRole('textbox').count(), 1);
      await kept.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
      await kept.getByRole('button', { name: 'Save search', exact: true }).click();
      await kept.getByText(`Saved ${name}.`, { exact: true }).waitFor();
      assert.equal((await searches.textContent()).trim(), `Search: ${name}`);
      // A search that the browser keeps has no address, no group and no marks: they would mean nothing to anybody else.
      assert.equal(await localPage.evaluate(() => location.hash), '#/inventory');
      assert.equal(await kept.getByRole('heading').count(), 0);
      assert.equal(await entry.getByRole('button', { name: `Favourite: ${name}`, exact: true }).count(), 0);
      await noChanges.waitFor();
      await entry.getByRole('button', { name, exact: true }).press('Escape');
      await kept.waitFor({ state: 'hidden' });
      assert.equal(await searches.evaluate(button => button.getRootNode().activeElement === button), true);

      await localPage.reload();
      await localPage.waitForFunction(() => document.getElementById('log')?.textContent.includes('first la-ready'));
      await openSource(source);
      assert.deepEqual(await headers.allTextContents(), ['Name', 'Type', 'Identity']);
      assert.equal(await search.inputValue(), '');
      await openSearch(local, name);
      assert.equal(await search.inputValue(), 'Pay');
      await search.fill('Payments');
      assert.match(await searches.textContent(), /Modified/);
      await search.fill('Pay');
      assert.doesNotMatch(await searches.textContent(), /Modified/);
      assert.equal(await component.isChecked(), true);
      await removeClause.waitFor();
      await removeProperty.waitFor();
      assert.deepEqual(await grid.getByRole('link').allTextContents(), ['Payments']);
      assert.deepEqual(await headers.allTextContents(), ['Type', 'Name', 'Definition', 'Identity']);
      assert.equal(await headers.first().evaluate(cell => cell.hasAttribute('data-frozen')), true);
      assert.equal(await grid.getByRole('columnheader', { name: 'Name', exact: true }).getAttribute('aria-sort'), 'descending');
      await columns.click();
      assert.equal(await kept.isVisible(), false);
      assert.equal(await width.inputValue(), '253');
      await noChanges.waitFor();
      assert.equal(await local.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true);

      await openSource('searches-isolated');
      await noSearches.waitFor();
      await openSource(source);
      await searchAction(local, name, 'Remove');
      await entry.getByText(`Remove ${name}?`, { exact: true }).waitFor();
      await entry.getByRole('button', { name: 'Remove', exact: true }).click();
      await kept.getByText(`Removed ${name}.`, { exact: true }).waitFor();
      await openSource(source);
      await noSearches.waitFor();
      await noChanges.waitFor();
    } finally {
      await localPage.close();
    }
  });

  await check('draws the authored capability question and its linked table under the host CSP (Req 12, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const question = 'What realizes each capability?';
    const picker = local.getByRole('combobox', { name: 'Model question', exact: true });
    const run = local.getByRole('button', { name: 'Run report', exact: true });
    const landscape = local.getByRole('region', { name: question, exact: true });
    try {
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' }, locale: 'fr',
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.locator('.law-status').getByText('Acme online shop').waitFor();
      await local.getByRole('link', { name: 'Reports', exact: true }).click();
      await picker.selectOption({ label: question });
      await run.click();
      await local.getByText('No capabilities were returned by this question.', { exact: true }).waitFor();

      const fixture = await readFile(new URL('../tests/fixtures/capability-report.ttl', import.meta.url));
      await local.locator('input[type=file]:enabled').setInputFiles({
        name: 'capability-report.ttl', mimeType: 'text/turtle', buffer: fixture,
      });
      await local.locator('.law-status').getByText('Acme capabilities').waitFor();
      await picker.selectOption({ label: question });
      await run.click();
      const root = landscape.getByRole('link', { name: 'Traitement des commandes', exact: true });
      const child = landscape.getByRole('link', { name: 'Prise de commandes', exact: true });
      await root.waitFor();
      await child.waitFor();
      const image = await checkReportImages(localPage, local, 'capability-map');
      assert.ok(image.labels.includes('Traitement des commandes'));
      assert.ok(image.labels.includes('Service de commande'));
      assert.equal(await landscape.locator('.landscape').evaluate(node => getComputedStyle(node).display), 'grid');
      assert.equal(await landscape.locator('.cap-card[style]').count(), 0);
      await landscape.getByRole('button', { name: 'Collapse Traitement des commandes', exact: true }).press('Enter');
      await child.waitFor({ state: 'detached' });
      assert.ok(!(await checkReportSvg(localPage, local, 'capability-map')).labels.includes('Prise de commandes'));
      await landscape.getByRole('button', { name: 'Expand Traitement des commandes', exact: true }).press('Enter');
      await child.waitFor();

      await local.getByRole('button', { name: 'Show as a table', exact: true }).press('Enter');
      await local.getByRole('table').getByRole('link', { name: 'https://example.org/acme/capabilities/accept-orders', exact: true }).first().waitFor();
      const savedReports = local.getByRole('region', { name: 'Saved reports', exact: true });
      await savedReports.getByRole('textbox', { name: 'Report name' }).fill('Capability rows');
      await savedReports.getByRole('button', { name: 'Save definition' }).click();
      await savedReports.getByText('Saved Capability rows.', { exact: true }).waitFor();
      await local.getByRole('button', { name: 'Show capability map', exact: true }).press('Enter');
      await savedReports.getByRole('button', { name: 'Open report' }).press('Enter');
      await run.click();
      await local.getByRole('button', { name: 'Show capability map', exact: true }).waitFor();
      await local.getByRole('table').getByRole('link', { name: 'https://example.org/acme/capabilities/accept-orders', exact: true }).first().waitFor();
      await local.getByRole('button', { name: 'Show capability map', exact: true }).press('Enter');
      const card = landscape.locator('.cap-card').filter({ hasText: 'Prise de commandes' });
      await card.getByRole('link', { name: 'Service de commande', exact: true }).press('Enter');
      await local.getByRole('heading', { level: 1, name: 'Service de commande', exact: true }).waitFor();
    } finally {
      await localPage.close();
    }
  });

  await check('reopens private report definitions by source and model under the host CSP (Req 12.13)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const source = 'saved-reports-primary';
    const title = 'Payments detail';
    const payments = 'https://example.org/acme/shop/payments';
    const fixture = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    const saved = local.getByRole('region', { name: 'Saved reports', exact: true });
    const choice = saved.getByRole('combobox', { name: 'Saved report', exact: true });
    const name = saved.getByRole('textbox', { name: 'Report name', exact: true });
    const save = saved.getByRole('button', { name: 'Save definition', exact: true });
    const reopen = saved.getByRole('button', { name: 'Open report', exact: true });
    const empty = saved.getByText('No saved reports for this model.', { exact: true });
    const question = local.getByRole('combobox', { name: 'Model question', exact: true });
    const focus = local.getByRole('combobox', { name: /^The concept the question is about/ });
    const run = local.getByRole('button', { name: 'Run report', exact: true });
    const table = local.getByRole('table');

    async function openSource(sourceId, text = fixture, filename = 'shop.trig') {
      await local.evaluate((element, { sourceId, text, filename }) => new Promise((resolve, reject) => {
        const signal = AbortSignal.timeout(15000);
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        element.addEventListener('la-ready', () => resolve(), { once: true, signal });
        element.config = {
          source: { kind: 'local', sourceId, assetMode: 'offline', initial: { name: filename, text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }), { sourceId, text, filename });
      await local.getByRole('link', { name: 'Reports', exact: true }).click();
    }

    try {
      await localPage.setViewportSize({ width: 480, height: 900 });
      await openSource(source);
      await empty.waitFor();
      await question.selectOption({ label: 'What is recorded about this element?' });
      await focus.selectOption(payments);
      await run.press('Enter');
      await table.getByRole('cell', { name: 'Payments', exact: true }).first().waitFor();
      await name.fill(title);
      await save.press('Enter');
      await saved.getByText('Saved Payments detail.', { exact: true }).waitFor();
      assert.equal(await choice.evaluate(element => element.getRootNode().activeElement === element), true);
      // A source that keeps no shared definitions offers neither their list nor sharing (Req 12.15).
      assert.equal(await local.getByRole('region', { name: 'Shared reports', exact: true }).count(), 0);
      assert.equal(await saved.getByRole('button', { name: 'Share report', exact: true }).count(), 0);
      await name.fill('PAYMENTS DETAIL');
      await save.click();
      await saved.getByRole('alert').filter({ hasText: 'A saved report already has this name.' }).waitFor();
      assert.equal(await choice.locator('option:enabled').count(), 1);
      await local.getByText('No changes', { exact: true }).waitFor();

      await localPage.reload();
      await localPage.waitForFunction(() => document.getElementById('log')?.textContent.includes('first la-ready'));
      const newer = fixture.replace('"Payments"@en', '"Updated payments"@en');
      await openSource(source, newer);
      await choice.selectOption({ label: title });
      await reopen.press('Enter');
      await saved.getByText('Opened Payments detail. Run the report to see the current result.', { exact: true }).waitFor();
      assert.equal(await focus.inputValue(), payments);
      assert.equal(await table.count(), 0);
      await run.press('Enter');
      await table.getByRole('cell', { name: 'Updated payments', exact: true }).first().waitFor();

      await openSource(source, fixture.replaceAll(/\bm:payments\b/g, 'm:former-payments'));
      await choice.selectOption({ label: title });
      await reopen.click();
      await saved.getByRole('alert').filter({ hasText: 'unavailable in the open model' }).waitFor();
      assert.equal(await question.inputValue(), '');

      await openSource('saved-reports-secondary');
      await empty.waitFor();
      const other = await readFile(new URL('../tests/fixtures/capability-report.ttl', import.meta.url), 'utf8');
      await openSource(source, other, 'capability-report.ttl');
      await empty.waitFor();
      await openSource(source);
      await choice.selectOption({ label: title });
      await saved.getByRole('button', { name: 'Remove report', exact: true }).press('Enter');
      await empty.waitFor();
      await saved.getByText('Removed Payments detail.', { exact: true }).waitFor();
    } finally {
      await localPage.close();
    }
  });

  await check('shows the authored dependency matrix with linked axes and services under the host CSP (Req 12.8, 15.1)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const picker = local.getByRole('combobox', { name: 'Model question', exact: true });
    const matrix = local.getByRole('table', { name: 'Application dependency matrix', exact: true });
    async function openFixture(name, label) {
      const buffer = await readFile(new URL('../tests/fixtures/' + name, import.meta.url));
      await local.locator('input[type=file]:enabled').setInputFiles({ name, mimeType: 'text/turtle', buffer });
      await local.locator('.law-status').getByText(label).waitFor();
    }
    async function run() {
      await picker.selectOption({ label: 'Which applications depend on which?' });
      await local.getByRole('button', { name: 'Run report', exact: true }).press('Enter');
    }
    try {
      await local.evaluate(element => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline' }, locale: 'fr',
          assetBase: new URL('/dist/', location.href).href,
        };
      });
      await local.locator('.law-status').getByText('Acme online shop').waitFor();
      await openFixture('capability-report.ttl', 'Acme capabilities');
      await local.getByRole('link', { name: 'Reports', exact: true }).click();
      await run();
      await local.getByText('No application dependencies from this model were returned.', { exact: true }).waitFor();

      await openFixture('dependency-matrix.ttl', 'Acme application dependencies');
      await run();
      await matrix.getByRole('rowheader', { name: 'Traitement des commandes', exact: true }).waitFor();
      await matrix.getByRole('columnheader', { name: 'Boutique en ligne', exact: true }).waitFor();
      await matrix.getByRole('cell', { name: 'No dependency in this answer', exact: true }).first().waitFor();

      await localPage.setViewportSize({ width: 440, height: 860 });
      const image = await checkReportImages(localPage, local, 'dependency-matrix');
      assert.ok(image.labels.includes('Traitement des commandes'));
      assert.ok(image.labels.includes('Boutique en ligne'));
      assert.ok(image.labels.includes('Service de commande'));
      const region = local.getByRole('region', { name: 'Application dependency matrix', exact: true });
      assert.ok(await region.evaluate(element => element.scrollWidth > element.clientWidth));
      await region.focus();
      assert.equal(await region.evaluate(element => element.getRootNode().activeElement === element), true);
      await local.getByRole('button', { name: 'Show as a table', exact: true }).press('Enter');
      await local.getByRole('table').getByRole('link', {
        name: 'https://example.org/acme/dependencies/online-shop', exact: true,
      }).first().waitFor();
      await local.getByRole('button', { name: 'Show dependency matrix', exact: true }).press('Enter');
      await matrix.getByRole('link', { name: 'Service de commande', exact: true }).press('Enter');
      await local.getByRole('heading', { level: 1, name: 'Service de commande', exact: true }).waitFor();
    } finally {
      await localPage.close();
    }
  });

  await check('shows SHACL data quality findings, filters and redacts the shared table and CSV under the host CSP (Req 12.9)', async () => {
    const localPage = await open('/host-test/');
    const local = localPage.locator('#first');
    const address = 'mailto:private-quality@example.org';
    const fixture = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    const text = fixture + `\nmg:semantic { <${address}> a am4:BusinessActor; arch:inModel m:model. }`;
    try {
      await local.evaluate((element, text) => {
        element.config = {
          source: { kind: 'local', assetMode: 'offline', initial: { name: 'data-quality.trig', text } },
          assetBase: new URL('/dist/', location.href).href,
        };
      }, text);
      await local.locator('.law-status').getByText('Acme online shop').waitFor();
      await local.getByRole('link', { name: 'Reports', exact: true }).click();
      await local.getByRole('heading', { name: 'Reports', level: 1, exact: true }).waitFor();
      assert.equal(await local.getByRole('button', { name: 'Lifecycle roadmap', exact: true }).count(), 0,
        'The bundled model has no authored lifecycle phase fields');
      await local.getByRole('button', { name: 'Data quality', exact: true }).press('Enter');
      const table = local.getByRole('table', { name: 'Validation findings', exact: true });
      await table.waitFor();
      assert.equal(await table.evaluate(element => getComputedStyle(element).borderCollapse), 'collapse');
      const counts = local.getByRole('list', { name: 'Findings by severity', exact: true });
      assert.deepEqual(await counts.getByRole('listitem').allTextContents(), ['Violation 1', 'Warning 0', 'Info 4']);
      assert.ok(!(await table.innerText()).includes(address.slice('mailto:'.length)));

      const severity = local.getByRole('combobox', { name: 'Severity', exact: true });
      await severity.selectOption('Warning');
      await local.getByText('No findings at this severity.', { exact: true }).waitFor();
      assert.equal(await table.count(), 0);
      const csv = local.getByRole('button', { name: 'Download CSV', exact: true });
      assert.equal(await csv.count(), 0);
      assert.equal(await local.getByRole('button', { name: 'Download SVG', exact: true }).count(), 0);

      await severity.selectOption('Violation');
      await table.getByRole('cell', { name: 'A contact detail has a validation finding.', exact: true }).waitFor();
      assert.equal(await table.getByRole('row').count(), 2);
      assert.equal(await table.getByRole('link').count(), 0);
      const [download] = await Promise.all([localPage.waitForEvent('download'), csv.press('Enter')]);
      assert.equal(download.suggestedFilename(), 'data-quality.csv');
      assert.equal(await readFile(await download.path(), 'utf8'),
        '\ufeff"Severity","Resource","Finding","Shape","Resource IRI"\r\n"Violation","—","A contact detail has a validation finding.","—","—"');
      const image = await checkReportImages(localPage, local, 'data-quality');
      assert.ok(image.labels.includes('A contact detail has a validation finding.'));
      assert.ok(!image.labels.includes(address));
      assert.ok(!image.labels.includes('is deployed on only one'));

      const savedReports = local.getByRole('region', { name: 'Saved reports', exact: true });
      await savedReports.getByRole('textbox', { name: 'Report name' }).fill('Violations');
      await savedReports.getByRole('button', { name: 'Save definition' }).click();
      await savedReports.getByText('Saved Violations.', { exact: true }).waitFor();
      await severity.selectOption('Info');
      await savedReports.getByRole('button', { name: 'Open report' }).press('Enter');
      assert.equal(await severity.inputValue(), 'Violation');
      await table.getByRole('cell', { name: 'A contact detail has a validation finding.', exact: true }).waitFor();
      assert.equal(await table.getByRole('link').count(), 0);

      await severity.selectOption('Info');
      assert.equal(await table.getByRole('row').count(), 5);
      await table.getByRole('link', { name: 'Payments', exact: true }).press('Enter');
      await local.getByRole('heading', { level: 1, name: 'Payments', exact: true }).waitFor();
      const { message } = shopFindings.find(finding => finding.focusNode.endsWith('/payments'));
      await local.locator('.law-fact-main').getByText(message, { exact: false }).waitFor();

      await local.evaluate(element => new Promise((resolve, reject) => {
        const signal = AbortSignal.timeout(15000);
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        element.addEventListener('la-ready', resolve, { once: true, signal });
        element.config = { ...element.config, features: { export: false } };
      }));
      await local.getByRole('link', { name: 'Reports', exact: true }).click();
      await local.getByRole('button', { name: 'Data quality', exact: true }).click();
      await table.waitFor();
      for (const format of ['CSV', 'SVG', 'PNG']) {
        assert.equal(await local.getByRole('button', { name: 'Download ' + format, exact: true }).count(), 0);
      }

      const stub = localPage.locator('#second');
      await stub.getByRole('link', { name: 'Reports', exact: true }).click();
      await stub.getByRole('button', { name: 'Data quality', exact: true }).click();
      await stub.getByRole('status').filter({ hasText: 'Validation is unavailable for this source or its loaded metamodels.' }).waitFor();
    } finally {
      await localPage.close();
    }
  });

  await check('serves the Metamodel Studio beside the workspace, where a page of the site frames and opens it (Req 14.2)', async () => {
    // Administration frames this page for a hosted workspace's administrator, which no source of this page is. Here
    // the page of the build is opened as the workspace opens it: by its own origin, with one message and a port.
    const path = '/dist/metamodel-studio/index.html';
    const framing = await browser.newPage();
    framing.on('console', message => { if (message.type() === 'error') errors.push(`${path}: ${message.text()}`); });
    framing.on('pageerror', error => errors.push(`${path}: ${error.message}`));
    try {
      // Its own policy: no inline script or style and no WebAssembly, and framed by its own origin alone.
      const served = await framing.request.get(`${origin}${path}?host`);
      assert.equal(served.status(), 200);
      assert.equal(served.headers()['content-security-policy'], STUDIO_CSP);
      // What a browser loads, and not the package's command line or its entry for Node.
      for (const [file, status] of [['js/app.js', 200], ['vendor/n3.min.js', 200], ['NOTICE', 200], ['index.js', 404],
        ['scripts/cli.js', 404], ['package.json', 404]]) {
        assert.equal((await framing.request.get(`${origin}/dist/metamodel-studio/${file}`)).status(), status, file);
      }

      await framing.goto(`${origin}/host-test/`);
      const address = 'https://platform.example.test/meta/acme/architecture/';
      await framing.evaluate(async ({ address, path }) => {
        // The language to extend, as the build ships it: the manifest, and the ontology and taxonomy it names.
        const base = await Promise.all(['metamodel', 'onto', 'tax'].map(async part => {
          const name = `archimate4-${part}.ttl`;
          return { name, text: await (await fetch(`/dist/assets/archimate4/${name}`)).text() };
        }));
        const dialog = document.createElement('dialog');
        const frame = document.createElement('iframe');
        frame.id = 'studio';
        frame.width = '1200';
        frame.height = '700';
        dialog.append(frame);
        document.body.append(dialog);
        dialog.showModal();
        const check = window.studioCheck = { dialog, loads: 0, replies: [], port: undefined };
        const loaded = new Promise(resolve => frame.addEventListener('load', () => { check.loads++; resolve(); }));
        frame.src = `${path}?host`;
        await loaded;
        const channel = new MessageChannel();
        check.port = channel.port1;
        channel.port1.onmessage = event => check.replies.push(event.data);
        frame.contentWindow.postMessage({ type: 'metamodel-studio:open', protocol: 1, address, base, published: [], theme: 'light' },
          location.origin, [channel.port2]);
      }, { address, path });
      const reply = async at => (await framing.waitForFunction(index => window.studioCheck.replies[index], at, { timeout: 15000 })).jsonValue();

      // A new extension of ArchiMate 4.0, at the address the sets are under.
      const ready = await reply(0);
      assert.deepEqual({ ...ready, problems: ready.problems.map(problem => problem.kind) },
        { type: 'ready', baseIri: `${address}extension/1.0/`, revision: null, version: '1.0.0', changed: false, problems: [] });

      // What is typed there is the extension's: its name in the address follows the file slug.
      const studio = framing.frameLocator('#studio');
      await studio.getByLabel('File slug').fill('operations');
      const state = await reply(1);
      assert.deepEqual({ type: state.type, changed: state.changed }, { type: 'state', changed: true });

      // Closing the dialog keeps the frame's document, which is all that holds the work: shown again, it is as it was left.
      await framing.evaluate(() => {
        window.studioCheck.dialog.close();
        window.studioCheck.dialog.showModal();
      });
      assert.equal(await studio.getByLabel('File slug').inputValue(), 'operations');
      assert.equal(await framing.evaluate(() => window.studioCheck.loads), 1);

      // The documents come over the port when they are asked for, as text under file names.
      const asked = await framing.evaluate(() => {
        window.studioCheck.port.postMessage({ type: 'collect' });
        return window.studioCheck.replies.length;
      });
      const handed = await reply(asked);
      assert.equal(handed.type, 'files', JSON.stringify(handed.problems?.map(problem => problem.message)));
      assert.equal(handed.changed, true);
      const names = handed.files.map(file => file.name).sort();
      assert.ok(names.includes('operations-onto.ttl') && names.includes('operations-metamodel.ttl'), names.join(', '));
      assert.ok(names.every(name => /^operations-[a-z]+\.ttl$/.test(name)), names.join(', '));
      const manifest = handed.files.find(file => file.name === 'operations-metamodel.ttl').text;
      assert.ok(manifest.includes(`${address}operations/1.0/`), 'the manifest is at the address the slug names');
      assert.ok(manifest.includes('https://meta.linked.archi/archimate4/onto/4.0#'), 'the manifest pins the language it extends');

      // The page keeps nothing in the browser. A request for anything but its own files would break its policy, and
      // be among the errors the last check reads.
      const kept = await studio.locator('body').evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
      assert.deepEqual(kept, { local: 0, session: 0, cookie: '' });
    } finally {
      await framing.close();
    }
  });

  /**
   * Puts the workspace of a hosted session into the test page, and waits until its model is open. With `address`,
   * the workspace starts at that address of its own, such as `#/inventory`, as in a page that is opened with it.
   */
  async function mountHostedSession(hostedPage, address) {
    const workspace = hostedPage.locator('#first');
    await workspace.evaluate((element, address) => new Promise((resolve, reject) => {
      element.addEventListener('la-ready', resolve, { once: true });
      element.addEventListener('la-error', event => reject(new Error(event.detail.message)), { once: true });
      // The address changes in the same task as the configuration. The workspace that the page started with is
      // taken away before the browser reports the change, so only the hosted session reads the address.
      if (address) location.hash = address;
      element.config = {
        assetBase: new URL('/dist/', location.href).href,
        modelAddress: ({ id }) => `/models/${id}`,
        signOut: () => { location.assign('/host-test/?signed-out'); },
        source: { kind: 'platform', url: '/platform/api/v1', tenantId: 'team', modelId: 'shop', authentication: 'session',
          assetManifestUrl: '/platform-assets.json', assetBase: '/dist/' },
      };
    }), address);
    return workspace;
  }

  /** Opens a hosted session that a test page answers (`serveHostedSession`). The caller closes the page. */
  async function openHostedSession(options = {}) {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const turtle = await readFile(new URL('../node_modules/@linked.archi/kernel/fixtures/interoperability/shop-seed.ttl', import.meta.url), 'utf8');
    const hostedPage = await browser.newPage();
    hostedPage.on('pageerror', error => errors.push(`hosted session: ${error.message}`));
    hostedPage.on('console', message => {
      // The checks have requests refused and lost on purpose, and the browser reports both.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(`hosted session: ${message.text()}`);
    });
    try {
      const hosted = await serveHostedSession(hostedPage, { root, turtle, ...options });
      await hostedPage.goto(`${origin}/host-test/`);
      return { hosted, hostedPage, turtle, workspace: await mountHostedSession(hostedPage) };
    } catch (error) {
      await hostedPage.close();
      throw error;
    }
  }

  await check('adds a model from a file, and an empty one, in Administration of a hosted session (Req 14.10)', async () => {
    const { hosted, hostedPage, turtle, workspace } = await openHostedSession();
    try {
      await workspace.getByRole('link', { name: 'Administration', exact: true }).click();
      assert.deepEqual(await readModelsSection(workspace), [{ name: 'Acme online shop', id: 'shop', editing: true }]);

      // The file is read in the browser. The platform gets the canonical form, in the graphs of a stored model.
      await openAddition(workspace);
      const found = await chooseModelFile(workspace, { name: 'shop.ttl', mimeType: 'text/turtle', buffer: Buffer.from(turtle) });
      assert.deepEqual([found.Name, found.Language, found.Contents],
        ['Acme online shop', 'ArchiMate 4.0', 'Elements: 10 · Relationships: 13 · Diagrams: 2']);
      assert.equal(hosted.additions.length, 0);
      const { answer } = hosted;
      hosted.answer = () => ({ status: 422, json: { code: 'validation_failed', message: 'The model breaks a rule of its metamodel.',
        findings: [{ severity: 'Violation', message: 'An invented finding.', focusNode: 'https://example.org/acme/shop/card-payment' }] } });
      // The finding names the element, which the platform sends as an address.
      await assert.rejects(submitAddition(workspace), /breaks a rule of its metamodel\.\s+Violation · Card payment · An invented finding\./);
      hosted.answer = answer;
      const added = await submitAddition(workspace);
      assert.deepEqual(added, { text: 'Stored acme-online-shop is in this workspace now. Open Stored acme-online-shop',
        address: `${origin}/models/acme-online-shop` });
      const [refused, stored] = hosted.additions;
      assert.deepEqual(stored, refused);
      assert.deepEqual([stored.id, stored.access, Object.keys(stored).sort().join()], ['acme-online-shop', 'members', 'access,id,rdf']);
      assert.deepEqual(stored.rdf.match(/^\S+(?= \{$)/gm), ['mg:model', 'mg:semantic', 'mg:views']);
      const focused = () => workspace.evaluate(element => element.shadowRoot.activeElement?.textContent.trim());
      assert.equal(await focused(), 'Add model');

      // The answer to an empty model is lost. Sending the form again sends the same model.
      await openAddition(workspace);
      await describeEmptyModel(workspace, { name: 'Payments platform', namespace: 'https://architecture.example.com/models/' });
      hosted.answer = () => undefined;
      await assert.rejects(submitAddition(workspace, { access: 'Only this account' }), /did not say whether it added the model/);
      // The form fits a narrow window.
      await hostedPage.setViewportSize({ width: 380, height: 900 });
      assert.ok(await modelsSection(workspace).evaluate(section => section.scrollWidth <= section.clientWidth &&
        section.getBoundingClientRect().right <= innerWidth));
      hosted.answer = answer;
      assert.equal((await submitAddition(workspace)).address, `${origin}/models/payments-platform`);
      const [lost, again] = hosted.additions.slice(2);
      assert.deepEqual(again, lost);
      assert.equal(again.access, 'self');
      assert.match(again.rdf, /https:\/\/architecture\.example\.com\/models\//);
      assert.deepEqual((await readModelsSection(workspace)).map(({ id }) => id).sort(), ['acme-online-shop', 'payments-platform', 'shop']);
    } finally {
      await hostedPage.close();
    }
  });

  await check('turns editing on for a model, removes one, and renames the open one in a hosted session (Req 14.11)', async () => {
    const { hosted, hostedPage, workspace } = await openHostedSession({ imported: ['billing', 'archive'] });
    try {
      const administration = workspace.getByRole('link', { name: 'Administration', exact: true });
      await administration.click();
      const editing = async () => Object.fromEntries((await readModelsSection(workspace)).map(model => [model.id, model.editing]));
      assert.deepEqual(await editing(), { shop: true, billing: false, archive: false });
      const focused = () => workspace.evaluate(element => element.shadowRoot.activeElement?.textContent.trim());

      const enabled = await enableModelEditing(workspace, 'Imported billing');
      assert.match(enabled.question, /^Every member of this workspace can open this model now/);
      assert.equal(enabled.text, 'Editing is on for Imported billing.');
      assert.equal(await focused(), 'Reload models');
      const removed = await removeModel(workspace, 'Imported archive');
      assert.match(removed.question, /^Nobody can open this model any more/);
      assert.equal(removed.text, 'Imported archive was removed from this workspace.');
      assert.deepEqual(await editing(), { shop: true, billing: true });
      assert.deepEqual(hosted.changes, ['PATCH billing', 'DELETE archive']);
      assert.equal(await modelsSection(workspace).getByRole('button', { name: 'Remove Acme online shop', exact: true }).count(), 0);
      // The list and its buttons fit a narrow window. The table scrolls in its own frame.
      await hostedPage.setViewportSize({ width: 380, height: 900 });
      await modelsSection(workspace).getByRole('button', { name: 'Remove Imported billing', exact: true }).click();
      assert.ok(await modelsSection(workspace).evaluate(section => section.scrollWidth <= section.clientWidth &&
        section.getBoundingClientRect().right <= innerWidth));
      await modelsSection(workspace).getByRole('button', { name: 'Cancel', exact: true }).click();

      // The new name is in the draft, and Review shows it as a change of the model.
      await workspace.getByRole('link', { name: 'Home', exact: true }).click();
      await renameOpenModel(workspace, 'Acme web shop');
      await workspace.locator('.law-topbar').getByText('Acme web shop').first().waitFor();
      assert.ok(await workspace.evaluate(element => element.shadowRoot.querySelector('.law-facts').scrollWidth <= innerWidth));
      await hostedPage.setViewportSize({ width: 1280, height: 720 });
      await workspace.getByRole('link', { name: /^Review/ }).first().click();
      const change = workspace.locator('.law-review-change').filter({ has: hostedPage.getByRole('heading', { name: 'Acme web shop', exact: true }) });
      assert.match(await change.innerText(), /Acme online shop[^]*Acme web shop/);
      // The open model has the draft's name in the list too. The other model keeps its row.
      await administration.click();
      assert.deepEqual((await readModelsSection(workspace)).map(({ name }) => name), ['Acme web shop', 'Imported billing']);
      assert.deepEqual(hosted.changes.length, 2);
    } finally {
      await hostedPage.close();
    }
  });

  await check('keeps the draft of a hosted session until sign-out, and puts it on a newer version (Req 9.8, WD-95)', async () => {
    const { hosted, hostedPage, workspace } = await openHostedSession({ actorId: `oidc-${'1'.repeat(64)}` });
    // The browser asks before it leaves a page with a draft.
    hostedPage.on('dialog', dialog => dialog.accept());
    const reload = async () => {
      await hostedPage.goto(`${origin}/host-test/`);
      await mountHostedSession(hostedPage);
    };
    // Read the browser's own database, without the workspace.
    const stored = () => hostedPage.evaluate(() => new Promise((resolve, reject) => {
      const opening = indexedDB.open('linked-archi-workspace-drafts', 1);
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const all = opening.result.transaction('drafts').objectStore('drafts').getAll();
        all.onsuccess = () => {
          opening.result.close();
          resolve(all.result.map(draft => ({ base: draft.base.id, statements: draft.added.length + draft.removed.length })));
        };
      };
    }));
    const kept = workspace.locator('.law-banner').filter({ hasText: 'This browser has a draft of yours from' });
    const button = name => kept.getByRole('button', { name, exact: true });
    const changes = workspace.locator('.law-status').getByText(/^Draft · \d+ changes?$/);
    const modelName = workspace.locator('.law-topbar').getByText('Acme web shop').first();
    try {
      await renameOpenModel(workspace, 'Acme web shop');
      await changes.waitFor();
      hosted.publish('second', '"Card payment"', '"Card payments"');
      await reload();

      // The draft is offered on the newer version, and is not put into the model until the button is pressed.
      await kept.waitFor();
      assert.match(await kept.innerText(), /A newer version of this branch has been published since then\./);
      assert.equal(await changes.count(), 0);
      const [draft] = await stored();
      assert.equal(draft.base, 'first');
      assert.ok(draft.statements < 20, 'the browser has the changes of the draft and not the whole model');
      const downloading = hostedPage.waitForEvent('download');
      await button('Download change set').click();
      const download = await downloading;
      assert.match(download.suggestedFilename(), /^draft-\d{4}-\d\d-\d\d\.trig$/);
      assert.match(await readFile(await download.path(), 'utf8'), /Acme web shop/);
      await hostedPage.setViewportSize({ width: 380, height: 900 });
      assert.ok(await kept.evaluate(banner => banner.scrollWidth <= banner.clientWidth && banner.getBoundingClientRect().right <= innerWidth));
      await hostedPage.setViewportSize({ width: 1280, height: 720 });

      await button('Recover draft').click();
      await modelName.waitFor();
      await kept.waitFor({ state: 'detached' });
      await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
      await workspace.getByText('Card payments', { exact: true }).first().waitFor();
      assert.deepEqual((await stored()).map(({ base }) => base), ['second']);

      // Loaded again on the same version, and left alone: signing out says that it deletes the draft.
      await reload();
      await kept.waitFor();
      assert.doesNotMatch(await kept.innerText(), /newer version/);
      assert.equal(await button('Download change set').count(), 0);
      await workspace.locator('.law-topbar').getByRole('button', { name: 'Sign out', exact: true }).click();
      const question = workspace.getByRole('group', {
        name: 'You have a draft that is not submitted. Signing out deletes it. Sign out anyway?', exact: true });
      await question.getByRole('button', { name: 'Sign out', exact: true }).click();
      await hostedPage.waitForURL(url => url.search === '?signed-out');
      assert.deepEqual(await stored(), []);
    } finally {
      await hostedPage.close();
    }
  });

  await check('keeps, shares, marks and opens the searches of Inventory in a hosted session (Req 4.2, 6.7)', async () => {
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const definition = more => ({ kind: 'inventory', version: 1, columns: { order: ['name', 'type', 'iri'] }, ...more });
    const { hosted, hostedPage, workspace } = await openHostedSession({
      actorId: `oidc-${'1'.repeat(64)}`, account: { name: 'Alex Example', email: 'alex@example.test' },
      searches: { add: true, share: true, manage: false } });
    // Another member shared these two. The second is of a kind that this workspace does not know.
    const services = hosted.searches.share({ name: 'Services and plateaus', description: 'What the shop offers',
      definition: definition({ types: [am4 + 'Service', am4 + 'Plateau'] }) });
    hosted.searches.share({ name: 'Service matrix', definition: { kind: 'matrix', rows: [] } });
    const button = searchesButton(workspace);
    const panel = searchesPanel(workspace);
    const groups = () => panel.getByRole('heading', { level: 2 }).allInnerTexts();
    const grid = workspace.getByRole('grid', { name: 'Inventory', exact: true });
    const search = workspace.getByRole('searchbox', { name: 'Search', exact: true });
    const notice = workspace.locator('.law-inventory-search-notice');
    const address = () => hostedPage.evaluate(() => location.hash);
    const addressed = hash => hostedPage.waitForFunction(wanted => location.hash === wanted, hash);
    const kept = name => hosted.searches.list().find(item => item.name === name);
    const closePanel = async () => {
      await hostedPage.keyboard.press('Escape');
      await panel.waitFor({ state: 'hidden' });
    };
    try {
      await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
      await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      assert.equal((await button.textContent()).trim(), 'Searches');

      // The shared searches of another member are listed with who shared them. This account changes none of them.
      await showSearches(workspace);
      await panel.getByText('A search is yours alone until you share it. A shared search is for everybody who reads this model.',
        { exact: true }).waitFor();
      const shared = searchEntry(panel, 'Services and plateaus');
      await shared.getByText('Shared by Robin Example', { exact: true }).waitFor();
      await shared.getByText('What the shop offers', { exact: true }).waitFor();
      assert.deepEqual(await groups(), ['Shared']);
      await shared.getByRole('button', { name: 'Actions for Services and plateaus', exact: true }).click();
      assert.deepEqual(await shared.locator('.law-inventory-search-actions').getByRole('button').allInnerTexts(),
        ['Copy address', 'Use when Inventory opens', 'Save a copy…']);
      // The panel stays inside the page, whatever the page's width.
      const cutOff = [];
      for (const width of [320, 380, 720, 1280]) {
        await hostedPage.setViewportSize({ width, height: 900 });
        const box = await panel.evaluate(shown => {
          const { left, right } = shown.getBoundingClientRect();
          return { left: Math.round(left), right: Math.round(right), page: innerWidth, overflows: shown.scrollWidth > shown.clientWidth };
        });
        if (box.left < 0 || box.right > box.page || box.overflows) cutOff.push({ width, ...box });
      }
      assert.equal(cutOff.length, 0, `the panel does not fit the page at these widths: ${JSON.stringify(cutOff)}`);
      await hostedPage.setViewportSize({ width: 1280, height: 720 });

      // A search that this workspace cannot read is listed and not opened.
      await searchEntry(panel, 'Service matrix').getByRole('button', { name: 'Service matrix', exact: true }).click();
      await panel.getByRole('alert').getByText('This version of the workspace cannot read this search.', { exact: true }).waitFor();
      assert.equal((await button.textContent()).trim(), 'Searches');

      // A shared search opens with its filters, and the address names it. A type that no element of this model has
      // finds nothing, and Inventory says so.
      await openSearch(workspace, 'Services and plateaus');
      await addressed(`#/inventory?search=${services}`);
      await workspace.getByText(/^Nothing in this model matches: Type: .*Plateau$/).waitFor();
      assert.equal(await workspace.locator('.law-inventory-filter-chip-empty').count(), 1);
      await grid.getByRole('link', { name: 'Card payment', exact: true }).waitFor();
      assert.equal(await grid.getByRole('link', { name: 'Payments', exact: true }).count(), 0);

      // Closing the search gives the whole Inventory back, and an address that names no search.
      await showSearches(workspace);
      await panel.getByRole('button', { name: 'Close search', exact: true }).click();
      await panel.getByText('Closed Services and plateaus. Inventory shows every element again.', { exact: true }).waitFor();
      await addressed('#/inventory');
      assert.equal((await button.textContent()).trim(), 'Searches');
      await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      await closePanel();

      // The account keeps a search of its own. The platform keeps it, with its description.
      await search.fill('Pay');
      await keepSearch(workspace, 'Payment things', 'Everything with Pay in its name');
      const own = kept('Payment things').id;
      assert.deepEqual([kept('Payment things').shared, kept('Payment things').definition.search, kept('Payment things').description],
        [false, 'Pay', 'Everything with Pay in its name']);
      await addressed(`#/inventory?search=${own}`);
      // The host learns which search is open from the path that the workspace reports.
      assert.ok((await hostedPage.locator('#log').textContent()).includes(`first la-navigate {"path":"/inventory?search=${own}"}`));
      assert.equal((await button.textContent()).trim(), 'Search: Payment things');
      assert.deepEqual(await groups(), ['Mine', 'Shared']);
      assert.equal(await searchEntry(panel, 'Payment things').getByRole('button', { name: 'Payment things', exact: true })
        .getAttribute('aria-current'), 'true');
      await closePanel();

      // Another filter shows as a change to the open search, and Save keeps it in the same search.
      await search.fill('Payments');
      await button.getByText('Modified', { exact: true }).waitFor();
      await showSearches(workspace);
      await panel.getByRole('button', { name: 'Save', exact: true }).click();
      await panel.getByText('Saved Payment things.', { exact: true }).waitFor();
      assert.deepEqual([kept('Payment things').id, kept('Payment things').definition.search], [own, 'Payments']);
      assert.equal(await button.getByText('Modified', { exact: true }).count(), 0);

      await searchAction(workspace, 'Payment things', 'Share');
      await panel.getByText('Payment things is shared with everybody who reads this model.', { exact: true }).waitFor();
      await searchEntry(panel, 'Payment things').getByText('Shared by you', { exact: true }).waitFor();
      assert.equal(kept('Payment things').shared, true);
      await closePanel();

      // A curator changes the shared search. The panel says so, and a save on top of that change is refused once.
      hosted.searches.change(own, { definition: definition({ search: 'Card' }) });
      await search.fill('Gift');
      await showSearches(workspace);
      await panel.getByText('Somebody changed Payment things since you opened it. Open it again to see it as it is now.',
        { exact: true }).waitFor();
      await panel.getByRole('button', { name: 'Save', exact: true }).click();
      await panel.getByRole('alert').getByText('Somebody else changed this search in the meantime, and nothing was saved. '
        + 'Save again to replace their version, or use Save as… to keep both.', { exact: true }).waitFor();
      assert.equal(kept('Payment things').definition.search, 'Card');
      await panel.getByRole('button', { name: 'Save', exact: true }).click();
      await panel.getByText('Saved Payment things.', { exact: true }).waitFor();
      assert.equal(kept('Payment things').definition.search, 'Gift');

      // The address of a search is copied for the person to send. It is the address of the host's page.
      await hostedPage.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
      await searchAction(workspace, 'Payment things', 'Copy address');
      await panel.getByText('Copied the address of Payment things.', { exact: true }).waitFor();
      assert.equal(await hostedPage.evaluate(() => navigator.clipboard.readText()), `${origin}/host-test/#/inventory?search=${own}`);

      // The account's marks: the search that Inventory opens with, and a favourite.
      await searchAction(workspace, 'Payment things', 'Use when Inventory opens');
      await panel.getByText('Inventory opens with Payment things from now on.', { exact: true }).waitFor();
      await searchEntry(panel, 'Payment things').getByText('Shared by you · Opens with Inventory', { exact: true }).waitFor();
      await shared.getByRole('button', { name: 'Favourite: Services and plateaus', exact: true }).click();
      await panel.getByText('Services and plateaus is a favourite.', { exact: true }).waitFor();
      assert.deepEqual(await groups(), ['Favourites', 'Mine', 'Shared']);
      assert.deepEqual(hosted.searches.requests, ['POST', 'PATCH Payment things', 'PATCH Payment things', 'PATCH Payment things',
        'PATCH Payment things', 'PUT Payment things/opens-first', 'PUT Services and plateaus/favourite']);

      // The page is loaded again. Inventory opens with the chosen search, and its address follows.
      await hostedPage.goto(`${origin}/host-test/`);
      await mountHostedSession(hostedPage);
      await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
      await workspace.getByRole('button', { name: 'Search: Payment things', exact: true }).waitFor();
      await addressed(`#/inventory?search=${own}`);
      assert.equal(await search.inputValue(), 'Gift');
      await grid.getByRole('link', { name: 'Gift wrapping', exact: true }).waitFor();

      // *Jump to…* lists the favourite searches under the elements, and opens one from any screen. A text that no
      // element has finds a search by its name, and Enter opens the first one.
      await workspace.getByRole('link', { name: 'Home', exact: true }).click();
      await workspace.getByRole('button', { name: 'Jump to…', exact: true }).click();
      const jump = workspace.getByRole('dialog', { name: 'Jump to…', exact: true });
      const jumpField = jump.getByRole('searchbox', { name: 'Search elements', exact: true });
      const favourites = jump.getByRole('list', { name: 'Favourite searches', exact: true });
      assert.deepEqual(await favourites.getByRole('button').allInnerTexts(), ['Services and plateaus']);
      await jumpField.fill('no such thing');
      await jump.getByText('No matching elements.', { exact: true }).waitFor();
      assert.equal(await favourites.count(), 0);
      await jumpField.fill('and PLATEAUS');
      await jump.getByText('No matching elements. Matching favourite searches: 1.', { exact: true }).waitFor();
      await jumpField.press('Enter');
      await jump.waitFor({ state: 'hidden' });
      await workspace.getByRole('button', { name: 'Search: Services and plateaus', exact: true }).waitFor();
      await addressed(`#/inventory?search=${services}`);

      // With another search open, the arrow keys reach the favourite from the field, and the favourite opens.
      await openSearch(workspace, 'Payment things');
      await addressed(`#/inventory?search=${own}`);
      await workspace.getByRole('link', { name: 'Home', exact: true }).click();
      await workspace.getByRole('button', { name: 'Jump to…', exact: true }).click();
      const focused = () => favourites.getByRole('button', { name: 'Services and plateaus', exact: true })
        .evaluate(button => button === button.getRootNode().activeElement);
      await jumpField.press('ArrowDown');
      assert.equal(await focused(), true);
      // Where a text finds elements as well, the arrow keys go through the elements and on to the favourite.
      await jumpField.fill('ser');
      await favourites.getByRole('button').waitFor();
      const found = await jump.getByRole('list', { name: 'Search results', exact: true }).getByRole('button').count();
      assert.ok(found > 0, 'the text finds elements as well as the favourite search');
      await jumpField.press('ArrowDown');
      for (let element = 0; element < found; element++) {
        assert.equal(await focused(), false);
        await hostedPage.keyboard.press('ArrowDown');
      }
      assert.equal(await focused(), true);
      await hostedPage.keyboard.press('Enter');
      await jump.waitFor({ state: 'hidden' });
      await workspace.getByRole('button', { name: 'Search: Services and plateaus', exact: true }).waitFor();
      await addressed(`#/inventory?search=${services}`);

      // An address of a search that does not exist, or that is not shared with the account, opens nothing and says so.
      await hostedPage.evaluate(() => { location.hash = '#/inventory?search=99999999-0000-4000-8000-000000000000'; });
      await notice.getByText('This search does not exist, or it is not shared with you.', { exact: true }).waitFor();
      await addressed(`#/inventory?search=${services}`);
      assert.equal((await button.textContent()).trim(), 'Search: Services and plateaus');
      await notice.getByRole('button', { name: 'Dismiss', exact: true }).click();
      await notice.waitFor({ state: 'detached' });

      // Another member shares a search while this page is open, and sends its address. The page reads the searches
      // again for the address, so the search opens.
      const sent = hosted.searches.share({ name: 'Gift things', definition: definition({ search: 'Gift' }) });
      await hostedPage.evaluate(hash => { location.hash = hash; }, `#/inventory?search=${sent}`);
      await workspace.getByRole('button', { name: 'Search: Gift things', exact: true }).waitFor();
      await addressed(`#/inventory?search=${sent}`);
      assert.equal(await search.inputValue(), 'Gift');
      assert.equal(await notice.count(), 0);

      // A link into Inventory that names a type shows that type, and closes the open search.
      const byType = `#/inventory?type=${encodeURIComponent(am4 + 'ApplicationComponent')}`;
      await hostedPage.evaluate(hash => { location.hash = hash; }, byType);
      await workspace.getByRole('button', { name: 'Searches', exact: true }).waitFor();
      await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      assert.equal(await grid.getByRole('link', { name: 'Card payment', exact: true }).count(), 0);
      assert.equal(await address(), byType);

      // A page that is opened with the address of a search shows that search, and not the one that the account
      // chose for Inventory. Closing the search leaves Inventory without one.
      await hostedPage.goto(`${origin}/host-test/`);
      await mountHostedSession(hostedPage, `#/inventory?search=${services}`);
      await workspace.getByRole('button', { name: 'Search: Services and plateaus', exact: true }).waitFor();
      await addressed(`#/inventory?search=${services}`);
      await grid.getByRole('link', { name: 'Card payment', exact: true }).waitFor();
      await showSearches(workspace);
      await panel.getByRole('button', { name: 'Close search', exact: true }).click();
      await panel.getByText('Closed Services and plateaus. Inventory shows every element again.', { exact: true }).waitFor();
      await addressed('#/inventory');
      await closePanel();
      await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      assert.equal((await button.textContent()).trim(), 'Searches');

      // A page that is opened with the address of a search that the account does not see says so. It opens no
      // other search in its place, and its address names none.
      await hostedPage.goto(`${origin}/host-test/`);
      await mountHostedSession(hostedPage, '#/inventory?search=99999999-0000-4000-8000-000000000000');
      await notice.getByText('This search does not exist, or it is not shared with you.', { exact: true }).waitFor();
      await addressed('#/inventory');
      await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
      assert.equal((await button.textContent()).trim(), 'Searches');
    } finally {
      await hostedPage.close();
    }
  });

  await check("shows the account's menu, and saves the name and the format of dates in Settings of a hosted session (Req 4.7, 15.3)", async () => {
    const { hosted, hostedPage, workspace } = await openHostedSession({
      actorId: `oidc-${'1'.repeat(64)}`, account: { name: 'Alex Example', email: 'alex@example.test' } });
    // The browser asks before it leaves a page with a draft.
    hostedPage.on('dialog', dialog => dialog.accept());
    const topbar = workspace.locator('.law-topbar');
    const menu = name => topbar.getByRole('button', { name: `Your account, ${name}`, exact: true });
    const panel = topbar.locator('.law-account-panel');
    const form = name => workspace.locator('.law-settings form').filter({ has: hostedPage.getByRole('heading', { level: 2, name, exact: true }) });
    const kept = workspace.locator('.law-banner').filter({ hasText: 'This browser has a draft of yours from' });
    try {
      // The panel has the name, the address and the link.
      await menu('Alex Example').click();
      assert.deepEqual(await panel.locator(':scope > *').allInnerTexts(), ['Alex Example', 'alex@example.test', 'Settings']);
      assert.equal(await menu('Alex Example').getAttribute('aria-expanded'), 'true');
      // It stays inside the page, whatever the page's width. On a narrow page the top bar wraps, and where the mark
      // then stands depends on the fonts of the computer.
      const cutOff = [];
      for (const width of [320, 380, 460, 540, 640, 720, 1280]) {
        await hostedPage.setViewportSize({ width, height: 900 });
        const box = await panel.evaluate(shown => {
          const { left, right } = shown.getBoundingClientRect();
          return { left: Math.round(left), right: Math.round(right), page: innerWidth, overflows: shown.scrollWidth > shown.clientWidth };
        });
        if (box.left < 0 || box.right > box.page || box.overflows) cutOff.push({ width, ...box });
      }
      assert.equal(cutOff.length, 0, `the panel does not fit the page at these widths: ${JSON.stringify(cutOff)}`);
      await hostedPage.setViewportSize({ width: 1280, height: 720 });
      await hostedPage.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });
      assert.equal(await menu('Alex Example').evaluate(button => button.getRootNode().activeElement === button), true);

      await menu('Alex Example').click();
      await panel.getByRole('link', { name: 'Settings', exact: true }).click();
      await workspace.getByRole('heading', { level: 1, name: 'Settings', exact: true }).waitFor();
      await panel.waitFor({ state: 'detached' });
      assert.deepEqual(await workspace.locator('.law-settings form h2').allInnerTexts(),
        ['Your name', 'Model that opens first', 'Dates and numbers']);

      const name = form('Your name');
      assert.equal(await name.getByRole('textbox', { name: 'Your name', exact: true }).getAttribute('placeholder'), 'Alex Example');
      await name.getByRole('textbox', { name: 'Your name', exact: true }).fill('Sam Example');
      await name.getByRole('button', { name: 'Save: Your name', exact: true }).click();
      await name.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
      await menu('Sam Example').waitFor();
      assert.deepEqual(hosted.accountChanges, [{ chosenName: 'Sam Example' }]);

      // The page of the test gives the models' addresses, so the account chooses among the models that it can open.
      const firstModel = form('Model that opens first');
      const models = firstModel.getByRole('combobox', { name: 'Model that opens first', exact: true });
      await models.locator('optgroup[label="Shop architecture"] option[value="shop"]').waitFor({ state: 'attached' });
      assert.equal(await models.inputValue(), '');
      await models.selectOption('shop');
      await firstModel.getByRole('button', { name: 'Save: Model that opens first', exact: true }).click();
      await firstModel.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
      assert.deepEqual(hosted.accountChanges[1], { settings: { firstModel: 'shop' } });

      // A date on another part of the page: the draft that the browser kept, which is offered after the page loads again.
      await workspace.getByRole('link', { name: 'Home', exact: true }).click();
      await renameOpenModel(workspace, 'Acme web shop');
      await workspace.locator('.law-status').getByText(/^Draft · \d+ changes?$/).waitFor();
      await hostedPage.goto(`${origin}/host-test/`);
      await mountHostedSession(hostedPage);
      await kept.waitFor();
      await menu('Sam Example').waitFor();
      assert.match(await kept.innerText(), /from \d{1,2}\/\d{1,2}\/\d{4}, \d{1,2}:\d{2}:\d{2}\s[AP]M that is not submitted\./, 'the date is written as the browser writes it');

      await menu('Sam Example').click();
      await panel.getByRole('link', { name: 'Settings', exact: true }).click();
      const formats = form('Dates and numbers');
      const choice = formats.getByRole('combobox', { name: 'Dates and numbers', exact: true });
      assert.equal(await choice.inputValue(), '');
      assert.match(await choice.locator('option[value="de-DE"]').textContent(), /^German \(Germany\) · \d{2}\.\d{2}\.\d{2}, \d{2}:\d{2} · 12\.345,6$/);
      await choice.selectOption('en-GB');
      await formats.getByRole('button', { name: 'Save: Dates and numbers', exact: true }).click();
      await formats.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
      assert.match(await kept.innerText(), /from \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}:\d{2} that is not submitted\./, 'the date is written in the chosen format');
      assert.deepEqual(hosted.accountChanges.slice(2), [{ settings: { formats: 'en-GB' } }]);
    } finally {
      await hostedPage.close();
    }
  });

  await check('names every npm package in the build in its list of licences', async () => {
    const dist = new URL('../dist/', import.meta.url);
    // The source maps say which files a bundle was made from, whichever way the list was written.
    const sources = [];
    for (const file of await readdir(dist, { recursive: true })) {
      if (file.endsWith('.map')) sources.push(...JSON.parse(await readFile(new URL(file, dist), 'utf8')).sources);
    }
    const packages = new Set(sources.map(source => /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(source ?? '')?.[1]).filter(Boolean));
    assert.ok(packages.has('vue-router') && packages.has('n3'), 'the source maps name the packages');
    const list = await readFile(new URL('third-party-licences.txt', dist), 'utf8');
    assert.deepEqual([...packages].filter(name => !list.includes(`\n${name} `)), []);
  });

  await check('runs under the strict Content Security Policy with no errors (Req 1.7)', async () => {
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  server.close();
}

if (failed.length) {
  console.error(`\n${failed.length} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll host checks passed.');

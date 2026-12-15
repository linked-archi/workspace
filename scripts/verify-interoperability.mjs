// Run after both applications are built. The workspace runs under the host suite's strict CSP.
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';
import {DataFactory,Parser,Writer} from 'n3';
import {Store as OxigraphStore} from 'oxigraph';
import {start} from './serve.mjs';
import {authorStudioBrowserExtension, buildStudioExtension} from './studio-extension-fixture.mjs';
import {checkReportImages, checkReportSvg} from './report-image-checks.mjs';

const gramRoot=resolve(process.env.LA_GRAM_DIST??'../../modellers/la-gram/dist/web');
if(!existsSync(resolve(gramRoot,'index.html')))throw new Error('Build la-gram first: npm run build:web');
const types={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm','.css':'text/css','.svg':'image/svg+xml','.ttl':'text/turtle; charset=utf-8','.json':'application/json','.ico':'image/x-icon'};
const gramServer=createServer(async(req,res)=>{
  const url=new URL(req.url??'/','http://localhost'),path=resolve(gramRoot,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!path.startsWith(gramRoot+sep)){res.writeHead(403).end();return;}
  try{const data=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream'}).end(data);}catch{res.writeHead(404).end();}
});
await new Promise(r=>gramServer.listen(0,'127.0.0.1',r));
const studioAssets = new Map();
const host=await start(0,'127.0.0.1',studioAssets);
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE??(existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined)});
const errors=[];
const SKOS='http://www.w3.org/2004/02/skos/core#';
const ARCH='https://meta.linked.archi/core#';
const MODEL_CONFORMANCE=ARCH+'modelConformsToMetamodel';
const SHOP='https://example.org/acme/shop/';
const AM4='https://meta.linked.archi/archimate4/onto#';
const RDF='http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const DCT='http://purl.org/dc/terms/';
const PROV='http://www.w3.org/ns/prov#';
const VIS='https://meta.linked.archi/core-vis#';
const XSD='http://www.w3.org/2001/XMLSchema#';
const {namedNode, literal, quad}=DataFactory;
const isLabel=(q,iri)=>q.subject.value===iri && q.predicate.value===SKOS+'prefLabel' && q.object.language==='en';
const quads=text=>new Parser({format:'application/trig'}).parse(text);
const quadLines=items=>items.map(q=>new Writer({format:'N-Quads'}).quadsToString([q])).sort();
function writeTrig(statements) {
  const writer = new Writer({format: 'TriG'});
  writer.addQuads(statements);
  return new Promise((resolve, reject) => writer.end((error, text) => error ? reject(error) : resolve(text)));
}
const field=(work,path)=>work.locator('.law-field').filter({
  has:work.page().locator('.law-field-path').filter({hasText:path}),
});
const factTabs = work => work.getByRole('navigation', { name: 'Fact sheet tabs', exact: true });
const factTab = (work, name) => factTabs(work).getByRole('link', { name, exact: true });
async function openInventoryTypeGroup(work, name) {
  const page = work.page();
  const title = page.locator('summary').and(page.getByText(name, { exact: true }));
  const group = work.getByRole('complementary', { name: 'Inventory filters', exact: true })
    .locator('details.law-inventory-type-group').filter({ has: title });
  await group.waitFor();
  if (await group.getAttribute('open') === null) await group.locator('summary').click();
  return group;
}
async function openFile(work,name,text){
  await work.locator('input[type=file]:enabled').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(text)});
}
async function openInModeller(gram,text,name,format='trig'){
  return gram.evaluate(async ({text,name,format})=>{
    const app=window.__LA_GRAM_APP__;
    const opened=await app.openModel(text,name);
    if(opened.missingMetamodels.length)throw new Error('Missing metamodel: '+opened.missingMetamodels.join(', '));
    return app.saveModel(format).text;
  },{text,name,format});
}
async function renameInCanvas(gram,view,iri,label){
  await gram.evaluate(view=>window.__LA_GRAM_APP__.session.openView(view),view);
  await gram.locator('.djs-shape[data-element-id="'+iri+'"]').dblclick();
  const editor=gram.locator('.djs-direct-editing-content');
  await editor.waitFor({state:'visible'});
  await gram.keyboard.type(label);
  await gram.keyboard.press('Enter');
  await editor.waitFor({state:'hidden'});
  return gram.evaluate(()=>window.__LA_GRAM_APP__.saveModel('trig').text);
}
function snapshot(text){return quadLines(quads(text));}
async function downloadedFile(page,button){
  const pending=page.waitForEvent('download');
  await button.click();
  const file=await pending;
  return {name:file.suggestedFilename(),text:await readFile(await file.path(),'utf8')};
}
async function downloaded(page,button){return (await downloadedFile(page,button)).text;}

async function qualifyFactSheet(page, work, gram, canonical) {
  const customer = SHOP + 'customer';
  const catalog = SHOP + 'view-who-is-who';
  await work.getByRole('link', { name: 'Inventory', exact: true }).click();
  await work.getByRole('link', { name: 'Customer', exact: true }).click();
  const groups = work.locator('.law-relation-group');
  assert.deepEqual((await groups.getByRole('heading').allTextContents()).map(text => text.trim()), ['Assignment Outgoing', 'Serving Incoming']);
  assert.ok(await groups.first().locator('img').count(), 'The related element uses its authored notation');
  await factTab(work, 'Graph').click();
  const graph = work.getByRole('table', {name: 'Relationship graph', exact: true});
  await graph.waitFor();
  assert.deepEqual((await graph.locator('tbody tr').evaluateAll(rows => rows.map(row => row.dataset.relationship))).sort(),
    [SHOP + 'customer-assigned-to-place-order', SHOP + 'gift-wrapping-serves-customer']);
  assert.equal(await graph.getByRole('link', {name: 'Online ordering', exact: true}).count(), 0);
  const hops = work.getByLabel('Hops from this element', {exact: true});
  await hops.selectOption('2');
  await graph.getByRole('link', {name: 'Online ordering', exact: true}).waitFor();
  assert.equal(await hops.getByRole('option').count(), 5);
  assert.ok(await work.locator('.law-graph-canvas svg').count());
  await factTab(work, 'Views').click();
  const views = work.locator('.law-fact-main:visible');
  assert.deepEqual((await views.getByRole('link').allTextContents()).map(label => label.trim()).sort(),
    ['How the shop serves its customers', 'Who is who']);
  await views.getByRole('link', { name: 'Who is who', exact: true }).click();
  const choice = work.getByLabel('View', { exact: true });
  await choice.waitFor();
  assert.equal(await choice.inputValue(), catalog);
  const members = quads(canonical).filter(q => q.predicate.value === ARCH + 'inView' && q.object.value === catalog);
  assert.deepEqual((await work.getByRole('table').locator('tbody tr code').allTextContents()).sort(),
    members.map(q => q.subject.value).sort());
  await page.goBack();
  await factTab(work, 'Views').waitFor();
  assert.equal(await factTabs(work).locator('[aria-current="page"]').textContent(), 'Views');
  await factTab(work, 'RDF').click();
  const turtle = work.locator('.law-fact-rdf');
  await turtle.waitFor();
  assert.deepEqual(snapshot(await turtle.textContent()),
    quadLines(quads(canonical).filter(q => q.subject.value === customer).map(q => quad(q.subject, q.predicate, q.object))));
  const saved = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
  assert.equal(saved, canonical, 'Fact-sheet browsing leaves the RDF unchanged');
  assert.equal(await openInModeller(gram, saved, 'w04-fact-sheet.trig'), canonical);
  console.log('ok    Fact-sheet relationship groups, Graph hops, catalog membership and RDF browsing leave the model unchanged');
}

async function qualifyMetamodelFailures(workspaceUrl, modellerUrl, original) {
  const unknown = SHOP+'legacy-connector';
  const unknownType = 'https://example.invalid/legacy#Connector';
  const legacyProperty = 'https://example.invalid/legacy#description';
  const unknownRdf = `${original}\n<${SHOP}graph/semantic> {\n`
    + `  <${unknown}> a <${unknownType}> ; <${ARCH}inModel> <${SHOP}model> ;\n`
    + `    <${SKOS}prefLabel> "Legacy connector"@en ; <${legacyProperty}> "Connexion historique"@fr .\n}\n`;
  const missing = 'https://example.invalid/metamodels/unavailable#Unavailable';
  const missingRdf = `\uFEFF${unknownRdf}\n<${SHOP}graph/model> {\n`
    + `  <${SHOP}model> <${MODEL_CONFORMANCE}> <${missing}> .\n}\n`;
  const page = await browser.newPage();
  const gram = await browser.newPage();
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await page.goto(workspaceUrl);
    await gram.goto(modellerUrl);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const baseline = await openInModeller(gram, unknownRdf, 'unknown-type.trig');
    const work = page.locator('la-workspace');
    const save = work.getByRole('button', { name: 'Save RDF', exact: true });
    await openFile(work, 'unknown-type.trig', baseline);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    const other = await openInventoryTypeGroup(work, 'Other');
    await other.locator(`input[type="checkbox"][value="${unknownType}"]`).waitFor();
    await work.getByRole('link', { name: 'Legacy connector', exact: true }).click();
    await work.getByText('Unknown type. This element is read-only.', { exact: true }).waitFor();
    const deleteButton = work.getByRole('button', { name: 'Delete', exact: true });
    assert.ok(await deleteButton.isDisabled(), 'The unknown element cannot be deleted');
    assert.equal(await work.getByRole('button', { name: 'Apply', exact: true }).count(), 0);
    await factTab(work, 'RDF').click();
    const source = work.locator('pre').filter({ hasText: 'Connexion historique' });
    await source.waitFor();
    assert.ok((await source.textContent()).includes(unknownType));

    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('link', { name: 'Web shop', exact: true }).click();
    const name = field(work, SKOS+'prefLabel');
    await name.locator('textarea').first().fill('Shop with a legacy connector');
    await name.getByRole('button', { name: 'Apply', exact: true }).click();
    const saved = await downloaded(page, save);
    assertShopEdit(baseline, saved, {
      stamped: [SHOP+'web-shop'],
      added: [shopStatement(SHOP+'web-shop', SKOS+'prefLabel', literal('Shop with a legacy connector', 'en'))],
      removed: quads(baseline).filter(q => isLabel(q, SHOP+'web-shop')),
    });
    assert.equal(await openInModeller(gram, saved, 'known-edit.trig'), saved);
    console.log('ok    Unknown types remain visible and read-only while a known edit round-trips through la-gram');

    await work.evaluate((element, text) => new Promise(resolve => {
      element.addEventListener('la-ready', resolve, { once: true });
      element.config = {
        ...element.config,
        source: { kind: 'local', assetMode: 'offline', initial: { name: 'complete-metamodel.trig', text } },
      };
    }), original);
    await openFile(work, 'missing-metamodel.trig', missingRdf);
    const warning = work.locator('.law-metamodel-warning');
    await warning.waitFor();
    assert.ok((await warning.textContent()).includes(missing), 'The failing metamodel IRI is reported');
    assert.match(await warning.textContent(), /no source could provide the metamodel manifest/i);
    assert.ok(await save.isDisabled(), 'Editing and saving with missing assets are disabled');
    assert.ok(await work.getByRole('button', { name: 'Validate', exact: true }).isDisabled(), 'Validation is disabled without the required assets');
    await work.getByRole('link', { name: 'Administration', exact: true }).click();
    const loadStatus = work.locator('section.law-panel').filter({ has: page.getByRole('heading', { name: missing, exact: true }) });
    await loadStatus.getByText('Unavailable', { exact: true }).waitFor();
    assert.deepEqual(await loadStatus.locator('dl dd').allTextContents(), ['Unknown', 'Unavailable']);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('link', { name: 'Legacy connector', exact: true }).waitFor();
    const originalFile = await downloadedFile(page, work.getByRole('button', { name: 'Download original RDF', exact: true }));
    assert.deepEqual(originalFile, { name: 'missing-metamodel.trig', text: missingRdf });
    await openFile(work, 'complete-metamodel.trig', original);
    await warning.waitFor({ state: 'hidden' });
    assert.equal(await downloaded(page, save), original);
    console.log('ok    Missing metamodel assets keep the inventory readable and the original RDF downloadable byte for byte');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

const localFormats = [
  { id:'turtle', extension:'.ttl', mediaType:'text/turtle', graphs:false, tripleTerms:true },
  { id:'trig', extension:'.trig', mediaType:'application/trig', graphs:true, tripleTerms:true },
  { id:'n-triples', extension:'.nt', mediaType:'application/n-triples', graphs:false, tripleTerms:true },
  { id:'n-quads', extension:'.nq', mediaType:'application/n-quads', graphs:true, tripleTerms:true },
  { id:'json-ld', extension:'.jsonld', mediaType:'application/ld+json', graphs:true, tripleTerms:false },
  { id:'rdf-xml', extension:'.rdf', mediaType:'application/rdf+xml', graphs:false, tripleTerms:true },
];

function readFormat(text, { mediaType }) {
  if (mediaType !== 'application/ld+json' && mediaType !== 'application/rdf+xml') {
    return new Parser({ format:mediaType }).parse(text);
  }
  const store = new OxigraphStore();
  store.load(text, { format:mediaType });
  return new Parser({ format:'application/n-quads' }).parse(store.dump({ format:'application/n-quads' }));
}

function assertFormatQuads(text, format, expected) {
  const atRest = format.graphs ? expected : expected.map(q => quad(q.subject,q.predicate,q.object));
  assert.deepEqual(quadLines(readFormat(text,format)),quadLines(atRest),`${format.id} data and graph partition`);
}

async function qualifyLocalFormats(workspaceUrl, modellerUrl, original) {
  const seed = await readFile(new URL('../tests/fixtures/archimate4-format-seed.ttl',import.meta.url),'utf8');
  const namespace = 'https://example.org/acme/format-check/';
  const billing = namespace+'billing';
  const model = namespace+'model';
  const provenance = namespace+'graph/provenance';
  const page = await browser.newPage();
  const gram = await browser.newPage();
  try {
    const work = page.locator('la-workspace');
    const save = work.getByRole('button',{name:'Save RDF',exact:true});
    const formatSelect = work.getByLabel('Save format',{exact:true});
    const fileInput = work.locator('input[type=file]:enabled');
    const file = async (name,text) => {
      await openFile(work,name,text);
      await fileInput.waitFor();
      assert.equal(await work.locator('p.law-alert[role=alert]').count(),0);
    };
    for (const app of [page,gram]) app.on('pageerror',error => errors.push(error.message));
    await page.goto(workspaceUrl);
    await gram.goto(modellerUrl);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const canonical = await openInModeller(gram,seed,'format-seed.ttl');
    const canonicalQuads = quads(canonical);
    assert.deepEqual(new Set(canonicalQuads.map(q => q.graph.value)),
      new Set(['model','semantic','views','provenance'].map(role => namespace+'graph/'+role)));
    assert.ok(canonicalQuads.every(q => q.object.termType !== 'Quad'));
    const canonicalTriples = new Set(quadLines(canonicalQuads.map(q => quad(q.subject,q.predicate,q.object))));
    for (const statement of quadLines(quads(seed))) {
      assert.ok(canonicalTriples.has(statement),`The canonical sample preserves ${statement}`);
    }
    for (const format of localFormats) {
      const name = 'format-sample'+format.extension;
      const fromGram = await openInModeller(gram,canonical,'format-seed.trig',format.id);
      assertFormatQuads(fromGram,format,canonicalQuads);
      await file(name,fromGram);
      assert.equal(await formatSelect.inputValue(),format.id,`${format.id} defaults after import`);
      const same = await downloadedFile(page,save);
      assert.equal(same.name,name);
      assert.equal(same.text,fromGram,`${format.id} same bytes from both applications`);
      await fileInput.waitFor();

      await work.getByRole('link',{name:'Inventory',exact:true}).click();
      await work.getByRole('link',{name:'Billing',exact:true}).click();
      const nameField = field(work,SKOS+'prefLabel');
      const english = await nameField.locator('textarea').evaluateAll(inputs => inputs.findIndex(input => input.value === 'Billing'));
      assert.notEqual(english,-1);
      const renamed = 'Billing in '+format.id;
      await nameField.locator('textarea').nth(english).fill(renamed);
      await nameField.getByRole('button',{name:'Apply',exact:true}).click();
      const edited = await downloadedFile(page,save);
      assert.equal(edited.name,name);
      const reopened = quads(await openInModeller(gram,edited.text,name));
      assertFormatQuads(edited.text,format,reopened);
      const stamp = q => [model,billing].includes(q.subject.value) && [DCT+'created',DCT+'modified'].includes(q.predicate.value);
      const stable = q => !stamp(q) && q.graph.value !== provenance && !isLabel(q,billing);
      assert.deepEqual(quadLines(reopened.filter(stable)),quadLines(canonicalQuads.filter(stable)),`${format.id} other RDF is unchanged`);
      assert.deepEqual(reopened.filter(q => isLabel(q,billing)).map(q => q.object.value),[renamed]);
      const reopenedProvenance = reopened.filter(q => q.graph.value === provenance);
      const preserved = new Set(quadLines(reopenedProvenance));
      const priorProvenance = canonicalQuads.filter(q => q.graph.value === provenance);
      assert.deepEqual(quadLines(priorProvenance).filter(statement => !preserved.has(statement)),
        quadLines(priorProvenance.filter(q => q.subject.value === billing && q.predicate.value === PROV+'wasGeneratedBy')),
        `${format.id} changes only the edited element's prior attribution`);
      assert.ok(reopenedProvenance.some(q => q.predicate.value === PROV+'wasAssociatedWith'
        && q.object.value.startsWith('https://app.linked.archi/workspace/')));
      await fileInput.waitFor();
    }
    for (const [format,extension] of [['json-ld','.json'],['rdf-xml','.xml'],['rdf-xml','.owl']]) {
      const fromGram = await openInModeller(gram,canonical,'format-seed.trig',format);
      const suggested = localFormats.find(item => item.id === format).extension;
      await file('format-alias'+extension,fromGram);
      assert.equal(await formatSelect.inputValue(),format,`${extension} defaults to ${format}`);
      assert.equal((await downloadedFile(page,save)).name,'format-alias'+suggested);
      await fileInput.waitFor();
    }
    console.log('ok    All six RDF formats retain the data and default save format through both applications');

    const evidence = namespace+'evidence';
    const nested = `${original}\n<${SHOP}web-shop> <${evidence}> <<( <${SHOP}web-shop> <${namespace}observed>\n`
      + `  <<( <${SHOP}web-shop> <${namespace}handoff> <${SHOP}payments> )>> )>> .\n`;
    const tripleSource = await openInModeller(gram,nested,'nested-shop.trig');
    const shop = quads(tripleSource);
    assert.equal(shop.length,quads(original).length + 1);
    assert.ok(shop.some(q => q.predicate.value === RDF+'reifies' && q.object.termType === 'Quad'));
    assert.ok(shop.some(q => q.predicate.value === evidence && q.object.termType === 'Quad' && q.object.object.termType === 'Quad'));
    for (const format of localFormats.filter(format => format.tripleTerms)) {
      const name = 'triple-terms'+format.extension;
      const encoded = await openInModeller(gram,tripleSource,'shop-original.trig',format.id);
      assertFormatQuads(encoded,format,shop);
      await file(name,encoded);
      assert.equal(await formatSelect.inputValue(),format.id);
      assert.equal((await downloadedFile(page,save)).text,encoded);
      assert.equal(await openInModeller(gram,encoded,name),tripleSource);
      await fileInput.waitFor();
    }
    await file('triple-terms.trig',tripleSource);
    await work.getByRole('link',{name:'Inventory',exact:true}).click();
    await work.getByRole('link',{name:'Web shop',exact:true}).click();
    const label = field(work,SKOS+'prefLabel');
    await label.locator('textarea').first().fill('Shop draft with triple terms');
    await label.getByRole('button',{name:'Apply',exact:true}).click();
    let downloads = 0;
    page.on('download',() => { downloads++; });
    await formatSelect.selectOption('json-ld');
    await save.click();
    await work.getByRole('alert').filter({hasText:/cannot preserve RDF (?:1\.2 )?triple terms/i}).waitFor();
    assert.equal(downloads,0,'JSON-LD refuses before download');
    assert.equal(await work.getByRole('button',{name:'Undo',exact:true}).isEnabled(),true,'JSON-LD retains the draft');
    await formatSelect.selectOption('trig');
    const kept = (await downloadedFile(page,save)).text;
    assertShopEdit(tripleSource,kept,{
      stamped:[SHOP+'web-shop'],
      added:[shopStatement(SHOP+'web-shop',SKOS+'prefLabel',literal('Shop draft with triple terms','en'))],
      removed:shop.filter(q => isLabel(q,SHOP+'web-shop')),
    });
    assert.equal(await openInModeller(gram,kept,'triple-term-draft.trig'),kept);
    console.log('ok    Turtle, TriG, N-Triples, N-Quads and RDF/XML preserve nested triple terms; JSON-LD refuses without discarding the draft');

    const directional = `${seed}\nsample:billing sample:evidence <<( sample:billing sample:observed "Facturation"@fr--ltr )>> .\n`;
    await openFile(work,'directional.ttl',directional);
    await work.getByRole('alert').filter({hasText:/directional language-tagged strings/i}).waitFor();
    await work.getByRole('heading',{name:'Shop draft with triple terms',exact:true}).waitFor();
    assert.equal((await downloadedFile(page,save)).text,kept,'The rejected import leaves the active RDF untouched');
    console.log('ok    Import refuses a directional literal inside a triple term and keeps the active RDF');
  } finally {
    await Promise.all([page.close(),gram.close()]);
  }
}

async function waitForDraft(page, onlyDraftText = '') {
  await page.waitForFunction(async text => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('linked-archi-workspace-drafts');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('drafts')) return false;
      const drafts = await new Promise((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return text ? drafts.length === 1 && drafts[0].text.includes(text) : drafts.length > 0;
    } finally {
      db.close();
    }
  }, onlyDraftText);
}

async function qualifySourceRecovery(url) {
  const page = await browser.newPage();
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => errors.push(error.message));
  const work = page.locator('la-workspace');
  const openSource = async sourceId => {
    await work.locator('.law-status').getByText('Acme online shop', { exact: false }).waitFor();
    await work.evaluate((element, savedSourceId) => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('The configured source did not become ready')), 15000);
      element.addEventListener('la-ready', () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      element.config = { ...element.config, source: { kind: 'local', sourceId: savedSourceId, assetMode: 'offline' } };
    }), sourceId);
  };
  try {
    await page.goto(url);
    await openSource('customer-a');
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('link', { name: 'Web shop', exact: true }).click();
    const name = field(work, SKOS+'prefLabel');
    const draftName = 'Draft from customer A';
    await name.locator('textarea').first().fill(draftName);
    await name.getByRole('button', { name: 'Apply', exact: true }).click();
    await waitForDraft(page, draftName);

    await page.reload();
    await openSource('customer-b');
    assert.equal(await work.getByRole('button', { name: 'Recover draft', exact: true }).count(), 0);
    await openSource('customer-a');
    await work.getByRole('button', { name: 'Recover draft', exact: true }).click();
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('link', { name: draftName, exact: true }).waitFor();
    console.log('ok    Identical RDF and asset pins recover drafts only in the original source');
  } finally {
    await page.close();
  }
}

function shopStatement(subject, predicate, object) {
  return quad(namedNode(subject), namedNode(predicate), object, namedNode(SHOP+'graph/semantic'));
}

function shopMultiplicities() {
  const link = SHOP + 'card-payment-serves-web-shop';
  return [
    shopStatement(link, AM4 + 'sourceMultiplicity', literal('0..1')),
    shopStatement(link, ARCH + 'targetMultiplicity', literal('*')),
  ];
}

function assertShopEdit(before, after, {added = [], removed = [], stamped = []}) {
  const timestampSubjects = new Set([SHOP+'model', ...stamped]);
  const content = text => new Set(quadLines(quads(text).filter(q => q.graph.value !== SHOP+'graph/provenance'
    && !(timestampSubjects.has(q.subject.value) && [DCT+'created', DCT+'modified'].includes(q.predicate.value)))));
  const oldLines = content(before);
  const newLines = content(after);
  assert.deepEqual([...newLines].filter(line => !oldLines.has(line)), quadLines(added), 'Added model statements');
  assert.deepEqual([...oldLines].filter(line => !newLines.has(line)), quadLines(removed), 'Removed model statements');
}

function assertChangeSet(before, changeSet, after) {
  const flatten = ({subject, predicate, object}) => quad(subject, predicate, object);
  const lines = new Set(quadLines(quads(before).map(flatten)));
  const changes = quads(changeSet);
  for (const line of quadLines(changes.filter(q => q.graph.value.endsWith('#removed')).map(flatten))) {
    assert.ok(lines.delete(line), 'Change set removes a statement from the base');
  }
  for (const line of quadLines(changes.filter(q => q.graph.value.endsWith('#added')).map(flatten))) {
    lines.add(line);
  }
  assert.deepEqual([...lines].sort(), quadLines(quads(after).map(flatten)), 'Change set reconstructs the saved RDF');
}

async function qualifyDrawingOrder(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const shop = SHOP + 'web-shop';
  const payments = SHOP + 'payments';
  const node = SHOP + 'node-web-shop';
  const view = SHOP + 'view-service-realization';
  const ordered = quad(namedNode(node), namedNode(VIS + 'zOrder'), literal('-1', namedNode(XSD + 'integer')), namedNode(SHOP + 'graph/views'));
  const work = page.locator('la-workspace');
  const save = work.getByRole('button', {name: 'Save RDF', exact: true});

  async function waitForPaintOrder(first, second) {
    await gram.waitForFunction(({first, second}) => {
      const ids = [...document.querySelectorAll('.la-diagram-host .djs-element.djs-shape')]
        .map(shape => shape.getAttribute('data-element-id'));
      return ids.includes(first) && ids.includes(second) && ids.indexOf(first) < ids.indexOf(second);
    }, {first, second});
  }

  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    await work.locator('.law-status').getByText('Acme online shop', {exact: false}).waitFor();
    assert.equal(await openInModeller(gram, original, 'order-before.trig'), original);
    const folder = SHOP + 'folder/review';
    const nested = await writeTrig([...quads(original),
      ...shopMultiplicities(),
      shopStatement(folder, RDF + 'type', namedNode(ARCH + 'Folder')),
      shopStatement(folder, 'https://schema.org/name', literal('Review', 'en')),
      shopStatement(folder, DCT + 'isPartOf', namedNode(SHOP + 'model')),
      shopStatement(shop, DCT + 'isPartOf', namedNode(folder)),
    ]);
    await openInModeller(gram, nested, 'folder-before.trig');
    const decorated = await gram.evaluate(({view, node, namespace}) => {
      const app = window.__LA_GRAM_APP__;
      const {store, viewManager} = app.components;
      store.batch(() => {
        viewManager.setAppearance(view, node, {fillColor: '#bce0de'});
        viewManager.updateLinkWaypoints(view, namespace + 'card-payment-serves-web-shop', [
          {x: 210, y: 112}, {x: 235, y: 157}, {x: 347, y: 157},
        ]);
        viewManager.addFigure(view, {kind: 'reference', view: namespace + 'view-who-is-who',
          bounds: {x: 590, y: 320, width: 150, height: 70}});
      });
      return app.saveModel('trig').text;
    }, {view, node, namespace: SHOP});
    const predicates = new Set(quads(decorated).map(q => q.predicate.value));
    for (const predicate of [VIS + 'style', VIS + 'points', VIS + 'referencesView', DCT + 'isPartOf']) {
      assert.ok(predicates.has(predicate), `The fixture includes ${predicate}`);
    }
    assert.ok(quads(decorated).some(q => q.subject.value === shop && q.predicate.value === DCT + 'isPartOf' && q.object.value === folder));
    await gram.evaluate(view => window.__LA_GRAM_APP__.session.openView(view), view);
    await waitForPaintOrder(payments, shop);
    await gram.evaluate(iri => window.__LA_GRAM_UI__.diagramCanvas.selectIris([iri]), shop);
    await gram.locator('canvas-toolbar button[data-action="order-menu"]').click();
    await gram.locator('canvas-toolbar .menu button[data-order="back"]').click();
    await waitForPaintOrder(shop, payments);
    const reordered = await gram.evaluate(() => window.__LA_GRAM_APP__.saveModel('trig').text);
    assertShopEdit(decorated, reordered, {added: [ordered], stamped: [shop, node, view]});

    await openFile(work, 'ordered.trig', reordered);
    await work.locator('input[type=file]:enabled').waitFor();
    await work.getByRole('link', {name: 'Diagrams', exact: true}).click();
    await work.getByRole('combobox', {name: 'View', exact: true}).selectOption(view);
    const preview = work.locator('la-gram-diagram-preview svg[part="canvas"]');
    await preview.waitFor();
    const readDrawing = svg => [...svg.querySelectorAll('.djs-element.djs-shape, .djs-element.djs-connection')].map(item => ({
      id: item.getAttribute('data-element-id'),
      position: item.getAttribute('transform'),
      lines: [...item.querySelectorAll('.la-connection, .la-connector')].map(line => ({
        route: line.getAttribute('points'),
        type: line.getAttribute('data-type-iri'),
        style: line.getAttribute('data-line-style'),
      })),
      colour: item.querySelector('.la-shape-body')?.getAttribute('fill'),
      labels: [...item.querySelectorAll('.la-shape-label, .la-figure text')].map(text => text.textContent),
      ends: [...item.querySelectorAll('.la-connection-multiplicity')].map(text => [text.getAttribute('data-end'), text.textContent]),
    }));
    const rendered = await preview.evaluate(readDrawing);
    assert.deepEqual(rendered, await gram.locator('.la-diagram-host .djs-container > svg').first().evaluate(readDrawing));
    assert.ok(rendered.some(shape => shape.id === shop && shape.colour === '#bce0de'));
    assert.ok(rendered.some(link => link.lines.some(line => line.route?.split(' ').length >= 3)));
    assert.ok(rendered.some(figure => figure.labels.includes('Who is who')));
    assert.deepEqual(rendered.flatMap(item => item.ends).sort(), [['source', '0..1'], ['target', '*']]);
    assert.equal(await work.getByRole('button', {name: 'Undo', exact: true}).isDisabled(), true);
    assert.equal(await downloaded(page, save), reordered);
    console.log('ok    Workspace draws the la-gram diagram with the same placement, notation, route, figure and drawing order, with unchanged RDF');
    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    await work.getByRole('link', {name: 'Web shop', exact: true}).click();
    const label = field(work, SKOS + 'prefLabel');
    const name = 'Reordered web shop';
    await label.locator('textarea').first().fill(name);
    await label.getByRole('button', {name: 'Apply', exact: true}).click();
    await work.getByRole('heading', {level: 1, name, exact: true}).waitFor();
    const edited = await downloaded(page, save);
    assertShopEdit(reordered, edited, {
      added: [shopStatement(shop, SKOS + 'prefLabel', literal(name, 'en'))],
      removed: quads(reordered).filter(q => isLabel(q, shop)),
      stamped: [shop],
    });
    assert.equal(await openInModeller(gram, edited, 'order-after-workspace-edit.trig'), edited);
    await gram.evaluate(view => window.__LA_GRAM_APP__.session.openView(view), view);
    await waitForPaintOrder(shop, payments);
    console.log('ok    Drawing order, styles, waypoints, view references and folder membership survive the fact-sheet edit and la-gram reopening');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyStagedEdit(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const shop = SHOP + 'web-shop';
  const view = SHOP + 'view-service-realization';
  const placement = SHOP + 'node-web-shop';
  const label = 'Storefront from the workspace draft';
  const box = `.djs-shape[data-element-id="${shop}"]`;
  const dialog = work.getByRole('dialog', { name: 'Edit in la-gram', exact: true });
  const child = dialog.frameLocator('iframe[title="la-gram editing session"]');
  const shape = child.locator(box);
  const visual = work.locator(`la-gram-diagram-preview ${box}`);
  const edit = work.getByRole('button', { name: 'Edit in la-gram', exact: true });
  const apply = dialog.getByRole('button', { name: 'Apply & close', exact: true });
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  const undo = work.getByRole('button', { name: 'Undo', exact: true });
  const redo = work.getByRole('button', { name: 'Redo', exact: true });
  async function dragShape() {
    await dialog.locator('iframe:not([inert])').waitFor();
    const canvas = await child.locator('.la-diagram-host').boundingBox();
    assert.ok(canvas);
    // An empty spot above la-gram's Linked.Archi mark, which lies over the diagram's bottom right (la-gram Req 15.16):
    // right-clicked, the mark's link opens the browser's own menu, not the canvas's.
    await page.mouse.click(canvas.x + canvas.width - 55, canvas.y + canvas.height - 60, { button: 'right' });
    await child.getByText('Zoom to fit', { exact: true }).click();
    await shape.hover();
    const box = await shape.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 44, y + 35, { steps: 8 });
    await page.mouse.up();
    return shape.getAttribute('transform');
  }
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const withEnds = await writeTrig([...quads(original), ...shopMultiplicities()]);
    await openFile(work, 'staged-before.trig', withEnds);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('link', { name: 'Web shop', exact: true }).click();
    const name = field(work, SKOS + 'prefLabel');
    await name.locator('textarea').first().fill(label);
    await name.getByRole('button', { name: 'Apply', exact: true }).click();
    await work.getByRole('heading', { level: 1, name: label, exact: true }).waitFor();
    await work.getByRole('link', { name: 'Diagrams', exact: true }).click();
    const chooser = work.getByRole('combobox', { name: 'View', exact: true });
    await chooser.selectOption(view);
    await visual.waitFor();
    const initial = await visual.getAttribute('transform');
    await edit.click();
    await shape.waitFor();
    await child.locator('.la-connection-multiplicity[data-end="source"]').getByText('0..1', { exact: true }).waitFor();
    await child.locator('.la-connection-multiplicity[data-end="target"]').getByText('*', { exact: true }).waitFor();
    assert.equal(await shape.getAttribute('transform'), initial);
    assert.match(await shape.textContent(), /Storefront/);
    assert.notEqual(await dragShape(), initial);
    await cancel.click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await visual.getAttribute('transform'), initial);
    assert.match(await visual.textContent(), /Storefront/);

    await edit.click();
    await shape.waitFor();
    const moved = await dragShape();
    assert.notEqual(moved, initial);
    await child.getByTitle('Undo (Ctrl+Z)', { exact: true }).click();
    assert.equal(await shape.getAttribute('transform'), initial);
    await child.getByTitle('Redo (Ctrl+Y)', { exact: true }).click();
    assert.equal(await shape.getAttribute('transform'), moved);
    await child.locator('app-toolbar [data-menu="file"]').click();
    const stagedRdf = await downloaded(page, child.getByRole('menuitem', { name: /Download session RDF/ }));
    await apply.click();
    await dialog.waitFor({ state: 'detached' });
    await visual.waitFor();
    assert.equal(await visual.getAttribute('transform'), moved);
    assert.match(await visual.textContent(), /Storefront/);
    await undo.click();
    await visual.waitFor();
    assert.equal(await visual.getAttribute('transform'), initial);
    assert.match(await visual.textContent(), /Storefront/);
    await redo.click();
    await visual.waitFor();
    assert.equal(await visual.getAttribute('transform'), moved);

    const saved = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assert.equal(saved, stagedRdf);
    const statements = quads(saved);
    assert.ok(statements.some(q => q.subject.value === placement && q.predicate.value === VIS + 'archElement' && q.object.value === shop));
    assert.ok(statements.some(q => q.subject.value === shop && q.predicate.value === SKOS + 'prefLabel' && q.object.value === label));
    assert.ok(statements.some(q => q.predicate.value === PROV + 'wasAssociatedWith'
      && q.object.value.startsWith('https://app.linked.archi/la-gram/')));
    assert.equal(await openInModeller(gram, saved, 'staged-after.trig'), saved);
    await gram.evaluate(iri => window.__LA_GRAM_APP__.session.openView(iri), view);
    const reopened = gram.locator(box);
    await reopened.waitFor();
    assert.equal(await reopened.getAttribute('transform'), moved);

    const catalogIri = SHOP + 'view-who-is-who';
    const contents = work.locator('.law-diagrams-contents');
    const customer = contents.getByRole('cell', { name: 'Customer', exact: true });
    await chooser.selectOption(catalogIri);
    await customer.waitFor();
    await edit.click();
    const catalog = child.locator('catalog-view:visible');
    await catalog.getByRole('row').filter({ hasText: 'Customer' })
      .getByRole('button', { name: 'Remove from catalog', exact: true }).click();
    await apply.click();
    await dialog.waitFor({ state: 'detached' });
    await customer.waitFor({ state: 'detached' });
    await undo.click();
    await customer.waitFor();
    console.log('ok    The staged la-gram workbench opens unsaved RDF, undoes and redoes, cancels safely and applies exact diagram and catalog edits');

    const manifestIri = 'https://meta.linked.archi/archimate4/metamodel#';
    const aliasLabel = 'Acme shop with manifest IRI';
    const aliasedModel = original.replace('am4mm:ArchiMate4', `<${manifestIri}>`).replace('Acme online shop', aliasLabel);
    await openFile(work, 'staged-manifest-iri.trig', aliasedModel);
    await work.locator('.law-status').getByText(aliasLabel).waitFor();
    await chooser.selectOption(view);
    await edit.click();
    await dialog.locator('iframe:not([inert])').waitFor();
    await apply.click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await undo.isDisabled(), true);
    const aliasedSave = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assert.ok(quads(aliasedSave).some(q => q.predicate.value === MODEL_CONFORMANCE && q.object.value === manifestIri));
    console.log('ok    A staged no-op uses the loaded metamodel and preserves the declared manifest IRI');

    const largeLabel = 'Acme shop with a large draft';
    const annotation = 'https://example.org/interoperability/batch-value';
    const valueCount = 160_000;
    const values = Array.from({ length: valueCount }, (_, index) => `"value ${index}"`).join(', ');
    const largeInput = original.replace('Acme online shop', largeLabel)
      + `\n<${SHOP}graph/semantic> { <${shop}> <${annotation}> ${values} . }\n`;
    await openFile(work, 'staged-large-draft.trig', largeInput);
    await work.locator('.law-status').getByText(largeLabel).waitFor({ timeout: 60000 });
    await chooser.selectOption(view);
    await edit.click();
    const ready = dialog.locator('iframe:not([inert])');
    const failed = dialog.getByRole('alert');
    await ready.or(failed).first().waitFor({ timeout: 60000 });
    assert.equal(await failed.count(), 0, (await failed.allTextContents()).join('\n'));
    await shape.waitFor();
    await apply.click();
    await dialog.waitFor({ state: 'detached', timeout: 60000 });
    assert.equal(await undo.isDisabled(), true);
    const savedLarge = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assert.equal(quads(savedLarge).filter(q => q.predicate.value === annotation).length, valueCount);
    console.log('ok    A large staged draft opens and applies a no-op with all 160,000 extra RDF statements');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyCapabilityReport(workspaceUrl, modellerUrl) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const question = 'What realizes each capability?';
  const picker = work.getByRole('combobox', { name: 'Model question', exact: true });
  const landscape = work.getByRole('region', { name: question, exact: true });
  const service = name => landscape.locator('.cap-card').filter({ hasText: 'Order intake' })
    .getByRole('link', { name, exact: true });
  const save = work.getByRole('button', { name: 'Save RDF', exact: true });
  async function runReport() {
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    await picker.selectOption({ label: question });
    await work.getByRole('button', { name: 'Run report', exact: true }).click();
  }
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const fixture = await readFile(new URL('../tests/fixtures/capability-report.ttl', import.meta.url), 'utf8');
    const canonical = await openInModeller(gram, fixture, 'capability-report.ttl');
    await openFile(work, 'capability-report.trig', canonical);
    await work.locator('.law-status').getByText('Acme capabilities').waitFor();

    await runReport();
    await service('Order service').press('Enter');
    await work.getByRole('heading', { level: 1, name: 'Order service', exact: true }).waitFor();
    const name = field(work, SKOS + 'prefLabel');
    const english = await name.locator('textarea').evaluateAll(inputs => inputs.findIndex(input => input.value === 'Order service'));
    assert.notEqual(english, -1);
    await name.locator('textarea').nth(english).fill('Order service from the draft');
    await name.getByRole('button', { name: 'Apply', exact: true }).click();
    await work.getByRole('heading', { level: 1, name: 'Order service from the draft', exact: true }).waitFor();
    await runReport();
    await service('Order service from the draft').waitFor();

    await work.getByRole('button', { name: 'Undo', exact: true }).click();
    await landscape.waitFor({ state: 'detached' });
    await runReport();
    await service('Order service').waitFor();
    const saved = await downloaded(page, save);
    assert.equal(saved, canonical);
    assert.equal(await openInModeller(gram, saved, 'capability-report-after.trig'), canonical);

    const legacy = fixture.replace('Acme capabilities', 'Acme capabilities (3.2)')
      .replace('archimate4/onto#', 'archimate3/onto#')
      .replace('archimate4/metamodel#ArchiMate4', 'archimate3/metamodel#ArchiMate3.2')
      .replace('am:Service', 'am:ApplicationService');
    await openFile(work, 'capability-report-32.ttl', legacy);
    await work.locator('.law-status').getByText('Acme capabilities (3.2)').waitFor();
    await runReport();
    assert.equal(await picker.inputValue(), 'https://meta.linked.archi/archimate3/questions#capability-realisation');
    await service('Order service').waitFor();
    console.log('ok    Authored capability reports read the current 4.0 and 3.2 RDF, follow draft edits and preserve exact la-gram file handoff');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyDependencyMatrix(workspaceUrl, modellerUrl) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const question = 'Which applications depend on which?';
  const picker = work.getByRole('combobox', { name: 'Model question', exact: true });
  const matrix = work.getByRole('table', { name: 'Application dependency matrix', exact: true });
  const provider = 'Order processing';
  const consumer = 'Online shop';
  async function run(queryIri) {
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    await picker.selectOption(queryIri);
    await work.getByRole('button', { name: 'Run report', exact: true }).click();
    await matrix.waitFor();
  }
  async function cell(from, to) {
    return matrix.evaluate((table, { from, to }) => {
      const column = [...table.tHead.rows[0].cells].findIndex(header => header.textContent.trim() === to);
      const row = [...table.tBodies[0].rows].find(entry => entry.cells[0].textContent.trim() === from);
      if (column < 1 || !row) throw new Error('Matrix axis does not contain ' + from + ' → ' + to);
      let end = 0;
      const entry = [...row.cells].find(item => (end += item.colSpan) > column);
      return {
        empty: entry.getAttribute('aria-label'),
        paths: [...entry.querySelectorAll('li')].map(item => item.textContent.trim().replace(/\s+/g, ' ')).sort(),
      };
    }, { from, to });
  }
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const fixture = await readFile(new URL('../tests/fixtures/dependency-matrix.ttl', import.meta.url), 'utf8');
    const legacy = fixture.replace('Acme application dependencies', 'Acme application dependencies (3.2)')
      .replace('archimate4/onto#', 'archimate3/onto#')
      .replace('archimate4/metamodel#ArchiMate4', 'archimate3/metamodel#ArchiMate3.2')
      .replaceAll('am:Service', 'am:ApplicationService');
    for (const [file, text, questionNamespace, modelLabel] of [
      ['dependency-matrix', fixture, 'archimate4', 'Acme application dependencies'],
      ['dependency-matrix-32', legacy, 'archimate3', 'Acme application dependencies (3.2)'],
    ]) {
      const canonical = await openInModeller(gram, text, file + '.ttl');
      await openFile(work, file + '.trig', canonical);
      await work.locator('.law-status').getByText(modelLabel).waitFor();
      const questionIri = `https://meta.linked.archi/${questionNamespace}/questions#application-dependencies`;
      await run(questionIri);
      const choices = await picker.locator('option').filter({ hasText: question }).allTextContents();
      const pins = quads(canonical).filter(q => q.predicate.value === MODEL_CONFORMANCE);
      if (pins.length > 1) {
        assert.equal(choices.length, 2);
        assert.ok(choices.some(label => label.includes('ArchiMate 3.2')));
        assert.ok(choices.some(label => label.includes('ArchiMate 4.0')));
      }
      assert.deepEqual(await cell(provider, consumer), {
        empty: null,
        paths: ['Flow', 'realises a service serving via Order service', 'realises a service serving via Tracking service'],
      });
      assert.deepEqual(await cell(consumer, provider), { empty: 'No dependency in this answer', paths: [] });

      await work.getByRole('button', { name: 'Show as a table', exact: true }).click();
      const cells = await work.getByRole('table').locator('tr').evaluateAll(rows =>
        rows.map(row => [...row.cells].map(entry => entry.textContent.trim())));
      assert.ok(cells.length > 1);
      const exported = await downloaded(page, work.getByRole('button', { name: 'Download CSV', exact: true }));
      assert.equal(exported, cells.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n'));
      await work.getByRole('button', { name: 'Show dependency matrix', exact: true }).click();
      await matrix.waitFor();
      if (questionNamespace === 'archimate4') {
        await matrix.getByRole('link', { name: 'Order service', exact: true }).press('Enter');
        await work.getByRole('heading', { level: 1, name: 'Order service', exact: true }).waitFor();
        const name = field(work, SKOS + 'prefLabel');
        const english = await name.locator('textarea').evaluateAll(inputs => inputs.findIndex(input => input.value === 'Order service'));
        assert.notEqual(english, -1);
        await name.locator('textarea').nth(english).fill('Order service in the draft');
        await name.getByRole('button', { name: 'Apply', exact: true }).click();
        await work.getByRole('heading', { level: 1, name: 'Order service in the draft', exact: true }).waitFor();
        await run(questionIri);
        await matrix.getByRole('link', { name: 'Order service in the draft', exact: true }).waitFor();
        await work.getByRole('button', { name: 'Undo', exact: true }).click();
        await matrix.waitFor({ state: 'detached' });
        await run(questionIri);
        await matrix.getByRole('link', { name: 'Order service', exact: true }).waitFor();
      }
      const saved = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
      assert.equal(saved, canonical);
      assert.equal(await openInModeller(gram, saved, file + '-after.trig'), canonical);
    }
    console.log('ok    The authored 4.0 and 3.2 dependency matrices preserve provider direction, services, CSV, draft labels and exact RDF');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyInterfaceFlow(workspaceUrl, modellerUrl, original) {
  const fixture = await readFile(new URL('../tests/fixtures/interface-flow.ttl', import.meta.url), 'utf8');
  const legacy = fixture.replace('Acme interface flows', 'Acme interface flows (3.2)')
    .replaceAll('archimate4/', 'archimate3/').replace('metamodel#ArchiMate4', 'metamodel#ArchiMate3.2');
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const table = work.getByRole('table', { name: 'Interface flow', exact: true });
  const answer = work.locator('.law-report-result .law-table');
  const questionLabel = 'Quels flux impliquent des interfaces applicatives ?';
  const save = work.getByRole('button', { name: 'Save RDF', exact: true });
  const root = 'https://example.org/acme/interface-flow/';
  const rowsIn = selector => selector.locator('tbody tr').evaluateAll(rows =>
    rows.map(row => [...row.cells].map(cell => cell.textContent.trim().replace(/\s*→$/, ''))));
  async function run(questionIri) {
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    await work.getByLabel('Model question', { exact: true }).selectOption(questionIri);
    await work.getByRole('button', { name: 'Run report', exact: true }).click();
  }
  try {
    for (const [app, url] of [[page, workspaceUrl], [gram, modellerUrl]]) {
      app.on('pageerror', error => errors.push(error.message));
      await app.goto(url);
    }
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    await work.evaluate(element => {
      element.config = { ...element.config, source: { kind: 'local', assetMode: 'offline' }, locale: 'fr' };
    });
    const iri4 = 'https://meta.linked.archi/archimate4/questions#interface-flows';
    await openFile(work, 'shop.trig', original.replace('"Acme online shop"@en', '"Shop without interface flows"@en'));
    await work.locator('.law-status').getByText('Shop without interface flows', { exact: false }).waitFor();
    await run(iri4);
    await work.getByText('No interface flows were returned for this model.', { exact: true }).waitFor();

    for (const [namespace, model, text] of [
      ['archimate4', 'Acme interface flows', fixture],
      ['archimate3', 'Acme interface flows (3.2)', legacy],
    ]) {
      const name = namespace + '-interface-flow';
      const questionIri = 'https://meta.linked.archi/' + namespace + '/questions#interface-flows';
      const canonical = await openInModeller(gram, text, name + '.ttl');
      const fromModeller = await gram.evaluate(iri => {
        const editor = window.__LA_GRAM_UI__.sparqlEditor;
        const question = editor.questionSource().find(item => item.iri === iri);
        if (!question) throw new Error('The modeller did not load the authored question.');
        const answer = editor.ask(question);
        if (answer?.type !== 'bindings') throw new Error('Expected the modeller to return interface flow rows.');
        return answer.results.map(row => Object.fromEntries(Object.entries(row).map(([key, term]) => [key, term.value])));
      }, questionIri);
      await openFile(work, name + '.trig', canonical);
      await work.locator('.law-status').getByText(model + ' · Local file', { exact: true }).waitFor();
      await run(questionIri);
      await work.getByRole('heading', { name: questionLabel, exact: true }).waitFor();
      await table.waitFor();
      assert.equal(await table.evaluate(node => getComputedStyle(node).borderCollapse), 'collapse');
      assert.deepEqual(await rowsIn(table), [
        ['Expédition', 'Flow', 'API de commandes'],
        ['API de commandes', 'Annulation de commande', 'Expédition'],
        ['API de commandes', 'Création de commande', 'Expédition'],
      ]);
      assert.equal(await table.getByText('→', { exact: true }).count(), 3);
      if (namespace === 'archimate4') {
        const image = await checkReportImages(page, work, 'interface-flow');
        assert.ok(image.labels.includes('API de commandes'));
        assert.ok(image.labels.includes('Expédition'));
        assert.ok(image.labels.includes('→'));
        assert.equal(image.evidence.question, questionIri);
      }
      await work.getByRole('button', { name: 'Show as a table', exact: true }).click();
      await answer.waitFor();
      const headers = await answer.getByRole('columnheader').allTextContents();
      const rawRows = await rowsIn(answer);
      assert.deepEqual(rawRows, fromModeller.map(row => headers.map(column => row[column] ?? '')));
      assert.ok(rawRows.some(row => row.includes(root + 'create-order')));
      const csv = await downloaded(page, work.getByRole('button', { name: 'Download CSV', exact: true }));
      assert.equal(csv, [headers, ...rawRows].map(row =>
        row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n'));
      await work.getByRole('button', { name: 'Show interface flow', exact: true }).click();
      await table.waitFor();
      if (namespace === 'archimate4') {
        await table.getByRole('link', { name: 'API de commandes', exact: true }).first().press('Enter');
        await work.getByRole('heading', { name: 'API de commandes', level: 1, exact: true }).waitFor();
        const nameField = field(work, SKOS + 'prefLabel');
        const fr = await nameField.locator('textarea').evaluateAll(inputs => inputs.findIndex(input => input.value === 'API de commandes'));
        assert.ok(fr >= 0);
        await nameField.locator('textarea').nth(fr).fill('API de commandes du brouillon');
        await nameField.getByRole('button', { name: 'Apply', exact: true }).click();
        await run(questionIri);
        await table.getByRole('link', { name: 'API de commandes du brouillon', exact: true }).first().waitFor();
        await work.getByRole('button', { name: 'Undo', exact: true }).click();
        await table.waitFor({ state: 'detached' });
        await run(questionIri);
        await table.getByRole('link', { name: 'API de commandes', exact: true }).first().waitFor();
      }
      const saved = await downloaded(page, save);
      assert.equal(saved, canonical);
      assert.equal(await openInModeller(gram, saved, name + '-after.trig'), canonical);
    }

    const capped = fixture.replace('Acme interface flows', 'Capped interface flows') + Array.from({ length: 200 }, (_, index) => `
m:orders-api am:qualifiedFlow m:flow-${index} .
m:flow-${index} a am:Flow ; arch:inModel m:model ; arch:source m:orders-api ; arch:target m:dispatch ;
  rdf:reifies <<(m:orders-api am:flowsTo m:dispatch)>> .`).join('\n');
    await openFile(work, 'capped-flows.ttl', capped);
    await work.locator('.law-status').getByText('Capped interface flows', { exact: false }).waitFor();
    await run(iri4);
    await work.getByText('The report may be incomplete. The question reached the 200-row limit.', { exact: true }).waitFor();
    await table.waitFor();
    assert.equal(await table.locator('tbody tr').count(), 200);
    const image = await checkReportSvg(page, work, 'interface-flow');
    assert.deepEqual(image.evidence.notes, ['The report may be incomplete. The question reached the 200-row limit.']);
    console.log('ok    ArchiMate 4.0 and 3.2 interface flows match la-gram, preserve direction, parallel identities, exact RDF and capped results');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyDataQuality(workspaceUrl, modellerUrl, original, legacy) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const table = work.getByRole('table', { name: 'Validation findings', exact: true });
  const run = work.getByRole('button', { name: 'Run validation', exact: true });
  const save = work.getByRole('button', { name: 'Save RDF', exact: true });
  const severityLevels = ['Violation', 'Warning', 'Info'];
  const pending = work.getByText('Run validation to see findings for the current draft.', { exact: true });
  const counts = work.getByRole('list', { name: 'Findings by severity', exact: true }).getByRole('listitem');
  const clean = work.getByText('No findings for the loaded shapes.', { exact: true });
  async function openReport() {
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    const button = work.getByRole('button', { name: 'Data quality', exact: true });
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
  }
  function key({ severity, message, shape, focus }) {
    return JSON.stringify([
      severity,
      message.replace(/\(required by [\da-f]+\)\.$/i, '(required by an anonymous shape).'),
      /^[a-z][a-z0-9+.-]*:/i.test(shape) ? shape : '',
      focus,
    ]);
  }
  async function compare(expected) {
    await counts.first().waitFor();
    assert.deepEqual(await counts.allTextContents(),
      severityLevels.map(level => level + ' ' + expected.filter(finding => finding.severity === level).length));
    if (!expected.length) {
      await clean.waitFor();
      assert.equal(await table.count(), 0);
      return;
    }
    await table.waitFor();
    const entries = await table.locator('tbody tr').evaluateAll(rows => rows.map(row => {
      const [severity, , message, shape, focus] = [...row.cells].map(cell => cell.textContent.trim());
      return { severity, focus, message, shape };
    }));
    assert.deepEqual(entries.map(key).sort(), expected.map(key).sort());
  }
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const shopLabel = 'Shop data quality';
    const emptyLabel = 'Empty data quality model';
    const emptyModel = await writeTrig(quads(original)
      .filter(q => q.graph.value === SHOP + 'graph/model' || q.subject.value === SHOP + 'view-service-realization')
      .map(q => q.subject.value === SHOP + 'model' && q.predicate.value === SKOS + 'prefLabel'
        ? quad(q.subject, q.predicate, literal(emptyLabel, 'en'), q.graph)
        : q));
    for (const [name, label, input] of [
      ['quality-40.trig', shopLabel, original.replace('"Acme online shop"@en', '"' + shopLabel + '"@en')],
      ['quality-32.ttl', 'Acme orders (ArchiMate 3.2)', legacy],
      ['quality-clean.trig', emptyLabel, emptyModel],
    ]) {
      const canonical = await openInModeller(gram, input, name);
      const expected = await modellerFindings(gram);
      if (label === emptyLabel) assert.deepEqual(expected, []);
      await openFile(work, 'data-quality.trig', canonical);
      await work.locator('.law-status').getByText(label + ' · Local file', { exact: true }).waitFor();
      await openReport();
      await compare(expected);
      if (label === shopLabel) {
        await work.getByRole('link', { name: 'Inventory', exact: true }).click();
        await work.getByRole('link', { name: 'Web shop', exact: true }).click();
        const nameField = field(work, SKOS + 'prefLabel');
        await nameField.getByRole('button', { name: 'Remove', exact: true }).click();
        await nameField.getByRole('button', { name: 'Apply', exact: true }).click();
        await openReport();
        await table.getByRole('cell', { name: 'Violation', exact: true }).waitFor();
        await work.getByRole('button', { name: 'Undo', exact: true }).click();
        await pending.waitFor();
        assert.equal(await table.count(), 0);
        await run.click();
        await compare(expected);
      } else if (name === 'quality-32.ttl') {
        const viewFinding = table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Order realization', exact: true }) });
        await viewFinding.getByRole('cell', { name: 'https://example.org/acme/orders/order-view', exact: true }).waitFor();
        assert.equal(await viewFinding.getByRole('link').count(), 0);
      }
      const saved = await downloaded(page, save);
      assert.equal(saved, canonical);
      assert.equal(await openInModeller(gram, saved, 'quality-after.trig'), canonical);
    }
    console.log('ok    Local data quality matches the la-gram SHACL results for declared 4.0 and 3.2, follows Undo and preserves exact RDF');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyInventoryBulkEdit(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const shop = SHOP + 'web-shop';
  const payments = SHOP + 'payments';
  const definition = SKOS + 'definition';
  const english = shopStatement(payments, definition, literal('Process card payments', 'en'));
  const french = shopStatement(payments, definition, literal('Traiter les paiements', 'fr'));
  const order = quad(namedNode(SHOP + 'node-web-shop'), namedNode(VIS + 'zOrder'),
    literal('-1', namedNode(XSD + 'integer')), namedNode(SHOP + 'graph/views'));
  const input = `${original}\nmg:semantic { m:payments skos:definition "${english.object.value}"@en, "${french.object.value}"@fr. }
    mg:views { m:node-web-shop arch-vis:zOrder -1. }`;
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const baseline = await openInModeller(gram, input, 'bulk-original.trig');
    await openFile(work, 'bulk-original.trig', baseline);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('button', { name: 'Select rows', exact: true }).click();
    await work.getByRole('checkbox', { name: 'Select Payments', exact: true }).check();
    await work.getByRole('checkbox', { name: 'Select Web shop', exact: true }).check();
    await work.getByRole('button', { name: 'Bulk edit…', exact: true }).click();
    const dialog = work.getByRole('dialog', { name: 'Bulk edit', exact: true });
    assert.equal(await dialog.getByRole('combobox', { name: 'Operation', exact: true }).count(), 0,
      'The bundled metamodel offers only the ordinary bulk property edit');
    const value = 'Processes orders for the online shop';
    await dialog.getByRole('combobox', { name: 'Property', exact: true }).selectOption(definition);
    await dialog.getByRole('textbox', { name: 'Definition', exact: true }).fill(value);
    await dialog.getByRole('textbox', { name: 'Language', exact: true }).fill('en');
    await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();
    await dialog.getByRole('table').waitFor();
    await dialog.getByRole('button', { name: 'Apply changes', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });

    const edited = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assertShopEdit(baseline, edited, {
      added: [payments, shop].map(iri => shopStatement(iri, definition, literal(value, 'en'))),
      removed: [english],
      stamped: [payments, shop],
    });
    const saved = quads(edited);
    for (const statement of [french, order]) assert.ok(saved.some(q => q.equals(statement)));
    const stamped = saved.filter(q => [payments, shop].includes(q.subject.value) && q.predicate.value === PROV + 'wasGeneratedBy');
    assert.equal(stamped.length, 2);
    assert.equal(stamped[0].object.value, stamped[1].object.value, 'Both edited rows are stamped by the same activity');
    assert.ok(saved.some(q => q.subject.equals(stamped[0].object) && q.predicate.value === PROV + 'wasAssociatedWith'
      && q.object.value.startsWith('https://app.linked.archi/workspace/')));
    assert.equal(await openInModeller(gram, edited, 'bulk-edited.trig'), edited);
    console.log('ok    A bulk inventory edit preserves translations and z-order and reopens byte-for-byte in la-gram');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifySpreadsheetImport(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const payments = SHOP + 'payments';
  const shop = SHOP + 'web-shop';
  const definition = SKOS + 'definition';
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const input = original + '\nmg:semantic { m:payments skos:definition "Process cards"@en, "Traiter les cartes"@fr . }';
    const baseline = await openInModeller(gram, input, 'spreadsheet-original.trig');
    const baselineFindings = await modellerFindings(gram);
    await openFile(work, 'spreadsheet-original.trig', baseline);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('button', { name: 'Spreadsheet', exact: true }).click();
    await work.getByRole('button', { name: 'Import…', exact: true }).click();
    const dialog = work.getByRole('dialog', { name: 'Import spreadsheet', exact: true });
    const newPayments = 'Process card payments, then confirm';
    const newShop = 'Online ordering for customers';
    const csv = ['IRI,Definition', payments + ',"' + newPayments + '"', shop + ',' + newShop].join('\r\n');
    await dialog.getByLabel('Spreadsheet file', { exact: true }).setInputFiles({
      name: 'updates.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
    });
    await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();
    await dialog.getByText('2 field changes to review', { exact: true }).waitFor();
    await dialog.getByText('No new validation findings.', { exact: true }).waitFor();
    assert.equal(await work.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true);
    await dialog.getByRole('button', { name: 'Apply changes', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await work.getByRole('link', { name: /^Review\b/ }).click();
    const changeSet = await downloaded(page, work.getByRole('button', { name: 'Download change set', exact: true }));
    const save = work.getByRole('button', { name: 'Save RDF', exact: true });
    const result = await downloaded(page, save);
    assertShopEdit(baseline, result, {
      added: [shopStatement(payments, definition, literal(newPayments, 'en')),
        shopStatement(shop, definition, literal(newShop, 'en'))],
      removed: [shopStatement(payments, definition, literal('Process cards', 'en'))],
      stamped: [payments, shop],
    });
    assertChangeSet(baseline, changeSet, result);
    const statements = quads(result);
    const attributed = statements.filter(q => [payments, shop].includes(q.subject.value)
      && q.predicate.value === PROV + 'wasGeneratedBy');
    assert.equal(attributed.length, 2);
    assert.equal(attributed[0].object.value, attributed[1].object.value);
    assert.ok(statements.some(q => q.subject.equals(attributed[0].object)
      && q.predicate.value === PROV + 'wasAssociatedWith' && q.object.value.startsWith('https://app.linked.archi/workspace/')));
    const savedByModeller = await openInModeller(gram, result, 'spreadsheet-edited.trig');
    assert.equal(savedByModeller, result);
    const byValue = findings => findings.map(finding => JSON.stringify(finding)).sort();
    assert.deepEqual(byValue(await modellerFindings(gram)), byValue(baselineFindings));
    await openFile(work, 'spreadsheet-returned.trig', savedByModeller);
    await work.locator('input[type=file]:enabled').waitFor();
    assert.equal(await downloaded(page, save), result);
    console.log('ok    Reviewed CSV changes preserve translations, provenance and other RDF through both editors');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyInventoryCatalog(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const label = 'Application inventory snapshot';
  const members = ['payments', 'web-shop'].map(name => SHOP + name);
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    assert.equal(await openInModeller(gram, original, 'catalog-baseline.trig'), original);
    const baselineFindings = await modellerFindings(gram);

    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    const facets = work.getByRole('complementary', { name: 'Inventory filters' });
    await facets.locator(`input[type="checkbox"][value="${AM4}ApplicationComponent"]`).check();
    await work.getByText('2 of 10 results', { exact: true }).waitFor();
    await work.getByRole('button', { name: 'Saved views', exact: true }).click();
    const views = work.getByRole('region', { name: 'Saved views', exact: true });
    await views.getByRole('textbox', { name: 'View name', exact: true }).fill(label);
    await views.getByRole('button', { name: 'Save as catalog', exact: true }).click();
    await views.getByText(`Added ${label} to the draft.`, { exact: true }).waitFor();

    const save = work.getByRole('button', { name: 'Save RDF', exact: true });
    const exported = await downloaded(page, save);
    const saved = quads(exported);
    const viewNames = saved.filter(q => q.predicate.value === SKOS + 'prefLabel' && q.object.value === label);
    assert.equal(viewNames.length, 1);
    const viewIri = viewNames[0].subject.value;
    assertShopEdit(original, exported, {
      added: [
        shopStatement(viewIri, RDF + 'type', namedNode(ARCH + 'View')),
        shopStatement(viewIri, RDF + 'type', namedNode(ARCH + 'Catalog')),
        shopStatement(viewIri, ARCH + 'inModel', namedNode(SHOP + 'model')),
        shopStatement(viewIri, SKOS + 'prefLabel', literal(label, 'en')),
        ...members.map(iri => shopStatement(iri, ARCH + 'inView', namedNode(viewIri))),
      ],
      stamped: [viewIri, ...members],
    });
    const stamps = saved.filter(q => q.predicate.value === PROV + 'wasGeneratedBy');
    assert.deepEqual(stamps.map(q => q.subject.value).sort(), [SHOP + 'model', viewIri, ...members].sort());
    const activities = [...new Set(stamps.map(q => q.object.value))];
    assert.equal(activities.length, 1);
    assert.ok(saved.some(q => q.subject.value === activities[0] && q.predicate.value === PROV + 'wasAssociatedWith'
      && q.object.value.startsWith('https://app.linked.archi/workspace/')));

    assert.equal(await openInModeller(gram, exported, 'catalog-snapshot.trig'), exported);
    await gram.evaluate(iri => window.__LA_GRAM_APP__.session.openView(iri), viewIri);
    const catalog = gram.locator('catalog-view:visible');
    await catalog.locator('tbody tr').first().waitFor();
    assert.deepEqual((await catalog.locator('tbody tr td:first-child').allTextContents()).map(value => value.trim()).sort(),
      ['Payments', 'Web shop']);
    const findings = await modellerFindings(gram);
    const catalogFindings = findings.filter(finding => finding.focus === viewIri);
    assert.equal(catalogFindings.length, 1);
    assert.equal(catalogFindings[0].path, ARCH + 'viewConformsToViewpoint');
    assert.equal(catalogFindings[0].severity, 'Warning');
    const byValue = list => list.map(finding => JSON.stringify(finding)).sort();
    assert.deepEqual(byValue(findings.filter(finding => finding.focus !== viewIri)), byValue(baselineFindings));
    console.log('ok    Filtered inventory becomes an RDF catalog with exact membership and reopens byte for byte in la-gram');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyViewCreation(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const payments = SHOP + 'payments';
  const service = SHOP + 'card-payment';
  const relationship = SHOP + 'payments-realizes-card-payment';
  const diagramLabel = 'Selected card payment service';
  const matrixLabel = 'Application components';
  const viewpoint = 'https://meta.linked.archi/archimate4/viewpoints#ServiceRealizationViewpoint';
  const save = work.getByRole('button', { name: 'Save RDF', exact: true });
  const view = work.getByRole('combobox', { name: 'View', exact: true });
  const selectedView = async label => {
    const option = view.getByRole('option', { name: label, exact: true });
    const iri = await option.getAttribute('value');
    assert.match(iri, /\/view\/[\da-f-]+$/);
    assert.equal(await view.inputValue(), iri);
    return iri;
  };
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    await openFile(work, 'views-original.trig', original);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('button', { name: 'Select rows', exact: true }).click();
    await work.getByRole('checkbox', { name: 'Select Card payment', exact: true }).check();
    await work.getByRole('checkbox', { name: 'Select Payments', exact: true }).check();
    await work.getByRole('button', { name: 'Create view…', exact: true }).click();
    const dialog = work.getByRole('dialog', { name: 'Create view', exact: true });
    await dialog.getByText('Elements 2 · Relationships 1', { exact: true }).waitFor();
    await dialog.getByRole('textbox', { name: 'View name', exact: true }).fill(diagramLabel);
    await dialog.getByRole('combobox', { name: 'Viewpoint', exact: true }).selectOption(viewpoint);
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    const diagram = await selectedView(diagramLabel);
    assert.equal(await work.getByRole('table').getByRole('row').count(), 4);

    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    const runApplicationsReport = async () => {
      await work.getByRole('combobox', { name: 'Model question', exact: true })
        .selectOption({ label: 'Which elements are of this type?' });
      await work.getByRole('combobox', { name: /^An element type/ }).selectOption(AM4 + 'ApplicationComponent');
      await work.getByRole('button', { name: 'Run report', exact: true }).click();
    };
    await runApplicationsReport();
    const table = work.getByRole('table');
    const paymentLink = table.getByRole('link', { name: payments, exact: true });
    await paymentLink.waitFor();
    const cells = await table.locator('tr').evaluateAll(rows =>
      rows.map(row => [...row.cells].map(cell => cell.textContent.trim())));
    const csv = await downloaded(page, work.getByRole('button', { name: 'Download CSV', exact: true }));
    assert.equal(csv, cells.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n'));
    assert.ok(csv.includes('"' + SHOP + 'web-shop"'));
    await paymentLink.press('Enter');
    await work.getByRole('heading', { level: 1, name: 'Payments', exact: true }).waitFor();
    console.log('ok    A local report exports the visible result rows as CSV and links to the matching fact sheet');
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    await runApplicationsReport();
    await work.getByRole('button', { name: 'Render as new view', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'View name', exact: true }).fill(matrixLabel);
    await dialog.getByRole('combobox', { name: 'View type', exact: true }).selectOption('Matrix');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    const matrix = await selectedView(matrixLabel);
    await work.getByRole('button', { name: 'Edit in la-gram', exact: true }).click();
    const editing = work.getByRole('dialog', { name: 'Edit in la-gram', exact: true });
    await editing.locator('iframe:not([inert])').waitFor();
    const matrixEditor = editing.frameLocator('iframe').locator('matrix-view:visible');
    await matrixEditor.getByRole('combobox', { name: 'Add the elements of a type', exact: true })
      .selectOption(AM4 + 'BusinessActor');
    await editing.getByRole('button', { name: 'Apply & close', exact: true }).click();
    await editing.waitFor({ state: 'detached' });
    await work.getByRole('cell', { name: 'Customer', exact: true }).waitFor();
    const edited = await downloaded(page, save);

    const saved = quads(edited);
    const membersOf = iri => saved.filter(q => q.predicate.value === ARCH + 'inView' && q.object.value === iri)
      .map(q => q.subject.value).sort();
    assert.deepEqual(membersOf(diagram), [payments, service, relationship].sort());
    assert.deepEqual(membersOf(matrix), [payments, SHOP + 'web-shop', SHOP + 'customer', SHOP + 'shop-team'].sort());
    assert.ok(saved.some(q => q.subject.value === matrix && q.predicate.value === RDF + 'type' && q.object.value === ARCH + 'Matrix'));
    assert.ok(saved.some(q => q.subject.value === diagram && q.predicate.value === ARCH + 'viewConformsToViewpoint'
      && q.object.value === viewpoint));
    const nodeIris = saved.filter(q => q.predicate.value === VIS + 'view' && q.object.value === diagram)
      .map(q => q.subject.value);
    const placements = saved.filter(q => nodeIris.includes(q.subject.value) && q.predicate.value === VIS + 'archElement');
    assert.deepEqual(placements.map(q => q.object.value).sort(), [service, payments].sort());
    const links = saved.filter(q => nodeIris.includes(q.subject.value) && q.predicate.value === VIS + 'archRelationship');
    assert.deepEqual(links.map(q => q.object.value), [relationship]);

    assert.equal(await openInModeller(gram, edited, 'views-from-results.trig'), edited);
    await gram.evaluate(iri => window.__LA_GRAM_APP__.session.openView(iri), diagram);
    for (const node of placements) {
      await gram.locator('.djs-shape[data-element-id="' + node.object.value + '"]').waitFor();
    }
    // la-gram outlines a line along itself, so a straight line between two shapes side by side has no height, and
    // Playwright reads an element with an empty box as hidden. Drawn here means shown and of some length.
    await gram.waitForFunction(iri => {
      const group = document.querySelector('.djs-connection[data-element-id="' + iri + '"]');
      if (!group) return false;
      const style = getComputedStyle(group);
      const box = group.getBoundingClientRect();
      return style.display !== 'none' && style.visibility === 'visible' && box.width + box.height > 0;
    }, relationship);
    await gram.evaluate(iri => window.__LA_GRAM_APP__.session.openView(iri), matrix);
    await gram.locator('matrix-view:visible').waitFor();
    assert.equal(await gram.evaluate(() => window.__LA_GRAM_APP__.saveModel('trig').text), edited);
    console.log('ok    Views from selected rows and an authored report preserve exact RDF and open in la-gram');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyInventorySources(workspaceUrl, modellerUrl, original) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const input = `${original}
@prefix prov: <${PROV}>.
mg:semantic {
  m:web-shop skos:definition "Sells online"@en.
}
mg:provenance {
  m:web-shop prov:hadPrimarySource m:billing-export ; prov:wasDerivedFrom m:billing-export.
  m:payments prov:qualifiedDerivation m:billing-derivation.
  m:billing-derivation a prov:Derivation ; prov:entity m:billing-export.
  m:customer prov:wasQuotedFrom m:operations-export.
  m:current-definition a prov:Entity ; rdf:reifies <<(m:web-shop skos:definition "Sells online"@en)>> ;
    prov:wasDerivedFrom m:operations-export.
  m:unasserted-definition a prov:Entity ; rdf:reifies <<(m:customer skos:definition "Former description"@en)>> ;
    prov:hadPrimarySource m:former-export.
  m:model prov:hadPrimarySource m:model-export.
  m:shop-team prov:wasGeneratedBy m:conversion.
  m:conversion a prov:Activity ; prov:used m:conversion-input.
  m:billing-export a prov:Entity ; skos:prefLabel "Billing export"@en.
  m:operations-export a prov:Entity ; skos:prefLabel "Operations export"@en.
  m:former-export a prov:Entity ; skos:prefLabel "Former export"@en.
  m:model-export a prov:Entity ; skos:prefLabel "Model export"@en.
  m:conversion-input a prov:Entity ; skos:prefLabel "Conversion input"@en.
}
`;
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    await Promise.all([page.goto(workspaceUrl), gram.goto(modellerUrl)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const baseline = await openInModeller(gram, input, 'inventory-sources.trig');
    assert.deepEqual(snapshot(baseline), snapshot(input), 'The modeller keeps all asserted and quoted provenance');

    await work.locator('.law-status').getByText('Acme online shop', { exact: false }).waitFor();
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    const sources = work.getByRole('group', { name: 'Source', exact: true });
    assert.equal(await sources.count(), 0, 'The default demo has no explicit inventory origins');
    await openFile(work, 'inventory-sources.trig', baseline);
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await sources.waitFor();

    const billing = sources.getByRole('checkbox', { name: 'Billing export 2', exact: true });
    const operations = sources.getByRole('checkbox', { name: 'Operations export 2', exact: true });
    assert.equal(await sources.getByRole('checkbox').count(), 2);
    const names = async () => (await work.getByRole('grid', { name: 'Inventory', exact: true })
      .getByRole('link').allTextContents()).sort();
    await billing.check();
    assert.deepEqual(await names(), ['Payments', 'Web shop']);
    await operations.check();
    assert.deepEqual(await names(), ['Customer', 'Payments', 'Web shop']);
    await billing.uncheck();
    assert.deepEqual(await names(), ['Customer', 'Web shop']);

    await work.getByRole('searchbox', { name: 'Search', exact: true }).fill('Web shop');
    assert.deepEqual(await names(), ['Web shop']);
    assert.equal(await sources.getByRole('checkbox', { name: 'Billing export 1', exact: true }).count(), 1);
    assert.equal(await sources.getByRole('checkbox', { name: 'Operations export 1', exact: true }).isChecked(), true);

    const saved = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assert.equal(saved, baseline, 'Source filtering leaves every graph and provenance assertion unchanged');
    assert.equal(await openInModeller(gram, saved, 'filtered-inventory-sources.trig'), baseline);
    console.log('ok    Inventory origin filters use explicit provenance and reopen unchanged in la-gram');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifySubscriptions(page, work, gram, workspaceUrl, baseline, subscriptions) {
  const shop = SHOP + 'web-shop';
  const owned = shop + '/part/e20614b5-9104-4c01-8f92-6864beb51502';
  const observer = SHOP + 'unowned-observer-subscription';
  const person = SHOP + 'service-lead';
  const schema = 'https://schema.org/';
  const subscriberEmail = 'lead@example.invalid';
  const noticeEmail = 'service-updates@example.invalid';
  const observerEmail = 'observer@example.invalid';
  const telephone = '+1-555-0104';
  const privateValues = [subscriberEmail, noticeEmail, observerEmail, telephone];
  const linked = record => [
    shopStatement(shop, subscriptions.path, namedNode(record)),
    shopStatement(record, RDF + 'type', namedNode(schema + 'SubscribeAction')),
    shopStatement(record, schema + 'object', namedNode(shop)),
  ];
  const originalRole = shopStatement(owned, subscriptions.role, namedNode(subscriptions.leadRole));
  const contactFacts = [
    shopStatement(owned, subscriptions.contact, literal(noticeEmail)),
    shopStatement(person, 'http://xmlns.com/foaf/0.1/mbox', namedNode('mailto:' + subscriberEmail)),
    shopStatement(person, schema + 'telephone', literal(telephone)),
    shopStatement(observer, subscriptions.agent, namedNode('mailto:' + observerEmail)),
  ];
  const added = [
    ...linked(owned),
    ...linked(observer),
    shopStatement(owned, subscriptions.agent, namedNode(person)),
    shopStatement(owned, DCT + 'isPartOf', namedNode(shop)),
    shopStatement(owned, ARCH + 'inModel', namedNode(SHOP + 'model')),
    shopStatement(owned, subscriptions.type, namedNode(subscriptions.accountable)),
    originalRole,
    shopStatement(observer, subscriptions.role, literal('Observer')),
    shopStatement(SHOP + 'customer', subscriptions.path, namedNode(observer)),
    shopStatement(person, RDF + 'type', namedNode(schema + 'Person')),
    shopStatement(person, schema + 'name', literal('Alex Kelly', 'en')),
    shopStatement(person, schema + 'name', literal('Alexandre Kelly', 'fr')),
    shopStatement('mailto:' + observerEmail, RDF + 'type', namedNode(schema + 'Person')),
    ...contactFacts,
  ];
  const input = await writeTrig([...quads(baseline), ...added]);
  const canonical = await openInModeller(gram, input, 'studio-subscriptions.trig');
  assertShopEdit(baseline, canonical, {added});
  await openFile(work, 'studio-subscriptions.trig', canonical);
  await work.locator('input[type=file]:enabled').waitFor();
  async function openElement(view, label) {
    await view.getByRole('link', {name: 'Inventory', exact: true}).click();
    await view.getByRole('grid', {name: 'Inventory', exact: true}).getByRole('link', {name: label, exact: true}).click();
  }
  async function assertPrivatePreview() {
    const content = await work.evaluate(element => {
      const root = element.shadowRoot;
      return [root.innerHTML, ...[...root.querySelectorAll('input, textarea, option')].map(input => input.value)].join('\n');
    });
    for (const value of privateValues) assert.ok(!content.includes(value), 'The private preview omits a contact value');
  }

  await openElement(work, 'Customer');
  assert.equal(await factTab(work, 'Subscriptions').count(), 0, 'The loaded shape must apply to this element');
  await openElement(work, 'Payments');
  await factTab(work, 'Subscriptions').click();
  await work.getByText('No subscriptions recorded.', {exact: true}).waitFor();
  await openElement(work, 'Web shop');
  await work.getByRole('complementary', {name: 'Element context', exact: true})
    .getByRole('link', {name: 'View subscriptions · 2', exact: true}).waitFor();
  assert.deepEqual((await factTabs(work).getByRole('link').allTextContents()).slice(1), [
    'Subscriptions', 'Comments', 'To-dos', 'Resources', 'History', 'Views', 'Graph', 'Validation', 'RDF',
  ], 'The authored Subscriptions tab precedes the source detail tabs');
  await assertPrivatePreview();
  await factTab(work, 'Subscriptions').press('Enter');
  const title = work.getByRole('heading', {name: 'Subscriptions', exact: true});
  assert.ok(await title.evaluate(heading => heading.getRootNode().activeElement === heading));
  const table = work.getByRole('table', {name: 'Subscriptions', exact: true});
  const alex = table.getByRole('row').filter({hasText: 'Alex Kelly'});
  assert.deepEqual(await alex.getByRole('cell').allTextContents(), ['Alex Kelly', 'Accountable', 'Service lead']);
  await table.getByRole('row').filter({hasText: 'Subscriber without a display name'}).getByText('Observer', {exact: true}).waitFor();
  assert.equal(await table.getByRole('columnheader', {name: 'Contact details', exact: true}).count(), 0);
  await assertPrivatePreview();

  await factTabs(work).getByRole('link').first().click();
  const record = work.getByRole('article', {name: owned, exact: true});
  const role = record.locator(`form[data-path="${subscriptions.role}"]`);
  const value = role.getByRole('textbox', {name: subscriptions.roleLabel, exact: true});
  const apply = role.getByRole('button', {name: 'Apply', exact: true});
  await value.fill('new-mailbox@example.invalid');
  await apply.click();
  await work.getByRole('alert').getByText('Contact details are read-only.', {exact: true}).waitFor();
  assert.equal(await work.locator('.law-filebar .law-count').textContent(), '0');
  await value.fill(subscriptions.reviewerRole);
  await apply.click();
  await factTab(work, 'Subscriptions').click();
  await alex.getByText('Service reviewer', {exact: true}).waitFor();
  await work.getByRole('link', {name: /^Review changes/}).click();
  await work.getByRole('heading', {name: 'Review changes', exact: true}).waitFor();
  await assertPrivatePreview();
  const save = work.getByRole('button', {name: 'Save RDF', exact: true});
  const edited = await downloaded(page, save);
  assertShopEdit(canonical, edited, {
    added: [shopStatement(owned, subscriptions.role, namedNode(subscriptions.reviewerRole))],
    removed: [originalRole],
    stamped: [owned],
  });
  const editedQuads = quads(edited);
  for (const fact of contactFacts) assert.ok(editedQuads.some(statement => statement.equals(fact)), 'Save retains an original contact fact');
  assert.equal(await openInModeller(gram, edited, 'studio-subscriptions-edited.trig'), edited);

  const enabled = await browser.newPage();
  enabled.on('pageerror', error => errors.push(error.message));
  const other = enabled.locator('la-workspace');
  try {
    await enabled.goto(workspaceUrl);
    await other.getByRole('button', {name: 'Save RDF', exact: true}).waitFor();
    await other.evaluate((element, text) => new Promise((resolve, reject) => {
      const signal = AbortSignal.timeout(15000);
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
      element.addEventListener('la-ready', resolve, {once: true, signal});
      element.config = {
        ...element.config,
        locale: 'fr',
        privacy: {showContactDetails: true},
        source: {kind: 'local', assetMode: 'bundled-first', initial: {name: 'studio-subscriptions.trig', text}},
      };
    }), edited);
    await openElement(other, 'Web shop');
    await factTab(other, 'Subscriptions').click();
    const shown = other.getByRole('table', {name: 'Subscriptions', exact: true});
    const alexFr = shown.getByRole('row').filter({hasText: 'Alexandre Kelly'});
    await alexFr.getByText('Responsable', {exact: true}).waitFor();
    await alexFr.getByText('Réviseur du service', {exact: true}).waitFor();
    for (const detail of privateValues) await shown.getByText(detail, {exact: false}).waitFor();
    await factTabs(other).getByRole('link').first().click();
    assert.equal(await other.locator(`form[data-path="${subscriptions.contact}"]`).count(), 0,
      'Opting into display keeps the address out of editors');
    assert.equal(await downloaded(enabled, other.getByRole('button', {name: 'Save RDF', exact: true})), edited);
    await assertPrivatePreview();
  } finally {
    await enabled.close();
  }
  console.log('ok    Authored subscriptions honor host privacy and preserve their exact contact RDF through a role edit and la-gram reopening');
}

async function qualifyPortfolio(workspaceUrl, modellerUrl, original, extension) {
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const work = page.locator('la-workspace');
  const { cost, fit, risk, hours, cases } = extension.portfolio;
  const button = work.getByRole('button', { name: 'Portfolio', exact: true });
  const x = work.getByRole('combobox', { name: 'Horizontal axis', exact: true });
  const y = work.getByRole('combobox', { name: 'Vertical axis', exact: true });
  const table = work.getByRole('table', { name: 'Portfolio elements', exact: true });
  const plot = work.getByRole('img', { name: /^Portfolio plot with/ });
  const csvButton = work.getByRole('button', { name: 'Download CSV', exact: true });
  const status = work.locator('.law-status');
  const shop = SHOP + 'web-shop';
  const model = SHOP + 'model';
  const terms = quads(original);
  const manifest = terms.find(q => q.subject.value === model && q.predicate.value === MODEL_CONFORMANCE);
  assert.ok(manifest);
  function profile(name) {
    return [...terms.map(q => {
      if (isLabel(q, model)) return quad(q.subject, q.predicate, literal(name, 'en'), q.graph);
      if (q.subject.value === shop && q.predicate.value === RDF + 'type' && q.object.value === AM4 + 'ApplicationComponent') {
        return quad(q.subject, q.predicate, namedNode(extension.elementTypeIri), q.graph);
      }
      return q;
    }), quad(manifest.subject, manifest.predicate, namedNode(extension.manifestIri), manifest.graph)];
  }
  const metric = (iri, axis, text) => shopStatement(iri, axis.path, literal(text, namedNode(axis.datatype)));
  const component = (iri, label) => [
    shopStatement(iri, RDF + 'type', namedNode(AM4 + 'ApplicationComponent')),
    shopStatement(iri, ARCH + 'inModel', namedNode(model)),
    shopStatement(iri, SKOS + 'prefLabel', literal(label, 'en')),
  ];
  async function openReport() {
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
    await x.selectOption(cost.path);
    await y.selectOption(fit.path);
  }
  try {
    for (const app of [page, gram]) app.on('pageerror', error => errors.push(error.message));
    const bundledFirst = new URL(modellerUrl);
    bundledFirst.searchParams.set('assets', 'bundled-first');
    await Promise.all([page.goto(workspaceUrl), gram.goto(bundledFirst.href)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    await work.evaluate(element => { element.config = { ...element.config, locale: 'fr' }; });
    await status.getByText('Acme online shop', { exact: false }).waitFor();
    await work.getByRole('link', { name: 'Reports', exact: true }).click();
    await work.getByRole('heading', { name: 'Reports', level: 1, exact: true }).waitFor();
    assert.equal(await button.count(), 0, 'The bundled profile has no pair of applicable numeric fields');

    await openFile(work, 'portfolio-empty.trig', await writeTrig(profile('Portfolio without scores')));
    await status.getByText('Portfolio without scores', { exact: false }).waitFor();
    await openReport();
    await work.getByText('No elements have one finite numeric value on each selected axis.', { exact: true }).waitFor();
    assert.equal(await csvButton.count(), 0);
    assert.deepEqual(new Set(await y.locator('option').evaluateAll(options => options.map(option => option.value))),
      new Set([fit.path, risk.path]), 'Vertical choices follow the shared type scope');

    const payments = SHOP + 'payments';
    const mirror = SHOP + 'alternate-payments';
    const partial = SHOP + 'partial-portfolio';
    const ambiguous = SHOP + 'ambiguous-portfolio';
    const customer = SHOP + 'customer';
    const scored = await writeTrig([...profile('Acme portfolio'),
      metric(shop, cost, '120.50'), metric(shop, fit, '3'), metric(shop, risk, '-1.25'),
      metric(payments, cost, '30.50'), metric(payments, fit, '3'),
      ...component(mirror, 'Alternate payments'), metric(mirror, cost, '30.50'), metric(mirror, fit, '3'),
      ...component(partial, 'Partial scores'), metric(partial, cost, '21.50'),
      ...component(ambiguous, 'Several costs'), metric(ambiguous, cost, '5.50'), metric(ambiguous, cost, '7.25'), metric(ambiguous, fit, '3'),
      metric(customer, cost, '999.90'), metric(customer, fit, '9'),
      metric(customer, hours, '12.00'), metric(customer, cases, '5'),
    ]);
    const canonical = await openInModeller(gram, scored, 'portfolio-source.trig');
    const recordedCost = quads(canonical).find(q => q.subject.value === shop && q.predicate.value === cost.path);
    assert.ok(recordedCost);
    await openFile(work, 'portfolio.trig', canonical);
    await status.getByText('Acme portfolio', { exact: false }).waitFor();
    await openReport();
    await table.waitFor();
    await plot.waitFor();
    assert.deepEqual(await table.getByRole('columnheader').allTextContents(),
      ['Element', 'X · ' + cost.labelFr, 'Y · ' + fit.labelFr, 'Element IRI']);
    await work.getByText('Elements without one finite numeric value per axis (2).', { exact: true }).waitFor();
    assert.deepEqual((await table.getByRole('link').allTextContents()).sort(),
      ['Alternate payments', 'Payments', 'Web shop']);
    for (const iri of [mirror, payments, shop]) await table.getByRole('cell', { name: iri, exact: true }).waitFor();
    const marks = plot.locator('.law-portfolio-point circle');
    assert.equal(await marks.count(), 2, 'Coincident values share a mark and stay as separate rows');
    assert.deepEqual(await plot.locator('.law-portfolio-point text').allTextContents(), ['2']);
    const image = await checkReportImages(page, work, 'portfolio');
    assert.ok(image.labels.includes(cost.labelFr));
    assert.ok(image.labels.includes(fit.labelFr));
    assert.deepEqual(image.circles, await marks.evaluateAll(nodes =>
      nodes.map(node => ['cx', 'cy'].map(name => node.getAttribute(name)).concat(getComputedStyle(node).fill))));
    const heights = await marks.evaluateAll(items => items.map(item => item.getAttribute('cy')));
    assert.equal(new Set(heights).size, 1, 'A constant value uses one vertical position');
    const region = work.getByRole('region', { name: 'Portfolio chart', exact: true });
    await page.setViewportSize({ width: 420, height: 860 });
    assert.ok(await region.evaluate(element => element.scrollWidth > element.clientWidth));
    await region.focus();
    assert.ok(await region.evaluate(element => element.getRootNode().activeElement === element));
    await page.setViewportSize({ width: 1280, height: 900 });
    const cells = await table.locator('tr').evaluateAll(rows =>
      rows.map(row => [...row.cells].map(cell => cell.textContent.trim())));
    const csv = await downloadedFile(page, csvButton);
    assert.equal(csv.name, 'portfolio.csv');
    assert.equal(csv.text, cells.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n'));

    await x.selectOption(hours.path);
    await table.getByRole('link', { name: 'Customer', exact: true }).waitFor();
    assert.equal(await y.inputValue(), cases.path);
    assert.deepEqual(await table.getByRole('link').allTextContents(), ['Customer']);
    await x.selectOption(cost.path);
    await y.selectOption(risk.path);
    await table.getByRole('columnheader', { name: 'Y · ' + risk.labelFr, exact: true }).waitFor();
    assert.deepEqual(await table.getByRole('link').allTextContents(), ['Web shop']);
    await table.getByRole('cell', { name: '-1.25', exact: true }).waitFor();
    assert.ok((await downloaded(page, csvButton)).includes(`"'-1.25"`), 'Signed CSV cells use the existing spreadsheet escaping');
    const savedReports = work.getByRole('region', { name: 'Saved reports', exact: true });
    const presetName = 'Operating cost and risk';
    const preset = savedReports.getByRole('combobox', { name: 'Saved report', exact: true });
    const restore = savedReports.getByRole('button', { name: 'Open report', exact: true });
    await savedReports.getByRole('textbox', { name: 'Report name', exact: true }).fill(presetName);
    await savedReports.getByRole('button', { name: 'Save definition', exact: true }).press('Enter');
    await savedReports.getByText('Saved Operating cost and risk.', { exact: true }).waitFor();
    await x.selectOption(hours.path);
    await restore.press('Enter');
    assert.equal(await x.inputValue(), cost.path);
    assert.equal(await y.inputValue(), risk.path);
    await table.getByRole('columnheader', { name: 'Y · ' + risk.labelFr, exact: true }).waitFor();
    await table.getByRole('link', { name: 'Web shop', exact: true }).press('Enter');
    await work.getByRole('heading', { name: 'Web shop', level: 1, exact: true }).waitFor();
    const costField = field(work, cost.path);
    const draftCost = '160.25';
    await costField.getByRole('textbox', { name: cost.labelFr, exact: true }).fill(draftCost);
    await costField.getByRole('button', { name: 'Apply', exact: true }).click();
    await openReport();
    await preset.selectOption({ label: presetName });
    await restore.click();
    assert.equal(await y.inputValue(), risk.path);
    await table.getByRole('cell', { name: draftCost, exact: true }).waitFor();
    await work.getByRole('button', { name: 'Undo', exact: true }).click();
    await table.getByRole('cell', { name: recordedCost.object.value, exact: true }).waitFor();
    assert.equal(await table.getByRole('cell', { name: draftCost, exact: true }).count(), 0);
    const saved = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assert.equal(saved, canonical);
    assert.equal(await openInModeller(gram, saved, 'portfolio-returned.trig'), canonical);

    await openFile(work, 'portfolio-unavailable.trig', original);
    await status.getByText('Acme online shop', { exact: false }).waitFor();
    await table.waitFor({ state: 'detached' });
    assert.equal(await button.count(), 0);
    await preset.selectOption({ label: presetName });
    await restore.click();
    await savedReports.getByRole('alert').filter({
      hasText: 'This definition was made with another metamodel, and its question, a field, or a selection is unavailable in the open model.',
    }).waitFor();
    assert.equal(await table.count(), 0);
    console.log('ok    The Studio-authored portfolio restores saved axes, checks asset pins, follows the draft and preserves exact RDF in la-gram');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyStudioExtension(workspaceUrl, modellerUrl, original, extension) {
  const {manifestIri, baseManifestIri, elementTypeIri, elementTypeLabel, categoryLabel, groupLabel,
    field: supportField, contactField, contactName, stage, lifecycle, subscriptions, relationshipPriority, tags, status, archive, files} = extension;
  const iri = SHOP + 'web-shop';
  const payments = SHOP + 'payments';
  const type = shopStatement(iri, RDF + 'type', namedNode(AM4 + 'ApplicationComponent'));
  const originalQuads = quads(original);
  assert.ok(originalQuads.some(q => q.equals(type)), 'The seed contains the base application type');
  const seed = originalQuads.map(q => q.equals(type)
    ? shopStatement(iri, RDF + 'type', namedNode(elementTypeIri))
    : q);
  const modelDeclaration = seed.find(q => q.predicate.value === MODEL_CONFORMANCE && q.object.value === baseManifestIri);
  assert.ok(modelDeclaration, 'The seed declares the pinned ArchiMate base');
  seed.push(quad(modelDeclaration.subject, modelDeclaration.predicate, namedNode(manifestIri), modelDeclaration.graph));
  seed.push(shopStatement(iri, stage.path, namedNode(stage.live)),
    shopStatement(SHOP + 'payments', stage.path, namedNode(stage.pilot)),
    shopStatement(SHOP + 'customer', stage.path, namedNode(stage.pilot)));
  seed.push(shopStatement(iri, tags.path, namedNode(tags.hosting.cloud)),
    shopStatement(iri, tags.path, namedNode(tags.delivery.cloud)),
    shopStatement(payments, tags.path, namedNode(tags.hosting.cloud)),
    shopStatement(SHOP + 'customer', tags.path, namedNode(tags.delivery.cloud)));
  const provenanceGraph = namedNode(SHOP + 'graph/provenance');
  const oldTag = namedNode(SHOP + 'imported-payments-tag');
  const registry = namedNode(SHOP + 'tag-registry-export');
  const attribution = [
    quad(oldTag, namedNode(RDF + 'type'), namedNode(PROV + 'Entity'), provenanceGraph),
    quad(oldTag, namedNode(RDF + 'reifies'),
      quad(namedNode(payments), namedNode(tags.path), namedNode(tags.hosting.cloud)), provenanceGraph),
    quad(oldTag, namedNode(PROV + 'wasDerivedFrom'), registry, provenanceGraph),
    quad(registry, namedNode(RDF + 'type'), namedNode(PROV + 'Entity'), provenanceGraph),
    quad(registry, namedNode(SKOS + 'prefLabel'), literal('Tag registry export', 'en'), provenanceGraph),
  ];
  seed.push(...attribution);
  const unshapedStatus = shopStatement(SHOP + 'customer', status.path, namedNode(status.unshaped));
  seed.push(shopStatement(iri, status.path, namedNode(status.published.iri)),
    shopStatement(SHOP + 'payments', status.path, namedNode(status.review.iri)), unshapedStatus);
  const archiveFlag = value => literal(value, namedNode(XSD + 'boolean'));
  const beforeArchive = shopStatement(payments, archive.path, archiveFlag('false'));
  seed.push(beforeArchive, shopStatement(SHOP + 'customer', archive.path, archiveFlag('false')));
  const input = await writeTrig(seed);

  const page = await browser.newPage();
  const gram = await browser.newPage();
  const work = page.locator('la-workspace');
  const save = work.getByRole('button', {name: 'Save RDF', exact: true});
  const validate = work.getByRole('button', {name: 'Validate', exact: true});
  const findings = work.locator('section.law-panel').filter({
    has: page.getByRole('heading', {name: 'Validation findings', exact: true}),
  });
  const assetFiles = new Map([...files].map(([iri, turtle]) => {
    const url = new URL(iri);
    url.hash = '';
    return [url.href, turtle];
  }));
  const pinnedShapes = 'assets/archimate4/archimate4-element-shapes.ttl';
  const pinnedShapeBytes = await readFile('node_modules/@linked.archi/kernel/' + pinnedShapes);
  const assetResponses = [page, gram].map(app => {
    const responses = new Map();
    app.on('pageerror', error => errors.push(error.message));
    app.on('response', response => {
      const url = response.url();
      if (assetFiles.has(url) || new URL(url).pathname.endsWith('/' + pinnedShapes)) responses.set(url, response);
    });
    return responses;
  });

  async function openElement(name) {
    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    const facet = await openInventoryTypeGroup(work, categoryLabel);
    await facet.getByText(elementTypeLabel, {exact: true}).waitFor();
    await work.getByRole('link', {name, exact: true}).click();
    await work.getByRole('heading', {level: 1, name, exact: true}).waitFor();
    await work.locator('.law-eyebrow').getByText(elementTypeLabel, {exact: true}).waitFor();
  }
  async function openWorkspace(text, name) {
    await openFile(work, name, text);
    await work.locator('input[type=file]:enabled').waitFor();
  }
  async function compareFindings() {
    await validate.click();
    await factTab(work, 'Validation').click();
    await findings.waitFor();
    const expected = (await modellerFindings(gram)).filter(finding => finding.focus === iri);
    // Each RDF store assigns its own IDs to the anonymous property shapes.
    const normalize = items => items.map(item => item.trim().replace(/\(required by [\da-f]+\)\.$/i, '(required by an anonymous shape).')).sort();
    if (expected.length) await findings.locator('.law-finding-message').first().waitFor();
    else await findings.getByText('No validation findings for this element.', { exact: true }).waitFor();
    const displayed = await findings.locator('.law-finding-message').allTextContents();
    assert.deepEqual(normalize(displayed), normalize(expected.map(finding => `${finding.severity} · ${finding.message}`)));
    const required = expected.find(finding => finding.path === supportField.path && finding.severity === 'Violation');
    if (required) {
      const action = { name: `Go to ${supportField.label}`, exact: true };
      const result = findings.getByRole('listitem').filter({ has: page.getByRole('button', action) }).first();
      assert.equal(await result.locator('code').textContent(), required.shape,
        'The finding identifies the same authored shape in both applications');
      await result.getByRole('button', action).click();
      const heading = field(work, supportField.path).locator('h3');
      await heading.waitFor();
      assert.ok(await heading.evaluate(element => element.getRootNode().activeElement === element),
        'Opening the matching field moves keyboard focus to its heading');
    } else {
      await factTabs(work).getByRole('link').first().click();
    }
    return expected;
  }
  async function applyValue(editor, control, value) {
    if (!await control.count()) await editor.getByRole('button', {name: 'Add value', exact: true}).click();
    await control.fill(value);
    await editor.getByRole('button', {name: 'Apply', exact: true}).click();
  }

  try {
    await page.goto(workspaceUrl);
    await work.locator('.law-status').getByText('Acme online shop', {exact: false}).waitFor();
    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    assert.equal(await work.getByRole('group', {name: 'Lifecycle stage', exact: true}).count(), 0);
    assert.equal(await work.getByRole('group', {name: 'Tags', exact: true}).count(), 0);
    assert.equal(await work.getByRole('group', {name: 'Status', exact: true}).count(), 0);
    await work.getByRole('link', {name: 'Web shop', exact: true}).click();
    const header = work.locator('.law-fact-header');
    const language = header.getByRole('combobox', { name: 'Label language', exact: true });
    await header.getByRole('heading', {name: 'Web shop', exact: true}).waitFor();
    assert.equal(await header.locator('.law-fact-summary').count(), 0);
    assert.equal(await language.count(), 0, 'The bundled fixture has one name language for this element');
    const bundledFirst = new URL(modellerUrl);
    bundledFirst.searchParams.set('assets', 'bundled-first');
    await gram.goto(bundledFirst.href);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);

    const baseline = await openInModeller(gram, input, 'studio-extension.trig');
    const declarations = [baseManifestIri, manifestIri].sort();
    assert.deepEqual(quads(baseline).filter(q => q.predicate.value === MODEL_CONFORMANCE).map(q => q.object.value).sort(), declarations);
    assert.deepEqual(await gram.evaluate(() => window.__LA_GRAM_APP__.loadedMetamodels().map(model => model.metamodelIri).sort()), declarations);
    await openWorkspace(baseline, 'studio-extension.trig');
    await work.getByRole('link', {name: 'Administration', exact: true}).click();
    await work.getByRole('heading', {level: 1, name: 'Administration', exact: true}).waitFor();
    assert.deepEqual((await work.locator('.law-screen > .law-panel > code.law-iri').allTextContents()).sort(), declarations);

    const assertedTypes = quads(baseline).filter(q => q.subject.value === iri && q.predicate.value === RDF + 'type');
    assert.deepEqual(assertedTypes.map(q => q.object.value), [elementTypeIri]);
    const viewIri = SHOP + 'view-service-realization';
    await work.getByRole('link', {name: 'Diagrams', exact: true}).click();
    await work.getByRole('combobox', {name: 'View', exact: true}).selectOption(viewIri);
    const shape = `[data-element-id="${iri}"] .la-shape-body`;
    const styledPreview = work.locator(`la-gram-diagram-preview ${shape}`);
    await styledPreview.waitFor();
    await gram.evaluate(view => window.__LA_GRAM_APP__.session.openView(view), viewIri);
    const styledModeller = gram.locator(`.la-diagram-host ${shape}`);
    assert.equal(await styledPreview.getAttribute('fill'), '#bce0de');
    assert.equal(await styledModeller.getAttribute('fill'), '#bce0de');
    await work.getByRole('button', { name: 'Edit in la-gram', exact: true }).click();
    const editing = work.getByRole('dialog', { name: 'Edit in la-gram', exact: true });
    const stagedShape = editing.frameLocator('iframe').locator(shape);
    await stagedShape.waitFor();
    assert.equal(await stagedShape.getAttribute('fill'), '#bce0de');
    await editing.getByRole('button', { name: 'Cancel', exact: true }).click();
    await editing.waitFor({ state: 'detached' });
    console.log('ok    A saved diagram draws the Studio-authored subtype notation in both tools');

    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    const filters = work.getByRole('complementary', {name: 'Inventory filters', exact: true});
    const extensionFacet = await openInventoryTypeGroup(work, categoryLabel);
    const baseType = filters.locator(`input[type="checkbox"][value="${type.object.value}"]`);
    const subtype = extensionFacet.locator(`input[type="checkbox"][value="${elementTypeIri}"]`);
    const typeCount = checkbox => checkbox.locator('xpath=..').locator('.law-inventory-facet-count').textContent();
    const inventoryNames = () => work.getByRole('grid', {name: 'Inventory', exact: true}).getByRole('link').allTextContents();
    await extensionFacet.getByText(elementTypeLabel, {exact: true}).waitFor();
    await extensionFacet.getByText('Subtype of Application Component', {exact: true}).waitFor();
    assert.equal(await typeCount(baseType), '2');
    assert.equal(await typeCount(subtype), '1');
    await baseType.check();
    assert.deepEqual(await inventoryNames(), ['Payments', 'Web shop']);
    await subtype.check();
    assert.deepEqual(await inventoryNames(), ['Payments', 'Web shop'], 'Selecting a subtype with its base keeps each row unique');
    await baseType.uncheck();
    assert.deepEqual(await inventoryNames(), ['Web shop']);
    const filtered = await downloaded(page, save);
    assert.equal(filtered, baseline, 'Selecting a subtype is view state');
    assert.equal(await openInModeller(gram, filtered, 'studio-inventory-filter.trig'), baseline);
    await subtype.uncheck();
    console.log('ok    Inventory base and subtype filters follow the Studio ontology and preserve la-gram RDF');

    const stages = filters.getByRole('group', {name: 'Lifecycle stage', exact: true});
    const pilot = stages.getByRole('checkbox', {name: 'Pilot trial 1', exact: true});
    const live = stages.getByRole('checkbox', {name: 'In service 1', exact: true});
    await pilot.check();
    assert.deepEqual(await inventoryNames(), ['Payments'], 'An unshaped stage does not become a filter value');
    await live.check();
    assert.deepEqual(await inventoryNames(), ['Payments', 'Web shop']);
    await pilot.uncheck();
    assert.deepEqual(await inventoryNames(), ['Web shop']);
    const lifecycleRdf = await downloaded(page, save);
    assert.equal(lifecycleRdf, baseline);
    assert.equal(await openInModeller(gram, lifecycleRdf, 'studio-lifecycle-filter.trig'), baseline);
    await live.uncheck();
    console.log('ok    The authored lifecycle stage facet filters base and subtype rows and preserves la-gram RDF');

    const tagFacet = filters.getByRole('group', {name: 'Tags', exact: true});
    const tagGroup = name => tagFacet.getByRole('group', {name, exact: true});
    const hosting = tagGroup(tags.hosting.label);
    const delivery = tagGroup(tags.delivery.label);
    const hostingCloud = hosting.getByRole('checkbox', {name: 'Cloud 2', exact: true});
    const deliveryCloud = delivery.getByRole('checkbox', {name: 'Cloud 1', exact: true});
    await deliveryCloud.check();
    assert.deepEqual(await inventoryNames(), ['Web shop'], 'A tag assertion outside the authored SHACL scope remains outside the facet');
    await hostingCloud.check();
    assert.deepEqual(await inventoryNames(), ['Payments', 'Web shop'], 'Tag selection uses RDF identity and returns overlapping results once');
    await pilot.check();
    assert.deepEqual(await inventoryNames(), ['Payments'], 'The tag and lifecycle facets intersect');
    assert.equal(await hosting.getByRole('checkbox', {name: 'Cloud 1', exact: true}).isChecked(), true);
    assert.equal(await delivery.getByRole('checkbox', {name: 'Cloud 0', exact: true}).isChecked(), true);
    const tagRdf = await downloaded(page, save);
    assert.equal(tagRdf, baseline, 'Filtering preserves the complete model including the unshaped tag assertion');
    assert.equal(await openInModeller(gram, tagRdf, 'studio-grouped-tags.trig'), baseline);
    await pilot.uncheck();
    await hostingCloud.uncheck();
    await deliveryCloud.uncheck();
    console.log('ok    Studio-authored tags retain RDF group identity, combine with lifecycle and reopen unchanged in la-gram');

    const statuses = filters.getByRole('group', {name: 'Status', exact: true});
    const published = statuses.locator(`input[value="${status.published.iri}"]`);
    const review = statuses.locator(`input[value="${status.review.iri}"]`);
    const pilotStage = stages.locator(`input[value="${stage.pilot}"]`);
    await statuses.getByRole('checkbox', {name: 'Published 1', exact: true}).waitFor();
    assert.equal(await statuses.getByRole('checkbox', {name: 'Under review 1', exact: true}).count(), 1);
    assert.equal(await statuses.getByRole('checkbox').count(), 2, 'Status choices follow the authored SHACL scope and RDF labels');
    await published.check();
    assert.deepEqual(await inventoryNames(), ['Web shop']);
    await review.check();
    assert.deepEqual(await inventoryNames(), ['Payments', 'Web shop']);
    await pilotStage.check();
    assert.deepEqual(await inventoryNames(), ['Payments']);
    assert.equal(await statuses.getByRole('checkbox', {name: 'Published 0', exact: true}).isChecked(), true);
    assert.equal(await statuses.getByRole('checkbox', {name: 'Under review 1', exact: true}).isChecked(), true);
    const statusRdf = await downloaded(page, save);
    assert.ok(quads(statusRdf).some(q => q.equals(unshapedStatus)), 'Filtering keeps an unshaped status assertion in the model');
    assert.equal(statusRdf, baseline);
    assert.equal(await openInModeller(gram, statusRdf, 'studio-status-filter.trig'), baseline);
    await gram.evaluate(iri => {
      window.__LA_GRAM_UI__.showBottomTab('properties');
      window.__LA_GRAM_UI__.selectConcept(iri);
    }, SHOP + 'payments');
    const properties = gram.locator('property-panel');
    await properties.locator('.vtab[data-tab="properties"]').click();
    // The pinned modeller renders the first authored sh:name, while the workspace picks by locale.
    const authoredStatusLabel = gram.getByText(status.label, {exact: true})
      .or(gram.getByText(status.labelFr, {exact: true}));
    const statusRow = properties.locator('.property-row').filter({has: authoredStatusLabel});
    await statusRow.getByText(status.review.label, {exact: true}).waitFor();
    await pilotStage.uncheck();
    await published.uncheck();
    await review.uncheck();
    console.log('ok    Studio-authored status filters combine with lifecycle and reopen unchanged in la-gram');

    const addedTag = hosting.getByRole('checkbox', {name: `${tags.unused.label} 2`, exact: true});
    assert.equal(await addedTag.count(), 0, 'An unused taxonomy value has no inventory facet before it is added');
    await work.getByRole('button', {name: 'Select rows', exact: true}).click();
    await work.getByRole('checkbox', {name: 'Select Payments', exact: true}).check();
    await work.getByRole('checkbox', {name: 'Select Web shop', exact: true}).check();
    const bulkButton = work.getByRole('button', {name: 'Bulk edit…', exact: true});
    const bulkDialog = work.getByRole('dialog', {name: 'Bulk edit', exact: true});
    const previewTag = async () => {
      await bulkButton.click();
      await bulkDialog.getByRole('combobox', {name: 'Operation', exact: true}).selectOption({label: 'Add tag'});
      await bulkDialog.getByRole('combobox', {name: 'Property', exact: true}).selectOption(tags.path);
      const choices = bulkDialog.getByRole('combobox', {name: 'Tag', exact: true});
      assert.equal(await choices.locator(`option[value="${tags.unused.iri}"]`).textContent(), tags.unused.label);
      assert.notEqual(await choices.locator(`option[value="${tags.hosting.cloud}"]`).textContent(),
        await choices.locator(`option[value="${tags.delivery.cloud}"]`).textContent(),
        'The picker distinguishes distinct authored tag IRIs that share a label');
      await choices.selectOption(tags.unused.iri);
      await bulkDialog.getByRole('button', {name: 'Preview changes', exact: true}).click();
    };
    await previewTag();
    const preview = bulkDialog.getByRole('table');
    for (const name of ['Payments', 'Web shop']) {
      const cells = preview.getByRole('row').filter({hasText: name}).getByRole('cell');
      assert.equal(await cells.nth(1).getByText(tags.unused.label, {exact: false}).count(), 0);
      await cells.nth(2).getByText(tags.unused.label, {exact: false}).waitFor();
    }
    const draftCount = work.locator('.law-filebar .law-count');
    assert.equal(await draftCount.textContent(), '0', 'Preview does not change the draft');
    const applyTag = bulkDialog.getByRole('button', {name: 'Apply changes', exact: true});
    await applyTag.click();
    await bulkDialog.waitFor({state: 'hidden'});
    await addedTag.waitFor();

    await previewTag();
    assert.equal(await applyTag.isDisabled(), true, 'Adding an already assigned tag to both rows is a no-op');
    await bulkDialog.getByRole('button', {name: 'Cancel', exact: true}).click();
    await bulkDialog.waitFor({state: 'hidden'});
    const undo = work.getByRole('button', {name: 'Undo', exact: true});
    await undo.click();
    await addedTag.waitFor({state: 'detached'});
    assert.equal(await draftCount.textContent(), '0', 'A single Undo restores the draft to its complete baseline');
    assert.equal(await undo.isDisabled(), true);
    await work.getByRole('button', {name: 'Redo', exact: true}).click();
    await addedTag.waitFor();
    const withTags = await downloaded(page, save);
    assertShopEdit(baseline, withTags, {
      added: [payments, iri].map(subject => shopStatement(subject, tags.path, namedNode(tags.unused.iri))),
      stamped: [payments, iri],
    });
    const saved = quads(withTags);
    for (const statement of attribution) assert.ok(saved.some(q => q.equals(statement)), 'An existing tag keeps its attribution');
    const tagEdits = saved.filter(q => [payments, iri].includes(q.subject.value) && q.predicate.value === PROV + 'wasGeneratedBy');
    assert.equal(tagEdits.length, 2);
    assert.equal(tagEdits[0].object.value, tagEdits[1].object.value, 'Both row additions belong to one provenance activity');
    assert.equal(await openInModeller(gram, withTags, 'studio-bulk-tags.trig'), withTags);
    assert.ok((await modellerFindings(gram)).every(finding => finding.path !== tags.path || finding.severity !== 'Violation'));
    await openInModeller(gram, baseline, 'studio-extension.trig');
    await openWorkspace(baseline, 'studio-extension.trig');
    console.log('ok    Studio-authored bulk tag addition preserves existing values and provenance, undoes as one step and reopens unchanged in la-gram');

    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    await work.getByRole('button', {name: 'Select rows', exact: true}).click();
    await work.getByRole('checkbox', {name: 'Select Payments', exact: true}).check();
    const customer = work.getByRole('checkbox', {name: 'Select Customer', exact: true});
    await customer.check();
    await bulkButton.click();
    await bulkDialog.waitFor();
    assert.equal(await bulkDialog.locator('option[value="archive"]').count(), 0,
      'An archive assertion without an applicable shape does not enable the operation');
    const cancelBulk = bulkDialog.getByRole('button', {name: 'Cancel', exact: true});
    await cancelBulk.click();
    await bulkDialog.waitFor({state: 'hidden'});
    await customer.uncheck();
    await work.getByRole('checkbox', {name: 'Select Web shop', exact: true}).check();
    const beforeNames = await inventoryNames();
    const previewArchive = async () => {
      await bulkButton.click();
      await bulkDialog.getByRole('combobox', {name: 'Operation', exact: true}).selectOption({label: 'Archive'});
      const property = bulkDialog.getByRole('combobox', {name: 'Property', exact: true});
      assert.equal(await property.locator(`option[value="${archive.path}"]`).textContent(), archive.label);
      await property.selectOption(archive.path);
      await bulkDialog.getByRole('button', {name: 'Preview changes', exact: true}).click();
    };
    await previewArchive();
    const paymentPreview = preview.getByRole('row').filter({hasText: 'Payments'}).getByRole('cell');
    await paymentPreview.nth(1).getByText(/^false\b/).waitFor();
    const shopPreview = preview.getByRole('row').filter({hasText: 'Web shop'}).getByRole('cell');
    await shopPreview.nth(1).getByText('No value', {exact: true}).waitFor();
    for (const cells of [paymentPreview, shopPreview]) await cells.nth(2).getByText(/^true\b/).waitFor();
    assert.equal(await draftCount.textContent(), '0', 'Archive preview does not edit the RDF');
    const applyArchive = bulkDialog.getByRole('button', {name: 'Apply changes', exact: true});
    await applyArchive.click();
    await bulkDialog.waitFor({state: 'hidden'});
    assert.deepEqual(await inventoryNames(), beforeNames, 'Archived rows remain visible in the same inventory');

    await previewArchive();
    assert.equal(await applyArchive.isDisabled(), true, 'Archiving an already archived selection is a no-op');
    await cancelBulk.click();
    await bulkDialog.waitFor({state: 'hidden'});
    await undo.click();
    assert.equal(await draftCount.textContent(), '0', 'One Undo restores the complete archive draft');
    assert.equal(await undo.isDisabled(), true);
    await work.getByRole('button', {name: 'Redo', exact: true}).click();
    const archived = await downloaded(page, save);
    assertShopEdit(baseline, archived, {
      added: [payments, iri].map(subject => shopStatement(subject, archive.path, archiveFlag('true'))),
      removed: [beforeArchive],
      stamped: [payments, iri],
    });
    const archivedQuads = quads(archived);
    for (const statement of attribution) {
      assert.ok(archivedQuads.some(q => q.equals(statement)), 'Archiving keeps existing attribution');
    }
    const archiveEdits = archivedQuads.filter(q => [payments, iri].includes(q.subject.value) && q.predicate.value === PROV + 'wasGeneratedBy');
    assert.equal(archiveEdits.length, 2);
    assert.equal(archiveEdits[0].object.value, archiveEdits[1].object.value, 'Both archived rows share one provenance activity');
    assert.ok(archivedQuads.some(q => q.subject.equals(archiveEdits[0].object) && q.predicate.value === PROV + 'wasAssociatedWith'
      && q.object.value.startsWith('https://app.linked.archi/workspace/')));
    assert.equal(await openInModeller(gram, archived, 'studio-bulk-archive.trig'), archived);
    await gram.evaluate(iri => {
      window.__LA_GRAM_UI__.showBottomTab('properties');
      window.__LA_GRAM_UI__.selectConcept(iri);
    }, payments);
    await properties.locator('.vtab[data-tab="properties"]').click();
    const archiveLabel = gram.getByText(archive.label, {exact: true}).or(gram.getByText(archive.labelFr, {exact: true}));
    const archiveCheckbox = properties.locator('.property-row').filter({has: archiveLabel}).getByRole('checkbox');
    await archiveCheckbox.waitFor();
    assert.equal(await archiveCheckbox.isChecked(), true, 'la-gram renders the archived value in its Properties panel');
    assert.ok((await modellerFindings(gram)).every(finding => finding.path !== archive.path));
    await openElement('Web shop');
    const archiveValue = field(work, archive.path).getByRole('combobox', {name: archive.label, exact: true});
    await archiveValue.waitFor();
    assert.ok(['true', '1'].includes(await archiveValue.inputValue()), 'The workspace renders the inherited archived value');
    await compareFindings();
    await openInModeller(gram, baseline, 'studio-extension.trig');
    await openWorkspace(baseline, 'studio-extension.trig');
    console.log('ok    Studio-authored bulk archiving preserves geometry and attribution, undoes as one step and reopens unchanged in la-gram');

    const bilingualInput = `${baseline}\n<${SHOP}graph/semantic> { <${iri}> <${SKOS}prefLabel> "Boutique en ligne"@fr . }\n`;
    const bilingual = await openInModeller(gram, bilingualInput, 'studio-fact-sheet-header.trig');
    assertShopEdit(baseline, bilingual, { added: [shopStatement(iri, SKOS + 'prefLabel', literal('Boutique en ligne', 'fr'))] });
    await openWorkspace(bilingual, 'studio-fact-sheet-header.trig');
    await openElement('Web shop');
    const statusField = field(work, status.path);
    await statusField.getByRole('heading', {name: status.label, exact: true}).waitFor();
    const chipField = path => header.locator(`[data-path="${path}"]`);
    const stageField = chipField(stage.path);
    const headerStatus = chipField(status.path);
    const headerTags = chipField(tags.path);
    await header.getByText('Subtype of Application Component', {exact: true}).waitFor();
    assert.equal(await stageField.locator('dt').textContent(), 'Current stage');
    await stageField.getByText('In service', {exact: true}).waitFor();
    assert.equal(await headerStatus.locator('dt').textContent(), status.label);
    await headerStatus.getByText(status.published.label, {exact: true}).waitFor();
    assert.equal(await headerTags.locator('dt').textContent(), 'Application tags');
    const tag = iri => headerTags.locator(`li[title="${iri}"]`);
    assert.equal(await headerTags.locator('li').count(), 2);
    for (const group of [tags.hosting, tags.delivery]) {
      assert.match((await tag(group.cloud).textContent()).trim(), /^Cloud\b/);
      await tag(group.cloud).getByText(group.label, {exact: true}).waitFor();
    }
    await language.selectOption('fr');
    await header.getByRole('heading', {name: 'Boutique en ligne', exact: true}).waitFor();
    await header.locator('.law-eyebrow').getByText('Application gérée', {exact: true}).waitFor();
    assert.equal(await stageField.locator('dt').textContent(), 'Étape actuelle');
    await stageField.getByText('En service', {exact: true}).waitFor();
    assert.equal(await headerStatus.locator('dt').textContent(), status.labelFr);
    await headerStatus.getByText('Publié', {exact: true}).waitFor();
    assert.equal(await headerTags.locator('dt').textContent(), 'Étiquettes d’application');
    for (const [term, group] of [[tags.hosting.cloud, 'Classification d’hébergement'], [tags.delivery.cloud, 'Canal de livraison']]) {
      assert.match((await tag(term).textContent()).trim(), /^Nuage\b/);
      await tag(term).getByText(group, {exact: true}).waitFor();
    }
    await statusField.getByRole('button', {name: 'Remove', exact: true}).click();
    await statusField.getByRole('button', {name: 'Apply', exact: true}).click();
    await headerStatus.waitFor({state: 'detached'});
    await undo.click();
    await headerStatus.getByText('Publié', {exact: true}).waitFor();
    const headerRdf = await downloaded(page, save);
    assert.equal(headerRdf, bilingual, 'The language switch and undo leave the canonical model unchanged');
    assert.equal(await openInModeller(gram, headerRdf, 'studio-fact-sheet-header.trig'), bilingual);
    await validate.click();
    await factTab(work, 'Validation').click();
    const missing = (await modellerFindings(gram)).find(finding => finding.focus === iri && finding.path === supportField.path);
    assert.equal(missing?.severity, 'Violation');
    const message = findings.getByRole('listitem').filter({has: page.getByRole('button', {name: `Go to ${supportField.label}`, exact: true})});
    await message.getByText('Violation', {exact: true}).waitFor();
    assert.equal(await message.locator('code').textContent(), missing.shape);
    assert.match(missing.message, /Web shop/);
    const normalizeAnonymousShape = text => text.trim().replace(/\(required by [\da-f]+\)\.$/i, '(required by an anonymous shape).');
    assert.equal(normalizeAnonymousShape(await message.locator('.law-finding-message').textContent()),
      normalizeAnonymousShape(`Violation · ${missing.message}`), 'The same English RDF label is quoted in both applications');
    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    await work.getByRole('link', {name: 'Customer', exact: true}).click();
    await header.getByRole('heading', {name: 'Customer', exact: true}).waitFor();
    assert.equal(await header.locator('.law-fact-summary').count(), 0, 'Assertions outside applicable shapes do not appear as chips');
    await openElement('Web shop');
    assert.equal(await language.inputValue(), 'en');
    console.log('ok    The authored fact-sheet header switches RDF languages, shows subtype and chips, and reopens unchanged in la-gram');

    const pilotPhase = iri + '/part/1c834cd3-ce0c-4fad-b81c-82513e947785';
    const activePhase = iri + '/part/live';
    const pilotStart = '2026-03-08+14:00';
    const date = value => literal(value, namedNode(XSD + 'date'));
    const phaseStatements = (resource, phaseStage, start, owner = iri) => [
      shopStatement(owner, lifecycle.phase, namedNode(resource)),
      shopStatement(resource, DCT + 'isPartOf', namedNode(owner)),
      shopStatement(resource, ARCH + 'inModel', namedNode(SHOP + 'model')),
      shopStatement(resource, stage.path, namedNode(phaseStage)),
      ...(start ? [shopStatement(resource, lifecycle.start, date(start))] : []),
    ];
    const added = [
      shopStatement(iri, lifecycle.assignment, namedNode(lifecycle.iri)),
      shopStatement(SHOP + 'customer', lifecycle.assignment, namedNode(lifecycle.iri)),
      ...phaseStatements(pilotPhase, stage.pilot, pilotStart),
      ...phaseStatements(activePhase, stage.live, '2031-02-03'),
      shopStatement(pilotPhase, lifecycle.end, date('2031-02-01')),
      shopStatement(pilotPhase, DCT + 'created', date('2021-05-06')),
    ];
    const timelineInput = await writeTrig([...quads(baseline), ...added]);
    const dated = await openInModeller(gram, timelineInput, 'studio-lifecycle.trig');
    assertShopEdit(baseline, dated, {added});
    await openWorkspace(dated, 'studio-lifecycle.trig');
    await openElement('Web shop');
    const region = work.getByRole('region', {name: 'Lifecycle', exact: true});
    const stagesList = region.getByRole('list', {name: lifecycle.label, exact: true});
    await stagesList.waitFor();
    const items = stagesList.getByRole('listitem');
    assert.deepEqual(await items.locator(':scope > strong').allTextContents(), ['Preparation', 'Pilot trial', 'In service', 'Retirement']);
    await stagesList.locator('[aria-current="step"]').getByText('In service', {exact: true}).waitFor();
    assert.equal(await stagesList.locator('[aria-current="step"]').count(), 1, 'The current stage is the asserted stage');
    const pilotTime = items.nth(1).locator('time[datetime="2026-03-08"]');
    assert.equal(await pilotTime.getAttribute('title'), pilotStart, 'The RDF date retains its recorded offset');
    assert.equal((await pilotTime.textContent()).trim(), 'Mar 8, 2026', 'Formatting preserves the recorded calendar day');
    assert.equal(await items.nth(1).locator('time[datetime="2031-02-01"]').count(), 1);
    assert.equal(await items.last().locator('time').count(), 0, 'An undated stage has no invented date');
    assert.equal(await region.locator('time[datetime="2021-05-06"]').count(), 0, 'An unshaped date stays outside the timeline');

    const pilotRecord = work.getByRole('article', {name: pilotPhase, exact: true});
    const startField = pilotRecord.locator(`form[data-path="${lifecycle.start}"]`);
    await startField.getByRole('textbox', {name: lifecycle.startLabel, exact: true}).fill('2026-03-10');
    await startField.getByRole('button', {name: 'Apply', exact: true}).click();
    await region.locator('time[datetime="2026-03-10"]').waitFor();
    await undo.click();
    await pilotTime.waitFor();
    const timelineRdf = await downloaded(page, save);
    assert.equal(timelineRdf, dated, 'Undo restores the exact dated model');
    assert.equal(await openInModeller(gram, timelineRdf, 'studio-lifecycle-returned.trig'), dated);
    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    await work.getByRole('link', {name: 'Payments', exact: true}).click();
    await stagesList.locator('[aria-current="step"]').getByText('Pilot trial', {exact: true}).waitFor();
    assert.equal(await region.locator('time').count(), 0, 'Dates belong to the element that records them');
    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    await work.getByRole('link', {name: 'Customer', exact: true}).click();
    await region.getByText('No lifecycle fields declared.', {exact: true}).waitFor();
    console.log('ok    The Studio-authored lifecycle timeline orders stages, preserves calendar dates and reopens unchanged in la-gram');

    async function openRoadmap() {
      await work.getByRole('link', { name: 'Reports', exact: true }).click();
      const button = work.getByRole('button', { name: 'Lifecycle roadmap', exact: true });
      if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
    }
    const roadmap = work.getByRole('table', { name: 'Lifecycle phases', exact: true });
    await openWorkspace(baseline, 'undated-roadmap.trig');
    await openRoadmap();
    await work.getByText('No recorded lifecycle phase dates in this model.', { exact: true }).waitFor();
    assert.equal(await roadmap.count(), 0);

    const paymentPhase = SHOP + 'payments/part/pilot';
    const reversedPhase = iri + '/part/reversed';
    const roadmapInput = await writeTrig([...quads(dated),
      ...phaseStatements(paymentPhase, stage.pilot, undefined, SHOP + 'payments'),
      shopStatement(paymentPhase, lifecycle.end, date('2027-06-01')),
      ...phaseStatements(reversedPhase, stage.pilot, '2029-09-01'),
      shopStatement(reversedPhase, lifecycle.end, date('2029-04-01')),
    ]);
    const roadmapRdf = await openInModeller(gram, roadmapInput, 'studio-roadmap.trig');
    await openWorkspace(roadmapRdf, 'studio-roadmap.trig');
    await openRoadmap();
    const windowLabel = work.getByText('2026-03-08 to 2031-02-03', { exact: true });
    await windowLabel.waitFor();
    await roadmap.waitFor();
    assert.equal(await roadmap.evaluate(table => getComputedStyle(table).borderCollapse), 'collapse');
    assert.equal(await roadmap.locator('tbody tr').count(), 4);
    const image = await checkReportImages(page, work, 'lifecycle-roadmap');
    assert.match(image.labels, /2026-03-08 to 2031-02-03/);
    assert.equal(image.bands, 4);
    const row = value => roadmap.getByRole('row').filter({
      has: page.getByRole('cell', { name: value, exact: true }),
    });
    const pilotBar = row(pilotStart).locator('.law-roadmap-marks rect');
    assert.equal(await pilotBar.getAttribute('x'), '2', 'The chart plots the recorded calendar day, including an offset');
    assert.ok(Number(await pilotBar.getAttribute('width')) > 0);
    assert.equal(await row('Payments').locator('.law-roadmap-marks line').count(), 1, 'An end-only record plots a point');
    assert.equal(await row('2031-02-03').locator('.law-roadmap-marks line').count(), 1, 'A start-only record plots a point');
    assert.equal(await row('2029-09-01').locator('.law-roadmap-marks rect').count(), 0);
    assert.equal(await row('2029-09-01').locator('.law-roadmap-marks line').count(), 2, 'A reversed interval stays two recorded dates');
    assert.equal(await roadmap.getByText('2021-05-06', { exact: true }).count(), 0, 'The unshaped date is outside the roadmap');

    await work.getByRole('button', { name: 'Show as a table', exact: true }).click();
    await row(paymentPhase).waitFor();
    const tableRows = await roadmap.locator('tr').evaluateAll(rows => rows.map(row =>
      [...row.cells].map(cell => cell.textContent.trim()).map(value => value === '—' ? '' : value)));
    const csv = await downloadedFile(page, work.getByRole('button', { name: 'Download CSV', exact: true }));
    assert.equal(csv.name, 'lifecycle-roadmap.csv');
    assert.equal(csv.text, tableRows.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n'));
    const savedReports = work.getByRole('region', { name: 'Saved reports', exact: true });
    await savedReports.getByRole('textbox', { name: 'Report name', exact: true }).fill('Phase dates');
    await savedReports.getByRole('button', { name: 'Save definition', exact: true }).click();
    await savedReports.getByText('Saved Phase dates.', { exact: true }).waitFor();
    await work.getByRole('button', { name: 'Show roadmap', exact: true }).click();
    await windowLabel.waitFor();
    await savedReports.getByRole('button', { name: 'Open report', exact: true }).press('Enter');
    await row(paymentPhase).waitFor();
    assert.equal(await roadmap.locator('.law-roadmap-band').count(), 0);
    await work.getByRole('button', { name: 'Show roadmap', exact: true }).click();
    await row(pilotStart).getByRole('link', { name: 'Web shop', exact: true }).press('Enter');
    await work.getByRole('heading', { name: 'Web shop', level: 1, exact: true }).waitFor();
    await startField.getByRole('textbox', { name: lifecycle.startLabel, exact: true }).fill('2026-03-10');
    await startField.getByRole('button', { name: 'Apply', exact: true }).click();
    await openRoadmap();
    await work.getByText('2026-03-10 to 2031-02-03', { exact: true }).waitFor();
    await undo.click();
    await windowLabel.waitFor();
    assert.equal(await downloaded(page, save), roadmapRdf);
    assert.equal(await openInModeller(gram, roadmapRdf, 'studio-roadmap-returned.trig'), roadmapRdf);
    console.log('ok    The Studio-authored lifecycle roadmap restores its table setting, follows the draft and round-trips its recorded dates');

    await qualifySubscriptions(page, work, gram, workspaceUrl, baseline, subscriptions);

    await openWorkspace(baseline, 'studio-relationship-form.trig');
    await openElement('Web shop');
    const realization = SHOP + 'web-shop-realizes-online-ordering';
    const relationship = work.locator(`.law-relations li[data-relationship="${realization}"]`);
    await relationship.getByRole('button', {name: 'Attributes', exact: true}).click();
    const priority = relationship.locator(`form[data-path="${relationshipPriority.path}"]`);
    await priority.getByRole('button', {name: 'Add value', exact: true}).click();
    await priority.getByRole('textbox', {name: relationshipPriority.label, exact: true}).fill('2.75');
    await priority.getByRole('button', {name: 'Apply', exact: true}).click();
    const prioritized = await downloaded(page, save);
    assertShopEdit(baseline, prioritized, {
      added: [shopStatement(realization, relationshipPriority.path, literal('2.75', namedNode(XSD + 'decimal')))],
      stamped: [realization],
    });
    assert.equal(await openInModeller(gram, prioritized, 'studio-relationship-priority.trig'), prioritized);
    console.log('ok    A Studio-authored relationship attribute edits the qualified resource and round-trips its exact RDF term');

    await openInModeller(gram, baseline, 'studio-extension.trig');
    await openWorkspace(baseline, 'studio-extension.trig');
    await openElement('Web shop');
    for (const responses of assetResponses) {
      for (const [assetIri, turtle] of assetFiles) {
        const response = responses.get(assetIri);
        assert.ok(response?.ok(), 'Browser resolves Studio asset by IRI: ' + assetIri);
        assert.ok((await response.body()).equals(Buffer.from(turtle)), 'Browser receives the exact generated asset: ' + assetIri);
      }
      const baseShapeResponse = [...responses.values()].find(response => new URL(response.url()).pathname.endsWith('/' + pinnedShapes));
      assert.ok(baseShapeResponse?.ok(), 'Browser resolves the bundled base shapes');
      assert.ok((await baseShapeResponse.body()).equals(pinnedShapeBytes), 'Browser receives the unchanged pinned base shapes');
    }

    const support = work.locator('section.law-panel').filter({
      has: page.getByRole('heading', {name: groupLabel, exact: true}),
    });
    await support.waitFor();
    assert.deepEqual(await support.locator(':scope > .law-field > .law-field-path').allTextContents(), [supportField.path, contactField.path]);
    assert.deepEqual((await support.locator(':scope > .law-field > h3').allTextContents()).map(text => text.replace(/\s*\*\s*$/, '').trim()),
      [supportField.label, contactField.label]);
    assert.ok((await compareFindings()).some(finding => finding.path === supportField.path && finding.severity === 'Violation'),
      'Both apps enforce the authored required field');

    const supportLevel = field(work, supportField.path);
    const levelInput = supportLevel.getByRole('textbox', {name: supportField.label, exact: true});
    const nested = support.locator('.law-nested-field');
    const displayName = nested.locator('form.law-field');
    const nameInput = displayName.getByRole('textbox', {name: contactName.label, exact: true});
    const level = 'Standard';
    const name = 'Support desk';
    await applyValue(supportLevel, levelInput, level);
    await nested.getByRole('button', {name: 'Add resource', exact: true}).click();
    await applyValue(displayName, nameInput, name);
    await factTab(work, 'Validation').click();
    await findings.getByText('Run Validate to see the current findings for this element.', { exact: true }).waitFor();
    await factTabs(work).getByRole('link').first().click();
    const edited = await downloaded(page, save);
    const contact = quads(edited).find(q => q.subject.value === iri && q.predicate.value === contactField.path)?.object;
    assert.equal(contact?.termType, 'NamedNode');
    assert.ok(contact.value.startsWith(iri + '/part/'));
    assertShopEdit(baseline, edited, {
      stamped: [iri, contact.value],
      added: [
        shopStatement(iri, supportField.path, literal(level)),
        shopStatement(iri, contactField.path, contact),
        shopStatement(contact.value, DCT + 'isPartOf', namedNode(iri)),
        shopStatement(contact.value, ARCH + 'inModel', namedNode(SHOP + 'model')),
        shopStatement(contact.value, contactName.path, literal(name)),
      ],
    });
    assert.equal(await openInModeller(gram, edited, 'studio-workspace-edit.trig'), edited);
    assert.ok((await compareFindings()).every(finding => finding.path !== supportField.path || finding.severity !== 'Violation'),
      'The workspace edit clears the authored required-field Violation');

    const newLabel = 'Managed online shop';
    const returned = await renameInCanvas(gram, SHOP + 'view-service-realization', iri, newLabel);
    assertShopEdit(edited, returned, {
      stamped: [iri],
      added: [shopStatement(iri, SKOS + 'prefLabel', literal(newLabel, 'en'))],
      removed: quads(edited).filter(q => isLabel(q, iri)),
    });
    await openWorkspace(returned, 'studio-modeller-edit.trig');
    await openElement(newLabel);
    assert.equal(await levelInput.inputValue(), level);
    assert.equal(await nameInput.inputValue(), name);
    assert.equal(await downloaded(page, save), returned);
    console.log('ok    Both apps load the Studio extension by IRI, share SHACL findings and preserve RDF in both directions');

    await work.getByRole('link', {name: 'Inventory', exact: true}).click();
    const grid = work.getByRole('grid', {name: 'Inventory', exact: true});
    const column = grid.getByRole('columnheader', {name: supportField.label, exact: true});
    const columns = work.getByRole('button', {name: 'Columns', exact: true});
    assert.equal(await column.count(), 0);
    await columns.click();
    await work.getByRole('checkbox', {name: supportField.label, exact: true}).check();
    await column.waitFor();
    await grid.getByRole('row', {name: new RegExp(newLabel)}).getByRole('gridcell', {name: level, exact: true}).waitFor();
    const actor = work.locator(`input[type="checkbox"][value="${AM4}BusinessActor"]`);
    await actor.check();
    await column.waitFor({state: 'detached'});
    await actor.uncheck();
    await column.waitFor();
    assert.equal(await downloaded(page, save), returned, 'Choosing an inventory column is view state');
    console.log('ok    The inventory can show an authored Studio column and the RDF saved by both apps');

    await columns.click();
    const supportCell = grid.getByRole('row', {name: new RegExp(newLabel)}).getByRole('gridcell', {name: level, exact: true});
    await supportCell.dblclick();
    const cellEditor = work.getByRole('dialog', {name: `Edit ${supportField.label}`, exact: true});
    const revisedLevel = 'Extended';
    await cellEditor.getByRole('textbox', {name: supportField.label, exact: true}).fill(revisedLevel);
    await cellEditor.getByRole('button', {name: 'Apply', exact: true}).click();
    await cellEditor.waitFor({state: 'hidden'});
    await grid.getByRole('gridcell', {name: revisedLevel, exact: true}).waitFor();
    const gridEdit = await downloaded(page, save);
    assertShopEdit(returned, gridEdit, {
      stamped: [iri],
      removed: [shopStatement(iri, supportField.path, literal(level))],
      added: [shopStatement(iri, supportField.path, literal(revisedLevel))],
    });
    assert.equal(await openInModeller(gram, gridEdit, 'studio-grid-edit.trig'), gridEdit);
    console.log('ok    A Studio-authored grid edit saves its exact RDF value and reopens byte for byte in la-gram');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyShaclEditors(workspaceUrl, modellerUrl, original) {
  const namespace = 'https://example.org/acme/form-test#';
  const budgetDatatype = 'http://www.w3.org/2001/XMLSchema#decimal';
  const shapesPath = 'assets/archimate4/archimate4-element-shapes.ttl';
  const shapesOverlay = await readFile(new URL('../tests/fixtures/shacl-browser-editor-shapes.ttl', import.meta.url), 'utf8');
  const pinnedShapes = await readFile('node_modules/@linked.archi/kernel/' + shapesPath, 'utf8');
  const page = await browser.newPage();
  const gram = await browser.newPage();
  try {
    const originalShapes = new Map();
    // Give these two sessions the same authored shapes without changing the shipped metamodel.
    for (const app of [page, gram]) {
      app.on('pageerror', error => errors.push(error.message));
      await app.route(url => url.pathname.endsWith('/' + shapesPath), async route => {
        const response = await route.fetch();
        if (!response.ok()) return route.fulfill({ response });
        const text = await response.text();
        originalShapes.set(app, text);
        return route.fulfill({ contentType: 'text/turtle', body: text + '\n' + shapesOverlay });
      });
    }
    await page.goto(workspaceUrl);
    await gram.goto(modellerUrl);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const work = page.locator('la-workspace');
    const openWebShop = async () => {
      await work.locator('input[type=file]:enabled').waitFor();
      await work.getByRole('link', { name: 'Inventory', exact: true }).click();
      await work.getByRole('link', { name: 'Web shop', exact: true }).click();
    };
    await openWebShop();
    const support = field(work, namespace + 'supportApplication');
    await support.getByRole('button', { name: 'Add value', exact: true }).click();
    const picker = support.getByRole('combobox', { name: 'Support application', exact: true });
    assert.equal(await picker.locator('option[value="' + SHOP + 'customer"]').count(), 0);
    await picker.selectOption({ label: 'Payments' });
    await support.getByRole('button', { name: 'Apply', exact: true }).click();

    const budget = field(work, namespace + 'serviceBudget');
    await budget.getByRole('button', { name: 'Add value', exact: true }).click();
    const amount = '123456789.123456789';
    const input = budget.getByRole('textbox', { name: 'Service budget', exact: true });
    assert.equal(await input.getAttribute('inputmode'), 'decimal');
    await input.fill(amount);
    await budget.getByRole('button', { name: 'Apply', exact: true }).click();

    const edited = await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true }));
    assertShopEdit(original, edited, {
      stamped: [SHOP + 'web-shop'],
      added: [
        shopStatement(SHOP + 'web-shop', namespace + 'supportApplication', namedNode(SHOP + 'payments')),
        shopStatement(SHOP + 'web-shop', namespace + 'serviceBudget', literal(amount, namedNode(budgetDatatype))),
      ],
    });
    const reopened = await openInModeller(gram, edited, 'shacl-editors.trig');
    assert.ok(originalShapes.get(page) === pinnedShapes, 'Workspace loaded the pinned ArchiMate shapes');
    assert.ok(originalShapes.get(gram) === pinnedShapes, 'la-gram loaded the same pinned ArchiMate shapes');
    assert.deepEqual(snapshot(reopened), snapshot(edited));
    assert.ok((await modellerFindings(gram)).every(finding => finding.severity !== 'Violation'));

    await openFile(work, 'shacl-editors-reopened.trig', reopened);
    await work.locator('input[type=file]:enabled').waitFor();
    await openWebShop();
    assert.equal(await picker.inputValue(), SHOP + 'payments');
    assert.equal(await input.inputValue(), amount);
    assert.equal(await downloaded(page, work.getByRole('button', { name: 'Save RDF', exact: true })), edited);
    console.log('ok    Authored SHACL class picker and typed decimal preserve exact RDF through both applications');
    await qualifyNestedForms({ page, gram, work, openWebShop, base: edited, namespace });
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

async function qualifyNestedForms({ page, gram, work, openWebShop, base, namespace }) {
  const owner = SHOP + 'web-shop';
  const otherOwner = SHOP + 'payments';
  const model = namedNode(SHOP + 'model');
  const detailsPath = namespace + 'serviceDetails';
  const windowPath = namespace + 'window';
  const details = work.locator(`.law-nested-field[data-path="${detailsPath}"]`);
  const window = work.locator(`.law-nested-field[data-path="${windowPath}"]`);
  const save = work.getByRole('button', { name: 'Save RDF', exact: true });
  const undo = work.getByRole('button', { name: 'Undo', exact: true });
  const redo = work.getByRole('button', { name: 'Redo', exact: true });
  const scalar = path => work.locator('form.law-field').filter({
    has: page.locator('.law-field-path').filter({ hasText: path }),
  });
  const nameField = scalar(namespace + 'contactName');
  const startField = scalar(namespace + 'starts');
  const contact = 'Équipe de service';
  const capacity = '32';
  const startDate = '2026-11-25';
  const xsd = 'http://www.w3.org/2001/XMLSchema#';
  const addResource = section => section.getByRole('button', { name: 'Add resource', exact: true });

  async function setNestedValue(path, label, value, language) {
    const form = scalar(path);
    const control = form.getByRole('textbox', { name: label, exact: true });
    if (!await control.count()) await form.getByRole('button', { name: 'Add value', exact: true }).click();
    await control.fill(value);
    if (language) await form.getByRole('textbox', { name: 'Language', exact: true }).fill(language);
    await form.getByRole('button', { name: 'Apply', exact: true }).click();
  }

  await work.locator('input[type=file]:enabled').waitFor();
  assert.ok(await undo.isDisabled(), 'Nested creation starts from a saved base');
  await addResource(details).click();
  await nameField.waitFor();
  await undo.click();
  await nameField.waitFor({ state: 'detached' });
  assert.ok(await undo.isDisabled(), 'One undo removes the new resource and its parent link');
  await redo.click();
  await nameField.waitFor();

  await setNestedValue(namespace + 'contactName', 'Contact name', contact, 'fr');
  await setNestedValue(namespace + 'capacity', 'Capacity', capacity);
  await addResource(window).click();
  await startField.waitFor();
  await setNestedValue(namespace + 'starts', 'Starts', startDate);

  await work.getByRole('link', { name: /^Review changes/ }).click();
  const delta = await downloaded(page, work.getByRole('button', { name: 'Download change set', exact: true }));
  const edited = await downloaded(page, save);
  assertChangeSet(base, delta, edited);
  const statements = quads(edited);
  const childOf = (parent, path) => {
    const links = statements.filter(q => q.subject.value === parent && q.predicate.value === path);
    assert.equal(links.length, 1, 'The authored property has one linked resource');
    assert.equal(links[0].object.termType, 'NamedNode');
    const child = links[0].object.value;
    assert.ok(child.startsWith(parent + '/part/'), `Kernel-minted part IRI ${child} is scoped to ${parent}`);
    assert.match(child.slice((parent + '/part/').length), /^[\da-f-]+$/i);
    return child;
  };
  const detailIri = childOf(owner, detailsPath);
  const windowIri = childOf(detailIri, windowPath);
  assertShopEdit(base, edited, {
    stamped: [owner, detailIri, windowIri],
    added: [
      shopStatement(owner, detailsPath, namedNode(detailIri)),
      shopStatement(detailIri, DCT + 'isPartOf', namedNode(owner)),
      shopStatement(detailIri, ARCH + 'inModel', model),
      shopStatement(detailIri, namespace + 'contactName', literal(contact, 'fr')),
      shopStatement(detailIri, namespace + 'capacity', literal(capacity, namedNode(xsd + 'integer'))),
      shopStatement(detailIri, windowPath, namedNode(windowIri)),
      shopStatement(windowIri, DCT + 'isPartOf', namedNode(detailIri)),
      shopStatement(windowIri, ARCH + 'inModel', model),
      shopStatement(windowIri, namespace + 'starts', literal(startDate, namedNode(xsd + 'date'))),
    ],
  });
  const returned = await openInModeller(gram, edited, 'nested-owned.trig');
  assert.equal(returned, edited, 'la-gram preserves the full nested RDF dataset');
  assert.ok((await modellerFindings(gram)).every(finding => finding.severity !== 'Violation'));
  await openFile(work, 'nested-owned-returned.trig', returned);
  await openWebShop();
  assert.equal(await nameField.getByRole('textbox', { name: 'Contact name', exact: true }).inputValue(), contact);
  assert.equal(await startField.getByRole('textbox', { name: 'Starts', exact: true }).inputValue(), startDate);
  assert.equal(await downloaded(page, save), edited);
  console.log('ok    Owned nested SHACL forms preserve typed, language-tagged RDF through both applications');

  await work.locator('input[type=file]:enabled').waitFor();
  await window.getByRole('button', { name: 'Remove resource', exact: true }).click();
  await startField.waitFor({ state: 'detached' });
  await undo.click();
  await startField.waitFor();
  assert.equal(await downloaded(page, save), edited, 'Undo restores the owned leaf and all of its statements');

  const sharedEdge = shopStatement(otherOwner, detailsPath, namedNode(detailIri));
  const sharedInput = `${edited}\n<${SHOP}graph/semantic> { <${otherOwner}> <${detailsPath}> <${detailIri}> . }\n`;
  const shared = await openInModeller(gram, sharedInput, 'nested-shared.trig');
  assertShopEdit(edited, shared, { added: [sharedEdge] });
  await openFile(work, 'nested-shared.trig', shared);
  await openWebShop();
  const unlink = details.getByRole('button', { name: 'Unlink resource', exact: true });
  await unlink.waitFor();
  assert.equal(await details.getByRole('button', { name: 'Remove resource', exact: true }).count(), 0);
  assert.equal(await details.getByRole('textbox', { name: 'Contact name', exact: true }).count(), 0);
  await details.getByText('RDF · Turtle', { exact: true }).click();
  await details.getByText(contact, { exact: false }).first().waitFor();
  await unlink.click();
  const unlinked = await downloaded(page, save);
  assertShopEdit(shared, unlinked, {
    stamped: [owner],
    removed: [shopStatement(owner, detailsPath, namedNode(detailIri))],
  });
  assert.equal(await openInModeller(gram, unlinked, 'nested-unlinked.trig'), unlinked);
  assert.ok((await modellerFindings(gram)).every(finding => finding.severity !== 'Violation'));
  console.log('ok    Unlinking a shared nested resource keeps its RDF and the other parent’s reference');
}

async function modellerFindings(gram) {
  await gram.waitForFunction(() => !window.__LA_GRAM_APP__.validationPending());
  return gram.evaluate(async () => {
    const app = window.__LA_GRAM_APP__;
    const bus = app.components.eventBus;
    let results;
    const take = event => { results = event.detail.results; };
    bus.on('validation-updated', take);
    try {
      await app.runValidation();
      if (!results) throw new Error('No modeller validation report was published');
      return results.map(result => ({
        focus: result.focusNode.value,
        path: result.resultPath.value,
        shape: (result.withinShape ?? result.sourceShape).value,
        severity: result.severity,
        message: result.message,
      }));
    } finally {
      bus.off('validation-updated', take);
    }
  });
}

async function qualifyStudioBrowserExtension(workspaceUrl, modellerUrl, original, studioDirectory) {
  const extension = await authorStudioBrowserExtension(browser, workspaceUrl, studioDirectory);
  const requested = new Map([...extension.files].map(([iri, text]) => {
    const url = new URL(iri);
    url.hash = '';
    studioAssets.set(url.pathname, text);
    return [url.href, text];
  }));
  const iri = SHOP + 'payments';
  const statements = quads(original).filter(q => q.subject.value !== iri || q.predicate.value !== RDF + 'type' ||
    q.object.value !== AM4 + 'ApplicationComponent');
  const declaredBase = statements.find(q => q.predicate.value === MODEL_CONFORMANCE);
  statements.push(quad(declaredBase.subject, declaredBase.predicate, namedNode(extension.edition.metamodelIri), declaredBase.graph));
  statements.push(shopStatement(iri, RDF + 'type', namedNode(extension.typeIri)));
  const input = await writeTrig(statements);
  const [page, gram] = await Promise.all([browser.newPage(), browser.newPage()]);
  const responses = [page, gram].map(app => {
    const found = new Map();
    app.on('pageerror', error => errors.push(error.message));
    app.on('response', response => { if (requested.has(response.url())) found.set(response.url(), response); });
    return found;
  });
  const work = page.locator('la-workspace');
  const save = work.getByRole('button', { name: 'Save RDF', exact: true });
  const openPayments = async () => {
    await work.getByRole('link', { name: 'Inventory', exact: true }).click();
    await work.getByRole('link', { name: 'Payments', exact: true }).click();
    await work.locator('.law-eyebrow').getByText(extension.typeLabel, { exact: true }).waitFor();
  };
  const atField = finding => finding.focus === iri && finding.path === extension.fieldIri;
  try {
    const url = new URL(modellerUrl);
    url.searchParams.set('assets', 'bundled-first');
    await Promise.all([page.goto(workspaceUrl), gram.goto(url.href)]);
    await gram.waitForFunction(() => window.__LA_GRAM_APP__ && window.__LA_GRAM_UI__);
    const canonical = await openInModeller(gram, input, 'studio-browser.trig');
    await openFile(work, 'studio-browser.trig', canonical);
    await work.getByRole('link', { name: 'Administration', exact: true }).click();
    const entry = work.locator('section.law-panel').filter({
      has: page.getByText(extension.edition.metamodelIri, { exact: true }),
    });
    await entry.getByText('Loaded', { exact: true }).waitFor();
    assert.deepEqual(await entry.locator('dl dd').allTextContents(), [extension.edition.version, 'Loaded']);
    for (const app of responses) {
      assert.deepEqual(new Set(app.keys()), new Set(requested.keys()));
      for (const [iri, response] of app) assert.equal(await response.text(), requested.get(iri));
    }

    await openPayments();
    await work.getByRole('heading', { name: extension.groupLabel, exact: true }).waitFor();
    const required = (await modellerFindings(gram)).find(atField);
    assert.equal(required?.severity, 'Violation');
    await work.getByRole('button', { name: 'Validate', exact: true }).click();
    await factTab(work, 'Validation').click();
    const finding = work.getByRole('listitem').filter({
      has: page.getByRole('button', { name: `Go to ${extension.fieldLabel}`, exact: true }),
    });
    await finding.getByText('Violation', { exact: true }).waitFor();
    assert.equal(await finding.locator('code').textContent(), required.shape);
    await finding.getByRole('button', { name: `Go to ${extension.fieldLabel}`, exact: true }).click();
    const property = field(work, extension.fieldIri);
    const value = property.getByRole('textbox', { name: extension.fieldLabel, exact: true });
    if (!await value.count()) await property.getByRole('button', { name: 'Add value', exact: true }).click();
    await value.fill('Standard');
    await property.getByRole('button', { name: 'Apply', exact: true }).click();
    const outbound = await downloaded(page, save);
    const first = shopStatement(iri, extension.fieldIri, literal('Standard'));
    assertShopEdit(canonical, outbound, { stamped: [iri], added: [first] });
    assert.equal(await openInModeller(gram, outbound, 'studio-browser-workspace.trig'), outbound);
    assert.ok(!(await modellerFindings(gram)).some(atField));

    await gram.evaluate(iri => {
      window.__LA_GRAM_UI__.showBottomTab('properties');
      window.__LA_GRAM_UI__.selectConcept(iri);
    }, iri);
    const properties = gram.locator('property-panel');
    await properties.locator('.vtab[data-tab="properties"]').click();
    const row = properties.locator(`.property-row[data-predicate="${extension.fieldIri}"]`);
    await row.getByText(extension.fieldLabel, { exact: true }).waitFor();
    const modellerField = row.locator('.property-value');
    await modellerField.fill('Extended');
    await modellerField.press('Tab');
    const inbound = await gram.evaluate(() => window.__LA_GRAM_APP__.saveModel('trig').text);
    assertShopEdit(outbound, inbound, { stamped: [iri], removed: [first],
      added: [shopStatement(iri, extension.fieldIri, literal('Extended'))] });
    await openFile(work, 'studio-browser-modeller.trig', inbound);
    await openPayments();
    assert.equal(await value.inputValue(), 'Extended');
    assert.equal(await downloaded(page, save), inbound);
    await work.getByRole('button', { name: 'Validate', exact: true }).click();
    await factTab(work, 'Validation').click();
    const report = work.locator('section.law-panel').filter({
      has: page.getByRole('heading', { name: 'Validation findings', exact: true }),
    });
    await report.getByRole('list').or(report.getByText('No validation findings for this element.', { exact: true })).waitFor();
    assert.equal(await finding.count(), 0);
    console.log('ok    A browser-authored Studio extension validates and round-trips its edited field in both tools');
  } finally {
    await Promise.all([page.close(), gram.close()]);
  }
}

function removedWith(text, resources) {
  const iris = new Set(resources.map(name => SHOP+name));
  return quads(text).filter(q => q.graph.value !== SHOP+'graph/provenance'
    && ![DCT+'created', DCT+'modified'].includes(q.predicate.value)
    && (iris.has(q.subject.value) || iris.has(q.object.value)));
}

async function qualifyHierarchy(page, work, gram, original) {
  const name = 'New checkout subsystem';
  const source = SHOP + 'web-shop';
  const parent = SHOP + 'payments';
  const type = AM4 + 'Composition';
  const save = work.getByRole('button', {name: 'Save RDF', exact: true});
  const add = work.locator('.law-add-relation');
  await openFile(work, 'w04-hierarchy.trig', original);
  await save.waitFor();
  await work.getByRole('link', {name: 'Inventory', exact: true}).click();
  await work.getByRole('grid').getByRole('link', {name: 'Web shop', exact: true}).click();
  await add.locator('summary').click();
  await add.getByLabel('Relationship type', {exact: true}).selectOption(type);
  await add.getByRole('checkbox', {name: 'Create a new target', exact: true}).check();
  await add.getByLabel('New target type', {exact: true}).selectOption(AM4 + 'ApplicationComponent');
  await add.getByRole('textbox', {name: 'New target name', exact: true}).fill(name);
  await add.getByRole('button', {name: 'Add relationship', exact: true}).click();
  const createdLink = work.locator('.law-relations').getByRole('link', {name, exact: true});
  await createdLink.waitFor();
  await work.getByRole('button', {name: 'Undo', exact: true}).click();
  await createdLink.waitFor({state: 'detached'});
  assert.equal(await work.getByRole('button', {name: 'Undo', exact: true}).isDisabled(), true, 'Target and relationship undo together');
  await work.getByRole('button', {name: 'Redo', exact: true}).click();
  await createdLink.waitFor();
  const created = await downloaded(page, save);
  const statements = quads(created);
  const child = statements.find(q => q.predicate.value === SKOS + 'prefLabel' && q.object.value === name).subject.value;
  const relationship = statements.find(q => q.predicate.value === ARCH + 'target' && q.object.value === child).subject.value;
  const ends = from => [
    shopStatement(from, AM4 + 'composedOf', namedNode(child)),
    shopStatement(from, AM4 + 'qualifiedComposition', namedNode(relationship)),
    shopStatement(relationship, ARCH + 'source', namedNode(from)),
    shopStatement(relationship, RDF + 'reifies', quad(namedNode(from), namedNode(AM4 + 'composedOf'), namedNode(child))),
  ];
  assertShopEdit(original, created, {
    added: [...ends(source), shopStatement(child, RDF + 'type', namedNode(AM4 + 'ApplicationComponent')),
      shopStatement(child, SKOS + 'prefLabel', literal(name, 'en')), shopStatement(child, ARCH + 'inModel', namedNode(SHOP + 'model')),
      shopStatement(relationship, RDF + 'type', namedNode(type)), shopStatement(relationship, ARCH + 'target', namedNode(child)),
      shopStatement(relationship, ARCH + 'inModel', namedNode(SHOP + 'model'))],
    stamped: [child, relationship, source],
  });

  const tree = work.locator('.law-hierarchy');
  await tree.locator('summary').first().click();
  await tree.getByRole('link', {name, exact: true}).click();
  await work.getByRole('heading', {name, exact: true, level: 1}).waitFor();
  if (!await tree.evaluate(node => node.open)) await tree.locator('summary').first().click();
  await tree.getByRole('link', {name: 'Web shop', exact: true}).waitFor();
  await tree.getByRole('button', {name: 'Change parent', exact: true}).click();
  const select = tree.getByLabel('New parent', {exact: true});
  assert.equal(await select.locator(`option[value="${child}"]`).count(), 0, 'An element cannot become its own parent');
  assert.equal(await select.locator(`option[value="${source}"]`).count(), 0, 'The existing parent stays out of the choices');
  await select.selectOption(parent);
  await tree.getByRole('button', {name: 'Apply', exact: true}).click();
  await tree.getByRole('link', {name: 'Payments', exact: true}).waitFor();
  const moved = await downloaded(page, save);
  assertShopEdit(created, moved, { added: ends(parent), removed: ends(source), stamped: [relationship, source, parent] });
  assert.equal(await openInModeller(gram, moved, 'w04-reparented.trig'), moved);
  console.log('ok    Type-first target creation undoes as one edit and reparenting preserves the relationship IRI and exact RDF');
}

async function qualifyReadOnlyDerivation(page, work, gram, original) {
  const derived = SHOP + 'derived-ordering-relationship';
  const premise = SHOP + 'web-shop-realizes-online-ordering';
  const rules = 'https://meta.linked.archi/archimate4/derivation#';
  const input = await writeTrig([...quads(original),
    shopStatement(derived, RDF + 'type', namedNode(AM4 + 'Serving')),
    shopStatement(derived, ARCH + 'source', namedNode(SHOP + 'web-shop')),
    shopStatement(derived, ARCH + 'target', namedNode(SHOP + 'place-order')),
    shopStatement(derived, rules + 'derivationCertainty', namedNode(rules + 'Valid')),
    shopStatement(derived, PROV + 'wasDerivedFrom', namedNode(premise)),
  ]);
  const canonical = await openInModeller(gram, input, 'w04-derived-relationship.trig');
  await openFile(work, 'w04-derived-relationship.trig', canonical);
  await work.getByRole('button', {name: 'Save RDF', exact: true}).waitFor();
  await work.getByRole('link', {name: 'Inventory', exact: true}).click();
  await work.getByRole('grid').getByRole('link', {name: 'Web shop', exact: true}).click();
  const relation = work.locator(`.law-relations li[data-relationship="${derived}"]`);
  await relation.getByText('Derived · read-only', {exact: true}).click();
  await relation.getByText(premise, {exact: true}).waitFor();
  assert.equal(await relation.getByRole('button').count(), 0);
  assert.equal(await downloaded(page, work.getByRole('button', {name: 'Save RDF', exact: true})), canonical);
  console.log('ok    Derived relationships disclose their premises, remain read-only and preserve the canonical RDF');
}

async function qualifyShopEdits(page, work, gram, original) {
  const save = async () => {
    const text = await downloaded(page, work.getByRole('button', {name:'Save RDF', exact:true}));
    await work.locator('.law-filebar .law-primary:not([disabled])').waitFor();
    return text;
  };
  const review = () => work.getByRole('link', {name:/^Review changes/}).click();
  const element = async name => {
    await work.getByRole('link', {name:'Inventory', exact:true}).click();
    await work.getByRole('link', {name, exact:true}).click();
    await work.getByRole('heading', {level:1, name, exact:true}).waitFor();
  };
  await openFile(work, 'w04-shop.trig', original);
  await work.locator('.law-status').getByText('Acme online shop', {exact:false}).waitFor();
  await work.getByRole('link', {name:'Inventory', exact:true}).click();
  await work.getByRole('button', {name:'Create', exact:true}).click();
  const create = work.locator('form').filter({has:page.getByLabel('Name', {exact:true})});
  const name = 'Checkout component';
  await create.getByLabel('Name', {exact:true}).fill(name);
  await create.getByLabel('Type', {exact:true}).selectOption(AM4+'ApplicationComponent');
  await create.getByRole('button', {name:'Create', exact:true}).click();
  await work.getByRole('link', {name, exact:true}).click();
  const component = await work.getByRole('complementary', { name: 'Element context', exact: true })
    .locator('section').filter({ has: page.getByRole('heading', { name: 'IRI', exact: true }) }).locator('code').innerText();
  assert.match(component, /\/element\/[\da-f-]+$/);
  const service = SHOP+'card-payment';
  const addRelation = work.locator('.law-add-relation');
  await addRelation.locator('summary').click();
  await addRelation.getByLabel('Relationship type', {exact:true}).selectOption(AM4+'Realization');
  await addRelation.getByLabel('Target', {exact:true}).selectOption(service);
  assert.equal(await addRelation.locator(`option[value="${SHOP}customer"]`).count(), 0, 'Disallowed endpoints stay out of the picker');
  await work.getByRole('button', {name:'Add relationship', exact:true}).click();
  await work.locator('.law-relations').getByRole('link', {name:'Card payment', exact:true}).waitFor();

  await review();
  await work.getByRole('heading', {name:'Changes by element', exact:true}).waitFor();
  await work.getByRole('heading', {name, exact:true}).waitFor();
  await work.getByText('Linked.Archi Workspace 0.0.0', {exact:false}).first().waitFor();
  const changeSet = await downloaded(page, work.getByRole('button', {name:'Download change set', exact:true}));
  const created = await save();
  const relation = quads(created).find(q => q.predicate.value === ARCH+'source' && q.object.value === component)?.subject.value;
  assert.match(relation ?? '', /\/relationship\/[\da-f-]+$/);
  const direct = quad(namedNode(component), namedNode(AM4+'realizes'), namedNode(service));
  assertShopEdit(original, created, {
    stamped: [component, relation],
    added: [
      shopStatement(component, RDF+'type', namedNode(AM4+'ApplicationComponent')),
      shopStatement(component, SKOS+'prefLabel', literal(name, 'en')),
      shopStatement(component, ARCH+'inModel', namedNode(SHOP+'model')),
      shopStatement(component, AM4+'realizes', namedNode(service)),
      shopStatement(component, AM4+'qualifiedRealization', namedNode(relation)),
      shopStatement(relation, RDF+'type', namedNode(AM4+'Realization')),
      shopStatement(relation, ARCH+'source', namedNode(component)),
      shopStatement(relation, ARCH+'target', namedNode(service)),
      shopStatement(relation, ARCH+'inModel', namedNode(SHOP+'model')),
      shopStatement(relation, RDF+'reifies', direct),
    ],
  });
  assertChangeSet(original, changeSet, created);
  assert.ok(quads(created).some(q => q.graph.value === SHOP+'graph/provenance'
    && q.predicate.value === PROV+'wasAssociatedWith' && q.object.value.startsWith('https://app.linked.archi/workspace/')));
  assert.equal(await openInModeller(gram, created, 'w04-created.trig'), created);
  assert.ok((await modellerFindings(gram)).every(finding => finding.severity !== 'Violation'));
  console.log('ok    Workspace create and relate, provenance, exact reapplication of the draft and modeller reopen');

  await element('Web shop');
  await work.getByText('Change type', {exact:true}).click();
  const typeForm = work.locator('details').filter({has:page.getByText('Change type', {exact:true})});
  await typeForm.getByLabel('Type', {exact:true}).selectOption(AM4+'Meaning');
  const preview = typeForm.getByRole('status');
  await preview.getByText(/Realization.*Online ordering/).waitFor();
  await preview.getByText(/Serving.*Card payment/).waitFor();
  await typeForm.getByRole('button', {name:'Apply', exact:true}).click();
  await work.locator('.law-eyebrow').getByText('Meaning', {exact:true}).waitFor();
  await work.getByRole('button', {name:'Undo', exact:true}).click();
  await work.locator('.law-eyebrow').getByText('Application Component', {exact:true}).waitFor();
  await work.getByRole('button', {name:'Redo', exact:true}).click();
  await work.locator('.law-eyebrow').getByText('Meaning', {exact:true}).waitFor();
  await review();
  const findings = work.locator('section.law-panel').filter({has:page.getByRole('heading', {name:'Validation findings', exact:true})});
  await findings.getByText('Violation', {exact:true}).first().waitFor();
  const retyped = await save();
  assertShopEdit(created, retyped, {
    stamped: [SHOP+'web-shop'],
    removed: [shopStatement(SHOP+'web-shop', RDF+'type', namedNode(AM4+'ApplicationComponent'))],
    added: [shopStatement(SHOP+'web-shop', RDF+'type', namedNode(AM4+'Meaning'))],
  });
  assert.equal(await openInModeller(gram, retyped, 'w04-retyped.trig'), retyped);
  const violations = (await modellerFindings(gram)).filter(finding => finding.severity === 'Violation');
  for (const name of ['card-payment-serves-web-shop', 'web-shop-realizes-online-ordering']) {
    assert.ok(violations.some(finding => finding.focus === SHOP+name), 'The modeller flags '+name);
  }
  assert.equal(await findings.getByText('Violation', {exact:true}).count(), violations.length);
  for (const finding of violations) {
    assert.ok((await findings.innerText()).includes(finding.message), finding.message);
  }
  console.log('ok    Type preview, undo/redo and retained relationships give the same SHACL violations in both apps');

  await element('Card payment');
  const served = work.locator('.law-relations li').filter({has:page.getByRole('link', {name:'Web shop', exact:true})});
  await served.getByRole('button', {name:'Remove', exact:true}).click();
  await served.waitFor({state:'detached'});
  await factTab(work, 'Validation').click();
  await work.locator('.law-fact-main:visible .law-finding-message')
    .or(work.getByText('No validation findings for this element.', { exact: true })).first().waitFor();
  await factTabs(work).getByRole('link').first().click();
  await work.getByRole('button', {name:'Undo', exact:true}).click();
  await served.waitFor();
  await work.getByRole('button', {name:'Redo', exact:true}).click();
  await served.waitFor({state:'detached'});
  const unlinked = await save();
  const removedLink = removedWith(retyped, ['card-payment-serves-web-shop', 'link-card-payment-serves-web-shop']);
  removedLink.push(shopStatement(service, AM4+'serves', namedNode(SHOP+'web-shop')));
  assertShopEdit(retyped, unlinked, {
    stamped: [service, SHOP+'card-payment-serves-web-shop', SHOP+'view-service-realization'],
    removed: removedLink,
  });
  assert.equal(await openInModeller(gram, unlinked, 'w04-unlinked.trig'), unlinked);

  await element('Web shop');
  await work.getByRole('button', {name:'Delete', exact:true}).click();
  await work.locator('.law-alert').filter({hasText:'Delete Web shop'}).getByRole('button', {name:'Delete', exact:true}).click();
  await work.getByRole('heading', {name:'Inventory', exact:true}).waitFor();
  assert.equal(await work.getByRole('link', {name:'Web shop', exact:true}).count(), 0);
  const deleted = await save();
  assertShopEdit(unlinked, deleted, {
    stamped: [SHOP+'web-shop', SHOP+'shop-team', SHOP+'web-shop-realizes-online-ordering',
      SHOP+'shop-team-associated-with-web-shop', SHOP+'view-service-realization',
      SHOP+'hosting', SHOP+'hosting-serves-web-shop', SHOP+'shop-server', SHOP+'shop-server-realizes-web-shop'],
    removed: removedWith(unlinked, [
      'web-shop', 'node-web-shop', 'web-shop-realizes-online-ordering', 'link-web-shop-realizes-online-ordering',
      'shop-team-associated-with-web-shop', 'link-shop-team-associated-with-web-shop',
      'hosting-serves-web-shop', 'shop-server-realizes-web-shop',
    ]),
  });
  assert.equal(await openInModeller(gram, deleted, 'w04-deleted.trig'), deleted);
  console.log('ok    Relationship and element deletion remove exactly their RDF and drawn occurrences on reopen');

  // Remove an element from the model through la-gram's canvas command, including its other views.
  await gram.evaluate(view => window.__LA_GRAM_APP__.session.openView(view), SHOP+'view-service-realization');
  const customer = gram.locator('.djs-shape[data-element-id="'+SHOP+'customer"]');
  await customer.click();
  await gram.locator('.djs-context-pad .context-pad-delete-model').click();
  await gram.locator('.la-dialog').getByRole('button', {name:'Delete from model', exact:true}).click();
  await customer.waitFor({state:'detached'});
  const returned = await gram.evaluate(() => window.__LA_GRAM_APP__.saveModel('trig').text);
  assertShopEdit(deleted, returned, {
    stamped: [SHOP+'customer', SHOP+'gift-wrapping', SHOP+'view-service-realization', SHOP+'view-who-is-who',
      SHOP+'customer-assigned-to-place-order', SHOP+'gift-wrapping-serves-customer'],
    removed: removedWith(deleted, [
      'customer', 'node-customer', 'customer-assigned-to-place-order', 'link-customer-assigned-to-place-order',
      'gift-wrapping-serves-customer', 'link-gift-wrapping-serves-customer',
    ]),
  });
  await openFile(work, 'w04-modeller.trig', returned);
  await work.getByRole('link', {name:'Inventory', exact:true}).click();
  await work.getByRole('heading', {name:'Inventory', exact:true}).waitFor();
  await work.getByRole('link', {name:'Checkout component', exact:true}).waitFor();
  await work.getByRole('link', {name:'Customer', exact:true}).waitFor({state:'detached'});
  assert.equal(await save(), returned);
  console.log('ok    Workspace reopens the modeller canvas deletion byte for byte');
}
try{
  const page=await browser.newPage();page.on('dialog',d=>d.accept());
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(`http://127.0.0.1:${host.address().port}/dist-site/`);
  const work=page.locator('la-workspace');
  await work.locator('.law-status').getByText('Acme online shop', {exact:false}).waitFor();
  const original=await downloaded(page,work.getByRole('button',{name:'Save RDF',exact:true}));
  assert.equal(original,await readFile('node_modules/@linked.archi/kernel/fixtures/interoperability/archimate4-demo.trig','utf8'));
  console.log('ok    ArchiMate default and canonical no-edit download');
  await work.getByRole('link',{name:'Inventory',exact:true}).click();
  await work.getByRole('link',{name:'Web shop',exact:true}).click();
  await work.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  await work.getByRole('heading',{name:'Documentation',exact:true}).waitFor();
  const label=field(work,SKOS+'prefLabel');
  await label.locator('textarea').first().fill('Workspace shop');await label.getByRole('button',{name:'Apply',exact:true}).click();
  await work.getByRole('heading',{level:1,name:'Workspace shop',exact:true}).waitFor();
  await work.getByRole('button',{name:'Undo',exact:true}).click();await work.getByRole('heading',{level:1,name:'Web shop',exact:true}).waitFor();
  await work.getByRole('button',{name:'Redo',exact:true}).click();await work.getByRole('heading',{level:1,name:'Workspace shop',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>{const e=document.querySelector('la-workspace'),before=e.config;e.config={...before,locale:'fr'};return before===e.config;}),true);
  await waitForDraft(page);
  await page.reload();
  await work.getByRole('button',{name:'Recover draft',exact:true}).click();
  await work.getByRole('link',{name:'Inventory',exact:true}).click();await work.getByRole('link',{name:'Workspace shop',exact:true}).waitFor();
  await work.getByRole('link',{name:'Workspace shop',exact:true}).click();
  const definition=field(work,SKOS+'definition');
  await definition.getByRole('button',{name:'Add value',exact:true}).click();
  await definition.locator('textarea').fill('Customer-facing ordering component.');
  await definition.getByRole('button',{name:'Apply',exact:true}).click();
  const edited=await downloaded(page,work.getByRole('button',{name:'Save RDF',exact:true}));
  assert.ok(quads(edited).some(q =>
    q.subject.value === 'https://example.org/acme/shop/web-shop'
    && q.predicate.value === SKOS+'definition'
    && q.object.value === 'Customer-facing ordering component.'
    && q.object.language === 'en'
  ), 'The definition edit is saved as a language-tagged RDF literal');
  console.log('ok    Workspace field edit, exact undo/redo, dirty configuration guard and recovery');

  const afterSave = 'Workspace shop, edited after saving';
  const afterSaveLabel = field(work, SKOS+'prefLabel');
  await afterSaveLabel.locator('textarea').first().fill(afterSave);
  await afterSaveLabel.getByRole('button',{name:'Apply',exact:true}).click();
  await waitForDraft(page, afterSave);
  await page.reload();
  await openFile(work, 'workspace-saved.trig', edited);
  await work.getByRole('link',{name:'Inventory',exact:true}).click();
  await work.getByRole('link',{name:'Workspace shop',exact:true}).waitFor();
  await work.getByRole('button',{name:'Recover draft',exact:true}).click();
  await work.getByRole('link',{name:afterSave,exact:true}).waitFor();
  await work.getByRole('link',{name:/^Review changes/}).click();
  await work.getByRole('button',{name:'Discard draft',exact:true}).click();
  assert.equal(await downloaded(page,work.getByRole('button',{name:'Save RDF',exact:true})),edited);
  console.log('ok    The edit after saving recovers against the exported RDF base');

  await work.getByRole('link',{name:'Diagrams',exact:true}).click();await work.getByRole('heading',{level:1,name:'Diagrams',exact:true}).waitFor();assert.equal(await work.getByLabel('View',{exact:true}).locator('option').count(),2);
  await work.getByRole('link',{name:'Reports',exact:true}).click();
  const report=work.getByLabel('Model question',{exact:true});await report.waitFor();assert.ok(await report.locator('option').count()>1);
  const option=await report.locator('option').nth(1).getAttribute('value');await report.selectOption(option);
  for(const select of await work.locator('select[required]').all()){await select.selectOption({index:1});}
  await work.getByRole('button',{name:'Run report',exact:true}).click();await page.waitForFunction(()=>document.querySelector('la-workspace').shadowRoot.textContent.includes('rows (at most 200)')||document.querySelector('la-workspace').shadowRoot.textContent.includes('Answer:'));
  console.log('ok    Preserved views and executable metamodel questions');
  const gram=await browser.newPage();gram.on('pageerror',e=>errors.push(e.message));
  await gram.goto(`http://127.0.0.1:${gramServer.address().port}/?assets=offline`);
  await gram.waitForFunction(()=>window.__LA_GRAM_APP__&&window.__LA_GRAM_UI__);
  await qualifyFactSheet(page, work, gram, edited);
  const reread=await openInModeller(gram,edited,'workspace.trig');
  assert.deepEqual(snapshot(reread),snapshot(edited));
  const returned=await renameInCanvas(gram,'https://example.org/acme/shop/view-service-realization',
    'https://example.org/acme/shop/web-shop','Modeller shop');
  assert.ok(returned.includes('Modeller shop'));
  console.log('ok    la-gram opens workspace RDF unchanged and edits its canvas');
  await openFile(work, 'returned.trig', returned);
  await work.getByRole('link',{name:'Inventory',exact:true}).click();await work.getByRole('link',{name:'Modeller shop',exact:true}).waitFor();
  assert.deepEqual(snapshot(await downloaded(page,work.getByRole('button',{name:'Save RDF',exact:true}))),snapshot(returned));
  console.log('ok    Workspace reopens modeller RDF unchanged, with authored sections and a saved definition');

  // Both applications must carry every byte of the pinned snapshot, including core and core-vis.
  const installed = resolve('node_modules/@linked.archi/kernel');
  const assets = await readdir(resolve(installed, 'assets'), { recursive: true, withFileTypes: true });
  for (const asset of assets.filter(asset => asset.isFile())) {
    const path = resolve(asset.parentPath, asset.name).slice(installed.length + 1);
    const pinned = await readFile(resolve(installed, path));
    for (const appRoot of ['dist-site', gramRoot]) {
      // Report a mismatched pin without expanding the contents of both asset buffers.
      assert.ok((await readFile(resolve(appRoot, path))).equals(pinned), `${appRoot} contains the pinned ${path}`);
    }
  }
  console.log('ok    Both applications carry the full pinned kernel asset snapshot');
  // A declared 3.2 model follows its own assets in both tools.
  const legacy=await readFile(new URL('../tests/fixtures/archimate32-seed.ttl',import.meta.url),'utf8');
  const namespace='https://example.org/acme/orders/';
  const iri=namespace+'order-component';
  const selector={name:'Save RDF',exact:true};
  await openFile(work,'archimate32-seed.ttl',legacy);
  await work.locator('.law-status').getByText('Acme orders (ArchiMate 3.2)',{exact:false}).waitFor();
  await work.getByLabel('Save format',{exact:true}).selectOption('trig');
  const canonical=await downloaded(page,work.getByRole('button',selector));
  assert.equal(await openInModeller(gram,legacy,'archimate32-seed.ttl'),canonical);
  const declared=quads(canonical).filter(q=>q.predicate.value===MODEL_CONFORMANCE);
  assert.deepEqual(declared.map(q=>q.object.value),['https://meta.linked.archi/archimate3/metamodel#ArchiMate3.2']);
  assert.ok(quads(canonical).some(q=>q.subject.value===iri && q.object.value.endsWith('/archimate3/onto#ApplicationComponent')));

  await work.getByRole('link',{name:'Inventory',exact:true}).click();
  await work.getByRole('link',{name:'Order component',exact:true}).click();
  const names=field(work,SKOS+'prefLabel');
  const english=await names.locator('textarea').evaluateAll(inputs=>inputs.findIndex(input=>input.value==='Order component'));
  assert.notEqual(english,-1);
  await names.locator('textarea').nth(english).fill('Workspace orders');
  await names.getByRole('button',{name:'Apply',exact:true}).click();
  await work.getByRole('heading',{level:1,name:'Workspace orders',exact:true}).waitFor();
  const workspace32=await downloaded(page,work.getByRole('button',selector));
  assert.equal(await openInModeller(gram,workspace32,'workspace32.trig'),workspace32);
  const modeller32=await renameInCanvas(gram,namespace+'order-view',iri,'Modeller orders');
  assert.ok(quads(modeller32).some(q=>isLabel(q,iri) && q.object.value==='Modeller orders'));
  const stamp=q=>q.predicate.value==='http://purl.org/dc/terms/modified'
    && [namespace+'model',iri].includes(q.subject.value);
  const provenance=q=>q.graph.value===namespace+'graph/provenance';
  const unchangedGraph=text=>quadLines(quads(text).filter(q=>!isLabel(q,iri) && !stamp(q) && !provenance(q)));
  for(const [text,tool] of [[workspace32,'workspace'],[modeller32,'la-gram']]){
    assert.deepEqual(unchangedGraph(text),unchangedGraph(canonical));
    const dataset=quads(text);
    assert.equal(dataset.filter(stamp).length,2);
    assert.ok(dataset.some(q=>provenance(q) && q.predicate.value==='http://www.w3.org/ns/prov#wasAssociatedWith'
      && q.object.value.startsWith('https://app.linked.archi/'+tool+'/')));
    const provenanceLines=new Set(quadLines(dataset.filter(provenance)));
    for(const line of quadLines(quads(canonical).filter(provenance)))assert.ok(provenanceLines.has(line));
  }
  await openFile(work,'modeller32.trig',modeller32);
  await work.getByRole('link',{name:'Inventory',exact:true}).click();
  await work.getByRole('link',{name:'Modeller orders',exact:true}).waitFor();
  assert.equal(await downloaded(page,work.getByRole('button',selector)),modeller32);
  console.log('ok    Declared ArchiMate 3.2: shared normalization, reversible file handoff, preserved semantics and geometry');

  await qualifyHierarchy(page, work, gram, original);
  await qualifyReadOnlyDerivation(page, work, gram, original);
  await qualifyShopEdits(page, work, gram, original);
  const workspaceUrl = `http://127.0.0.1:${host.address().port}/dist-site/`;
  const modellerUrl = `http://127.0.0.1:${gramServer.address().port}/?assets=offline`;
  await qualifyDrawingOrder(workspaceUrl, modellerUrl, original);
  await qualifyStagedEdit(workspaceUrl, modellerUrl, original);
  await qualifyCapabilityReport(workspaceUrl, modellerUrl);
  await qualifyDependencyMatrix(workspaceUrl, modellerUrl);
  await qualifyInterfaceFlow(workspaceUrl, modellerUrl, original);
  await qualifyDataQuality(workspaceUrl, modellerUrl, original, legacy);
  await qualifyInventoryBulkEdit(workspaceUrl, modellerUrl, original);
  await qualifySpreadsheetImport(workspaceUrl, modellerUrl, original);
  await qualifyInventoryCatalog(workspaceUrl, modellerUrl, original);
  await qualifyViewCreation(workspaceUrl, modellerUrl, original);
  await qualifyInventorySources(workspaceUrl, modellerUrl, original);
  const extension = buildStudioExtension(new URL(workspaceUrl).origin);
  for (const [iri, turtle] of extension.files) studioAssets.set(new URL(iri).pathname, turtle);
  await qualifyPortfolio(workspaceUrl, modellerUrl, original, extension);
  await qualifyStudioExtension(workspaceUrl, modellerUrl, original, extension);
  await qualifySourceRecovery(workspaceUrl);
  await qualifyShaclEditors(workspaceUrl, modellerUrl, original);
  await qualifyLocalFormats(workspaceUrl, modellerUrl, original);
  await qualifyMetamodelFailures(workspaceUrl, modellerUrl, original);
  if (process.env.LA_STUDIO_DIR) await qualifyStudioBrowserExtension(workspaceUrl, modellerUrl, original, process.env.LA_STUDIO_DIR);
  assert.deepEqual(errors,[]);
  console.log('ok    No browser errors in either application');
}finally{await browser.close();await new Promise(r=>host.close(r));await new Promise(r=>gramServer.close(r));}

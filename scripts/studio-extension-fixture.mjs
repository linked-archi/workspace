import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { Parser, Store } from 'n3';

const require = createRequire(import.meta.url);

function studioEngine() {
  const engine = process.env.LA_STUDIO_ENGINE;
  return require(engine ? resolve(engine) : '../../metamodel-studio/index.js');
}

export async function authorStudioBrowserExtension(browser, workspaceUrl, directory) {
  const studio = studioEngine();
  const root = resolve(directory, 'dist/site');
  await readFile(resolve(root, 'index.html'));
  const { serve } = require(resolve(directory, 'scripts/page.js'));
  const server = await serve({ root, port: 0 });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  const base = new URL('/interop-assets/studio-browser/v1/', workspaceUrl).href;
  const fieldLabel = 'Support tier';
  const groupLabel = 'Service support';
  const typeLabel = 'Supported application';
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/?template=blank`);
    const main = page.locator('#main');
    await main.getByRole('textbox', { name: /^Title\b/ }).fill('Service operations');
    await main.getByRole('textbox', { name: /^Metamodel name\b/ }).fill('ServiceOperations');
    const prefix = main.getByRole('textbox', { name: /^Namespace prefix\b/ });
    await prefix.fill('ops');
    await prefix.press('Tab');
    const assetBase = main.getByRole('textbox', { name: /^Base IRI\b/ });
    await assetBase.fill(base);
    await assetBase.press('Tab');
    await main.getByRole('textbox', { name: /^File slug\b/ }).fill('service-operations');
    await main.getByRole('button', { name: '+ ArchiMate 4.0 (am4:)', exact: true }).click();
    await main.getByRole('button', { name: 'Pin version 4.0', exact: true }).click();
    await main.getByText('Pinned to version 4.0', { exact: true }).waitFor();

    await page.locator('#sidebar').getByRole('button', { name: /^Elements\b/ }).click();
    await main.getByRole('button', { name: '+ Element', exact: true }).click();
    const id = main.getByLabel(/^Element id\b/);
    await id.fill('SupportedApplication');
    await id.press('Tab');
    await main.getByLabel('Label (skos:prefLabel)', { exact: true }).fill(typeLabel);
    const parent = main.getByPlaceholder('Add parent type…');
    await parent.fill('am4:ApplicationComponent');
    await parent.press('Enter');

    await page.locator('#sidebar').getByRole('button', { name: 'Forms', exact: true }).click();
    await main.getByRole('button', { name: 'Add property group', exact: true }).click();
    const groupId = main.getByLabel('Group identifier', { exact: true });
    await groupId.fill('ServiceSupport');
    await groupId.press('Tab');
    await main.getByLabel('Group label (en)', { exact: true }).fill(groupLabel);
    await main.getByLabel('Group order', { exact: true }).fill('12.5');
    await main.getByRole('button', { name: 'Add form shape', exact: true }).click();
    const target = main.getByPlaceholder('Choose target classes…');
    await target.fill(typeLabel);
    await target.press('Enter');
    await main.getByRole('button', { name: 'Add form field', exact: true }).click();
    await main.getByLabel('Property path', { exact: true }).fill('supportTier');
    await main.getByLabel('Field label (en)', { exact: true }).fill(fieldLabel);
    await main.getByRole('combobox', { name: /^Property group\b/ }).selectOption('ServiceSupport');
    await main.getByLabel('Field order', { exact: true }).fill('7.5');
    await main.getByLabel('Minimum count', { exact: true }).fill('1');

    const pending = page.waitForEvent('download');
    await page.locator('#btnExport').click();
    const file = await pending;
    const zipped = unzipSync(await readFile(await file.path()));
    const documents = Object.entries(zipped).map(([path, bytes]) => ({ name: path.split('/').at(-1), text: strFromU8(bytes) }));
    const saved = documents.find(document => document.name.endsWith('.studio.json'));
    assert.ok(saved, 'The Studio export includes its authored project');
    const project = studio.core.normalize(JSON.parse(saved.text));
    assert.deepEqual(project.meta.imports.find(entry => entry.prefix === 'am4')?.base, {
      metamodelIri: 'https://meta.linked.archi/archimate4/metamodel#ArchiMate4',
      version: '4.0',
      ontologyVersionIri: 'https://meta.linked.archi/archimate4/onto/4.0#',
    });
    assert.deepEqual(project.elements.map(entry => [entry.id, entry.parents]), [['SupportedApplication', ['am4:ApplicationComponent']]]);
    assert.deepEqual(project.forms.nodes[0].targetClasses, ['SupportedApplication']);
    const group = project.forms.groups[0];
    const field = project.forms.nodes[0].fields[0];
    assert.deepEqual([group.labels.en, group.order, field.group, field.names.en, field.order, field.minCount],
      [groupLabel, 12.5, group.id, fieldLabel, 7.5, 1]);
    const issues = studio.lint.lint(project).filter(issue => issue.level === 'error');
    assert.deepEqual(issues, []);

    const files = new Map();
    const edition = studio.core.baseIdentity(project);
    for (const generated of studio.generator.generate(project).filter(document => document.name.endsWith('.ttl'))) {
      const exported = documents.find(document => document.name === generated.name);
      assert.equal(exported?.text, generated.content, `${generated.name} matches the packaged engine`);
      const iri = generated.kind === 'manifest' ? edition.metamodelIri : base + ({
        onto: 'onto', shapes: 'shapes', taxonomy: 'tax', notation: 'notation', viewpoints: 'viewpoints',
      })[generated.kind];
      files.set(iri, exported.text);
    }
    const imported = studio.importer.importTurtle(documents.filter(document => document.name.endsWith('.ttl')));
    assert.deepEqual(imported.identity, edition);
    assert.deepEqual(imported.project.meta.imports.find(entry => entry.prefix === 'am4')?.base, project.meta.imports[0].base);
    assert.deepEqual(errors, []);
    return { base, files, edition, typeIri: base + 'onto#SupportedApplication', typeLabel, groupLabel, fieldLabel,
      fieldIri: base + 'onto#supportTier' };
  } finally {
    await page.close();
    await new Promise(resolve => server.close(resolve));
  }
}

export function buildStudioExtension(origin) {
  const studio = studioEngine();
  const base = {
    metamodelIri: 'https://meta.linked.archi/archimate4/metamodel#ArchiMate4',
    version: '4.0',
    ontologyVersionIri: 'https://meta.linked.archi/archimate4/onto/4.0#',
  };
  const baseNamespace = 'https://meta.linked.archi/archimate4/onto#';
  const processesNamespace = 'https://meta.linked.archi/arch-processes#';
  const keywords = 'https://schema.org/keywords';
  const statusPath = 'http://www.w3.org/ns/adms#status';
  const statusLabel = 'Publication status';
  const statusLabelFr = 'Statut de publication';
  const archive = {
    path: 'http://open-services.net/ns/core#archived',
    label: 'Archived record',
    labelFr: 'Fiche archivée',
  };
  const project = studio.core.emptyProject();
  Object.assign(project.meta, {
    name: 'ManagedApplications',
    title: 'Managed applications',
    slug: 'managed-applications',
    prefix: 'ops',
    baseIri: new URL('/interop-assets/studio-qualification/v1/', origin).href,
    version: '1.0.0',
    description: 'An organizational extension for recording application support.',
    created: '2026-11-26',
    modified: '2026-11-26',
    imports: [{ prefix: 'am4', namespace: baseNamespace, base }, { prefix: 'ap', namespace: processesNamespace }],
    assets: { shapes: true, taxonomy: true, notation: true, viewpoints: false },
  });
  const element = {
    id: 'ManagedApplication',
    label: 'Managed application',
    labels: { en: 'Managed application', fr: 'Application gérée' },
    definition: 'An application managed by an operations team.',
    parents: ['am4:ApplicationComponent'],
    categories: ['ServiceOperations'],
    notation: { shape: 'rounded-rectangle', fill: '#bce0de', stroke: '#367873' },
  };
  project.elements.push(element);
  const category = {
    id: 'ServiceOperations',
    label: 'Service operations',
    labels: { en: 'Service operations', fr: 'Exploitation des services' },
  };
  project.taxonomy.categories.push(category);
  const group = { id: 'Support', labels: { en: 'Support', fr: 'Exploitation' }, order: 10 };
  const level = {
    path: 'supportLevel', names: { en: 'Support level', fr: 'Niveau de support' },
    group: group.id, order: 10, datatype: 'xsd:string', minCount: 1, maxCount: 1,
  };
  const contact = {
    path: 'supportContact', names: { en: 'Support contact', fr: 'Contact de support' },
    group: group.id, order: 20, node: 'ContactForm', maxCount: 1,
  };
  const name = { path: 'displayName', names: { en: 'Display name', fr: 'Nom affiché' }, datatype: 'xsd:string', maxCount: 1 };
  const phase = { path: 'phaseRecord', names: { en: 'Lifecycle phase', fr: 'Phase du cycle de vie' }, node: 'PhaseForm' };
  const phaseStart = { path: 'stageBegan', names: { en: 'Stage began', fr: 'Début de la phase' }, datatype: 'xsd:date', maxCount: 1 };
  const phaseEnd = { path: 'https://schema.org/endDate', names: { en: 'Stage ended', fr: 'Fin de la phase' }, datatype: 'xsd:date', maxCount: 1 };
  const subscription = { path: 'serviceUpdates', names: { en: 'Service updates', fr: 'Suivi de service' },
    class: 'https://schema.org/SubscribeAction', node: 'SubscriptionForm' };
  const agent = { path: 'delegate', names: { en: 'Delegate', fr: 'Délégué' }, class: 'https://schema.org/Person', maxCount: 1 };
  const contactMailbox = { path: 'noticeMailbox', names: { en: 'Notification email', fr: 'Courriel de notification' },
    datatype: 'xsd:string', maxCount: 1 };
  const subscriptionType = { path: 'http://purl.org/dc/terms/type', names: { en: 'Engagement', fr: 'Engagement' }, class: 'skos:Concept', maxCount: 1 };
  const subscriptionRole = { path: 'https://schema.org/roleName', names: { en: 'Service role', fr: 'Rôle du service' } };
  const relationshipPriority = { path: 'deliveryPriority', names: { en: 'Delivery priority', fr: 'Priorité de livraison' }, datatype: 'xsd:decimal', maxCount: 1 };
  const portfolioFields = {
    cost: { path: 'annualCost', names: { en: 'Annual cost', fr: 'Coût annuel' }, datatype: 'xsd:decimal', maxCount: 1 },
    fit: { path: 'businessFit', names: { en: 'Business fit', fr: 'Adéquation métier' }, datatype: 'xsd:integer', maxCount: 1 },
    risk: { path: 'netRisk', names: { en: 'Net risk', fr: 'Risque net' }, datatype: 'xsd:decimal', maxCount: 1 },
    hours: { path: 'supportHours', names: { en: 'Support hours', fr: 'Heures de soutien' }, datatype: 'xsd:decimal', maxCount: 1 },
    cases: { path: 'casesHandled', names: { en: 'Cases handled', fr: 'Dossiers traités' }, datatype: 'xsd:integer', maxCount: 1 },
  };
  project.forms = {
    groups: [group],
    nodes: [
      { id: 'ExtensionForm', targetClasses: [element.id], fields: [level, contact] },
      { id: 'ContactForm', fields: [name] },
      { id: 'LifecycleForm', targetClasses: ['am4:ApplicationComponent'], fields: [
        { path: 'ap:atLifecycleStage', names: { en: 'Current stage', fr: 'Étape actuelle' }, class: 'ap:LifecycleStage', maxCount: 1 },
        { path: 'ap:followsLifecycle', names: { en: 'Lifecycle model', fr: 'Modèle de cycle de vie' }, class: 'ap:LifecycleModel', maxCount: 1 },
        phase,
      ] },
      { id: 'PhaseForm', fields: [
        { path: 'ap:atLifecycleStage', names: { en: 'Phase stage', fr: 'Étape de la phase' }, class: 'ap:LifecycleStage', minCount: 1, maxCount: 1 },
        phaseStart, phaseEnd,
      ] },
      { id: 'Subscriptions', targetClasses: ['am4:ApplicationComponent'], fields: [subscription] },
      { id: 'SubscriptionForm', fields: [agent, subscriptionType, subscriptionRole, contactMailbox] },
      { id: 'RelationshipForm', targetClasses: ['am4:Realization'], fields: [relationshipPriority] },
      { id: 'ApplicationMeasures', targetClasses: ['am4:ApplicationComponent'],
        fields: [portfolioFields.cost, portfolioFields.fit, portfolioFields.risk] },
      { id: 'ActorMeasures', targetClasses: ['am4:BusinessActor'],
        fields: [portfolioFields.hours, portfolioFields.cases] },
      { id: 'TagForm', targetClasses: ['am4:ApplicationComponent'], fields: [
        { path: keywords, names: { en: 'Application tags', fr: 'Étiquettes d’application' }, class: 'skos:Concept' },
      ] },
      { id: 'StatusForm', targetClasses: ['am4:ApplicationComponent'], fields: [
        { path: statusPath, names: { en: statusLabel, fr: statusLabelFr }, class: 'skos:Concept', maxCount: 1 },
      ] },
      { id: 'ArchiveForm', targetClasses: ['am4:ApplicationComponent'], fields: [
        { path: archive.path, names: { en: archive.label, fr: archive.labelFr }, datatype: 'xsd:boolean', maxCount: 1 },
      ] },
    ],
  };

  const input = studio.core.normalize(project);
  assert.deepEqual(studio.lint.lint(input).filter(item => item.level === 'error'), []);
  const ns = studio.core.namespaces(input);
  const manifestIri = ns.opsmm + input.meta.name;
  const documentIris = new Map([
    ['onto', ns.ops], ['shapes', ns.opssh], ['taxonomy', ns.opstax],
    ['notation', ns.opsnot], ['manifest', manifestIri],
  ]);
  const files = new Map();
  for (const { kind, content } of studio.generator.generate(input)) {
    if (documentIris.has(kind)) files.set(documentIris.get(kind), content);
  }
  assert.equal(files.size, documentIris.size);
  const stage = { path: processesNamespace + 'atLifecycleStage', pilot: ns.ops + 'Pilot', live: ns.ops + 'InService' };
  const lifecycle = {
    iri: ns.ops + 'ServiceLifecycle',
    label: 'Service progression',
    assignment: processesNamespace + 'followsLifecycle',
    preparation: ns.ops + 'Preparation',
    retired: ns.ops + 'RetiredService',
    phase: ns.ops + phase.path,
    start: ns.ops + phaseStart.path,
    startLabel: phaseStart.names.en,
    end: phaseEnd.path,
  };
  const subscriptions = {
    path: ns.ops + subscription.path,
    agent: ns.ops + agent.path,
    contact: ns.ops + contactMailbox.path,
    type: subscriptionType.path,
    role: subscriptionRole.path,
    roleLabel: subscriptionRole.names.en,
    accountable: ns.ops + 'AccountableSubscriber',
    leadRole: ns.ops + 'ServiceLead',
    reviewerRole: ns.ops + 'ServiceReviewer',
  };
  const tags = {
    path: keywords,
    hosting: { iri: ns.ops + 'HostingTags', label: 'Hosting classification', cloud: ns.ops + 'CloudHosting' },
    delivery: { iri: ns.ops + 'DeliveryTags', label: 'Delivery channel', cloud: ns.ops + 'CloudDelivery' },
    unused: { iri: ns.ops + 'EdgeDeployment', label: 'Edge hosting' },
  };
  const status = {
    path: statusPath,
    label: statusLabel,
    labelFr: statusLabelFr,
    published: { iri: ns.ops + 'PublishComplete', label: 'Published' },
    review: { iri: ns.ops + 'ReviewPending', label: 'Under review' },
    unshaped: ns.ops + 'StatusOutsideForm',
  };
  // The organization publishes its own progression and date mapping beside the Studio-authored forms.
  files.set(ns.ops, `${files.get(ns.ops)}
<${lifecycle.iri}> a ap:LifecycleModel ; skos:prefLabel "${lifecycle.label}"@en ;
  ap:hasStage <${stage.pilot}>, <${stage.live}>, <${lifecycle.retired}> .
<${lifecycle.preparation}> a ap:LifecycleStage ; skos:prefLabel "Preparation"@en ;
  ap:partOfLifecycle <${lifecycle.iri}> ; ap:nextStage <${stage.pilot}> .
<${stage.pilot}> a ap:LifecycleStage ; skos:prefLabel "Pilot trial"@en, "Projet pilote"@fr ;
  ap:partOfLifecycle <${lifecycle.iri}> ; ap:stageOrder 2 ; ap:nextStage <${stage.live}> .
<${stage.live}> a ap:LifecycleStage ; skos:prefLabel "In service"@en, "En service"@fr ;
  ap:partOfLifecycle <${lifecycle.iri}> ; ap:stageOrder 3 .
<${lifecycle.retired}> a ap:LifecycleStage ; skos:prefLabel "Retirement"@en ;
  ap:partOfLifecycle <${lifecycle.iri}> ; ap:previousStage <${stage.live}> .
<${lifecycle.start}> rdfs:subPropertyOf <https://schema.org/startDate> .
<${subscriptions.agent}> rdfs:subPropertyOf <https://schema.org/agent> .
<${subscriptions.contact}> rdfs:subPropertyOf <https://schema.org/email> .
`);
  files.set(ns.opstax, `${files.get(ns.opstax)}
<${tags.hosting.iri}> a skos:ConceptScheme ; skos:prefLabel "${tags.hosting.label}"@en, "Classification d’hébergement"@fr .
<${tags.hosting.cloud}> a skos:Concept ; skos:prefLabel "Cloud"@en, "Nuage"@fr ; skos:inScheme <${tags.hosting.iri}> .
<${tags.unused.iri}> a skos:Concept ; skos:prefLabel "${tags.unused.label}"@en, "Hébergement en périphérie"@fr ; skos:inScheme <${tags.hosting.iri}> .
<${tags.delivery.iri}> a skos:Collection ; skos:prefLabel "${tags.delivery.label}"@en, "Canal de livraison"@fr ; skos:member <${tags.delivery.cloud}> .
<${tags.delivery.cloud}> a skos:Concept ; skos:prefLabel "Cloud"@en, "Nuage"@fr .
<${status.published.iri}> a skos:Concept ; skos:prefLabel "${status.published.label}"@en, "Publié"@fr .
<${status.review.iri}> a skos:Concept ; skos:prefLabel "${status.review.label}"@en, "En révision"@fr .
<${status.unshaped}> a skos:Concept ; skos:prefLabel "Out of scope"@en .
<${subscriptions.accountable}> a skos:Concept ; skos:prefLabel "Accountable"@en, "Responsable"@fr .
<${subscriptions.leadRole}> a skos:Concept ; skos:prefLabel "Service lead"@en, "Pilote du service"@fr .
<${subscriptions.reviewerRole}> a skos:Concept ; skos:prefLabel "Service reviewer"@en, "Réviseur du service"@fr .
`);
  const shapes = new Store(new Parser().parse(files.get(ns.opssh)));
  assert.ok(shapes.countQuads(null, 'http://www.w3.org/ns/shacl#path', tags.path, null), 'Studio emits the standard keyword path');
  assert.ok(shapes.countQuads(null, 'http://www.w3.org/ns/shacl#path', status.path, null), 'Studio emits the ADMS status path');
  const sh = 'http://www.w3.org/ns/shacl#';
  const [archiveShape] = shapes.getSubjects(sh + 'path', archive.path, null);
  assert.ok(archiveShape, 'Studio emits the OSLC archive field');
  assert.ok(shapes.countQuads(archiveShape, sh + 'datatype', ns.xsd + 'boolean', null));
  assert.deepEqual(shapes.getObjects(archiveShape, sh + 'maxCount', null).map(value => value.value), ['1']);

  const ontology = new Store(new Parser().parse(files.get(ns.ops)));
  const elementTypeIri = ns.ops + element.id;
  assert.deepEqual(ontology.getSubjects(ns.rdf + 'type', ns.owl + 'Class', null).map(term => term.value), [elementTypeIri]);
  assert.ok(ontology.countQuads(ns.ops, ns.owl + 'imports', base.ontologyVersionIri, null));
  assert.ok(ontology.countQuads(elementTypeIri, ns.rdfs + 'subClassOf', baseNamespace + 'ApplicationComponent', null));
  const taxonomy = new Store(new Parser().parse(files.get(ns.opstax)));
  for (const [graph, subject, labels] of [[ontology, elementTypeIri, element.labels], [taxonomy, ns.opstax + category.id, category.labels]]) {
    assert.deepEqual(Object.fromEntries(graph.getObjects(subject, ns.skos + 'prefLabel', null)
      .map(label => [label.language, label.value])), labels);
  }
  const manifest = new Store(new Parser().parse(files.get(manifestIri)));
  const [requirement] = manifest.getObjects(manifestIri, ns.dct + 'requires', null);
  assert.ok(requirement, 'The Studio extension manifest declares its pinned base');
  assert.deepEqual(manifest.getObjects(requirement, ns.dct + 'isVersionOf', null).map(term => term.value), [base.metamodelIri]);
  assert.deepEqual(manifest.getObjects(requirement, ns.owl + 'versionInfo', null).map(term => term.value), [base.version]);
  assert.deepEqual(manifest.getObjects(requirement, ns.dct + 'source', null).map(term => term.value), [base.ontologyVersionIri]);

  const field = property => ({ path: ns.ops + property.path, label: property.names.en });
  return {
    manifestIri,
    baseManifestIri: base.metamodelIri,
    elementTypeIri,
    elementTypeLabel: element.label,
    categoryLabel: category.label,
    groupLabel: group.labels.en,
    field: field(level),
    contactField: field(contact),
    contactName: field(name),
    stage,
    lifecycle,
    subscriptions,
    relationshipPriority: { path: ns.ops + relationshipPriority.path, label: relationshipPriority.names.en },
    portfolio: Object.fromEntries(Object.entries(portfolioFields).map(([key, property]) => [
      key, { ...field(property), labelFr: property.names.fr, datatype: property.datatype.replace('xsd:', ns.xsd) },
    ])),
    tags,
    status,
    archive,
    files,
  };
}

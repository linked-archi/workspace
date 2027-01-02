import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import HomeScreen from '../src/features/home/HomeScreen.vue';
import { createTranslator } from '../src/i18n';
import { emailAddress } from '../src/model/contact-details';
import { readAccountSubscriptions, readElementSubscriptions } from '../src/sources/element-subscriptions';
import { LocalModelSource } from '../src/sources/local-source';
import type { SourceIdentity } from '../src/sources/model-source';
import { useSessionStore } from '../src/stores/session';

const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const shop = readFileSync(join(kernel, 'fixtures/interoperability/archimate4-demo.trig'), 'utf8');
const SHOP = 'https://example.org/acme/shop/';
const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const ME = 'oidc-' + 'a'.repeat(64);
const PREFIXES = `
@prefix schema: <https://schema.org/> .
@prefix foaf: <http://xmlns.com/foaf/0.1/> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix ex: <urn:test:subscriptions:> .
`;

// Alex subscribes to Payments as a person with a FOAF mailbox, and to the Web shop by a mailbox alone. Sam subscribes
// to Payments with an address in a subproperty of Schema.org email, on a record whose notices go to Alex's address.
// The Customer's record is in no form, and Hosting has Alex's address without being a subscriber.
const model = `${shop}
${PREFIXES}
mg:semantic {
  m:payments ex:serviceUpdates m:payments-alex, m:payments-sam .
  m:payments-alex a schema:SubscribeAction ; ex:subscriber m:alex ; dcterms:type ex:accountable ;
    schema:roleName "Service lead" .
  m:payments-sam a schema:SubscribeAction ; ex:subscriber m:sam ; dcterms:type ex:informed ;
    ex:noticeEmail "alex@example.test" .
  m:web-shop ex:serviceUpdates m:web-shop-mailbox .
  m:web-shop-mailbox a schema:SubscribeAction ; ex:subscriber <mailto:alex@example.test> ; dcterms:type ex:informed .
  m:customer ex:serviceUpdates m:customer-alex .
  m:customer-alex a schema:SubscribeAction ; ex:subscriber m:alex .
  m:alex a schema:Person ; schema:name "Alex Kelly" ; foaf:mbox <mailto:Alex@Example.test> .
  m:sam a schema:Person ; schema:name "Sam Lee" ; ex:workEmail "sam@example.test" .
  m:hosting schema:email "alex@example.test" .
}`;

// The form of an application component has a field of subscription records, as an extension declares it (WD-42).
const subscriptionForm = `
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix am4: <https://meta.linked.archi/archimate4/onto#> .
${PREFIXES}
<urn:test:subscriptions:ontology> {
  ex:subscriber rdfs:subPropertyOf schema:agent .
  ex:workEmail rdfs:subPropertyOf schema:email .
  ex:noticeEmail rdfs:subPropertyOf schema:email .
  ex:accountable a skos:Concept ; skos:prefLabel "Accountable"@en .
  ex:informed a skos:Concept ; skos:prefLabel "Informed"@en .
}
<urn:test:subscriptions:shapes> {
  ex:form a sh:NodeShape ; sh:targetClass am4:ApplicationComponent ;
    sh:property [ sh:path ex:serviceUpdates ; sh:name "Service updates"@en ; sh:class schema:SubscribeAction ;
      sh:node ex:SubscriptionForm ] .
  ex:SubscriptionForm a sh:NodeShape ;
    sh:property [ sh:path ex:subscriber ; sh:name "Subscriber"@en ],
      [ sh:path dcterms:type ; sh:name "Engagement"@en ; sh:maxCount 1 ],
      [ sh:path schema:roleName ; sh:name "Service role"@en ],
      [ sh:path ex:noticeEmail ; sh:name "Notices to"@en ] .
}`;

// The statements below are added with the form. Those outside a graph block go into the default graph, where the
// open model's statements are.

// A second person with Alex's address, who subscribes to the Web shop.
const secondAlex = `
@prefix m: <${SHOP}> .
m:web-shop ex:serviceUpdates m:web-shop-alex .
m:web-shop-alex a schema:SubscribeAction ; ex:subscriber m:alex-2 .
m:alex-2 a schema:Person ; schema:email "alex@example.test" .
`;

// Labels that contain an address. Alex's second record on Payments has a subscription type whose label contains one,
// and a role written as text with one. The Web shop's record has a role that is a resource labelled by an address,
// beside a role written as text.
const addressLabels = `
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix m: <${SHOP}> .
<urn:test:subscriptions:ontology> {
  ex:escalation a skos:Concept ; skos:prefLabel "Escalations go to alex@example.test"@en .
  ex:mailRole skos:prefLabel "alex@example.test"@en .
}
m:payments ex:serviceUpdates m:payments-alex-escalation .
m:payments-alex-escalation a schema:SubscribeAction ; ex:subscriber m:alex ; dcterms:type ex:escalation ;
  schema:roleName "Backup: alex@example.test" .
m:web-shop-mailbox schema:roleName "Lead", ex:mailRole .
`;

// Products is a resource of a class that the metamodel does not classify, and the form of that class has a field of
// subscription records too.
const catalogue = `
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix m: <${SHOP}> .
<urn:test:subscriptions:ontology> { ex:Catalogue a owl:Class ; rdfs:label "Catalogue"@en . }
<urn:test:subscriptions:shapes> {
  ex:catalogueForm a sh:NodeShape ; sh:targetClass ex:Catalogue ;
    sh:property [ sh:path ex:serviceUpdates ; sh:class schema:SubscribeAction ; sh:node ex:SubscriptionForm ] .
}
m:products a ex:Catalogue ; skos:prefLabel "Products"@en ; ex:serviceUpdates m:products-alex .
m:products-alex a schema:SubscribeAction ; ex:subscriber m:alex ; dcterms:type ex:informed .
`;

/** A local source that says who the account is, as the platform's source does from its session. */
class SignedInSource extends LocalModelSource {
  private readonly identity: SourceIdentity | undefined;
  constructor(identity: SourceIdentity | undefined, text: string) {
    super({ initial: { text, name: 'subscriptions.trig' } });
    this.identity = identity;
  }
  override async capabilities() {
    return { ...await super.capabilities(), ...(this.identity ? { identity: this.identity } : {}) };
  }
}

interface OpenOptions {
  /** Whether the subscription form is added. It is, unless this is false. */
  form?: boolean;
  /** More TriG, added with the form. */
  extra?: string;
  /** The host's `privacy.showContactDetails`, for Home. */
  showContactDetails?: boolean;
}

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

/** Unmounts Home and stops its session, so that a test can open the model again. */
async function close() {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
}

afterEach(async () => {
  await close();
  document.body.replaceChildren();
});

/** Opens the model for an account, with the subscription form unless `form` is false, and returns its session. */
async function open(identity: SourceIdentity | undefined, { form = true, extra = '' }: OpenOptions = {}) {
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start(new SignedInSource(identity, model));
  if (form) {
    const editor = session.editor!;
    // Authored fields are read again once the form's graphs are in the model.
    await editor.loadMetamodel(editor.metamodelIris()[0]!);
    editor.edit('Add the subscription form', () => editor.store.addQuads(parseModelText(subscriptionForm + extra, 'application/trig')));
  }
  return { session, pinia };
}

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** Mounts Home over the model for an account, and returns its subscriptions section, its root and its session. */
async function home(identity: SourceIdentity | undefined, options: OpenOptions = {}) {
  const { session, pinia } = await open(identity, options);
  const empty = { render: () => null };
  const router = createRouter({ history: createMemoryHistory(), routes: ['home', 'inventory', 'diagrams', 'review', 'element']
    .map(name => ({ path: name === 'home' ? '/' : '/' + name, name, component: empty })) });
  await router.push('/');
  mounted = createApp(HomeScreen);
  mounted.use(pinia);
  mounted.use(router);
  const config = resolveConfig({ locale: 'en', privacy: { showContactDetails: options.showContactDetails ?? false } }, {});
  mounted.provide(WorkspaceKey, { config, t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  return { section: root.querySelector('.law-home-subscriptions'), root, session };
}

describe("an address in a model's contacts", () => {
  it('is compared without mailto: and without regard to case', () => {
    expect(emailAddress(' mailto:Alex@Example.test ')).toBe('alex@example.test');
    expect(emailAddress('alex@example.test')).toBe('alex@example.test');
    expect(emailAddress('Alex Kelly')).toBeUndefined();
    expect(emailAddress(SHOP + 'alex')).toBeUndefined();
    expect(emailAddress('tel:+15550100')).toBeUndefined();
  });

  it('is read from a mailto: IRI without its header fields, and percent-decoded', () => {
    expect(emailAddress('mailto:Alex@example.test?subject=Updates')).toBe('alex@example.test');
    expect(emailAddress('mailto:per%2Bcent@example.test')).toBe('per+cent@example.test');
    expect(emailAddress('mailto:broken%E0%A4%A@example.test')).toBeUndefined();
  });
});

describe("a fact sheet's subscriptions (WD-42)", { timeout: 30_000 }, () => {
  it('list each subscriber with the subscription types and roles, and contact details only when they are shown', async () => {
    const { session } = await open(undefined);
    const editor = session.editor!;
    const read = (element: string, type: string, show: boolean) => readElementSubscriptions(editor, SHOP + element, AM4 + type, show);
    expect(read('payments', 'ApplicationComponent', false)).toEqual([
      { key: SHOP + 'payments-alex\n' + SHOP + 'alex', subscriber: 'Alex Kelly', types: ['Accountable'], roles: ['Service lead'], contacts: [] },
      { key: SHOP + 'payments-sam\n' + SHOP + 'sam', subscriber: 'Sam Lee', types: ['Informed'], roles: [], contacts: [] },
    ]);
    // The record's notice address comes before the subscriber's own.
    expect(read('payments', 'ApplicationComponent', true)?.map(row => row.contacts))
      .toEqual([['Alex@Example.test'], ['alex@example.test', 'sam@example.test']]);
    // A subscriber given by its address alone has no name to show, and the address is a contact detail.
    expect(read('web-shop', 'ApplicationComponent', false)).toEqual([
      { key: SHOP + 'web-shop-mailbox\nmailto:alex@example.test', subscriber: undefined, types: ['Informed'], roles: [], contacts: [] },
    ]);
    expect(read('web-shop', 'ApplicationComponent', true)?.[0]?.contacts).toEqual(['alex@example.test']);
    // The Customer's record is in no field of its type's form.
    expect(read('customer', 'BusinessActor', true)).toBeUndefined();
  });

  it('leave out a role whose label is an address, also beside another role', async () => {
    const { session } = await open(undefined, { extra: addressLabels });
    const rows = readElementSubscriptions(session.editor!, SHOP + 'web-shop', AM4 + 'ApplicationComponent', false);
    expect(rows?.map(row => row.roles)).toEqual([['Lead']]);
  });
});

describe("the account's subscriptions (Req 5.1, WD-89)", { timeout: 30_000 }, () => {
  it('finds the account among the subscribers by its address, and lists the fact sheets it subscribes to', async () => {
    const { session } = await open(undefined);
    const editor = session.editor!;
    const alex = readAccountSubscriptions(editor, { actorId: ME, name: 'ALEX@example.test' });
    // The person with Alex's mailbox and the mailbox alone are one account. Sam's record sends notices to Alex's
    // address, and Hosting has it, but neither is a subscriber with it.
    expect(alex).toEqual({ found: 'address', ambiguous: false, subscriptions: [
      { iri: SHOP + 'payments', label: 'Payments', typeLabel: 'Application Component', details: ['Accountable', 'Service lead'] },
      { iri: SHOP + 'web-shop', label: 'Web shop', typeLabel: 'Application Component', details: ['Informed'] },
    ] });
    // A source that knows the person's name gives the address apart from it, and the address goes first.
    expect(readAccountSubscriptions(editor, { actorId: ME, name: 'Alex Kelly', address: 'alex@example.test' })).toEqual(alex);
    expect(readAccountSubscriptions(editor, { name: 'sam@example.test', address: 'alex@example.test' })).toEqual(alex);
    // An address in a subproperty of Schema.org email is an address too.
    expect(readAccountSubscriptions(editor, { name: 'sam@example.test' })?.subscriptions.map(item => [item.label, item.details]))
      .toEqual([['Payments', ['Informed']]]);
    // A resource that the source names is the account, whatever its address.
    expect(readAccountSubscriptions(editor, { iri: SHOP + 'sam', name: 'alex@example.test' }))
      .toMatchObject({ found: 'resource', subscriptions: [{ label: 'Payments', details: ['Informed'] }] });
    expect(readAccountSubscriptions(editor, { name: 'nobody@example.test' })).toEqual({ found: 'address', ambiguous: false, subscriptions: [] });
    // Without a resource or an address, the source does not say who the account is.
    expect(readAccountSubscriptions(editor, { actorId: ME })).toBeUndefined();
    expect(readAccountSubscriptions(editor, { name: 'Alex Kelly' })).toBeUndefined();
    expect(readAccountSubscriptions(editor, undefined)).toBeUndefined();
  });

  it('takes neither of two subscribers with the same address', async () => {
    const { session } = await open(undefined, { extra: secondAlex });
    const editor = session.editor!;
    expect(readAccountSubscriptions(editor, { name: 'alex@example.test' })).toEqual({ found: 'address', ambiguous: true, subscriptions: [] });
    // Another account is still found.
    expect(readAccountSubscriptions(editor, { name: 'sam@example.test' })?.ambiguous).toBe(false);
  });

  it('include the fact sheets of resources whose class the metamodel does not classify', async () => {
    const { session } = await open(undefined, { extra: catalogue });
    const editor = session.editor!;
    expect(editor.contents().unclassified.map(row => row.iri)).toContain(SHOP + 'products');
    expect(readAccountSubscriptions(editor, { name: 'alex@example.test' })?.subscriptions
      .map(item => [item.label, item.typeLabel, item.details])).toEqual([
      ['Payments', 'Application Component', ['Accountable', 'Service lead']],
      ['Products', 'Catalogue', ['Informed']],
      ['Web shop', 'Application Component', ['Informed']],
    ]);
  });

  it('leave out every subscription type and role whose label contains an address', async () => {
    const { session } = await open(undefined, { extra: addressLabels });
    expect(readAccountSubscriptions(session.editor!, { name: 'alex@example.test' })?.subscriptions
      .map(item => [item.label, item.details])).toEqual([['Payments', ['Accountable', 'Service lead']], ['Web shop', ['Informed', 'Lead']]]);
  });

  it('are not read from a model whose shapes declare no subscriptions, and no form is read to find that out', async () => {
    const { session } = await open({ name: 'alex@example.test' }, { form: false });
    const editor = session.editor!;
    const forms = vi.spyOn(editor, 'inventoryFields');
    expect(readAccountSubscriptions(editor, { name: 'alex@example.test' })).toBeUndefined();
    expect(forms).not.toHaveBeenCalled();
    forms.mockRestore();
    expect(session.accountSubscriptions).toBeUndefined();
  });

  it('are listed on Home, each linking to its fact sheet, with its type, subscription types and roles', async () => {
    const { section } = await home({ actorId: ME, name: 'alex@example.test' });
    expect(section?.querySelector('h2')?.textContent).toBe('Your subscriptions');
    expect([...section?.querySelectorAll('li') ?? []].map(item => [
      item.querySelector('a')?.textContent, item.querySelector('a')?.getAttribute('href'), item.querySelector('span')?.textContent,
    ])).toEqual([
      ['Payments', '/element?iri=' + SHOP + 'payments', 'Application Component · Accountable · Service lead'],
      ['Web shop', '/element?iri=' + SHOP + 'web-shop', 'Application Component · Informed'],
    ]);
    // Home shows no address, the account's own included.
    expect(section?.textContent).not.toContain('@');
  });

  it('show no address on Home, also when the host shows contact details', async () => {
    const { section } = await home({ name: 'alex@example.test' }, { extra: addressLabels, showContactDetails: true });
    expect([...section?.querySelectorAll('li span') ?? []].map(item => item.textContent))
      .toEqual(['Application Component · Accountable · Service lead', 'Application Component · Informed · Lead']);
    expect(section?.textContent).not.toContain('@');
  });

  it('say on Home that two subscribers have the address, once a draft edit adds the second', async () => {
    const { root, session } = await home({ name: 'alex@example.test' });
    expect(root.querySelectorAll('.law-home-subscriptions li')).toHaveLength(2);
    const editor = session.editor!;
    editor.edit('Add a second Alex', () => editor.store.addQuads(parseModelText(PREFIXES + secondAlex, 'text/turtle')));
    await settle();
    const section = root.querySelector('.law-home-subscriptions');
    expect(section?.querySelectorAll('li')).toHaveLength(0);
    expect(section?.textContent)
      .toContain('More than one subscriber in this model has the address you signed in with, so Home cannot tell which one is you.');
  });

  it('says on Home when no subscriber has the address, and shows nothing when the source does not name the account', async () => {
    expect((await home({ name: 'nobody@example.test' })).section?.textContent)
      .toContain('No fact sheet lists a subscriber with the address you signed in with.');
    await close();
    expect((await home(undefined)).section).toBeNull();
    await close();
    expect((await home({ iri: SHOP + 'nobody' })).section?.textContent).toContain('You are not subscribed to any fact sheet.');
  });
});

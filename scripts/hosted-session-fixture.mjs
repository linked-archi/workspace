// A hosted session for the host test page, without a platform: this file answers the workspace's requests in the browser
// test. It has the one model of the kernel's fixture, and its administrator can add, change and remove models. Only what the
// checks of Administration and of kept drafts need is here. The platform repository's own runs use the real service.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { DataFactory, Parser, Writer } from 'n3';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const API = '/platform/api/v1';
const TENANT = `${API}/tenants/team`;
const MODELS = `${TENANT}/workspaces/architecture/models`;
const roles = ['model', 'semantic', 'views', 'provenance'];

/** The digests of the build's metamodel files by path, and the digest that names them together, as the platform pins them. */
async function bundledSet(assets) {
  const files = {};
  for (const entry of await readdir(assets, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(ttl|trig|json)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    files[relative(assets, file).split(sep).join('/')] = sha256(await readFile(file));
  }
  const digest = sha256(Object.keys(files).sort().map(path => `${path}\t${files[path]}\n`).join(''));
  return { files, pin: { id: 'la-gram-bundled', sha256: digest } };
}

/**
 * Answers the requests of `page` as a platform whose workspace has the model `turtle`. Returns the bodies of the additions that it
 * got. `answer` can be replaced to refuse or to lose one. It gets the body, and returns a status and a JSON answer.
 *
 * `imported` has the identifiers of further models, as an operator imports them: editing is off, and every member can open
 * them. `changes` has the requests that turned editing on or removed a model, as their method and the model's identifier.
 *
 * `actorId` is the id that the session gives for the account. Without one, the workspace keeps no drafts after the page is
 * closed. `publish` makes a new version at the head of the branch, with one text of the model replaced by another.
 *
 * `account` has the `name` and the `email` that the sign-in gave. With it, the session keeps the account's own name and
 * settings as the platform does, and `accountChanges` has the changes that were saved. Without it, the session is that of
 * an earlier platform, which has no address for them.
 */
export async function serveHostedSession(page, { root, turtle, imported = [], actorId, account }) {
  const { files, pin } = await bundledSet(join(root, 'dist/assets'));
  const quads = new Parser().parse(turtle);
  const modelIri = quads.find(quad => quad.object.value === 'https://meta.linked.archi/core#Model').subject.value;
  // The kernel names a model's graphs under the model's namespace, and refuses any other name.
  const graph = role => new URL(`graph/${role}`, modelIri).href;
  const writer = new Writer({ format: 'application/trig' });
  for (const quad of quads) writer.addQuad(DataFactory.quad(quad.subject, quad.predicate, quad.object, DataFactory.namedNode(graph('model'))));
  const trig = await new Promise((resolve, reject) => writer.end((error, text) => error ? reject(error) : resolve(text)));

  const branch = { id: 'main', modelId: 'shop', name: 'main', headVersion: 'first' };
  const versions = {};
  const publish = (id, rdf) => {
    versions[id] = { rdf, manifest: { id, modelId: 'shop', modelIri, sha256: sha256(rdf), complete: true, assetBundle: pin,
      graphs: roles.map(role => ({ role, iri: graph(role) })) } };
    branch.headVersion = id;
  };
  publish('first', trig);
  const describe = (id, name) => ({ id, workspaceId: 'architecture', modelIri: `https://example.org/${id}/model`, names: [{ value: name }] });
  const stored = [{ id: 'shop', workspaceId: 'architecture', modelIri, names: [{ value: 'Shop', language: 'en' }] },
    ...imported.map(id => describe(id, `Imported ${id}`))];
  const readOnly = new Set(imported);
  const own = { chosenName: undefined, settings: {} };
  const ownName = () => own.chosenName ?? account?.name;
  const ownRevision = () => sha256(JSON.stringify([own.chosenName ?? null, own.settings]));
  const session = {
    additions: [],
    changes: [],
    accountChanges: [],
    publish: (id, from, to) => {
      const { rdf } = versions[branch.headVersion];
      if (!rdf.includes(from)) throw new Error(`The model has no text ${from}.`);
      publish(id, rdf.replaceAll(from, to));
    },
    answer: ({ id }) => {
      const added = describe(id, `Stored ${id}`);
      stored.push(added);
      return { status: 201, json: added };
    },
  };
  const answers = {
    '/platform-assets.json': () => ({ json: { files } }),
    [`${API}/session`]: () => ({ json: { issuer: 'https://identity.example.org', subject: 'admin', csrfHeader: 'X-CSRF', csrfToken: 'token',
      ...(actorId ? { actorId } : {}), ...(account ? { name: ownName(), email: account.email } : {}) } }),
    [`${TENANT}/account`]: request => {
      if (!account) return { status: 404, json: { code: 'not_found', message: 'The hosted session of this test has no such address.' } };
      if (request.method() === 'PATCH') {
        // A change names the revision that it was prepared against, as for the platform.
        if (request.headers()['if-match'] !== `"${ownRevision()}"`) {
          return { status: 412, json: { code: 'account_changed', message: 'The account has changed.' } };
        }
        const change = request.postDataJSON();
        // The platform refuses a model that the account cannot open.
        const first = change.settings?.firstModel;
        if (first && !stored.some(model => model.id === first)) {
          return { status: 400, json: { code: 'invalid_request', message: 'The account cannot open this model.' } };
        }
        session.accountChanges.push(change);
        if ('chosenName' in change) own.chosenName = change.chosenName ?? undefined;
        for (const [setting, value] of Object.entries(change.settings ?? {})) {
          if (value === null) delete own.settings[setting];
          else own.settings[setting] = value;
        }
      }
      return { headers: { ETag: `"${ownRevision()}"` }, json: { revision: ownRevision(), name: ownName(), providerName: account.name,
        ...(own.chosenName ? { chosenName: own.chosenName } : {}), settings: own.settings } };
    },
    [`${TENANT}/models/shop/editing-access`]: () => ({ json: { propose: true, publish: true, workspaceId: 'architecture', reviewPolicy: 'optional',
      manageReviewPolicy: true, directSave: true, manageMembers: true } }),
    [`${TENANT}/models/shop/branches`]: () => ({ json: { branches: [branch] } }),
    [`${TENANT}/models/shop/branches/main`]: () => ({ json: branch }),
    [`${TENANT}/models/shop/branches/main/reviews`]: () => ({ json: { reviews: [] } }),
    [`${TENANT}/workspaces`]: () => ({ json: { workspaces: [{ id: 'architecture', name: 'Shop architecture' }] } }),
    [`${TENANT}/workspaces/architecture`]: () => ({ json: { id: 'architecture', name: 'Shop architecture', reviewPolicy: 'optional' } }),
    [`${TENANT}/workspaces/architecture/members`]: () => ({ json: { revision: sha256(JSON.stringify([stored, [...readOnly]])), invitations: [],
      models: stored.map(({ id }) => ({ id, editingEnabled: !readOnly.has(id), requireGraphGrants: !readOnly.has(id) })),
      members: [{ id: `oidc-${'1'.repeat(64)}`, issuer: 'https://identity.example.org', subject: 'admin', self: true, role: 'administrator', grants: [] }] } }),
    [MODELS]: async request => {
      if (request.method() === 'GET') return { json: { add: true, manage: true, models: stored } };
      const body = request.postDataJSON();
      session.additions.push(body);
      return session.answer(body);
    },
  };
  const manage = request => {
    const id = new URL(request.url()).pathname.slice(MODELS.length + 1);
    const index = stored.findIndex(model => model.id === id);
    if (index < 0) return { status: 404, json: { code: 'not_found', message: 'The model is not available.' } };
    session.changes.push(`${request.method()} ${id}`);
    if (request.method() === 'DELETE') {
      stored.splice(index, 1);
      return { status: 204 };
    }
    readOnly.delete(id);
    return { json: { id, workspaceId: 'architecture', modelIri: stored[index].modelIri, editingEnabled: true, requireGraphGrants: true } };
  };
  const VERSIONS = `${TENANT}/models/shop/versions/`;
  const readVersion = request => {
    const [id, part] = new URL(request.url()).pathname.slice(VERSIONS.length).split('/');
    const found = versions[id];
    if (!found || (part && part !== 'rdf')) return { status: 404, json: { code: 'not_found', message: 'The version is not available.' } };
    return part ? { contentType: 'application/trig', body: found.rdf } : { json: found.manifest };
  };
  await page.route(url => url.pathname.startsWith(API) || url.pathname === '/platform-assets.json', async route => {
    const { pathname } = new URL(route.request().url());
    const answer = answers[pathname] ?? (pathname.startsWith(`${MODELS}/`) ? manage
      : pathname.startsWith(VERSIONS) ? readVersion : undefined);
    if (!answer) return route.fulfill({ status: 404, json: { code: 'not_found', message: 'The hosted session of this test has no such address.' } });
    const result = await answer(route.request());
    return result === undefined ? route.abort() : route.fulfill(result);
  });
  return session;
}

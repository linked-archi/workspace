// A hosted session for the host test page, without a platform: this file answers the workspace's requests in the browser
// test. It has the one model of the kernel's fixture, and its administrator can add models. Only what the checks of
// Administration need is here. The platform repository's own runs use the real service.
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
 */
export async function serveHostedSession(page, { root, turtle }) {
  const { files, pin } = await bundledSet(join(root, 'dist/assets'));
  const quads = new Parser().parse(turtle);
  const modelIri = quads.find(quad => quad.object.value === 'https://meta.linked.archi/core#Model').subject.value;
  // The kernel names a model's graphs under the model's namespace, and refuses any other name.
  const graph = role => new URL(`graph/${role}`, modelIri).href;
  const writer = new Writer({ format: 'application/trig' });
  for (const quad of quads) writer.addQuad(DataFactory.quad(quad.subject, quad.predicate, quad.object, DataFactory.namedNode(graph('model'))));
  const trig = await new Promise((resolve, reject) => writer.end((error, text) => error ? reject(error) : resolve(text)));

  const branch = { id: 'main', modelId: 'shop', name: 'main', headVersion: 'first' };
  const version = { id: 'first', modelId: 'shop', modelIri, sha256: sha256(trig), complete: true, assetBundle: pin,
    graphs: roles.map(role => ({ role, iri: graph(role) })) };
  const stored = [{ id: 'shop', workspaceId: 'architecture', modelIri, names: [{ value: 'Shop', language: 'en' }] }];
  const session = {
    additions: [],
    answer: ({ id }) => {
      const added = { id, workspaceId: 'architecture', modelIri: `https://example.org/${id}/model`, names: [{ value: `Stored ${id}` }] };
      stored.push(added);
      return { status: 201, json: added };
    },
  };
  const answers = {
    '/platform-assets.json': () => ({ json: { files } }),
    [`${API}/session`]: () => ({ json: { issuer: 'https://identity.example.org', subject: 'admin', csrfHeader: 'X-CSRF', csrfToken: 'token' } }),
    [`${TENANT}/models/shop/editing-access`]: () => ({ json: { propose: true, publish: true, workspaceId: 'architecture', reviewPolicy: 'optional',
      manageReviewPolicy: true, directSave: true, manageMembers: true } }),
    [`${TENANT}/models/shop/branches`]: () => ({ json: { branches: [branch] } }),
    [`${TENANT}/models/shop/branches/main`]: () => ({ json: branch }),
    [`${TENANT}/models/shop/versions/first`]: () => ({ json: version }),
    [`${TENANT}/models/shop/versions/first/rdf`]: () => ({ contentType: 'application/trig', body: trig }),
    [`${TENANT}/models/shop/branches/main/reviews`]: () => ({ json: { reviews: [] } }),
    [`${TENANT}/workspaces/architecture`]: () => ({ json: { id: 'architecture', name: 'Shop architecture', reviewPolicy: 'optional' } }),
    [`${TENANT}/workspaces/architecture/members`]: () => ({ json: { revision: sha256(String(stored.length)), invitations: [],
      models: stored.map(({ id }) => ({ id, editingEnabled: true, requireGraphGrants: true })),
      members: [{ id: `oidc-${'1'.repeat(64)}`, issuer: 'https://identity.example.org', subject: 'admin', self: true, role: 'administrator', grants: [] }] } }),
    [MODELS]: async request => {
      if (request.method() === 'GET') return { json: { add: true, models: stored } };
      const body = request.postDataJSON();
      session.additions.push(body);
      return session.answer(body);
    },
  };
  await page.route(url => url.pathname.startsWith(API) || url.pathname === '/platform-assets.json', async route => {
    const answer = answers[new URL(route.request().url()).pathname];
    if (!answer) return route.fulfill({ status: 404, json: { code: 'not_found', message: 'The hosted session of this test has no such address.' } });
    const result = await answer(route.request());
    return result === undefined ? route.abort() : route.fulfill(result);
  });
  return session;
}

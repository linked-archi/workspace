import '../dist/la-workspace.js';

const config = globalThis.__platformHostConfig;
delete globalThis.__platformHostConfig;
if (!config) throw new Error('Missing platform host test configuration');

const workspace = document.getElementById('workspace');
const log = document.getElementById('log');
for (const type of ['la-ready', 'la-error']) {
  workspace.addEventListener(type, event => { log.textContent += `${type} ${JSON.stringify(event.detail)}\n`; });
}
if (config.version) workspace.setAttribute('version', config.version);
workspace.config = {
  assetBase: new URL('/dist/', location.href).href,
  ...(config.authentication === 'session' ? {} : { getToken: async () => config.token }),
  source: {
    kind: 'platform',
    url: '/api/v1',
    tenantId: config.tenantId,
    modelId: config.modelId,
    ...(config.authentication ? { authentication: config.authentication } : {}),
    ...(config.access ? { access: config.access } : {}),
    assetManifestUrl: config.assetManifestUrl ?? '/platform-assets.json',
    assetBase: config.assetBase ?? '/pinned/',
  },
};

import '@linked.archi/workspace';
const workspace = document.querySelector('la-workspace');
if (workspace) workspace.config = { source: { kind: 'local' }, assetBase: new URL('./', document.baseURI).href };

// The host's own script: plain JavaScript, no build step. It loads the built bundles from dist/.
import '../dist/la-workspace.js';
import { createStubSource } from '../dist/testing.js';

const log = document.getElementById('log');
for (const id of ['first', 'second']) {
  const element = document.getElementById(id);
  for (const type of ['la-ready', 'la-navigate', 'la-dirty', 'la-error']) {
    element.addEventListener(type, event => {
      log.textContent += `${id} ${event.type} ${JSON.stringify(event.detail)}\n`;
    });
  }
}

document.getElementById('first').config = {
  source: createStubSource({ capabilities: { administer: true, identity: { iri: 'urn:example:host-user', name: 'Host User' } } }),
  getToken: async () => 'a-token-the-workspace-must-not-store',
};
document.getElementById('second').config = { source: createStubSource() };

document.getElementById('remove-second').addEventListener('click', () => {
  document.getElementById('second').remove();
});

# Working on linked-archi-workspace

An enterprise architecture workspace for Linked.Archi models: an inventory, fact sheets, reports and
diagrams over the RDF models la-gram edits. It is an embeddable app, a custom element and a Vue plugin,
plus a standalone site. It has no backend of its own, and all model logic comes from
`@linked.archi/kernel`.

| Path | Holds |
|---|---|
| `README.md` | what the workspace is and offers, how to try it and develop it |
| `docs/embedding.md` | the host's guide: the element, its configuration, events, routing, theming, the Content Security Policy |
| `src/` | the code: `element/`, `app/`, `sources/`, `model/`, `stores/`, `features/` (a folder per screen), `i18n/`, `styles/` |
| `standalone/`, `host-test/` | the standalone site; the plain HTML host page, with no Vue and no build step |
| `tests/`, `scripts/verify-*.mjs` | the tests, which are its executable specification (Vitest, Playwright) |

## Principles and conventions

- **The store is the model of record.** Every screen is a projection of the model. A component keeps
  nothing the model does not hold, except view state (filters, columns, open tabs).
- **The metamodel is data, not code.** Types, layers, fields, sections, permitted relationships,
  lifecycle, notation, viewpoints, reports and their labels come from the loaded Linked.Archi assets.
  No logic for one modelling language.
- **SHACL is the contract.** Shapes decide what a form offers, what a relation picker allows and what
  validation reports.
- **The kernel is the only model logic.** IRIs, relationship resources, removals, diff, merge,
  validation and serialization go through `@linked.archi/kernel`. The workspace never builds triples
  itself, so a model it saves is a model la-gram would have saved. Fix model logic in the kernel,
  publish, and pin the version here; never edit `node_modules`.
- **Every edit is a change set.** An edit goes into the draft as added and removed triples against a
  base version. The model source decides what saving, proposing or publishing means.
- **No backend is assumed.** The workspace reads and writes through the model-source interface, and
  asks a source what it can do (its capabilities) before offering an action.
- **A guest in the host's page.** No global styles, no `window` globals beyond the custom element's
  registration, no service worker, no listeners outliving the element. Bearer and CSRF tokens stay out
  of workspace storage.
- **Clean room.** Nothing is taken from another product: no code, UI text, documentation, data, icons,
  screenshots or visual design. Navigation follows public documentation; the look is our own.
- **Model data.** Components get model data from stores, and stores from the open model's source. A
  component never calls a model source or the kernel directly.
- **IRIs and terms.** No IRI is hard-coded in UI code except the published core vocabulary, which comes
  from the kernel's vocabulary module.
- **Text.** Navigation and commands use the typed message catalogue (`src/i18n/`). Names, types and
  fields use language-tagged RDF labels through the kernel.
- **Styles.** All styles are in `src/styles/workspace.css`, adopted into the shadow root, with classes
  prefixed `law-` and theme values as `--law-` custom properties, documented in `docs/embedding.md`.
  Components have no `<style>` blocks and no inline `style` bindings.
- **Accessibility.** Interactive elements are native controls. The grid follows the ARIA grid pattern,
  and every graph or chart has a table alternative.
- **Untrusted content.** Model content is untrusted: text is rendered as text, links are only
  `http(s)` and `mailto`, and images follow the host's policy.
- **Comments** say why, and name the requirement (Req n.m), the workspace decision (WD-n) or the
  platform decision (PD-n) behind a choice.
- **No working notes.** Don't add `.agents/`, `.kiro/`, `todo/`, plan or proposal files.

## Running

- `npm ci` for the locked dependencies. Update and include `package-lock.json` when dependencies change.
- `npm run dev`: the standalone site on http://127.0.0.1:5176/.
- `npm run typecheck`, `npm test`.
- `npm run build`: typecheck, the element bundle, the Vue plugin, type declarations and the standalone
  site.
- `npm run test:host`: after a build, the host test page in Chromium under a strict Content Security
  Policy. `npm run serve:host` serves it to open by hand, at http://127.0.0.1:5186/host-test/.
- `npm run test:platform`: after the workspace and platform builds, the platform host against
  disposable Git and RDF4J backends with the built `la-gram-git` CLI and its pinned assets.

## Finishing a change

1. **Tests.** `npm run typecheck` and `npm test`; for anything shown or clicked, the browser suite too
   (`npm run test:host`). A fixed bug gets a test that fails without the fix. A model the workspace
   saves opens in la-gram with no new findings.
2. **The host test page.** It still embeds the workspace, with no Vue and no build step, and its own
   styles look unchanged.
3. **`README.md`**: the feature's line, when the change alters what the workspace offers.
4. **`docs/embedding.md`**, when the change alters what a host configures, receives or styles.
5. **`CHANGELOG.md`**, when the change matters to those who use or embed the workspace: a line under
   *Unreleased*, written for them. What they have to do goes under *To do when upgrading*.
6. **Build.** `npm run build`.

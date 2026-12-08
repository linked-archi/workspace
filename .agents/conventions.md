---
inclusion: auto
description: Project conventions, architecture principles, and development workflow for linked-archi-workspace, the embeddable, metamodel-driven EA workspace over Linked.Archi models.
---

# linked-archi-workspace — Project Conventions

## What This Is

An enterprise architecture workspace for Linked.Archi models: an inventory, fact sheets, reports and diagrams,
navigated the way LeanIX users expect, over the same RDF models la-gram edits. It is an embeddable app
(platform decision PD-13): a custom element and a Vue plugin, plus a standalone site. It has no backend of its own,
and all model logic comes from `@linked.archi/kernel` (PD-14). Requirements are in
`.agents/specs/workspace/requirements.md`, and the plan is in `.agents/specs/workspace/plan.md`.

The chosen metamodel is loaded exactly as in la-gram (PD-17). ArchiMate 4.0 is the bundled default, not a
language-specific screen contract. Existing models retain their declarations. Organisations author their
metamodels in the Studio; the screens retain the mocks' layout. The demo and test projection now use ArchiMate RDF.

## Architecture Principles

1. **The store is the model of record.** Every screen is a projection of the model. Nothing is kept in a component
   that the model does not hold, except view state (filters, columns, open tabs).
2. **The metamodel is data, not code.** Types, layers, fields, sections, permitted relationships, lifecycle,
   notation, viewpoints, reports and their labels come from loaded Linked.Archi assets. There is no
   language-specific logic: no `if (type === 'lmm:Application')`.
3. **SHACL is the contract.** Shapes decide what a form offers, what a relation picker allows and what
   validation reports.
4. **The kernel is the only model logic.** IRIs, relationship resources, removals, diff, merge, validation and
   serialization go through `@linked.archi/kernel`. The workspace never builds triples itself, so a model it saves
   is a model la-gram would have saved.
5. **Every edit is a change set** (PD-08). An edit goes into the draft as added and removed triples against a base
   version. The model source decides what saving, proposing or publishing means.
6. **No backend is assumed.** The workspace reads and writes through the model-source interface, and asks a source
   what it can do (its capabilities) before offering an action.
7. **A guest in the host's page.** No global styles, no `window` globals beyond the custom element's registration,
   no service worker, no listeners outliving the element. Use the host's bearer provider or the platform's
   same-origin session. Keep bearer and CSRF tokens out of workspace storage.
8. **Clean room** (PD-03). Nothing is taken from Turbo EA or SAP LeanIX: no code, UI text, documentation, data,
   icons, screenshots or visual design. Navigation follows public documentation; the look is our own.

## Tech Stack

- **UI:** Vue 3.5 (Composition API) and TypeScript 5 strict. A hand-written custom element mounts the Vue app in
  its shadow root (WD-1).
- **Build:** Vite 8, in library mode for the element bundle (`vite.lib.config.ts`) and the Vue plugin
  (`vite.vue.config.ts`), and in app mode for the standalone site (`vite.site.config.ts`). Versions follow the
  platform's `ui/` where both use a package.
- **State:** Pinia, one store set per workspace instance (WD-3).
- **Routing:** vue-router: history with a base, hash, or memory (the default, WD-9).
- **Model:** `@linked.archi/kernel` (Oxigraph WASM, n3, rdf-validate-shacl), from W02.
- **Views:** the platform's published renderers (PD-15) and la-gram's canvas web component (L02).
- **Text:** a typed message catalogue, English first (WD-10).
- **Test:** Vitest with jsdom for units; Playwright (`scripts/verify-host.mjs`) against the plain HTML host page,
  served under a strict Content Security Policy by `scripts/serve.mjs`.

## Code Conventions

- **Model data.** Components get model data from stores, and stores from the open model's source. A component never
  calls a model source or the kernel directly.
- **IRIs and terms.** No IRI is hard-coded in UI code except the published core vocabulary, which comes from the
  kernel's vocabulary module. Type-specific behaviour comes from asset data.
- **Text.** Navigation and commands use the UI catalogue. Names, types, taxonomy categories and fields use
  language-tagged RDF labels through the kernel. The workspace supplies its preferred language. A general
  element heading reads the existing `arch:Element` class label.
- **Styles.** All styles are in `src/styles/workspace.css`, adopted into the shadow root, with classes prefixed
  `law-`. Components have no `<style>` blocks and use no inline `style` bindings (WD-8). Theme values are CSS custom
  properties prefixed `--law-`, documented in `docs/embedding.md`. No global CSS.
- **Accessibility.** Interactive elements are native controls (`<button>`, `<a>`, `<input>`). The grid follows the
  ARIA grid pattern, and every graph or chart has a table alternative.
- **Untrusted content.** Model content is untrusted: text is rendered as text, links are only `http(s)`/`mailto`,
  and images follow the host's policy.
- **Comments** explain *why* and name the requirement (Req n.m), the workspace decision (WD-n) or the platform
  decision (PD-n) behind a choice.

## File Structure

```
src/
  index.ts            the element bundle's entry: registers <la-workspace>, exports the types
  vue.ts              the Vue plugin entry: <LaWorkspace>, a wrapper around the element
  testing.ts          the testing entry: the stub source (never in the element bundle)
  config.ts           WorkspaceConfig, attributes, defaults
  errors.ts           WorkspaceError and its codes
  element/            the custom element, registration, events, styles, URL routing ownership
  app/                mounting, root component, top bar, routes, context (config, emit, t)
  sources/            the model-source interface, resolution, local RDF, platform editing and the test stub
  model/              editor-session.ts: workspace history, recovery, identity and export policy over kernel APIs
  stores/             Pinia stores: the session (open model, capabilities, draft count)
  features/           one folder per screen: home, inventory, reports, diagrams, admin, common
  i18n/               the message catalogue and translator
  styles/             workspace.css, the one stylesheet
standalone/           the standalone site (canonical local RDF demo)
host-test/            the plain HTML host page: no Vue, no build step, its own styles
scripts/              serve.mjs (static server with a strict CSP), verify-host.mjs (browser checks)
tests/                Vitest units
docs/                 embedding.md, the host's guide
```

## Running

- `npm ci` for the locked dependencies. Update and include `package-lock.json` when dependencies change.
- `npm run dev`: the standalone site on http://127.0.0.1:5176/.
- `npm run typecheck`, `npm test`.
- `npm run build`: typecheck, the element bundle, the Vue plugin, type declarations and the standalone site.
- `npm run test:host`: after a build, the host test page in Chromium under a strict CSP. `npm run serve:host`
  serves it to open by hand, at http://127.0.0.1:5186/host-test/.
- `npm run test:platform`: after the workspace and platform builds, run the W05 host against disposable
  Git and RDF4J backends with the built la-gram-git CLI and its pinned assets.

## Workflow

- **Specs are living documents, not gates.** A change and the documents that describe it go in together.
- **The plan has two copies.** The cross-repository editing track is in the platform's `docs/plan.md`; the
  workspace's part, in more detail, is `specs/workspace/plan.md`. A change to one changes the other in the same
  piece of work.
- **Task folders.** A piece of work another person or agent may have to continue gets a folder,
  `.agents/tasks/<name>/`, written before the work: its README (goal, what was decided), `requirements.md`,
  `design.md` and `tasks.md` (a checklist, ticked as it goes, with a dated note where it stopped).
- **Platform decisions.** A decision that affects other repositories goes to the platform's register as a PD; one
  internal to the workspace is a WD in `design.md`.

### Finishing a change

A change is finished when each of these says what the workspace does now:

1. **Tests.** Typecheck and unit tests; for anything shown or clicked, the browser suite too. A fixed bug gets a
   test that fails without the fix. Model changes pass the kernel's conformance suite (la-gram opens the result
   with no new findings).
2. **The host test page.** It still embeds the workspace, with no Vue and no build step, and its own styles still
   look unchanged.
3. **`README.md`**: the feature's line, when it changes what the workspace offers.
4. **`specs/workspace/requirements.md`**: its acceptance criteria, numbered (Req n.m), as requirements: what the
   workspace does, never "as another tool does".
5. **`specs/workspace/design.md`**: how it works; a choice made for a reason as a numbered decision (WD-n).
6. **`specs/workspace/tasks.md`**: the `- [x]` lines under their ticket, with `(Req n.m)` and the test files; an
   entry at the top of the change log; known limitations; findings not started as `- [ ]` "recorded (date), not
   started".
7. **UI mocks** in `specs/workspace/ui/`, when a screen changes from what they show.

## Key References

- Requirements: `#[[file:.agents/specs/workspace/requirements.md]]`
- Design: `#[[file:.agents/specs/workspace/design.md]]`
- Plan: `#[[file:.agents/specs/workspace/plan.md]]`
- Tasks and change log: `.agents/specs/workspace/tasks.md` (read when finishing a change)
- Platform decisions: `../linked-archi-platform/docs/decisions.md`
- la-gram's behaviour and file formats: `../../modellers/la-gram/docs-site/reference/file-formats.md`
- Primary assets: `linked-archi-meta/modelingLanguages/archimate/4.0/`; compatibility: `archimate/3.2/`
- Optional LeanIX vocabulary: `linked-archi-meta/modelingLanguages/leanIX/README.md`

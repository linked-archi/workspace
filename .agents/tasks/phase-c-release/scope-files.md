# Files changed outside linked-archi-workspace

## Kernel alignment and local scope renames, 2026-12-01

Paths are relative to the repository named in each section.

### Kernel

- `.agents/specs/kernel/tasks.md` records consumer adoption and the large-model checks.
- `.agents/tasks/npm-release-scope/tasks.md` records the release source, digest and qualification.

### la-gram

- `.agents/tasks/kernel-migration/README.md` gives the installed kernel name and completed migration status.
- `.agents/tasks/kernel-migration/tasks.md` records the checks on the existing committed kernel pin,
  built canvas and session, and CLI release candidate.

### Metamodel Studio

- `tests/kernel/linked.archi-kernel-0.1.5.tgz` and `package-lock.json` install the same archive as la-gram and the workspace.
- `.agents/specs/studio/tasks.md` records the new archive and the Studio and interoperability checks.

### rdf2docs

- `packages/diagram-viewport/package.json` applies the dotted scope to the shared viewport.
- `README.md` gives the package name and archive filename used by the workspace.
- `.agents/tasks/shared-diagram-viewport/tasks.md` records the archive and source, JAR and consumer checks.

### Platform

- `ui/apps/explorer-static/package.json`, `ui/apps/portal/package.json` and
  `ui/packages/view-adapters/package.json` name the private packages under the dotted scope.
- `ui/apps/portal/src/App.vue`, `ui/apps/portal/src/ImportPanel.vue`, `ui/tests/adapters.test.ts`,
  `ui/tests/imports.test.ts` and `ui/tests/snapshot.test.ts` import the renamed view adapters.
- `ui/package-lock.json` resolves the renamed local packages.
- `docs/ui-modules.md` lists the current names. `docs/decisions.md` records the previously selected
  kernel scope and registry. `docs/npm-releases.md` identifies the packages installed locally.
  `docs/plan.md` records the clean consumer checks and the open publication gate.

## Initial public npm scope migration, 2026-11-29

The changes below prepare the nine public npm packages and their consumers for the `@linked.archi`
scope. Paths are relative to each repository. In the archive lists, the hyphenated filename is
retired and the dotted filename is the installed replacement.

## Kernel

### Document the scoped packages and installation commands

- `.agents/specs/kernel/design.md`
- `.agents/specs/kernel/requirements.md`
- `README.md`

### Record the release scope and its qualification

- `.agents/specs/kernel/tasks.md`
- `.agents/tasks/npm-release-scope/tasks.md`

### Resolve the scoped packages in manifests and lockfiles

- `package-lock.json`
- `package.json`

### Exercise and describe the kernel package self-reference

- `src/__tests__/conformance.test.ts`
- `src/index.ts`

## la-gram

### Document the scoped packages and installation commands

- `.agents/conventions.md`
- `.agents/specs/la-gram/design.md`
- `.agents/specs/la-gram/requirements.md`
- `.agents/tasks/kernel-migration/api-usage.md`
- `README.md`
- `RELEASING.md`
- `docs-site/developing/assets.md`
- `docs-site/developing/building.md`
- `docs-site/developing/index.md`
- `docs-site/index.md`
- `docs-site/operating/ci.md`
- `docs-site/operating/container-image.md`
- `docs-site/reference/la-gram-git.md`
- `packages/la-gram-git/README.md`
- `packages/la-gram-git/docs/gitaly.md`

### Record the release scope and its qualification

- `.agents/specs/la-gram/tasks.md`
- `.agents/tasks/kernel-migration/README.md`
- `.agents/tasks/kernel-migration/tasks.md`

### Resolve the kernel in application code, tests, public bundle types and API inventory

- `.agents/tasks/kernel-migration/inventory-api.mjs`
- `packages/la-gram-canvas/index.d.ts`
- `packages/la-gram-session/protocol.d.ts`
- `src/__tests__/app.test.ts`
- `src/__tests__/bench-model.test.ts`
- `src/__tests__/converter-models.test.ts`
- `src/__tests__/create-app.test.ts`
- `src/__tests__/drawn-extensions.test.ts`
- `src/__tests__/kernel-interoperability.test.ts`
- `src/__tests__/kernel-package.test.ts`
- `src/__tests__/kernel/basic-fixture.ts`
- `src/__tests__/kernel/basic-metamodel.test.ts`
- `src/__tests__/kernel/catalogue.test.ts`
- `src/__tests__/kernel/folders.test.ts`
- `src/__tests__/kernel/iri-conformance.test.ts`
- `src/__tests__/kernel/model-contents-index.test.ts`
- `src/__tests__/kernel/palette-snapshot.test.ts`
- `src/__tests__/kernel/property-catalog.test.ts`
- `src/__tests__/kernel/provenance.test.ts`
- `src/__tests__/kernel/questions.test.ts`
- `src/__tests__/kernel/rdf-scope.test.ts`
- `src/__tests__/kernel/relationship-ranking.test.ts`
- `src/__tests__/kernel/relationship-validity.test.ts`
- `src/__tests__/kernel/validation-engine.test.ts`
- `src/__tests__/workbench.test.ts`
- `src/app.ts`
- `src/bundled-assets.ts`
- `src/cli/__tests__/package.test.ts`
- `src/cli/check.ts`
- `src/cli/diff.ts`
- `src/cli/init.ts`
- `src/cli/main.ts`
- `src/cli/merge.ts`
- `src/cli/models.ts`
- `src/collab/__tests__/rdf-yjs-binding.test.ts`
- `src/collab/rdf-yjs-binding.ts`
- `src/collab/start.ts`
- `src/editing-session.ts`
- `src/git/__tests__/conflicts-panel.test.ts`
- `src/git/__tests__/git-auto-commit.test.ts`
- `src/git/__tests__/git-merge.test.ts`
- `src/git/__tests__/git-pull.test.ts`
- `src/git/__tests__/git-sync.test.ts`
- `src/git/conflicts-panel.ts`
- `src/git/git-auto-commit.ts`
- `src/git/git-history.ts`
- `src/git/git-merge.ts`
- `src/git/git-model-settings.ts`
- `src/git/git-observation.ts`
- `src/git/git-open.ts`
- `src/git/git-pull.ts`
- `src/git/git-review.ts`
- `src/git/git-save.ts`
- `src/git/git-sync.ts`
- `src/git/merge-support.ts`
- `src/git/providers/provider.ts`
- `src/import-export/__tests__/archimate-importer.test.ts`
- `src/import-export/__tests__/ttl-file-io.test.ts`
- `src/import-export/__tests__/ttl-fileio.test.ts`
- `src/import-export/archimate-importer.ts`
- `src/import-export/index.ts`
- `src/import-export/ttl-file-io.ts`
- `src/index.ts`
- `src/layout/__tests__/bands.test.ts`
- `src/layout/__tests__/layout.test.ts`
- `src/layout/__tests__/reroute.test.ts`
- `src/layout/bands.ts`
- `src/layout/elk-result.ts`
- `src/layout/grid-layout.ts`
- `src/layout/layout-types.ts`
- `src/layout/reroute.ts`
- `src/layout/view-layout.ts`
- `src/ui/__tests__/model-tree-facts.test.ts`
- `src/ui/__tests__/mount-ui.test.ts`
- `src/ui/appearance-selection.ts`
- `src/ui/arrange-view.ts`
- `src/ui/canvas/__tests__/appearance-render.test.ts`
- `src/ui/canvas/__tests__/append-interaction.test.ts`
- `src/ui/canvas/__tests__/canvas-arrange.test.ts`
- `src/ui/canvas/__tests__/canvas-clipboard.test.ts`
- `src/ui/canvas/__tests__/canvas-search.test.ts`
- `src/ui/canvas/__tests__/connect-integration.test.ts`
- `src/ui/canvas/__tests__/connect-interaction.test.ts`
- `src/ui/canvas/__tests__/connection-docking.test.ts`
- `src/ui/canvas/__tests__/custom-shapes.test.ts`
- `src/ui/canvas/__tests__/decoration-symbols.test.ts`
- `src/ui/canvas/__tests__/diagram-canvas.test.ts`
- `src/ui/canvas/__tests__/drawing-order.test.ts`
- `src/ui/canvas/__tests__/keyboard-guard.test.ts`
- `src/ui/canvas/__tests__/nesting.test.ts`
- `src/ui/canvas/__tests__/notation-fallback-integration.test.ts`
- `src/ui/canvas/__tests__/notation-integration.test.ts`
- `src/ui/canvas/__tests__/notation-shape-fixtures.ts`
- `src/ui/canvas/__tests__/notation-shapes.test.ts`
- `src/ui/canvas/__tests__/notation-styles.test.ts`
- `src/ui/canvas/__tests__/rdf-append-menu-provider.test.ts`
- `src/ui/canvas/__tests__/rdf-context-pad-provider.test.ts`
- `src/ui/canvas/__tests__/rdf-element-retype.test.ts`
- `src/ui/canvas/__tests__/rdf-label-editing.test.ts`
- `src/ui/canvas/__tests__/rdf-modeling.test.ts`
- `src/ui/canvas/__tests__/rdf-renderer.test.ts`
- `src/ui/canvas/__tests__/rdf-replace-menu.test.ts`
- `src/ui/canvas/__tests__/rdf-rule-provider.test.ts`
- `src/ui/canvas/__tests__/relationship-resolution.test.ts`
- `src/ui/canvas/__tests__/render-harness.ts`
- `src/ui/canvas/__tests__/view-canvas.test.ts`
- `src/ui/canvas/canvas-clipboard.ts`
- `src/ui/canvas/canvas-model-readers.ts`
- `src/ui/canvas/diagram-canvas.ts`
- `src/ui/canvas/drawing-order-actions.ts`
- `src/ui/canvas/embedded-diagram-preview.ts`
- `src/ui/canvas/nesting.ts`
- `src/ui/canvas/notation-shapes.ts`
- `src/ui/canvas/notation-styles.ts`
- `src/ui/canvas/rdf-append-menu-provider.ts`
- `src/ui/canvas/rdf-context-pad-provider.ts`
- `src/ui/canvas/rdf-element-replace-menu-provider.ts`
- `src/ui/canvas/rdf-element-retype.ts`
- `src/ui/canvas/rdf-label-editing.ts`
- `src/ui/canvas/rdf-link-label.ts`
- `src/ui/canvas/rdf-modeling.ts`
- `src/ui/canvas/rdf-ordering.ts`
- `src/ui/canvas/rdf-pair-connect-menu-provider.ts`
- `src/ui/canvas/rdf-renderer.ts`
- `src/ui/canvas/rdf-replace-menu-provider.ts`
- `src/ui/canvas/rdf-rule-provider.ts`
- `src/ui/canvas/relationship-resolution.ts`
- `src/ui/canvas/view-reference.ts`
- `src/ui/canvas/zoom-in.ts`
- `src/ui/figure-bar.ts`
- `src/ui/model-tree-facts.ts`
- `src/ui/mount-ui.ts`
- `src/ui/panels/__tests__/graph-panel.test.ts`
- `src/ui/panels/__tests__/history-panel.test.ts`
- `src/ui/panels/__tests__/model-explorer.test.ts`
- `src/ui/panels/__tests__/palette-panel.test.ts`
- `src/ui/panels/__tests__/property-panel.test.ts`
- `src/ui/panels/__tests__/property-picker.test.ts`
- `src/ui/panels/__tests__/sparql-editor.test.ts`
- `src/ui/panels/__tests__/tree-filter.test.ts`
- `src/ui/panels/__tests__/type-guide-panel.test.ts`
- `src/ui/panels/__tests__/validation-panel.test.ts`
- `src/ui/panels/app-toolbar.ts`
- `src/ui/panels/canvas-toolbar.ts`
- `src/ui/panels/graph-panel.ts`
- `src/ui/panels/graph-view.ts`
- `src/ui/panels/history-panel.ts`
- `src/ui/panels/model-diff-view.ts`
- `src/ui/panels/model-explorer.ts`
- `src/ui/panels/palette-panel.ts`
- `src/ui/panels/property-panel.ts`
- `src/ui/panels/property-picker.ts`
- `src/ui/panels/rdf-panel.ts`
- `src/ui/panels/sparql-editor.ts`
- `src/ui/panels/tree-filter.ts`
- `src/ui/panels/type-guide-panel.ts`
- `src/ui/panels/validation-panel.ts`
- `src/ui/views/__tests__/catalog-view.test.ts`
- `src/ui/views/__tests__/matrix-view.test.ts`
- `src/ui/views/__tests__/view-membership.test.ts`
- `src/ui/views/catalog-view.ts`
- `src/ui/views/matrix-view.ts`
- `src/ui/views/view-members.ts`
- `vitest.config.ts`

### Use the CLI scope and npm-generated archive name in release jobs, templates and the container

- `.github/workflows/la-gram.yml`
- `ci/README.md`
- `ci/github/la-gram-git.yml`
- `ci/gitlab/la-gram-git.gitlab-ci.yml`
- `packages/la-gram-git/.dockerignore`
- `packages/la-gram-git/Dockerfile`
- `src/__tests__/pull-deploy.test.ts`

### Resolve the scoped packages in manifests and lockfiles

- `package-lock.json`
- `package.json`
- `packages/la-gram-canvas/package.json`
- `packages/la-gram-git/package.json`
- `packages/la-gram-session/package.json`

### Install the shared kernel archive under its npm-generated filename

- `vendor/linked-archi-kernel-0.1.5.tgz`
- `vendor/linked.archi-kernel-0.1.5.tgz`

### Resolve the kernel in each build and escape the literal dot in webpack patterns

- `webpack.config.js`

## Platform

### Document the scoped packages and installation commands

- `docs/architecture.md`
- `docs/ui-modules.md`
- `ui/README.md`

### Record the release scope and its qualification

- `docs/plan.md`

### Resolve the scoped packages in manifests and lockfiles

- `ui/apps/explorer-static/package.json`
- `ui/apps/portal/package.json`
- `ui/package-lock.json`
- `ui/packages/capability-map/package.json`
- `ui/packages/graph-core/package.json`
- `ui/packages/graph-engine/package.json`
- `ui/packages/graph-view/package.json`
- `ui/packages/report-view/package.json`
- `ui/packages/view-adapters/package.json`
- `ui/packages/view-contracts/package.json`

### Resolve the scoped renderer imports and enforce their module boundaries

- `ui/apps/explorer-static/src/main.ts`
- `ui/apps/portal/src/App.vue`
- `ui/apps/portal/src/catalog.ts`
- `ui/apps/portal/src/main.ts`
- `ui/packages/capability-map/src/CapabilityBranch.vue`
- `ui/packages/capability-map/src/CapabilityMap.vue`
- `ui/packages/capability-map/src/hierarchy.ts`
- `ui/packages/graph-core/src/presentation.ts`
- `ui/packages/graph-core/src/projection.ts`
- `ui/packages/graph-core/src/search.ts`
- `ui/packages/graph-core/src/structure.ts`
- `ui/packages/graph-engine/src/export.ts`
- `ui/packages/graph-engine/src/index.ts`
- `ui/packages/graph-view/src/EntitySearch.vue`
- `ui/packages/graph-view/src/GraphView.vue`
- `ui/packages/graph-view/src/export.ts`
- `ui/packages/graph-view/src/presentation.ts`
- `ui/packages/graph-view/src/projection.ts`
- `ui/packages/report-view/src/DashboardView.vue`
- `ui/packages/report-view/src/ReportView.vue`
- `ui/packages/report-view/src/export.ts`
- `ui/packages/report-view/src/image-export.ts`
- `ui/packages/view-adapters/src/generators.ts`
- `ui/packages/view-adapters/src/prototype.ts`
- `ui/packages/view-adapters/src/report.ts`
- `ui/packages/view-adapters/src/snapshot.ts`
- `ui/packages/view-adapters/src/synthetic.ts`
- `ui/scripts/check-boundaries.mjs`
- `ui/tests/adapters.test.ts`
- `ui/tests/dashboard.test.ts`
- `ui/tests/graph-interaction.test.ts`
- `ui/tests/graph.test.ts`
- `ui/tests/snapshot.test.ts`
- `ui/tests/views.test.ts`

## Metamodel Studio

### Document the scoped packages and installation commands

- `.agents/conventions.md`
- `.agents/specs/studio/design.md`
- `.agents/specs/studio/requirements.md`
- `README.md`
- `fixtures/README.md`

### Record the release scope and its qualification

- `.agents/specs/studio/plan.md`
- `.agents/specs/studio/tasks.md`
- `.agents/tasks/phase-c-engine/tasks.md`

### Resolve the scoped packages in manifests and lockfiles

- `package-lock.json`
- `package.json`
- `packages/engine/package.json`

### Load the shared kernel and its bundled assets in Studio checks

- `scripts/sync-fixtures.mjs`
- `tests/kernel/consumers.test.mjs`
- `tests/kernel/fixtures.test.mjs`
- `tests/kernel/kernel.mjs`
- `tests/kernel/vitest.config.mjs`
- `tests/ui/studio.ui.test.js`

### Install the shared kernel archive under its npm-generated filename

- `tests/kernel/linked-archi-kernel-0.1.5.tgz`
- `tests/kernel/linked.archi-kernel-0.1.5.tgz`

## Maintainer release documentation, 2026-11-30

| Repository | File | Reason |
| --- | --- | --- |
| Kernel | `RELEASING.md` | Document packing, approval, publication and verification of the released kernel |
| Kernel | `.agents/tasks/npm-release-scope/tasks.md` | Link the maintainer guide from the release review |
| Platform | `README.md` | Link the shared release instructions in the repository's document index |
| Platform | `docs/npm-releases.md` | List the nine package owners and document the common release process |
| Platform | `mkdocs.yml` | Include the release guide in the documentation site |
| Platform | `ui/README.md` | Document the packed renderer checks and publication order |
| Metamodel Studio | `README.md` | Document the engine's npm release and identify the standalone Studio release artifacts |
| Metamodel Studio | `.agents/tasks/phase-c-engine/tasks.md` | Link the engine's release steps from the qualification evidence |
| la-gram | `README.md` | Describe the shared CLI tarball used by npm and the image jobs |
| la-gram | `RELEASING.md` | Document the first-release token and the direct publish permission the workflow needs |
| la-gram | `.agents/tasks/kernel-migration/tasks.md` | Record the documentation and the verified CLI release environment |

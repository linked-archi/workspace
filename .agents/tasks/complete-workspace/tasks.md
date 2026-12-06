# Implementation checklist

- [x] W01 local unit/build/host checks. The dev server also opens the RDF demo.
- [x] K01 qualified kernel source history, CI and clean packed installs.
- [x] K02a browser/session contracts.
- [x] S01 ArchiMate demo and shared conformance fixtures.
- [x] W02 real RDF open/save and full-model preservation.
- [x] W03/W04 local inventory, editing, relationships, validation and recoverable drafts.
- [ ] W03 60 fps scroll qualification.
- [x] L01 and local K02b package freeze and both-application conformance.
- [ ] K02b publication and consumer qualification from the registry.
- [ ] W05/F02–F04 shared versioned persistence and conflicts. Qualify hosted Phase C capabilities
  through W05/F05 during server work.
- [x] Local Phase C. W06 staged diagrams, W07 reports and reviewed import, and W08 metamodel inspection
  and Studio handoff are [qualified](../phase-c-administration/tasks.md).
- [ ] Phase C registry release verification (R01 and Studio engine). See the
  [candidate review](../phase-c-release/tasks.md).
- [ ] W09 live shared draft interoperability.
- [ ] Documentation and full acceptance checks.

## Owner-directed continuation — 2026-11-24

- [x] Read the reworded PD-16/PD-17 and WD-15 before continuing. Fixed mock layouts; chosen metamodel content;
  organisational tailoring belongs in the Studio. No decision status is assigned by this task.
- [x] Step 1: workspace `typecheck`, `test` (**6 files / 34 tests**), `build`, and `test:host` (**11 checks**) passed.
- [x] Step 1: la-gram browser suite (**4 files / 95 tests**), Electron build, CLI checks on documentation examples
  and smoke model, and the packed CLI installed in an isolated consumer all passed.
- [x] Step 1: `verify-interoperability.mjs` passed: canonical no-edit save; field edit/undo/redo; dirty-config guard;
  IndexedDB recovery; view membership; model questions; la-gram canvas rename; complete RDF equality on return.
  The recovery check exposed an ordering race; queued writes now prevent an older undo checkpoint deleting a redo.
  Explicit accessible names were added to the view and question selectors.
- [x] Step 2: kernel verification committed as `fa73c6ef49b6b4b63fd62a1c531502dade8c5257`, after source checkpoint
  `0cee219`; la-gram migration committed as `5bc91235eb4800daf60791e3a044fc102ea40b3b`, naming that kernel commit.
- [x] Step 2: workspace verification and the owner's decision clarifications committed after those two repositories.
- [x] Step 3: migration documentation/API inventory and removal of kernel copy-transition instructions.
  API inventory covers 59 module paths; strict la-gram docs build passed. Individual files/reasons are recorded
  in the migration task and `external-files.json`. Runtime code was unchanged.
- [x] Step 4: application session and seven tests moved here; neutral SHACL descriptors/RDF edits retained in kernel.
  Both consume identical 0.1.1 archives (SHA-256 `945ebbec76ca9c17bcbac31a165c7ec2d8042ba9e1dccdc259ecfd9836d4f1ee`).
  Kernel: typecheck, 52 files / 839 tests. Workspace: typecheck/build, 7 files / 41 tests, 11 host checks, full
  bidirectional browser handoff. la-gram: typecheck, 119 files / 2,042 tests, all build targets, 95 browser tests,
  CLI documentation/smoke/isolated-install checks, strict docs build. All passed. No completion gate is inferred.
- [x] Step 5: S01 authorable presentation terms in linked-archi-meta and refill of the six mock screens.
  The running element page uses the same terms, SHACL sections, order and weights as the mock projection.
  Chromium checked the original layout CSS and the navigation, inventory, related-target, review and report controls.
- [x] Final package requalification, 2026-11-25. Meta `0a9d774`, kernel `8fce481`, la-gram `8c3b7f6`.
  Identical kernel 0.1.2 archives (SHA-256
  `fa5e5d9a682061fc32e782892b7afeb9b2d36773cd38f3eea48a97f1c15d0a96`).
  Kernel: typecheck and 52 files / 840 tests. Workspace: 7 files / 41 tests, typecheck/build, 11 host checks
  and the dev mount. la-gram: 118 files / 2,023 tests after removing the duplicate ModelIO tests,
  typecheck, web/desktop/CLI builds, 95 browser tests, docs and installed CLI checks. KM-11 canonical
  Turtle and TriG outputs matched the pre-migration App.
- [x] Real browser handoff, ArchiMate 4.0 and declared 3.2. The 4.0 field edit raises completeness from
  50% to 100% before the canvas rename. The 3.2 seed normalizes identically in both, keeps its conformance
  declaration, multilingual label, unknown property, qualified relationship, geometry and incoming provenance,
  and round-trips byte-identically after the edits. The edited concepts carry each tool's own provenance.

## Terminology correction for review

- [x] Remove the entire dedicated element-terminology mechanism from source assets and both consumers'
  shared kernel. All chosen metamodels use ontology, taxonomy and shape labels with their authored language tags.
- [x] Rebuild both consumers from the same draft 0.1.3 archive. Record verification in the individual task logs.
  Keep the implementation and documentation diffs available for owner review.

## Field-presence measure correction for review

- [x] Remove the score after reviewing its use. It rewarded filling fields independently of validation. Restore
  the pre-S01 core ontology and shapes. Keep the authored SHACL display properties, validation and the mock layouts.
- [x] Align the platform and Studio plans with the SHACL and RDF label contract. The platform strict docs build passed.
- [x] Install the draft kernel 0.1.4 in both apps. Archive SHA-256
  `69ec56c0a6fb4b988a5dae789f1f9b041ff3a2b6f08d213f52cbdaf79c136a88`.
- [x] Verify the default and 3.2 models through the two real applications. Recheck the saved definition's RDF value,
  language, and preservation on round trip. See each repository's task log for the test results and draft package pin.

## Continue after meta review

- [x] Verify `d46b2c1` against the installed draft kernel. All 272 mapped assets match and both consumers'
  archives have the same digest. The meta metadata tests pass.
- [x] W04 local review and editing. The workspace previews type-change conflicts and shows changes by element,
  provenance and findings in Review. The 4.0 browser handoff verifies creation, drawing cascades, exact
  change-set replay and a deliberate type change with matching violations. ArchiMate 3.2 remains declared.
- [x] Rebuild la-gram web, desktop and CLI on the pinned archive. All 95 browser tests and the CLI example
  and smoke checks pass. See the kernel-migration task for the consumer evidence.
- [x] Workspace typecheck, build, 42 unit tests, 11 host checks, expanded browser exchange and mock-data
  freshness passed. The platform strict documentation build passed.

## Local package qualification and next work

- [x] K01: repack kernel `8893388`. Its 0.1.4 archive matches both consumers. An empty Vitest project
  loaded the core and default metamodel offline and read the SHACL form sections. Typecheck, 841 tests and
  the 272-asset comparison against reviewed meta passed.
- [x] L01: la-gram `8494f1d` packaged the macOS ARM64 Electron app with the same kernel. Its renderer assets
  match and the workbench starts with a disposable profile and mock keychain. See the migration task.
- [x] K01: verify the history imported during the GitHub move. Kernel `7f17a3a` passed hosted CI, its
  clean local rehearsal and a packed consumer install. The separate W04 preview install also passed.
  Record the ArchiMate 3.2 asset difference for K02b release qualification.
- [x] K02a: qualify the workspace validation worker under host CSP. The browser tests check the initial SPARQL
  results, an edit reflected in the same worker, teardown and the validation result in the 4.0/3.2 handoff suite.
- [x] K02a: qualify the local save and recovery base. The browser recovers an edit against the saved RDF
  and confirms a byte-identical export after discard.
- [x] K02a/W04: preserve the RDF terms in SHACL form choices and typed text, and retain unsupported values.
- [x] K02a: qualify source-scoped recovery and workspace-owned session teardown. The real browser checks
  identical RDF across named local sources. Unit tests cover anonymous adapter isolation, late opens and imports,
  and reopening legacy files with the same identities.
- [x] K02a/W04: add class-filtered references and scalar inputs to the fact sheet. Show existing RDF for
  fields that require a read-only editor.
- [x] K02a/W04: use nested shape descriptors and ownership-aware resource edits in the fact sheet. Both
  browser builds used the same draft archive for owned and shared cases.
- [x] S01/W04: generate a pinned ArchiMate 4.0 extension through the Studio engine and qualify local form
  and canvas edits in both browser applications. The model declares the base and extension. Both apps read
  the same generated assets by IRI, agree on the authored findings and preserve the full RDF handoff.
- [ ] Complete remaining W03/W04 grid, form, editing and fact-sheet acceptance work, plus release qualification.
- [x] W02: qualify all six supported local formats against la-gram. Keep the detected format on save, reject
  loss of RDF terms and verify preserved graph roles, geometry and provenance.
- [x] W02: record cold and warm opens, type filter, text search and renderer heap on the generated
  10,000-element model. The benchmark exercises real relationships and diagram placements.
- [x] W02: implement Jump to and Home type summary links. Verify keyboard focus and RDF labels in the host.
- [x] W02: preserve original files on metamodel failure and protect unknown-type RDF. Verify the failed-file
  download and a known edit next to unknown RDF in the live browser suites.
- [x] W03: virtualise the inventory grid and verify visible RDF rows, keyboard navigation and browser
  accessibility semantics on the benchmark model. Group type filters by the chosen metamodel.
- [x] Qualify W03 SHACL columns with visibility, width, order, sorting and freezing under the strict host CSP.
  The two-app Studio case exercises an authored field in the inventory and retains byte-identical RDF.
- [x] Both checkouts install the same qualified K02b candidate. The shared open/save/validation fixture runs
  in the kernel and both consumer unit suites. The browser matrix passed on the candidate.
- [x] Filter W03 inventory by outgoing relationship to an element or target class. The local projection
  matches SPARQL. The host verifies combination with text, type and current validation findings.
- [x] Verify the `0.1.5-k02b.1` drawing-order handoff. The isolated la-gram build sets the placement's `zOrder`,
  the workspace edits its element, and la-gram reopens the same RDF and paints the saved order.
- [x] Edit supported W03 inventory cells through the shared SHACL controls. The strict host verifies focus and
  undo, and the Studio-generated field edit reopens byte for byte in la-gram.
- [x] Preview and apply a common SHACL property across selected W03 inventory rows with one undo. The strict
  host and isolated la-gram handoff passed. See the workspace task log for the exact RDF and benchmark results.
- [x] Persist private W03 inventory views in the browser and save filtered rows as an RDF catalog. Verify source
  isolation and byte-identical reopening with actual catalog rows in isolated la-gram. Keep shared presets open
  for the W05 source capability.
- [x] Filter W03 inventory rows by current SHACL severity. Compare distinct row counts with SPARQL, exercise
  the worker under the strict host CSP, and restore severity choices from saved views.
- [x] Match W03 type filters through the authored subclass hierarchy. Reference SPARQL and the Studio extension
  verify counts across taxonomy groups and byte-identical TriG in isolated la-gram.
- [x] Filter W03 inventory by the authored current lifecycle stage. The default demo hides the facet and the
  Studio extension qualifies inherited stage fields and byte-identical reopening in isolated la-gram.
- [x] Filter W03 inventory by explicit RDF source provenance. Reference SPARQL and the isolated la-gram
  handoff verify origin membership and exact RDF preservation. Keep graph-scoped source work in F02 and W05.
- [x] Filter named W03 tags by authored RDF groups. The Studio extension checks two same-named tag IRIs,
  their distinct membership, and byte-identical reopening in isolated la-gram.
- [x] Filter W03 by named record workflow status from applicable SHACL fields. Check distinct counts with
  SPARQL and restore saved status IRIs. The Studio extension verifies combined filters, an authored label in
  la-gram and byte-identical TriG in both tools.
- [x] Append an authored W03 tag through the common SHACL keyword field. The Studio extension qualifies unused
  taxonomy terms, one undo, prior attribution and byte-identical TriG in both tools.
- [x] Mark W03 records as archived through the declared SHACL boolean field. The Studio extension qualifies
  one undo, exact RDF preservation outside the edit, and byte-identical TriG in both tools.
- [x] Profile W03 wheel scrolling and complete the local kernel's pending writes during open. The workspace and
  isolated la-gram pass the browser handoff on `0.1.5-k02b.2`. The exact 60 fps and native screen-reader cases
  remain open.
- [x] Qualify W02/W03 keyboard focus and accessibility-tree structure in Chromium. The grid has one Tab
  stop in selection mode and Jump to keeps its live region across queries. The 10,000-element benchmark
  checks focus and selection across virtual row boundaries. See the workspace specification's
  [qualification log](../../specs/workspace/tasks.md#w02-and-w03-keyboard-and-accessibility-tree-qualification-2026-11-27)
  and the accessibility backlog for the pending native VoiceOver case.
- [x] W04 local fact-sheet layout, source and view context, and Views, Validation and RDF details.
  Verify the Studio field focus and byte-identical RDF browsing and reopening in la-gram. The
  [fact-sheet checks](../../specs/workspace/tasks.md#w04-local-fact-sheet-layout-and-detail-tabs-2026-11-27)
  record the remaining authored regions and source-backed tabs.
- [x] W04 header reads authored name languages, subtype context, lifecycle stages, status and tag groups.
  Verify both language variants, undo and byte-identical la-gram reopening with the Studio extension.
  See the [header checks](../../specs/workspace/tasks.md#w04-authored-fact-sheet-header-2026-11-27).
- [x] W04 lifecycle timeline reads the active progression, shaped phase dates and asserted current stage.
  The [lifecycle checks](../../specs/workspace/tasks.md#w04-lifecycle-timeline-2026-11-27) cover the empty
  default, a Studio extension, draft edits and Undo, and byte-identical reopening in la-gram.
- [x] W04 fact-sheet subscriptions read the applicable SHACL fields and use the host's contact setting.
  The [subscription checks](../../specs/workspace/tasks.md#w04-fact-sheet-subscriptions-2026-11-27) verify the
  empty default, authored labels, contact RDF preservation through a role edit, and byte-identical reopening in la-gram.
- [x] W03 exports the current inventory view to CSV or Excel. W04 uses the kernel for grouped relationships,
  target creation, shaped attribute edits, hierarchy, Graph and live fact-sheet findings. The local
  [Stage A checks](../../specs/workspace/tasks.md#stage-a-local-release-candidate-2026-11-27) pass on the
  shared `0.1.5-k02b.3` archive with the existing metamodel snapshot. The later meta changes have their own
  asset-refresh scope.
- [x] Show the fact-sheet activity tab empty states in mock order. Retain the unmeasured completeness state
  under the owner's direction. The strict host verifies the four messages and keyboard navigation.
- [x] Move VoiceOver to the workspace accessibility backlog by owner decision.
- [x] Refresh the workspace's tests and dev mount, verify the kernel source matches the consumer archive,
  and rerun the two-app interoperability matrix on `0.1.5-k02b.3`. See the
  [candidate recheck](../../specs/workspace/tasks.md#stage-a-source-detail-tabs-and-fresh-candidate-checks-2026-11-27).
- [x] Pin the identical kernel `0.1.5` archive in both apps, remove superseded tarballs, and pass the kernel,
  app and 42 browser interoperability checks from the clean installs. Qualify S01 and the W04 local matrix.
  See the [local release checks](../../specs/workspace/tasks.md#stage-a-local-release-checks).
- [x] Complete the W03 keyboard-only grid, facet and bulk-edit pass and record two 10,000-element benchmarks.
- [ ] Qualify 60 fps scrolling. Both runs on the updated shop fixture measure 59 rAF/s. See the
  [W03 evidence](../qualify-inventory-scroll/tasks.md).
- [ ] Confirm the registry for the approved K02b release, publish it, then verify both consumers again.
- [ ] W05: apply the session ownership and recovery contract to remote sources.

Every external path changed is listed in [`external-files.json`](external-files.json). la-gram's file-level reasons
and checks for shared kernel integration are in its kernel-migration task. The embedded-diagram-preview task
records the preview's changes and checks.

## W07 local spreadsheet import — 2026-11-28

Start the local import slice while the kernel release is in progress. Use the Inventory mock's Import action
and the existing model session. The file targets existing element IRIs, uses authored fields, and previews
scalar edits and SHACL findings before applying one undoable draft edit.

- [x] Read comma-separated UTF-8 CSV and one XLSX worksheet, including the workspace's exports.
- [x] Resolve each changed cell in the active model, review exact values and validate on a separate worker.
- [x] Apply a current, valid preview atomically with provenance and one undo. The workspace passes 99 unit,
  21 host and 43 interoperability checks. [W07 evidence](../../specs/workspace/tasks.md#w07-reports-and-spreadsheets)
- [ ] Continue server-free diagrams when L02 is ready and visual reports when R01 is ready. Hosted publication
  and metamodel asset storage follow with W05 and F05.

## W06 views from local selections and report results — 2026-11-28

Use the shared kernel to create diagram, catalog and matrix views in the current draft. Inventory starts from
checked rows. Reports start from the named concepts in the executed result. The loaded metamodel supplies
viewpoint choices. The Diagrams screen opens the new view by IRI so the RDF can be saved and opened in la-gram.

- [x] Create the new view and its members as one draft edit. Use the kernel's diagram placement and link APIs.
- [x] Exercise Inventory and Reports in the workspace and verify the existing draft and undo behavior.
- [x] Verify the exact RDF through a la-gram reopen on the shared archive. All 101 unit, 22 host and 44 browser
  interoperability checks pass. [W06 evidence](../../specs/workspace/tasks.md#w06-diagrams)
- [x] Preview saved Diagram views on the same session. Match la-gram's drawing and check the authored Studio
  notation in both tools. Opening a preview preserves the exact RDF and draft history. Typecheck, build,
  101 unit tests, 23 host checks and 46 interoperability checks passed on kernel `0.1.5`.

## W06/L02 staged la-gram editing — 2026-11-28

- [x] Record staged editing in requirements, design and both plans. Keep the Diagrams mock layout and
  include the editing action.
- [x] Open the full workbench on the current draft with the exact assets. Apply the result as one local
  workspace edit, or Cancel and return to the saved view. **Save RDF** remains the local write to a file.
- [x] Verify native diagram history and membership edits, protected configuration changes, stale and
  empty sessions, and exact standalone reopening. [W06 evidence](../../specs/workspace/tasks.md#w06-diagrams)
- [x] Typecheck, build, 102 unit tests, 23 host checks and 49 interoperability checks pass. The Vite
  demo and a clean offline install use the packaged workbench. La-gram's dedicated L02 task records
  its separate suites and file changes.
- [ ] Qualify hosted persistence after W05.

## Shared diagram navigation and local report results — 2026-11-28

- [x] Use the rdf2docs viewport to zoom and pan the SVG from la-gram's renderer. The browser host checks
  keyboard and pointer control, Fit, 1:1 and independent instances.
- [x] Record the optional la-gram publishing renderer in rdf2docs's shared-diagram-viewport task.
- [x] Export local report tables and link known elements and saved views. The interoperability check
  compares the CSV to the table and follows an authored result to its fact sheet.
- [x] Build, 101 unit tests, 23 host checks and all 47 interoperability checks pass on clean installs
  with a shared kernel `0.1.5` archive and isolated la-gram `ea1a928`. The
  [W07 evidence](../../specs/workspace/tasks.md#w07-reports-and-spreadsheets) identifies the archive.
  rdf2docs passes 35 Kotlin tests. The generated site works from disk and carries the exact viewport
  script the workspace installs.

**E1/A remains open** for the exact scroll target and registry release verification. The local migration and
RDF handoff are qualified. W05 and F02–F04 own Phase B's shared versions, graph-scoped sources, shared views,
source activity and conflicts. VoiceOver remains in the accessibility backlog.

## W07 local capability report — 2026-11-28

- [x] Qualify the platform's private capability-map and view-contracts packages in the Portal and workspace.
- [x] Display the authored capability query, hierarchy, supporting elements and linked table from the draft.
  See [W07 evidence](../../specs/workspace/tasks.md#w07-reports-and-spreadsheets).
- [x] Verify 102 workspace unit tests, 24 host checks and 50 interoperability checks. The Portal passes
  its build, 54 unit tests and browser workflow with the same two archives.
- [x] Qualify the six local report types and all six private R01 packages.
  See the [W07 report checks](../../specs/workspace/tasks.md#w07-reports-and-spreadsheets)
  and the [renderer archive evidence](../local-renderer-packages/tasks.md).
- [ ] Qualify the R01 packages installed from the registry after release approval.

## W07 local application dependency matrix — 2026-11-28

- [x] Pivot the current draft's authored dependency answer into linked provider rows and consumer columns.
- [x] Qualify empty and populated results, direct and service-mediated paths, the table and CSV, and
  unchanged RDF through the ArchiMate 4.0 and 3.2 browser handoff.
  [W07 evidence](../../specs/workspace/tasks.md#w07-reports-and-spreadsheets)
- [x] Typecheck, build, 102 unit tests, 25 host checks and 51 interoperability checks pass on the
  refreshed workspace kernel pin.

## W07 local saved reports — 2026-11-29

- [x] Name, open and remove private definitions using the existing Reports controls rail.
- [x] Preserve source and model isolation, reopen definitions with matching assets and render the
  current RDF draft. See [the verification and archive pin](../local-saved-reports/tasks.md).

## Shared shop fixture and W07 report images — 2026-11-29

- [x] Install the workspace's matched `0.1.5` archive and qualify the new shop fixture and
  bundled interface-flow questions. See [kernel and fixture pins](../technology-fixture-alignment/tasks.md).
- [x] Qualify SVG and PNG downloads for all six reports with the private report-view package.
  See [the renderer pins and browser checks](../local-report-images/tasks.md).

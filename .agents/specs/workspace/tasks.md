# Tasks: linked-archi-workspace

The checklist for each ticket in `plan.md`, ticked as it is done. `(Req n.m)` points at `requirements.md`. Tests
named in *italics* cover the item.

---

## An element's identifier is its `dcterms:identifier` (2026-12-13)

The Linked.Archi converters and la-gram's import write the identifier a source gives a thing as its
`dcterms:identifier`, and no longer as its `skos:notation`. Decision confirmed on 2026-12-13: readers first, so
that a model converted again shows what it showed.

- [x] The local source reads an element's `dcterms:identifier` as the row's identifier, and its `skos:notation`
  where it has none; both are searched (Req 4.2, 6.3). `src/sources/local-source.ts`; `ElementRow.notation` keeps
  its name, the interface is as it was. *local-source.test*: an element with both, one with a notation alone and
  one with an identifier alone, in the rows, the inventory's text filter and Jump to. It fails without the change
  (the row with both gave its notation, the one with an identifier alone none).
- [ ] Not changed: the name of `ElementRow.notation`. To decide with the next change of the model-source interface.

## la-gram's packages from npm (PD-19; 2026-12-06)

- [x] Install `@linked.archi/la-gram-canvas` and `@linked.archi/la-gram-session` 0.6.0, la-gram 0.6.0's, and
  `@linked.archi/kernel` 0.1.8, their peer, from npm by exact version, in place of their archives (LP-1, LP-2).
  *la-gram-packages.test* fails on the archives and passes on the registry versions (LP-3). See
  [the task](../../tasks/la-gram-packages-from-npm/README.md).
- [x] Clean install, typecheck, build, 106 unit tests, 29 strict-CSP host checks, mock freshness and 56 browser
  interoperability checks against la-gram 0.6.0's web build pass (LP-4). The mock projection records the kernel's
  new asset digests; the host and interoperability checks, and the README, name ArchiMate 4.0's capability
  question as linked-archi-meta now spells it, *What realizes each capability?*.
- [x] The order, planned on 2026-12-05: kernel `0.1.8`, la-gram `0.6.0` with both packages (their peer the kernel
  `0.1.8`), rdf2docs `0.2.0`, all released by 2026-12-06; then this. The workspace's next work comes before
  Metamodel Studio's (decision confirmed on 2026-12-05).

## GitHub migration, planned 2026-12-06

- [x] Prepare [the GitHub Actions workflow](../../../.github/workflows/ci.yml) for the locked install,
  build, unit and Chromium host checks, with both build outputs retained for one week.
- [x] Qualify isolated local exports with the released dependencies. The locked install, typecheck, builds,
  109 unit tests, 29 strict-CSP host checks and mock freshness pass. Browser interoperability passes 56 scenarios
  and the browser error check with la-gram `0.6.0`, Studio `0.2.0` and npm metamodel engine `0.1.0`, including
  authoring and editing a Studio extension. `npm run test:platform` passes on Git and RDF4J with npm
  la-gram-git `0.1.2` and bundle `5bfcc619…`. The workflow passes `actionlint`.
- [ ] Prepare the reviewed workspace tree from the GitLab baseline `c162fd8` and import it as clean
  GitHub `main`. Keep the old history and local backup available for provenance and recovery.
- [ ] Set local Git email to `k@apptik.io` and verify the import commit's author and committer.
  Run the workspace Actions check and paired platform smoke tests before changing the daily remote.
  [Shared migration checklist](https://github.com/linked-archi/platform/blob/main/docs/plan.md#github-migration)

## Kernel 0.1.6 and Oxigraph 0.5.13 (2026-12-03)

- [x] Take kernel `0.1.6`, the archive la-gram pins, packed and not yet published: Oxigraph 0.5.13 where 0.5.11
  corrupted its memory now and then under heavy use, and la-gram's large-model work (la-gram's
  `.agents/tasks/large-model-footprint/`). Rebuild la-gram's preview and editing session from its working tree on that
  kernel. They are now `@linked.archi/la-gram-canvas` and `@linked.archi/la-gram-session`, la-gram having moved them
  to its scope on 2026-11-30; the imports and `scripts/kernel-assets.ts` follow.

  | Archive | SHA-256 |
  | --- | --- |
  | `linked.archi-kernel-0.1.6.tgz` | `0c59559ab5f19dcdc63953ae23cbc12eddb7458d819216c4e2dae1fa276e893f` |
  | `linked.archi-la-gram-canvas-0.1.0.tgz` | `43d83ad4799ba0c6a5e68561e935d5dc5cbec7b084f5cb7e370e77176474f1f3` |
  | `linked.archi-la-gram-session-0.1.0.tgz` | `040f823cd5e540b3ec3501412f94ae8670a427bb927112805ec067c29b57e8f3` |

- [x] Clean install, typecheck, build, 103 unit tests and 29 strict-CSP host checks pass. The browser
  interoperability checks pass against la-gram's web build on the same kernel, but for the two Studio extension
  cases: the sibling Studio checkout (`v0.1.0`) does not emit the external fields their fixture expects (*Studio
  emits the standard keyword path*).
  - The staged edit right-clicks the diagram above la-gram's Linked.Archi mark, which lies over its bottom right
    (la-gram's Req 15.16) and took the click.
  - Two steps, the derived relationships and the shop edits, timed out once each, and passed on the next runs.
- [x] Record la-gram's commit for the preview and session once its kernel pin is committed: they were built from
  its `36285c4` with the pin not yet committed (their peers name kernel `0.1.6`). Superseded on 2026-12-06 by
  PD-19: both come from npm with a la-gram release, its version naming them.
- [x] Rebase the workspace and viewport scope renames onto `2ad4ef8` (2026-12-04). The kernel, canvas
  and editing session archives match that commit byte for byte. The mock projection records the two
  updated shape digests. Clean offline install, typecheck, build, 103 unit tests, 29 host checks and
  mock freshness pass. Registry installs and the full two-tool check follow the release checklist.

## Phase C package alignment, 2026-12-01

- [x] Install the kernel `0.1.5` archive `a2b0665e…` used by la-gram and Studio. Rebuild the canvas
  and embedded editor from la-gram `9aa9386`. Align the workspace and local diagram packages
  on `@linked.archi` and replace the old vendor archives.
- [x] Run a clean install, typecheck, 103 unit tests, production build, 29 host checks and 57
  interoperability checks on the aligned packages. See the
  [release source and archive list](../../tasks/phase-c-release/tasks.md#release-candidates-2026-12-01).
- [x] Confirm the 527,724-quad model's folder and provenance graphs and cancel, apply and Undo
  in the embedded modeller. [Large-file browser evidence](../../tasks/large-diagram-session/tasks.md#large-model-2026-12-01)
- [x] Review the exact public archives and confirm publisher access. Qualify registry installs
  before server work. 2026-12-06: published by the owner and qualified from npm (change log). The W03
  scroll check follows server work.

## Phase C release review, 2026-11-29

- [x] Repack the shared releases under the owner's `@linked.archi` scope. The local workspace
  installs the renamed kernel and renderers with the rebuilt la-gram bundles from `b2a582b`.
  Clean install, typecheck, build, 102 unit tests, 28 strict-CSP host checks and 56 browser
  interoperability checks pass. The dev demo and mock freshness checks pass. See the
  [earlier archive checksums](../../tasks/phase-c-release/tasks.md#earlier-npm-candidates-2026-11-29).
- [x] Align the workspace with the earlier kernel release candidate, SHA-256
  `6a209139712ccb165ee309ef6de80bf8a0ca39443c7455644736d4e634e5a0b8`, and build the embedded
  la-gram session from `b2a582b`. Clean install, typecheck, build, 102 unit tests, 28 strict-CSP host
  checks and 56 browser interoperability checks pass. The six renderer and Studio engine rebuilds
  match the qualified candidates. See [package evidence](../../tasks/phase-c-release/tasks.md).
- [x] The owner selected public npm. The eight public archives pass the publication dry run.
  Clean archive installs pass 102 unit tests, 28 host checks and 56 browser interoperability checks,
  plus the Portal, static explorer and Studio checks. See the
  [earlier release archive checksums](../../tasks/phase-c-release/tasks.md#public-npm-candidates-2026-11-29).
- [x] Approve the exact sources and archives and confirm publisher access. Publish and qualify
  clean installs from npm. 2026-12-06: done, see the [publication](../../tasks/phase-c-release/tasks.md#published-2026-12-06).
  The owner schedules server work after Phase C package qualification and the W03 scroll check after
  server work.

## Shared shop fixture on the earlier kernel 0.1.5 pin

- [x] Verified 2026-11-29. Workspace and isolated la-gram `9ef80f9` use kernel `0.1.5`,
  SHA-256 `2001d3a84a808e18bc0b2a4296e055f3aa40de297b86ea702c7a7364a558a9cd`.
  The canonical seed rebuild matches the packaged TriG. The read-only host and UI mock
  projections show ten elements and the technology findings. The seed has thirteen
  relationships. Canonical TriG has fourteen, including Payments → Gift wrapping.

  | Fixture | SHA-256 |
  | --- | --- |
  | `shop-seed.ttl` | `07916eeab67e3ec48ac550ec062a721a07df596782d3b14caef582568b1ab5fb` |
  | `archimate4-demo.trig` | `d5bf5f729f8563724c720a441266507df18beaadde328236d222230f47c80863` |
  | `expected-findings.json` | `e6944c321f14bfa43a5e2ce60b9971e1b2eff8c20d0b9c5a525d15340de9873f` |

  Typecheck, build, 102 unit tests, 27 strict-CSP host checks and 55 browser interoperability
  checks pass. See the [alignment evidence](../../tasks/technology-fixture-alignment/tasks.md).

## W03 inventory benchmark on the current fixture (2026-11-29)

- [x] Generate 10,000 RDF elements, 14,000 qualified relationships, 8,000 placements and 80 views
  from the pinned shop. Count Shop server and Hosting in the inventory. Verify the facet counts,
  alternate-language search and node and relationship rows in the selected diagram.
- [x] Run the production benchmark twice under the strict host CSP (Req 6.8, 15.1). Cold opens took
  2,862 and 2,865 ms. Median type filtering took 30 ms and alternate-label search took 31 ms in
  both runs. The checks confirm visible RDF identities, keyboard focus and bulk selection across
  the virtual row window.
- [x] Typecheck, production build, 102 unit tests, 27 strict-CSP host checks and 55 two-tool
  interoperability checks pass on the `2001d3a8…` archive. The dev server mounts the demo.
- [ ] Qualify 60 fps. Both wheel samples measured 59 rAF/s with one estimated missed refresh at
  the first wheel input. Two browser-paced controls also missed one refresh. See the
  [fixture hashes, timings and trace evidence](../../tasks/qualify-inventory-scroll/tasks.md).

## Stage A local release checks

Verified 2026-11-27.

- [x] Install and build from a clean lockfile on workspace `b4a43af` and modeller `8a8a2ad`.
  Both use kernel `0.1.5`, SHA-256 `56820a90bb081232e7bb59ea289f8c44096749642fadaea2ea6dda9917c3789c`,
  with one n3 `2.13.12` and one Oxigraph `0.5.11` each. Retire the earlier consumer tarballs.
  The release keeps all candidate code and all 275 asset and fixture files byte for byte.
- [x] Audit the 36 workspace package paths and 89 named imports in application source, tests and
  build scripts against the package's explicit exports. Unit conformance uses the installed package.
- [x] Workspace typecheck, 94 unit tests across 11 files, production build and 20 strict-CSP host
  checks pass. The mock projection is current. `npm run dev` opens Acme online shop, Inventory,
  the Web shop fact sheet and the History unavailable state in Chromium.
- [x] All 42 `test:interop` checks pass against the matched la-gram build, including bundled asset
  parity, canonical RDF and bidirectional edits on ArchiMate 4.0, declared 3.2 and a Studio-authored
  extension. The kernel passes typecheck and 871 tests. The modeller passes typecheck, production
  web/Electron/CLI builds, 2,141 unit checks, 102 browser checks, strict docs and both CLI model checks.
- [x] Qualify S01. The 4.0 shop seed SHA-256 is
  `d264e3e4d47309e1d3329bd63388fd2c235d6a2446d39e8b1e25c601c303dbbe`. The seed normalization test verifies
  that the first open adds statements and subsequent saves are byte-stable. The canonical 4.0 TriG fixture
  `150de77cffecbc43d7a9e98f3fda41c30d830905286472fcb7b8c4db79f32180` carries eight elements, nine
  relationships and two views. Both apps agree on the three informational
  findings pinned in `expected-findings.json` (`5b0f683d913cbf2b15fac4e4be0b4123ec2d957fe1643e3c9d5cbf216ce9235f`).
  The negative edit changes Web shop to Meaning. Both apps flag the retained Serving and Realization
  relationships and agree on violation counts and messages. The 3.2 seed
  `4663a15515886f7f4bd6e803cc73b1bc0c750e5dc116c6b046c0e6e507898c6c` qualifies its direct realization
  and preserves the declared version. Both apps fetch the same five generated Studio documents by IRI,
  compare their bytes to the generator output and agree on the required-field finding. Grouping and field
  order come from SHACL, labels and languages from the chosen assets, and screen layout from WD-15.
- [x] Run the full W03 keyboard path in production Chromium under the strict CSP (Req 15.1). From Home,
  enter Inventory, choose the Definition column, and combine the type and current SHACL findings facets.
  Verify arrow navigation, one grid Tab stop, the mixed select-all state and selection of Payments and
  Web shop. Open Bulk edit, choose Definition using the native control's type-ahead, type a value, review
  it, apply both edits, check focus returns to Bulk edit, and undo the edit in one step.
- [x] Run the unchanged 10,000-element production benchmark twice with `0.1.5` (Req 6.8). On the Apple M4
  Pro with Chrome `158.0.8127.88`, cold opens take 3,000 and 3,018 ms. Median warm opens take 2,931 and
  2,918 ms. Type filtering and text search each take 30–31 ms median. Each wheel sample includes 28
  trusted inputs, 7,840 px of travel and 57 measured frame intervals. Both measure 59 rAF/s, a 16.8 ms
  p95 interval and one estimated missed refresh. Fixture SHA-256
  `ab8c5d5ae984d4176eff55744ba7ad3eb1eab06fe1e298d83d66919dad993c76`.
- [ ] Qualify the 60 fps target in Req 6.8. See the
  [latest production measurements](#w03-inventory-benchmark-on-the-current-fixture-2026-11-29).
- [x] Release and qualify the shared registry kernel with both consumers. The workspace pins
  `@linked.archi/kernel@0.1.8`, and its clean install and interoperability checks use the released
  la-gram `0.6.0` build and matching npm packages. [Release evidence](../../tasks/phase-c-release/tasks.md#published-2026-12-06)

**E1/A remains open** for scroll qualification. W04 local editing, S01 and L01 passed on the shared
archive, with consumer qualification repeated on the registry baseline. VoiceOver is in the
accessibility backlog. Phase B owns graph-scoped
sources, shared views and source activity, and versioned API/Git edits with conflicts (W05, F02–F04).

## Stage A source detail tabs and fresh candidate checks (2026-11-27)

- [x] Carry forward the owner's unmeasured completeness state. Missing required values continue to use the
  SHACL findings and field links (Req 10.2).
- [x] Show Comments, To-dos, Resources and History in mock order and report the source's capability (WD-45,
  Req 7.2, 7.6–7.7). The strict host regression fails on the previous build's tab order and passes on the
  updated build. It visits all four messages by keyboard, checks heading focus and back navigation, and
  verifies that unapplied General input survives. The Studio browser case covers order with Subscriptions.
- [x] Move the native VoiceOver run to the [accessibility backlog](#accessibility-backlog) by owner decision.
  Phase A continues to require keyboard and accessibility-tree checks and the inventory performance target.
- [x] Re-run workspace typecheck, build, 94 unit tests and 20 strict-CSP host checks. `npm run dev` mounts
  the ArchiMate demo, opens its Web shop fact sheet and shows the History unavailable state. The mock data
  remains fresh and the strict platform docs build passes.
- [x] Pass all 42 `test:interop` checks on kernel `0.1.5-k02b.3` with both isolated la-gram commits
  `244ea0d` and `8a8a2ad`. The tests compare the bundled asset bytes and the three metamodel cases.
- [x] Re-run the two consumer regressions on the same pin. Kernel typecheck and 871 tests pass, and
  packing reproduces the installed archive. la-gram `8a8a2ad` passes typecheck, builds, 2,141 unit and
  timing tests, 102 browser tests, strict docs and both CLI model checks. Each repository records
  its own result.
- [x] The owner committed the source detail tab change as `b4a43af` and authorised continuing
  with the local `0.1.5` qualification above.

## Stage A local release candidate (2026-11-27)

- [x] Use the same `0.1.5-k02b.3` archive in both applications. SHA-256
  `849484b31ef75d36c9e9b6fc6b42ceae8bfbe6dce6309a069caa1fdf62996cfa`. Both clean installations resolve one n3
  and one Oxigraph. The browser builds compare every bundled asset against the installed archive. All assets
  and fixtures match the previous candidate. The later meta commits have their own asset-refresh scope.
- [x] Group relationships by authored type and direction. The type-first picker limits existing and new
  targets. Inline creation is one undoable draft edit. Reparenting keeps the qualified relationship IRI,
  changes the direct and qualified RDF, and uses the shared placement refresh (Req 8, WD-43).
- [x] Compare the Graph tab at one and two hops with the shop fixture. Cover all five depth choices, keyboard
  focus, the visual overview and table. Check a derived relationship's premises, read-only display and
  exact round trip. Edit an authored decimal relationship attribute on its qualified IRI (Req 7.8–7.9, 8.4).
- [x] Validate current RDF on the fact-sheet Validation tab and in Review. Compare the type-change violations,
  stale report replacement after relationship removal and the generated English label on a bilingual Studio
  model. Both apps agree on the named shape, path, severity and message after normalizing anonymous IDs.
- [x] The strict-CSP host exports current inventory rows, sort and columns to CSV and Excel (Req 6.6, WD-44).
  The downloadable `.xlsx` also opens in openpyxl with Unicode, leading-zero IDs and text cells intact.
- [x] Pass all 42 browser interoperability checks on bundled ArchiMate 4.0, declared 3.2 and the Studio extension.
  The canonical 4.0 fixture digest is `150de77cffecbc43d7a9e98f3fda41c30d830905286472fcb7b8c4db79f32180` and
  the pinned three-finding report digest is `5b0f683d913cbf2b15fac4e4be0b4123ec2d957fe1643e3c9d5cbf216ce9235f`.
  The 3.2 seed digest is `4663a15515886f7f4bd6e803cc73b1bc0c750e5dc116c6b046c0e6e507898c6c`. The type-change
  case proves negative findings. Both apps compare the Studio-generated RDF response bytes to the same files.
  The canvas variant covers drawing order, styles, route waypoints, view references and folder membership.
- [x] Clean locked installs and builds. Workspace 94 unit tests and 20 strict-CSP host checks. Kernel 871 tests.
  Isolated la-gram `abe0563` with the migration changes passes 2,119 tests, 101 browser checks including two
  Electron checks and la-gram-git checks from a packed clean install. Mock-data freshness and both strict
  documentation builds pass. The external work and reasons are in the completion task's ledger.
- [ ] Close the exact scroll target (Req 6.8). Two production runs on the 10,000-element fixture open in
  3,267–3,622 ms and filter in 30–31 ms median. Both measured 59 rAF/s with one missed refresh and a
  16.7–16.8 ms 95th-percentile interval. A separate compositor-style trial measured the same cadence.
- [x] Registry qualification was repeated with the owner-approved npm kernel `0.1.8` on 2026-12-06.
  [Release evidence](../../tasks/phase-c-release/tasks.md#published-2026-12-06)

## W04 fact-sheet subscriptions (2026-11-27)

- [x] Read named subscribers, subscription types and roles through applicable authored SHACL fields
  (Req 3.8, 7.5, WD-42). Use the mock's subscription rail and show its detail tab where the shapes support it.
- [x] Use the host's contact visibility setting in the subscription detail and RDF previews (Req 16.3).
  Keep contact fields read-only and preserve the original contact RDF when editing a role and saving the model.
- [x] `verify-host.mjs` detects the missing empty rail on the previous build. The updated strict-CSP host
  shows the empty rail and omits the detail tab for the bundled ArchiMate model.
- [x] `verify-interoperability.mjs` opens the Studio-authored variant in both applications. It checks scoped
  subscriptions, keyboard focus, authored English and French labels, contact display with each host setting,
  and the refusal to add a contact address through a role field. Editing only a role preserves the contact
  triples. la-gram reopens and saves the edited TriG byte for byte.
- [x] Typecheck and build, 94 unit tests, 20 strict-CSP host checks, 38 interoperability checks with isolated
  la-gram on the same `0.1.5-k02b.2` archive, mock-data freshness and the strict platform docs build pass.

## W04 lifecycle timeline (2026-11-27)

- [x] Fill the mock's lifecycle region with the loaded stage names, progression and asserted current stage.
  Include only dates from the element's named phase records and applicable SHACL date fields (Req 3.8, 7.4, WD-41).
- [x] `verify-host.mjs` detects the absent lifecycle region on the previous build and checks the original mock
  empty state on the updated strict-CSP host.
- [x] `verify-interoperability.mjs` opens the Studio variant in both applications. It checks the explicit
  and inferred progression, membership in both directions, partial ordinal and successor ordering, the
  current step, and authored start and end fields. The calendar day and exact date offset are retained.
  Updating an owned phase through the SHACL editor refreshes the timeline. Undo and la-gram reopening
  give byte-identical TriG. Dates and lifecycle assignments outside the applicable scope stay out of the projection.
- [x] Typecheck and build, 94 unit tests, 20 strict-CSP host checks, 37 interoperability checks with isolated
  la-gram on the same `0.1.5-k02b.2` archive, mock-data freshness and the strict platform docs build pass.

## W04 authored fact-sheet header (2026-11-27)

- [x] Switch among the element's authored name languages, including an untagged name (Req 3.3, 7.1,
  WD-40). The new `verify-host.mjs` assertion finds the missing selector in the previous build. In the
  updated build the selector keeps focus, changes the title and definition, and preserves unapplied input.
- [x] Show the current class with its closest concrete parent and populated lifecycle stage, record status
  and tags from applicable shapes. Reuse the inventory scope and distinguish the two Cloud tags by RDF
  identity and group. The default and the extension's element outside those shapes show no summary chips.
- [x] `verify-interoperability.mjs` checks English and French field and value labels in the Studio extension,
  refreshes a removed status chip after Undo, and saves and reopens the bilingual variant byte for byte in la-gram.
  Both applications identify the same missing field, severity and shape on the bilingual model.
- [x] Typecheck and build, 94 unit tests, 20 strict-CSP host checks, 36 interoperability checks with isolated
  la-gram on the same `0.1.5-k02b.2` archive, mock-data freshness and strict platform documentation build pass.
- [x] Qualify a consistent language for generated SHACL messages (Req 10). The shared validator selects
  an authored label by language, with stable ordering of the alternatives. Both browser runs quote the
  English name on the bilingual fixture and identify the same enclosing shape.

## W04 local fact-sheet layout and detail tabs (2026-11-27)

- [x] Use the mock's header, tab row, main column and context rail for the local fact sheet (Req 7.1–7.3,
  7.11, WD-39). The header uses the loaded notation and localized RDF. The rail reads explicit origins
  from the same projection as the inventory. The mock's source region reflects the bundled fixture.
- [x] Open the exact RDF view and show catalog and matrix members via the kernel view manager. The RDF
  detail shows the selected element's Turtle. Validation shows the current report and the authoring shape.
  A matching result path returns focus to its SHACL field (Req 7.8, 10.2).
- [x] `verify-host.mjs` exposes the missing navigation on the previous build. The updated build passes the
  desktop and narrow-width layout, French definition and source labels, glyph, IRI copy, keyboard focus,
  and unapplied input across tabs in the strict-CSP host.
- [x] `verify-interoperability.mjs` checks the exact catalog membership, restored tab after browser Back,
  exact Turtle statements, byte-identical save and la-gram reopen. Both tools identify the same Studio-authored
  source shape. The workspace focuses its matching field and clears stale findings after editing.
- [x] Typecheck and build, 94 unit tests, 20 strict-CSP host checks, 35 interoperability checks with
  isolated la-gram on the same `0.1.5-k02b.2` archive, mock-data freshness and strict platform documentation build pass.
- [x] Qualify relationship editing, hierarchy and Graph detail. See the Stage A candidate checks above.
  Source-backed activity tabs are tracked in W05.

## W02 and W03 keyboard and accessibility-tree qualification (2026-11-27)

- [x] Reproduce the extra grid Tab stop in selection mode and the missing live region before the first
  Jump to query. Both new assertions fail against the previous build (Req 15.1, WD-38).
- [x] Use one grid Tab stop in both modes. The strict-CSP host check covers Up Arrow to Select all results,
  Space and Enter to toggle it, Tab out and Shift+Tab back, and Down Arrow to return to the first row.
- [x] Keep the same polite, atomic status region across Jump to queries. The host check covers the no-match
  message and displayed count in the accessibility tree without moving search focus. It also checks modal
  focus, Escape restoration and opening an RDF-labelled result at its fact-sheet heading.
- [x] On the 10,000-element fixture, check the grid's accessible structure, its visible Tab stop after wheel
  scrolling, first and last row focus, and keyboard selection of all results including unmounted rows.
  Cold open was 3,028 ms. Median filters were 30 ms by type and 31 ms by text. The wheel run measured
  59 rAF/s with one missed refresh, so the exact 60 fps target remains open.
- [x] Workspace typecheck and build, 94 unit tests, 19 strict-CSP host checks, 34 interoperability checks
  with isolated la-gram `9542540` on the same `0.1.5-k02b.2` archive, mock projection freshness, and the
  strict platform documentation build pass.
- Native spoken feedback is tracked in the [accessibility backlog](#accessibility-backlog).

## W03 inventory scroll profile and local store readiness — 2026-11-27

- [x] Profile the unchanged 10,000-element benchmark. Before the change, cold open took 2,397 ms, wheel
  scrolling averaged 51.9 rAF/s and the 95th-percentile interval was 33.4 ms. The first-wheel trace recorded
  93 pending-write timers taking 1,257 ms in total. Table layout consumed 7 ms over the same sample.
- [x] Complete pending writes before reporting the model ready (Req 6.8, WD-37). The shared
  `0.1.5-k02b.2` kernel flushes a large checked batch through its native loader. The normal import path
  retains the shared fallback label order. The regression test verifies that a large local open has the full
  SPARQL store and the original RDF labels.
- [x] Three runs of the unchanged benchmark open cold in 2,983–3,091 ms. The median type filter takes 30 ms
  and text search takes 30–31 ms. Each run measures 59 rAF/s with a 16.7–16.8 ms 95th-percentile interval
  and one missed refresh slot over 7,840 px of trusted wheel input. Visible RDF identities, keyboard focus
  and narrow-layout checks pass.
- [ ] The exact 60 fps target remains open. The first synthetic wheel input incurred the same missed refresh
  with grid updates disabled. An inert plain scroll surface reached 60 rAF/s in the diagnostic. The trace
  of the candidate recorded no pending-write timers in the measured interval.
- [x] Workspace typecheck and build, 94 unit tests, 19 strict-CSP host checks and 34 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] Isolated la-gram `9542540` uses the exact candidate archive. Typecheck, web and desktop builds, 97 web
  browser checks, two Electron smoke tests, and the la-gram-git CLI build and checks of the examples and
  smoke model pass.
- [x] Run all 34 interoperability checks with the workspace on `0.1.5-k02b.2` and the prior isolated
  modeller on `0.1.5-k02b.1` to verify file handoff during the pin transition.

## W03 bulk archiving — 2026-11-27

- [x] Offer **Archive** in the existing bulk editor for a shared, writable, single-valued boolean SHACL field
  on `oslc:archived` or a declared ontology subproperty. Use the RDF field name and preview only rows
  that change (Req 6.5, 9.2, WD-36).
- [x] Verify the ontology mapping, localized name, canonical boolean, ineligible row mixtures, secondary
  class constraints, obsolete previews and exact undo/redo in *tests/local-source.test.ts*. Existing
  inventory membership, lifecycle and status remain intact.
- [x] The Studio extension in *scripts/verify-interoperability.mjs* marks an Application Component and one
  element of its authored subtype. One undo restores the draft. The two edits share a provenance activity.
  Existing relationships, geometry and attribution survive. Isolated la-gram `9542540` on `0.1.5-k02b.1`
  shows the typed flag, agrees with workspace validation and saves the canonical TriG byte for byte.
- [x] Workspace typecheck and build, 93 unit tests, 19 strict-CSP host checks and 34 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,337 ms, with median type and text filters of 21 ms
  and 19 ms. Wheel scrolling reaches 55.6 fps against the 60 fps target, which remains open.

## W03 bulk tag addition — 2026-11-27

- [x] Offer **Add tag** in the existing bulk editor when selected editable rows share an authored keyword
  field with named choices or class instances. Use localized RDF labels and distinguish tags by IRI
  (Req 6.5, 9.2, WD-35).
- [x] Exercise ontology subproperties, named choices and subclasses, localized labels, mixed RDF values,
  literal-only and conjunctive class constraints, duplicate additions, cardinality rejection, stale previews
  and exact undo/redo in *tests/local-source.test.ts*. The preview leaves RDF and history untouched.
- [x] The Studio extension in *scripts/verify-interoperability.mjs* adds a previously unused taxonomy term to
  an Application Component and an element of its authored subtype. Both additions share one provenance
  activity. The baseline attribution and geometry survive, one undo restores the draft, and la-gram
  `9542540` on `0.1.5-k02b.1` reopens the result byte for byte with no new tag violations.
- [x] Workspace typecheck and build, 92 unit tests, 19 strict-CSP host checks and 33 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,403 ms, with median type and text filters of 18 ms and
  33 ms. Wheel scrolling reaches 54.9 fps against the 60 fps target, which remains open.
- [x] Bulk archiving is qualified in WD-36 (Req 6.5).

## W03 authored workflow status — 2026-11-27

- [x] Show named workflow statuses from applicable `adms:status` SHACL fields and transitive ontology
  subproperties. Use localized RDF labels, count distinct elements within other filters and save choices by
  IRI (Req 6.1, 6.7, WD-34).
- [x] Compare workspace and local-source rows and counts against reference SPARQL. Check an authored but
  unrelated field labelled Status, unshaped assertions, a literal value, saved views and edit/undo without
  RDF loss (Req 6.9).
- [x] The bundled demo hides Status. The Studio extension supplies the same ADMS field to both browsers.
  Verify inherited applicability in the workspace, OR across statuses, AND with lifecycle, and byte-identical
  TriG reopening in isolated la-gram `9542540` on `0.1.5-k02b.1`.
- [x] Workspace typecheck and build, 91 unit tests, 19 strict-CSP host checks and 32 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,323 ms. Type and text filters each take a median of 34 ms.
  Wheel scrolling reaches 52.6 fps against the 60 fps target, which remains open.
- [ ] The pinned la-gram Properties panel selects the first `sh:name` for a directly targeted class. It
  showed the authored French name in an English session. Qualify preferred-language selection and inherited
  field presentation in a la-gram task. Recorded 2026-11-27.

## W03 authored grouped Tags — 2026-11-26

- [x] Show named tags from applicable `schema:keywords` SHACL fields and explicitly declared ontology
  subproperties. Use authored SKOS or Schema.org memberships and localized RDF labels. A tag in several
  groups shares one saved selection. Count distinct elements per tag within the other filters (Req 6.1, 6.7, WD-33).
- [x] Compare workspace and local-source results with reference SPARQL over the authored paths and ontology.
  Check transitive specialization, Schema-only and mixed-language labels, overlapping groups, ungrouped tags,
  saved selections, unshaped and literal RDF preservation, and exact restoration on undo (Req 6.9).
- [x] The default demo hides Tags. The Studio extension declares the field and same-named Cloud tags in
  distinct RDF groups. The browser combines tags with lifecycle and reopens the filtered TriG byte for byte
  in isolated la-gram `9542540` on `0.1.5-k02b.1`. The nested-form handoff check waits for RDF import to finish
  before querying the fields.
- [x] Workspace typecheck and build, 90 unit tests, 19 strict-CSP host checks and 31 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,346 ms and filters by type in a median of 35 ms.
  Wheel scrolling reached 52.6 fps against the 60 fps target.
- [x] Bulk tag addition is qualified in WD-35 (Req 6.5).

## W03 explicit RDF source facet — 2026-11-26

- [x] Filter by named origins explicitly attached to elements or to current outgoing statements through named
  RDF reifiers. Use direct and qualified PROV links, localized RDF labels, distinct counts and saved source
  choices. Source selections combine with OR and with the other facets by AND (Req 6.1, 6.7, WD-32).
- [x] Verify selection with independent RDF 1.2 SPARQL. Exercise direct and qualified origins, duplicate
  links, unasserted statements, model-wide metadata, saved choices and exact RDF restoration after editing an
  attributed value and undoing it (Req 6.9).
- [x] The default demo hides the facet. The interoperability fixture filters Billing export and Operations
  export and checks the same TriG bytes in workspace and isolated la-gram `9542540` on `0.1.5-k02b.1`, including
  the exact provenance and named graph partitions.
- [x] Workspace typecheck and build, 89 unit tests, 19 strict-CSP host checks and 30 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,586 ms and filters by type in a median of 35 ms.
  Wheel scrolling reached 51.4 fps against the 60 fps target.
- [ ] Graph-scoped source filtering follows the graph identity and model-source contracts in F02 and W05.

## W03 authored lifecycle stage facet — 2026-11-26

- [x] Show named current stages only for applicable authored `ap:atLifecycleStage` fields and declared
  subproperties. Read localized RDF labels, count each element once per stage, and combine stages with OR
  and other facets with AND. Keep stage IRIs in private views (Req 3.8, 6.1, 6.7, WD-31).
- [x] Compare workspace and local-source rows with reference SPARQL. Exercise a transitive subproperty,
  localized stage labels, duplicate matches, unshaped RDF, saved choices and exact RDF restoration after
  editing a stage and undoing it (Req 6.9).
- [x] The default demo hides the facet. The Studio extension authors a stage property for Application Component
  and publishes labels for its own stages. Payments and the managed subtype enter the facet. The unrelated
  Customer stage stays in the RDF and out of the counts. The filtered TriG reopens byte for byte in isolated
  la-gram `9542540` on `0.1.5-k02b.1`.
- [x] Workspace typecheck and build, 88 unit tests, 19 strict-CSP host checks and 29 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,328 ms and filters by type in a median of 19 ms.
  Wheel scrolling reached 57.4 fps against the 60 fps target.

## W03 authored type and subtype facet — 2026-11-26

- [x] Match selected classes against all model assertions and the kernel's transitive subclass closure.
  Preserve the authored taxonomy group and expose the closest visible parent, including parent context
  across groups. Count each element once per option. Home links and local source queries use the same
  membership (Req 6.1, 6.7, WD-30).
- [x] Compare workspace and local-source rows and counts with `rdf:type/rdfs:subClassOf*` in reference SPARQL.
  Cover multiple inheritance, a secondary asserted class, localized nesting, and type edit and undo (Req 6.9).
- [x] In the real Studio extension, Application Component matches Payments and the subtype-only Web shop.
  Managed application matches Web shop in its authored Service operations group. Selecting both keeps the
  rows unique, and isolated la-gram `9542540` on `0.1.5-k02b.1` reopens the filtered model byte for byte.
- [x] Workspace typecheck and build, 87 unit tests, 19 strict-CSP host checks and 28 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,421 ms and filters by type in a median of 19 ms.
  Wheel scrolling reached 55.7 fps against the 60 fps target.

## W03 SHACL severity facet — 2026-11-26

- [x] Filter inventory rows by any selected SHACL severity in the current report. Each count is a distinct
  element count within the text, type and outgoing relation filters (Req 6.1, WD-29).
- [x] Compare row identities and distinct counts with reference SPARQL. The strict-CSP worker test exercises
  Violation, Warning and Info, multiple warnings on one element, facet combinations, report invalidation
  and the Home findings link (Req 6.9, 10).
- [x] Restore saved severity choices against a fresh report. Older inventory settings without severity choices
  continue to apply all findings (Req 6.7). Filtering preserves the complete RDF.
- [x] Workspace typecheck and build, 86 unit tests, 19 strict-CSP host checks and 27 interoperability checks
  pass. The two-tool suite uses the existing isolated la-gram `9542540` build on `0.1.5-k02b.1`. The mock
  projection is fresh and strict platform documentation builds.
- [x] The 10,000-element benchmark opens cold in 2,400 ms and filters by type in a median of 20 ms.
  Wheel scrolling reached 53.7 fps against the 60 fps target.

## W03 saved inventory views and RDF catalogs — 2026-11-26

- [x] Save, apply and remove private views containing text, type, outgoing relation and findings filters,
  and column visibility, order, width, freeze and sort. Persist by source and model IRI across versions.
  Anonymous adapters and browsers without IndexedDB use page memory (Req 6.7, WD-28).
- [x] The strict-CSP browser restores a named view after reload, isolates a second source opening identical RDF,
  preserves the clean draft, verifies keyboard focus and confirms durable removal. Units verify model and
  adapter isolation, duplicate names, storage fallback and restoring findings against a current SHACL report.
- [x] Save the current matching elements as an `arch:Catalog` through the shared kernel. One Undo restores the
  exact TriG, including provenance. Isolated la-gram `9542540` on `0.1.5-k02b.1` reopens the exported TriG byte
  for byte and shows exactly Payments and Web shop. Validation retains the baseline findings and adds the
  normal warning for the new catalog's unassigned viewpoint.
- [x] Workspace typecheck and build, 85 unit tests, 19 strict-CSP host checks and 27 interoperability checks
  pass. The mock projection is fresh, and strict platform documentation builds.
- [x] Rerun the 10,000-element benchmark. Cold open was 2,407 ms and median type filtering was 21 ms.
  The wheel-scroll sample reached 53.7 fps against the 60 fps target.
- [ ] Share named filter and column presets when a source supports the W05 capability (Req 6.7).

## W03 bulk inventory property editing — 2026-11-26

- [x] Select rows from the filtered results and preview one shared property from the loaded SHACL shapes.
  The preview shows before and after values, preserves other RDF language values and makes no draft edit.
  Apply records all changed rows and their provenance in one undoable operation (Req 6.5, WD-27).
- [x] Unit checks cover unsupported RDF terms, invalid proposals, stale previews and a reopened model with the
  same IRI. Undo and redo restore the exact TriG snapshots. The strict-CSP host checks keyboard selection,
  select all, selection pruning, preview, focus return and one Undo (Req 15.1).
- [x] The two-app check verifies the exact semantic change, preserved French definition and `arch-vis:zOrder`,
  and a common workspace provenance activity for both edits. The exported TriG reopens byte for byte in the
  isolated la-gram `9542540` build on `0.1.5-k02b.1`.
- [x] Workspace typecheck and build, 80 unit tests, 18 strict-CSP host checks and 26 interoperability checks
  pass. The mock projection is fresh and the strict platform documentation build passes.
- [x] The 10,000-element benchmark opens cold in 2,522 ms and filters by type in a median of 21 ms. Its wheel
  sample reached 50.9 fps against the 60 fps target. A separate select-all run offers Definition in 2,267 ms,
  previews all 10,000 changes in 2,235 ms using 25 rows per page, and cancels without a draft change.
- [x] Append an authored tag in the same bulk editor (Req 6.5, WD-35).
- [x] Mark selected records as archived in the same bulk editor (Req 6.5, WD-36).

## W03 inline inventory editing — 2026-11-26

- [x] Open the shared SHACL property editor from supported cells with F2 or by double-clicking a property
  column. Keep the Name link's normal navigation. The popover keeps the virtual row height and uses the row's
  RDF subject. Apply goes into the draft, and Escape or Cancel discards the unsubmitted values (Req 6.4, WD-26).
- [x] Refuse unsupported, unshaped, structural and read-only cells. Recheck eligibility at Apply. Close the
  editor when the model is replaced, even when the replacement has the same IRI. Unit tests verify that the
  edit targets the requested row, preserves other RDF language values and can be undone exactly.
- [x] The strict-CSP host exercises keyboard editing, Escape, focus restoration, normal Name-link navigation
  and Undo through the fact sheet. The Studio extension case edits its Support level in the grid, checks the
  exact RDF diff and reopens the exported TriG byte for byte in isolated la-gram `9542540` on `0.1.5-k02b.1`.
- [x] Workspace typecheck and build, 78 unit tests, 17 strict-CSP host checks and 25 interoperability checks
  pass. The mock projection is fresh, and the strict platform documentation build passes.
- [x] Rerun the 10,000-element benchmark. Cold open took 2,370 ms and median type filtering took 33 ms.
  The wheel-scroll sample reached 52.1 fps against the 60 fps target.

## W03 relation and findings facets, and drawing-order handoff — 2026-11-26

- [x] Offer outgoing relation filters by relationship type and target element or target class. Use the chosen
  metamodel's RDF labels and the current model's assertions. The local source and grid share the projection
  (Req 6.1, WD-25).
- [x] Compare selected relations and an inherited target class with reference SPARQL. Verify OR between relation
  clauses, AND with text and type filters, and updates after a relationship edit and undo (Req 6.9).
- [x] In the strict-CSP host, combine relation filters with text, type and current findings. The Home findings link
  filters to the worker's three initial focus nodes. Editing invalidates the report and revalidation refreshes the
  results (Req 6.1, 10).
- [x] Both checkouts pin the same `0.1.5-k02b.1` archive from kernel `a9f0b38` (SHA-256
  `f37701a717664d8f8ac82796c2755158ea462d6c71dca0d82144078a64783474`). In the isolated la-gram `9542540`
  build, *Send to back* adds `arch-vis:zOrder` `-1` as an `xsd:integer` to the Web shop placement in `graph/views`.
  A workspace fact-sheet rename preserves that graph and la-gram redraws the same order after reopening. Each
  no-edit reopen is byte-identical. The existing la-gram drawing-order, package, build and smoke checks pass.
- [x] Workspace typecheck and builds, 77 unit tests, 16 strict-CSP host checks and 24 interoperability
  checks pass. Refresh the mocks' two core-vis asset digests from the installed package. Mock freshness
  and strict platform documentation build pass.
- [x] Rerun the 10,000-element benchmark on the updated archive. Cold open was 2,362 ms. The medians for
  warm open, type filtering and text search were 2,235 ms, 32 ms and 34 ms. The scroll sample reached
  55.7 fps against the 60 fps target.

## W03 authored inventory columns and K02b candidate — 2026-11-26

- [x] Keep the inventory toolbar, facet rail and virtual grid. Offer a Columns chooser for direct properties of
  the shown types. Read their authored labels and localized RDF values. Support visibility, displayed-value sort,
  resize, reorder and freezing one column per workspace session (Req 6.2, WD-24).
- [x] The strict-CSP host exercises all column controls and Escape focus return. A local-source unit test
  verifies that a field from loaded SHACL appears with its RDF label and that edits and undo update cell values.
- [x] The live Studio extension case chooses Support level as a column and reads the value from the model saved
  by both tools. A type filter hides and restores the column. The canonical RDF save stays byte-identical.
- [x] Both working checkouts pin `0.1.5-k02b.0`. The workspace, la-gram and the kernel run the package's shared
  conformance fixture from their normal unit suites. The kernel task records the exact artifact and assets.
- [x] Workspace typecheck and builds, 76 unit tests, 15 strict-CSP host checks and 23 interoperability checks
  passed. la-gram passed 2,069 tests, 95 web browser checks, two Electron smoke tests and CLI checks.
- [x] Rerun the 10,000-element benchmark on the shared candidate. Cold open was 2,569 ms and median
  warm open was 2,369 ms. Median type filter and label search were 34 ms and 17 ms. The 51.8 fps
  scroll sample remains below the 60 fps target.
- [x] Pin `0.1.5-k02b.1` with la-gram (2026-11-26): `k02b.0` with a node's drawing order (core-vis 0.10,
  `arch-vis:zOrder`; the kernel's `drawing-order.ts`), packed from kernel `a9f0b38` as `k02b.0` was, SHA-256
  `f37701a717664d8f8ac82796c2755158ea462d6c71dca0d82144078a64783474`. The workspace does not use it yet: its
  diagrams are la-gram's canvas. Typecheck, 76 unit tests, the build, 15 strict-CSP host checks and all 23
  interoperability checks — against la-gram's build with drawing order on the same archive — passed.
- [x] Complete the local W03 facets and bulk operations. See the W03 evidence and keyboard qualification.
- [x] Qualify both consumers on local `0.1.5`. Registry qualification is tracked in the local release checks.

## K01 source history and clean package verification — 2026-11-26

- [x] Verify the existing import of 98 la-gram commits. At the inherited tip, all 429 filtered entries
  match the source tree. GitHub Actions passed on kernel `7f17a3a`. A clean local run reproduced all 852
  unit tests and the hosted package checksum. An empty consumer passed against that package.
- [x] Install the workspace's exact W04 preview in a second empty consumer. It loads the same bundled
  ArchiMate 4.0 forms. The current source tarball differs from the preview in package metadata, README
  and the bundled ArchiMate 3.2 ontology's modification date and notation annotations.
- [x] Qualify both consumers on a common K02b candidate after aligning the ArchiMate 3.2 asset. The
  earlier W04 browser checks below used the previous preview.

## S01/W04 Studio-generated extension — 2026-11-26

- [x] Generate ontology, shapes, taxonomy, notation and manifest from one Studio project. The extension
  specializes `am4:ApplicationComponent` and pins the ArchiMate 4.0 base. The model
  `https://example.org/acme/shop/model` declares both manifests. `scripts/studio-extension-fixture.mjs`
  verifies the versioned OWL import, local class definition and tagged ontology and taxonomy labels.
- [x] Both running apps resolve all five generated RDF documents by HTTP IRI. The test compares their
  response bytes to Studio's output and both base shape responses to the installed kernel asset.
  Both runs use draft kernel `0.1.5-w04.0` (SHA-256
  `def9927ba0103fb5a1963721b189fd041364fd4fb72a1390123b48d06cf16e16`). The modeller runs from an isolated
  web build matched to the workspace archive. The la-gram checkout at `17f1d63` pins `0.1.4`.
- [x] Render the authored type, taxonomy category, group and field order in the workspace. Both applications
  report the authored SHACL violation on `supportLevel` and clear it after the workspace edit. The workspace
  also creates a named support contact and edits its nested field. la-gram edits the same model on its canvas.
  Each application reopens the other's saved TriG byte for byte, including pre-existing geometry and provenance.
- [x] Workspace typecheck and build, 74 unit tests, 14 strict-CSP host checks and all 22 interoperability
  checks passed. Mock-data freshness and the strict platform documentation build passed.
- [x] la-gram regression on the isolated build passed 93 browser tests. The suite skipped the two Electron
  smoke tests for this web-only build.
- [x] Re-run the full W03/W04 data and editing matrix on `0.1.5`. Current accessibility, performance and
  release status are in the local release checks. Studio packaging, F05 and W08 have their own tickets.

## W04 nested SHACL forms — 2026-11-26

- [x] Render fields from named and anonymous `sh:node` targets with the kernel's descriptors. A supported
  nested field can create a named, explicitly owned part in the current model. Add and apply operations are
  individually undoable (Req 7.3, 9.2).
- [x] Show shared and unproven references as read-only RDF. Unlink preserves their data. An explicitly owned
  leaf with only modelled fields and classes is removable and undo restores it exactly. Cyclic or unsupported
  shape forms remain read-only.
- [x] Test in both running applications on draft kernel `0.1.5-w04.0`. Verify the nested change-set replay,
  integer, date and language-tagged value, byte-identical handoff in both directions, and unlink with another
  parent preserving the RDF. Both applications use the same archive and test-only ArchiMate shape overlay.
  The separate Studio-generated case is recorded above.
- [x] Typecheck and build both browser applications. All 855 staged kernel tests, 74 workspace unit tests,
  14 host checks and 21 interoperability checks passed. Mock-data freshness and strict platform documentation
  build passed. The workspace pin is for local review. The la-gram build ran in an isolated checkout.
- [x] Run la-gram's browser regression suite on the draft archive. All 93 web tests passed. Its two Electron
  smoke tests were skipped by the suite because the isolated build produced only the web application.

## W02 Jump to, model summary and metamodel failures — 2026-11-25

- [x] Implement Jump to with the loaded model's labels in all languages, SKOS and SKOS-XL alternate labels,
  notation and IRIs. Results show the authored type and available glyph. The search is independent of
  inventory filters (Req 4.2, WD-22).
- [x] In the strict-CSP host, verify each workspace owns its shortcut, Control/Command+K leaves unrelated
  host controls alone, and Enter and Escape navigate or restore focus. The browser searches a real local
  model and checks the type and glyph. See `verify-host.mjs`.
- [x] Show the Home model summary using loaded type and taxonomy groups. Counts link to the matching
  inventory filters. A current validation report can also filter the inventory by its element findings
  (Req 5.3). The host check follows a type count from Home to its filtered results.
- [x] Report the failing metamodel IRI and error (Req 3.5, WD-23). The model remains inspectable without
  normalization, validation or editing, and can supply its original file. Test a missing declared manifest
  and a missing individual core shapes document. The live file-input test retains the original UTF-8 byte
  order mark and verifies the entire download byte for byte.
- [x] Put unknown types in the Other facet when the palette has no category for them. Open their fact sheets
  as read-only RDF and protect them from destructive operations. A known-element edit leaves the unknown
  RDF intact through la-gram. See `editor-session.test.ts` and `verify-interoperability.mjs`.
- [x] Re-run the 10,000-element benchmark. Cold open was 2,393 ms and warm open was 2,306 ms median.
  Median type filtering and alternate-label search took 34 ms and 17 ms. Wheel scrolling sampled 53.3 fps.
- [x] Typecheck, builds, 74 unit tests, 14 host checks, 19 interoperability checks, mock-data freshness
  and strict platform documentation build passed.
- Native screen-reader interaction for Jump to and Inventory is in the
  [accessibility backlog](#accessibility-backlog).

## W03 virtual inventory grid and type facets — 2026-11-25

- [x] Replace local inventory pagination with a native virtual grid. The scroll window renders a bounded
  number of Name, Type and Identity rows and reports their absolute positions (Req 6.8, WD-21).
- [x] Use the mock's facet rail and group types using the loaded palette and RDF labels. Counts reflect text
  search. Multiple types combine with OR. Check their results against SPARQL for the demo model (Req 6.1, 6.3,
  6.9). `local-source.test.ts` and the browser cover combined search and filtering.
- [x] The browser verifies accessibility-tree structure, keyboard navigation across unmounted rows, focus during
  passive scrolling and opening the last element. At a narrow width the facet rail stacks above the grid and
  keyboard focus brings the last column into view (Req 15.1).
- [x] Benchmark the production grid under the host CSP using the W02 fixture and host below. The final run
  rendered at most 26 data rows at the four checked positions. Cold open was 2,357 ms. The medians for warm
  open, type filtering and alternate-label search were 2,214 ms, 17 ms and 34 ms. Renderer heap after GC was
  325 MiB cold and 328 MiB warm.
- [x] Final typecheck, builds, 70 unit tests, 13 host checks, 17 la-gram interoperability checks, mock-data
  freshness and strict platform documentation build passed.
- [ ] Qualify the 60 fps scrolling target. The 7,840px wheel run sampled 65 animation-frame intervals and
  averaged 54.2 callbacks per second against a 16.7 ms idle cadence. The 95th-percentile interval was 33.3 ms,
  with seven estimated missed refresh slots. Open and filter timings met their targets.
- [ ] Qualify remaining facet types, shape-driven columns and grid editing separately. The spoken feedback
  check is in the [accessibility backlog](#accessibility-backlog).

## W02 local RDF formats and inventory benchmark — 2026-11-25

- [x] Use the detected file format and the kernel's writer, media type and extension for local saves (Req 2.2).
  `verify-interoperability.mjs` checks all six formats in the running workspace and la-gram, including
  byte-identical canonical saves, typed and language-tagged RDF, graph roles, geometry and provenance.
- [x] Round-trip nested RDF triple terms through Turtle, TriG, N-Triples, N-Quads and RDF/XML. Refuse JSON-LD
  when a triple term would be lost and keep the draft. The browser rejects a directional literal nested in
  a Turtle triple term and verifies the active model is unchanged. Unit tests cover both term positions.
- [x] Transfer the first local model and summary from one normalized open. Use the saved normalized snapshot
  for later sessions. Keep the inventory projection current on RDF edits and from undo and redo.
  Tests cover original identity and version checks and search by non-display RDF labels.
- [x] Run `node scripts/benchmark-local.mjs` after a production build (Req 6.8). The generated fixture has
  10,000 elements, 11,250 qualified relationships, 10,000 placements and 100 views. The real UI verifies the
  counts, type and German alternate-label results, and all 200 placements in one selected diagram.
- [x] Final typecheck, builds, 69 unit tests, 12 host checks, 17 interoperability checks, mock-data freshness
  and strict platform documentation build passed. Interoperability used the existing la-gram browser build.

Benchmark on an Apple M4 Pro with 48 GiB RAM, macOS arm64, headless Chromium 158.0.8127.88 and Node 26.13.1.
The 31,546,610-byte TriG fixture has SHA-256 `ab8c5d5ae984d4176eff55744ba7ad3eb1eab06fe1e298d83d66919dad993c76`.
Both runs used kernel 0.1.4 (`69ec56c0a6fb4b988a5dae789f1f9b041ff3a2b6f08d213f52cbdaf79c136a88`) with
served asset manifest SHA-256 `d8ddb82d7b94f70c6fad8760305c1cbdc09ccc7c2bfdd88f70f1fd592d9bb2c8`.

| Measure | Baseline | Final |
|---|---:|---:|
| Cold open to inventory paint | 6,343 ms | 2,382 ms |
| Warm open, median of three remounts | 6,341 ms | 2,232 ms |
| Type filter, median of five | 201 ms | 34 ms |
| Alternate-label search, median of five | 207 ms | 19 ms |
| Renderer JS heap after GC, cold / warm | 222 / 240 MiB | 322 / 330 MiB |

The two animation frames at the end of each sample include paint. The heap reading covers the renderer's V8
heap and excludes whole-process memory and WebAssembly allocations. The W03 scroll sample is recorded above.

## K02a/W04 fact-sheet references and scalar editors — 2026-11-25

- [x] Populate `sh:class` pickers from model elements using their asserted types and the kernel's class
  hierarchy. Keep existing values outside the eligible list visible and preserve them on apply (Req 7.3).
  Covered by `editor-session.test.ts` and `property-editor.test.ts`.
- [x] Use scalar inputs for dates, decimals, integers, booleans and URI literals. Submit typed text without
  browser numeric conversion. Show unsupported values as read-only RDF statements (Req 7.3, WD-19).
- [x] The browser fixture gives both applications the same test shapes on top of the pinned ArchiMate 4.0
  shapes. It selects an inherited class member, excludes an unrelated element, and writes a decimal with
  more precision than a JavaScript number. The RDF diff, validation and byte-identical handoff through
  la-gram and back passed. The Studio-generated extension case remains open.
- [x] Typecheck, builds, 65 unit tests, 12 host checks, 14 interoperability checks and mock-data freshness
  passed. The platform documentation also built in strict mode.
- [x] Follow up with the nested forms recorded above. Unsupported shapes and shared values retain their
  read-only RDF view.

## K02a source identity and session lifecycle — 2026-11-25

- [x] Scope draft recovery by source, model, base and metamodel asset pins (Req 9.8). Unnamed local files retain
  existing checkpoints. Unnamed custom adapters can recover within the page using the same adapter object.
- [x] Release active and returned candidate sessions on disconnect, including opens and imports that finish
  later (Req 1.5). A failed candidate leaves the active session usable. The local source reopens a fresh editor
  from its canonical snapshot and retains legacy files' model and view identities, format and normalization.
- [x] In a browser, open identical RDF with identical asset pins in two named local sources. Reloading the
  second offers no recovery for the first source's draft. Reloading the first offers and restores it.
- [x] Typecheck, library and site builds, 57 unit tests, 12 host checks, mock-data freshness and real 4.0/3.2
  browser handoffs passed. The browser used the existing la-gram build and the same installed kernel archive.

## K02a local save and form values — 2026-11-25

- [x] Check the local base and draft after hashing, advance the immutable base before listeners run and
  download the accepted RDF (Req 9.3, 9.6, 9.8). Unit tests cover competing saves and an edit during hashing.
- [x] Rekey draft recovery at save acceptance. The real browser recovers an edit made after saving against
  the exported TriG and exports the same bytes after discard.
- [x] Apply the complete RDF term selected from `sh:in`, including IRIs, language-tagged alternatives and
  typed literals (Req 7.3). Preserve nested values and existing triple terms through read-only fields.
- [x] Typecheck, builds, 49 unit tests, 12 host checks, mock-data freshness and both browser handoffs passed.

## K02a browser validation worker — 2026-11-25

- [x] Use the installed kernel's validation service in the workspace. The worker receives the initial model
  and subsequent RDF diffs. Results are bound to the current revision and the worker closes with the model.
- [x] Build the library and standalone module workers with a same-origin WASM file. The embedded page and
  worker use the same emitted Oxigraph asset. The strict host policy is used for verification.
- [x] `verify-host.mjs` loads the embedded model, checks its three SPARQL findings, removes a required name,
  verifies the resulting SHACL violation on the same worker and checks teardown (Req 1.5, 1.7, 10).
  The standalone browser handoff uses a worker and agrees with la-gram after the deliberate type change.
- [x] Typecheck, all builds, 43 unit tests, 12 host checks, mock-data freshness and the interoperable 4.0/3.2
  browser runs passed. The Vite development server also returned the three SPARQL findings from its worker.

## Local review and editing handoff — 2026-11-25

- [x] Recheck the owner-reviewed meta commit `d46b2c1`. All 272 mapped assets match and both apps install the
  same draft 0.1.4 archive. Each app resolves one copy of n3 and Oxigraph.
- [x] Show existing relationships affected by a type change before applying it (Req 7.1). The edit keeps their
  identities, endpoints and view placements. Relation choices follow the current model revision and RDF labels.
- [x] Review the draft by element with recorded edit origins and SHACL findings (Req 9.3–9.4, 10).
  The report survives a save of the same RDF and is cleared when an edit changes the validated data.
- [x] Extend `scripts/verify-interoperability.mjs` (Req 8.3, 8.6, 11.1–11.7). Create and relate an element,
  reconstruct its saved RDF from the downloaded change set, preview and undo/redo a type change, and compare
  both real validation reports. Check the exact affected relationships and drawn occurrences after deletion
  in each direction. The declared ArchiMate 3.2 handoff also passes.
- [x] Typecheck, build, 42 unit tests, 11 strict CSP host checks and the expanded interoperability script
  passed on the final code. The mock-data freshness check and platform strict documentation build passed.

## Field-presence measure review — 2026-11-25

- [x] Remove the weighted field-presence score from the session, fact sheet and mock data. The fact sheet retains
  SHACL sections and validation. Mock metric regions display empty states in the original layout.
- [x] Regenerate the fixture projection from the shared draft kernel. Eight elements, nine relationships, two
  views and three SHACL informational findings are present. Chromium opened all six mock screens, exercised the
  filter, relation popover, TriG, reports and diagram, and confirmed the original CSS.
- [x] Typecheck, 42 unit tests, all builds and 11 strict CSP host checks passed. The real browser handoff passed for
  ArchiMate 4.0 and 3.2. A definition edit is saved as an English-tagged RDF literal and is preserved in the exchange.

## RDF labels review

- [x] Resolve labels for any chosen metamodel from ontology, taxonomy and shape RDF. The current locale selects
  the available labels. General element headings read the existing core class label, and count and search
  controls use generic UI copy.
- [x] Regenerate mock data from the same shared reader. The fixed mock layouts retain the demo fixture.
- [x] Typecheck, 42 tests, builds, 11 host checks and the real ArchiMate 4.0 and 3.2 browser handoff passed.
  The workspace test and Chromium smoke check read the French RDF label with the `fr-BE` locale.
  All six mocks opened with the same layout CSS and the regenerated content.
- [ ] Owner review of the uncommitted changes. The extension and broader interoperability gates remain open.

## Initial presentation metadata and compatibility evidence — 2026-11-25

This entry records the initial experiment before the RDF labels and field-presence review.

- [x] S01 and W04 (Req 3 and 7.3). Read SHACL groups, field names and order, element terms and optional
  completeness weights from the selected assets. The element page uses separate groups and a completeness rail.
  The 4.0 browser test raises the score from 50% to 100% by adding a definition.
- [x] S01 default mock refill (WD-15). The six layouts and their CSS were retained. Regeneration checks the RDF
  projection against the installed package. Chromium exercised all six screens at desktop width, navigation, type
  filtering, Add Relation, the TriG review control, reports and the narrow layout.
- [x] S01 ArchiMate 3.2 browser case (Req 3.6–3.8 and 11). Both apps normalize the same seed to identical TriG.
  Form and canvas edits preserve the unrelated RDF, geometry and previous provenance. The tool-specific edit
  provenance and exact reopened RDF are checked. See `tests/fixtures/archimate32-seed.ttl` and
  `scripts/verify-interoperability.mjs`.
- [x] Workspace typecheck, 41 tests, build and 11 strict CSP host checks passed on the final archive. Chromium
  also opened the development server, loaded the demo and rendered its authored sections (Vite dependency fix).
- [x] Qualify the Studio-generated extension and the broader local field, operation and format cases in the
  two-tool matrix. The release checks above track the remaining E1/A gates.

Fixture pins: the ArchiMate 4.0 canonical dataset SHA-256 is
`150de77cffecbc43d7a9e98f3fda41c30d830905286472fcb7b8c4db79f32180` (8 elements, 9 relationships,
2 views and 3 informational findings). `ui/mock-data.js` records the exact asset digests. The 3.2 seed SHA-256 is
`4663a15515886f7f4bd6e803cc73b1bc0c750e5dc116c6b046c0e6e507898c6c`. Its normalization qualifies the direct
realization. The retained diagram uses the explicit diagram and view types.

## Current implementation evidence — 2026-11-24

Local RDF editing, canonical round trips, whole-model retention, real SHACL, permitted relations, exact undo/redo,
serialized recovery writes, question execution and view membership are implemented (Req 2, 3, 6–11).
`tests/local-source.test.ts`, `tests/editor-session.test.ts` and `scripts/verify-interoperability.mjs` exercise them.
All seven unit files / 41 tests, typecheck/build and 11 strict-CSP host checks pass. The browser handoff passes
through a real la-gram canvas edit with complete RDF equality. The older review below is historical, not current status.

Owner step 4 moves application session policy here (`src/model/editor-session.ts`); the kernel package 0.1.1 keeps
neutral RDF edits and property-shape descriptors (WD-16). The same asset-source factory as la-gram accepts offline,
bundled-first or remote-first modes and an embedded base URL. Both consumers pin the same archive. No gate closes:
full fixed-screen implementation, forms/performance, 3.2 and Studio-generated extension coverage remain open.

## W01 Package, host contract and shell, on a stub source

**2026-11-24: build and host verified; one unit suite fails.** Installed with Node 26.13.1/npm 11.20.0 and
created `package-lock.json`. `npm run build` passes (including typecheck); all 11 `npm run test:host` checks pass.
Four unit suites/28 tests pass; `tests/boundaries.test.ts:6` fails before collection with
`TypeError: The URL must be of scheme file`. W01 is not complete until that suite and clean-install CI pass.
The original checklist below records written scope; the verification lines record executed evidence.

- [x] Licence set from PD-04 (Apache-2.0): `LICENSE` and `NOTICE` (2026-11-20)
- [x] Package metadata: `@linked.archi/workspace`, `license: "Apache-2.0"`, exports `.`, `./vue`, `./testing` *(written)*
- [x] Vite builds: the element bundle and testing entry (`vite.lib.config.ts`), the Vue plugin with `vue` external (`vite.vue.config.ts`), the standalone site (`vite.site.config.ts`) *(written)*
- [x] `<la-workspace>` with an open shadow root; attributes and the `config` property, taken over when set before definition; `la-*` events (Req 1.1, 1.3–1.4) — *element.test* *(written)*
- [x] No global side effects; teardown frees the app, router and URL; a move keeps the app (Req 1.5) — *element.test, boundaries.test, verify-host* *(written)*
- [x] Theme custom properties `--law-*`, documented in `docs/embedding.md` (Req 1.6) — *verify-host* *(written)*
- [x] Runs under a Content Security Policy with `wasm-unsafe-eval` and no `unsafe-eval`, no inline styles (Req 1.7) — *verify-host, served by scripts/serve.mjs* *(written)*
- [x] Two instances on one page; one URL owner (Req 1.8, WD-9) — *element.test, routing-owner.test, verify-host* *(written)*
- [x] Model-source interface and capabilities, version 1, draft (Req 2.1, 2.6) — `src/sources/model-source.ts` *(written)*
- [x] Stub source: fixed reads (the 24 fact sheets of the LeanIX example), `write: 'none'`, `submit` refused, only in the testing entry — *stub-source.test, boundaries.test* *(written)*
- [x] Top bar and navigation; Administration only when allowed (Req 4.1) — *element.test, verify-host* *(written)*
- [x] Routing: history with base, hash, memory (default); deep links; focus to the new heading (Req 4.3, 15.1) — *config.test, element.test, verify-host* *(written)*
- [x] Model, version and draft indicator; *Read only* when the source cannot write (Req 4.4) — *element.test* *(written)*
- [x] Plain HTML host page and its browser checks; CI in `.gitlab-ci.yml` (Req 1.9) *(written)*
- [x] Dependency install and lockfile generation (2026-11-24); lockfile included for review, not committed here
- [x] `npm run build`, including typecheck and all four outputs (2026-11-24)
- [x] `npm run test:host`: all 11 strict-CSP browser checks (Req 1.1, 1.5–1.9, 4.1, 4.3, 15.1, 16.2; 2026-11-24)
- [x] Boundary setup and all workspace unit suites pass with the pinned dependencies.
- [ ] Complete W01: clean `npm ci`, unit/build/host CI evidence and include `package-lock.json` in the implementation commit

## S01 / K01 / K02a / L01 prerequisites (cross-repository)

Owners and exit criteria are in `plan.md`. See current evidence above.

- [x] Qualify the S01 4.0 canonical and negative-edit cases, declared 3.2 and the Studio extension. Fixture
  pins, normalization, expected findings and asset parity are in the local release checks (Req 3.6–3.8, 11).
- [x] S01: add SHACL form groups, field order and names to the bundled ArchiMate shapes in meta. Keep
  lifecycle/subscriptions/portfolio fields optional; refresh bundled copies through their sync tool (Req 7.3)
- [x] S01/W02: refill the demo, standalone, host test assertions and UI mocks
  from the fixture; keep LeanIX only as an explicitly optional compatibility case (Req 3.7)
- [x] K01: source-history audit, hosted CI, clean local rehearsal and packed consumer checks (see above)
- [x] K02a: caller asset base, worker creation, software agent/build identity and isolated checkpoint storage.
  The shared candidate takes explicit app settings and retains la-gram's release and channel history names.
- [x] K02a/W02: full-model snapshot/export, editable session ownership and new-base-after-save contracts.
  The browser recovers the post-save edit on the new base and isolates drafts by named source.
- [x] K02a/W04: exercise the current shape-to-form descriptors and ownership contract in both browsers.
- [x] L01: run la-gram on the shared kernel. The KM-11 fixture comparison and app checks pass (Req 11.5).

## W02 The kernel in the browser

- [x] Install pinned kernel tarball. `npm ls n3 oxigraph` shows one copy of each in both apps.
- [x] Configure TypeScript package handling, Vite assets/WASM and validation worker; run under the host CSP
- [x] Full-model local source and session: preserve unshown RDF, original format, identity and pins.
  Both applications use canonical prefixes on save and preserve named RDF resources through normalization.
- [x] Qualify all six open/save formats and refuse unsupported RDF terms with explicit errors (Req 2.2, 11.7).
- [x] Canonical ArchiMate 4.0 demo and 3.2 compatibility seed. The browser tests check normalization and no-edit saves.
- [x] Metamodels and terminology come from the loaded assets. Declared 3.2 and default 4.0 pass (Req 3).
- [x] Show load failures and unknown types. Protect unsupported resources and provide the original file on a
  metamodel load failure (Req 3.5).
- [x] Jump to search by multilingual labels, alternate labels and identifiers, and Home summary (Req 4.2, 5.3).
- [x] Generate the 10,000-element ArchiMate benchmark with relationships and views. Record timing and memory.
- [x] Choose the local store thread from the benchmark (WD-20, Req 6.8).
- [x] Complete the Phase A keyboard pass (Req 15.1). Native testing is in the
  [accessibility backlog](#accessibility-backlog).

## W03 Inventory

- [x] Group type filters and counts using the loaded taxonomy and model (Req 6.1).
- [x] Qualify outgoing relationship, inherited target type and current validation findings facets (Req 6.1).
- [x] Filter and count distinct inventory elements by SHACL severity (Req 6.1, WD-29).
- [x] Filter by authored types and subtypes with inclusive counts in the taxonomy groups (Req 6.1, WD-30).
- [x] Filter by the authored current lifecycle stage (Req 6.1, WD-31).
- [x] Filter by explicit RDF source provenance (Req 6.1, WD-32).
- [x] Filter named tags by authored RDF groups (Req 6.1, WD-33).
- [x] Filter named workflow statuses by applicable SHACL fields (Req 6.1, WD-34).
- [x] Collapse facet groups, clear active filters, and save conditions on authored properties
  (Req 6.10, WD-61). See [Inventory filter verification](../../tasks/expand-inventory-filters/tasks.md).
- [x] Search and revise filters above the grid, show the active saved view and open narrow facets
  from the toolbar (Req 6.11, WD-62). See [Inventory workflow verification](../../tasks/inventory-filter-ux/tasks.md).
- [ ] Qualify graph-scoped source filtering with the F02 and W05 source contracts (Req 6.1).
- [x] Virtualise the inventory grid and verify keyboard navigation across the row window (Req 6.8, 15.1).
- [x] Select columns from current result types' SHACL shapes, with sort, resize, reorder and one frozen column
  (Req 6.2, WD-24). Applicable profile fields are offered when their shapes declare them.
- [x] Text filtering by model names, labels and identifiers, including multilingual labels (Req 6.3).
- [x] Edit supported SHACL cells into the shared workspace draft (Req 6.4, WD-26).
- [x] Preview and apply one supported SHACL property across selected rows with a single undo (Req 6.5, WD-27).
- [x] Append an authored named tag with one undo when the selected rows share a compatible field (Req 6.5, WD-35).
- [x] Archive selected elements through an applicable boolean flag with one undo (Req 6.5, WD-36).
- [x] Persist and restore private saved views and save current results as an interoperable catalog (Req 6.7, WD-28).
- [ ] Share named inventory settings through a source capability (Req 6.7, W05).
- [x] CSV and Excel export of the filtered and sorted view and visible columns (Req 6.6, WD-44).
- [x] Reference-SPARQL equivalence for the local type and subtype, lifecycle, grouped tag, outgoing relation,
  findings severity and explicit source facets (Req 6.9).
- [x] Reference-SPARQL equivalence for the authored local workflow-status facet (Req 6.9).
- [x] Record the 10,000-element benchmark and pass the opening and filtering targets (Req 6.8).
- [ ] Qualify the 60 fps scroll target. The
  [updated shop benchmark](#w03-inventory-benchmark-on-the-current-fixture-2026-11-29) measures 59 rAF/s.
- [x] Use the workspace's native table grid (WD-21).
- [x] Record the exercised inventory module paths in the K02b export map, including `propertyShapesForType`
  and `selectLocalizedLiteral` for the chooser and the cell projection.

## W04 Element page, relations and draft

- [x] Header uses loaded notation, name, type and definition. Context rail shows sources, views and IRI
  (Req 7.1, 7.11). See the W04 local fact-sheet checks above.
- [x] Header language switch, subtype context, lifecycle stage, status and tag chips (Req 7.1, WD-40)
- [x] Change type, naming relationships the new type does not permit (Req 7.1).
- [x] Local general, Views, Validation and RDF detail links, with keyboard focus and back navigation (Req 7.2)
- [x] Subscriptions detail available when the element's shapes support it (Req 7.2, WD-42)
- [x] Local Comments, To-dos, Resources and History tabs in mock order with unavailable states (Req 7.2, WD-45).
- [x] Local Graph detail (Req 7.2, 7.8, WD-43). Source-backed activity tabs are tracked in W05.
- [x] Render supported nested forms using kernel-minted named parts (Req 7.3).
- [x] Lifecycle region uses the loaded progression, shaped phase dates and asserted current stage (Req 3.8, 7.4, WD-41)
- [x] Local subscriptions from applicable shapes, with host-controlled contact display (Req 3.8, 7.5, 16.3, WD-42)
- [x] Local Views, Validation and RDF details (Req 7.8)
- [x] Derived relationships read-only with derivation details (Req 7.9).
- [x] Relations by type, permitted add and inline creation, scalar SHACL attributes, hierarchy, reparenting
  and removal using the current draft (Req 8, WD-43).
- [x] Local draft, undo and redo, exact change-set reconstruction from the TriG download, and draft recovery
  from IndexedDB (Req 9.1–9.3, 9.6).
- [x] Review screen for the local source (Req 9.4).
- [x] Local report findings identify their shape and focus a matching field (Req 10.2)
- [x] Qualify current findings on the fact sheet and in Review (Req 10.1).
- [x] First editing slice: label/definition + valid relation + review/undo/save; open/edit in la-gram and return.
  See `scripts/verify-interoperability.mjs` and the local review evidence above.
- [x] The local `0.1.5` browser matrix covers create/change-type/delete, relationship changes and cascades,
  view geometry and extensions, exact metadata changes and pinned findings (Req 11.1–11.7).
- [x] Draft recovery and safe local model/source/config changes. The next edit uses the updated saved base
  (Req 9.8).
- [x] L01 and the W04 local editing matrix pass with the shared `0.1.5` package (Req 11.5).
- [x] Qualify the workspace and la-gram on registry kernel `0.1.8` for the A registry check.
  [Release evidence](../../tasks/phase-c-release/tasks.md#published-2026-12-06)
- [x] Exercise the fact-sheet kernel APIs for K02. Property descriptors and owned parts use `property-shapes`
  and `nested-resources`; relationship edits use `relationship-manager` and `view-manager`; Graph and derived
  details use `relationship-graph` and `derivations`; drafts and findings use `resource-edits`, `version-history`,
  `model-diff`, `model-io` and `validation-service`.

## W05 Platform source

- [x] 2026-12-10, manage the hosted workspace's members under **Administration → Members and
  access** (Req 14.4, WD-69). An administrator sees each member's role and, per model, the graphs
  read and written with what they allow, adds an account, changes a role or a grant and removes a
  member. Each change carries the revision of the list on screen. *tests/workspace-members.test.ts*
  checks the list and the access preview, *tests/platform-session.test.ts* the requests, their
  revision and CSRF headers and the host's `access` limit, and *tests/session-lifecycle.test.ts*
  the store, a list changed elsewhere and an administrator giving up the role. Typecheck, build,
  151 unit tests and 30 strict-CSP host checks pass. In the packaged OIDC browser run on Git and
  RDF4J an administrator revokes a viewer's access to a model in the section, the viewer's next
  request is refused, a change against the earlier revision is refused, and the access is restored;
  an editor has no Administration and is refused the list. That run used the preview archive
  `0.1.1-staging.20261210.3` (SHA-256
  `c1d8994949765a64b0e05780a63933a01316bbb9305a6bf1135042a30cfadbba`) on the packaged hosted server.
  The source OIDC run passes on both stores. Deployed to staging on 2026-12-10, where both Shop
  accounts are administrators; the signed-in check there is by hand: see the
  [task](../../tasks/members-and-access/tasks.md).
- [x] 2026-12-10, invite by e-mail address; members shown by address and last sign-in (Req 14.4,
  WD-71). *Invite by e-mail* takes an address, a role and access per model, and shows the invitation
  link once, with *Copy link*. Pending invitations are listed with *Revoke*. Members are named by the
  address their identity provider verified, with their last sign-in. The platform renders the pages
  the link leads to, and makes the signed-in account a member when the provider reports the invited
  address as verified. *tests/workspace-members.test.ts* checks the addresses, times and invitations
  read from the list; *tests/platform-session.test.ts* the invitation and revocation requests, the
  token check and the link formed from the API base; *tests/session-lifecycle.test.ts* the store.
  Typecheck, build, 161 unit tests and 30 strict-CSP host checks pass. The packaged OIDC browser run on
  Git and RDF4J invites an address, copies the link, accepts it as the invited account in another
  browser, lands in Workspace, finds the link spent, shows the new member's address and sign-in,
  revokes a second invitation and removes the member; preview archive `0.1.1-staging.20261210.6`
  (SHA-256 `2ab9e502a39cdf175cb82ede27b3d3f57f28b3a0ddee9fdb5fbf64b728b8a678`). The source OIDC run
  passes. Deployed to staging on 2026-12-10 with the platform's invitations server; the signed-in
  check there is by hand: see the [task](../../tasks/members-and-access/tasks.md).
- [x] 2026-12-10, an account made administrator while its workspace is open gets **Members and
  access** when its access is next read, without reloading (Req 14.4, WD-69). The member API names
  the workspace from the latest access read. *tests/platform-session.test.ts* fails on the earlier
  attach-once API and passes now; *tests/session-lifecycle.test.ts* checks the store with no reopen.
  The packaged OIDC browser run promotes the editor while its Workspace is open: opening Review
  brings Administration and the member list, and restoring the role takes them away. Passed on Git
  and RDF4J with preview archive `0.1.1-staging.20261210.5` (SHA-256
  `010033d8f16d9e8c7fa897c75ff348162f3e813d60213cd3479c2fbd81b543c2`) on staging's hosted JAR; the
  source OIDC run passes too. The member form's fields are named by their labels alone, with their
  help and effect as descriptions. Typecheck, build, 159 unit tests and 30 strict-CSP host checks
  pass. Deployed to staging on 2026-12-10 (Workspace archive only).
- [x] 2026-12-10, access per model in **Members and access** (Req 14.4, WD-69). The form offers one
  choice per model: not set, no access, read, or read and change; the four graph grants are written
  together. A partial grant made by the operator is named and kept. *tests/workspace-members.test.ts*
  checks the levels and the kept grant. The packaged OIDC browser run revokes and restores a
  viewer's access through the one choice.
- [ ] Recorded 2026-12-10, not started, to decide: access narrower than a model, by view, by element
  type or by element (its owner). PD-11 authorizes per workspace and graph scope and rules out a
  decision per element; a narrower rule needs a platform decision first.
- [x] 2026-12-10, branch and Git controls (Req 9.10, WD-70). *New branch* in the bar starts a branch
  at the open version. Review has a **Git** panel for a model bound to Git: the state of the
  published and the working branch, where to open the model in a modeller, *Publish to Git* and
  *Submit Git changes for review*. *tests/platform-git.test.ts* checks the status validation,
  *tests/platform-session.test.ts* the requests, the receipt check and the cases without controls,
  and *tests/session-lifecycle.test.ts* the store. Typecheck, build, 158 unit tests and 30
  strict-CSP host checks pass. The platform's two-tool browser run on Git and RDF4J clicks *New
  branch*, *Publish to Git* and *Submit Git changes for review* in the preview archive
  `0.1.1-staging.20261210.4` (SHA-256
  `0cc5037062ad99b351d6e1262c93b6b61ca289098ba3dbe48f01d89588c988bf`); the packaged OIDC browser
  run passes with it. Deployed to staging on 2026-12-10; the round trip there is by hand: see the
  [task](../../tasks/staging-round-trip/tasks.md).

- [x] 2026-12-10, select open and previous reviews on the active branch and manage the hosted
  workspace's review policy (Req 9.9, WD-68). New reviews can carry a title. The packaged OIDC
  browser run on Git and RDF4J used separate accounts to submit, select, publish and reopen a
  review. The previous and proposed SVG positions matched the editor's move both before and after
  publication. On a separate branch an administrator enabled optional review, an editor saved a
  validated change directly and the administrator restored independent review. The editor's saved
  version was verified against its parent, branch and RDF digest. The final typecheck, build,
  145 unit tests, 30 strict-CSP host checks, 57 interoperability checks, mock freshness and both
  bearer editing backends passed. The source OIDC run also passed both stores, including merge
  resolution and scoped access. On staging, the public module for `0.1.1-staging.20261210.1`
  matches the qualified archive (archive SHA-256 `e30e367a032db416871794f6f558986ffb149143d38c661c54a46062c556ce86`).
  The Shop main-branch review retained its successful publication record under the initial
  `four-eyes` policy. The two-account browser exercise used disposable OIDC identities.
- [x] Later on 2026-12-10, the staging landing model changed to `staging/shop-diagram-test` and
  its workspace policy changed to `optional`. In Review, **Submit to branch** publishes the
  editor's validated changes. **Submit for review** sends them to a curator. Verified the public
  `0.1.1-staging.20261210.2` module, live landing settings and the Shop curator's four graph
  grants. Typecheck, build, 145 unit tests, 30 host checks and the packaged OIDC flow on Git and
  RDF4J passed.

- [x] 2026-12-10, inspect a local draft or submitted candidate by element and changed view
  (Req 9.4, WD-67). The Chromium host and separate editor and curator browsers on Git and RDF4J
  move Online ordering in the embedded la-gram session. The curator sees the old and new Payments
  names and both SVG placements in the same frame before publishing. The published TriG matches
  the reviewed candidate. Coverage includes a historical target, contact filtering, a removed
  catalog, a restricted target and superseded preview loads.
  Typecheck, build, 140 unit tests, 30 Chromium host checks, both bearer backends, both hosted
  OIDC backends, 57 interoperability checks with la-gram and Studio, and mock freshness passed.
  A separate Chromium run on the synthetic Shop model with 160,000 extra statements verified the
  original and moved SVG positions. Opening Review, expanding the diagram and fitting both panes
  took 3.5 seconds on the development machine in that run.
- [x] Independently verified the managed-OIDC staging Shop diagram review on the released Workspace
  (2026-12-10). An editor submitted a diagram move and a different curator published it. The main
  branch advanced from the seed to the exact candidate (SHA-256 `6adeb308…3bfd5fbed`). The
  side-by-side Review UI was qualified separately on disposable backends.

- [x] Open a complete branch snapshot from the editing API with exact RDF and bundled asset verification
  (Req 2.3, WD-63). `npm run test:platform` exercises real Git and RDF4J NativeStore under the same-origin
  host CSP. Both use pinned assets `5bfcc619375bf871a1c9c29c2a6e0181b34d359b76dc91cc669af3bc1d4a2062`.
- [x] Submit a workspace edit, inspect the candidate with a separate curator, publish, and refresh. The
  browser run checks byte-identical RDF, an immutable historical view and the independent branch.
  A stale proposal returns `409 head_changed` and keeps the editor's draft (Req 9.4–9.5, 9.8).
- [x] Typecheck, build, 103 unit tests, 29 local host checks, and mock freshness pass. The local
  `test:interop` suite passes against an isolated la-gram `b85289f` web build using the exact
  workspace kernel `0.1.6` archive. The current la-gram checkout's web build carries a different
  pin in 11 assets. The asset equality assertion now reports the mismatched path without dumping
  its bytes. The strict platform docs build also passes.
- [x] 2026-12-06, on kernel `0.1.8` with la-gram's packages from npm: `npm run test:platform` passes on Git and
  RDF4J with la-gram-git `0.1.2` from npm and the same pinned assets `5bfcc619…`. 106 unit tests, 29 host
  checks, mock freshness and 56 `test:interop` checks against la-gram's released web build `0.6.0` pass.
- [x] 2026-12-07, `make qualify-workspace-oidc WORKSPACE_CHECKOUT=../linked-archi-workspace` passes on Git
  and RDF4J (Req 1.3, 2.3, 9.4–9.5, 16.2, WD-64). Chromium opens through OIDC on the served host, checks
  viewer, editor and curator controls, rejects a write missing CSRF, then submits, reviews, publishes
  and refreshes the exact TriG. The asset pin remains `5bfcc619…`. The stale editor retains its draft;
  a platform restart preserves the published head, seed bytes and authenticated audit attribution.
  Typecheck, build, 114 unit tests, 29 host checks and the bearer `test:platform` on both stores pass.
  The 57-check released browser interoperability suite also passes with la-gram 0.6.0 and Studio 0.2.0.
- [x] 2026-12-08, the signed-in Workspace opens read-only graph projections on Git and RDF4J (Req 2.3,
  WD-65). `verify-hosted-oidc.mjs` proves exact filtered quads and digest, fact-sheet RDF, missing diagram
  geometry, suppressed draft and full export controls, and an unchanged scope after publication and
  refresh. It also checks refusal when the grant excludes the model graph and continued scoped TriG
  access. `platform-session.test.ts`, `editor-session.test.ts` and `session-lifecycle.test.ts` cover
  invalid projections, read-only model guards, access loss on refresh and stale-draft feedback.
  Typecheck, build, 129 unit tests, 29 host checks, 57 released browser interoperability checks and
  the bearer `test:platform` on both stores pass. The mock fixture freshness check also passes.
- [x] 2026-12-08, `make qualify-workspace-oidc WORKSPACE_CHECKOUT=../linked-archi-workspace` verifies hosted
  conflict resolution on Git and RDF4J (Req 9.5, WD-66). The signed-in browser selects both sides of
  a same-field conflict in Review. The same signed fixture verifies catalog delete versus edit, exact
  quads and graph identities, preserved compatible changes, the pinned assets, unchanged branch heads
  during staging, separate curator publication, and rejection of stale source and target heads.
  Both parents, the exact published RDF and the resolver's and publisher's audit attribution survive
  server restart. Unsupported plans remain in Review with instructions to edit a branch and preview again.
  Typecheck, build, 131 unit tests, 29 CSP host checks, 57 interoperability checks against the
  released la-gram and Studio builds, the bearer `test:platform` on both stores, and mock freshness pass.
- [x] 2026-12-11, a version pinned to an extension the platform stores opens (Req 2.3, WD-73). The platform
  asset source reads the version's bundle through the session source, checks the index as the platform's
  model codec does, recomputes the pin and hands the extension's documents to the kernel, each against its
  SHA-256. Everything else comes from the page's bundled set. `tests/platform-assets.test.ts` covers the
  bundled pin, an extension pin, a pin that does not match (index, identifier, bundled set, entries), each
  invalid index, each refused document and a source that names no reader; removing any of its twelve rules
  fails a test. `tests/platform-session.test.ts` covers the two requests and their credentials, a malformed
  digest, a refusal kept as lost access, and a bearer host, which names no reader.
- [x] 2026-12-11, Review names a concept of several types by its most specific type, and each field by the
  form of one of its types (Req 9.4, WD-74). Found by the hosted run below: the element has the extension's
  type beside its ArchiMate type and appeared under whichever came first, with the extension's field named
  by its IRI. `tests/review-presentation.test.ts` fails without either half of the fix.
- [x] 2026-12-11, the platform's packaged delivery run opens a model on an extension generated by the
  released engine, on Git and RDF4J (`scripts/extension-field-checks.mjs`, with `STUDIO_ENGINE`). Each
  browser reads the index and every document of the pinned bundle through its session. The fact sheet
  names the type, the group and the field as the extension does. The diagram preview and the staged
  la-gram editor draw the element with the extension's notation. A draft without the required field has a
  violation that leads back to the field; with another value it has none. The platform validates the
  submission against the extension, the curator's Review names the type, the field and both values, the
  published version keeps the pin, and a viewer's refresh shows the new value.
  `make qualify-workspace-delivery` passed with a local preview archive of the working tree
  (`0.1.1-staging.20261211.3`, SHA-256 `0fd356c3da5a7bddfb77dce1ed83dd44515c0ea46157928b8220f7a334820036`)
  and the hosted application started from the current classes. Typecheck, build, 184 unit tests, the
  30 host checks and the bearer `test:platform` on both stores pass. Deployed to staging on 2026-12-11 in
  preview `0.1.1-staging.20261211.7`; staging's model is on the bundled metamodel, so nothing there reads
  a stored bundle yet.
- [ ] Recorded (2026-12-11), not started: a hosted review lists the platform's validation findings by
  severity alone when the host hides contact details, so a reviewer reads "Info" three times and not what
  each finding says. The message is held back with the contact details (WD-42), though most messages name
  none. Seen in the pictures of the adoption run; it is older than that work.
- [ ] Qualify pinned Workspace delivery and the hosted two-client publication journey. Versioned
  metamodel asset serving is tracked with W08/F05. The signed-in proof uses host-provided bundled assets
  and a signed test issuer.
- [ ] Server-side inventory query (Req 6.8)
- [ ] History, comments, to-dos and resources (Req 7.6–7.7)
- [ ] Home: subscriptions, recent changes, drafts and reviews (Req 5.1–5.2)
- [ ] Changes from la-gram and agents shown with their origin (Req 9.7)
- [ ] F02/F03: version graph-role schema for model provenance; define trust/validation independently of server audit
- [ ] F04: workspace API edit + la-gram Git edit merge into one version; overlapping/delete-versus-edit conflicts
  block publication. Pull the published TriG in la-gram and refresh the workspace on both backends.
  Both tools reload the same version and asset pins (Req 11.8; mandatory for B).

## W06 Diagrams

- [x] Open large drafts in the staged editor and verify cancel, apply and exact undo on the reported
  ArchiMate model (Req 13.1, 13.4, WD-51). See [large-diagram verification](../../tasks/large-diagram-session/tasks.md).

- [x] Create a diagram, catalog or matrix from selected Inventory rows or named report concepts as one
  local draft edit (Req 13.3, WD-47). Load viewpoint labels and applicable view kinds from RDF.
  The selection and report tests cover exact members, qualified relationship endpoints, localized names,
  stale inputs, and exact RDF after undo and redo.
- [x] Typecheck, build, 101 unit tests and 22 strict-CSP host checks pass. The host checks keyboard open,
  Escape, immediate reopen, route heading focus, creation of one catalog and its removal by one Undo.
- [x] All 44 browser interoperability checks pass against isolated la-gram `d613842` on the same
  kernel `0.1.5` archive used for W07. A diagram seeded by Inventory shows two placed concepts and their
  connecting line in the la-gram canvas. The real ArchiMate question creates a matrix that opens in the
  modeller. The saved RDF is byte-identical on reopen. Mock freshness and strict platform docs pass.

- [x] Preview Diagram views using the packed la-gram renderer and the current kernel session (Req 13.5,
  WD-48). *verify-interoperability.mjs* compares SVG placements, figures, saved appearance, bent lines,
  drawing order and Studio-authored notation with la-gram. Viewing leaves the draft empty and the RDF
  byte-identical. *verify-host.mjs* covers switching to a catalog and keyboard scrolling under the host CSP.
- [x] Preview verification on 2026-11-28. Typecheck, build, 101 unit tests, 23 host checks and 46
  interoperability checks passed. The Vite demo drew all eight shapes, two embedded workspace instances
  drew independently, and the mock freshness check and strict platform docs build passed. A clean offline
  install resolves one kernel `0.1.5` and one N3 for the workspace and canvas package.
- [x] Pan, zoom, Fit and actual size use the same viewport script as the published rdf2docs viewer (WD-49,
  Req 13.5 and 15.1). *verify-host.mjs* qualifies toolbar and keyboard actions, pointer dragging, switching
  to a catalog and back, and two independent drawings under strict CSP.
- [x] Open the selected Diagram, Catalog or Matrix in the L02 workbench with the complete current draft and exact
  loaded assets (Req 13.1, WD-51). The browser opens an unsaved workspace rename, a declared manifest IRI and
  a Studio-authored subtype with its notation.
- [x] Apply the exact RDF as one draft edit (Req 13.4). Verify native diagram Undo/Redo, Cancel after a real
  drag, and workspace Undo/Redo after Apply. Catalog removal and matrix addition use the native workbench and
  update the workspace view. A session without changes adds no history. The session-store check refuses an
  expired revision and keeps its staged work available.
- [x] Save the workspace draft and reopen it in standalone la-gram. The save matches the session's own TriG
  download byte for byte, with the original placement IRI, updated geometry and la-gram provenance.
- [x] Verify the packaged workbench under the host CSP. The host checks keyboard entry, configuration-change
  protection, Apply with a native la-gram dialog open, Cancel and focus return. The Vite demo mounts the same
  workbench and returns to its eight-shape preview.
- [x] Verify the local W06 release candidate on 2026-11-28. Typecheck, production build, 102 unit tests,
  23 strict-CSP host checks, 49 interoperability checks, clean offline installation, mock freshness and
  strict platform docs pass. The bundled workbench and isolated standalone la-gram builds used the same
  workspace kernel archive `0.1.5`, SHA-256
  `1f25f02a1537d48be1012bae44d08a13d19f8d617d1ec13faa45c1da3a03249c`.
  The installed `@linked-archi/la-gram-session@0.1.0` archive has SHA-256
  `8314e40c967fcb0a5f84525384609cff727f6af61fe49b98ca0ebef4aef5069d`.
- [x] Align the workspace and embedded packages with la-gram `48a14e9` on 2026-11-29. The workspace
  pins the same kernel `0.1.5` archive and rebuilds the preview and staged editor from that revision.
  The browser verifies the core and ArchiMate relationship-end multiplicities in both packages and
  compares the preview with the standalone canvas. The stage still preserves the exact RDF on apply.
  See [the archive pins](../../tasks/local-lifecycle-roadmap/tasks.md#archive-alignment-on-2026-11-29).
- [x] Qualify hosted persistence after W05 supplies the versioned source (Req 13.2, 13.3). On 2026-12-10
  a diagram created from two Inventory rows and a move made in the staged editor are submitted, reviewed
  and published on Git and RDF4J, and a reader's refresh draws the new diagram where its author saw it
  (`scripts/view-creation-checks.mjs`, `scripts/review-diagram-checks.mjs`, in `npm run test:platform`
  and in the platform's `make qualify-workspace-delivery`). In the platform's
  `make qualify-hosted-two-tool` the released la-gram `0.6.0` pulls the merged version from Git and draws
  both shapes where the preview draws them. No product change was needed.
  [Evidence](../../tasks/hosted-phase-c/tasks.md)

## W07 Reports and spreadsheets

- [x] Inventory reviews CSV and single-sheet XLSX edits by existing IRI and authored scalar shape. It
  preserves blank cells and other languages, blocks new SHACL violations, and refuses an expired preview.
  Apply adds one undoable draft edit. Req 6.6, 9 and 10. See WD-46.
- [x] Workspace typecheck, build, 99 unit tests and 21 strict-CSP host checks pass. The host imports a real
  edited Excel export, reviews both rows using keyboard controls, applies them and restores them in one Undo.
  The unit tests cover both file formats, ambiguous input, SHACL violations and stale previews.
- [x] All 43 browser interoperability checks pass with la-gram `3d998d6` built in isolation on the same
  local kernel `0.1.5` archive. SHA-256
  `8472ce5fa8cb7e37035cdc37ab6450a090ef272a0cd791045957d6f2c581281c`.
  The CSV case checks exact RDF, untouched translations, attribution, change-set replay and byte-stable
  reopening in both apps. The mock projection and strict platform documentation build pass.
- [x] Package the R01 capability-map and view-contracts modules for local qualification. The Portal
  installs the same two archives as the workspace, builds, passes 54 unit tests and passes its browser
  workflow, including the three map layouts and the packaged stylesheet.
- [x] Show a capability map for the chosen metamodel's authored capability question (Req 12.7, WD-52).
  The host check covers the empty shop result, hierarchy and collapse, French RDF labels, linked table,
  and keyboard navigation to the supporting element's fact sheet. The interoperability check reads a
  draft rename in the map, invalidates the answer on Undo, and saves the same TriG la-gram opened.
  Both declared ArchiMate 4.0 and 3.2 supply their own query.
- [x] Verify W07 on 2026-11-28. Typecheck, production build, 102 unit tests, 24 strict-CSP host checks and
  50 interoperability checks pass. A clean offline install resolves both renderer archives and the
  Vite demo displays the map at desktop and narrow widths. The mock projection and strict platform docs
  pass. See the [package pins and qualification](../../tasks/local-capability-report/tasks.md).
- [x] Show the authored application dependency matrix (Req 12.8, WD-53). The host checks the empty
  result, French RDF labels, narrow scrolling and keyboard navigation. In each ArchiMate version the
  browser handoff verifies the forward cell with a direct flow and two services, the empty reverse
  cell, and the linked table and CSV. It covers qualified labels for questions from two loaded
  metamodels, a draft rename and Undo, and byte-identical TriG through la-gram.
- [x] Verify the W07 matrix on 2026-11-28. Typecheck, build, 102 unit tests, 25 strict-CSP host checks and
  51 interoperability checks pass. The Vite demo, refreshed mock projection and strict platform docs
  pass. See [the matrix checks and kernel pin](../../tasks/local-dependency-matrix/tasks.md).
- [x] Show the draft's data quality report (Req 12.9, WD-54). The shared renderer displays the loaded
  SHACL results with severity counts, named-resource IRIs and links to fact-sheet validation. The strict
  host verifies the filter, contact privacy in the table and CSV, and the unavailable state. Both
  ArchiMate versions match the la-gram findings and preserve the TriG on save. Undo invalidates
  the findings, and an empty diagram with a valid viewpoint exercises the clean state.
- [x] Verify W07 data quality on 2026-11-28. A fresh offline install passes typecheck, production build,
  102 unit tests, 26 strict-CSP host checks and 52 interoperability checks on the shared kernel archive.
  The Portal passes 54 unit tests and its browser suite on the same report renderer. The dev demo,
  mock projection check and strict platform docs build pass. See [the verification and pins](../../tasks/local-data-quality-report/tasks.md).
- [x] Show the authored interface flow answer (Req 12.10, WD-55). Both editions use the existing
  report renderer for directed flows and read the same raw rows as la-gram. Browser checks cover
  parallel identities and reversal, French RDF labels, keyboard navigation, CSV, draft invalidation,
  empty and capped results, and byte-identical TriG.
- [x] Verify W07 interface flow on 2026-11-29. Typecheck, production build, 102 unit tests, 26 host checks
  and 53 interoperability checks pass on a fresh offline install. Both question sets pass RDF4J and SHACL.
  The Vite demo, mock projection and strict platform docs pass. See [the checks and asset pins](../../tasks/local-interface-flow/tasks.md).
- [x] Show the local lifecycle roadmap (Req 12.11, WD-56). The bundled demo has no dated phase fields.
  A Studio extension offers the report and shows its empty state before dates are recorded. The browser
  checks two elements on one scale, recorded offsets, one-sided and reversed phases, raw table and CSV,
  fact-sheet links, edits, Undo and byte-identical TriG in la-gram.
- [x] Verify W07 lifecycle roadmap on 2026-11-29 after kernel alignment. Typecheck, production build,
  102 unit tests, 26 strict-CSP host checks and 54 interoperability checks pass from a fresh offline
  install. The dev demo, mock freshness check and strict platform docs pass.
  See [the archive pins and verification](../../tasks/local-lifecycle-roadmap/tasks.md).
- [x] Show the local portfolio (Req 12.12, WD-57). Compare two numeric SHACL fields applicable to a
  common element type using their authored labels. The browser checks Studio-authored axes, compatible
  choices, empty states, coincident points, the linked table and CSV, edits and Undo, and byte-identical
  reopening in la-gram on the shared kernel archive.
- [x] Verify W07 portfolio on 2026-11-29. Typecheck, production build, 102 unit tests, 26 strict-CSP
  host checks and 55 interoperability checks pass from a fresh offline install. The dev demo, mock
  freshness check and strict platform docs pass. See [the browser evidence and archive pin](../../tasks/local-portfolio-report/tasks.md).
- [x] Qualify all six private R01 renderer packages on 2026-11-29. The Portal builds and passes its
  browser workflow on the installed archives, including graph styling and SVG and PNG export.
  The static explorer passes the portable RDF graph workflow. The three workspace renderer pins
  rebuild byte for byte. Workspace typecheck, build, 102 unit tests and 26 host checks pass.
  See [the installed release candidates and checks](../../tasks/local-renderer-packages/tasks.md).
- [x] Save and reopen private report definitions (Req 12.13, WD-58). The strict host checks binding
  restoration on a new RDF version, duplicate names, isolation, stale references and removal. It also
  restores the capability table setting and the redacted Data quality report. The Studio-authored
  roadmap and portfolio cases restore settings and preserve byte-identical RDF through la-gram.
  See [the saved reports browser evidence](../../tasks/local-saved-reports/tasks.md).
- [x] Verify local definitions on 2026-11-29. A fresh offline install passes typecheck, production build,
  102 unit tests, 27 strict-CSP host checks and 55 interoperability checks. The standalone demo, an
  existing-format inventory record, mock freshness and strict platform docs pass.
- [x] Share report definitions with the members of a hosted model (Req 12.15, WD-72; 2026-12-11). Reports
  lists the model's shared definitions under the private ones. **Share report** adds a selected private
  definition under its name, **Open shared report** restores one under the rule of a private definition,
  and **Remove shared report** removes one in two steps for its author or for a member who manages the
  list. A record of a kind or with a setting this version does not read is listed and not opened.
  *shared-reports.test* (the strict reader of a record and of the platform's list, the refusals, who
  removes), *platform-session.test* (the requests with the list revision and the CSRF header, the echo of
  what was shared, no list under a host limit, a bearer host or a graph scope), *session-lifecycle.test*
  (a change repeated once against a list changed elsewhere, each refusal with the list and the access read
  again, a change still in flight when another version opens), *shared-reports-panel.test* (both regions on
  the real store: opening, the two-step removal, sharing and its refusals, and that reading the access
  with the list starts no second read). The steps on the screens are `scripts/shared-report-checks.mjs`.
- [x] Verify shared definitions on 2026-12-11. Typecheck, build and 176 unit tests pass. The platform's
  packaged delivery run takes the steps on Git and RDF4J with a local preview archive of this tree
  (`0.1.1-staging.20261211.1`, built before the last comment edits): an editor shares "Which elements
  appear in no view?", a viewer on the published version opens and runs it with no rows and is offered
  neither sharing nor removal, a curator removes it, and the viewer's list is empty after a reload.
  Deployed to staging on 2026-12-11 in preview `0.1.1-staging.20261211.7`, with the platform's routes for
  the list. [Task](../../tasks/hosted-phase-c/tasks.md).
- [ ] Recorded 2026-12-11, not started: a shared definition is tied to the digest of the asset set it was
  made with, as a private one is. After a model adopts another asset set, earlier definitions open only on
  versions pinned to the earlier set. To decide with hosted metamodel authoring.
- [x] Qualify the bundled interface-flow questions on the shared `2001d3a8…` kernel archive.
  Both apps run the installed ArchiMate 4.0 and 3.2 assets and return matching directed bindings.
- [x] Qualify the R01 packages installed from the registry after release approval. 2026-12-06: the view
  contracts, capability map, report view and diagram viewport from npm; 109 unit tests, 29 host checks and 56
  interoperability checks pass. *view-packages.test*
- [x] Local result tables link known model resources and export CSV (Req 12.4, 12.6, WD-50). The ArchiMate
  question in *verify-interoperability.mjs* checks the download against the visible table and follows the
  Payments fact-sheet link with the keyboard. Its result still creates a matrix that opens in la-gram.
- [x] W06/W07 verification on 2026-11-28. Typecheck, build, 101 unit tests, 23 host checks and 47
  interoperability checks passed. The first concurrent unit run timed out in an existing spreadsheet test.
  All 101 passed on an isolated rerun. The development demo checks wheel zoom and Fit. The mock freshness
  check and strict platform docs build pass. After the kernel was repacked, fresh isolated installs passed
  the build and all three workspace suites again. Browser interoperability uses la-gram `ea1a928`
  built with the same kernel `0.1.5` archive, SHA-256
  `04dc594b26332ae57eaface173891873c346d6ea8c44cbd4f4ea1258e128e1d1`.
- [x] Download local report images through R01 (Req 12.14, WD-59). The strict host and interoperability
  suites qualify SVG and PNG for all six report types and preserve the current data, privacy and plot
  geometry. The workspace and Portal consume the same report-view `0.1.1` candidate.
  [Archive and browser evidence](../../tasks/local-report-images/tasks.md)
- [x] Publish reviewed import change sets through W05 (Req 6.6, 9.4). On 2026-12-10 a CSV import of two
  names is previewed in Inventory, submitted, shown in Review value by value and published on Git and
  RDF4J (`scripts/spreadsheet-import-checks.mjs`, in the same two runs).
- [x] Run reports on the version a hosted session has open (Req 12.2, 12.13). A reader's questions answer
  from the seed while the head has moved, and its private definition answers from the published version
  after the refresh (`scripts/report-version-checks.mjs`, in the same two runs).
  [Evidence](../../tasks/hosted-phase-c/tasks.md)
- [ ] Shared report definitions and versioned runs through the platform catalog and W05 (Req 12.2).
  To decide: [where shared definitions are kept](../../tasks/hosted-phase-c/design.md#shared-report-definitions).

## W08 Administration

- [x] Show each declared metamodel's version and status and the loaded documents and their digests.
  The strict host checks the real ArchiMate demo. The missing-manifest case keeps its IRI visible (Req 14.1, WD-60).
- [x] Verify a locally authored Studio subtype and required SHACL field. Both tools load the pinned
  base and the Studio browser's exported documents by IRI. Validation agrees and each tool reopens
  the other's edit byte for byte (A2–A4, Req 14).
- [x] Workspace typecheck, build, 102 unit tests, 28 strict-CSP host checks and 56 browser interoperability
  checks pass. See the [local Phase C evidence](../../tasks/phase-c-administration/tasks.md).
- [x] Administration lists the metamodel sets a hosted workspace published and publishes a generated one
  (Req 14.5, WD-75, 2026-12-11). The kernel's index of uploaded files names each document and the
  metamodels the files declare; the section shows the address of the set and of each document and what
  stands in the way, and sends the files as they are once the administrator has confirmed that anyone may
  read them. The platform's answers are checked, and the stored set has to be the one sent. *metamodel-sets.test*
  (the reader on a generated set, each problem, the limits, the list and refusal readers),
  *metamodel-sets-panel.test* (the list and its mark, the draft, the confirmation, each outcome, the
  section in Administration) and *platform-session.test* (the requests, the CSRF header, the stored set
  compared with what was sent, no sets under a host's access limit). Thirteen changes that each remove one
  of these behaviours make a test fail.
- [x] The packaged delivery run publishes a set from Administration on a hosted platform
  (`scripts/metamodel-set-checks.mjs`, loaded by the platform's `make qualify-workspace-delivery` with
  `STUDIO_ENGINE`): files without a manifest are told and not offered; a set without its shapes is sent and
  the platform's reason is shown; the complete set is published after the confirmation; the same files
  answer the stored set; other documents for the address are refused. A build that offers **Publish**
  without the confirmation fails the run. Evidence in the [task](../../tasks/hosted-phase-c/tasks.md).
- [x] An account the platform lets adopt puts the open model on a published set (Req 14.6, WD-76,
  2026-12-11). **Adopt** in Administration opens a draft of the branch's current version on the set, read
  through the session and checked against the set's pin, with the set's metamodels declared as the
  draft's first change. Review changes says that the draft adopts the set; the change set names it; a
  review of an adoption says what publishing it does. The draft ends with the version that replaces it,
  after a discard, a ready submission or a direct publication, and stays when that version does not open
  or the draft was edited meanwhile. *editor-session.test* (the declaration: once, by the kernel's
  statement, outside the history, nothing for a set that does not load or for a projection),
  *platform-session.test* (the right, the offer, the reader's routes and pin, the change set with and
  without the set, a review's set), *session-lifecycle.test* (the draft on a real editor over a generated
  set: discard, recovery, submission held back and ready, direct publication and its refusal, each
  refusal of the set), *metamodel-sets-panel.test* (the column, **Adopt** and when it waits, the mark, each
  outcome) and *review-adoption.test* (the two notices, named and unnamed, and no list request for a plain
  review). Sixty-six changes that each remove one of these rules make a named test fail.
- [x] The packaged delivery run puts a model of each store on the published set and then uses it
  (2026-12-11; `scripts/metamodel-set-checks.mjs` and `scripts/extension-field-checks.mjs`, loaded by the
  platform's `make qualify-workspace-delivery` with `STUDIO_ENGINE`). An administrator adopts the set on a
  model that is on the bundled metamodel, submits the draft, and a curator publishes it: both then have
  the version open on the set. Inventory offers the set's type under the set's name; an element of it has
  a violation until it has the field the set requires; the curator's review names the type and the field
  as the set does; the version published from it keeps the pin, and a viewer sees the element as the set
  describes it. Evidence in the [task](../../tasks/hosted-phase-c/tasks.md).
- [x] The set in both tools (2026-12-11; the platform's `make qualify-hosted-two-tool` with `STUDIO_ENGINE`,
  which loads `scripts/metamodel-set-checks.mjs` and `scripts/extension-field-checks.mjs`). On Git and
  RDF4J, after the merge of that run, an administrator publishes the set and puts the model on it, and Git
  is delivered that version. The released la-gram reads the set's documents at their addresses and writes
  the delivered file byte for byte. The workspace then adds an element of the set's type with its required
  field; la-gram shows the field under the set's name with that value, changes it and saves to Git; the
  workspace's Git panel submits the commit; Review names the field as the set does, and the published
  version is la-gram's file on the same pin. A viewer's workspace shows la-gram's value after a refresh.
  This is the last line of the Phase C exit on a hosted model. Evidence in the
  [task](../../tasks/hosted-phase-c/tasks.md).
- [x] Fixed with it (2026-12-11), each with a test that fails without the fix. A kept draft was recovered
  over the state the session had added to the editor since it opened (*editor-session.test*). Members and
  the sets list stayed blank after the open model changed, by a branch, a newer version or a draft: both
  sections now read their lists for each model the session opens (*metamodel-sets-panel.test*).
- [ ] Qualify hosted administration of extensions, tag groups and roles, and reload the versioned assets
  in both tools (W05/F05, Req 14.2–14.3). Started on 2026-12-10 as part 3 of
  [hosted Phase C](../../tasks/hosted-phase-c/tasks.md). A hosted model on a stored extension opens and is
  edited since 2026-12-11 (W05, WD-73); a generated set is published from Administration and answered by
  IRI, and a model is put on a published set by a reviewed change, since the same day. The released la-gram
  loads a published set by IRI, and both tools work on a field of it, in the two-tool run of that day.
  Open: a later set for a model that has one, and the authoring screens. `la-gram-git` does not load a
  published set yet: to agree with la-gram ([task](../../tasks/hosted-phase-c/tasks.md)). Deployed to
  staging on 2026-12-11 in preview `0.1.1-staging.20261211.7`, with sets off: the platform there has no
  public origin, so Metamodel sets lists none and offers neither publishing nor adoption.

## W09 Live collaboration

- [ ] F06 room authorization and one shared draft through both applications (Req 11.9)
- [ ] Reconnect/replay, convergence, undo ownership and revocation checks
- [ ] Review/publish one version and retain proposal actor/origin (Req 9.7)

---

## Known limitations

- **E1/A remains open** for W03 scroll qualification. The local interoperability matrix and the
  registry consumer checks pass on the shared kernel `0.1.8`.
- **Preferred RDF interchange is Turtle or TriG.** Editable files can use the Linked.Archi graph partitions.
  Unsupported named contexts and formats that cannot represent the existing triple terms receive a refusal.
- **Staged editing** uses a same-origin la-gram bundle. The session's native history lasts while the editor is
  open. Applying a change adds one workspace undo entry for every view kind.
- **Shared versions and live drafts** are tracked under W05 and W09. The local editor exchanges RDF files.
- **Metamodel sets are published from exported files.** Authoring an extension in Administration is open
  (W08). An address of a set holds one set.
- **A model takes one metamodel set, once.** A model on a set is offered no other set and no way back to
  the bundled metamodel. **Adopt** is in Administration, which opens for administrators, though the
  platform lets any account adopt that drafts and writes the whole model. Until an adoption is published, a
  reviewer sees terms of the set by their addresses. A kept draft of an adoption is offered for recovery
  only after the same set is adopted again on the same version.
- **Vue hosts can use the plugin.** The standalone element bundle brings its own Vue for hosts without a build step.
- **Text is English only** (WD-10).

## Queued next

- [x] A second mock pass for Home, Reports and Diagrams (2026-11-20).
- [ ] Recorded (2026-11-20), not started: a third mock pass, after review: the remaining fact-sheet tabs
  (Subscriptions, History, Graph), Administration, and the host test page.

## Accessibility backlog

- [ ] Confirm spoken feedback in Chrome with macOS VoiceOver (Req 15.1). The owner moved this check after
  Phase A on 2026-11-27. The earlier test session's `AXIsProcessTrusted()` returned false. Serve the built
  workspace with `npm run serve:host` and open `http://127.0.0.1:5186/dist-site/#/inventory`. In Jump to,
  check the dialog title, search focus, no-match and result announcements, fact-sheet heading and Escape
  focus return. In Inventory, check the grid name, column headings, row positions, and checked and mixed
  selection states, including navigation beyond the initial row window on the large fixture.
  [VoiceOver table navigation](https://support.apple.com/en-mide/guide/voiceover/vo27958/10/mac/27).

## Change log

- **2026-12-11. A published metamodel set in both tools, qualified (W08).** No change to what the
  workspace does. The platform's hosted two-tool run now ends on a published set, on Git and RDF4J: the
  released la-gram reads the set's documents at their addresses and writes the delivered file byte for
  byte, the workspace adds an element with the field the set requires, la-gram changes the value through
  Git, the workspace submits the commit, and Review names the field as the set does. The published version
  is la-gram's file on the same pin.

- **2026-12-11. A model takes a published metamodel set (W08, WD-76, Req 14.6).** Beside each set in
  Administration, **Adopt** opens a draft of the open model on that set, for an account the platform lets
  adopt, on a model that is on the bundled metamodel. The draft declares the set's metamodels and is
  submitted under Review changes like any draft; the review says that the change puts the model on the
  set, and the model is on it once the change is published. Discarding the draft ends the adoption. Two
  defects found on the way are fixed: a kept draft is recovered without the session's later state, and
  Members and Metamodel sets read their lists again for each model the session opens.

- **2026-12-11. Metamodel sets in Administration (W08, WD-75, Req 14.5).** On a hosted platform that keeps
  metamodel sets, Administration lists the sets the workspace published, with a mark on the one the open
  version uses. An administrator publishes the Turtle files of a generated set: the section shows the
  metamodels the files declare, the address of the set and of each document, and what stands in the way,
  and sends the files after the administrator confirms that anyone may read the documents. The platform's
  reason for a refusal is shown. Publishing a set changes no model.

- **2026-12-11. A hosted model on a stored extension (W05, WD-73, WD-74, Req 2.3, 9.4).** A version pinned
  to an extension of the metamodel that the platform stores opens in the hosted workspace. The extension's
  documents are read for that version through the session and checked against the version's pin. The fact
  sheet, forms, validation, diagrams, the staged la-gram editor and Review use the extension as they do
  with local files. Review names an element of several types by its most specific type, as the inventory
  does, and names each field by the form of one of its types.

- **2026-12-11. Shared report definitions on a hosted model (W07, WD-72, Req 12.15).** The members who
  read a whole model share report definitions for it. Reports lists them under the private ones; an
  editor shares a saved definition with **Share report**, any of those members opens it, and its author or
  a curator removes it. The platform keeps the list and decides each request.

- **2026-12-10. Hosted diagrams, import and reports qualified (W06, W07).** No change to what the
  workspace does: a hosted session edits the same draft a local file gets. The platform suite and the
  platform's hosted runs now publish a diagram made from Inventory rows and a reviewed CSV import through
  review on Git and RDF4J, la-gram draws that diagram as the preview does, and reports answer from the
  version a session has open.

- **2026-12-10. Invitations by e-mail address (W05, WD-71, Req 14.4).** An administrator invites an
  address with a role and access per model, copies the link to send, and revokes a pending invitation.
  Members are shown by their verified address and last sign-in. The invitee accepts on the platform's
  own page after signing in with the invited address.

- **2026-12-10. Members and access follows the account's current access (W05, WD-69).** An account
  made administrator, or relieved of it, while its workspace is open gains or loses the section at the
  next read of its access, without reloading the page.

- **2026-12-10. Branch and Git controls; access per model (W05, WD-70, WD-69).** A member starts a
  branch from the bar. Review shows a bound model's Git branches and offers *Publish to Git* and
  *Submit Git changes for review*, so a round trip through a modeller needs no request made by hand.
  Members and access offers one access choice per model in place of a table of graphs.

- **2026-12-10. Select branch reviews and configure optional publication (W05, WD-68).** The Review
  screen lists open and previous reviews. Curators can reopen a published diagram and compare the two
  saved drawings. Administration exposes the workspace review policy. Optional review gives editors a
  choice between saving their own validated draft to the branch and submitting it to a curator.

- **2026-12-10. Review model edits and compare views (W04/W05, WD-67).** Show named field values,
  relationship endpoints and diagram edits using the shared kernel. Open the reviewed view versions
  side by side with their pinned notation. Preserve each hosted statement’s graph in the RDF disclosure.

- **2026-12-09. Workspace 0.1.0 published.** The registry archive matches the tagged CI build and
  passed Platform's pinned delivery and two-tool browser checks on Git and RDF4J.
  [Release evidence](../../tasks/workspace-npm-release/tasks.md#2026-12-09)

- **2026-12-08. Workspace npm release workflow.** Version tags run the Workspace checks and package
  the tested build. The `npm` environment approves staging through trusted publishing. A maintainer
  verifies the archive and approves publication on npm. [Release task](../../tasks/workspace-npm-release/tasks.md)

- **2026-12-08. Hosted merge choices (W05, WD-66).** In Review, an editor chooses the target or source
  for each supported conflict group. The server validates a new candidate under the pinned metamodel.
  The publication policy checks the new review and a change to either head requires a fresh preview.

- **2026-12-08. Read-only graph scopes (W05, WD-65).** Open an authorized graph subset with its pinned
  metamodel. Keep permitted facts visible and identify withheld diagram geometry. Refresh can narrow the
  display and clears a previous view when its scope can no longer be opened. Background validation
  preserves stale-draft feedback.

- **2026-12-07. Hosted Workspace sign-in (W05, WD-64).** The platform source can use the OIDC session
  and fresh CSRF values. The server supplies model action flags, and an observed account change prevents
  use of the open source. Chromium qualification passes on Git and RDF4J with separate editor and curator
  sessions and exact published RDF.

- **2026-12-06. GitHub migration preparation.** Ported the install, build, unit and host checks to GitHub
  Actions and documented the published inputs for interoperability from a standalone checkout. Qualified
  both local editing backends and the released la-gram and Studio browser builds.

- **2026-12-06. Plan after registry qualification.** Recorded the current npm baseline and GitHub
  migration scope. F04 outbound Git publication is the next editing increment, with W05/F05
  hosted work and machine-measured W03 scroll qualification still open.

- **2026-12-06. The view packages and the diagram viewport from npm (PD-15, WD-49, WD-52).**
  `@linked.archi/view-contracts` 0.1.0, `capability-map` 0.1.0, `report-view` 0.1.1 and `diagram-viewport` 0.1.0
  installed from npm by exact version, and `vendor/` gone. The first three are the archives it held byte for byte;
  the viewport has the same script and types, with its own NOTICE and a manifest naming its repository. A pin test
  keeps every Linked.Archi package an exact registry version, with one copy of the view contracts. 109 unit tests,
  29 host checks, mock freshness, 56 interoperability checks with la-gram 0.6.0 and the platform check on Git and
  RDF4J pass. *view-packages.test*

- **2026-12-06. la-gram's packages from npm (PD-19, LP-1–LP-4).** `@linked.archi/la-gram-canvas` and
  `@linked.archi/la-gram-session` 0.6.0 (`sha512-n7tJc2Ho…`, `sha512-Bkcz38sK…`), released with la-gram 0.6.0, and
  `@linked.archi/kernel` 0.1.8 (`sha512-0rNwdCEX…`), the version both name as their peer, installed from npm by
  exact version; their archives left `vendor/`. A pin test keeps the three exact registry versions and the kernel
  the packages' peer. The mock asset digests follow the kernel's assets, and the host and interoperability checks
  the capability question's new spelling. *la-gram-packages.test*

- **2026-12-05. Platform source (W05, Req 2.3 and 9.4–9.8, WD-63).** Added pinned branch opening and
  graph-aware proposals in the workspace, curator review, and reload on Git and RDF4J. Historical
  versions stay read-only and stale submission preserves the draft.

- **2026-12-04. Workspace package alignment on kernel 0.1.6.** Rebased the dotted workspace and
  viewport names onto the matched kernel and editor bundles and refreshed the mock asset digests.

- **2026-12-01. Kernel and npm scope alignment.** The workspace, embedded modeller and Studio use
  the same kernel `0.1.5` archive. The workspace and its local diagram packages now use the
  `@linked.archi` scope. The release task records the nine public archives and consumer checks.

- **2026-11-30. Inventory filter workflow (W03, Req 6.11, WD-62).** One picker searches types,
  relationship targets and authored fields. Chips reopen their conditions. Anchored panels keep
  rows in view, and narrow layouts collapse the facet rail. The grid uses authored type glyphs
  and compact identities. The large ArchiMate model qualifies keyboard selection from 1,411 targets.

- **2026-11-30. Large-diagram editing sessions (W06, Req 13.1, WD-51).** Installed an observable
  batch fix in the pinned kernel and rebuilt la-gram's staged editor on that archive. The browser
  regression preserves a 160,000-statement addition, and a 527,724-quad ArchiMate draft opens for
  editing. Cancel and Undo each restore the pre-edit export byte for byte.

- **2026-11-30. Inventory filter controls (W03, Req 6.10, WD-61).** The rail opens searchable
  SHACL property conditions. Active filters above the grid can be removed or cleared. Private
  views save the new conditions. Typecheck, build, 103 unit tests, 29 host checks and 56 pinned
  interoperability checks pass.

- **2026-11-29** — Aligned the workspace and shared release candidates on the `@linked.archi` npm
  scope and qualified local installs and browser interoperability.

- **2026-11-29. Public npm release candidates.** The Studio and renderer pack commands prepare public
  manifests. The archives pass publication dry runs. Published-package verification is open.

- **2026-11-29. Phase C release review.** The workspace uses the same kernel archive as la-gram
  and Studio. The staged workbench is rebuilt on it and the browser cases pass. Registry
  qualification is open.

- **2026-11-29. Local Phase C Administration and Studio handoff (W08, Req 14, WD-60).** The workspace
  lists declared versions and asset load status. Both tools edit and validate the field from a Studio
  browser export against the same pinned RDF assets.

- **2026-11-29. Inventory benchmark on the expanded shop fixture (Req 6.8).** The 10,000 elements
  include Shop server and Hosting. The benchmark derives the facet and diagram counts from RDF.
  Opening and filtering pass their targets. First-wheel scroll qualification stays open.

- **2026-11-29. Local report SVG and PNG downloads (Req 12.14, WD-59).** The report renderer exports
  the current map, table or plot with the model and version context. PNG uses the same SVG.

- **2026-11-29. Shared shop deployment fixture.** The apps use the repacked `0.1.5` kernel.
  The demo adds Shop server and Hosting. The Validation checks and both projections use the
  three informational findings from the bundled technology principle shapes.

- **2026-11-29. Private report definitions (Req 12.13, WD-58).** Reports saves question bindings
  and display settings, validation severity, roadmap mode and portfolio axes by source and model.
  Opening checks the asset pin and uses the current RDF draft.

- **2026-11-29. Local R01 renderer qualification.** The private graph core, engine and Vue view
  build as installable archives. The Portal and static explorer run on installed graph packages.
  The same build reproduces the workspace's report renderer, capability map and view contracts.

- **2026-11-29. Local portfolio report (Req 12.12, WD-57).** Reports plots two numeric properties
  applicable to a common element type. The loaded SHACL profile supplies the axes. The current
  draft supplies the values in the plot, linked table and CSV.

- **2026-11-29. Shared kernel alignment and local lifecycle roadmap (Req 12.11, WD-56).** Pin la-gram's
  current kernel build and rebuild the preview and staged editor. Reports plots the applicable phase
  dates from the current model and keeps the recorded RDF dates and identities in the table and CSV.

- **2026-11-29. Local interface flow report (Req 12.10, WD-55).** An authored question opens a
  directed flow view. Local endpoints link to fact sheets and the original bindings remain available
  as a table or CSV. ArchiMate 4.0 and 3.2 have qualified question files for the shared asset update.

- **2026-11-28. Local data quality report (Req 12.9, WD-54).** Reports uses the draft's SHACL findings
  with severity counts, links to fact-sheet validation and a matching CSV. The workspace and Portal use the
  same private section renderer. The mock displays the findings from the pinned shop RDF.

- **2026-11-28. Local application dependency matrix (Req 12.8, WD-53).** Reports show providers on
  rows and consumers on columns from the authored dependency answer. Cells show each path and link
  intermediary services to their fact sheets. The same answer feeds the linked table and CSV.

- **2026-11-28. Local capability report (Req 12.7, WD-52).** Reports can show the loaded capability
  question as a map and a linked table. The platform packages supply the hierarchy renderer and shared
  stylesheet. Cards link the current RDF draft's capabilities and supporting elements to fact sheets.

- **2026-11-28. Staged view editing (Req 13.1, 13.4, WD-51).** **Edit in la-gram** opens the current workspace
  draft inside the native workbench. **Apply & close** adds one workspace edit. **Save RDF** writes the
  draft to a file. **Cancel** returns to the existing draft.

- **2026-11-28. Diagram navigation and local report downloads (WD-49, WD-50).** The workspace uses the
  rdf2docs viewport for read-only diagrams. Local question tables link model references and download as CSV.

- **2026-11-28. Preview saved diagrams (Req 13.5, WD-48).** The Diagrams screen draws the active view using
  la-gram's canvas package on the workspace session. Its SVG reflects the chosen metamodel and saved appearance.

- **2026-11-28. Views from Inventory and Reports (Req 13.3, WD-47).** Create a diagram, catalog or matrix
  in one draft edit and open its IRI in Diagrams. la-gram reopens the saved placements and memberships.

- **2026-11-28. Reviewed local spreadsheet import (Req 6.6, WD-46).** Import CSV and Excel edits through the
  Inventory toolbar. Review the proposed RDF values and shape findings before applying one undoable draft
  edit. The Excel host test and the la-gram RDF handoff pass.

- **2026-11-27. Shared kernel 0.1.5 and W03 qualification.** The lockfile installs the same packed kernel as
  la-gram. Clean builds pass the 42 browser interoperability cases. Keyboard-only inventory editing passes.
  The 10,000-element benchmark measures 59 rAF/s in both runs.

- **2026-11-27. Source detail empty states (Req 7.2, WD-45).** The fact sheet offers Comments, To-dos, Resources
  and History in mock order. The strict host verifies the source availability messages and navigation.
  Native spoken feedback for Inventory and Jump to moves to the accessibility backlog by owner decision.

- **2026-11-26. Inline SHACL editing in the inventory (Req 6.4, 9.2, 15.1).** The grid reuses the fact-sheet
  editor and applies its values to the cell's RDF subject. The strict host and Studio-generated browser case
  cover editing, undo and the RDF saved for la-gram.
- **2026-11-26. Inventory relation filters and drawing-order preservation (Req 6.1, 6.9, 11).** The facet rail
  filters outgoing asserted relationships by target element or class from the loaded RDF (WD-25). The host
  qualifies current findings and filter combinations. Both tools pass the drawing-order handoff on `0.1.5-k02b.1`.
- **2026-11-25. `npm run dev` showed an empty page.** `vite.site.config.ts` excluded the kernel from Vite's
  pre-bundling, so in development the CommonJS libraries it imports reached the browser unconverted.
  `rdf-validate-shacl` then failed to import `fromRdf` from `rdf-literal`, and the app never mounted.
  - **Fixed:** `optimizeDeps.include` now lists `n3`, `rdf-validate-shacl`, `rdf-literal` and `debug`. The production
    build, and so the host and interoperability checks, were never affected, which is why those checks passed.
  - **Documented:** the kernel README's *Use* table gives Vite consumers the same setting.
  - **Verified:** Chromium loaded the RDF demo from the Vite development server and opened its Documentation section.
- **2026-11-24 — local RDF implementation checked; gates remain open.** The workspace consumes the same installed
  kernel as la-gram, with an ArchiMate default fixture. Local inventory/property/relationship edits, review, exact
  undo/redo, base-and-asset-pinned recovery and complete RDF save are executable. Reports run metamodel questions;
  diagram membership and loaded assets are inspectable. These are initial fixed-screen implementations, not W06
  canvas embedding or W08 authoring. The next work retains the mocks' layouts (WD-15).
  Checks: typecheck/build; *local-source.test, element.test, stub-source.test, boundaries.test* (34 tests total);
  11 host checks; *verify-interoperability.mjs* with a real la-gram canvas edit and RDF equality both ways.
  ArchiMate 3.2 and a Studio-generated extension remain required before E1/A closes. The continuation checklist and
  full external-file inventory are in `.agents/tasks/complete-workspace/`.


- **2026-11-24. Metamodel direction clarified (PD-16 accepted, PD-17 reworded).**
  - **The metamodel is the chosen one,** exactly as in la-gram. ArchiMate 4.0 is the bundled default. The target is
    an organisation's own metamodel, made in the Metamodel Studio and used by both tools.
  - **Fixed screens, content from the metamodel** (WD-15); WD-11 reworded.
  - **Requirements:** Req 3.7–3.8 reworded, Req 3.9–3.10 added.
  - **The UI mocks** are the look-and-feel reference again, with their content to refill.
  - No code changed.
- **2026-11-24. Status review and ArchiMate interoperability plan (Req 2.2, 3.6–3.8, 7.10, 9.8, 11, 12.5, 13.4).**
  - Installed dependencies and generated the lockfile. Build/typecheck passed; 28 tests passed in four suites,
    while *boundaries.test* failed during setup. All 11 *verify-host* checks passed. No product code changed.
  - Revised `plan.md`: ArchiMate 4.0 default/3.2 compatibility, fixture/demo migration, K02a/K02b split, L01 as
    A exit dependency, F04 as B dependency, local diagrams independent of W05, explicit two-tool acceptance matrix.
  - Updated requirements/design (WD-11–WD-14), README, conventions and mock status; aligned platform editing plan
    and decisions (PD-17; proposed provenance follow-up PD-18). Recorded full evidence in
    `.agents/tasks/archimate-interoperability/`. Local Markdown links and `git diff --check` pass;
    platform documentation builds with `mkdocs build --strict`.
  - Product tickets remain open. Kernel/la-gram tests were not rerun; their existing working-tree edits retained.

- **2026-11-22. Administration on the metamodel authoring engine (platform decision PD-16, proposed).** Req 14.2 and
  14.3: Administration edits workspace-specific types and fields, tag groups, subscription roles and completeness
  weights as an extension of the loaded metamodel, with the engine; the platform stores and versions what it
  generates. `plan.md`: W08 builds on the engine and waits for the studio's A3, and A4 for fields that need S01's
  terms; F05 is now storage and serving; the `metamodel-studio` repository and the `A` tickets added. Made with the
  same change to the platform's `docs/plan.md`.
- **2026-11-20. W01 written: the shell on a stub source.** It is unverified: Node is not reachable from the
  assistant's sandbox, so nothing has been installed, built or run.
  - **Code:** `package.json` (Apache-2.0, versions as the platform's `ui/`), the three Vite builds, `<la-workspace>`
    (hand-written, open shadow root, one adopted stylesheet), the host contract (`config`, attributes, `la-*`
    events), the model-source interface version 1 and the stub source, the session store, routing in three modes with
    one URL owner per page, the top bar and empty screens, the Vue plugin as a wrapper.
  - **Checks:** the plain HTML host page with `scripts/serve.mjs` (strict CSP) and `scripts/verify-host.mjs`
    (11 browser checks), unit tests, and CI.
  - **Decisions:** WD-1 revised (the plugin wraps the element); WD-8 (one stylesheet in the shadow root), WD-9
    (memory routing by default, one URL owner) and WD-10 (a typed message catalogue) added.
  - **Requirements:** Req 1.4 gains `la-ready`, and Req 4.3 says how memory routing behaves.
  - **Docs:** `docs/embedding.md` added.
  - **Tests:** *config.test, stub-source.test, routing-owner.test, element.test, boundaries.test, verify-host.*
- **2026-11-20. Delivery order.** The UI is built complete on the real kernel and connected to the platform last
  (`plan.md`, *Delivery order*). W01 now covers the package, host contract and shell on a stub source, and no
  longer waits for K01. W02 brings in the kernel and runs the benchmark and the la-gram check first. W03 and W04
  list the kernel calls they use, for K02 to freeze. The stub source is in `design.md`.
- **2026-11-20. Second mock pass.** Added Home, Reports and Diagrams to `ui/mocks.html`, six screens in all,
  with the workspace's navigation working between them. Report names, viewpoint definitions and the model question
  come from `linked-archi-meta`, and every count comes from the example model. The draft indicator now matches the
  review (5 changes). Found that the example model has no `arch:inModel` (queued).
- **2026-11-20. Platform decisions settled.** PD-04 (Apache-2.0 everywhere), PD-06, PD-08, PD-09, PD-11 (with an
  editor role) and PD-12 accepted; PD-15 still proposed. Added `LICENSE` and `NOTICE`. See
  `.agents/tasks/settle-decisions/`.
- **2026-11-20. Repository started.** Created the README, `AGENTS.md`, `CLAUDE.md`, `.agents/` (conventions,
  requirements, design, plan, tasks), the `.kiro` links, UI mocks for the Inventory, the fact sheet and Review, and
  the review of the proposed platform decisions (`.agents/tasks/settle-decisions/`). It follows platform
  decisions PD-13 and PD-14.

# Tasks

- [x] Identify the exact renderer, Studio engine and kernel candidates and their source revisions.
- [x] Qualify the workspace and la-gram on the same kernel archive.
- [x] Select public npm and build the public candidates.
- [x] Rebuild and qualify the archives and dependent installs under the owner's `@linked.archi` scope.
- [x] Document the package owners and shared publication procedure in the repositories' maintainer guides.
- [x] Align the workspace, embedded editor and Studio with the current kernel `0.1.5` archive.
- [x] Finish the local package renames and re-run clean consumer checks.
- [x] Recheck cancel, apply and undo on the large converter model, including its DD-15 graph
  partitions. [Large-file browser evidence](../large-diagram-session/tasks.md#large-model-2026-12-01)
- [x] Approve the exact release archives and confirm publisher access to the npm scope. 2026-12-06: the owner
  published them.
- [x] Qualify clean installs from the released packages (2026-12-06, [below](#published-2026-12-06)).
- [x] Close the Phase C release gate before server implementation. Decision confirmed on 2026-12-06: closed after
  the publication, W05's server work having run on 2026-12-05. The gate's Portal build ran on the published
  bytes on 2026-12-01 ([below](#published-2026-12-06)).

The owner schedules the W03 scroll check after the server work.

The [npm release guide](../../../../linked-archi-platform/docs/npm-releases.md) lists the four
owners and describes the current release steps and the staged publishing option for later automation.
The 2026-11-30 documentation checks confirm all nine names and versions against the manifests and
archives. The eight shared packages repack byte for byte. The platform and la-gram strict docs builds
and the 11 CLI workflow checks pass.

## Published, 2026-12-06

The owner published the six renderers, the Studio engine and rdf2docs' diagram viewport from a signed-in npm
session, in the release order. Each registry copy is the reviewed archive byte for byte.

| Package under `@linked.archi` | Version | Source | SHA-256 |
| --- | --- | --- | --- |
| `view-contracts` | `0.1.0` | Platform `80f69cb` | `fb3569324afd082a6e07328615e297c4506a008b1ab9ff3f2d05dd95f7657844` |
| `graph-core` | `0.1.0` | Platform `80f69cb` | `074d1673cc32600f6775ec4416715071272f28aa46e43d7bed9e367786b5ead5` |
| `graph-engine` | `0.1.0` | Platform `80f69cb` | `47aed844ee41ce263c01d253836987fdd4a70bdac8326cd6f355d693a8ed0296` |
| `graph-view` | `0.1.0` | Platform `80f69cb` | `df1244dc1846198772963224a7ada6c86742d876679df0971475a29196efc09f` |
| `capability-map` | `0.1.0` | Platform `80f69cb` | `fb26733f7a3a1e8e0e860c4aabbf07ecafa8f6092efb40ddda81ba09aaf8e089` |
| `report-view` | `0.1.1` | Platform `80f69cb` | `6b57908b050f352400e2682feb8f94b0813ed6876635d787f8b4563c3cd1ee2f` |
| `metamodel-engine` | `0.1.0` | Studio `v0.2.0` (`43dada4`) | `c318b4201a2114ed268b8a42e1a3600605e5ef2493ada90474b40e95bba290f1` |
| `diagram-viewport` | `0.1.0` | rdf2docs `5950da3` | `b0b462b559f92e8f2f9aba96af42a09622fac314f13871fff04006dd8f46d972` |

- The six renderers are the 2026-12-01 candidates byte for byte, so that day's Portal build, browser workflow and
  static explorer checks ran on the published bytes.
- The engine's source has moved on since its candidate (`328a554f…`), and its manifest now names its repository.
  Studio's 33 kernel checks pass on the published engine, installed by name in a clean project.
- The viewport's script and types are the 2026-12-01 archive's. Its manifest names its repository and public
  npm, and it has a NOTICE of its own in place of the jar's.
- All eight install by name and version in a clean project and load.
- The workspace installs its four from npm: clean install, build, 109 unit tests, mock freshness, 29 host checks,
  56 interoperability checks with la-gram 0.6.0's web build and the platform check on Git and RDF4J pass.

## Release candidates, 2026-12-01

The kernel advances to `ae584d7`, which retains the large RDF batch fix and includes DD-15 graph
partitioning, converter-compatible folder entries and multi-file metamodel upload support.
Its archive matches the one in la-gram `9aa9386`. The workspace and Studio install those same bytes.
Build and pack with Node `26.13.1` and npm `11.20.0`.

| Package under `@linked.archi` | Version | Source | SHA-256 |
| --- | --- | --- | --- |
| `kernel` | `0.1.5` | Kernel `ae584d7` | `a2b0665e307687426cd2aa19a88562321ddb659e0383b2bcdef48c885fc93314` |
| `view-contracts` | `0.1.0` | Platform `0658d3a` | `fb3569324afd082a6e07328615e297c4506a008b1ab9ff3f2d05dd95f7657844` |
| `graph-core` | `0.1.0` | Platform `0658d3a` | `074d1673cc32600f6775ec4416715071272f28aa46e43d7bed9e367786b5ead5` |
| `graph-engine` | `0.1.0` | Platform `0658d3a` | `47aed844ee41ce263c01d253836987fdd4a70bdac8326cd6f355d693a8ed0296` |
| `graph-view` | `0.1.0` | Platform `0658d3a` | `df1244dc1846198772963224a7ada6c86742d876679df0971475a29196efc09f` |
| `capability-map` | `0.1.0` | Platform `0658d3a` | `fb26733f7a3a1e8e0e860c4aabbf07ecafa8f6092efb40ddda81ba09aaf8e089` |
| `report-view` | `0.1.1` | Platform `0658d3a` | `6b57908b050f352400e2682feb8f94b0813ed6876635d787f8b4563c3cd1ee2f` |
| `metamodel-engine` | `0.1.0` | Studio `963370f` | `328a554f70590a8cbb7f8d089346122def2278b322a5b57e4f7e132993bf3540` |
| `la-gram-git` | `0.1.0` | la-gram `9aa9386` | `87fd1cacc7c643952a33d042c54af8c051627737a4a8a6668a1f1fbba9d06990` |

The kernel, six renderers and Studio engine repack byte for byte. The six renderer and engine
checksums match the earlier candidates. The workspace's three vendored renderer archives match
the public candidates. All nine archives pass the public npm dry run. The public registry
returns 404 for each exact version. Local `npm whoami` returned 401, so publisher access still
needs confirmation. The CLI's tag workflow builds the release artifact for owner review.

The local workspace, canvas, editing session, diagram viewport, Portal, explorer and view adapters
now use `@linked.archi`. See [the installed editor and viewport hashes](../large-diagram-session/tasks.md#installed-packages-2026-12-01).
The workspace checks its package self imports through the Vue plugin, dev server and test aliases.
Its renamed local dependencies resolve from the updated lockfile.

- Kernel typecheck and 960 tests pass. la-gram `9aa9386` passes typecheck, 2,358 unit tests,
  113 browser and Electron tests, and the web, canvas, session, Electron and CLI builds.
- Workspace clean install, typecheck, 103 unit tests, production build, mock freshness,
  29 host checks and 57 interoperability checks pass. The dev demo mounts the shop and
  opens Inventory. Interoperability uses that la-gram web build, the built Studio and the
  installed Studio engine archive.
- Studio builds, its fixtures match, and 49 Node, 13 Python, 32 kernel and 19 browser checks pass.
  The 32 kernel checks also pass with the public engine package installed in a clean consumer.
- The platform's 54 tests and renderer boundary check pass. The Portal build, browser workflow and
  static explorer checks pass on the source packages and a clean install of the six public archives.
  The rdf2docs fat JAR and renamed viewport pack build and all 35 tests pass.
- The packaged CLI reports `0.1.0` and checks the smoke, documentation and canonical TriG models.
  A local Linux arm64 image builds from that archive and passes its version and TriG checks.
- The platform and la-gram strict documentation builds pass.

## Earlier npm candidates, 2026-11-29

This table preserves the earlier release qualification before adopting the
[large-diagram fix](../large-diagram-session/tasks.md) and its successors.

The owner selected the `linked.archi` npm organization. The first releases use the `@linked.archi`
scope. npm generates filenames such as `linked.archi-kernel-0.1.5.tgz`. The CLI release jobs and
Docker build use that filename form. The eight Phase C packages are listed in install order.
The CLI uses its own release workflow.

| Package under `@linked.archi` | Version | SHA-256 |
| --- | --- | --- |
| `kernel` | `0.1.5` | `67b7f31e12cf31bd5e1ce076722686877ea76507c9873d36ecd4ff36e0f91158` |
| `view-contracts` | `0.1.0` | `fb3569324afd082a6e07328615e297c4506a008b1ab9ff3f2d05dd95f7657844` |
| `graph-core` | `0.1.0` | `074d1673cc32600f6775ec4416715071272f28aa46e43d7bed9e367786b5ead5` |
| `graph-engine` | `0.1.0` | `47aed844ee41ce263c01d253836987fdd4a70bdac8326cd6f355d693a8ed0296` |
| `graph-view` | `0.1.0` | `df1244dc1846198772963224a7ada6c86742d876679df0971475a29196efc09f` |
| `capability-map` | `0.1.0` | `fb26733f7a3a1e8e0e860c4aabbf07ecafa8f6092efb40ddda81ba09aaf8e089` |
| `report-view` | `0.1.1` | `6b57908b050f352400e2682feb8f94b0813ed6876635d787f8b4563c3cd1ee2f` |
| `metamodel-engine` | `0.1.0` | `328a554f70590a8cbb7f8d089346122def2278b322a5b57e4f7e132993bf3540` |
| `la-gram-git` | `0.1.0` | `6abf62e721bc22b7fc9e33dcba77334e8d52e171e753c872699e4edb5e87fedd` |

The workspace's rebuilt local la-gram bundles use `@linked.archi/kernel` as a peer dependency.
The canvas SHA-256 is `787bda970d665dff8b8e44cd0c567a97289ec1f61cfa2d069c2a121742dab138`.
The session SHA-256 is `39f0946219413430792cb3b11dc17345e36ff350f3904be913771c0bb0665a90`.

- All nine publication dry runs pass against public npm. Public registry lookups returned HTTP 404
  for the nine package names. The local npm session requires sign-in.
- Kernel typecheck and 923 tests pass. All 275 assets and fixtures match the earlier kernel archive.
  The workspace, la-gram and Studio pins use the same archive. The lockfiles preserve package versions.
- The six renderers and the Studio engine rebuild from their Phase C sources. The renderer payload
  changes cover package names, typed and compiled imports, and generated Vue style identifiers.
  The Studio engine payload changes its manifest name.
- Fresh archive installs pass the Portal build and browser suite, the portable explorer checks and
  32 Studio kernel checks. The platform source suite passes 54 tests and its renderer boundary check.
  The Studio site passes 49 Node tests, 13 Python tests and 19 browser checks.
- A clean workspace install passes typecheck, build, 102 unit tests and 28 host checks. The dev site
  mounts the shop and opens Inventory. Mock freshness passes.
- All 56 interoperability cases pass with the repacked la-gram canvas and session from `b2a582b`,
  a fresh web build from that revision and the installed Studio engine. The browser-authored
  extension round-trips as the same RDF in both apps.
- The la-gram Phase C pin passes 2,205 unit and 104 browser and Electron checks. A separate snapshot
  of the active la-gram branch builds web, desktop and CLI and passes 2,244 unit checks on rerun
  and 107 browser and Electron checks. See la-gram's kernel migration task for the first run.
- The CLI archive installs and reports version `0.1.0`. Its smoke and documentation models pass.
  The Linux Docker build installs that archive and the image passes version and model checks.

The [scope file ledger](scope-files.md) lists the external changes and their reasons.

## Candidate review, 2026-11-29

The workspace Phase C implementation is committed as `b5806c9`. The source and archive builds used
Node `26.13.1` and npm `11.20.0`.

| Package family | Source used | Archive evidence |
| --- | --- | --- |
| Kernel `0.1.5` | Commit `a9fa9c4` | `6a209139712ccb165ee309ef6de80bf8a0ca39443c7455644736d4e634e5a0b8` |
| la-gram canvas `0.1.0` | Commit `b2a582b` | `3a75fa4149d9c166d500f620e25659787536d1e7309471744da8fce488f50bb5`. The rebuild matches the workspace vendor archive. |
| la-gram session `0.1.0` | Commit `b2a582b` | `1ac0be77450d203574e59edf61753170a93b18eb53c79d287ee4797bf01a1dec` |
| Studio engine `0.1.0` | Studio working tree on `bc48ab2` | `dcbaa7086e6419d80d7f237f6606d523f725faeeea1bae1a24d8fb70c6c5bed5` |
| Six R01 renderers | Platform working tree on `256ae3b` | Each rebuild matches the [qualified archive digest](../phase-c-administration/tasks.md#local-phase-c-qualification-2026-11-29). |

The kernel repack exactly matches the archives in standalone la-gram and the Studio checks.
Its 275 asset and fixture files match the earlier workspace archive. The clean workspace install
resolves one N3 `2.13.12` and one Oxigraph `0.5.11`.

The original renderer and Studio engine candidates use private manifests. The owner selected public npm
for the release. PD-15 remains for the owner to resolve. R01 installs require `view-contracts` first,
then `graph-core`, `graph-engine` and `graph-view`.
`capability-map` and `report-view` can follow `view-contracts` independently. The Studio engine is
independent of the renderer packages.

## Matched consumer verification, 2026-11-29

- [x] Install the verified kernel and session archives in the workspace. A clean offline install passes
  typecheck, build, 102 unit tests, 28 strict-CSP host checks and 56 browser interoperability checks,
  including the Studio browser extension and the staged la-gram edit. Mock freshness passes.
- [x] On the same archive, the kernel passes typecheck and 923 tests. Isolated la-gram `b2a582b`
  passes typecheck, 2,205 unit tests, 104 browser and desktop tests, and its web, canvas, session,
  desktop and CLI builds. la-gram-git checks the shop Turtle and canonical TriG.
- [x] The packed Studio engine passes the site build, 49 Node tests, 13 Python tests, 32 kernel checks
  and 19 browser checks. The platform boundary check passes and all six renderer archives match
  their qualified digests.

## Public npm candidates, 2026-11-29

These were the earlier `@linked-archi` artifacts. The current candidates are listed above.

The public renderer and engine archives contain the previously qualified payloads. Their staged
package manifests set public access and the npm registry. The kernel uses the exact `6a209139…`
archive already installed by both consumers.

| Package under `@linked-archi` | Version | SHA-256 |
| --- | --- | --- |
| `view-contracts` | `0.1.0` | `688d1e62370e91baf5f861e176e552b3eadf1e20976e2b9b73948044a6894c5e` |
| `capability-map` | `0.1.0` | `162b4f1a8c4fcc50ec38e90fa02b7e493ae61a59ae61520db3f8033b3e8dc0b6` |
| `graph-core` | `0.1.0` | `132ce9734f6f0202b3c7cf325e14627f500bb1719dbd8f1b7f4b3b8cf992a4bf` |
| `graph-engine` | `0.1.0` | `a591d2b067d17f086edf45ba52987b38a56bf927140546a7397cc5b921fcb1bc` |
| `graph-view` | `0.1.0` | `963943af2782a982dca9e81f1991ae617365d6393ee205ebfc4bedb1059d1d76` |
| `report-view` | `0.1.1` | `2a74da5ded55ab94972c649a11a60c1a275c4cba2cd8e2e9ca2189422dcd4f04` |
| `metamodel-engine` | `0.1.0` | `bf7ce1b14f8f267538ee34401d043930ef4852f764277a9874d214f78ca6bb4e` |
| `kernel` | `0.1.5` | `6a209139712ccb165ee309ef6de80bf8a0ca39443c7455644736d4e634e5a0b8` |

- Public version lookups returned HTTP 404 for all eight candidates. `npm whoami` returned
  `ENEEDAUTH`. A publisher for the scope is needed.
- The eight publication dry runs passed against `https://registry.npmjs.org/`.
- Clean archive installs passed the Portal production build and browser checks, the static explorer
  portable checks and the Studio engine's 32 kernel checks.
- The workspace build, 102 unit tests, 28 host checks and 56 browser interoperability checks pass
  on the staged renderer archives and Studio engine. The browser case uses the exact kernel archive
  with la-gram `b2a582b`.

The [external file ledger](../complete-workspace/external-files.json) records the package and plan
evidence updated in the other repositories.

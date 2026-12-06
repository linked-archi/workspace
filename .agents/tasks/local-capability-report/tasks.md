# Tasks

- [x] Build and inspect the local R01 candidate packages and qualify the Portal with them.
- [x] Open the authored capability question as a map and linked table on the current local draft.
- [x] Qualify the workspace host, RDF handoff, empty state, draft labels and fact-sheet navigation.
- [x] Record the checked packages and cross-repository files in the workspace and platform plans.

## Local package pins

| Package | SHA-256 |
| --- | --- |
| `@linked-archi/capability-map@0.1.0` | `98cfc4cd64955891f46cb09213b043ea4ccfaea3aaa27d67648af3dab5ab3fc4` |
| `@linked-archi/view-contracts@0.1.0` | `2ccf2129d344e265030dfc936518ae80dec8737a115f4d580d3fe6ffb4fe57b6` |

The archives reproduce byte for byte and install in a clean workspace checkout. A separate Portal
installation pins those same files. It passes its production build, 54 unit tests and complete browser
workflow. The browser workflow now checks the six existing navigation items and verifies the shared
landscape styling. The platform source build, boundary check and strict platform docs pass.

The browser handoff uses isolated la-gram `b44d82d` built on the workspace's kernel `0.1.5` archive,
SHA-256 `e35c1042284d994a6db95ce09e195d0e0be135a09ffd2c2b45b74bd68a3aa5da`.
Workspace typecheck, production build, 102 unit tests, 24 host checks and 50 browser interoperability
checks pass. The report reads declared ArchiMate 4.0 and 3.2 models and keeps the exported TriG byte-stable.
The workspace Vite demo renders the real capability fixture at desktop and narrow widths. The updated
mock is checked against the generated shop projection. Registry publication and other renderer packages
remain under R01. [Cross-repository file ledger](../complete-workspace/external-files.json)

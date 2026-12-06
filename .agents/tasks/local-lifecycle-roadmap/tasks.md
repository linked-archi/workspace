# Tasks

- [x] Install the current archive and qualify the preview and staged editor from the same la-gram revision.
- [x] Show the lifecycle roadmap from the applicable SHACL fields in Reports and refill the mock.
- [x] Verify the draft, dates, CSV and RDF handoff in the running applications.
- [x] Record the checks, archive pins and cross-repository files.

## Archive alignment on 2026-11-29

The workspace uses la-gram's kernel `0.1.5` archive with SHA-256
`486eb9092d1f910864ceec3b4144cc071f61e0e801eb41e929ffe0d42300de06`.
An isolated build of la-gram `48a14e9` produced the web build and both embedded packages from
that archive. The preview imports the kernel installed in the workspace. The staged workbench
compiles the same kernel into its site.

| Workspace archive | SHA-256 |
| --- | --- |
| `linked-archi-la-gram-canvas-0.1.0.tgz` | `3a75fa4149d9c166d500f620e25659787536d1e7309471744da8fce488f50bb5` |
| `linked-archi-la-gram-session-0.1.0.tgz` | `425bff7e6dded0b391881d4c871b09483cc9f55dd70ee7128440f9d2de113ab4` |

The preview and standalone canvas agree on geometry, notation, drawing order and both relationship
end values. The staged workbench draws the saved multiplicity values and passes the existing editing
and RDF handoff cases. The refreshed mock projection records the updated core and ArchiMate asset digests.

## Roadmap browser evidence

The strict host checks that the bundled profile has no dated phase fields. A Studio extension loads
the report and its empty state. The browser then plots four phases across two elements. An offset
retains its recorded calendar day, one-sided phases plot a point, and a reversed range plots two
recorded points. The table keeps the unshifted RDF values and phase IRIs, and its CSV matches.
The fact-sheet link works from the keyboard. A draft date edit updates the range, Undo restores it,
and the returned TriG matches the same file opened in standalone la-gram.

The fixture used an isolated snapshot of the current Studio generator working tree, based on
`bc48ab2`, with its authored external field support. The Vite dev demo also rendered a dated phase
from a generated extension and opened its fact sheet at narrow width. The mock shows the bundled
profile's unavailable state and takes its populated rows and calendar scale from the same projection.

## Verification on 2026-11-29

A fresh offline workspace install passed typecheck, production build, 102 unit tests, 26 strict-CSP host
checks and 54 interoperability checks. The dev demo, mock freshness check and strict platform docs
passed. The kernel and platform task records are in the
[cross-repository file ledger](../complete-workspace/external-files.json).

# Tasks

- [x] Project the authored answer into a linked dependency matrix.
- [x] Verify direction, direct and service-mediated paths, and the raw table and CSV in the workspace.
- [x] Verify the current draft and unchanged RDF with ArchiMate 4.0 and 3.2 in la-gram.
- [x] Record the result in the workspace and platform plans.

## Browser evidence on 2026-11-28

The host opens an empty result and a populated matrix in French under the strict CSP. It checks
linked axes, the narrow scroll region's keyboard focus, table switching and the service fact sheet.
The Vite demo uses the authored query on both the shop and the dependencies fixture. The Reports
mock displays the generated shop answer.

The interoperability case opens RDF saved by la-gram. In each ArchiMate version it checks the
provider-to-consumer cell for a direct flow and two distinct services, the empty reverse cell,
and CSV equality with the linked result table. In a saved model declaring both metamodels, the
question labels identify their RDF sources and the 3.2 query opens the matrix. A draft service rename
appears on rerun, Undo invalidates the answer, and workspace save and la-gram reopen carry the same TriG.

## Verification

Typecheck, production build, 102 unit tests, 25 host checks and 51 interoperability checks passed. The
workspace and isolated la-gram `b44d82d` used the same kernel `0.1.5` archive with SHA-256
`b0f125f66a2af1f685652f7cf6b62012467265dae773a480323026d617867e37`. Mock freshness and strict platform docs
passed. A 201-pair RDF fixture reached the 200-row limit and the projection covered every column
with at most three cells per row.

The platform plan is the external file change. [File ledger](../complete-workspace/external-files.json)

# Hosted Phase C

Bring the Phase C tools, qualified on local files on 2026-11-29, to a model the platform hosts: diagrams,
reports, the reviewed spreadsheet import, and an authored extension of the metamodel. It is item 4 of the
platform plan's next editing-track work and closes the E3 exit on a hosted model. Decision confirmed on
2026-12-10: start it, after members and invitations.

What was found on 2026-12-10, before any change:

| Part | Hosted today | Missing |
|---|---|---|
| Diagrams (W06) | A move made in the staged la-gram editor is submitted, compared by the curator and published; the packaged browser run covers it on Git and RDF4J | No hosted run creates a view, and none shows la-gram opening a diagram the workspace made |
| Reviewed import (W07) | The import applies to the draft, which a hosted session submits like any edit | No hosted run takes an import through review and publication |
| Reports (W07) | Every report runs on the open version and draft; definitions are private, kept in the browser | Shared definitions: no place on the platform keeps them. Since 2026-12-11 the platform keeps them per model |
| Extension of the metamodel (W08, F05) | The operator can import a model that pins a sealed extension bundle; the codec validates it | The hosted page serves the bundled assets only, so such a model does not open in the hosted workspace; nothing stores, versions or serves an authored set; Administration has no authoring screens. Since 2026-12-11 such a model opens and is edited, and an administrator publishes a generated set from Administration, which the platform keeps and answers by IRI |

Order:

1. Qualify what already works: view creation, the import, reports on the version that is open and
   la-gram's reading of a workspace-made diagram, in the hosted browser runs. No product change expected.
2. Shared report definitions. Decision confirmed on 2026-12-11, built and qualified the same day: see the
   [design](design.md#shared-report-definitions).
3. The extension of the metamodel, in three steps: open a model on a stored extension, publish a set from
   Administration and adopt it on a model, the authoring screens. Its four decisions were confirmed on
   2026-12-11. The first step, and publishing and serving a set, were built and qualified the same day.
   Adopting a set waits for what the version in an extension's namespace stands for, which is still to
   decide. See the [design](design.md#extension-of-the-metamodel) and [where it stopped](tasks.md#where-it-stopped).

- [Requirements](requirements.md)
- [Design](design.md)
- [Tasks](tasks.md)

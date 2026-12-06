# ArchiMate interoperability review

Recorded **2026-11-24**. Scope: assess the workspace and revise its completion plan so the workspace and la-gram
can edit the same ArchiMate RDF model. Remaining product implementation follows separately.

This is the initial review. For the current metamodel scope and checks, see the
[workspace plan](../../specs/workspace/plan.md) and [tasks](../../specs/workspace/tasks.md).

## Direction

- ArchiMate is primary. Use the repository's **ArchiMate 4.0** bundle for the default demo and acceptance tests,
  matching la-gram's `DEFAULT_METAMODEL`; keep **3.2** as compatibility coverage. Respect an opened model's declared
  metamodel; never upgrade its namespace implicitly.
- Prove bidirectional local file editing, then shared versioned persistence through the platform/Git, then live
  collaboration. File exchange alone does not synchronize independently open models.
- Complete la-gram's kernel migration before declaring local interoperability done.
- LeanIX is an optional metamodel regression case. Its fields and terminology are not required ArchiMate concepts.

## Current evidence

| Area | Observed on 2026-11-24 | Consequence |
|---|---|---|
| Shell | Custom element, Vue wrapper, per-instance stores, routing, events, CSP harness and placeholder screens exist | W01 is written and builds, but has a failing unit suite |
| Data | `src/sources/stub-source.ts` has 24 fixed LeanIX rows; `element()` returns no quads; `submit()` refuses writes | This is not an RDF editor |
| Sources | `src/sources/resolve.ts` rejects built-in local, platform and SPARQL configurations | All real adapters remain to implement |
| Kernel | Workspace `package.json` has no kernel dependency | W02 has not started |
| Editors | No element editor or draft engine exists; the session draft count is a placeholder | W03/W04 are substantial work |
| Form API | `kernel.formFor(type)` in the design is proposed, not implemented; the kernel property catalogue is not a SHACL form descriptor | Explicit API work is needed |
| la-gram | Still imports its own model modules; L01 is unstarted | Shared copies are not a shared installed package |
| Copy comparison | All 29 RDF-engine, 28 metamodel-manager, 66 model-manager and 272 asset files in the kernel match la-gram, except the intentionally adapted `turtle-writer.test.ts` | Useful migration baseline, not runtime conformance proof |
| Kernel host assumptions | Asset base, worker creation, software-agent identity, build globals and checkpoint storage remain queued | Resolve before editable integration; storage must not collide with la-gram |
| ArchiMate assets | Both 4.0 and 3.2 exist; la-gram defaults to 4.0. Inspected 4.0 element shapes/manifest lack form groups, field order, element term and completeness weights | S01 must cover core/ArchiMate forms, beyond changing demo text |
| Model I/O | Both loaders flatten input graphs; output partitions are `model`, `semantic`, `views`, **`provenance`** | Original arbitrary graph contexts do not survive this editor contract |
| Platform contracts | PD-06 lists only three exported model roles; PD-08 excludes provenance from editable roles | F02/F03 need an explicit model-provenance contract and schema version |
| Executable schemas | `dataset.schema.json` still has prototype roles (`asserted`, `views`, `metadata`, `derived`, `validation`, `unclassified`); the planned `change-set.schema.json` does not exist | F02/F03 must implement the editing contracts, not just add a provenance enum value |
| Demo seed | la-gram `docs-site/examples/shop.ttl` has ArchiMate 4.0, membership and diagram geometry | Qualify it: it deliberately has a warning and lacks `rdf:reifies` on relationships |
| Additional seed | meta `examples/archimate4-viewpoint-example.ttl` exercises diagram/catalog membership | Additional conformance coverage, not geometry coverage |

The UI mocks remain LeanIX illustrations, not implemented inventory, reports or diagrams. Existing kernel and
la-gram working-tree changes were inspected without modification. Existing platform edits are retained.

## Baseline verification

Environment: Node **26.13.1**, npm **11.20.0**.

- `npm install --ignore-scripts --no-audit --no-fund`: passed, 137 packages; generated `package-lock.json`.
- `npm run build`: passed, including typecheck, element, Vue wrapper, declarations and standalone builds.
- `npm test`: **failed**. Four suites and 28 tests passed. `tests/boundaries.test.ts:6` failed before collection:
  `TypeError: The URL must be of scheme file`, at `fileURLToPath(new URL('../src', import.meta.url))`.
  Investigate URL transformation/test environment, then rerun the whole suite.
- `npm run test:host`: **passed**, all 11 checks, including strict CSP, routing, isolation and teardown.
- Platform documentation: `mkdocs build --strict` passed; all local links in the 13 reviewed Markdown files resolve.

Cross-tool editing cannot be tested yet: no workspace RDF source/editor exists. Kernel and la-gram suites were
not rerun in this review; no K01/K02/L01 completion claim follows from the file comparison.

## Continue

The authoritative delivery order and acceptance matrix are in
[`../../specs/workspace/plan.md`](../../specs/workspace/plan.md); the implementation checklist is in
[`../../specs/workspace/tasks.md`](../../specs/workspace/tasks.md).
Start with W01 verification and S01 fixtures, then K01/K02a/W02. A renamed stub or a matching row count is not
interoperability evidence.

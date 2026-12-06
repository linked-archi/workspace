# Large diagrams in the embedded editor

- [x] Reproduce and correct the large RDF batch in the kernel (KReq 1.6, KD-25).
- [x] Install the matching kernel and embedded editor archives. A clean offline install resolves one kernel.
- [x] Verify opening, cancelling and applying a change in the reported model.
- [x] Run the local workspace, host and interoperability checks and record the package digests.

## Large model, 2026-11-30

The reported ArchiMate 3.2 input has 527,724 quads and the workspace lists 586 views. The production
site opened the chosen diagram twice under the host CSP. In the first session, Cancel discarded a
canvas move and the next TriG export matched the starting export byte for byte. In the second,
Apply & close showed the moved placement in the workspace preview. One workspace Undo restored
the placement and the same TriG bytes.

## Installed packages, 2026-12-01

| Archive | SHA-256 |
| --- | --- |
| `linked.archi-kernel-0.1.5.tgz` | `a2b0665e307687426cd2aa19a88562321ddb659e0383b2bcdef48c885fc93314` |
| `linked.archi-la-gram-canvas-0.1.0.tgz` | `a36ca18e6aa62bedfbb2e4a697df9cbae9376ce6b0f5e7b693bcb274f31989d3` |
| `linked.archi-la-gram-session-0.1.0.tgz` | `480a99abe7075f774480c9fd07f573834f74021fe70ace0d8a75b9dec6bfa5ca` |
| `linked.archi-diagram-viewport-0.1.0.tgz` | `c4d9a6bc500433eba41b22d684de5a1652e87135aaea0cd9967d1da93dbbf04f` |

Kernel `ae584d7` reproduces the archive installed in la-gram `9aa9386`. The standalone modeller,
the canvas and the session are built from that la-gram revision. The canvas uses the workspace's
kernel, and the session embeds it. The workspace lockfile confirms one installed kernel. See the
[2026-12-01 qualification](../phase-c-release/tasks.md#release-candidates-2026-12-01).

## Large model, 2026-12-01

The production workspace opened the 527,724-quad ArchiMate 3.2 input under the host CSP and
listed its 586 views. The export held 63,184 folder statements in the model graph and 45
provenance statements in the provenance graph. Oxigraph canonicalized 12,251 folder positions
from `xsd:int` to `xsd:integer` with the same numeric values. The exported quad count matched
the source.

A pointer drag changed a placement in the embedded editor. Cancel restored the baseline
TriG bytes. Reopening, dragging and applying moved the placement in the workspace preview.
One workspace Undo restored the placement and the same baseline TriG bytes.

## Installed packages, 2026-11-30

| Archive | SHA-256 |
|---|---|
| `linked.archi-kernel-0.1.5.tgz` | `3bc41e0f52b40ccb95c4e31aa4c35d411d042aa7b061a65a43c872fc15cef838` |
| `linked-archi-la-gram-session-0.1.0.tgz` | `21cc876fecf3463a1ae12b254c7ab0912c6c075056e1350179e64fde757a7207` |

The kernel archive starts from the workspace's previous `67b7f31e…` pin. Only the observable
store source differs among its 365 files. A separate build of la-gram from the qualified
`b2a582b` source with the existing npm scope adjustment installed that archive for the
standalone and embedded builds. The workspace lockfile records the two new archive integrities.

## Suite results, 2026-11-30

- Workspace typecheck and production build pass. All 103 unit tests pass on a separate rerun
  after a timeout during the concurrent checks. All 29 host checks pass.
- All 57 interoperability checks pass with `LA_GRAM_DIST` pointing to the matching isolated web
  build and `LA_STUDIO_DIR` to the built Studio. The added staged no-op test loads, applies and
  saves a draft with 160,000 extra statements and verifies the complete count.
- Kernel typecheck and 941 tests pass. The separate la-gram build passes typecheck, 2,205 unit tests,
  102 web and two Electron checks, using newly built web and desktop bundles on the same archive.

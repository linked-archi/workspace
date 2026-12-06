# Tasks

- [x] Add the image export to the private platform report renderer.
- [x] Wire the workspace result controls and qualify SVG and PNG downloads.
- [x] Verify both apps and record the package, fixture and browser evidence.

## Browser evidence on 2026-11-29

- The strict host downloads and opens both formats for the capability map, dependency matrix and
  Data quality. Downloads preserve French labels, matrix columns outside the narrow scroll region,
  the visible capability cards and the redacted severity filter. Empty findings and the host's
  export-disabled setting hide the actions.
- The interoperability suite downloads both formats for Interface flow, Lifecycle roadmap and
  Portfolio. The SVG checks match directed flows and the capped-result notice, the four roadmap
  bands and recorded range, and the plotted circle geometry, theme colour and authored axes.
  The PNGs decode with painted content and match the SVG aspect ratio. The RDF opens unchanged
  in la-gram.
- The Vite demo downloads both formats at 420 pixels. An edited label containing angle brackets
  and an ampersand remains text in SVG. The draft image identifies its base and draft revision.
  The Reports mock displays the canonical technology findings and the image actions.

## Verification and pins on 2026-11-29

Both the workspace and the isolated Portal install the private report-view `0.1.1` archive.
Two packs produce SHA-256 `050b5c77175f645e0613911ae5c887435d8deba8ca428757f469a116e4a989b6`.
The Portal's production browser suite passes with that installed package. The Portal source
build, 54 unit tests and module boundaries also pass.

Workspace build and typecheck, 102 unit tests, 27 strict-CSP host checks, 55 interoperability
checks, mock freshness and strict platform docs pass. The browser handoff uses the archive and
the isolated la-gram build listed in the [shared fixture evidence](../technology-fixture-alignment/tasks.md).
The [cross-repository ledger](../complete-workspace/external-files.json) records the related files.

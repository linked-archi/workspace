# Tasks

- [x] Package the shared section renderer and qualify the Portal with the candidate archive.
- [x] Show live draft validation in Reports with severity counts, linked findings and CSV.
- [x] Qualify browser privacy, draft invalidation and RDF preservation through la-gram.
- [x] Record the checks and the cross-repository file changes.

## Local renderer qualification

The Portal source build, boundary check and strict documentation build passed. A separate offline Portal
install used the same report-view and view-contracts archives as the workspace. Its production build, 54
unit tests and browser workflow passed. The browser checked the packaged report table's styles, column
headers and HTML export. The previous capability-map and view-contracts archives reproduced byte for byte.

The workspace pins `@linked-archi/report-view` `0.1.0` with SHA-256
`01136511e32a1d2229b08b61359894674d4289ed223fd793f98c15b91c4825ed`. The registry and release-install
gate remains with R01 and PD-15.

## Browser evidence

The host runs the report under its strict CSP. It checks three severity counts, a filter with no matching
rows, contact redaction in the table and its CSV, keyboard navigation to fact-sheet validation, and the
unavailable state for a source without validation. The Vite demo works at desktop and narrow widths.
The Reports mock renders the same three informational findings from the pinned shop RDF.

Both apps resolve the same findings with a declared ArchiMate 4.0 shop model and a declared ArchiMate 3.2
order model. The 3.2 view warning keeps the RDF label and resource IRI. Removing the shop's name produces
a violation. Undo clears the report, and revalidation restores the baseline. A fixture with a valid empty
diagram exercises the clean state. Saving and reopening in la-gram preserves the canonical TriG bytes.

The verification snapshots use la-gram commit `682dd3d` and the same kernel `0.1.5` archive in both
apps with SHA-256 `c6e09a82f69c20a1d9c1896f63607a033d2818a67691fd7f0d8456bb377e068b`. The isolated
builds were refreshed when the kernel pin advanced.

## Verification on 2026-11-28

A fresh offline workspace install passed typecheck, production build, 102 unit tests, 26 host checks
and 52 interoperability checks. The interoperability run used the Studio engine from the Studio checkout.
The isolated la-gram web build, Vite demo and mock freshness check passed.

The platform renderer, packer, Portal and planning files are recorded in the
[cross-repository file ledger](../complete-workspace/external-files.json).

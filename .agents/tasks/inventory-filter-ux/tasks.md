# Inventory filter workflow

- [x] Record the proposed UI scope and acceptance criteria (2026-11-30).
- [x] Implement the unified picker and editable active filters.
- [x] Simplify the toolbar and narrow layout while preserving the grid and saved views.
- [x] Verify keyboard, model-backed filters and narrow layouts in the host and a large model.
- [x] Record the matching interoperability suite.
- [x] Update the specifications and original Inventory mock.

## Verification, 2026-11-30

- Typecheck and production build pass with 103 unit tests and 29 strict-CSP host checks.
  The host checks cover exact terms, keyboard selection, editing a filter in place, one settings
  panel at a time, saved-view restore, and full RDF IRIs in the spreadsheet export.
- The production demo keeps the grid at the same position while opening the picker. With one
  applied filter at 390 × 844, the first data row finishes at y642 with the rail closed.
  At 390 × 840, the End key reaches the Identity cell and scrolls it into view with the rail open.
- The 3,849-record ArchiMate model has 13 relationship types and a list with 1,411 targets.
  The picker renders 50. Searching by the IRI of a target outside that initial list, selecting
  it by keyboard, editing the chip, and clearing all filters pass. The type rail search keeps
  the checked option visible. The model stays clean.
- Mock freshness and the mock's filter interaction pass. The production browser and host
  checks supply the UI qualification evidence.
- All 57 interoperability checks pass against an isolated la-gram web build using the
  workspace's pinned kernel and the built Studio. These checks cover taxonomy and subtype
  selection, saved RDF, spreadsheet edits and the browser-authored extension.

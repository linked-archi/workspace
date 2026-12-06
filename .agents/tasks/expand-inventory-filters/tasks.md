# Inventory filters

- [x] Record the design and acceptance criteria (2026-11-30).
- [x] Add collapsible groups and active filter controls in the existing layout (Req 6.10).
- [x] Add authored field conditions to local queries and private saved views (Req 6.10).
- [x] Qualify browser interactions, exact RDF terms, applicable types and reference SPARQL parity.
- [x] Update the README, embedding guide, workspace specifications and Inventory mock.

## Verification, 2026-11-30

- `npm run build` passes with typecheck. `npm test` passes 103 tests.
  `tests/local-source.test.ts` compares the grid, local query and distinct counts against reference
  SPARQL, including language-tagged literals, named values and a French label from RDF.
- `npm run test:host` passes 29 checks, including keyboard controls, clearing filters and private
  view restore after reload under the host CSP.
- `npm run test:interop` passes 56 checks against the matching la-gram web build from `b2a582b`
  and Studio's built site. Both applications carry the same 272 pinned asset files. The active
  la-gram web build uses newer assets, so that build requires package alignment for a matched check.
- A local ArchiMate 3.2 file with 527,724 quads opened in the production site. The picker offered 12
  authored fields for 3,849 inventory rows. Presence and absence returned 514 and 1,909 rows for
  the sampled field, and clearing either restored all 3,849 rows.

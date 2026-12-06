# Tasks

- [x] Author and check the ArchiMate 4.0 and 3.2 interface flow questions.
- [x] Present the linked directed results, empty and capped states, raw table and CSV.
- [x] Verify actual browser output and exact RDF handoff using the shared kernel.
- [x] Record the checks, mock content and cross-repository files.

## Evidence on 2026-11-29

RDF4J ran the full question set against each example in named and merged graphs, with and without added types.
All 41 ArchiMate 4.0 and 40 ArchiMate 3.2 questions passed. The question SHACL profile had zero violations.

The strict-CSP browser uses the actual proposed question files with both apps. The workspace matches the
modeller's raw rows and CSV, shows two distinct forward flows and a reverse flow, uses French RDF labels,
and links the interface to its fact sheet. A draft rename appears on rerun, Undo clears the result, and
both tools save identical canonical TriG. The shop answer is empty. A larger model reaches the 200-row
cap and displays the limit.

The Vite demo shows the report when the question file is loaded and supports keyboard navigation at narrow
width. The current pinned mock shows the unavailable state. Its projection uses the loaded question when
the shared asset snapshot includes it.

The fresh offline workspace install passed typecheck, production build, 102 unit tests, 26 host checks
and 53 interoperability checks. The isolated la-gram web build, mock freshness check and strict
platform documentation build passed.

## Pins

- la-gram commit `682dd3d`, built in isolation with the workspace kernel archive.
- Kernel `0.1.5` SHA-256 `c6e09a82f69c20a1d9c1896f63607a033d2818a67691fd7f0d8456bb377e068b`.
- Proposed ArchiMate 4.0 question file SHA-256 `9fade4bfd36cfd00a72540d0bdd20690c8dbda2e6afac0d5203ef0e009ca539d`.
- Proposed ArchiMate 3.2 question file SHA-256 `894fe662054e9549b9e7134c5ac18b27decff04ddb439e1849e0c13dd54ff452`.

The bundled profiles gain the questions with the next shared asset update. See the
[cross-repository file ledger](../complete-workspace/external-files.json).

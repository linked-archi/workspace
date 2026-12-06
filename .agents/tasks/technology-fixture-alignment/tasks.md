# Tasks

- [x] Install the exact kernel archive and record its fixture hashes.
- [x] Refill the fixture projections and update the checks that refer to the shop.
- [x] Verify the production builds and both applications' RDF handoff.
- [x] Record the evidence in the workspace and kernel task lists.

## Shared pins on 2026-11-29

The workspace and isolated la-gram `9ef80f9` install kernel `0.1.5`, SHA-256
`2001d3a84a808e18bc0b2a4296e055f3aa40de297b86ea702c7a7364a558a9cd`.
Installing the repack from la-gram changes the kernel integrity entry in the workspace lockfile.

| Packaged fixture | SHA-256 |
| --- | --- |
| `shop-seed.ttl` | `07916eeab67e3ec48ac550ec062a721a07df596782d3b14caef582568b1ab5fb` |
| `archimate4-demo.trig` | `d5bf5f729f8563724c720a441266507df18beaadde328236d222230f47c80863` |
| `expected-findings.json` | `e6944c321f14bfa43a5e2ce60b9971e1b2eff8c20d0b9c5a525d15340de9873f` |

The seed has ten elements and thirteen relationships. The canonical fixture adds the
Payments-to-Gift-wrapping realization for fourteen relationships and preserves the two views.
Both projections come from the canonical RDF. The host verifies the informational findings
on Payments, Web shop and Hosting, including distinct counts across severities and filtering.
The view-creation check uses the authored element-type question to select both application
components. The ArchiMate 4.0 and 3.2 flow checks use their installed question assets.

A fresh workspace install passed typecheck, build, 102 unit tests, 27 strict-CSP host checks
and 55 interoperability checks. The browser checks verify both apps' asset bytes and the
canonical TriG, including the additional relationships removed during a cascade deletion.

The la-gram working tree moved to a separate shape-switches archive, `63bd0c2a…`, during work
on report exports. The fixture and export evidence uses the matching `2001d3a8…` builds above.

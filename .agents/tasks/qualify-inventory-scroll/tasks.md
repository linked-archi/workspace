# Tasks

- [x] Refresh the 10,000-element fixture and its expected counts.
- [x] Measure the production grid and investigate the first-wheel missed refresh.
- [x] Record the browser evidence and update the plans.
- [ ] Qualify the 60 fps target (Req 6.8).

## Production benchmark, 2026-11-29

Run `node scripts/benchmark-local.mjs` after a locked production build. The strict-CSP
standalone site used workspace application code from `e2c892e`. It ran on an Apple M4 Pro
with 48 GiB RAM, macOS arm64, Node `26.13.1` and headless Chrome `158.0.8127.88`.

- Kernel `0.1.5`, SHA-256 `2001d3a84a808e18bc0b2a4296e055f3aa40de297b86ea702c7a7364a558a9cd`.
- Generated TriG SHA-256 `227872c0cb7ab189a3b6d2ef211c720ef6fe0bc5a61f48fbbfc55ee8c029cd7f`.
  The 30,297,472-byte fixture has 10,000 elements, 14,000 qualified relationships, 8,000 node
  placements and 80 views. The two test facets each match 2,000 elements. The sampled diagram
  has 200 element and 200 relationship rows.

| Run | Cold open | Median warm open | Median type filter | Median text search | Wheel rAF/s | p95 interval | Estimated missed refreshes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2,862 ms | 2,791 ms | 30 ms | 31 ms | 59 | 16.8 ms | 1 |
| 2 | 2,865 ms | 2,831 ms | 30 ms | 31 ms | 59 | 16.8 ms | 1 |

Each run includes 28 trusted wheel events, 7,840 pixels of travel and 57 frame intervals.
The benchmark verifies the exact visible RDF rows at the top, after wheel input, and in
the middle and at the end of the inventory. It checks focus, selection of unmounted rows
and navigation at 390 px. Two earlier runs on the same fixture opened in 3,212–3,330 ms,
filtered in 28–31 ms and also measured 59 rAF/s.

The first-wheel Chrome trace showed 34.3 ms elapsed and 3.7 ms CPU in the renderer frame.
The scroll event arrived about 31 ms after the wheel event handler. Listener timing controls
sometimes measured 60 rAF/s while still delivering the first animation callback after wheel
input late. Two browser-paced wheel runs measured 59.1 rAF/s with one estimated missed refresh
each. The 60 fps gate remains open.

## Regression checks

- [x] Typecheck and production build from a clean lockfile install.
- [x] 102 unit tests in 12 files and 27 strict-CSP host checks.
- [x] 55 browser interoperability checks with isolated la-gram `9ef80f9` on the matching
  kernel archive, including the Studio-generated extension.
- [x] `npm run dev` mounts the demo and shows all ten inventory elements.
- [x] Mock fixture freshness and strict platform documentation build.

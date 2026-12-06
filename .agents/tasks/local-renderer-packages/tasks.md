# Tasks

- [x] Pack the graph modules, styles, declarations and notices through the existing renderer script.
- [x] Build and test the Portal and static explorer from isolated archive installs.
- [x] Verify the workspace report dependencies and record archive pins and release status.

## Candidates verified on 2026-11-29

Run `pack:graph`, `pack:capability-map` and `pack:report-view` under `linked-archi-platform/ui`.
All four `pack:graph` archives rebuild byte for byte. The three renderer archives consumed by
the workspace match its vendored files byte for byte.

| Private package at `0.1.0` | Archive SHA-256 |
| --- | --- |
| `@linked-archi/graph-core` | `e38958ea84ffcf9f2134038f1e9fa6d7d654d304d7fc840e29ff7262cde1fd0a` |
| `@linked-archi/graph-engine` | `3b027fdb0b1310a483092cadd2d8c459c604a9596c3b5ff8fbd103be1ea6e03b` |
| `@linked-archi/graph-view` | `3bf1d6170a404513719e3d6366e4ab8035d10d5fe33542c50304e7a6d9aeb9eb` |
| `@linked-archi/view-contracts` | `2ccf2129d344e265030dfc936518ae80dec8737a115f4d580d3fe6ffb4fe57b6` |
| `@linked-archi/capability-map` | `98cfc4cd64955891f46cb09213b043ea4ccfaea3aaa27d67648af3dab5ab3fc4` |
| `@linked-archi/report-view` | `01136511e32a1d2229b08b61359894674d4289ed223fd793f98c15b91c4825ed` |

## Verification on 2026-11-29

- The platform source checkout passes the Portal build, 54 unit tests, module-boundary checks and
  the Portal browser suite.
- An isolated Portal and static explorer install pins all six archives as file dependencies. Its
  renderer imports resolve to installed compiled entries and declarations. Each archive includes
  its license and notice. Node imports the plain ESM entries and the graph view reuses the core's
  projection export.
- The isolated Portal passes the build and the browser suite in Vite development and with the
  production build served by Vite preview. The graph stylesheet applies before the browser exercises
  search, layout, navigation, and SVG and PNG export. The portable browser workflow builds the static
  explorer, projects the RDF fixture and checks source-view occurrences, traversal, SVG identity and
  the Portal's snapshot import.
- A fresh offline workspace install passes typecheck, production build, 102 unit tests,
  26 strict-CSP host checks and the mock freshness check. Both RDF editors pin kernel `0.1.5`, SHA-256
  `486eb9092d1f910864ceec3b4144cc071f61e0e801eb41e929ffe0d42300de06`.
- The strict platform docs build passes. The
  [cross-repository ledger](../complete-workspace/external-files.json) records the platform changes.

R01 still requires release approval under PD-15 and qualification on packages installed from the registry.

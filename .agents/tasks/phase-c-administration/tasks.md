# Tasks

- [x] Qualify the declared metamodel list and load status in the strict host.
- [x] Run the Studio-authored extension through workspace and la-gram.
- [x] Rebuild the six private R01 archives and check the workspace's local pins.
- [ ] Qualify renderer release installs (R01).
- [ ] Qualify hosted Administration and publication (W05/F05, deferred by the owner).

## Local Phase C qualification, 2026-11-29

- A locked workspace install passes typecheck, production build, 102 unit tests and 28 strict-CSP
  host checks. The Admin page lists the bundled manifest version and digests. The missing-manifest
  case still lists its declaration and shows Unavailable. The development demo opens the same
  Administration page, and the mock projection is current.
- All 56 browser interoperability checks pass with la-gram `9ef80f9` on the workspace's
  `0.1.5` kernel archive `2001d3a8…`. The test uses Studio's built site and the installed
  `@linked-archi/metamodel-engine@0.1.0` archive. Both tools fetch the actual browser export by IRI,
  agree on the authored required-field finding and preserve the model through an edit in each direction.
  [Studio archive and checks](../../../../metamodel-studio/.agents/tasks/phase-c-engine/tasks.md)
- Six private R01 renderer archives build. Capability map, view contracts and report view rebuild
  byte for byte against the workspace vendor archives. The platform passes its boundaries and 54 unit
  tests. Clean archive installs pass the Portal production build and browser suite and the static
  explorer's portable graph qualification. The platform's strict documentation build also passes.

| R01 candidate archive | SHA-256 |
| --- | --- |
| `capability-map-0.1.0` | `98cfc4cd64955891f46cb09213b043ea4ccfaea3aaa27d67648af3dab5ab3fc4` |
| `graph-core-0.1.0` | `e38958ea84ffcf9f2134038f1e9fa6d7d654d304d7fc840e29ff7262cde1fd0a` |
| `graph-engine-0.1.0` | `3b027fdb0b1310a483092cadd2d8c459c604a9596c3b5ff8fbd103be1ea6e03b` |
| `graph-view-0.1.0` | `3bf1d6170a404513719e3d6366e4ab8035d10d5fe33542c50304e7a6d9aeb9eb` |
| `report-view-0.1.1` | `050b5c77175f645e0613911ae5c887435d8deba8ca428757f469a116e4a989b6` |
| `view-contracts-0.1.0` | `2ccf2129d344e265030dfc936518ae80dec8737a115f4d580d3fe6ffb4fe57b6` |

W06 staging, W07 local reporting and import, and W08 metamodel inspection and the local Studio
handoff are qualified. Hosted saves, report sharing, import publication and asset versioning
follow W05/F05. R01's registry installation remains a release gate.

The [external file ledger](../complete-workspace/external-files.json) lists the Studio and platform changes.

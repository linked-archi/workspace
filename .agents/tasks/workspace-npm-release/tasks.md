# Tasks

- [x] Reproduce the RDF source test timeouts and verify the fix on Linux.
- [x] Add tag packaging, archive verification, npm staging and provenance metadata.
- [x] Verify and document the local release candidate.
- [ ] Merge the workflow and confirm GitHub CI and release controls.
- [ ] Bootstrap the package entry and configure the npm trusted publisher.
- [ ] Stage, approve and verify the `0.1.0` registry archive.
- [ ] Run Platform delivery qualification with the registry archive.

## 2026-12-08

- The GitHub `npm` environment is configured with `linked-k` as required reviewer and a `v*`
  tag-only deployment policy.
- The unmodified suite reproduced two GitHub CI timeouts on Linux x86-64. The revised suite passed
  all 131 tests on Node 22.23.5. The full spreadsheet and saved findings cases took 23.672s and
  17.445s. The longer limits apply only to the RDF integration suite and its two SHACL cases.
- The work is ready for review on `workspace-npm-release`, based on the merged `main` at `043b532`.
- Actionlint and local tag validation passed. The staging step rejected a modified tarball and a
  modified integrity value before invoking npm. A clean consumer install resolved all three
  package exports and matched the files used by the Chromium host suite.
- The Linux x86-64 build and all 29 Chromium host checks passed with Node 22.23.5. Platform's
  pinned delivery check passed on Git and RDF4J with the local `0.1.0` archive
  (`88db77791df3de7523fb1695b85c1f1a4eaf635f1645889e8abecd67ccf66ada`).
- The `0.1.0-alpha.0` bootstrap archive has the same package files apart from the manifest version
  (`a2f10c1714c339e91c0e49d5343967e5ab92d82b1f4e37d1a2a9aa3ef5d09815`). npm returned `E401`
  for the maintainer session. Staging awaits sign-in.

# Tasks

- [x] Reproduce the RDF source test timeouts and verify the fix on Linux.
- [x] Add tag packaging, archive verification, npm staging and provenance metadata.
- [x] Verify and document the local release candidate.
- [x] Merge the workflow and confirm GitHub CI and release controls.
- [x] Bootstrap the package entry and configure the npm trusted publisher.
- [x] Stage, approve and verify the `0.1.0` registry archive.
- [x] Run Platform delivery qualification with the registry archive.

## 2026-12-09

- PR #2 merged at `ec42965`. The `v0.1.0` Actions run built the archive, passed the unit and
  Chromium host checks, and staged the archive through the reviewed `npm` environment.
  [Release run](https://github.com/linked-archi/workspace/actions/runs/48227770180)
- The first bootstrap rejection left the package unavailable. Restaging the prerelease restored
  the package entry and allowed trusted-publisher creation. npm now has `0.1.0` under `latest`
  and `0.1.0-alpha.0` under `next`. [Public npm release](https://www.npmjs.com/package/@linked.archi/workspace/v/0.1.0)
- The registry and Actions tarballs match byte for byte. The release SHA-256 is
  `88db77791df3de7523fb1695b85c1f1a4eaf635f1645889e8abecd67ccf66ada`. npm integrity matches
  the release job's recorded value. A clean registry install resolved all three exports, and
  `npm audit signatures --omit=dev` passed. The provenance names the same release tag, commit,
  workflow and Actions run.
- Platform's `make qualify-workspace-delivery` and `make qualify-hosted-two-tool` passed with the
  registry archive on Git and RDF4J. These runs used the signed test issuer and disposable OpenSSH.
  The intended forge and deployed sign-in remain part of the hosted Phase B gate.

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

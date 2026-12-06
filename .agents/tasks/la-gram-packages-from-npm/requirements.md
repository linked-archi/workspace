# Requirements

- **LP-1** The workspace installs `@linked.archi/la-gram-canvas` and `@linked.archi/la-gram-session` from the public
  npm registry at one la-gram release's version, exactly, and `@linked.archi/kernel` at the version both name as
  their peer. The lockfile resolves all three from `registry.npmjs.org`.
- **LP-2** `vendor/` keeps no archive of the three. The capability-map, diagram-viewport, report-view and
  view-contracts archives stay until their own publication (PD-15).
- **LP-3** A test fails when one of the three is not an exact registry version, or when the kernel is not the
  version the two packages name as their peer.
- **LP-4** A clean install, typecheck, build, unit tests, host checks, the mock freshness check and the two-tool
  interoperability checks pass on the installed versions. The change log records the versions and the la-gram
  release.

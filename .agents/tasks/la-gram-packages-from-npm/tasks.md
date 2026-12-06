# Tasks

- [x] la-gram 0.6.0 released, with both packages approved on npm (la-gram's `RELEASING.md` › *The packages on npm*).
- [x] `npm install --save-exact @linked.archi/la-gram-canvas@0.6.0 @linked.archi/la-gram-session@0.6.0
  @linked.archi/kernel@0.1.8`; `package.json` and the lockfile name registry versions (LP-1).
- [x] The three archives removed from `vendor/` (LP-2).
- [x] The pin test, `tests/la-gram-packages.test.ts`: fails on the archives, passes on the registry versions (LP-3).
- [x] `npm ci`, typecheck, build, 106 unit tests, 29 host checks, the mock freshness check (its asset digests
  refreshed for the kernel's assets) and 56 two-tool interoperability checks against la-gram 0.6.0's web build
  (LP-4). Meta now spells ArchiMate 4.0's capability question *What realizes each capability?*; the host and
  interoperability checks, and the README, follow.
- [x] `specs/workspace/tasks.md`: the change log with the versions, each package's npm integrity and the la-gram
  release; the kernel 0.1.6 item *Record la-gram's commit for the preview and session* closed, superseded by
  PD-19.

2026-12-05: written. 2026-12-06: done, on the branch `la-gram-packages-from-npm`; rebased onto W05 and checked
with it, W05's platform check included (W05 in `specs/workspace/tasks.md`).

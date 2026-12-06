# Design

`package.json` names the three by version in place of `file:vendor/…`; `npm install --save-exact` writes them and
the lockfile. The kernel's version is the one the two packages name as their peer, so a la-gram release decides it:
the same kernel in both tools, as the two-tool gates need (PD-17). `scripts/kernel-assets.ts` keeps resolving the
session's `site/` through the package's `package.json` export, unchanged.

A pin test in `tests/` reads `package.json` and the lockfile: an exact version for each of the three, resolved
from `https://registry.npmjs.org/`, and the kernel's version equal to both packages' peer.

Until la-gram 0.6.0 is on npm, the workspace keeps the archives. A kernel move before then is an archive move,
recorded in `specs/workspace/tasks.md`, with la-gram's commit.

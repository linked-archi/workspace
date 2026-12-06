# la-gram's packages from npm

Install `@linked.archi/la-gram-canvas`, `@linked.archi/la-gram-session` and `@linked.archi/kernel` from npm, by exact
version, in place of their archives in `vendor/`. From 0.6.0, la-gram releases both packages with each of its own
releases, under its version, staged on npm from its workflow with provenance
([PD-19](../../../../linked-archi-platform/docs/decisions.md#pd-19)). Each names, as its peer, the kernel version
that la-gram release pins.

Decided on 2026-12-05: the workspace takes la-gram's packages from a la-gram release, never from a working tree.
Waits for la-gram 0.6.0 on npm.

- [Requirements](requirements.md)
- [Design](design.md)
- [Tasks](tasks.md)

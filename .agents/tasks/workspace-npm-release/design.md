# Design

Extend Workspace CI to package release tags after its existing checks. Install the archive in a clean
consumer and record SHA-256 and npm integrity. The staging job downloads that artifact and uses
stage-only OIDC permissions. The package manifest names the public Workspace source for provenance.

Use the la-gram embedded-package bootstrap for Workspace's first npm release. A maintainer stages a
distinct prerelease to create the npm package entry, rejects the prerelease, and configures the trusted
publisher before pushing the stable tag.

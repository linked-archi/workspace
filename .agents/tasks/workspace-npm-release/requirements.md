# Requirements

1. Workspace CI passes on the Linux runner, including the RDF source tests and Chromium host checks.
2. A release tag matches the package version and produces one tested npm archive with recorded checksums.
3. GitHub Actions stages those bytes through npm trusted publishing in the reviewed `npm` environment.
4. A maintainer compares the staged bytes with the CI artifact, approves them on npm, and verifies the registry download.
5. Platform verifies pinned delivery using the registry archive.

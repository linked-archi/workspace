# Releasing Workspace

The GitHub workflow builds and tests the source at the release tag. It packs one npm archive,
checks it in a clean consumer and records SHA-256 and npm integrity. The staging job downloads
that archive and uses npm trusted publishing with provenance. The reviewer approves the GitHub
job and a maintainer approves publication on npm with 2FA. The workflow also drafts the release on GitHub,
with the version's entry in `CHANGELOG.md` as its text.

## Set up the first release

1. In GitHub, check the `npm` environment for its required reviewer and a deployment policy that
   admits `v*` tags only. With one maintainer, allow that reviewer to approve their own run.
2. From a signed-in npm maintainer session, stage a distinct Workspace prerelease such as
   `0.1.0-alpha.0` under `next`. This creates the npm package entry and its public `0.0.0-stage`
   placeholder. Keep the prerelease staged until the first stable version is installable.
   Rejecting the only staged version can remove the package entry before trust is configured.
3. In npm, open the settings for `@linked.archi/workspace`. Add a GitHub Actions trusted publisher
   with organization `linked-archi`, repository `workspace`, workflow `ci.yml` and environment `npm`.
   Leave direct publishing and dist-tag management disabled. Configure trust just before the
   first tag run since unused configurations expire after two days.
   [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)

To prepare the one-time bootstrap archive, set `release_archive` to a verified local `0.1.0`
tarball. Repack its files with the distinct prerelease version.

```sh
bootstrap_dir=$(mktemp -d)
tar -xzf "$release_archive" -C "$bootstrap_dir"
(cd "$bootstrap_dir/package" && npm pkg set version=0.1.0-alpha.0 &&
  npm pack --ignore-scripts --pack-destination "$bootstrap_dir")
```

With Node 22.14 or later and npm 11.15 or later, stage the bootstrap package.

```sh
npm login --scope=@linked.archi --registry=https://registry.npmjs.org/
npm stage publish "$bootstrap_dir/linked.archi-workspace-0.1.0-alpha.0.tgz" --access public --tag next \
  --registry=https://registry.npmjs.org/
npm stage list @linked.archi/workspace --registry=https://registry.npmjs.org/
```

Once the stable version is publicly installable, reject the bootstrap prerelease if it is still
staged. Set `bootstrap_stage_id` to the ID for `0.1.0-alpha.0` and run
`npm stage reject "$bootstrap_stage_id" --registry=https://registry.npmjs.org/`.
[npm staged publishing](https://docs.npmjs.com/staged-publishing/)

## Publish a version

1. Set the version in `package.json` and `package-lock.json`. In `CHANGELOG.md`, turn `## Unreleased` into
   `## <version> — <date>`, with a date such as 2027-01-31, and leave an empty `## Unreleased` above it. Read the
   entry as its release will show it with `node scripts/release-notes.mjs <version>`. Merge the release source into
   `main` and wait for CI on that commit. A version is released only while `package.json` has no
   `overrides`: a project installing the archive would not get them, so the release script refuses
   to pack one (PD-22).
2. Pull `main` and push an annotated `v<version>` tag on the selected release commit. The npm
   distribution tag is `latest` for stable releases and `next` for prereleases.
3. In GitHub Actions, download the run's `workspace-npm` artifact. It contains the npm tarball,
   `SHA256SUMS` and `npm-integrity.txt`. Review the build and approve the `npm` deployment to
   stage these bytes.
4. Read the stage ID, download the staged archive and compare it with the GitHub Actions
   artifact. Approve with 2FA when the files match.
5. Download the published version and compare it with the same artifact. Check the registry
   integrity against the Actions summary and confirm provenance on npm.
6. Publish the draft of the release on GitHub. The workflow made it when it staged the package:
   `gh release edit v<version> -R linked-archi/workspace --draft=false`.
7. Run Platform's pinned Workspace qualification with the registry archive and its recorded
   SHA-256. Keep that archive and its release evidence for deployment.
   [Platform qualification](https://github.com/linked-archi/platform/blob/main/docs/hosted-foundation.md#serve-a-pinned-workspace-build)

```sh
git switch main
git pull --ff-only origin main
git tag -a v0.1.0 -m "Release Workspace 0.1.0"
git push origin refs/tags/v0.1.0
```

After GitHub stages the package, set `release_archive` to the full path of the CI tarball and
`stage_id` to the matching ID from `npm stage list @linked.archi/workspace`.

```sh
staged_dir=$(mktemp -d)
(cd "$staged_dir" && npm stage download "$stage_id" --registry=https://registry.npmjs.org/)
cmp "$release_archive" "$staged_dir/linked.archi-workspace-0.1.0-$stage_id.tgz" &&
  npm stage approve "$stage_id" --registry=https://registry.npmjs.org/

registry_dir=$(mktemp -d)
npm pack @linked.archi/workspace@0.1.0 --ignore-scripts \
  --pack-destination "$registry_dir" --registry=https://registry.npmjs.org/
cmp "$release_archive" "$registry_dir/linked.archi-workspace-0.1.0.tgz"
npm view @linked.archi/workspace@0.1.0 dist.integrity --registry=https://registry.npmjs.org/
```

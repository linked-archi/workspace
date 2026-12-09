#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage: bash scripts/prepare-npm-release.sh <artifact-directory>" >&2
  exit 2
fi

mkdir -p "$1"
release_dir="$(cd "$1" && pwd)"
cd "$(dirname "$0")/.."
workspace="$PWD"
version="$(node -p 'require("./package.json").version')"
archive="linked.archi-workspace-$version.tgz"
npm pack --ignore-scripts --pack-destination "$release_dir"

consumer="$(mktemp -d)"
trap 'rm -r -- "$consumer"' EXIT
cd "$consumer"
npm init --yes > /dev/null
npm install --ignore-scripts "$release_dir/$archive"

# The archive must contain the same chunks, workers, assets and WASM exercised by the host checks.
diff -qr "$workspace/dist" node_modules/@linked.archi/workspace/dist
node --input-type=module - "$version" <<'NODE'
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const name = '@linked.archi/workspace';
const root = new URL(`./node_modules/${name}/`, import.meta.url);
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
assert.equal(manifest.name, name);
assert.equal(manifest.version, process.argv[2]);
for (const subpath of ['.', './vue', './testing']) {
  const entry = manifest.exports[subpath];
  const resolved = import.meta.resolve(name + subpath.slice(1));
  assert.equal(resolved, new URL(entry.import, root).href);
  await access(new URL(resolved));
  await access(new URL(entry.types, root));
}
NODE

cd "$release_dir"
shasum -a 256 "$archive" | tee SHA256SUMS
printf 'sha512-%s\n' "$(openssl dgst -sha512 -binary "$archive" | openssl base64 -A)" | tee npm-integrity.txt

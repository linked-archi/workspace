// Prints a version's entry of CHANGELOG.md as the text of its release on GitHub.
// Usage: node scripts/release-notes.mjs <version>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Returns the text below the heading of the version, such as "## 0.2.0 — 2027-01-31".
 * Throws if the changelog has no such heading with a date, or nothing below it.
 */
export function changelogEntry(changelog, version) {
  const entry = changelog.split(/^## /m).slice(1)
    .find((text) => text.split('\n', 1)[0].startsWith(`${version} — `));
  if (!entry || !/ — \d{4}-\d{2}-\d{2}$/.test(entry.split('\n', 1)[0].trimEnd())) {
    throw new Error(`CHANGELOG.md has no entry headed "## ${version} — " and a date such as 2027-01-31.`);
  }
  const text = entry.slice(entry.indexOf('\n') + 1).trim();
  if (!text) throw new Error(`The entry of ${version} in CHANGELOG.md is empty.`);
  return text;
}

/**
 * Joins the wrapped lines of each paragraph and list item, because GitHub shows every line break in the text of a
 * release. Headings, tables and code blocks keep their lines.
 */
export function unwrap(markdown) {
  const lines = [];
  let code = false;
  // Whether the next line can continue the last one.
  let open = false;
  for (const line of markdown.split('\n')) {
    const fence = /^\s*```/.test(line);
    if (fence) code = !code;
    if (fence || code || !line.trim() || /^(#|\|)/.test(line)) {
      lines.push(line);
      open = false;
    } else if (open && !/^\s*([-*]|\d+\.) /.test(line)) {
      lines[lines.length - 1] += ` ${line.trim()}`;
    } else {
      lines.push(line);
      open = true;
    }
  }
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error('Usage: node scripts/release-notes.mjs <version>');
    const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
    console.log(unwrap(changelogEntry(changelog, process.argv[2])));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

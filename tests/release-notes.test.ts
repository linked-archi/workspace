// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- a plain script of the release workflow, without types
import { changelogEntry, unwrap } from '../scripts/release-notes.mjs';

const changelog = `# Changelog

## Unreleased

- Not released yet.

## 0.2.0 — 2027-01-31

### Added

- **A list** that goes on
  in the next line.
- Another item.

\`\`\`sh
npm install
npm test
\`\`\`

## 0.2.0-rc.1 — 2027-01-20

Earlier.

## 0.1.1

No date.
`;

describe('the text of a release', () => {
  it('is the entry of that version alone', () => {
    const entry = changelogEntry(changelog, '0.2.0');
    expect(entry).toMatch(/^### Added/);
    expect(entry).not.toContain('Not released yet');
    expect(entry).not.toContain('Earlier');
    expect(changelogEntry(changelog, '0.2.0-rc.1')).toBe('Earlier.');
  });

  it('is refused for a version without an entry or without a date', () => {
    expect(() => changelogEntry(changelog, '0.3.0')).toThrow('no entry headed "## 0.3.0 — "');
    expect(() => changelogEntry(changelog, '0.1.1')).toThrow('no entry headed');
    expect(() => changelogEntry('## 0.4.0 — 2027-02-01\n\n## 0.3.0 — 2027-01-01\n\nText', '0.4.0')).toThrow('is empty');
  });

  it('has each paragraph and list item on one line, and code as it is written', () => {
    expect(unwrap(changelogEntry(changelog, '0.2.0'))).toBe(
      '### Added\n\n- **A list** that goes on in the next line.\n- Another item.\n\n```sh\nnpm install\nnpm test\n```');
  });

  it('can be made from the entry of the version that is on npm', () => {
    const own = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
    expect(unwrap(changelogEntry(own, '0.1.0'))).toContain('npm install @linked.archi/workspace@0.1.0');
  });
});

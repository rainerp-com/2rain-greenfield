import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

/**
 * RULE ZERO (AGENTS.md; owner, 27 December 2026): general blocks only.
 *
 * A hand-made page cannot exist without a heading written in the web code or
 * an address the web code reads. Both are counted from the source here. Today's
 * hand-made pages are listed as debt; the list may only shrink.
 *
 * If this test is red because of your page: do not add a line to the list.
 * Build the general block, then make the page from it in Customize.
 */
interface Baseline {
  readonly headings: Readonly<
    Record<string, { readonly now: number; readonly accepted: number }>
  >;
  readonly handMadePages: Readonly<
    Record<
      string,
      {
        readonly page: string;
        readonly replacedBy: string;
        readonly acceptedIn?: string;
      }
    >
  >;
  readonly addresses: readonly string[];
}

const WEB_ROOT = 'apps/web/src';
const HEADING = /<h1\b|\bbuyingHeading\(/gu;
const ADDRESS =
  /searchParams\s*\.\s*(?:has|get|getAll)\(\s*('[^']*'|[A-Za-z_][\w.]*)\s*,?\s*\)|pathname\s*[!=]==\s*('[^']*')/gu;
const PAGE_MARKUP = /<(?:h1|h2|table|tr|td|button)\b/u;

const baseline = JSON.parse(
  readFileSync('test/architecture/general-blocks.baseline.json', 'utf8'),
) as Baseline;

function sources(root: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const entry of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !/\.tsx?$/u.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name).replaceAll('\\', '/');
    found.set(path, readFileSync(path, 'utf8'));
  }
  return found;
}

function problemsOf(
  web: ReadonlyMap<string, string>,
  listed: Baseline,
): string[] {
  const problems: string[] = [];
  const read = new Set<string>();
  for (const [file, text] of web) {
    const headings = [...text.matchAll(HEADING)].length;
    const allowed = listed.headings[file] ?? { accepted: 0, now: 0 };
    if (headings > allowed.accepted)
      problems.push(
        `${file}: a new page heading is written by hand (${headings}, allowed ${allowed.accepted})`,
      );
    if (headings < allowed.now)
      problems.push(
        `${file}: ${headings} headings are left: lower the list from ${allowed.now}`,
      );
    for (const match of text.matchAll(ADDRESS))
      read.add(match[1] ?? match[2] ?? '');
  }
  const known = new Set([
    ...listed.addresses,
    ...Object.keys(listed.handMadePages),
  ]);
  for (const address of read)
    if (!known.has(address))
      problems.push(`a new page address is read by hand: ${address}`);
  for (const [address, page] of Object.entries(listed.handMadePages))
    if (!read.has(address) && page.acceptedIn === undefined)
      problems.push(`“${page.page}” is gone: take ${address} off the list`);
  return problems;
}

const web = sources(WEB_ROOT);

test('RULE ZERO: no page is made by hand; the list of old ones only shrinks', () => {
  assert.ok(web.size > 20, 'the web sources were read');
  assert.deepEqual(problemsOf(web, baseline), []);
});

test('RULE ZERO: a new heading, a new address and a removed page are each seen', () => {
  const withPage = (text: string): string[] =>
    problemsOf(new Map([...web, [`${WEB_ROOT}/new-page.ts`, text]]), baseline);
  assert.equal(withPage('`<h1>Pay the drivers</h1>`').length, 1);
  assert.equal(withPage("url.searchParams.has('payDrivers')").length, 1);
  assert.equal(withPage('url.searchParams.get(\n  PAY_DRIVERS,\n)').length, 1);
  assert.equal(withPage("url.pathname === '/drivers'").length, 1);
  assert.ok(
    problemsOf(new Map(), baseline).some((line) => line.includes('is gone')),
  );
});

test('RULE ZERO: an engine brings no page of its own', () => {
  for (const root of ['packages/postgres-provider/src', 'packages/domain/src'])
    for (const [file, text] of sources(root))
      assert.doesNotMatch(text, PAGE_MARKUP, `${file} writes page markup`);
});

test('RULE ZERO stands first in the doctrine and in the review', () => {
  const doctrine = readFileSync('AGENTS.md', 'utf8');
  const first = doctrine.indexOf('\n## ');
  assert.match(
    doctrine.slice(first, first + 80),
    /RULE ZERO: GENERAL BLOCKS ONLY/u,
  );
  for (const file of [
    'CLAUDE.md',
    '.agents/skills/review-tiers/SKILL.md',
    '.agents/skills/mission-cadence/SKILL.md',
    '.agents/skills/ux-grammar/SKILL.md',
  ])
    assert.match(readFileSync(file, 'utf8'), /RULE ZERO/u, file);
});

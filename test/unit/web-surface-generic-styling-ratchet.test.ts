import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

import {
  createArchitectureFixture,
  removeArchitectureFixture,
} from '../helpers/architecture-fixture.js';
import { WEB_SURFACE_GENERIC_STYLING_BASELINE } from './web-surface-generic-styling.baseline.js';

/**
 * VISUAL-DESIGN §1.2 (owner rule 2026-12-06): the look is keyed by surface
 * role, field kind, tone, density and cell role — never by a record type,
 * module, screen or field. A record type an owner builds in Customize has a
 * name nobody can know in advance, so styling that names a first-party one is
 * styling that type will never get.
 *
 * The scan reads the shared stylesheet, the token block and every generic
 * renderer, and finds three kinds of naming:
 *  - `css`: a class or id in a CSS selector, or a `[name=…]`/`[value=…]`
 *    attribute selector (a control's name or value is a field or action id);
 *  - `class`: a class name a renderer emits (`class="…"`, `classList`);
 *  - `compare`: a renderer branch comparing against a definition name or a
 *    qualified definition id (`=== '…'`, `case '…':`), or a qualified
 *    definition id literal anywhere in a renderer's code;
 *  - `file`: a renderer file named after a definition name.
 * A name is any entity, surface, module or field local name in the authored
 * application, in snake or kebab form, plus the business words in the baseline.
 * Today's hits are the baseline; it may only shrink.
 */

interface StylingHit {
  readonly file: string;
  readonly rule: 'class' | 'compare' | 'css' | 'file';
  readonly token: string;
}

type StylingViolation =
  | 'GENERIC_STYLING_NEW_HIT'
  | 'GENERIC_STYLING_NO_SOURCES'
  | 'GENERIC_STYLING_NO_VOCABULARY'
  | 'GENERIC_STYLING_UNRECORDED_DECREASE';

const QUALIFIED_DEFINITION_ID =
  /[a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)*:(?:entity|surface|module|field|operation|lifecycle)\.[a-z0-9_.]+/gu;

function definitionVocabulary(root: string): ReadonlySet<string> {
  const names = new Set<string>(
    WEB_SURFACE_GENERIC_STYLING_BASELINE.businessWords,
  );
  for (const source of WEB_SURFACE_GENERIC_STYLING_BASELINE.vocabularySources) {
    const text = readFileSync(resolve(root, source), 'utf8');
    for (const match of text.matchAll(
      /[a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)*:(?:entity|surface|module|field)\.([a-z0-9_]+)/gu,
    )) {
      names.add(match[1]!);
    }
  }
  return names;
}

function words(token: string): readonly string[] {
  return token
    .replace(/([a-z0-9])([A-Z])/gu, '$1_$2')
    .toLowerCase()
    .split(/[-_]+/u)
    .filter(Boolean);
}

/** True when the token's words contain a vocabulary name's words in a row. */
function namesDefinition(
  token: string,
  vocabulary: ReadonlySet<string>,
): boolean {
  const tokenWords = words(token);
  for (const name of vocabulary) {
    const nameWords = words(name);
    for (let i = 0; i + nameWords.length <= tokenWords.length; i += 1) {
      if (nameWords.every((word, j) => tokenWords[i + j] === word)) return true;
    }
  }
  return false;
}

/** Drops block and line comments so prose never counts as styling. */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//gu, ' ')
    .replace(/(^|[^:\\'"`])\/\/[^\n]*/gu, '$1');
}

function scanFiles(root: string): readonly string[] {
  const { renderers, stylesheets, sourceRoot } =
    WEB_SURFACE_GENERIC_STYLING_BASELINE;
  const sectionRenderers = readdirSync(resolve(root, sourceRoot))
    .filter((name) => name.endsWith('-section.ts'))
    .map((name) => `${sourceRoot}/${name}`);
  return [...new Set([...stylesheets, ...renderers, ...sectionRenderers])]
    .filter((file) => {
      try {
        readFileSync(resolve(root, file));
        return true;
      } catch {
        return false;
      }
    })
    .toSorted();
}

function observeGenericStyling(root = process.cwd()): {
  readonly filesRead: number;
  readonly hits: readonly StylingHit[];
  readonly vocabularySize: number;
} {
  const vocabulary = definitionVocabulary(root);
  const files = scanFiles(root);
  const hits: StylingHit[] = [];
  const stylesheets = new Set<string>(
    WEB_SURFACE_GENERIC_STYLING_BASELINE.stylesheets,
  );
  for (const file of files) {
    const text = code(readFileSync(join(root, file), 'utf8'));
    const base = file.slice(file.lastIndexOf('/') + 1).replace(/\.ts$/u, '');
    if (
      base.endsWith('-section') &&
      namesDefinition(base.replace(/-section$/u, ''), vocabulary)
    ) {
      hits.push({ file, rule: 'file', token: base });
    }
    if (stylesheets.has(file)) {
      for (const match of text.matchAll(
        /(?<![0-9A-Za-z_\-:/])[.#]([A-Za-z_][A-Za-z0-9_-]*)/gu,
      )) {
        if (namesDefinition(match[1]!, vocabulary))
          hits.push({ file, rule: 'css', token: `.${match[1]!}` });
      }
      for (const match of text.matchAll(
        /\[(name|value)=["']?([^\]"']+)["']?\]/gu,
      )) {
        hits.push({ file, rule: 'css', token: `[${match[1]!}=${match[2]!}]` });
      }
      continue;
    }
    for (const match of text.matchAll(
      /\bclass(?:Name)?=\\?["']([^"'\\]*)\\?["']|classList\.(?:add|toggle|remove|contains)\(\s*['"`]([^'"`]+)['"`]/gu,
    )) {
      for (const token of (match[1] ?? match[2] ?? '').split(/\s+/u)) {
        if (token && !token.includes('$') && namesDefinition(token, vocabulary))
          hits.push({ file, rule: 'class', token });
      }
    }
    for (const match of text.matchAll(
      /(?:[!=]==\s*|\bcase\s+)(['"`])([^'"`]+)\1|(['"`])([^'"`]+)\3\s*[!=]==/gu,
    )) {
      const value = match[2] ?? match[4] ?? '';
      if (vocabulary.has(value) || vocabulary.has(value.replace(/-/gu, '_')))
        hits.push({ file, rule: 'compare', token: value });
    }
    for (const match of text.matchAll(QUALIFIED_DEFINITION_ID)) {
      hits.push({ file, rule: 'compare', token: match[0] });
    }
  }
  return { filesRead: files.length, hits, vocabularySize: vocabulary.size };
}

function hitCounts(hits: readonly StylingHit[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const hit of hits) {
    const key = `${hit.file} ${hit.rule} ${hit.token}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );
}

function checkGenericStyling(
  observation: ReturnType<typeof observeGenericStyling>,
): readonly StylingViolation[] {
  const violations: StylingViolation[] = [];
  if (observation.filesRead === 0)
    violations.push('GENERIC_STYLING_NO_SOURCES');
  if (observation.vocabularySize === 0)
    violations.push('GENERIC_STYLING_NO_VOCABULARY');
  const observed = hitCounts(observation.hits);
  const baseline: Readonly<Record<string, number>> =
    WEB_SURFACE_GENERIC_STYLING_BASELINE.hits;
  if (
    Object.entries(observed).some(
      ([key, count]) => count > (baseline[key] ?? 0),
    )
  ) {
    violations.push('GENERIC_STYLING_NEW_HIT');
  }
  if (
    Object.entries(baseline).some(
      ([key, count]) => (observed[key] ?? 0) < count,
    )
  ) {
    violations.push('GENERIC_STYLING_UNRECORDED_DECREASE');
  }
  return violations;
}

function fixture(injections: Record<string, string>): string {
  const { renderers, stylesheets, sourceRoot, vocabularySources } =
    WEB_SURFACE_GENERIC_STYLING_BASELINE;
  const files: Record<string, string> = {};
  const sectionRenderers = readdirSync(resolve(sourceRoot))
    .filter((name) => name.endsWith('-section.ts'))
    .map((name) => `${sourceRoot}/${name}`);
  for (const file of [
    ...stylesheets,
    ...renderers,
    ...sectionRenderers,
    ...vocabularySources,
  ]) {
    files[file] = readFileSync(resolve(file), 'utf8');
  }
  return createArchitectureFixture({ ...files, ...injections });
}

test('VISUAL V12: styling and generic renderers name no record type, module, screen or field beyond the shrinking baseline', () => {
  const observation = observeGenericStyling();
  assert.ok(
    observation.filesRead >= 6,
    'the stylesheet and renderers are read',
  );
  // Without vocabulary the scan passes vacuously; the authored app declares
  // dozens of record types, so a tiny count means the source moved.
  assert.ok(
    observation.vocabularySize > 300,
    `vocabulary of ${String(observation.vocabularySize)} names read`,
  );
  assert.deepEqual(
    hitCounts(observation.hits),
    WEB_SURFACE_GENERIC_STYLING_BASELINE.hits,
    'a new hit must be styled by kind/role instead; a removed one must leave the baseline in the same commit',
  );
  assert.deepEqual(checkGenericStyling(observation), []);
});

test('V12 red: a stylesheet rule keyed by a record type is found', () => {
  const path = 'apps/web/src/ledger-styles.ts';
  const root = fixture({
    [path]: readFileSync(resolve(path), 'utf8').replace(
      '.muted{color:var(--muted)}',
      '.muted{color:var(--muted)}.sales-order-header h1{font-weight:700}',
    ),
  });
  try {
    const observation = observeGenericStyling(root);
    assert.ok(
      observation.hits.some(
        (hit) =>
          hit.file === path &&
          hit.rule === 'css' &&
          hit.token === '.sales-order-header',
      ),
    );
    assert.deepEqual(checkGenericStyling(observation), [
      'GENERIC_STYLING_NEW_HIT',
    ]);
  } finally {
    removeArchitectureFixture(root);
  }
});

test('V12 red: a renderer branch on a surface id, and a class named after a field, are found', () => {
  const path = 'apps/web/src/component-registry.ts';
  const root = fixture({
    [path]: `${readFileSync(resolve(path), 'utf8')}\nexport function v12Probe(id: string): string {\n  if (id === 'northstar.app:surface.party_form') return '<div class="item-sku-box"></div>';\n  return id === 'party' ? 'x' : '';\n}\n`,
  });
  try {
    const observation = observeGenericStyling(root);
    const mine = observation.hits.filter((hit) => hit.file === path);
    for (const expected of [
      { rule: 'compare', token: 'northstar.app:surface.party_form' },
      { rule: 'class', token: 'item-sku-box' },
      { rule: 'compare', token: 'party' },
    ]) {
      assert.ok(
        mine.some(
          (hit) => hit.rule === expected.rule && hit.token === expected.token,
        ),
        `${expected.rule} ${expected.token}`,
      );
    }
    assert.deepEqual(checkGenericStyling(observation), [
      'GENERIC_STYLING_NEW_HIT',
    ]);
  } finally {
    removeArchitectureFixture(root);
  }
});

test('V12 red: a removed hit must leave the baseline in the same commit', () => {
  const path = 'apps/web/src/ledger-styles.ts';
  const root = fixture({
    [path]: readFileSync(resolve(path), 'utf8').replaceAll(
      'customer-statement-actions',
      'statement-actions-block',
    ),
  });
  try {
    assert.deepEqual(checkGenericStyling(observeGenericStyling(root)), [
      'GENERIC_STYLING_UNRECORDED_DECREASE',
    ]);
  } finally {
    removeArchitectureFixture(root);
  }
});

test('V12 red: generic kind and role hooks are not mistaken for definition names', () => {
  const path = 'apps/web/src/ledger-styles.ts';
  const root = fixture({
    [path]: readFileSync(resolve(path), 'utf8').replace(
      '.muted{color:var(--muted)}',
      '.muted{color:var(--muted)}.form-header__title{font-weight:600}[data-field-kind=money]{text-align:right}',
    ),
  });
  try {
    assert.deepEqual(checkGenericStyling(observeGenericStyling(root)), []);
  } finally {
    removeArchitectureFixture(root);
  }
});

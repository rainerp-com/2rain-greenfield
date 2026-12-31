import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

/**
 * ONE-COPY-1: a rule that is written once is cured once. This test counts, by
 * file, the places that work out an exact amount by hand where a shared
 * function does it, and compares them with `one-copy.baseline.json`.
 *
 * It ONLY LISTS while `strict` is false in the baseline: what is new or gone is
 * told as a diagnostic and nothing turns red. It sees these spellings and no
 * others: a copy that is written another way is the reviewer's to find.
 */
const SHARED = 'packages/canonical-model/src/money-text.ts';
const KINDS: Readonly<Record<string, { pattern: RegExp; use: string }>> = {
  'units to text': {
    pattern:
      /\.padStart\(\s*(?:3|18|19|\w+ \+ 1|scale|places|\w*(?:SCALE|PLACES))\s*,\s*'0'\s*,?\s*\)|% 100n\)(?:\.toString\(\))?\s*\.padStart\(\s*2\s*,\s*'0'\s*\)/gu,
    use: 'minorText or trimmedText',
  },
  'digits in groups': {
    pattern: /\/\\B\(\?=\((?:\?:)?\\d\{3\}\)\+/gu,
    use: 'moneyText or groupedText',
  },
  'text to units': {
    pattern: /\/\^\(-\?\)\(\\d\+\)\(\?:\\\.\(\\d(?:\+|\{[\d,]+\})\)/gu,
    use: 'readMinor',
  },
};
type Counts = Readonly<Record<string, Readonly<Record<string, number>>>>;
interface Baseline {
  readonly strict: boolean;
  readonly places: Counts;
}
const baseline = JSON.parse(
  readFileSync('test/architecture/one-copy.baseline.json', 'utf8'),
) as Baseline;

function sources(): Map<string, string> {
  const found = new Map<string, string>();
  for (const root of ['packages', 'apps'])
    for (const own of readdirSync(root))
      for (const entry of readdirSync(join(root, own), {
        withFileTypes: true,
      })) {
        if (!entry.isDirectory() || entry.name !== 'src') continue;
        const at = join(root, own, 'src');
        for (const file of readdirSync(at, {
          recursive: true,
          withFileTypes: true,
        })) {
          if (!file.isFile() || !/\.tsx?$/u.test(file.name)) continue;
          const path = join(file.parentPath, file.name).replaceAll('\\', '/');
          found.set(path, readFileSync(path, 'utf8'));
        }
      }
  return found;
}

function count(files: ReadonlyMap<string, string>): Counts {
  const all: Record<string, Record<string, number>> = {};
  for (const [file, text] of files) {
    if (file === SHARED) continue;
    for (const [kind, { pattern }] of Object.entries(KINDS)) {
      const times = [...text.matchAll(pattern)].length;
      if (times) (all[kind] ??= {})[file] = times;
    }
  }
  return all;
}

/** What a strict check would say, in words. */
function differences(now: Counts, listed: Counts): string[] {
  return Object.entries(KINDS).flatMap(([kind, { use }]) => {
    const [seen, known] = [now[kind] ?? {}, listed[kind] ?? {}];
    return [...new Set([...Object.keys(seen), ...Object.keys(known)])]
      .sort()
      .flatMap((file) => {
        const [is, was] = [seen[file] ?? 0, known[file] ?? 0];
        if (is > was)
          return [`new ${kind}: ${file} (${was} to ${is}). Use ${use}.`];
        return is < was
          ? [`gone, lower the list: ${kind}, ${file} (${was} to ${is}).`]
          : [];
      });
  });
}

const files = sources();

test('amounts worked out by hand: what is new is listed', (t) => {
  assert.ok(files.size > 500, 'the sources were read');
  assert.ok(files.has(SHARED), 'the shared functions are where this says');
  const found = differences(count(files), baseline.places);
  for (const one of found) t.diagnostic(one);
  if (baseline.strict) assert.deepEqual(found, []);
});

test('each spelling is seen, and the shared file is not counted', () => {
  const copies = {
    'units to text': [
      "const d = cents.toString().padStart(3, '0');",
      "const d = String(units).padStart(19, '0');",
      "const d = value.toString().padStart(scale + 1, '0');",
      "const d = String(units % scale).padStart(18, '0');",
      "const d = (units % scale).toString().padStart(QUANTITY_SCALE, '0');",
      "const d = String(cents % 100n).padStart(2, '0');",
      "const d = (cents % 100n).toString().padStart(2, '0');",
    ],
    'digits in groups': [
      String.raw`whole.replace(/\B(?=(\d{3})+$)/gu, ',')`,
      String.raw`whole.replace(/\B(?=(?:\d{3})+(?=\.))/gu, ',')`,
    ],
    'text to units': [
      String.raw`/^(-?)(\d+)(?:\.(\d+))?$/u.exec(value)`,
      String.raw`/^(-?)(\d+)(?:\.(\d{1,2})0*)?$/u.exec(value)`,
    ],
  };
  const file = 'packages/runtime/src/made-up.ts';
  for (const [kind, spellings] of Object.entries(copies))
    for (const text of spellings) {
      assert.deepEqual(count(new Map([[file, text]])), {
        [kind]: { [file]: 1 },
      });
      assert.deepEqual(count(new Map([[SHARED, text]])), {});
    }
  assert.deepEqual(
    count(new Map([[file, "String(hour).padStart(2, '0')"]])),
    {},
    'a clock is no amount',
  );
});

test('a new copy, one more in an old file and one that is gone are told', () => {
  const kind = 'text to units';
  assert.deepEqual(
    differences(
      { [kind]: { 'a.ts': 1, 'b.ts': 2 } },
      { [kind]: { 'b.ts': 1, 'c.ts': 1 } },
    ),
    [
      `new ${kind}: a.ts (0 to 1). Use readMinor.`,
      `new ${kind}: b.ts (1 to 2). Use readMinor.`,
      `gone, lower the list: ${kind}, c.ts (1 to 0).`,
    ],
  );
  assert.deepEqual(differences(baseline.places, baseline.places), []);
});

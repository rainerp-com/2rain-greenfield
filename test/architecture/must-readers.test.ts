/**
 * CHANGE-MUST: who reads whether something is required, in the program and in
 * the database. A box that older records may lack is one that MAY be empty, so
 * whoever trusts "required" as "every record has it" is right about it; whoever
 * asks a NEW record for something has to call `mustBeGiven`. This finds every
 * reader by itself. A new one says here what it is, one number for each sort:
 *
 * - `every`: trusts that every record has it. It must not call the mark.
 * - `contract`: reads what the act asks for; the compiler wrote the mark into it.
 * - `stored`: reads the column or the design's shape in the database.
 * - `change`: makes or compares designs.
 * - `own`: something of its own that is called required: a question, a choice.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const SORTS = ['every', 'contract', 'stored', 'change', 'own'] as const;
type Readers = Readonly<
  Record<string, Partial<Record<(typeof SORTS)[number], number>>>
>;
const IN_PROGRAM =
  /\.presence\b|\bpresence\s*[!=]==|\.required\b|\.nullable\b(?!\()|\brequiredAfterTightening\b/u;
const IN_DATABASE = /'required'|,required\}|\bnullable\b|'presence'/u;
const COMMENT = /^(?:\/\/|\*|\/\*|--)/u;

const readersIn = (text: string, database: boolean): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(
      (line) =>
        !COMMENT.test(line) && (database ? IN_DATABASE : IN_PROGRAM).test(line),
    );

function* files(directory: string): Generator<string> {
  for (const name of readdirSync(directory).toSorted()) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      if (name !== 'node_modules' && name !== 'dist') yield* files(path);
    } else if (/(?<!\.test|\.d)\.ts$|\.sql$/u.test(name)) yield path;
  }
}
const found = (): Map<string, string[]> =>
  new Map(
    [
      'db/migrations',
      ...['packages', 'apps'].flatMap((root) =>
        readdirSync(root)
          .map((name) => join(root, name, 'src'))
          .filter((path) => statSync(path, { throwIfNoEntry: false })),
      ),
    ]
      .flatMap((root) => [...files(root)])
      .map(
        (path) =>
          [
            path,
            readersIn(readFileSync(path, 'utf8'), path.endsWith('.sql')),
          ] as const,
      )
      .filter(([, lines]) => lines.length)
      .map(([path, lines]) => [path, lines]),
  );

test('every reader of "required" says what it takes it for', () => {
  const said = JSON.parse(
    readFileSync('test/fixtures/must-readers.json', 'utf8'),
  ) as Readers;
  const there = found();
  const wrong: string[] = [];
  for (const path of new Set([...there.keys(), ...Object.keys(said)])) {
    const lines = there.get(path) ?? [];
    const own = said[path] ?? {};
    assert.ok(
      Object.keys(own).every((sort) =>
        (SORTS as readonly string[]).includes(sort),
      ),
      path,
    );
    const count = Object.values(own).reduce((sum, many) => sum + many, 0);
    if (count !== lines.length)
      wrong.push(
        `${path}: ${String(lines.length)} read it, ${String(count)} are said:\n    ${lines.join('\n    ')}`,
      );
  }
  assert.deepEqual(
    wrong,
    [],
    `Does it ask a NEW record for something? Then call mustBeGiven (older-may-lack.ts). Else say in test/fixtures/must-readers.json what it takes "required" for.\n${wrong.join('\n')}`,
  );
});

test('a new reader is found, in both languages', () => {
  assert.equal(
    readersIn("  if (field.presence === 'required') sum(field);", false).length,
    1,
  );
  assert.equal(readersIn('  if (link.required) join(link);', false).length, 1);
  assert.equal(
    readersIn("  -- 'required'\n AND r->>'required'='true'", true).length,
    1,
  );
  assert.equal(readersIn('  mustBeGiven(field)', false).length, 0);
});

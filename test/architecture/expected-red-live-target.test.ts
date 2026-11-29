import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

test('the cross-release fill control mutates the installed claim reader', () => {
  const manifest = JSON.parse(
    readFileSync('test/evidence/X29-S1-LINE-FILL.expected-red.json', 'utf8'),
  ) as { entries: { file: string; original: string }[] };
  const revisions = readdirSync('db/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const ddl =
    /\b(?:CREATE(?:\s+OR\s+REPLACE)?|DROP)\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?north_star_internal\.line_fill_claims\s*\(/giu;
  let live = '';
  let body = '';
  for (const file of revisions) {
    const sql = readFileSync('db/migrations/' + file, 'utf8');
    for (const match of sql.matchAll(ddl)) {
      live = 'db/migrations/' + file;
      body = /^drop/i.test(match[0])
        ? ''
        : sql.slice(match.index).split('$$;')[0]!;
    }
  }
  const control = manifest.entries.find((entry) =>
    entry.file.startsWith('db/migrations/'),
  );
  assert.ok(control);
  assert.equal(live, control.file);
  assert.ok(
    body.includes(control.original),
    'the mutation must change the live function',
  );
});

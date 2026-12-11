/**
 * FX-1 fix round, ruling item 1 (FX-1-review finding 1). 0143 replaces the one
 * ledger writer, and so do ME-3a and REVERSE-1, which land first; the train
 * integrator re-cuts 0143 on their bodies. That is safe only if 0143's writer is
 * 0103's body plus a patch whose every hunk is marked: each change is a
 * `-- FX-1 {` ... `-- FX-1 }` block, preceded by the 0103 lines it replaces as
 * `-- FX-1 was: <line>`. Dropping the blocks and un-commenting the `was` lines
 * must give 0103's body byte for byte, so no unmarked edit can hide in the
 * writer and be lost (or carried silently) at the hand-merge.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const START =
  'CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(';
const END = 'RETURN entry; END $$;';

function writerBody(prefix: string): string[] {
  const name = readdirSync('db/migrations').find((file) =>
    file.startsWith(prefix),
  );
  assert.ok(name, `no migration ${prefix}`);
  const text = readFileSync(`db/migrations/${name}`, 'utf8');
  const start = text.indexOf(START);
  assert.ok(start >= 0, `${name} replaces no ledger writer`);
  assert.equal(
    text.indexOf(START, start + 1),
    -1,
    `${name} replaces the writer twice`,
  );
  const end = text.indexOf(END, start);
  assert.ok(end > start, `${name}: the writer body has no end`);
  return text.slice(start, end + END.length).split('\n');
}

/** 0143's writer with every FX-1 hunk taken back out. */
function unpatched(lines: readonly string[]): {
  base: string[];
  hunks: number;
} {
  const base: string[] = [];
  let open = false,
    hunks = 0;
  for (const line of lines) {
    const marker = /^( *)-- FX-1 (\{|\}|was: (.*))$/u.exec(line);
    if (marker?.[2] === '{') {
      assert.ok(!open, 'an FX-1 block opens inside another');
      open = true;
      hunks++;
    } else if (marker?.[2] === '}') {
      assert.ok(open, 'an FX-1 block closes that never opened');
      open = false;
    } else if (open) continue;
    else if (marker) base.push(marker[1]! + marker[3]!);
    else base.push(line);
  }
  assert.ok(!open, 'an FX-1 block never closes');
  return { base, hunks };
}

test('FX-1: the 0143 writer is the 0103 writer plus marked FX-1 hunks only', () => {
  const { base, hunks } = unpatched(writerBody('0143_'));
  assert.ok(hunks > 0, '0143 marks no FX-1 hunk');
  const expected = writerBody('0103_');
  const first = expected.findIndex((line, i) => base[i] !== line);
  assert.equal(
    first === -1 && base.length === expected.length
      ? 'identical'
      : `line ${first + 1}: ${JSON.stringify(base[first])} is not 0103's ${JSON.stringify(expected[first])}`,
    'identical',
    'the 0143 writer carries an unmarked change to the 0103 body',
  );
});

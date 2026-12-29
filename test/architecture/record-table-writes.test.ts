/**
 * TOTALS-RULE-1: every statement that writes a record's table by its name. A
 * limit on what records take (`taken-limits.ts`) is asked by the five writers
 * of the interpreter; any other statement passes it by, so it may only write
 * types or numbers a limit is refused on (`taken-limit-problem.ts`), or none
 * that a limit reads. A new one is a decision: ask the limit there, or add it
 * here with the reason why no limit can be about what it writes.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const PROVIDER = 'packages/postgres-provider/src/';
const INTERPRETER = `${PROVIDER}module-runtime-interpreter.ts`;
const WRITE =
  /(?:INSERT INTO|UPDATE|DELETE FROM)\s+(?:north_star_module\.|\$\{)/gu;

const ENGINE =
  'an engine writes its own records: `uncountableEntityIds` and `keptByPeople` refuse a limit on them';
/** How many such statements each other file has, and why none asks. */
const PASSES: Readonly<Record<string, readonly [number, string]>> = {
  'billed-line-removal.ts': [1, ENGINE],
  'composed-application-runtime.ts': [1, 'tables of the platform, no record'],
  'document-stock.ts': [1, ENGINE],
  'fulfillment-lifecycle.ts': [5, ENGINE],
  'fulfillment-projections.ts': [2, ENGINE],
  'goods-receipt.ts': [1, ENGINE],
  'inventory-posting-service.ts': [11, ENGINE],
  'line-stock-draft.ts': [5, ENGINE],
  'line-stock-hold.ts': [6, ENGINE],
  'line-stock-owed.ts': [
    1,
    'the number a return closes: refused as a number the platform writes',
  ],
  'module-storage-materializer.ts': [
    5,
    'a new design is put in place: rows of the platform, and an empty new field that gets its default',
  ],
  'open-item-capability-executor.ts': [6, ENGINE],
  'purchasing-order-lifecycle.ts': [2, ENGINE],
  'received-quantity-projection.ts': [2, ENGINE],
  'settlement-capability-executor.ts': [2, ENGINE],
  'stock-count-route.ts': [3, ENGINE],
};

test('no other statement writes the table of a record', () => {
  const found: Record<string, number> = {};
  for (const file of globSync('{packages,apps}/*/src/**/*.ts').sort()) {
    const writes = readFileSync(file, 'utf8').match(WRITE)?.length ?? 0;
    if (writes && file !== INTERPRETER)
      found[file.replace(PROVIDER, '')] = writes;
  }
  assert.deepEqual(
    found,
    Object.fromEntries(
      Object.entries(PASSES).map(([file, [writes]]) => [file, writes]),
    ),
  );
});

test('each writer of the interpreter asks the limit before and after', () => {
  const source = readFileSync(INTERPRETER, 'utf8');
  const asked = [...source.matchAll(WRITE)].map(({ index }) => {
    const start = Math.max(
      source.lastIndexOf('\nasync function ', index),
      source.lastIndexOf('\n  async ', index),
    );
    const name = /(?:function|async) (#?\w+)\(/u.exec(source.slice(start))![1]!;
    const before = source.slice(start, index);
    // The end of the function: its closing brace at the margin.
    const after = source.slice(index, source.indexOf('\n}\n', index));
    return [
      name,
      before.includes('await keepWithinTaken('),
      after.includes('await withinTaken();'),
    ];
  });
  assert.deepEqual(asked, [
    // Only counts the header's revision on; its lines go by `insertRecord`.
    ['executeLineFill', false, false],
    ['insertRecord', true, true],
    ['updateRecord', true, true],
    ['setRecordLink', true, true],
    ['transitionRecordState', true, true],
    ['setArchiveState', true, true],
  ]);
});

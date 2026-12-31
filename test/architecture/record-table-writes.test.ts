/**
 * TOTALS-RULE-1: every statement that writes a record's table by its name, in
 * the program and in the functions of the database. A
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
  // COUNT-SPEED-1: a call of `writeRows` is such a statement, for many rows.
  /(?:INSERT INTO|UPDATE|DELETE FROM)\s+(?:north_star_module\.|\$\{)|\bwriteRows\((?!\s*(?:client:|view\b))/gu;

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
  'inventory-posting-service.ts': [10, ENGINE],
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
  'posting-rows.ts': [
    1,
    'the statement of `writeRows` itself; each caller is counted in its own file',
  ],
  'purchasing-order-lifecycle.ts': [2, ENGINE],
  'received-quantity-projection.ts': [2, ENGINE],
  'set-parts.ts': [
    1,
    'a part that was taken off with its line gets the moment of that line: it left through the writer of the interpreter, which asked, so nothing counts more or less',
  ],
  'settlement-capability-executor.ts': [2, ENGINE],
  'stock-count-route.ts': [4, ENGINE],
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

/** The same of the functions of the database, which TypeScript does not show. */
const IN_DATABASE: Readonly<Record<string, readonly [number, string]>> = {
  'north_star_internal.credit_limit_begin': [
    1,
    'a credit limit of 0 becomes empty: `takenLimitProblem` refuses a limit on that number',
  ],
  'north_star_internal.custody_project': [1, ENGINE],
  'north_star_internal.provision_inventory_period_lock': [
    1,
    'the period lock of a company, a row of the stock engine',
  ],
  'north_star_internal.reserve_inventory_movement_effect': [
    1,
    'the companion of a stock movement, a row of the stock engine',
  ],
  'north_star_internal.stock_followed_told': [
    1,
    'OPEN, not closed: the box "Tracking" of an item, written when a company begins or ends to follow it. A limit that counts items by that box is not asked there. Nothing offers a beginning yet; the packet that offers one asks the limit or refuses it (PARTS-2-FOLLOWED, "Left for others")',
  ],
  'platform.contact_decide': [
    1,
    'a customer answers and the stage moves: `keptByPeople` refuses a limit that counts by it',
  ],
  'platform.ledger_apply_document_post': [1, ENGINE],
  'platform.part_row_add': [
    1,
    'the row of a thing is locked and changed as it stands (`SET revision=revision`): no value of it moves',
  ],
  'platform.program_act_write': [
    2,
    'what an app writes by itself: no type and no act that a limit reads is offered to it (`app-alone.ts`)',
  ],
  'platform.ledger_apply_opening': [1, ENGINE],
};

test('no other function of the database writes the table of a record', () => {
  const { routines } = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as {
    routines: readonly {
      readonly schema: string;
      readonly name: string;
      readonly definition: string | null;
    }[];
  };
  assert.ok(routines.length > 2_000, 'the functions of the database are read');
  const found: Record<string, number> = {};
  for (const { definition, name, schema } of routines) {
    // A table named in the text, or put in by `format` or by joining texts.
    const writes =
      definition?.match(
        /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|MERGE\s+INTO)\s+(?:ONLY\s+)?(?:"?north_star_module"?\.|%|'\s*\|\|)/giu,
      )?.length ?? 0;
    const at = `${schema}.${name}`;
    if (writes) found[at] = (found[at] ?? 0) + writes;
  }
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    Object.fromEntries(
      Object.entries(IN_DATABASE).map(([at, [writes]]) => [at, writes]),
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

test('each writer of the interpreter that writes a link asks for its place in a tree', () => {
  const source = readFileSync(INTERPRETER, 'utf8');
  // RECORD-TREE-1. A tree is made of declared links alone, each in a column of
  // its own: an edit of fields reaches none. The statements of the engines
  // above and the functions of the database know no link that a company added,
  // and none of them names the link a location has to the one it is in.
  const NO_LINK: Readonly<Record<string, string>> = {
    executeLineFill: 'counts the header on; its lines go by `insertRecord`',
    transitionRecordState: 'a move of stage writes fields and a stage',
  };
  const asks = [...source.matchAll(WRITE)].map(({ index }) => {
    const start = Math.max(
      source.lastIndexOf('\nasync function ', index),
      source.lastIndexOf('\n  async ', index),
    );
    const name = /(?:function|async) (#?\w+)\(/u.exec(source.slice(start))![1]!;
    const after = source.slice(index, source.indexOf('\n}\n', index));
    return [name, after.includes('await requireTreePlace(')];
  });
  assert.deepEqual(
    asks.filter(([, asked]) => !asked).map(([name]) => name),
    Object.keys(NO_LINK),
  );
  assert.equal(asks.length, 6);
  for (const file of [
    ...globSync(`${PROVIDER}**/*.ts`),
    ...globSync('db/migrations/*.sql'),
  ])
    assert.doesNotMatch(readFileSync(file, 'utf8'), /location_parent/u, file);
});

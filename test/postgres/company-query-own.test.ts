// postgres-suite: postgres-628 (estimate 120 s)
/**
 * CODE-READ-1 on PostgreSQL: a person kept to their own records, a field that
 * only narrows, and a link whose other end is not theirs to see.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  companyQueryColumnId,
  companyQuerySourceId,
} from '../../packages/canonical-model/src/index.js';
import {
  coldKilns,
  hideAnswers,
  KILN,
  option,
  ownSkiffs,
  ownWorth,
  QUERIES,
  REPAIR,
  seesKeepers,
  SKIFF,
} from '../helpers/company-query-fixture.js';
import {
  companyQueryWorld,
  NOT_SHOWN,
  rowsOf,
} from '../helpers/company-query-world.js';
import type { Person } from '../helpers/time-clock-world.js';

test('who is kept to their own records gets no answer worked out from a part, unless the design says so', async () => {
  const w = await companyQueryWorld(
    'company-query-own',
    ...QUERIES(),
    { kind: 'saveLogicBlock', block: ownWorth() },
    {
      kind: 'saveLogicBlock',
      block: { ...coldKilns(1), logicBlockId: 'one-kiln' },
    },
    seesKeepers,
    ownSkiffs,
    hideAnswers,
  );
  const skiff = async (name: string, keeper: string, cost: string) => {
    const id = await w.made(SKIFF, { name, worth: '100' }, { keeper });
    await w.made(
      REPAIR,
      { line_number: '1', what: 'Mast', cost },
      { parent: id },
    );
  };
  await skiff('Heron', w.ana.worker, '180');
  await skiff('Tern', w.ben.worker, '120');
  assert.deepEqual(
    rowsOf(await w.ask(w.ana, 'dear-skiffs'), 'skiff', 'over').sort(),
    [
      ['Heron', '80'],
      ['Tern', '20'],
    ],
  );
  assert.deepEqual(
    await w.ask(w.ben, 'dear-skiffs'),
    NOT_SHOWN,
    'an answer worked out from a part',
  );
  const own = await w.ask(w.ben, 'my-dear-skiffs');
  assert.deepEqual(rowsOf(own, 'skiff', 'over'), [['Tern', '20']]);
  assert.ok(own.outcome === 'done');
  assert.equal(own.about.onlyOwn, true);
  // The ordinary list over it says so too, beside its count and its sum.
  const listed = async (who: Person) => {
    const worth = companyQueryColumnId('my-worth', 'worth');
    const { listCoverage } = await w.list(who, SKIFF, {
      source: companyQuerySourceId('my-worth'),
      pageSize: 25,
      totals: [worth],
    });
    const { totalCount, totals, workedOut } = listCoverage!;
    return [
      totalCount,
      totals![0]!.sums[0]!.value,
      workedOut!.by,
      workedOut!.onlyOwn,
    ];
  };
  assert.deepEqual(await listed(w.ben), [1, '100', ownWorth().label, true]);
  assert.deepEqual(await listed(w.ana), [
    2,
    '200',
    ownWorth().label,
    undefined,
  ]);
  // A hidden field that only narrows a read is no column, and tells as much.
  assert.deepEqual(
    await w.ask(w.ben, 'cold-kilns').catch((error: Error) => error.message),
    NOT_SHOWN,
    'a hidden field told by what it narrows',
  );
  // A link whose other end he may not read any more stops the same query: it
  // is never handed on as "nobody".
  await w.benInOneCompany();
  assert.deepEqual(await w.ask(w.ben, 'my-dear-skiffs'), NOT_SHOWN);
  const whole = await w.ask(w.ana, 'my-dear-skiffs');
  assert.ok(whole.outcome === 'done');
  assert.deepEqual([whole.rows.length, whole.about.onlyOwn], [2, false]);

  // A read that may hold one record, and two are there.
  for (const name of ['One', 'Two'])
    await w.made(KILN, { name, kind: option(`${KILN}_kind_gas`) });
  const many = await w.ask(w.ana, 'one-kiln');
  assert.ok(many.outcome === 'refused');
  assert.equal(many.reason, 'tooManyRows');
});

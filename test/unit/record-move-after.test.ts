/**
 * ONE-DOOR-1 (a): what follows the write of a record move runs in one order,
 * for a press and for a linked move, and a block its door does not run yet is
 * refused before anything is written.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  recordMoveAfter,
  type RecordMoveDoor,
  type RecordMoveWritten,
} from '../../packages/postgres-provider/src/record-move-after.js';
import { KIT, YARD_COST, yardDesign } from '../helpers/made-plan-yard.js';

const ENTITY = 'x.app:entity.job';
const KIT_TYPE = `northstar.app:entity.${KIT}`;
const change = (fieldId: string, old: string, now: string) =>
  ({ fieldId, oldState: old, newState: now }) as never;

function move(
  door: RecordMoveDoor,
  extra: {
    readonly progress?: unknown;
    readonly linkedSteps?: unknown;
    readonly rules?: readonly unknown[];
  } = {},
): RecordMoveWritten {
  return {
    door,
    view: {
      release: { releaseId: 'r1' },
      projections: {
        query: { payload: { postingRules: { rules: extra.rules ?? [] } } },
        operation: { payload: { operations: [] } },
      },
    },
    definition: {
      operationId: 'x.app:operation.finish',
      ...(extra.progress ? { progress: extra.progress } : {}),
      effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: ENTITY },
        transition: { targetId: 'x.app:transition.finish' },
        fromStateId: 'open',
        toStateId: 'done',
        ...(extra.linkedSteps ? { linkedSteps: extra.linkedSteps } : {}),
      },
    },
    entityId: ENTITY,
    recordId: 'rec',
    companyOwned: true,
    company: 'locked-company',
    verifying: false,
  } as unknown as RecordMoveWritten;
}
const rule = (post: string) => ({
  sourceTypeId: ENTITY,
  post: { transitionId: post, toStateId: 'posted' },
  reverse: null,
});
function world() {
  const log: string[] = [];
  const client = {
    query: async (sql: string, values: readonly unknown[]) => {
      // BOOKS-WORDS-1: read before the booking, for the words of a refusal.
      log.push(
        sql.includes('books_first_day_of')
          ? 'firstDay'
          : `post:${String(values[2])}`,
      );
      return { rows: [] };
    },
  } as never;
  const parts = (own: readonly never[] = [], lines: readonly never[] = []) => ({
    lines: async () => (log.push('lines'), lines),
    own: async () => (log.push('own'), own),
    ownWritten: async () => void log.push('readBack'),
    header: async () => (log.push('header'), []),
    kept: async () => void log.push('kept'),
  });
  return { log, client, parts };
}

test('totals, posting, steps and counting run in this order, for a press', async () => {
  const w = world();
  const after = recordMoveAfter(
    move('press', {
      progress: { action: 'apply' },
      rules: [rule('x.app:transition.finish')],
    }),
  );
  const { withChanges } = await after.totals(
    w.parts([change('f', 'b', 'c')], [change('line', '1', '2')]),
  );
  assert.deepEqual(withChanges({ changes: [change('f', 'a', 'b')] }).changes, [
    change('f', 'a', 'c'),
    change('line', '1', '2'),
  ]);
  await after.engines(w.client, async () => void w.log.push('steps'));
  const { afterReceipt } = after.counting(async (_connection, guardAgain) => {
    w.log.push('count');
    await guardAgain();
  });
  await afterReceipt!(w.client);
  assert.deepEqual(w.log, [
    'lines',
    'own',
    'readBack',
    'header',
    'kept',
    'firstDay',
    'post:x.app:transition.finish',
    'steps',
    'count',
    'post:null',
  ]);
});

test('the posting and its receipt use the locked company and the right at the press', async () => {
  const actor = move('press', { rules: [rule('x.app:transition.finish')] });
  const w = world();
  const booked = {
    paper: 'CAD',
    bookedOn: '2026-06-10',
    home: true,
    lines: [{ account: '6000 Costs', amount: '83.47', side: 'D' }],
  };
  const reviewed =
    'This step books on 10 June 2026: CAD 83.47 to 6000 Costs (debit).';
  const hidden =
    'This step books on 10 June 2026 to 6000 Costs (debit). You may not see the amount.';
  const press = async (
    worth: string,
    visible: boolean,
    told: typeof booked | null = booked,
  ) => {
    const checks: string[] = [];
    const after = recordMoveAfter({
      ...actor,
      read: {
        worth,
        mayReadAmount: async (company) => {
          checks.push(company);
          return visible;
        },
      },
    });
    await after.totals(w.parts());
    const client = {
      query: async (sql: string, values: readonly unknown[]) => {
        if (sql.includes('books_first_day_of')) return { rows: [] };
        if (sql.includes('posting_rule_step')) {
          assert.equal(values[4], actor.company);
          return { rows: [] };
        }
        assert.ok(sql.includes('posting_rule_worth_read'));
        assert.equal(values[3], actor.company);
        return { rows: [{ told }] };
      },
    } as never;
    try {
      await after.engines(client);
      return 'accepted';
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !error.message.includes('changed since you read it')
      )
        throw error;
      return error.message;
    } finally {
      assert.deepEqual(checks, [actor.company]);
    }
  };
  assert.equal(await press(reviewed, true), 'accepted');
  assert.equal(await press(hidden, false), 'accepted');
  assert.equal(await press(hidden, true), 'accepted');
  for (const seen of ['what was read before', reviewed]) {
    const answer = await press(seen, false);
    assert.ok(
      answer.includes(hidden),
      'an old or invented answer disclosed the amount',
    );
    assert.ok(!answer.includes('83.47'));
  }
  assert.match(await press('old', true), /83\.47/u);
  assert.match(await press(reviewed, true, null), /nothing was booked/u);
});

test('a move nothing reads keeps its change list as it was, and counts nothing', async () => {
  const w = world();
  const after = recordMoveAfter(move('linkedMove'));
  const { withChanges } = await after.totals(w.parts());
  const prepared = { changes: [] };
  assert.equal(withChanges(prepared), prepared);
  await after.engines(w.client);
  assert.deepEqual(
    after.counting(async () => undefined),
    {},
  );
  assert.deepEqual(w.log, ['lines', 'header', 'kept']);
});

test('a stage out of order is a fault, never a skipped block', async () => {
  const w = world();
  const after = recordMoveAfter(move('press'));
  await assert.rejects(after.engines(w.client), /out of order/u);
  assert.throws(() => after.counting(async () => undefined), /out of order/u);
  await after.totals(w.parts());
  await assert.rejects(after.totals(w.parts()), /out of order/u);
});

test('a linked move is refused before the write for every block its door does not run', () => {
  const refusal = (extra: Parameters<typeof move>[1]) => {
    // A press runs them all.
    recordMoveAfter(move('press', extra));
    try {
      recordMoveAfter(move('linkedMove', extra));
    } catch (error) {
      const { code, details } = error as {
        code: string;
        details: { reason?: string };
      };
      return `${code}:${details.reason ?? ''}`;
    }
    return 'ran';
  };
  assert.equal(
    refusal({ rules: [rule('x.app:transition.finish')] }),
    'MODULE_POSTING_RULE_REFUSED:postingRule.linkedStep',
    'a linked move that posts was not refused',
  );
  assert.equal(
    refusal({ progress: { action: 'apply' } }),
    'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED:',
    'a linked move that counts was not refused',
  );
  assert.equal(
    refusal({ linkedSteps: [{ stepId: 's' }] }),
    'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED:',
    'a linked move with a step of its own was not refused',
  );
});

test('MADE-PLAN-1: the planned cost is kept after the posting and before the steps, in the named stage only', async () => {
  const { operations } = yardDesign();
  const opened = (toStateId: string) => {
    const one = move('press', {
      rules: [{ ...rule('x.app:transition.finish'), sourceTypeId: KIT_TYPE }],
    });
    return {
      ...one,
      entityId: KIT_TYPE,
      view: {
        ...one.view,
        projections: {
          ...one.view.projections,
          operation: { payload: { operations } },
        },
      },
      definition: {
        ...one.definition,
        effect: {
          ...one.definition.effect,
          entity: { targetId: KIT_TYPE },
          toStateId,
        },
      },
    } as unknown as RecordMoveWritten;
  };
  for (const [stage, kept] of [
    [YARD_COST.stage, ['post:rec']],
    [YARD_COST.stage.replace(/_open$/u, '_waiting'), []],
  ] as const) {
    const w = world();
    const after = recordMoveAfter(opened(stage));
    await after.totals(w.parts());
    await after.engines(w.client, async () => void w.log.push('steps'));
    assert.deepEqual(w.log.slice(3), [
      'firstDay',
      'post:x.app:transition.finish',
      ...kept,
      'steps',
    ]);
  }
});

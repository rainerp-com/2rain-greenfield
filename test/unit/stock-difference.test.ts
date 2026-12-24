import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  asksOnlyFoundCosts,
  foundCostAnswers,
  offerFoundCosts,
} from '../../apps/web/src/stock-difference.js';
import { parseStockDifferenceInput } from '../../packages/canonical-model/src/stock-difference.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  differenceApproval,
  previewDifference,
  stockDifferenceSentence,
  type DifferenceDocument,
} from '../../packages/postgres-provider/src/stock-difference.js';

const LINE = '00000000-0000-4000-8000-000000000001';
const document: DifferenceDocument = {
  company: '00000000-0000-4000-8000-0000000000c0',
  effect: 'count',
  entityId: 'northstar.app:entity.stock_count',
  effectiveAt: null,
  reversal: false,
  opening: false,
  lines: [
    {
      id: LINE,
      number: '1',
      itemId: LINE,
      locationId: LINE,
      unitId: 'EA',
      quantity: '-1',
      trackingNumber: null,
    },
  ],
};

/** A company in the books, or not, and everything else the database answers empty. */
const context = (books: boolean, closed = true) => {
  const asked: string[] = [];
  const client = {
    query: async (query: string | { text: string }) => {
      const sql = typeof query === 'string' ? query : query.text;
      asked.push(sql);
      if (books && sql.includes('stock_check_document'))
        throw new Error('stockAccounting.valuedRefused');
      const role = sql.startsWith('SET LOCAL ROLE')
        ? 'north_star_module_runtime'
        : 'north_star_runtime';
      const answer = {
        rows: [
          {
            role,
            current_role: role,
            session_role: 'north_star_runtime',
            can_login: true,
          },
        ],
        rowCount: 1,
      };
      return /^(?:SET LOCAL|RESET) ROLE[^;]*;/u.test(sql)
        ? [answer, answer]
        : answer;
    },
    on: () => client,
    removeListener: () => client,
    release: () => undefined,
  };
  return {
    asked,
    context: {
      pool: { connect: async () => client },
      ...(closed && { stockDifferences: 'closed' }),
    } as never,
  };
};
const entered = new AuthenticatedRequestEntryAdapter(async () => ({
  tenantId: LINE,
  environmentId: LINE,
  principalId: LINE,
})).enter({});
const request = async (input: Record<string, unknown> = {}) =>
  ({
    input,
    context: await entered,
  }) as never;
const preview = async (at: ReturnType<typeof context>) =>
  previewDifference(
    at.context,
    await request(),
    document,
    async () => 'Part',
    async () => 'an order',
    (error) => error,
  );

test('closed: a company with stock in its books is refused in words, before and after the yes', async () => {
  const at = context(true);
  const shown = await preview(at);
  assert.ok(shown?.kind === 'refused');
  assert.match(shown.message, /is not open here yet\. Nothing was changed\./u);
  await assert.rejects(
    differenceApproval(at.context, await request(), document),
    /is not open here yet\. Nothing was changed\./u,
  );
  assert.ok(!at.asked.some((sql) => sql.includes('stock_difference_preview')));
});

test('a company without stock in its books meets nothing of this, open or closed', async () => {
  for (const closed of [true, false]) {
    const at = context(false, closed);
    assert.equal(await preview(at), null);
    assert.equal(
      await differenceApproval(at.context, await request(), document),
      undefined,
    );
    await assert.rejects(
      differenceApproval(
        at.context,
        await request({ stockDifference: { digest: 'a'.repeat(64) } }),
        document,
      ),
      /books no stock differences/u,
    );
  }
});

test('every refusal the database raises about a difference has its sentence', () => {
  const migration = readFileSync(
    'db/migrations/0294_stock_differences.sql',
    'utf8',
  );
  const raised = new Set(
    [...migration.matchAll(/'(stockDifference\.[A-Za-z]+)/gu)].map(
      ([, code]) => code!,
    ),
  );
  // How a preview hands its figures over before it is rolled back: no refusal.
  raised.delete('stockDifference.previewed');
  assert.ok(raised.size > 5);
  for (const code of raised) {
    const said = stockDifferenceSentence(
      code === 'stockDifference.closed'
        ? 'stockDifference.closed: 2026-11-30 2026-11-30'
        : code,
    );
    assert.ok(said, code + ' reaches the page as a code');
    assert.doesNotMatch(said, /stockDifference/u);
  }
  assert.equal(stockDifferenceSentence('somethingElse'), null);
});

test('a typed cost is a plain number and a currency; anything else is not carried', () => {
  const cost = (unitCost: string, currency = 'CAD') =>
    parseStockDifferenceInput({
      foundCosts: { [LINE]: { unitCost, currency } },
    });
  assert.ok(cost('3.25'));
  assert.ok(cost('0'));
  for (const wrong of ['-1', '1e3', '3,25', '1.1234567', '', 'NaN'])
    assert.equal(cost(wrong), null, wrong);
  assert.equal(cost('1', 'cad'), null);
  assert.equal(parseStockDifferenceInput({ amount: '1' }), null);
  assert.deepEqual(parseStockDifferenceInput(undefined), {});
});

test('the boxes for costs are the page’s own and only its own', async () => {
  assert.deepEqual(
    foundCostAnswers({ ['found-cost.' + LINE]: '3', reason: 'x' }),
    {
      [LINE]: '3',
    },
  );
  const action = (inputs: { inputId: string }[]) =>
    ({ inputs, steps: [{}, {}] }) as never;
  assert.equal(asksOnlyFoundCosts(action([{ inputId: 'reason' }])), false);
  let asked = 0;
  const gateway = {
    previewTaskStep: async () => {
      asked += 1;
      return null;
    },
  };
  for (const other of [action([]), action([{ inputId: 'reason' }])])
    assert.equal(
      await offerFoundCosts({} as never, gateway, other, LINE, {
        recordId: LINE,
        revision: 1,
      }),
      null,
    );
  assert.equal(asked, 0, 'an action of another kind asked the stock engine');
});

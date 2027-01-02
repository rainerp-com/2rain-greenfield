// postgres-suite: postgres-597 (estimate 165 s)
/**
 * CURRENCY-1 on PostgreSQL: a company that keeps no stock in its books takes
 * goods in and issues the supplier's bill in one press. The goods write no
 * entry there, so the bill is the one entry of the press; that a second
 * currency is set up, for whichever supplier, changes nothing about it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billFirstDesign,
  bookIt,
  id,
  R,
} from '../helpers/bill-first-design.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { ago, dayOf, withBillFirst } from '../helpers/bill-first-world.js';
import { docgenBillPosting } from '../helpers/docgen-fixture.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import {
  dateInvoice,
  postingBefore,
  postingRelease,
} from '../helpers/step-posting-fixture.js';
import { stepPostingWorld } from '../helpers/step-posting-world.js';

const book = id('operation', `${R.paper}_action_book_it`);

test('goods in and their bill in one press, beside another currency', async (t) => {
  await withBillFirst(
    'currency-goods-press',
    bookIt(billFirstDesign()),
    async (w) => {
      const dated = dayOf(ago(1));
      await w.account('6000', 'expense');
      let made = 0;
      const press = async (currency: string) => {
        const paper = await w.paper(
          await w.item(`REED-${String((made += 1))}`),
          {
            dated,
          },
        );
        if (currency !== 'CAD') await w.edit(R.paper, paper, { currency });
        await w.move(R.paper, paper, 'check');
        const before = (await w.journal()).length;
        const looked = await w.look(paper, book);
        assert.ok(
          looked.grant,
          (looked.review.actionLines ?? [])
            .map(({ refusal }) => String(refusal ?? ''))
            .join(' '),
        );
        await w.say(looked, book);
        return (await w.journal()).slice(before);
      };
      const one = [`${dated}: expense 12000, payable -12000`];

      await t.test('before there is another currency', async () => {
        assert.deepEqual(await press('CAD'), one);
      });
      await useOtherCurrencies(w.pool, w.company, {
        USD: [[dated, '1.35']],
      });
      await t.test('after it, in the money of the books', async () => {
        assert.deepEqual(await press('CAD'), one);
      });
      await t.test('and in the other currency, worth 162.00', async () => {
        assert.deepEqual(await press('USD'), one);
        const { rows } = await w.pool.query<{ worth: string }>(
          `SELECT l.home_amount::text AS worth FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
            WHERE x.company_id=$1 AND x.currency_code='USD'`,
          [w.company],
        );
        assert.deepEqual(
          rows.map(({ worth }) => worth),
          ['16200', '16200'],
        );
      });
    },
    false,
  );
});

test('goods out and their invoice in one press, beside another currency', async () => {
  const [posting, tax] = docgenBillPosting();
  const before = postingBefore([tax!, posting!]);
  const s = await stepPostingWorld(
    'currency-goods-out',
    postingRelease(before, [dateInvoice(before)]),
  );
  await s.stock('100');
  await s.books();
  const entries = () =>
    s.count('SELECT count(*) AS n FROM platform.ledger_entries');
  const press = async (label: string) => {
    const was = await entries();
    const { id } = await s.newOrder(label, [['2', '100']], {
      kind: `${NS}:option.custom_work_order_lines_kind_parts`,
    });
    const read = await s.review('work_order', 'finish', id);
    assert.ok(read.grant, label);
    const done = await s.confirm('work_order', 'finish', read);
    assert.equal(done.outcome, 'done', done.why);
    return (await entries()) - was;
  };
  assert.equal(await press('A1'), 1);
  await useOtherCurrencies(s.admin, COMPANY, {
    USD: [[dayOf(ago(1)), '1.35']],
  });
  assert.equal(await press('A2'), 1);
  // An invoice whose line bills a quantity of an order line is in no class of a plan (0262), so
  // whatever the list bills: beside goods that write no entry there is none.
  const planned = async (slips: number) => {
    const client = await s.admin.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ release: string }>(
        `SELECT release_id::text AS release, set_config('north_star.tenant_id',tenant_id::text,true), set_config('north_star.environment_id',environment_id::text,true)
           FROM platform.active_release_pointers WHERE tenant_id=$1`,
        [s.tenant],
      );
      await client.query(
        "SELECT platform.ledger_plan_entries($1,$2,$3,'{}',1,ARRAY['series'])",
        [rows[0]!.release, COMPANY, slips],
      );
      const { rowCount } = await client.query(
        'SELECT FROM north_star_internal.ledger_entry_plans WHERE planned_xact=pg_current_xact_id()',
      );
      return rowCount;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  assert.deepEqual(
    [await planned(1), await planned(0)],
    [0, 1],
    'a plan is asked for beside goods that write no entry',
  );
});

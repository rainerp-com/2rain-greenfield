// postgres-suite: postgres-878 (estimate 110 s)
/**
 * WEAR-1 beside MADE-COST-1: a piece of stock that becomes own equipment takes
 * the way its company set for the account. A cart of 450.00, used 12 months,
 * half in the first financial year, which begins this month:
 *
 * | step                                 | stock  | equipment | worn    |
 * | it becomes own equipment             |   0.00 |    450.00 |         |
 * | twelve months of 18.75               |        |    450.00 | -225.00 |
 * | three of the six months more, 37.50  |        |    450.00 | -337.50 |
 * | back into stock                      | 112.50 |      0.00 |    0.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ownEquipmentWorld, UNIT } from '../helpers/own-equipment-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'WEAR-1: own equipment out of stock wears the way its account has',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'wear-own-equipment',
      async ({ connection, pool }) => {
        const w = await ownEquipmentWorld('wear-own', connection, pool);
        try {
          const company = w.scope[2]!;
          await pool.query(`DO $$ BEGIN
            SET LOCAL session_replication_role='replica';
            UPDATE platform.business_calendar_versions SET fiscal_year_start_month=extract(month FROM now() AT TIME ZONE time_zone); END $$`);
          const numbered = { tracking: `${ns}option.item_tracking_unit` };
          const item = await w.item('CART', numbered);
          let n = 0;
          const cart = async () => {
            const name = `SN-${String(++n)}`;
            const { recordId: job } = await w.making(
              `Job ${name}`,
              item,
              '1',
              [],
            );
            await w.outside(job, '450');
            await w.putIn(await w.finished(job, item, '1', { serial: name }));
            return (
              await w.world.create(
                UNIT,
                { name },
                { stock_item: item, available_at: w.main, out_at: w.main },
              )
            ).recordId;
          };
          /** As the person with the rights, through the function the press uses. */
          const choose = (said: Record<string, string>) =>
            w.scoped((db) =>
              db.query(
                `SELECT north_star_internal.wear_apply($1,$2::jsonb||jsonb_build_object('wearSeen',north_star_internal.wear_plan($1,$2)->>'digest'),gen_random_uuid())`,
                [company, JSON.stringify({ wearAccountCode: '1500', ...said })],
              ),
            );
          const terms = async (unit: string) =>
            (
              await pool.query<{ way: string; rate: string; half: number }>(
                'SELECT method AS way,rate::text,half_months AS half FROM platform.fixed_assets WHERE record_id=$1 AND withdrawn_at IS NULL AND disposed_on IS NULL',
                [unit],
              )
            ).rows[0];

          const first = await cart();
          const { seen } = await w.read('becomeEquipment', first, null);
          assert.ok(seen?.kind === 'ask', JSON.stringify(seen));
          const account = (
            seen.asks as readonly { id: string; value?: string }[]
          ).find(({ id }) => id === 'account')!.value!;
          const {
            rows: [today],
          } = await pool.query<{ day: string; month: string }>(
            "SELECT d::text AS day,to_char(d,'YYYY-MM') AS month FROM (SELECT (now() AT TIME ZONE 'America/Edmonton')::date AS d) x",
          );
          const said = { months: '12', ready: today!.day, account };

          await t.test(
            'without a choice its review is what it was before',
            async () => {
              const { text } = await w.read('becomeEquipment', first, said);
              assert.match(text, /12 months, CAD 37\.50 of wear in a month/u);
              assert.doesNotMatch(text, /Left after it|with the wear above/u);
            },
          );

          await t.test(
            'with one, the way and every month are read before the yes, and kept',
            async () => {
              await choose({ wearWay: 'straightLine', wearHalfFirst: 'yes' });
              const { text } = await w.read('becomeEquipment', first, said);
              await w.agreed('becomeEquipment', first, said);
              assert.match(
                text,
                /with the wear above: The same amount each month, half in the first financial year/u,
              );
              assert.ok(
                text.includes(
                  JSON.stringify([today!.month, '18.75', '431.25']),
                ),
                text.slice(0, 1500),
              );
              assert.deepEqual(await terms(first), {
                way: 'straightLine',
                rate: null,
                half: 12,
              });
            },
          );

          await t.test(
            'another way chosen between the reading and the yes: it is read again',
            async () => {
              const second = await cart();
              const read = await w.read('becomeEquipment', second, said);
              await choose({ wearWay: 'fallingBalance', wearRate: '95' });
              const late = await read.done();
              assert.equal(
                late?.kind,
                'refused',
                'it became equipment that wears another way than was read',
              );
              assert.equal(await terms(second), undefined);
              await w.agreed('becomeEquipment', second, said);
              assert.deepEqual(await terms(second), {
                way: 'fallingBalance',
                rate: '95',
                half: null,
              });
            },
          );

          await t.test(
            'back into stock after more months than its life: the longer wear counts',
            async () => {
              await w.monthsAgo(first, 15);
              const { asset } = (await w.register(first)).at(-1)!;
              const { rows } = await pool.query<{
                month: string;
                amount: string;
              }>(
                `SELECT to_char(a.in_service+make_interval(months=>k-1),'YYYY-MM') AS month,north_star_internal.fixed_asset_month_amount(a,k)::text AS amount
                   FROM platform.fixed_assets a,generate_series(1,15) k WHERE a.asset_id=$1 ORDER BY k`,
                [asset],
              );
              const post = (
                part: readonly { month: string; amount: string }[],
              ) =>
                part.reduce<Promise<unknown>>(
                  (before, { month, amount }) =>
                    before.then(() =>
                      w.scoped((db) =>
                        db.query(
                          'SELECT platform.fixed_asset_depreciate($1,$2,$3,$4)',
                          [company, asset, month, amount],
                        ),
                      ),
                    ),
                  Promise.resolve(),
                );
              await post(rows.slice(0, 12));
              assert.match(
                (await w.read('backToStock', first, {})).text,
                /Post its wear up to \d{4}-\d{2} first/u,
                'a piece with wear to come went back as if it were worn',
              );
              await post(rows.slice(12));
              const text = await w.agreed('backToStock', first, {});
              assert.match(
                text,
                /comes back at CAD 112\.50: it cost CAD 450\.00 and CAD 337\.50 is worn/u,
              );
              const books = await w.ledger();
              assert.equal(books['1590'] ?? '0.00', '0.00');
              assert.deepEqual(await w.reconciled(), [
                { difference: '0', first: null },
              ]);
            },
          );

          await t.test(
            'a life too short for the half year is refused in words',
            async () => {
              await choose({ wearWay: 'straightLine', wearHalfFirst: 'yes' });
              const { text } = await w.read('becomeEquipment', await cart(), {
                ...said,
                months: '11',
              });
              assert.match(text, /needs a useful life of 12 months or more/u);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

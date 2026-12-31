// postgres-suite: postgres-859 (estimate 110 s)
/**
 * BATCH-295: COST-RATE-1 and WEAR-1 on one job, by hand. A cart is made with two
 * hours at 40.00 and one at 25.00 (105.00), by a field of the cart, and with
 * 345.00 bought for it: 450.00. It becomes own equipment and falls by 60 percent
 * a year over 24 months:
 *
 * | year | begins at | falling, a month      | equal months | taken |
 * | 1    |    450.00 | 450 x 0.6 / 12 = 22.50 |        18.75 | 22.50 |
 * | 2    |    180.00 | 180 x 0.6 / 12 =  9.00 |        15.00 | 15.00 |
 *
 * 12 x 22.50 + 12 x 15.00 = 270.00 + 180.00 = 450.00. A rate put right after the
 * cart is in the books moves neither its cost nor a month of its wear. After a
 * year it goes back to stock at what is left: 450.00 - 270.00 = 180.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COST_LINES,
  WORK,
  withButtons,
  withClocks,
} from '../helpers/made-cost-designs.js';
import {
  companyDay,
  LINES,
  madeCostWorld,
  WORK_OF,
  type MadeCostWorld,
} from '../helpers/made-cost-world.js';
import { ownEquipmentWorld, UNIT } from '../helpers/own-equipment-world.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const GRADE = `${relation(`${JOB}_makes`)}/${field('custom_item_grade')}`;
const HARD = `${ns}option.custom_item_grade_hard`;
const clocks = (made: Json) =>
  withButtons(
    withClocks(
      changed(made, {
        kind: 'addField',
        entity: entity('item'),
        field: { label: 'Grade', type: 'choice', options: ['Hard', 'Soft'] },
      }),
      [GRADE],
    ),
    COST_LINES,
  );

test(
  'the hours of a job, at the rates of what it makes, are what its equipment wears from',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'b295-one-job',
      async ({ connection, pool }) => {
        const own = await ownEquipmentWorld(
          'b295-one-job',
          connection,
          pool,
          undefined,
          { last: clocks, start: madeCostWorld as never },
        );
        const w = own as typeof own & Omit<MadeCostWorld, keyof typeof own>;
        try {
          const [tenant, environment, company] = w.scope as [
            string,
            string,
            string,
          ];
          const rate = async (
            amount: string,
            matches: Readonly<Record<string, string>>,
          ) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query("SET LOCAL session_replication_role='replica'");
              await db.query(
                `INSERT INTO platform.labour_rate_lines(tenant_id,environment_id,line_id,block_id,entity_id,company_id,worker_entity_id,effective_from,rate,currency,
                     recorded_at,recorded_by,release_id,request_key,invocation_id,matches,names_person)
                   VALUES($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,$8,'CAD',clock_timestamp(),gen_random_uuid(),gen_random_uuid(),$9,gen_random_uuid(),$10,false)`,
                [
                  tenant,
                  environment,
                  `${ns}time.${JOB}`,
                  entity(JOB),
                  company,
                  entity('party'),
                  companyDay(-300),
                  amount,
                  randomUUID(),
                  JSON.stringify(matches),
                ],
              );
              await db.query('COMMIT');
            } finally {
              db.release();
            }
          };
          await rate('40', { [GRADE]: HARD });
          await rate('25', { [GRADE]: HARD, [WORK]: WORK_OF('helping') });
          const item = await w.item('CART', {
            tracking: `${ns}option.item_tracking_unit`,
          });
          const items = w.table(entity('item'));
          await pool.query(
            `UPDATE ${items.name} SET ${items.column(field('custom_item_grade'))}=$2 WHERE record_id=$1`,
            [item, HARD],
          );
          const { recordId: job } = await w.making('Cart', item, '1', []);

          await t.test(
            'three hours are 105.00, and with 345.00 the cart is 450.00',
            async () => {
              await w.choose(job, [
                { line: LINES.hours, account: '6100', waits: true },
              ]);
              await w.clocked(job, 120, { work: 'welding' });
              await w.clocked(job, 60, { work: 'helping' });
              assert.deepEqual((await w.labour(job)).totals, [
                { currency: 'CAD', amount: '105.00', entries: 2 },
              ]);
              await w.outside(job, '345');
              await w.finish(job, item, '1', { serial: 'SN-1' });
              assert.deepEqual(await w.held(item), ['1', '450.00']);
              await w.nothingApart();
            },
          );

          const { recordId: unit } = await w.world.create(
            UNIT,
            { name: 'SN-1' },
            { stock_item: item, available_at: w.main, out_at: w.main },
          );
          /** What the register says each of its months wears, in cents. */
          const months = async () =>
            (
              await pool.query<{ cost: string; all: string[] }>(
                `SELECT cost::text,north_star_internal.fixed_asset_months(a,1,north_star_internal.fixed_asset_last_month(a))::text[] AS all
                   FROM platform.fixed_assets a WHERE record_id=$1`,
                [unit],
              )
            ).rows[0]!;
          const wears = {
            cost: '45000',
            all: [
              ...Array<string>(12).fill('2250'),
              ...Array<string>(12).fill('1500'),
            ],
          };

          await t.test(
            'it becomes own equipment at 450.00, and every month of its wear is read before the yes',
            async () => {
              const choice = {
                wearAccountCode: '1500',
                wearWay: 'fallingBalance',
                wearRate: '60',
              };
              await w.scoped((db) =>
                db.query(
                  `SELECT north_star_internal.wear_apply($1,$2::jsonb||jsonb_build_object('wearSeen',north_star_internal.wear_plan($1,$2)->>'digest'),gen_random_uuid())`,
                  [company, JSON.stringify(choice)],
                ),
              );
              const { seen } = await w.read('becomeEquipment', unit, null);
              assert.ok(seen?.kind === 'ask', JSON.stringify(seen));
              const account = (
                seen.asks as readonly { id: string; value?: string }[]
              ).find(({ id }) => id === 'account')!.value!;
              const said = { months: '24', ready: companyDay(), account };
              const { text } = await w.read('becomeEquipment', unit, said);
              assert.match(text, /"22\.50","427\.50"/u);
              assert.match(text, /"15\.00","165\.00"/u);
              await w.agreed('becomeEquipment', unit, said);
              assert.deepEqual(await months(), wears);
            },
          );

          await t.test(
            'a rate put right afterwards moves neither its cost nor its wear',
            async () => {
              await rate('70', { [GRADE]: HARD });
              assert.deepEqual(await months(), wears);
              await w.monthsAgo(unit, 12);
              assert.equal(await w.wornUp(unit, 2250), 12);
              const books = await w.ledger();
              assert.equal(books['1500'], '450.00');
              assert.equal(books['1590'], '-270.00');
              assert.equal(books['6300'], '270.00');
              assert.deepEqual(await w.reconciled(), [
                { difference: '0', first: null },
              ]);
            },
          );

          await t.test(
            'after a year it goes back to stock at 180.00, and nothing of it stays behind',
            async () => {
              assert.match(
                await w.agreed('backToStock', unit, {}),
                /comes back at CAD 180\.00: it cost CAD 450\.00 and CAD 270\.00 is worn/u,
              );
              assert.deepEqual(await w.held(item), ['1', '180.00']);
              const books = await w.ledger();
              assert.equal(books['1500'] ?? '0.00', '0.00');
              assert.equal(books['1590'] ?? '0.00', '0.00');
              assert.equal(books['6300'], '270.00');
              assert.deepEqual(await w.reconciled(), [
                { difference: '0', first: null },
              ]);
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

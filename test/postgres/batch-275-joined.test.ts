// postgres-suite: postgres-600 (estimate 400 s)
/**
 * BATCH-275: what the joined pieces come to together, the units of one order.
 * Two companies, each on a database of its own. Orders and shops are a test case
 * only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { pressFollowed } from '../helpers/press-followed.js';
import {
  entity,
  field,
  type Json,
  N,
  relation,
} from '../helpers/proof-names.js';
import { when, withProofWorld } from '../helpers/proof-world.js';
import {
  INVOICE,
  OPEN_STEPS,
  openOrders,
  priceOf,
  RULE,
  UNIT,
} from '../helpers/several-units.js';
import { JOBS, unitPairSteps } from '../helpers/unit-pair-steps.js';
import { draftPriceRule } from '../../packages/customization/src/index.js';
import { later } from '../helpers/proof-hire-price.js';
import { type StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { reportOf } from '../helpers/result-report-world.js';
import { link, recordType, set } from '../helpers/three-in-one-setup.js';

/**
 * BATCH-275: two units of one order (SEVERAL-UNITS-1), each with its delivery
 * and its collection in one list of jobs (RECORD-FOLLOWS-2): four jobs, never
 * five. A unit that is taken off calls off its own two and no other.
 */
{
  test('two units, four jobs in one list', { timeout: 1_200_000 }, (t) =>
    withProofWorld(
      'batch-275-unit-pairs',
      [...OPEN_STEPS, ...unitPairSteps],
      async (w) => {
        const s = await openOrders(w);
        const { runtime } = w.world;
        /** Every job in the list, as "unit direction stage day". */
        const jobs = async () =>
          (await w.world.list(`${N}query.${JOBS}_list`))
            .map(({ values }) => {
              const part = (of: string) =>
                Object.values(values)
                  .map(String)
                  .find((v) => v.includes(of))
                  ?.split(of)[1];
              return [
                values[field(`${JOBS}_name`)],
                part(`:option.${JOBS}_direction_`),
                part(`:state.${JOBS}_`),
                values[field(`${JOBS}_day`)],
              ].join(' ');
            })
            .sort();
        const order = await s.order(s.alder, 'Two units');
        const unit = async (number: string, from: string, to: string) => {
          const line = randomUUID();
          const read = await pressFollowed(
            runtime,
            `${N}operation.${UNIT}_create`,
            {
              recordId: line,
              legalEntityId: COMPANY,
              values: {
                [field(`${UNIT}_line_number`)]: number,
                [field(`${UNIT}_what`)]: `Unit ${number}`,
                [field(`${UNIT}_starts_at`)]: when(from),
                [field(`${UNIT}_ends_at`)]: when(to),
                [field(`${UNIT}_amount`)]: '5',
              },
              relations: { [relation(`${UNIT}_parent`)]: order.id },
            } as never,
          );
          assert.equal(read.length, 2, read.join('\n'));
          return line;
        };
        const one = await unit('1', '2027-06-01T09:00', '2027-06-04T09:00');
        const two = await unit('2', '2027-06-02T09:00', '2027-06-09T09:00');
        const planned = [
          'Unit 1 back planned 2027-06-04',
          'Unit 1 out planned 2027-06-01',
          'Unit 2 back planned 2027-06-09',
          'Unit 2 out planned 2027-06-02',
        ];

        await t.test('each unit has its own two, in one list', async () => {
          assert.deepEqual(await jobs(), planned);
        });

        await t.test(
          'another last day of one unit moves its collection alone, and makes none',
          async () => {
            const patched = async (patch: object) =>
              pressFollowed(runtime, `${N}operation.${UNIT}_update`, {
                ...(await w.onRecord(UNIT, two)),
                patch,
              } as never);
            const read = await patched({
              [field(`${UNIT}_ends_at`)]: when('2027-06-11T09:00'),
            });
            assert.equal(read.length, 1, read.join('\n'));
            assert.match(read[0]!, /\(Back\).* moves from 9 June 2027 to 11/u);
            // A save that changes no day makes and moves nothing.
            assert.deepEqual(
              await patched({ [field(`${UNIT}_what`)]: 'Unit two' }),
              [],
            );
            planned[2] = 'Unit 2 back planned 2027-06-11';
            assert.deepEqual(await jobs(), planned);
          },
        );

        await t.test(
          'one unit taken off: its two are called off, the other two stay',
          async () => {
            const read = await pressFollowed(
              runtime,
              `${N}operation.${UNIT}_archive`,
              (await w.onRecord(UNIT, one)) as never,
            );
            assert.equal(read.length, 2, read.join('\n'));
            for (const sentence of read) assert.match(sentence, /called off/u);
            assert.deepEqual(await jobs(), [
              'Unit 1 back not_needed 2027-06-04',
              'Unit 1 out not_needed 2027-06-01',
              ...planned.slice(2),
            ]);
          },
        );
      },
    ),
  );
}

/**
 * BATCH-275: units of an order (SEVERAL-UNITS-1) at a price per month by the
 * calendar (PRICE-DAYS-1), and the result of each shop (SHOP-RESULT-1B).
 * 930.00 a month: each day of July is 930.00 / 31 = 30.00, and a whole July is
 * 930.00 in the shop whose bill it is.
 */
{
  const SHOPS = 'custom_shops';
  const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const STEPS = [
    ...OPEN_STEPS.slice(0, -1),
    {
      name: 'A price per month for each unit',
      draft: (authored: Json) =>
        draftPriceRule(
          authored,
          priceOf({ unit: 'month', also: [], schedule: 'calendarMonth' }),
        ),
    },
    {
      name: 'The shop on an invoice',
      draft: () =>
        set([
          recordType('Shops', [
            { label: 'Name', type: 'text', required: true },
          ]),
          link(entity(INVOICE), 'Shop', entity(SHOPS), false),
        ]),
    },
    {
      name: 'Result by shop',
      draft: () => ({
        kind: 'declareResultMark',
        entity: entity(SHOPS),
        name: 'Shop',
        sources: [relation(`${INVOICE}_shop`)],
      }),
    },
  ];
  const [JULY, AUGUST] = ['2027-07-01T00:00', '2027-08-01T00:00'];

  test('a whole July is 930.00 per shop', { timeout: 1_200_000 }, (t) =>
    withProofWorld('batch-275-units-shops', STEPS, async (w) => {
      const s = await openOrders(w);
      const { runtime } = w.app;
      const context = await runtime.entry.run(MANAGER, (view) =>
        Promise.resolve(trustedContextForRequestRuntimeView(view)),
      );
      const books = await reportOf({
        pool: w.pool,
        scope: [context.tenantId, context.environmentId],
        principal: context.principalId,
        app: runtime,
      } as never);
      /** The shop on a draft, past every page: the edit of a saved record takes
       * no link yet, so a person cannot choose it there (PROOF-3, row 10). */
      const inShop = async (invoice: string, where: string) => {
        const { rows } = await w.pool.query<{ plan: StorageTargetPayloadV1 }>(
          `SELECT north_star_internal.booking_projection(tenant_id,environment_id,release_id,'storageTargetPayload') AS plan
           FROM platform.active_release_pointers WHERE tenant_id=$1`,
          [context.tenantId],
        );
        const link = rows[0]!.plan.relations.find(
          ({ relationId }) => relationId === relation(`${INVOICE}_shop`),
        )!;
        const paper = rows[0]!.plan.entities.find(
          ({ entityId }) => entityId === link.sourceEntityId,
        )!;
        const done = await w.pool.query(
          `UPDATE north_star_module."${paper.physicalTableName}" SET "${link.relationColumn!.physicalName}"=$2 WHERE record_id=$1`,
          [invoice, where],
        );
        assert.equal(done.rowCount, 1);
      };
      const shop = (name: string) => w.create(SHOPS, { name });
      const [north, south] = [await shop('North'), await shop('South')];
      await w.clock('2027-05-01T09:00');
      const priced = await s.order(s.alder, 'Prices');
      const holder = await priced.unit('2027-05-01T09:00', '2027-05-02T09:00');
      await w.publish(UNIT, holder.line, RULE, { price: '930' });
      const out = async (...ends: string[]) => {
        await w.clock(later(JULY, -1));
        const o = await s.ordered(...ends.map((end) => [JULY, end] as const));
        await w.clock(JULY);
        for (const unit of o.units) await unit.out();
        return o;
      };
      /** Three units in one order: the whole of July, ten days of it, and one. */
      const many = await out(AUGUST, '2027-07-11T00:00', '2027-07-02T00:00');
      const one = await out(AUGUST);
      const [a, b, d] = many.units.map(({ line }) => line) as [
        string,
        string,
        string,
      ];
      const c = one.units[0]!.line;

      await t.test(
        'July is 930.00, ten days of it 300.00 and one day 30.00, each bill in its shop',
        async () => {
          await w.clock('2027-07-02T00:00');
          await many.units[2]!.back();
          await w.clock('2027-07-11T00:00');
          await many.units[1]!.back();
          await w.clock(AUGUST);
          await many.units[0]!.back();
          await one.units[0]!.back();
          for (const id of [many.id, one.id])
            assert.equal(await s.generate(id), 'succeeded');
          assert.deepEqual(
            [
              await s.cents(a),
              await s.cents(b),
              await s.cents(d),
              await s.cents(c),
            ],
            [['93000'], ['30000'], ['3000'], ['93000']],
          );
          const [first, ...more] = await s.invoicesOf(a, b, d);
          assert.equal(more.length, 0);
          const [second] = await s.invoicesOf(c);
          for (const [invoice, where] of [
            [first!, north],
            [second!, south],
          ] as const) {
            await inShop(invoice, where);
            assert.equal(
              await w.issue(INVOICE, invoice, '2027-07-31'),
              'succeeded',
            );
          }
          const july = { from: '2027-07-01', asOf: '2027-07-31' };
          const { line } = await books.byShop(COMPANY, july);
          assert.deepEqual(line('Marked so far'), {
            North: '1260.00',
            South: '930.00',
          });
          await books.agrees(COMPANY, 'after both bills', july);
        },
      );
    }),
  );
}

// postgres-suite: postgres-600 (estimate 600 s)
/**
 * BATCH-275: what the joined pieces come to together. Four companies, each on a
 * database of its own; one file, so that they take one test machine. Orders,
 * hires and shops are a test case only (rule 17).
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
import { hires, later } from '../helpers/proof-hire-price.js';
import {
  INVOICE as HIRE_INVOICE,
  STANDARD,
} from '../helpers/proof-hire-designs.js';
import { answering } from '../helpers/credit-frees-world.js';
import {
  HIRE,
  historyOnTheClock,
  RHYTHM_AHEAD_STEPS,
  RHYTHM_STEPS,
  ruleChoice,
  says,
  type Says,
} from '../helpers/rhythm-hires.js';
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
 * BATCH-275: a price per month by the calendar (PRICE-DAYS-1) billed as each
 * customer says (RHYTHM-CUSTOMER-1). 930.00 a month, 11 June to 1 August: 20 of
 * 30 days, 620.00, and a whole July, 930.00, are 1,550.00 under every rhythm,
 * and every bill tells the days it charges.
 */
{
  const [START, END] = ['2027-06-11T00:00', '2027-08-01T00:00'];
  const STEPS = RHYTHM_STEPS.map((step) =>
    step.name === `${HIRE.label}: price rule`
      ? {
          ...step,
          draft: (authored: Parameters<typeof step.draft>[0]) =>
            draftPriceRule(
              authored,
              ruleChoice({
                unit: 'month',
                also: [],
                schedule: 'calendarMonth',
                invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
              }),
            ),
        }
      : step,
  );
  const JUNE = 'June 11 to 30: 20 of 30 days of 930.00 = 620.00';
  const JULY = 'July 1 to 31: 31 of 31 days of 930.00 = 930.00';

  test(
    '930.00 a month: 1,550.00 in all, however often it is billed',
    { timeout: 1_200_000 },
    async (t) => {
      await withProofWorld('batch-275-month-rhythm', STEPS, async (w) => {
        await w.books();
        await historyOnTheClock(w);
        await w.clock('2027-05-01T09:00');
        const h = hires(w);
        const customer = async (name: string, what: Says) => {
          await w.clock('2027-05-01T09:00');
          const id = await w.party(name);
          await says(w, 'party', id, what);
          return id;
        };
        await h.priced(HIRE, await w.party('Prices'), { price: '930' });
        type Hire = Awaited<ReturnType<typeof h.hire>>;
        /** What the lines of its bills say, in their order. */
        const reasons = async (one: Hire) => {
          const said: string[] = [];
          for (const charge of await w.charges(one.id)) {
            const line = (await w.linesOf(HIRE_INVOICE, charge.invoice)).find(
              ({ recordId }) => recordId === charge.line,
            );
            said.push(
              Object.values(line!.values)
                .map(String)
                .find((v) => v.includes(' days of ')) ?? 'no days',
            );
          }
          return said;
        };
        /** Out on 11 June, billed and issued at each moment, back on 1 August. */
        const billed = async (
          who: string,
          bills: readonly (readonly [string, readonly string[]])[],
        ) => {
          await w.clock('2027-05-20T09:00');
          const one = await h.hire(HIRE, who, START, END);
          await one.book();
          await one.out();
          for (const [moment, stand] of bills) {
            if (moment === END) await one.back(moment);
            else await w.clock(moment);
            const before = (await one.amounts()).length;
            await h.billed(one, stand, `at ${moment}`);
            if (stand.length > before)
              await one.issue(later(moment, -0.5).slice(0, 10));
          }
          await one.generate();
          const amounts = await one.amounts();
          assert.deepEqual(amounts, bills.at(-1)![1], 'nothing more to bill');
          assert.equal(
            amounts.reduce((sum, amount) => sum + Number(amount), 0),
            1550,
          );
          return one;
        };

        await t.test('by the month: 620.00 and 930.00', async () => {
          const one = await billed(await customer('Birch', { day: 31 }), [
            ['2027-06-30T00:00', []],
            ['2027-07-01T00:00', ['620.00']],
            [END, ['620.00', '930.00']],
          ]);
          assert.deepEqual(await reasons(one), [`${JUNE}.`, `${JULY}.`]);
        });

        await t.test('every 28 days: 860.00 and 690.00', async () => {
          const one = await billed(await customer('Cedar', { days: 28 }), [
            ['2027-07-08T00:00', []],
            ['2027-07-09T00:00', ['860.00']],
            [END, ['860.00', '690.00']],
          ]);
          const [first, second] = await reasons(one);
          assert.ok(first!.startsWith(`${JUNE}; `), first);
          assert.match(
            first!,
            /July 1 to 8: 8 of 31 days of 930\.00 = 240\.00/u,
          );
          assert.match(second!, /31 of 31 days of 930\.00/u);
        });

        await t.test('once, when it is done: 1,550.00', async () => {
          const one = await billed(await customer('Elm', { done: true }), [
            ['2027-07-09T00:00', []],
            [END, ['1550.00']],
          ]);
          assert.deepEqual(await reasons(one), [`${JUNE}; ${JULY}.`]);
        });

        await t.test(
          'through the 15th of each month: 155.00, 915.00 and 480.00',
          async () => {
            const one = await billed(await customer('Fir', { day: 15 }), [
              ['2027-06-16T00:00', ['155.00']],
              ['2027-07-16T00:00', ['155.00', '915.00']],
              [END, ['155.00', '915.00', '480.00']],
            ]);
            for (const said of await reasons(one))
              assert.match(said, / of 3[01] days of 930\.00/u);
          },
        );

        await t.test(
          'changed on the running hire: no day twice, none left out',
          async () => {
            const who = await customer('Oak', { days: 28 });
            await w.clock('2027-05-20T09:00');
            const one = await h.hire(HIRE, who, START, END);
            await one.book();
            await one.out();
            await w.clock('2027-07-09T00:00');
            await h.billed(one, ['860.00']);
            await one.issue('2027-07-08');
            await says(w, HIRE.local, one.id, { day: 31 });
            await one.back(END);
            await h.billed(one, ['860.00', '690.00']);
          },
        );
      });
    },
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

/**
 * A bill credited whole and freed (CREDIT-FREES-1), then billed again under
 * another rhythm (RHYTHM-CUSTOMER-1). 90.00 a day, 330.00 a week, 840.00 for 28
 * days: 1 June to 1 August is 2,010.00, whatever was credited and whichever
 * rhythm bills it again: no day twice, none left out.
 */
{
  const CREDIT = 'custom_hire_credit';
  const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];

  test(
    'credited whole, billed again in another rhythm: 2,010.00',
    { timeout: 1_200_000 },
    async (t) => {
      await withProofWorld(
        'batch-275-freed-rhythm',
        RHYTHM_AHEAD_STEPS,
        async (w) => {
          await w.books();
          await historyOnTheClock(w);
          await w.clock('2027-05-01T09:00');
          const h = hires(w);
          const cedar = await w.party('Cedar');
          await says(w, 'party', cedar, { days: 28 });
          await h.priced(HIRE, cedar, STANDARD);
          // The fee once at the start has a price of nothing: only time counts.
          const holder = await h.hire(
            HIRE,
            cedar,
            '2026-05-01T09:00',
            '2026-05-02T09:00',
          );
          await w.publish(HIRE.local, holder.id, 'Delivery', { price: '0' });
          const { issued } = answering(w.app.runtime, CREDIT);
          type Hire = Awaited<ReturnType<typeof h.hire>>;
          const out = async () => {
            await w.clock('2027-05-20T09:00');
            const one = await h.hire(HIRE, cedar, START, END);
            await one.book();
            await one.out();
            return one;
          };
          /** The live charges for time, in their order. */
          const time = async (one: Hire) =>
            (await w.charges(one.id)).filter((c) => c.component !== 'delivery');
          const stands = async (one: Hire, expected: readonly string[]) =>
            assert.deepEqual(
              (await time(one)).map((c) => (Number(c.cents) / 100).toFixed(2)),
              expected,
            );
          const billed = async (one: Hire, expected: readonly string[]) => {
            assert.equal(await one.generate(), 'succeeded');
            await stands(one, expected);
          };
          /** The bill of this charge, credited whole: "Bill it again". */
          const credited = async (charge: string, day: string) => {
            const { invoice, line, cents } = (await w.charges(charge)).find(
              (c) => c.component !== 'delivery',
            )!;
            const id = await w.create(
              CREDIT,
              { name: 'Wrong', currency: 'CAD', document_date: day },
              { customer: cedar, invoice },
            );
            await w.create(
              `${CREDIT}_lines`,
              { line_number: '1', amount: String(Number(cents) / 100) },
              { parent: id, invoice_line: line },
            );
            await issued(id, 'bill');
            return id;
          };
          const voidCredit = async (id: string) =>
            w
              .press(`${CREDIT}_action_void`, await w.onRecord(CREDIT, id, {}))
              .then(
                () => 'done',
                (error: Error & { sentence?: string }) =>
                  error.sentence ?? error.message,
              );

          await t.test(
            'the only bill, then by the month: 1,020.00 and 990.00',
            async () => {
              const one = await out();
              await w.clock('2027-06-29T00:00');
              await billed(one, ['840.00']);
              await one.issue('2027-06-28');
              await w.clock('2027-06-30T09:00');
              const credit = await credited(one.id, '2027-06-30');
              await stands(one, []);
              await says(w, HIRE.local, one.id, { day: 31 });
              await w.clock('2027-07-01T00:00');
              await billed(one, ['1020.00']);
              // The credited days stand on the new bill, so they do not come back.
              assert.match(
                await voidCredit(credit),
                /creditVoidBilledAgain|would be billed twice/u,
              );
              await one.issue('2027-06-30');
              await one.back(END);
              await billed(one, ['1020.00', '990.00']);
              await billed(one, ['1020.00', '990.00']);
            },
          );

          await t.test(
            'the first of two bills, then once at the end: 2,010.00 in all',
            async () => {
              const one = await out();
              for (const [moment, day, stand] of [
                ['2027-06-29T00:00', '2027-06-28', ['840.00']],
                ['2027-07-27T00:00', '2027-07-26', ['840.00', '840.00']],
              ] as const) {
                await w.clock(moment);
                await billed(one, stand);
                await one.issue(day);
              }
              await w.clock('2027-07-28T09:00');
              await credited(one.id, '2027-07-28');
              await stands(one, ['840.00']);
              await says(w, HIRE.local, one.id, { done: true });
              await billed(one, ['840.00']);
              await one.back(END);
              assert.equal(await one.generate(), 'succeeded');
              const cents = (await time(one)).map((c) => Number(c.cents));
              assert.equal(
                cents.reduce((sum, one) => sum + one, 0),
                201000,
                cents.join(' '),
              );
              assert.equal(await one.generate(), 'succeeded');
              assert.equal((await time(one)).length, cents.length);
            },
          );
        },
      );
    },
  );
}

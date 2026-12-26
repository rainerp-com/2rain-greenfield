// postgres-suite: postgres-614 (estimate 400 s)
/**
 * BATCH-275: what the joined pieces come to together, how often a hire is billed.
 * Two companies, each on a database of its own. Hires are a test case only
 * (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withProofWorld, type ProofWorld } from '../helpers/proof-world.js';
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
 * A bill credited whole and freed (CREDIT-FREES-1), then billed again under
 * another rhythm (RHYTHM-CUSTOMER-1). 90.00 a day, 330.00 a week, 840.00 for 28
 * days: 1 June to 1 August is 2,010.00, whatever was credited and whichever
 * rhythm bills it again: no day twice, none left out.
 */
{
  const CREDIT = 'custom_hire_credit';
  const END = '2027-08-01T00:00';

  type Price = Parameters<ReturnType<typeof hires>['priced']>[2];
  /** Hires of one customer, with an invoice, its credit note and a price. */
  const company = async (w: ProofWorld, price: Price, start: string) => {
    await w.books();
    await historyOnTheClock(w);
    await w.clock('2027-05-01T09:00');
    const h = hires(w);
    const cedar = await w.party('Cedar');
    await says(w, 'party', cedar, { days: 28 });
    await h.priced(HIRE, cedar, price);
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
      const one = await h.hire(HIRE, cedar, start, END);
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
    const credited = async (charge: string, day: string, which = 0) => {
      const { invoice, line, cents } = (await w.charges(charge)).filter(
        (c) => c.component !== 'delivery',
      )[which]!;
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
      w.press(`${CREDIT}_action_void`, await w.onRecord(CREDIT, id, {})).then(
        () => 'done',
        (error: Error & { sentence?: string }) =>
          error.sentence ?? error.message,
      );

    return { out, billed, stands, time, credited, voidCredit };
  };

  test(
    'credited whole, billed again in another rhythm: 2,010.00',
    { timeout: 1_200_000 },
    async (t) => {
      await withProofWorld(
        'batch-275-freed-rhythm',
        RHYTHM_AHEAD_STEPS,
        async (w) => {
          const { out, billed, stands, time, credited, voidCredit } =
            await company(w, STANDARD, '2027-06-01T00:00');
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

          /** 28 days ahead, twice: both issued, the second credited and freed. */
          const secondFreed = async () => {
            const one = await out();
            await says(w, HIRE.local, one.id, { days: 28, ahead: true });
            await w.clock('2027-06-01T01:00');
            await billed(one, ['840.00']);
            await w.clock('2027-06-29T00:00');
            await one.issue('2027-06-28');
            await w.clock('2027-06-29T01:00');
            await billed(one, ['840.00', '840.00']);
            // A bill for days to come is issued once they have passed.
            await w.clock('2027-07-27T00:00');
            await one.issue('2027-07-26');
            await w.clock('2027-07-28T09:00');
            await credited(one.id, '2027-07-28', 1);
            await stands(one, ['840.00']);
            return one;
          };
          await t.test(
            'billed ahead, credited, then by the month: 180.00 and 990.00',
            async () => {
              const one = await secondFreed();
              await says(w, HIRE.local, one.id, {
                days: null,
                day: 31,
                ahead: false,
              });
              await billed(one, ['840.00', '180.00']);
              await one.issue('2027-06-30');
              await one.back(END);
              await billed(one, ['840.00', '180.00', '990.00']);
              await billed(one, ['840.00', '180.00', '990.00']);
            },
          );
          await t.test(
            'billed ahead, credited, back after 37 days: 510.00 and no more',
            async () => {
              // 28 days, a week and two days: 840.00 + 330.00 + 180.00.
              const one = await secondFreed();
              await one.lateBack('2027-07-08T00:00');
              await billed(one, ['840.00', '510.00']);
              await billed(one, ['840.00', '510.00']);
            },
          );
        },
      );
    },
  );

  /**
   * The same with a price per month by the calendar (PRICE-DAYS-1): 930.00, from
   * 11 June to 1 August 1,550.00.
   */
  test(
    'a month credited whole, billed again every 28 days: 1,550.00',
    { timeout: 1_200_000 },
    async () => {
      const steps = RHYTHM_AHEAD_STEPS.map((step) =>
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
                    rhythm: { ahead: true },
                  }),
                ),
            }
          : step,
      );
      await withProofWorld('batch-275-freed-month', steps, async (w) => {
        const { out, billed, stands, time, credited, voidCredit } =
          await company(w, { price: '930' }, '2027-06-11T00:00');
        const one = await out();
        await says(w, HIRE.local, one.id, { day: 31 });
        await w.clock('2027-07-01T00:00');
        await billed(one, ['620.00']);
        await one.issue('2027-06-30');
        await w.clock('2027-07-02T09:00');
        const credit = await credited(one.id, '2027-07-02');
        await stands(one, []);
        await says(w, HIRE.local, one.id, { days: 28, day: null });
        await w.clock('2027-07-09T00:00');
        await billed(one, ['860.00']);
        assert.match(
          await voidCredit(credit),
          /creditVoidBilledAgain|would be billed twice/u,
        );
        await one.issue('2027-07-08');
        await one.back(END);
        await billed(one, ['860.00', '690.00']);
        await billed(one, ['860.00', '690.00']);

        /** Billed ahead by the month: June 620.00 and July 930.00, both issued
         * once their days have passed; then this one credited and freed. */
        const ahead = async (freed: 0 | 1) => {
          const hire = await out();
          await says(w, HIRE.local, hire.id, { day: 31, ahead: true });
          await w.clock('2027-06-11T01:00');
          await billed(hire, ['620.00']);
          await w.clock('2027-07-01T00:00');
          await hire.issue('2027-06-30');
          await w.clock('2027-07-01T01:00');
          await billed(hire, ['620.00', '930.00']);
          await w.clock('2027-08-01T00:00');
          await hire.issue('2027-07-31');
          await w.clock('2027-08-01T09:00');
          await credited(hire.id, '2027-08-01', freed);
          await stands(hire, [freed ? '620.00' : '930.00']);
          return hire;
        };
        /** What stands for time once Generate has nothing more to add. */
        const inAll = async (hire: Awaited<ReturnType<typeof out>>) => {
          for (let press = 0; press < 2; press += 1)
            assert.equal(await hire.generate(), 'succeeded');
          return (await time(hire)).map((c) => Number(c.cents) / 100);
        };
        const sum = (amounts: readonly number[]) =>
          amounts.reduce((all, amount) => all + amount, 0);

        // Nine of 31 days of July: 270.00, with June 890.00.
        const early = await ahead(1);
        await early.lateBack('2027-07-10T00:00');
        assert.deepEqual(await inAll(early), [620, 270]);

        // July again every 28 days: 860.00 - 620.00 = 240.00, then 690.00.
        const other = await ahead(1);
        await says(w, HIRE.local, other.id, {
          days: 28,
          day: null,
          ahead: false,
        });
        await other.lateBack(END);
        const again = await inAll(other);
        assert.equal(sum(again), 1550, again.join(' '));
        assert.equal(again[0], 620);

        // June again while July stands: 620.00, and July is not touched.
        const june = await ahead(0);
        await says(w, HIRE.local, june.id, {
          days: 28,
          day: null,
          ahead: false,
        });
        await june.lateBack(END);
        const both = await inAll(june);
        assert.equal(sum(both), 1550, both.join(' '));
        assert.equal(both[0], 930);
      });
    },
  );
}

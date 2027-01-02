// postgres-suite: postgres-927 (estimate 420 s)
/**
 * PICK-2: gathering what can be billed onto a draft, as choices, held against the
 * button as it is. On PostgreSQL, through the gateway that a person presses at.
 * 1. Every way that a record is counted and priced, with the shown boxes alone:
 *    what the blocks say will stand there is what the button wrote, to the cent.
 * 2. What is none of the bill: another customer, company, stage, money or day.
 * 3. A table without a row that fits stops the press, and nothing is written.
 * 4. Once only: on this draft, on another one, on one that was put away, issued
 *    and made void, with the books even each time.
 * 5. Pressed again after something changed: the line goes, or is written anew.
 * 6. Two companies with the same names: one never changes the other.
 * What is missing, and cases from a fixed seed: `paper-gather-cases.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { heldBehaviors } from '../../packages/canonical-model/src/act-behavior.js';
import { DOCGEN_COLLECT_CAP } from '../../packages/canonical-model/src/document-generation.js';
import { PAPER_GATHER } from '../../packages/canonical-model/src/paper-gather-behavior.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  amountsOf,
  bare,
  billOf,
  DAYS,
  FULL,
  gatherDesign,
  gatherProof,
  kiteOf,
  paperGatherWorld,
  WAYS,
  type GatherWorld,
  type Kite,
} from '../helpers/paper-gather-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const design = gatherDesign();
/** What the record of `FULL` comes to, worked out by hand for each way: 2.5 of
 * it, 2.5 times 1.5, or two hours and twenty minutes. */
const COMES_TO = [
  ...['8.33', '17.81', '2.50', '12.50', '2.75', '0.83', '4.12', '1.25'],
  ...['12.50', '26.72', '3.75', '18.75', '4.12', '1.25', '6.19', '1.88'],
  ...['7.78', '16.62', '2.33', '11.67', '2.92', '0.78', '4.38', '1.17'],
];
/** The first way of each bill: a number that is typed. */
const TYPED = 1;
const HOURS = WAYS.findIndex(
  ({ counted, priced }) => counted === 'hours' && priced === 'own',
);
test(
  'what the blocks gather onto a draft is what the button gathers',
  { timeout: 1_200_000 },
  async (t) => {
    await withConfigWorld(
      'paper-gather',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperGatherWorld(at, design);
        const { both, met, twins, whyOf } = gatherProof(w);
        await t.test(
          'every way makes the same line from the boxes it shows, to the cent',
          async () => {
            assert.equal(WAYS.length, COMES_TO.length);
            for (const [k, way] of WAYS.entries()) {
              const { contract, chosen } = w.kindFor(k + 1);
              const words = JSON.stringify(way);
              assert.deepEqual(chosen, way);
              assert.deepEqual(
                heldBehaviors(PAPER_GATHER, chosen).needs.length,
                1,
              );
              const shown = contract.always[0]!.shows!.map(
                ({ value }) => value,
              );
              // Nothing but these, and what one that is worked out is made of.
              const values = Object.fromEntries(
                Object.entries(FULL).filter(
                  ([key]) =>
                    shown.some((id) => id.endsWith(`_${k + 1}_${key}`)) ||
                    (way.counted === 'workedOut' &&
                      ['long', 'wide'].includes(key)),
                ),
              );
              const { pressed } = await twins(
                { n: k + 1, kites: [{ n: k + 1, values }] },
                words,
              );
              assert.deepEqual(amountsOf(pressed.lines), [COMES_TO[k]], words);
            }
            // And all those of one bill by one press.
            for (const n of [1, 2, 3]) {
              const of = WAYS.flatMap((_way, k) =>
                billOf(k + 1) === billOf(n) ? [k + 1] : [],
              );
              const { pressed } = await twins(
                { n, kites: of.map((one) => ({ n: one, values: FULL })) },
                billOf(n),
              );
              assert.deepEqual(
                amountsOf(pressed.lines),
                of.map((one) => COMES_TO[one - 1]).sort(),
              );
            }
          },
        );

        await t.test(
          'what the bill itself lacks is refused first, and no bill but a draft is filled',
          async () => {
            for (const n of [1, 2, 3]) {
              const { first, last } = w.gatheringFor(n).gathering.paper;
              const kites = [{ n, values: FULL }];
              for (const [bill, value] of [
                [{ until: DAYS.until }, first],
                [{ from: DAYS.from }, last],
                [{ from: '2026-04-01', until: '2026-03-31' }, 'days'],
              ] as const) {
                const { planned, asToday } = await twins(
                  { n, kites, bill },
                  value,
                );
                assert.deepEqual([planned.code, planned.value], [SAID, value]);
                assert.match(asToday.said, /Set the period/u);
              }
            }
          },
        );

        await t.test(
          'a table without a row that fits, or with two, or with an empty one stops the press',
          async () => {
            const at = (rates: string, bandBy: string) =>
              WAYS.findIndex(
                (one) => one.rates === rates && one.bandBy === bandBy,
              ) + 1;
            for (const [n, values, value, said] of [
              [
                at('band', 'counted'),
                { zone: 'none' },
                'rate 1',
                /no rate in/u,
              ],
              // Below the first one that begins.
              [
                at('band', 'counted'),
                { zone: 'B', count: '0.9999' },
                'rate 1',
                /no rate in/u,
              ],
              [
                at('band', 'another'),
                { zone: 'twice' },
                'rate 1',
                /start at the same value/u,
              ],
              [
                at('band', 'another'),
                { zone: 'unsaid' },
                'rate 1',
                /no price/u,
              ],
              [
                at('band', 'another'),
                { zone: 'begun' },
                'rate 1',
                /no starting value/u,
              ],
              [at('row', 'none'), { grade: '3' }, 'rate 1', /match it/u],
              [at('row', 'none'), { grade: '4' }, 'rate 1', /no price/u],
              [at('row', 'none'), { grade: '5' }, 'rate 1', /no rate in/u],
              [at('both', 'another'), { zone: 'twice' }, 'rate 2', /start at/u],
              [at('both', 'counted'), { grade: '3' }, 'rate 1', /match it/u],
            ] as const) {
              const { planned, asToday } = await twins(
                { n, kites: [{ n, values: { ...FULL, ...values } }] },
                JSON.stringify(values),
              );
              assert.deepEqual([planned.code, planned.value], [SAID, value]);
              assert.match(asToday.said, said);
            }
            // The record that has the price has none.
            const n = WAYS.findIndex(({ priced }) => priced === 'linked') + 1;
            const { planned, pressed } = await both(
              await w.write({
                n,
                kites: [{ n, values: { ...FULL, tariff: 'unsaid' } }],
              }),
            );
            assert.match(planned.value!, /_tariff, its .*_price$/u);
            assert.match(pressed.said, /has no price/u);
          },
        );

        await t.test(
          'what is none of this bill stays off it, and the cent is rounded once, to the even one',
          async () => {
            const like = (values: Kite['values'] = {}, more = {}): Kite => ({
              ...{ n: TYPED, values: { ...FULL, ...values } },
              ...more,
            });
            const one = (price: string) => like({ count: '1', price });
            const { planned, pressed, mine } = await twins(
              {
                n: TYPED,
                kites: [
                  like({}, { of: 'another' }),
                  like({}, { stage: 'open' }),
                  like({}, { stage: 'seen' }),
                  like({}, { archived: true }),
                  like({ currency: 'USD' }),
                  like({ flown_on: '2026-02-28' }),
                  like({ flown_on: '2026-03-01' }),
                  like({ flown_on: '2026-03-31' }),
                  like({ flown_on: '2026-04-01' }),
                  like({ count: '0' }),
                  ...['0.005', '0.0051', '0.015', '0.025', '0.035'].map(one),
                ],
              },
              'none of this bill',
            );
            assert.deepEqual(whyOf({ planned, pressed }, mine), {
              ...{ 1: 'anotherCustomer', 2: 'anotherStage', 3: 'billed here' },
              ...{ 4: 'archived', 5: 'anotherMoney', 6: 'anotherDay' },
              ...{ 7: 'billed here', 8: 'billed here', 9: 'anotherDay' },
              ...{ 10: 'comesToNothing', 11: 'comesToNothing' },
              ...{ 12: 'billed here', 13: 'billed here', 14: 'billed here' },
              15: 'billed here',
            });
            assert.deepEqual(amountsOf(pressed.lines), [
              ...['0.01', '0.02', '0.02', '0.04', '8.33', '8.33', '8.33'],
            ]);
            // A price that never comes out even is kept to twelve places: so often
            // that the last of them, which is too much, comes to some cents.
            const parts =
              WAYS.findIndex(
                (way) =>
                  way.counted === 'typed' &&
                  way.priced === 'formula' &&
                  way.rates === 'none',
              ) + 1;
            const often = await twins(
              {
                n: parts,
                kites: [
                  {
                    n: parts,
                    values: {
                      ...FULL,
                      ...{ count: '70000000000', price: '10000', parts: '7' },
                    },
                  },
                ],
              },
              'so often',
            );
            assert.deepEqual(amountsOf(often.pressed.lines), [
              '90000000000000.02',
            ]);
            // One that is less than nothing stops all of them; only nothing, too.
            for (const [kites, value] of [
              [[like(), like({ count: '-1' })], 'amount'],
              [[like({ count: '0' })], 'record'],
              [[], 'record'],
            ] as const) {
              const { planned: no } = await twins({ n: TYPED, kites }, value);
              assert.deepEqual([no.code, no.value], [SAID, value]);
            }
          },
        );

        await t.test(
          'a day is a day of the calendar, and hours are those that passed',
          async () => {
            const n = HOURS + 1;
            const from = (begun_at: string, ended_at: string, day: string) => ({
              n,
              values: {
                ...FULL,
                ...{ price: '10', flown_on: day },
                ...{ begun_at, ended_at },
              },
            });
            const { planned, pressed, mine } = await twins(
              {
                n,
                kites: [
                  // Begun in February by the clock of the company, and in March
                  // by the one in Greenwich: the day that it says is what counts.
                  from(
                    ...([
                      '2026-03-01T05:00:00.000Z',
                      '2026-03-01T06:30:00.000Z',
                    ] as const),
                    '2026-02-28',
                  ),
                  from(
                    ...([
                      '2026-03-01T05:00:00.000Z',
                      '2026-03-01T06:30:00.000Z',
                    ] as const),
                    '2026-03-01',
                  ),
                  // Over the night in which the clocks there go forward: from one
                  // to five, and three hours.
                  from(
                    ...([
                      '2026-03-08T08:00:00.000Z',
                      '2026-03-08T11:00:00.000Z',
                    ] as const),
                    '2026-03-08',
                  ),
                  // One second, and a thousandth of one.
                  from(
                    ...([
                      '2026-03-10T08:00:00.000Z',
                      '2026-03-10T08:00:01.801Z',
                    ] as const),
                    '2026-03-31',
                  ),
                ],
              },
              'moments',
            );
            assert.deepEqual(whyOf({ planned, pressed }, mine), {
              ...{ 1: 'anotherDay', 2: 'billed here' },
              ...{ 3: 'billed here', 4: 'billed here' },
            });
            assert.deepEqual(amountsOf(pressed.lines), [
              ...['0.01', '15.00', '30.00'],
            ]);
            // Ended before it began: less than nothing.
            const back = await twins(
              {
                n,
                kites: [
                  from(
                    ...([
                      '2026-03-10T08:00:00.000Z',
                      '2026-03-10T07:00:00.000Z',
                    ] as const),
                    '2026-03-10',
                  ),
                ],
              },
              'backwards',
            );
            assert.equal(back.planned.value, 'amount');
          },
        );

        await t.test(
          'pressed again: what stands stays, what changed is written anew, what went away goes',
          async () => {
            const n = TYPED;
            const written = await w.write({
              n,
              kites: Array.from({ length: 4 }, () => ({ n, values: FULL })),
            });
            const [one, two, three, four] = written.kiteIds as [
              string,
              string,
              string,
              string,
            ];
            assert.equal((await both(written)).pressed.lines.length, 4);
            const again = await both(written, 'nothing changed');
            assert.equal(again.planned.value, 'record');
            const kite = kiteOf(n);
            const lines = `${billOf(n)}_lines`;
            const lineOf = async (recordId: string) =>
              String(
                (await w.linesOf(written)).find(
                  (row) => row.recordId === recordId,
                )!.lineId,
              );
            const step = async (
              what: string,
              said: string | Promise<string>,
              counts: readonly number[],
            ) => {
              assert.equal(await said, 'succeeded', what);
              const { planned, pressed } = await both(written, what);
              assert.ok(planned.plan, `${what}: ${String(planned.value)}`);
              assert.deepEqual(pressed.counts, counts, what);
              return planned.plan;
            };
            await step(
              'another price',
              w.change(kite, one, { price: '4' }),
              [1, 1],
            );
            // Its revision is another one, though it comes to the same.
            await step(
              'another zone',
              w.change(kite, one, { zone: 'B' }),
              [1, 1],
            );
            await step(
              'a day outside',
              w.change(kite, two, { flown_on: '2026-04-01' }),
              [0, 1],
            );
            await step(
              'and back',
              w.change(kite, two, { flown_on: '2026-03-31' }),
              [1, 0],
            );
            await step(
              'not done any more',
              w.act(kite, 'action_reopen', three).then(({ said }) => said),
              [0, 1],
            );
            await step(
              'an amount that somebody typed over',
              w.change(lines, await lineOf(four), { amount: '1' }),
              [1, 1],
            );
            await step(
              'a line that somebody took off',
              w.archive(lines, await lineOf(four)),
              [1, 1],
            );
            await step('put away', w.archive(kite, four), [0, 1]);
            // A price less: its line goes, and none is written while one lacks it.
            await w.change(kite, one, { price: undefined });
            const less = await step(
              'no price, and another one open',
              w.change(kite, two, { price: '9' }),
              [0, 2],
            );
            assert.deepEqual(
              less.refused.map(({ recordId }) => recordId),
              [one],
            );
            const { planned } = await both(written, 'and nothing to take off');
            assert.match(planned.value!, /_price$/u);
            await step(
              'and the price',
              w.change(kite, one, { price: '1' }),
              [2, 0],
            );
          },
        );

        await t.test(
          'a draft follows the table and the linked record until it is issued',
          async () => {
            const n =
              WAYS.findIndex(
                ({ counted, rates }) => counted === 'typed' && rates === 'band',
              ) + 1;
            const row = async (per: string) => {
              const fee = (await w.found('kite_fee')).find(
                ({ values, company }) =>
                  company === COMPANY &&
                  Object.entries(values).some(
                    ([key, value]) =>
                      key.endsWith('_begins') && Number(value) === 2.5,
                  ),
              )!;
              assert.equal(
                await w.change('kite_fee', fee.recordId, { per }),
                'succeeded',
              );
            };
            const written = await w.write({ n, kites: [{ n, values: FULL }] });
            assert.deepEqual(amountsOf((await both(written)).pressed.lines), [
              '2.75',
            ]);
            await row('2');
            assert.deepEqual(amountsOf((await both(written)).pressed.lines), [
              '5.00',
            ]);
            await row('1.1');
            const off = WAYS.findIndex(
              ({ priced, rates }) => priced === 'formula' && rates === 'none',
            );
            const less = await w.write({
              n: off + 1,
              kites: [{ n: off + 1, values: FULL }],
            });
            assert.deepEqual(amountsOf((await both(less)).pressed.lines), [
              COMES_TO[off],
            ]);
            await w.change('kite_flier', less.flierId, { off: '0' });
            assert.deepEqual(amountsOf((await both(less)).pressed.lines), [
              '2.78',
            ]);
          },
        );

        await t.test(
          'once only: on another draft, on one that is put away, issued, and made void; the books are even',
          async () => {
            await w.books.start('2026-01-01');
            for (const kind of ['receivable', 'revenue', 'other_income'])
              await w.books.account(kind);
            for (const n of [1, 2, 3]) {
              const bill = billOf(n);
              const of = WAYS.flatMap((_way, k) =>
                billOf(k + 1) === bill ? [k + 1] : [],
              );
              const first = await w.write({
                n,
                kites: of.map((one) => ({ n: one, values: FULL })),
              });
              const made = await both(first, 'the first');
              const second = {
                ...first,
                paperId: await w.bill(first),
              };
              const held = await both(second, 'the second');
              assert.equal(held.planned.value, 'record');
              assert.match(held.pressed.said, /is already on draft/u);
              // Put away, it gives back what it held, whoever presses next.
              await w.putAway(first, n !== 2);
              const freed = await both(second, 'given back');
              assert.equal(freed.planned.plan!.takenOff.length, of.length);
              assert.deepEqual(
                bare(freed.pressed.lines).map(({ values }) => ({
                  ...(values as object),
                  [w.gatheringFor(n).gathering.line.parentId]: '',
                })),
                bare(made.pressed.lines).map(({ values }) => ({
                  ...(values as object),
                  [w.gatheringFor(n).gathering.line.parentId]: '',
                })),
              );
              const act = (does: string) =>
                w.papers.press(bill, does, second.paperId);
              assert.equal(await act('issue'), 'succeeded');
              const booked = await w.entriesOf(second.paperId);
              // What its lines say, by their accounts, and all of it owed.
              const { lines } = freed.planned.plan!;
              const { amountId, accountId } = w.gatheringFor(n).gathering.line;
              const owed = new Map<string, number>();
              for (const { values } of lines) {
                const role =
                  (accountId && values[accountId]) ??
                  'northstar.ledger:role.revenue';
                owed.set(
                  role,
                  (owed.get(role) ?? 0) +
                    Number(values[amountId]!.replace('.', '')),
                );
              }
              const sum = [...owed.values()].reduce((a, b) => a + b, 0);
              assert.deepEqual(sumOf(booked), {
                'D northstar.ledger:role.receivable': sum,
                ...Object.fromEntries(
                  [...owed].map(([role, cents]) => [`C ${role}`, cents]),
                ),
              });
              assert.equal(
                (await both(second, 'issued')).planned.value,
                'draft',
              );
              const third = { ...first, paperId: await w.bill(first) };
              const billed = await both(third, 'billed already');
              assert.equal(billed.planned.value, 'record');
              assert.equal(await act('void'), 'succeeded');
              const after = await w.entriesOf(second.paperId);
              assert.equal(new Set(after.map(({ entry }) => entry)).size, 2);
              for (const entry of new Set(after.map((one) => one.entry)))
                assert.equal(
                  netOf(after.filter((one) => one.entry === entry)),
                  0,
                );
              const left = sumOf(after);
              for (const [key, cents] of Object.entries(left))
                assert.equal(
                  left[`${key.startsWith('D') ? 'C' : 'D'}${key.slice(1)}`],
                  cents,
                  key,
                );
              assert.equal((await both(second, 'void')).planned.value, 'draft');
              const anew = await both(third, 'free again');
              assert.deepEqual(
                amountsOf(anew.pressed.lines),
                amountsOf(made.pressed.lines),
              );
            }
          },
        );

        await t.test(
          'two companies with the same names: one changes nothing for the other',
          async () => {
            const other = await w.another();
            const n =
              WAYS.findIndex(
                ({ counted, rates, bandBy }) =>
                  counted === 'workedOut' &&
                  rates === 'band' &&
                  bandBy === 'counted',
              ) + 1;
            const values = { ...FULL, tariff: undefined };
            const mine = await w.write({ n, kites: [{ n, values }] });
            const theirs = await w.write({
              ...{ n, company: other, flierId: mine.flierId },
              kites: [{ n, values }],
            });
            const tables = async (company: string) =>
              JSON.stringify([
                (await w.found(kiteOf(n))).filter(
                  (one) => one.company === company,
                ),
                (await w.found(billOf(n))).filter(
                  (one) => one.company === company,
                ),
                (await w.found(`${billOf(n)}_lines`)).filter(
                  (one) => one.company === company,
                ),
              ]);
            const before = await tables(other);
            const here = await both(mine, 'here');
            assert.equal(
              whyOf(here, { ...mine, kiteIds: theirs.kiteIds })[1],
              'anotherCompany',
            );
            assert.equal(await tables(other), before);
            const ours = await tables(COMPANY);
            // By a table of its own, and not stopped by what the first billed.
            const there = await both(theirs, 'there');
            assert.equal(await tables(COMPANY), ours);
            assert.deepEqual(
              [here, there].map(({ pressed }) => amountsOf(pressed.lines)),
              [['4.12'], ['341.62']],
            );
          },
        );

        await t.test(
          `more than ${String(DOCGEN_COLLECT_CAP)} are refused, and so many are gathered, without a calendar too`,
          async () => {
            await w.books.noCalendar();
            const many = await w.write({
              n: TYPED,
              kites: Array.from({ length: DOCGEN_COLLECT_CAP + 1 }, () => ({
                ...{ n: TYPED, values: FULL },
              })),
            });
            const no = await both(many, 'one too many');
            assert.equal(no.planned.value, 'record');
            assert.match(no.pressed.said, /at most 200/u);
            await w.archive(kiteOf(TYPED), many.kiteIds[0]!);
            const { pressed } = await both(many, 'so many');
            assert.equal(pressed.lines.length, DOCGEN_COLLECT_CAP);
          },
        );
        assert.ok(met.lines > 300 && met.takenOff > 30, JSON.stringify(met));
        t.diagnostic(JSON.stringify(met));
      },
    );
  },
);

type Entries = Awaited<ReturnType<GatherWorld['entriesOf']>>;
const sumOf = (all: Entries) => {
  const sums: Record<string, number> = {};
  for (const { side, role, amount } of all)
    sums[`${side} ${role}`] = (sums[`${side} ${role}`] ?? 0) + Number(amount);
  return sums;
};
const netOf = (all: Entries) =>
  all.reduce(
    (net, { side, amount }) => net + (side === 'D' ? 1 : -1) * Number(amount),
    0,
  );

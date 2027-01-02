// postgres-suite: postgres-919 (estimate 200 s)
/**
 * PICK-2: money taken off a paper again, as choices, held against the act as it
 * is. On PostgreSQL, through the gateway that a person presses at.
 * 1. Every way, used in parts and taken off in parts: the same rows; then every
 *    paper is open as it was, and every account stands as it stood.
 * 2. What was taken off is used again, for what it is worth now.
 * 3. Each must left out, and each thing that cannot be: the same no, and no row.
 * 4. Presses from a fixed seed, on and off in any order.
 * 5. Two companies with the same numbers: one never changes the other.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { USES_AT_MOST } from '../../packages/canonical-model/src/paper-money-behavior.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  agrees,
  ALL_WAYS,
  FIRST,
  held,
  paperMoneyDesign,
  paperMoneyWorld,
  RATES,
  SECOND,
  THIRD,
  type Ends,
  type Source,
  type Uses,
} from '../helpers/paper-money-world.js';

test(
  'money taken off by the blocks leaves what the press of today leaves',
  { timeout: 900_000 },
  async (t) => {
    const design = paperMoneyDesign();
    await withConfigWorld(
      'paper-money-off',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperMoneyWorld(at, design);
        const count = { on: 0, off: 0, back: 0, refused: 0, again: 0 };
        /** Two that say the same, and what is used of each: by its place. */
        const twins = async (source: Source) => {
          const ends = [await w.write(source), await w.write(source)] as const;
          const before = await w.balances(COMPANY);
          const fresh = await Promise.all(ends.map(stand));
          const standing = [[], []] as [string[], string[]];
          const words = (what: unknown) => JSON.stringify([source, what]);
          return {
            standing,
            async on(uses: Uses) {
              const today = await w.today(ends[0], uses);
              const blocks = await w.blocks(ends[1], uses);
              if (held(today, blocks, words(uses)) === 'refused') return;
              standing[0].push(...today.ids);
              standing[1].push(...blocks.ids);
              count.on++;
            },
            async off(places: readonly number[]) {
              const ids = standing.map((all) => places.map((n) => all[n]!));
              const today = await w.todayOff(ends[0], ids[0]!);
              const blocks = await w.blocksOff(ends[1], ids[1]!);
              assert.equal(held(today, blocks, words({ places })), 'made');
              for (const [n, all] of standing.entries())
                standing[n] = all.filter((one) => !ids[n]!.includes(one));
              count.off++;
              count.back += today.stands.entries.length;
              return today;
            },
            /** Nothing is used: it all stands as if nothing ever was. */
            async whole() {
              assert.deepEqual(standing, [[], []]);
              const now = await Promise.all(ends.map(stand));
              assert.deepEqual(now, fresh, words('whole'));
              assert.deepEqual(await w.balances(COMPANY), before, words('sum'));
            },
          };
        };
        /** What is open of each paper, and in which stage. */
        const stand = async ({ way, money, papers }: Ends) =>
          Promise.all(
            [money, ...papers].map(async (one, n) => {
              const { applied, balance, stage, letGo } = (await w.readPaper(
                way,
                n ? 'paper' : 'money',
                one,
              ))!;
              return { applied, balance, stage, letGo };
            }),
          );
        /** In parts on, and in parts off: one, then the rest together. */
        const everyWay = async (currency: string) => {
          for (const way of ALL_WAYS) {
            const two = await twins({
              ...{ way, currency, money: { amount: '60.05', day: THIRD } },
              papers: [
                { amounts: ['40.05', '20'], day: FIRST },
                { amounts: ['33.33'], day: SECOND },
              ],
            });
            await two.on([[0, '20.01']]);
            await two.on([
              [0, '11.11'],
              [1, '20.02'],
            ]);
            await two.on([[0, '8.91']]);
            const one = await two.off([1]);
            assert.equal(one!.stands.papers[0]!.stage, 'partiallySettled');
            // Two uses of one paper, and one of another, in one press.
            const rest = await two.off([2, 0, 1]);
            assert.equal(rest!.stands.papers[0]!.stage, 'open');
            await two.whole();
            // And once more: it goes as if it had never been used.
            await two.on([[1, '33.33']]);
            count.again++;
            await two.off([0]);
            await two.whole();
          }
        };
        await t.test('every way, in no books yet', () => everyWay('EUR'));
        await w.begin(COMPANY, '2026-01-01');
        await t.test('every way, in the money of the books', () =>
          everyWay('CAD'),
        );
        assert.equal(count.back, 0);
        await w.abroad(COMPANY, RATES);
        await t.test('every way, in another currency: it is turned back', () =>
          everyWay('USD'),
        );
        // Three ways book each time; a credit, which has the rate of its first
        // paper, only where the second one is among them: 3 × 3 and 2 × 2.
        assert.deepEqual(count, {
          ...{ on: 60, off: 45, again: 15 },
          ...{ back: 13, refused: 0 },
        });

        await t.test(
          'each must left out, and each thing that cannot be',
          async () => {
            const INVALID = 'openItem.invalidOperation';
            for (const way of ALL_WAYS) {
              const source: Source = {
                ...{
                  way,
                  currency: 'USD',
                  money: { amount: '90', day: THIRD },
                },
                papers: [{ amounts: ['100'], day: FIRST }],
              };
              const [ends, other] = [
                await w.write(source),
                await w.write(source),
              ];
              const { money } = ends;
              const [use, gone] = (await w
                .today(ends, [[0, '50']])
                .then(async ({ ids }) => [
                  ...ids,
                  ...(await w.today(ends, [[0, '20']])).ids,
                ])) as [string, string];
              const theirs = (await w.today(other, [[0, '50']])).ids[0]!;
              assert.equal((await w.todayOff(ends, [gone])).said, 'succeeded');
              const no = async (
                what: string,
                of: string | undefined,
                uses: readonly string[],
                code: string,
                value: string,
              ) => {
                const before = await w.counted();
                const plan = await w.planOff(ends, of, uses);
                assert.ok('refused' in plan, `${what}: the blocks let it go`);
                assert.deepEqual(plan.refused, { code, value }, what);
                const said = await w.pressOff(ends, of, uses);
                assert.ok(agrees(said, plan.refused), `${what}: ${said}`);
                assert.deepEqual(await w.counted(), before, what);
                count.refused++;
              };
              await no('no use', money, [], INVALID, 'use');
              await no(
                ...(['no money', undefined, [use]] as const),
                ...(['MALFORMED_SEMANTIC_OPERATION_REQUEST', 'money'] as const),
              );
              const many = Array.from({ length: USES_AT_MOST + 1 }, () =>
                randomUUID(),
              );
              await no('too many', money, many, INVALID, 'use');
              const twice = 'openItem.duplicateLine';
              await no('one twice', money, [use, use], twice, 'use');
              const missing = 'openItem.recordMissing';
              await no('off already', money, [use, gone], missing, 'use');
              await no('no such use', money, [randomUUID()], missing, 'use');
              await no('no such money', randomUUID(), [use], missing, 'money');
              await no(
                ...(['of other money', money, [use, theirs]] as const),
                ...(['openItem.applicationMismatch', 'use'] as const),
              );
              const { result } = (await w.readUse(way, use))!.letGo!;
              // Only where it turns something back; the day is not over then.
              await w.close(COMPANY, (await w.readBooks(COMPANY)).today);
              if (result)
                await no(
                  ...(['a closed day', money, [use]] as const),
                  ...(['ledger.closedBooks', 'use'] as const),
                );
              const open = () => w.close(COMPANY, null);
              if (result) await open();
              // It goes back to the account it came from, in use or not.
              const code = result === 'loss' ? '7200' : '7100';
              await w.inUse(COMPANY, code, false);
              const made = await w.blocksOff(ends, [use]);
              await w.inUse(COMPANY, code, true);
              await open();
              assert.equal(made.said, 'succeeded', way);
              assert.deepEqual(made.planned, made.stands, way);
              assert.equal(made.stands.entries.length, result ? 1 : 0);
            }
            assert.ok(count.refused === 43, String(count.refused));
          },
        );

        const drawn = { on: 0, off: 0, several: 0 };
        await t.test(
          'on and off from a fixed seed, and at the end nothing is left',
          async () => {
            let seed = 77;
            const dice = (most: number) => {
              seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
              return Math.floor((seed / 2 ** 32) * most);
            };
            const pick = <T>(some: readonly T[]): T => some[dice(some.length)]!;
            const days = [FIRST, SECOND, THIRD];
            for (let k = 0; k < 12; k++) {
              const two = await twins({
                way: ALL_WAYS[k % ALL_WAYS.length]!,
                currency: pick(['USD', 'EUR', 'EUR', 'CAD']),
                money: {
                  amount: pick(['33.34', '66.67', '100']),
                  day: pick(days),
                },
                papers: [
                  { amounts: ['66.67', '33.35'], day: FIRST },
                  {
                    amounts: [pick(['0.03', '33.33', '99.99'])],
                    day: pick(days),
                  },
                ],
              });
              const some = ['0.01', '0.03', '1.11', '11.11', '16.67', '33.33'];
              for (let step = 0; step < 7; step++) {
                const n = two.standing[0].length;
                if (n && dice(2)) {
                  const places = Array.from({ length: n }, (_, one) => one)
                    .filter(() => dice(3))
                    .reverse();
                  if (!places.length) continue;
                  await two.off(places);
                  drawn.off++;
                  if (places.length > 1) drawn.several++;
                } else {
                  await two.on(
                    dice(3)
                      ? [[dice(2), pick(some)]]
                      : [
                          [1, pick(some)],
                          [0, pick(some)],
                        ],
                  );
                  drawn.on++;
                }
              }
              const left = two.standing[0].map((_one, n) => n);
              if (left.length) await two.off(left);
              await two.whole();
            }
            assert.ok(drawn.on >= 30, JSON.stringify(drawn));
            assert.ok(drawn.off >= 12, JSON.stringify(drawn));
            assert.ok(drawn.several >= 4, JSON.stringify(drawn));
          },
        );

        await t.test('two companies with the same numbers', async () => {
          const other = await w.anotherCompany();
          await w.begin(other, '2026-01-01');
          const source: Source = {
            ...{ way: 'oil_uses', money: { amount: '8', day: SECOND } },
            papers: [{ amounts: ['5'], day: FIRST }],
          };
          const here = await w.write(source);
          const there = await w.write({ ...source, company: other });
          const [ours, theirs] = [
            (await w.today(here, [[0, '3']])).ids,
            (await w.today(there, [[0, '3']])).ids,
          ];
          const plan = await w.planOff(here, here.money, theirs);
          assert.ok('refused' in plan);
          const before = await w.counted();
          const said = await w.pressOff(here, here.money, theirs);
          assert.ok(agrees(said, plan.refused), said);
          assert.equal(plan.refused.code, 'openItem.recordMissing');
          assert.deepEqual(await w.counted(), before);
          const rows = await w.rowsOf(other);
          const made = await w.blocksOff(here, ours);
          assert.equal(made.said, 'succeeded');
          assert.deepEqual(made.planned, made.stands);
          assert.deepEqual(await w.rowsOf(other), rows);
          const own = await w.rowsOf(COMPANY);
          const again = await w.blocksOff(there, theirs);
          assert.deepEqual(again.planned, made.stands);
          assert.deepEqual(again.stands, made.stands);
          assert.deepEqual(await w.rowsOf(COMPANY), own);
        });
        assert.deepEqual(await w.unbalanced(), []);
        t.diagnostic(
          `pressed: ${JSON.stringify(count)}, drawn: ${JSON.stringify(drawn)}`,
        );
      },
    );
  },
);

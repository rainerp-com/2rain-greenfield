// postgres-suite: none (BEHAVE-1, a proof on a branch)
/**
 * BEHAVE-1: "correct stock" by the blocks against "correct stock" of today, over
 * cases drawn from a fixed seed: the same rows and the same refusals. Then: no
 * refusal was met that is in no list. BEHAVE_TIMES=1 measures one act instead.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  OTHER_PLACE,
  stockBehaviorWorld,
  together,
  type Followed,
} from '../helpers/stock-behavior-world.js';

const times = process.env.BEHAVE_TIMES === '1';
interface Case {
  readonly n: number;
  readonly mode: Followed;
  readonly way: 'add' | 'takeOff';
  readonly quantity: string | undefined;
  readonly number: string | undefined;
  readonly place: string | undefined;
  readonly reasonCode: string | undefined;
  readonly reasonNarrative: string | undefined;
  readonly day: number | string | undefined;
}

test(
  'correct stock by blocks equals correct stock of today',
  { timeout: 600_000 },
  async (t) => {
    await withOrderEntryFixture(async (fixture) => {
      const w = await stockBehaviorWorld(fixture);
      const main = fixture.location;
      try {
        await w.numbersOn(fixture.scope);
        const met = new Set<string>();
        const names = new Map<string, number>();
        let [same, posted] = [0, 0];
        await t.test(
          'the same rows and the same refusals, 160 cases from a fixed seed',
          { skip: times },
          async () => {
            let seed = 290;
            const dice = <T>(some: readonly T[]): T => {
              seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
              return some[Math.floor((seed / 2 ** 32) * some.length)]!;
            };
            for (const [reason, below] of [
              ['codeOnly', 'reject'],
              ['codeAndNarrative', 'allow'],
            ] as const) {
              await w.settings({ reason, below });
              const cases = Array.from({ length: 80 }, (_, n): Case => {
                const mode = dice(['none', 'batch', 'unit'] as const);
                return {
                  n,
                  mode,
                  way: dice(['add', 'takeOff'] as const),
                  quantity:
                    mode === 'unit'
                      ? '1'
                      : dice([
                          '1',
                          '1',
                          '2',
                          '2',
                          '2.5',
                          '2.5',
                          '3',
                          '3',
                          '4',
                          '4',
                          '5',
                          '7',
                          '0',
                          undefined,
                        ]),
                  number:
                    mode === 'none'
                      ? dice([...Array<undefined>(9).fill(undefined), 'L-1'])
                      : dice([
                          'L-1',
                          'L-1',
                          'L-1',
                          'L-1',
                          ' l-1 ',
                          ' l-1 ',
                          'L-2',
                          'L-2',
                          'x'.repeat(81),
                          undefined,
                        ]),
                  place: dice([
                    main,
                    main,
                    main,
                    main,
                    main,
                    main,
                    main,
                    main,
                    OTHER_PLACE,
                    OTHER_PLACE,
                    '71000000-0000-4000-8000-0000000000ff',
                    undefined,
                  ]),
                  reasonCode: dice([
                    ...Array<string>(6).fill('FOUND'),
                    'SCRAP',
                    'SCRAP',
                    undefined,
                  ]),
                  reasonNarrative: dice([
                    ...Array<string>(6).fill('on the floor'),
                    undefined,
                  ]),
                  day: dice([
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    0,
                    0,
                    0,
                    0,
                    0,
                    40,
                    -3,
                    'last week',
                  ]),
                };
              });
              await together(cases, 4, async (c) => {
                const outcomes = [];
                for (const by of ['today', 'blocks'] as const) {
                  const item = await w.newItem(c.mode);
                  // Something lies there already.
                  await w.today(
                    {
                      itemId: item,
                      quantity: c.mode === 'unit' ? '1' : '5',
                      toLocationId: main,
                      reasonCode: 'FOUND',
                      reasonNarrative: 'at first',
                      ...(c.mode !== 'none' && { trackingNumber: 'L-1' }),
                    },
                    fixture.scope,
                  );
                  const day =
                    typeof c.day === 'number'
                      ? new Date(Date.now() - c.day * 86_400_000).toISOString()
                      : c.day;
                  let outcome = 'posted';
                  try {
                    if (by === 'today')
                      await w.today(
                        {
                          itemId: item,
                          ...(c.quantity !== undefined && {
                            quantity:
                              c.way === 'takeOff' && c.quantity !== '0'
                                ? `-${c.quantity}`
                                : c.quantity,
                          }),
                          ...(c.way === 'add'
                            ? { toLocationId: c.place! }
                            : { fromLocationId: c.place! }),
                          trackingNumber: c.number ?? null,
                          reasonCode: c.reasonCode!,
                          reasonNarrative: c.reasonNarrative ?? null,
                          ...(day !== undefined && { effectiveAt: day }),
                        },
                        fixture.scope,
                      );
                    else
                      await w.blocks(c.way, {
                        item,
                        ...(c.mode !== 'unit' && { quantity: c.quantity }),
                        place: c.place,
                        number: c.number,
                        reasonCode: c.reasonCode,
                        reasonNarrative: c.reasonNarrative,
                        day,
                      });
                  } catch (error) {
                    outcome = w.called(error);
                  }
                  outcomes.push({ outcome, wrote: await w.written(item) });
                }
                const [today, blocks] = outcomes as [
                  (typeof outcomes)[0],
                  (typeof outcomes)[0],
                ];
                const label = JSON.stringify(c);
                assert.deepEqual(
                  blocks.wrote,
                  today.wrote,
                  `${label}: ${today.outcome} / ${blocks.outcome}`,
                );
                for (const { outcome } of outcomes)
                  if (outcome !== 'posted') met.add(outcome);
                if (today.outcome === 'posted') posted++;
                if (today.outcome === blocks.outcome) same++;
                else {
                  const absent = [
                    c.quantity,
                    c.place,
                    c.reasonCode,
                    c.reasonNarrative,
                    c.mode === 'none' ? '-' : c.number,
                  ].some((v) => v === undefined);
                  const key = `${today.outcome} -> ${blocks.outcome}${absent ? '' : ' (nothing missing)'}`;
                  names.set(key, (names.get(key) ?? 0) + 1);
                }
              });
            }
          },
        );
        t.diagnostic(
          `posted by both: ${String(posted)}; the same outcome: ${String(same)} of 160; by another name: ${JSON.stringify([...names])}`,
        );
        t.diagnostic(`refusals met: ${[...met].sort().join(', ')}`);

        await t.test(
          'no refusal of the act was met that is in no list',
          { skip: times },
          async () => {
            const list = await readFile(
              'docs/design-notes/behave/acts/correct-stock.tsv',
              'utf8',
            );
            // The document is saved first, by the record writer: its own refusals
            // come before the act begins and stand in the report.
            const own = [...met].filter(
              (code) =>
                !code.startsWith('MODULE_') && !code.startsWith('SEMANTIC_'),
            );
            assert.deepEqual(
              own.filter((code) => !list.includes(code)),
              [],
            );
            assert.ok(own.length >= 5, own.join());
            assert.ok(posted >= 40, `${String(posted)} were posted`);
          },
        );

        await t.test('the time of one act', { skip: !times }, async () => {
          await w.settings({ reason: 'codeOnly' });
          const item = await w.newItem('batch');
          const took: Record<string, number[]> = { today: [], blocks: [] };
          for (let n = 0; n < 205; n++)
            for (const by of n % 2
              ? ['today', 'blocks']
              : ['blocks', 'today']) {
              const began = performance.now();
              if (by === 'today')
                await w.today(
                  {
                    itemId: item,
                    quantity: '1',
                    toLocationId: main,
                    trackingNumber: 'L-1',
                    reasonCode: 'FOUND',
                  },
                  fixture.scope,
                );
              else
                await w.blocks('add', {
                  item,
                  quantity: '1',
                  place: main,
                  number: 'L-1',
                  reasonCode: 'FOUND',
                });
              if (n >= 5) took[by]!.push(performance.now() - began);
            }
          const middle = (some: number[]) =>
            some.sort((a, b) => a - b)[some.length / 2]!.toFixed(1);
          t.diagnostic(
            `median of ${String(took.today!.length)}: today ${middle(took.today!)} ms, blocks ${middle(took.blocks!)} ms`,
          );
        });
      } finally {
        await w.close();
      }
    });
  },
);

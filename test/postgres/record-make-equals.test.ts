/**
 * PICK-2: making a record from another one, as choices, held against the button
 * as it is. On PostgreSQL, through the gateway that a person presses at.
 * 1. Every way, with the shown boxes alone: what the blocks say will stand there
 *    is what the button wrote, and so is what the blocks' own press wrote.
 * 2. Each must left out: both refuse it by the same code, and nothing is made.
 * 3. Cases from a fixed seed, with anything empty: the same rows, the same no.
 * 4. Pressed twice: once stays once, and each new line is made once.
 * 5. Two companies with the same names and numbers: one never changes the other.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { heldBehaviors } from '../../packages/canonical-model/src/act-behavior.js';
import { DOCGEN_PER_LINE_CAP } from '../../packages/canonical-model/src/document-generation.js';
import { inTheirOrder } from '../../packages/canonical-model/src/record-make-behavior.js';
import { COMPANY } from '../agent/agent-world.js';
import { designOf } from '../helpers/config-made-up.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  TWO_LISTS,
  twoListsDesign,
  wayDesign,
  WAYS,
} from '../helpers/record-make-designs.js';
import { recordMakeWorld, type Source } from '../helpers/record-make-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
const MUST_LINK = 'MODULE_REQUIRED_RELATION_MISSING';
const TWO = WAYS.length + 1;
const design = designOf([
  ...WAYS.flatMap((way, n) => wayDesign(way, n + 1)),
  ...twoListsDesign(TWO),
]);

test(
  'a record made by the blocks is the record that the button makes',
  { timeout: 900_000 },
  async (t) => {
    await withConfigWorld(
      'record-make',
      design,
      hireRelease(design),
      async (at) => {
        const w = await recordMakeWorld(at, design);
        let pressed = 0;
        await t.test(
          'every way makes the same rows from the boxes it shows',
          async () => {
            for (const [n, way] of WAYS.entries()) {
              const full = w.full(n + 1, way);
              const today = await w.today(full);
              const blocks = await w.blocks(full);
              const words = JSON.stringify(way);
              assert.equal(today.said, 'succeeded', words);
              assert.equal(blocks.said, 'succeeded', words);
              assert.ok(today.made.length, words);
              assert.deepEqual(blocks.made, today.made, words);
              assert.deepEqual(blocks.planned, blocks.made, words);
              pressed++;
            }
            assert.equal(pressed, WAYS.length);
          },
        );
        let left = 0;
        await t.test(
          'each must left out is refused by its own name, and nothing is made',
          async () => {
            for (const [n, way] of WAYS.entries()) {
              const { making } = w.buttonOf(n + 1);
              // A box that two pieces are made from is asked by the first.
              const asked = new Set<string>();
              for (const piece of inTheirOrder(making))
                for (const need of heldBehaviors(piece.contract, {}).needs) {
                  const box = w.boxOf(n + 1, way, need.value);
                  if (!box || asked.has(box.id)) continue;
                  asked.add(box.id);
                  const less = w.without(w.full(n + 1, way), box);
                  const words = `${JSON.stringify(way)} without ${need.value}`;
                  const today = await w.today(less);
                  const blocks = await w.blocks(less);
                  assert.equal(today.code, need.said.refusal, words);
                  assert.deepEqual(
                    [blocks.code, blocks.value],
                    [need.said.refusal, need.value],
                    words,
                  );
                  // By the sentence too, where the button has one of its own;
                  // the save of the new record does not say which box it is.
                  if (need.said.refusal === SAID)
                    assert.ok(today.names(box), `${words}: ${today.said}`);
                  assert.deepEqual([today.made, blocks.made], [[], []], words);
                  left++;
                }
            }
            assert.ok(left >= WAYS.length * 2, String(left));
          },
        );
        const drawn = { made: 0, refused: 0 };
        const names = new Map<string, number>();
        const met = new Set<string>();
        await t.test(
          'the same rows and the same no, 110 cases from a fixed seed',
          async () => {
            for (const source of casesOf(110)) {
              const words = JSON.stringify(source);
              const today = await w.today(source);
              const blocks = await w.blocks(source);
              assert.deepEqual(blocks.made, today.made, words);
              if (today.said === 'succeeded') {
                assert.equal(blocks.said, 'succeeded', words);
                assert.deepEqual(blocks.planned, blocks.made, words);
                drawn.made++;
                continue;
              }
              drawn.refused++;
              met.add(today.code);
              assert.notEqual(blocks.said, 'succeeded', words);
              // Where two things are missing, each may tell another one first.
              if (blocks.code !== today.code) {
                const key = `${today.code} / ${blocks.code}`;
                names.set(key, (names.get(key) ?? 0) + 1);
                assert.ok(missingIn(source) > 1, `${key}: ${words}`);
              }
            }
            assert.ok(drawn.made >= 35, JSON.stringify(drawn));
            assert.ok(drawn.refused >= 25, JSON.stringify(drawn));
            // Nothing refused by a name that no piece and no choice states.
            const stated = new Set([SAID, MUST, MUST_LINK]);
            assert.deepEqual(
              [...met].filter((one) => !stated.has(one)),
              [],
            );
          },
        );
        await t.test(
          'a second press makes nothing where it is once, and else the same again',
          async () => {
            for (const [n, way] of WAYS.entries()) {
              const words = JSON.stringify(way);
              const { first, planned, second } = await w.twice(
                w.full(n + 1, way),
              );
              assert.ok(first.made.length, words);
              if (way.again === 'eachPress') {
                assert.equal(second.said, 'succeeded', words);
                assert.deepEqual(second.made, first.made, words);
                continue;
              }
              assert.equal(second.code, SAID, `${words}: ${second.said}`);
              assert.deepEqual(second.made, [], words);
              if (way.madeFor !== 'record')
                assert.deepEqual(
                  [planned.code, planned.value],
                  [SAID, way.madeFor],
                  words,
                );
            }
          },
        );
        await t.test(
          'of more lines than one press takes, the next one takes the rest',
          async () => {
            const n = WAYS.findIndex(({ madeFor }) => madeFor === 'line');
            const full = w.full(n + 1, WAYS[n]!);
            const many = {
              ...full,
              rows: Array.from({ length: DOCGEN_PER_LINE_CAP + 2 }, (_, k) => ({
                ...full.rows[0],
                mark: `Mark ${String(k + 1)}`,
              })),
            };
            const today = await w.today(many);
            const blocks = await w.blocks(many);
            assert.equal(today.made.length, DOCGEN_PER_LINE_CAP);
            assert.deepEqual(blocks.made, today.made);
            assert.deepEqual(blocks.planned, blocks.made);
            const { planned, second } = await w.twice(many);
            assert.equal(second.made.length, 2);
            assert.deepEqual(planned.planned, second.made);
          },
        );
        await t.test(
          'two tables are filled from one, each with the lines of its answer',
          async () => {
            const { head } = w.full(1, WAYS[0]!);
            const row = (use: string | undefined, k: number) => ({
              ...{ part: `Part ${String(k)}`, mark: `Mark ${String(k)}`, use },
            });
            for (const [uses, made] of [
              [['lend', 'sell', 'sell', 'keep', undefined], 3],
              [['sell'], 1],
              [['keep', undefined], 0],
              [[], 0],
            ] as const) {
              const source: Source = {
                ...{ n: TWO, way: TWO_LISTS, head, linked: [] },
                rows: uses.map(row),
              };
              const today = await w.today(source);
              const blocks = await w.blocks(source);
              assert.equal(today.said, 'succeeded');
              assert.equal(today.made[0]!.lines.length, made);
              assert.deepEqual(blocks.made, today.made);
              assert.deepEqual(blocks.planned, blocks.made);
            }
            // A must of the second table, on a line that goes there.
            const empty: Source = {
              ...{ n: TWO, way: TWO_LISTS, head, linked: [] },
              rows: [row('lend', 1), { ...row('sell', 2), part: undefined }],
            };
            const today = await w.today(empty);
            const blocks = await w.blocks(empty);
            assert.deepEqual([today.code, blocks.code], [MUST, MUST]);
            assert.deepEqual([today.made, blocks.made], [[], []]);
          },
        );
        await t.test(
          'two companies with the same names: one changes nothing for the other',
          async () => {
            const other = await w.another();
            // One with lines, and one that makes one of each of them.
            for (const n of [2, 16]) {
              const source = w.full(n + 1, WAYS[n]!);
              const there = await w.write({ ...source, company: other });
              const before = await w.standing(n + 1, other);
              const here = await w.blocks(source);
              assert.equal(here.said, 'succeeded');
              assert.deepEqual(await w.standing(n + 1, other), before);
              const mine = await w.standing(n + 1, COMPANY);
              const { said, made } = await w.press(n + 1, there, other);
              assert.equal(said, 'succeeded');
              // What the first company made once does not use up the second one.
              assert.equal(made.length, here.made.length);
              assert.deepEqual(await w.standing(n + 1, COMPANY), mine);
            }
          },
        );
        await t.test(
          'without a calendar no moment is written down',
          async () => {
            await w.noCalendar();
            for (const [n, way] of WAYS.entries()) {
              if (way.moment !== 'asTyped' || way.again !== 'once') continue;
              const today = await w.today(w.full(n + 1, way));
              const blocks = await w.blocks(w.full(n + 1, way));
              assert.match(today.said, /time zone/u);
              assert.deepEqual(
                [today.code, blocks.code, blocks.value],
                [SAID, SAID, 'calendar'],
              );
              assert.deepEqual([today.made, blocks.made], [[], []]);
            }
          },
        );
        t.diagnostic(
          `ways: ${String(pressed)}, musts left out: ${String(left)}, drawn: ${JSON.stringify(drawn)}, by another name: ${JSON.stringify([...names])}`,
        );
      },
    );
  },
);

/** Cases from a fixed seed: any box that may be empty is, now and then. */
function casesOf(count: number): readonly Source[] {
  let seed = 290;
  const dice = <T>(some: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return some[Math.floor((seed / 2 ** 32) * some.length)]!;
  };
  const often = (value: string, times = 14) =>
    dice([...Array<string>(times).fill(value), undefined]);
  const head = (name: string) => ({
    ...{ name, word: often('A word'), note: often('A note', 2) },
    ...{ many: often(dice(['3', '0', '1.5'])), ware: often('ea') },
    haste: dice(['now', 'now', 'soon', 'soon', 'soon', undefined, 'never']),
  });
  const rows = (some: readonly number[]) =>
    Array.from({ length: dice(some) }, () => ({
      ...{ part: often('A part', 20), mark: often('A mark', 2) },
      ...{ needed: often(dice(['0', '2', '5', '2.5']), 6) },
      there: often(dice(['0', '2', '2.25']), 3),
    }));
  return Array.from({ length: count }, (_, k) => {
    const n = k % WAYS.length;
    const way = WAYS[n]!;
    const lined =
      way.madeFor === 'line' || way.lines === 'copied' || way.lines === 'short';
    return {
      ...{ n: n + 1, way, head: head('A name') },
      rows: lined ? rows([0, 1, 2, 3, 3]) : [],
      linked:
        way.madeFor === 'linked'
          ? Array.from({ length: dice([0, 1, 2, 3, 3]) }, (_one, at) => ({
              head: head(`Linked ${String(at + 1)}`),
              rows: way.lines === 'none' ? [] : rows([0, 1, 2]),
              dry: dice([true, true, true, false]),
            }))
          : [],
    };
  });
}
/** How many things of a case are missing, or have no answer beside them. */
const missingIn = ({ head, rows, linked }: Source) =>
  [head, ...rows, ...linked.flatMap((one) => [one.head, ...one.rows])].reduce(
    (sum, one) =>
      sum +
      Object.entries(one).filter(
        ([key, value]) =>
          value === 'never' ||
          (value === undefined && !['note', 'mark', 'haste'].includes(key)),
      ).length,
    0,
  );

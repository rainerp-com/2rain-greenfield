// postgres-suite: postgres-920 (estimate 190 s)
/**
 * PICK-2: taking back what a press made, as choices, held against the button as it
 * is. On PostgreSQL, read first and then confirmed, as a person does it.
 * 1. Every way: what the blocks say is called off, and what is led back, is what
 *    the button did, to the last column of every row; what stood beside it, made
 *    by hand or by another press, is as it was. Then the press can be made again.
 * 2. Each must that does not hold, and each thing that can have happened with one
 *    of them: both refuse it, and no row changes.
 * 3. Histories from a fixed seed: pressed, added to, called off by hand, touched and
 *    undone in any order; at every undo both say the same.
 * 4. Two companies with the same names: one never changes the other.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { state } from '../helpers/config-flow.js';
import { designOf } from '../helpers/config-made-up.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  STEP_WAY,
  UNDO_WAYS,
  undoDesign,
  type UndoWay,
} from '../helpers/record-make-undo-designs.js';
import {
  TOUCHES,
  undoWorld,
  type Market,
  type Touch,
} from '../helpers/record-make-undo-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const design = designOf(undoDesign());
const FULL: Market = { plots: 3, sellers: 2 };
const EVERY = [...UNDO_WAYS, STEP_WAY];
/** How many records each way makes of the full market. */
const MAKES = [1, 3, 2, 1, 1];

test(
  'what the blocks take back is what the button takes back',
  { timeout: 900_000 },
  async (t) => {
    await withConfigWorld(
      'record-make-undo',
      design,
      hireRelease(design),
      async (at) => {
        const w = undoWorld(at, design);
        const count = { done: 0, refused: 0 };
        /** Planned, then pressed: the one is the other, in every row there is. */
        const both = async (way: UndoWay, market: string, reason?: string) => {
          const words = `${way.name}, ${market}`;
          const { code, value, plan } = await w.planned(way, market, reason);
          const before = await w.everyRow();
          const said = await w.undo(way, market, reason);
          const after = await w.everyRow();
          assert.equal(
            said.code,
            code,
            `${words}: ${said.said} ${value ?? ''}`,
          );
          if (!plan) {
            count.refused++;
            assert.equal(code, SAID, words);
            assert.deepEqual(after, before, words);
            return { said, value, records: 0 };
          }
          count.done++;
          assert.deepEqual(
            said.shown.map((row) => [...row]).sort(),
            await w.shownOf(way, plan),
            words,
          );
          const to = new Map<string, string>([
            ...plan.records.map((one) => [one.recordId, one.stage] as const),
            ...(plan.back ? [[market, plan.back.stage] as const] : []),
          ]);
          assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
          for (const [id, row] of before) {
            const now = after.get(id)!;
            const stage = to.get(id);
            const other = Object.keys(now).filter(
              (key) => JSON.stringify(now[key]) !== JSON.stringify(row[key]),
            );
            if (stage === undefined) {
              assert.deepEqual(other, [], words);
              continue;
            }
            // A move writes the stage, the revision, and when and by whom.
            const [moved] = other.filter((key) => now[key] === stage);
            assert.ok(moved, `${words}: ${stage}`);
            assert.equal(now.revision, Number(row.revision) + 1);
            assert.deepEqual(
              other.filter(
                (key) => key !== moved && !/^(?:revision|updated_)/u.test(key),
              ),
              [],
              words,
            );
          }
          return { said, value, records: plan.records.length };
        };

        await t.test(
          'every way: undone by the blocks as by the button, and pressed again',
          async () => {
            for (const [k, way] of EVERY.entries()) {
              const [one, twin] = [await w.write(FULL), await w.write(FULL)];
              const began = await w.standing(one);
              for (const market of [one, twin])
                assert.equal(await w.press(way, market), 'succeeded', way.name);
              const made = await w.standing(one);
              assert.equal(made.made.length, MAKES[k], way.name);
              assert.equal((await both(way, one)).records, MAKES[k]);
              assert.equal((await w.undo(way, twin)).said, 'succeeded');
              const [here, there] = [
                await w.standing(one),
                await w.standing(twin),
              ];
              // As somebody would write it down: all of it off, the rest as it was.
              const off = state(`${way.made}_off`);
              assert.deepEqual(here.market, began.market, way.name);
              assert.deepEqual(
                here.made,
                made.made.map((record) =>
                  Object.fromEntries(
                    Object.entries(record).map(([key, value]) => [
                      key,
                      key.includes('derived_state_field') ? off : value,
                    ]),
                  ),
                ),
                way.name,
              );
              assert.deepEqual(there.made.length, here.made.length);
              // Undone once, there is nothing left to undo; and it can be made again.
              assert.equal((await both(way, one)).value, 'standing');
              assert.equal(await w.press(way, one), 'succeeded', way.name);
              assert.equal((await both(way, one)).records, MAKES[k]);
              assert.equal((await w.standing(one)).made.length, MAKES[k]! * 2);
            }
          },
        );
        const missing = new Map<string, number>();
        const no = async (
          way: UndoWay,
          market: string,
          value: string,
          says: RegExp,
          reason?: string,
        ) => {
          const { said, value: asked } = await both(way, market, reason);
          assert.equal(asked, value, `${way.name}: ${said.said}`);
          assert.match(said.said, says, way.name);
          missing.set(value, (missing.get(value) ?? 0) + 1);
        };
        await t.test('each must that does not hold, by its name', async () => {
          for (const way of EVERY) {
            const market = await w.write(FULL);
            await no(way, market, 'standing', /nothing that .* still stands/u);
            assert.equal(await w.press(way, market), 'succeeded');
            for (const empty of ['', '   '])
              await no(way, market, 'reason', /Say why/u, empty);
            // All of it called off by hand is undone already.
            if (way.undoes === 'action') continue;
            for (const one of await w.madeOf(way.made, market))
              await w.done(way.made, `${way.made}_action_call_off`, one);
            await no(way, market, 'standing', /still stands/u);
          }
          // Made by the action, the button has nothing of its own to undo.
          const [opened] = UNDO_WAYS.filter(
            ({ undoes }) => undoes === 'action',
          );
          const market = await w.write(FULL);
          assert.equal(await w.press(opened!, market), 'succeeded');
          await no(STEP_WAY, market, 'alone', /made by another action/u);
          // Led back by hand, or moved on: it stands where the action did not lead.
          await w.done('market', 'market_action_close', market);
          await no(opened!, market, 'stage', /no longer in the stage/u);
          const back = await w.write(FULL);
          assert.equal(await w.press(opened!, back), 'succeeded');
          await w.done('market', 'market_action_not_yet', back);
          await no(opened!, back, 'stage', /no longer in the stage/u);
          // One that is archived opens for nobody, and holds back the others, and
          // is told as one that somebody may not see; all of them archived too.
          for (const way of EVERY) {
            const market = await w.write(FULL);
            assert.equal(await w.press(way, market), 'succeeded');
            const made = await w.madeOf(way.made, market);
            // One with lines is archived only after them.
            if (way.made === 'list') continue;
            for (const one of [made.slice(0, 1), made.slice(1)]) {
              for (const each of one)
                await w.done(way.made, `${way.made}_archive`, each);
              await no(way, market, 'opened', /something you may not see/u);
            }
          }
          assert.deepEqual(Object.fromEntries(missing), {
            ...{ standing: 5 + 4, reason: 10, alone: 1, stage: 2, opened: 8 },
          });
        });
        await t.test(
          'whatever happened with one of them, none of them is taken back',
          async () => {
            let touched = 0;
            for (const way of EVERY)
              for (const how of TOUCHES) {
                // One without a line has none that could be changed.
                if (how === 'line changed' && way.made !== 'list') continue;
                const market = await w.write(FULL);
                assert.equal(await w.press(way, market), 'succeeded');
                const [one] = await w.madeOf(way.made, market);
                assert.equal(await w.touch(way.made, one!, how), 'succeeded');
                await no(way, market, 'untouched', SAYS[how]);
                touched++;
              }
            assert.equal(touched, EVERY.length * 5 + 1);
          },
        );
        await t.test('60 histories from a fixed seed', async () => {
          const began = { ...count };
          const seen = new Map<string, number>();
          const dice = diceOf(41);
          for (let n = 0; n < 60; n += 1) {
            const way = EVERY[n % EVERY.length]!;
            let plots = dice([0, 1, 2, 3]);
            const market = await w.write({ plots, sellers: dice([0, 1, 2]) });
            // One that somebody made by hand stands beside, and stays.
            if (dice([true, false]) && way.made !== 'letter')
              await w.create(way.made, { name: 'By hand' }, { of: market });
            for (let step = dice([2, 3, 4, 5]); step > 0; step -= 1) {
              const does = dice([
                'press',
                'press',
                'plot',
                'off',
                'archive',
                'touch',
                'touch',
                'undo',
              ]);
              const made = await w.madeOf(way.made, market);
              if (does === 'press') await w.press(way, market);
              else if (does === 'plot') {
                // One that runs takes no more plots.
                if (way.undoes !== 'action') await w.plot(market, (plots += 1));
              } else if (does === 'off' && made.length)
                // Refused where it is off already, and then nothing changed.
                await w.does(
                  way.made,
                  `${way.made}_action_call_off`,
                  dice(made),
                );
              else if (does === 'archive' && made.length)
                await w.does(way.made, `${way.made}_archive`, dice(made));
              // Refused where it is off already: then nothing happened with it.
              else if (does === 'touch' && made.length)
                await w.touch(
                  way.made,
                  dice(made),
                  dice(TOUCHES.filter((how) => how !== 'line changed')),
                );
              else if (does === 'undo') await undone();
            }
            await undone();
            async function undone() {
              const { value } = await both(way, market);
              seen.set(value ?? 'done', (seen.get(value ?? 'done') ?? 0) + 1);
            }
          }
          t.diagnostic(
            `histories: ${JSON.stringify([...seen])}, ${JSON.stringify(count)}`,
          );
          assert.ok(count.done - began.done >= 20, JSON.stringify(count));
          assert.ok(count.refused - began.refused >= 20, JSON.stringify(count));
        });
        await t.test(
          'two companies with the same names: one changes nothing for the other',
          async () => {
            const other = await w.another();
            const rowsOf = async (company: string) =>
              [...(await w.everyRow()).values()].filter(
                (row) => row.legal_entity_id === company,
              );
            /** A market of this company, with all that a way makes of it. */
            const pressed = async (way: UndoWay, company: string) => {
              w.be(company);
              const market = await w.write(FULL);
              assert.equal(await w.press(way, market), 'succeeded');
              return market;
            };
            for (const way of EVERY) {
              const there = await pressed(way, other);
              const here = await pressed(way, COMPANY);
              const theirs = await rowsOf(other);
              assert.ok((await both(way, here)).records > 0);
              assert.deepEqual(await rowsOf(other), theirs, way.name);
              const mine = await rowsOf(COMPANY);
              w.be(other);
              assert.ok((await both(way, there)).records > 0);
              w.be(COMPANY);
              assert.deepEqual(await rowsOf(COMPANY), mine, way.name);
            }
          },
        );
        t.diagnostic(`undone: ${JSON.stringify(count)}`);
      },
    );
  },
);

/** What the button says of each, to somebody who may read it all. */
const SAYS: Readonly<Record<Touch, RegExp>> = {
  changed: /was changed since/u,
  signed: /was moved on since/u,
  'given a line': /was given more lines/u,
  'line changed': /was changed since/u,
  'named by a slip': /is named by Slip/u,
  'copied by its button': /had a record made from it/u,
};
function diceOf(seed: number) {
  let at = seed;
  return <T>(some: readonly T[]): T => {
    at = (Math.imul(at, 1103515245) + 12345) >>> 0;
    return some[Math.floor((at / 2 ** 32) * some.length)]!;
  };
}

/**
 * GATE-1: every warning that a person would be shown, pressed. `FOLDER` holds
 * designs (`config-designs.ts` writes them). A fault that says where it stops is
 * pressed there, along its own way. Each other one is pressed with the least a
 * person can give, where it has to be refused, and, if it is about a box on the
 * lines, with such a line there. All are pressed with everything filled in too,
 * which says whether there is a way at all. A fault that nothing of this came to
 * is said to be “not shown”. By hand; `PART=0 OF=3` takes a share, `ONLY` a design by its name.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  checkConfig,
  together,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { pressFault } from '../helpers/config-ways.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const { PART = '0', OF = '1', ONLY = '', FOLDER = '' } = process.env;
const files = (FOLDER ? readdirSync(FOLDER) : [])
  .filter((one) => /^[0-9a-f]{16}\.json$/u.test(one) && one.includes(ONLY))
  .filter((_, at) => at % Number(OF) === Number(PART));
for (const file of files)
  test(file, { timeout: 900_000 }, async (t) => {
    const design = JSON.parse(readFileSync(`${FOLDER}/${file}`, 'utf8')) as Row;
    const report = checkConfig(design);
    const faults = report.findings.filter(
      ({ answer }) => answer === 'doesNotHold',
    );
    const types = [
      ...new Set(faults.flatMap(({ entityId }) => entityId ?? [])),
    ];
    const acts = new Set(faults.map(({ subject }) => subject));
    const wentThrough: string[] = [];
    await withConfigWorld(
      `config-told-${file.slice(0, 8)}`,
      design,
      hireRelease(design),
      async (world) => {
        const tried = async (least: boolean) => {
          const driver = new ConfigDriver(world, design, report, least);
          const all = [
            ...(await driver.everything(types, acts)),
            ...driver.onTheWay.values(),
          ];
          return (act: string) => [
            ...new Set(all.filter((one) => one.act === act).map((o) => o.said)),
          ];
        };
        const whole = together(design);
        const act = (id: string) =>
          report.can.find((one) => one.act.actId === id)?.act ??
          whole.acts.get(id)!;
        /** An act that the least a person gives was never brought to: every way
         * of stages that leads there is tried, each on a new record. */
        const onItsWay = async (one: Finding): Promise<string | null> => {
          const on = act(one.subject);
          if (on.makes || little(one.subject).length) return null;
          const moves = [...whole.acts.values()].filter(
            ({ entityId, from, to }) =>
              entityId === on.entityId && to !== undefined && from,
          );
          const driver = new ConfigDriver(world, design, report, true);
          const ways: (typeof moves)[] = [[]];
          let last: string | null = null;
          for (const way of ways) {
            const recordId = await driver.standing(on.entityId, null);
            const went: string[] = [];
            for (const move of way)
              went.push(await driver.perform(move, recordId, 'the owner'));
            if (went.some((said) => said !== 'succeeded')) continue;
            const stage = await driver.stage(on.entityId, recordId);
            if (on.from?.includes(stage!) !== false) {
              last = await (on.block === 'line fill'
                ? driver.fillLines(driver.owner(), on.actId, recordId)
                : driver.perform(on, recordId, 'the owner'));
              if (last !== 'succeeded') return last;
            }
            if (way.length < 4)
              ways.push(
                ...moves
                  .filter(
                    (move) =>
                      move.from!.includes(stage!) && !way.includes(move),
                  )
                  .map((move) => [...way, move]),
              );
          }
          return last;
        };
        /** Pressed where the fault is, or null where the least does that. */
        const there = async (one: Finding): Promise<string | null> => {
          const bare = () => new ConfigDriver(world, design, report, true);
          if (one.way)
            return (await pressFault(world, bare(), act(one.subject), one))
              .said;
          // A box on the lines: one line that leaves it empty.
          const line = report.can.find(
            ({ act: made }) =>
              made.makes &&
              made.entityId !== one.entityId &&
              made.shows.some(({ value }) => value === one.of),
          )?.act;
          const parent = line?.shows.find(
            ({ value, must }) => must && bare().linkTo(value) === one.entityId,
          );
          if (!line || !parent) return onItsWay(one);
          const driver = bare();
          const recordId = await driver.standing(one.entityId!, null);
          const made: string[] = [];
          await driver.make(
            line,
            driver.owner(),
            { [parent.value]: recordId },
            (said) => made.push(said),
          );
          if (made[0] !== 'succeeded') return `no such line: ${made[0]!}`;
          return driver.perform(act(one.subject), recordId, 'the owner');
        };
        const [little, much] = [await tried(true), await tried(false)];
        for (const one of faults) {
          const [a, b] = [little(one.subject), much(one.subject)];
          const say = (all: readonly string[]) =>
            all.length
              ? all.map((said) => said.slice(0, 900)).join(' || ')
              : 'never pressed';
          const at = await there(one).catch(
            (error: unknown) => `could not be tried: ${String(error)}`,
          );
          const pressed = (at === null ? a : [at]).filter(
            (said) => !/^(?:could not be tried|no such line)/u.test(said),
          );
          const went = pressed.every((said) =>
            /^(?:succeeded|it went through)$/u.test(said),
          );
          const how = one.later
            ? 'good to know'
            : one.back
              ? 'good to know (a way back)'
              : !pressed.length
                ? 'NOT SHOWN'
                : went
                  ? 'WENT THROUGH'
                  : 'refused';
          t.diagnostic(
            `${how}: ${one.question} ${one.subject.split('.').at(-1)!}: ${one.story}\n    THERE ${at === null ? '-' : at.slice(0, 900)}\n    LEAST ${say(a)}\n    FILLED ${say(b)}`,
          );
          if (how === 'WENT THROUGH')
            wentThrough.push(`${one.subject}: ${one.story}`);
        }
      },
    );
    assert.deepEqual(wentThrough, [], 'a warning, and nobody was stopped');
  });

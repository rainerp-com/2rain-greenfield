// postgres-suite: postgres-919 (estimate 130 s)
/**
 * PICK-2: moving lines to another record or into a new one, as choices, held
 * against the button as it is. On PostgreSQL, read first and then confirmed.
 * 1. Both ways, for a record that asks everything and for one that asks nothing:
 *    the lines go where the blocks say, with the numbers they say, a new record
 *    says what they say, and every other row is as it was, to the last column.
 * 2. Each thing that does not hold: both refuse it, and no row changes.
 * 3. Cases from a fixed seed: lines, labels, notes and gaps in the numbers.
 * 4. Two companies with the same names: one never changes the other.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { LINE_MOVE_CAP } from '../../packages/canonical-model/src/line-move.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { state } from '../helpers/config-flow.js';
import { designOf, field, relation } from '../helpers/config-made-up.js';
import { withConfigWorld } from '../helpers/config-world.js';
import { lineMoveDesign, MOST } from '../helpers/record-line-move-designs.js';
import {
  lineMoveWorld,
  type Into,
  type PlannedMove,
} from '../helpers/record-line-move-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const design = designOf(lineMoveDesign());

test(
  'lines go where the blocks say, as the button moves them',
  { timeout: 900_000 },
  async (t) => {
    await withConfigWorld(
      'record-line-move',
      design,
      hireRelease(design),
      async (at) => {
        const w = lineMoveWorld(at, design);
        const count = { moved: 0, made: 0, left: 0, refused: 0 };
        const buyer = await w.buyer('A buyer');
        const other = await w.buyer('Another buyer');
        const SAME = { colour: 'Red', rate: '2.5' };

        /** Planned, then pressed: the one is the other, in every row there is. */
        const both = async (
          of: string,
          from: string,
          ticked: readonly string[],
          into: Into,
        ): Promise<PlannedMove & { said: string; new?: string }> => {
          const words = JSON.stringify([of, ticked.length, into]);
          const plan = await w.planned(of, from, ticked, into);
          const before = await w.rows();
          const { said } = await w.move(of, from, ticked, into);
          const after = await w.rows();
          const tell = `${words} ${plan.value ?? ''}: ${said}`;
          assert.equal(said.split(':')[0], plan.code, tell);
          if (!plan.plan) {
            count.refused++;
            assert.equal(plan.code, SAID, tell);
            assert.deepEqual(after, before, tell);
            return { ...plan, said };
          }
          const added = [...after.keys()].filter((id) => !before.has(id));
          const { into: there, made, lines, left } = plan.plan;
          assert.equal(added.length, made ? 1 : 0, tell);
          assert.ok([...before.keys()].every((id) => after.has(id)));
          const goes = new Map(lines.map((line) => [line.recordId, line]));
          for (const [id, row] of before) {
            const now = after.get(id)!;
            const changed = Object.keys(now).filter(
              (key) =>
                JSON.stringify(now[key]) !== JSON.stringify(row[key]) &&
                !/^(?:revision|updated_)/u.test(key),
            );
            const line = goes.get(id);
            if (!line) {
              // Of the records themselves only the count of their lines moves on.
              assert.deepEqual(changed, [], `${tell}: ${changed.join()}`);
              continue;
            }
            const { parent, number } = w.columns(
              line.relationId.split('custom_')[1]!.replace(/_parent$/u, ''),
            );
            assert.equal(now[parent], there ?? added[0], tell);
            assert.equal(String(Number(now[number])), line.number, tell);
            assert.ok(Number(now.revision) > Number(row.revision), tell);
            assert.deepEqual(
              changed.filter((key) => key !== parent && key !== number),
              [],
              tell,
            );
          }
          if (made) {
            const page = await w.read(of, added[0]!);
            const beside = Object.entries(page).filter(
              ([key, value]) =>
                !(key in made) && value !== null && value !== undefined,
            );
            for (const [key, value] of Object.entries(made))
              assert.equal(page[key], value, `${tell}: ${key}`);
            // What the type puts in by itself: where it begins, and its count.
            assert.deepEqual(
              beside.map(([, value]) => value).sort(),
              of === 'crate'
                ? [
                    String(
                      lines.filter(({ relationId }) =>
                        relationId.endsWith('crate_lines_parent'),
                      ).length,
                    ),
                    state('crate_open'),
                  ]
                : [],
              tell,
            );
            count.made++;
          }
          count.moved += lines.length;
          count.left += left.length;
          return { ...plan, said, ...(made ? { new: added[0]! } : {}) };
        };
        const crate = (values = {}, who: string | undefined = buyer) =>
          w.box('crate', { ...SAME, ...values }, who);

        await t.test('both ways, with what goes along', async () => {
          const from = await crate({ size: 'Big', word: 'Own' });
          const things = [];
          for (const n of [1, 2, 3])
            things.push(await w.thing('crate', from, n));
          const labels = [];
          for (const [n, of] of [
            things[0],
            things[1],
            things[0],
            undefined,
          ].entries())
            labels.push(await w.label(from, n + 1, of));
          const there = await crate();
          await w.thing('crate', there, 4, 'Old');
          const one = await both('crate', from, [things[0]!, things[2]!], {
            into: there,
          });
          assert.deepEqual(
            one.plan!.lines.map(({ recordId, number }) => [recordId, number]),
            [
              [things[0], '5'],
              [things[2], '6'],
              [labels[0], '1'],
              [labels[2], '2'],
            ],
          );
          const two = await both('crate', from, [things[1]!], {
            name: ' New one ',
          });
          assert.deepEqual(two.plan!.made, {
            [field('crate_name')]: 'New one',
            [field('crate_colour')]: 'Red',
            [field('crate_rate')]: '2.50',
            [field('crate_size')]: 'Big',
            [field('crate_weight')]: '12.50',
            [relation('crate_buyer')]: buyer,
          });
          assert.deepEqual(await w.linesOf('crate_lines', two.new!), [
            things[1],
          ]);
          assert.deepEqual(await w.linesOf('crate_labels', two.new!), [
            labels[1],
          ]);
          assert.deepEqual(await w.linesOf('crate_lines', from), []);
          assert.deepEqual(await w.linesOf('crate_labels', from), [labels[3]]);
          // One that asks nothing of the other, in both ways.
          const sack = await w.box('sack', { word: 'Own' });
          const all = [];
          for (const n of [1, 2, 3]) all.push(await w.thing('sack', sack, n));
          const next = await both('sack', sack, all.slice(0, 2), {
            name: 'Next sack',
          });
          assert.deepEqual(next.plan!.made, {
            [field('sack_name')]: 'Next sack',
          });
          await both('sack', sack, all.slice(2), { into: next.new! });
          assert.deepEqual(await w.linesOf('sack_lines', next.new!), all);
          assert.deepEqual(count, { moved: 9, made: 2, left: 0, refused: 0 });
        });

        const missing = new Map<string, number>();
        const no = async (
          value: string,
          says: RegExp,
          ...of: Parameters<typeof both>
        ) => {
          const { said, value: asked } = await both(...of);
          assert.equal(asked, value, said);
          assert.match(said, says, value);
          missing.set(value, (missing.get(value) ?? 0) + 1);
        };
        await t.test('each thing that does not hold, by its name', async () => {
          const from = await crate();
          const thing = await w.thing('crate', from, 1);
          const go = (
            value: string,
            says: RegExp,
            into: Into,
            ticked = [thing],
          ) => no(value, says, 'crate', from, ticked, into);
          const there = await crate();
          await go('ticked', /tick at least one line/u, { into: there }, []);
          const gone = await w.thing('crate', from, 2);
          await w.done('crate_lines', 'crate_lines_archive', gone);
          const label = await w.label(from, 1);
          for (const not of [
            gone,
            label,
            await w.thing('crate', there, 1),
            randomUUID(),
          ])
            await go('here', /not on this record any more/u, { into: there }, [
              thing,
              not,
            ]);
          const open = /is not open for these lines/u;
          const away = await crate();
          await w.done('crate', 'crate_archive', away);
          const shut = await crate();
          await w.done('crate', 'crate_action_shut_it', shut);
          for (const into of [
            await crate({ colour: 'Blue' }),
            await w.box('crate', { rate: '2.5' }, buyer),
            await crate({ rate: '2.51' }),
            await w.box('crate', { colour: 'Red' }, buyer),
            await crate({}, other),
            await w.box('crate', SAME),
            ...[shut, away, from, randomUUID()],
          ])
            await go('open', open, { into });
          // Empty on both is alike, but for the buyer.
          const [bare, like] = [
            await w.box('crate', {}, buyer),
            await w.box('crate', {}, buyer),
          ];
          const loose = await w.thing('crate', bare, 1);
          await both('crate', bare, [loose], { into: like });
          const nobody = await w.box('crate', SAME);
          const theirs = await w.thing('crate', nobody, 1);
          await no('open', open, 'crate', nobody, [theirs], {
            into: await w.box('crate', SAME),
          });
          for (const name of ['', '   '])
            await go('name', /give the new one a name/u, { name });
          // As many as the total of the other one counts, and one more.
          const full = await crate();
          for (let n = 1; n < MOST; n += 1) await w.thing('crate', full, n);
          const more = await w.thing('crate', from, 3);
          await go('room', /would have more than 6 lines/u, { into: full }, [
            thing,
            more,
          ]);
          assert.ok((await both('crate', from, [more], { into: full })).plan);
          const sack = await w.box('sack');
          const many: string[] = [];
          for (let n = 1; n <= LINE_MOVE_CAP + 1; n += 1)
            many.push(await w.thing('sack', sack, n));
          await no('few', /at most 100 lines/u, 'sack', sack, many, {
            name: 'All of them',
          });
          assert.equal(
            (await both('sack', sack, many.slice(1), { name: 'Most' })).plan!
              .lines.length,
            LINE_MOVE_CAP,
          );
          assert.deepEqual(Object.fromEntries(missing), {
            ...{ ticked: 1, here: 4, open: 11, name: 2, room: 1, few: 1 },
          });
        });
        await t.test(
          'a line that something was made from stays; a label of one is left behind',
          async () => {
            const from = await crate();
            const [noted, free] = [
              await w.thing('crate', from, 1),
              await w.thing('crate', from, 2),
            ];
            const [kept, goes] = [
              await w.label(from, 1, free),
              await w.label(from, 2, free),
            ];
            await w.done('crate_labels', 'crate_labels_archive', goes);
            await w.done('crate', 'crate_note_labels_generate', from);
            const late = await w.label(from, 3, free);
            const { plan } = await both('crate', from, [free], {
              name: 'Free',
            });
            assert.deepEqual(plan!.left, [kept]);
            assert.deepEqual(
              plan!.lines.map(({ recordId }) => recordId),
              [free, late],
            );
            await w.done('crate', 'crate_note_lines_generate', from);
            await no(
              'free',
              /a record was made from it/u,
              'crate',
              from,
              [noted],
              {
                name: 'Noted',
              },
            );
          },
        );
        await t.test('100 cases from a fixed seed', async () => {
          const began = { ...count };
          const seen = new Map<string, number>();
          const dice = diceOf(77);
          for (let n = 0; n < 100; n += 1) {
            const of = dice(['crate', 'crate', 'crate', 'sack']);
            const values = () => ({
              ...(of === 'crate'
                ? {
                    colour: dice(['Red', 'Red', 'Red', 'Blue']),
                    rate: dice(['1.5', '1.5', '1.5', '2']),
                  }
                : {}),
            });
            const filled = async () => {
              const made = await w.box(
                ...([of, values()] as const),
                of === 'crate' ? buyer : undefined,
              );
              const things: string[] = [];
              // Numbers with gaps, and not in the order of writing.
              for (const at of dice([
                [],
                [1],
                [3, 1],
                [2, 7, 4],
                [6, 1, 3],
                [9, 1, 5, 2],
              ]))
                things.push(await w.thing(of, made, at));
              if (of === 'crate')
                for (const at of dice([[1], [4, 2], [1, 2, 3], [5, 6, 7]]))
                  await w.label(
                    made,
                    at,
                    dice([...things, ...things, undefined]),
                  );
              if (things.length > 1 && dice([true, false, false]))
                await w.does(`${of}_lines`, `${of}_lines_archive`, things[0]!);
              if (of === 'crate' && dice([true, false, false]))
                await w.does(
                  'crate',
                  `crate_note_${dice(['lines', 'labels', 'labels', 'labels'])}_generate`,
                  made,
                );
              return { made, things };
            };
            const [here, there] = [await filled(), await filled()];
            const ticked = here.things.filter(() => dice([true, true, false]));
            const { value, plan } = await both(
              ...([of, here.made, ticked] as const),
              dice([true, false])
                ? { into: there.made }
                : { name: dice(['A new one', 'Next', 'Other', '']) },
            );
            const key = value ?? (plan!.made ? 'new' : 'another');
            seen.set(key, (seen.get(key) ?? 0) + 1);
          }
          t.diagnostic(`cases: ${JSON.stringify([...seen])}`);
          assert.ok((seen.get('another') ?? 0) >= 8, JSON.stringify([...seen]));
          assert.ok((seen.get('new') ?? 0) >= 8, JSON.stringify([...seen]));
          assert.ok(count.refused - began.refused >= 20);
          assert.ok(count.left > began.left);
        });
        await t.test(
          'two companies with the same names: one changes nothing for the other',
          async () => {
            const company = await w.another();
            const write = async () => {
              const from = await crate();
              return {
                from,
                thing: await w.thing('crate', from, 1),
                to: await crate(),
              };
            };
            const here = await write();
            w.be(company);
            const there = await write();
            w.be(w.COMPANY);
            // To a record of the other company nothing goes.
            await no('open', /is not open/u, 'crate', here.from, [here.thing], {
              into: there.to,
            });
            await both('crate', here.from, [here.thing], { into: here.to });
            w.be(company);
            const rows = async () =>
              [...(await w.rows()).values()].filter(
                (row) => row.legal_entity_id === w.COMPANY,
              );
            const mine = await rows();
            await both('crate', there.from, [there.thing], { name: 'Theirs' });
            assert.deepEqual(await rows(), mine);
          },
        );
        t.diagnostic(`lines: ${JSON.stringify(count)}`);
      },
    );
  },
);

function diceOf(seed: number) {
  let at = seed;
  return <T>(some: readonly T[]): T => {
    at = (Math.imul(at, 1103515245) + 12345) >>> 0;
    return some[Math.floor((at / 2 ** 32) * some.length)]!;
  };
}

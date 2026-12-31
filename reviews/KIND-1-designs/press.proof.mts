/** The ten designs, side by side in one application on PostgreSQL: every way that
 * the check gives for a type of which it finds nothing, and what I expect to be
 * refused. By hand, as `config-ordinary.proof.ts`. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  hireRelease,
  type Row,
} from '../../test/helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  operation,
} from '../../test/helpers/config-made-up.js';
import { presses } from '../../test/helpers/config-press.js';
import { pressWay, sayWay } from '../../test/helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
} from '../../test/helpers/config-world.js';
import { DESIGNS } from './designs.mjs';

test('the ten designs', { timeout: 900_000 }, async (t) => {
  const design = designOf(DESIGNS.flatMap(({ patches }) => patches()));
  const report = checkConfig(design);
  const no: string[] = [];
  await withConfigWorld(
    'read-kind-1',
    design,
    hireRelease(design),
    async (world) => {
      const driver = new ConfigDriver(world, design, report);
      const does = presses(world, driver);
      const say = (what: string, said: string, expect: RegExp | 'goes') => {
        const well =
          expect === 'goes' ? said === 'succeeded' : expect.test(said);
        t.diagnostic(
          `${well ? 'as expected' : 'NOT AS EXPECTED'} ${what}: ${said.slice(0, 240)}`,
        );
        if (!well) no.push(`${what}: ${said}`);
      };
      const edit = async (local: string, recordId: string, patch: Row) =>
        driver.invoke(
          driver.owner(),
          operation(`${local}_update`),
          {
            recordId,
            expectedRevision: (
              await world.world.read(`custom_${local}`, recordId)
            ).revision,
            patch: Object.fromEntries(
              Object.entries(patch).map(([key, value]) => [
                field(`${local}_${key}`),
                value as string,
              ]),
            ),
          },
          false,
        );
      const fill = (fills: string, recordId: string) =>
        driver
          .fillLines(driver.owner(), operation(fills), recordId)
          .catch((error: unknown) => String(error));
      const make = async (
        ...[local, values, links]: Parameters<typeof does.make>
      ) => {
        const made = await does.make(local, values, links);
        say(`a ${local}`, made.said, 'goes');
        return made.recordId;
      };
      const part = async (name: string, run: () => Promise<void>) => {
        t.diagnostic(`---- ${name}`);
        await run().catch((error: unknown) => {
          no.push(`${name}: ${String(error)}`);
          t.diagnostic(`BROKE OFF ${String(error).slice(0, 400)}`);
        });
      };
      await part('W1', async () => {
        const dear = await make('flour', { price: '2' });
        const silent = await make('flour');
        for (const [name, flour, expect] of [
          ['a flour with a price', dear, 'goes'],
          ['a flour without one', silent, /./u],
        ] as const) {
          const recipe = await make('recipe');
          await make(
            'recipe_lines',
            { line_number: '1', grams: '5' },
            { parent: recipe, flour },
          );
          const bake = await make('bake', { how_many: '2' }, { recipe });
          const said = await fill('bake_fill_recipe', bake);
          say(
            `Fill lines, ${name}`,
            said,
            expect === 'goes' ? expect : /^(?!succeeded)/u,
          );
          if (expect !== 'goes')
            await make(
              'bake_lines',
              { line_number: '1', grams: '10', price: '3' },
              { parent: bake, flour },
            );
        }
      });
      await part('W2', async () => {
        const helper = await make('helper');
        const known = await make('pane', {}, { usual_helper: helper });
        const silent = await make('pane');
        for (const [name, pane, goes] of [
          ['a pane with a helper', known, true],
          ['a pane without one', silent, false],
        ] as const) {
          const round = await make('round');
          await make(
            'round_lines',
            { line_number: '1', minutes: '5' },
            { parent: round, pane },
          );
          const wash = await make('wash', { how_often: '2' }, { round });
          say(
            `Fill lines, ${name}`,
            await fill('wash_fill_round', wash),
            goes ? 'goes' : /^(?!succeeded)/u,
          );
        }
      });
      await part('W3', async () => {
        const kit = await make('kit');
        await make(
          'kit_lines',
          { line_number: '1', tool: 'Saw', pieces: '1' },
          { parent: kit },
        );
        const outing = await make(
          'outing',
          { tag: 'A', how_many: '2' },
          { kit },
        );
        say(
          'Fill lines, no batch',
          await fill('outing_fill_kit', outing),
          /missingOperand/u,
        );
        say(
          'the batch is filled in',
          await edit('kit', kit, { for_how_many: '1' }),
          'goes',
        );
        say('Fill lines, then', await fill('outing_fill_kit', outing), 'goes');
      });
      await part('W4', async () => {
        const sketch = await make('sketch', { mark: 'M1' });
        const button = 'sketch_frame_generate';
        say(
          'the first press',
          await does.press('sketch', button, sketch),
          'goes',
        );
        say(
          'the second',
          await does.press('sketch', button, sketch),
          /UNIQUE/u,
        );
      });
      const counted = async (wish: string, cart: string, unit: boolean) => {
        const wished = await make(wish);
        const line = await make(
          `${wish}_lines`,
          { line_number: '1', asked: '5', unit: 'sack' },
          { parent: wished },
        );
        const load = await make(cart);
        await make(
          `${cart}_lines`,
          { line_number: '1', taken: '4', ...(unit ? { unit: 'sack' } : {}) },
          { parent: load, wished_line: line },
        );
        return does.press(cart, `${cart}_action_load`, load);
      };
      await part('W5', async () =>
        say(
          'Load, no unit',
          await counted('seed_wish', 'seed_cart', false),
          /PROGRESS_UNIT/u,
        ),
      );
      await part('R1', async () => {
        const [dear, silent] = [
          await make('valley', { night_price: '90' }),
          await make('valley'),
        ];
        const cottage = async (valley: string, values: Row) =>
          (await does.make('cottage', values as never, { valley })).said;
        say('looked up', await cottage(dear, { door_code: 'D1' }), 'goes');
        say(
          'nothing to look up',
          await cottage(silent, { door_code: 'D2' }),
          /STARTING_VALUE_REFUSED/u,
        );
        say(
          'typed',
          await cottage(silent, { door_code: 'D2', night_price: '70' }),
          'goes',
        );
        say(
          'the same code',
          await cottage(dear, { door_code: 'd1' }),
          /UNIQUE/u,
        );
      });
      await part('R2', async () => {
        const plan = await make('plan', { sheet: 'S1' });
        await make(
          'plan_lines',
          { line_number: '1', stick: 'Long', pieces: '2' },
          { parent: plan },
        );
        const paint = await make('paint');
        const kite = await make('kite', { how_many: '3' }, { plan, paint });
        say('Fill lines', await fill('kite_fill_plan', kite), 'goes');
        say(
          'the paint is put away',
          await does.press('paint', 'paint_archive', paint),
          'goes',
        );
        say(
          'the kite is changed',
          await edit('kite', kite, { how_many: '4' }),
          'goes',
        );
        say(
          'Build',
          await does.press('kite', 'kite_action_build', kite),
          'goes',
        );
      });
      await part('R3', async () =>
        say('Load', await counted('hay_wish', 'hay_cart', true), 'goes'),
      );
      await part('R4', async () => {
        for (const fee of ['80', null]) {
          const piano = await make('piano', fee === null ? {} : { fee });
          const call = await make('call', {}, { piano });
          say(
            `the button, a fee of ${String(fee)}`,
            await does.press('call', 'call_tuning_generate', call),
            'goes',
          );
        }
      });
      await part('R5', async () => {
        const fair = await make('fair', { rent: '10' });
        const stall = await make('stall', {}, { fair });
        const table = await make(
          'stall_lines',
          { line_number: '1', table: 'T1' },
          { parent: stall },
        );
        say(
          'Let it',
          await does.press('stall', 'stall_action_let_it', stall),
          'goes',
        );
        say(
          'a table, the fair is open',
          await edit('stall_lines', table, { table: 'T2' }),
          'goes',
        );
        say(
          'Settle',
          await does.press('fair', 'fair_action_settle', fair),
          'goes',
        );
        say(
          'a table, settled',
          await edit('stall_lines', table, { table: 'T3' }),
          /RECORD_KEPT/u,
        );
        say(
          'the rent, settled',
          await edit('stall', stall, { rent: '11' }),
          /^/u,
        );
        say(
          'Clear',
          await does.press('stall', 'stall_action_clear', stall),
          'goes',
        );
      });
      await part('every way of the check', async () => {
        let count = 0;
        const own = new Set(DESIGNS.flatMap(({ types }) => types.map(entity)));
        for (const [type, ways] of report.ways)
          for (const way of own.has(type) ? ways : []) {
            count += 1;
            const said = await pressWay(world, driver, way);
            if (said) {
              no.push(`${type}: ${sayWay(way)}: ${said}`);
              t.diagnostic(`WAY REFUSED ${type}: ${sayWay(way)}: ${said}`);
            }
          }
        t.diagnostic(`${String(count)} ways pressed`);
      });
    },
  );
  assert.deepEqual(no, []);
});

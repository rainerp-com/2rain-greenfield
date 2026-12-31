/**
 * KIND-1: what the ordinary blocks say they need, pressed at the gateway. Where
 * all is there it goes; what is left out is refused by the code that the
 * statement names. By hand; `PART=0 OF=3` takes a share.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  hireBase,
  hireRelease,
  type Row,
} from '../helpers/company-rule-fixture.js';
import { field, id, operation } from '../helpers/config-made-up.js';
import {
  keptLines,
  lookedUp,
  once,
  ORDINARY,
} from '../helpers/config-ordinary.js';
import { presses } from '../helpers/config-press.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

type Say = (what: string, said: string, expect: RegExp | 'goes') => void;
type Does = ReturnType<typeof presses>;
type Edit = (local: string, recordId: string, patch: Row) => Promise<string>;
interface At {
  readonly does: Does;
  readonly edit: Edit;
  readonly fill: (recordId: string) => Promise<string>;
  readonly say: Say;
}
const right = (key: string) =>
  ORDINARY.find((one) => one.key.startsWith(key))!.right()[0];
const wrong = (key: string) =>
  ORDINARY.find((one) => one.key.startsWith(key))!.wrong!()[0];

const YES = id('option.custom_crossing_lines_weighed_yes');
const CASES: readonly (readonly [
  name: string,
  design: () => Row,
  run: (at: At) => Promise<void>,
])[] = [
  [
    'lines are filled from the record that is named',
    () => right('K01'),
    async ({ does, fill, say }) => {
      const pattern = await does.make('pattern');
      const lamp = (many: string) =>
        does.make('lamp', { how_many: many }, { pattern: pattern.recordId });
      const empty = await lamp('2');
      say('a pattern without lines', await fill(empty.recordId), 'goes');
      const part = await does.make(
        'pattern_lines',
        { line_number: '1', part: 'Hook', pieces: '3' },
        { parent: pattern.recordId },
      );
      say('a part', part.said, 'goes');
      say('with a line', await fill(empty.recordId), 'goes');
      say('the same again', await fill(empty.recordId), /AlreadyFilled/u);
      const tiny = await lamp('0');
      say('none of it', await fill(tiny.recordId), 'goes');
      const less = await lamp('0.001').catch(() => null);
      if (less?.said === 'succeeded')
        say('too little', await fill(less.recordId), /roundsToZero/u);
    },
  ],
  [
    'no record is named',
    () => wrong('K01'),
    async ({ does, fill, say }) => {
      const { recordId } = await does.make('lamp', { how_many: '2' });
      say('nothing to fill from', await fill(recordId), /sourceUnavailable/u);
    },
  ],
  [
    'a must that is not copied',
    () => wrong('K02'),
    async ({ does, fill, say }) => {
      const pattern = await does.make('pattern');
      await does.make(
        'pattern_lines',
        { line_number: '1', part: 'Hook', pieces: '3' },
        { parent: pattern.recordId },
      );
      const { recordId } = await does.make(
        'lamp',
        { how_many: '2' },
        { pattern: pattern.recordId },
      );
      say('without its part', await fill(recordId), /REQUIRED|required/u);
    },
  ],
  [
    'what is counted',
    () => right('K03'),
    async ({ does, edit, say }) => {
      const load = 'load_action_load';
      const request = await does.make('request');
      const asked = await does.make(
        'request_lines',
        { line_number: '1', asked: '5', unit: 'box' },
        { parent: request.recordId },
      );
      const packed = async (taken: string, unit = 'box') => {
        const { recordId } = await does.make('load');
        const line = await does.make(
          'load_lines',
          { line_number: '1', taken, unit },
          { parent: recordId, asked_line: asked.recordId },
        );
        say(`a line of ${taken}`, line.said, 'goes');
        return { recordId, line: line.recordId };
      };
      const bare = await does.make('load');
      say(
        'no line',
        await does.press('load', load, bare.recordId),
        /PROGRESS_LINES_REQUIRED/u,
      );
      const other = await packed('1', 'bag');
      say(
        'another unit',
        await does.press('load', load, other.recordId),
        /PROGRESS_UNIT_MISMATCH/u,
      );
      const none = await packed('0');
      say(
        'nothing of it',
        await does.press('load', load, none.recordId),
        /PROGRESS_QUANTITY_INVALID/u,
      );
      const first = await packed('4');
      say('four', await does.press('load', load, first.recordId), 'goes');
      const second = await packed('2');
      say(
        'two more than one',
        await does.press('load', load, second.recordId),
        /PROGRESS_QUANTITY_EXCEEDED/u,
      );
      say(
        'put right on the spot',
        await edit('load_lines', second.line, { taken: '1' }),
        'goes',
      );
      say('then', await does.press('load', load, second.recordId), 'goes');
      say(
        'less was asked',
        await edit('request_lines', asked.recordId, { asked: '3' }),
        /PROGRESS_SOURCE_FLOOR/u,
      );
      for (const one of [first, second])
        say(
          'taken back',
          await does.press('load', 'load_action_unload', one.recordId),
          'goes',
        );
      say(
        'and now less',
        await edit('request_lines', asked.recordId, { asked: '3' }),
        'goes',
      );
    },
  ],
  [
    'a line that says nothing to count',
    () => wrong('K03'),
    async ({ does, say }) => {
      const request = await does.make('request');
      const asked = await does.make(
        'request_lines',
        { line_number: '1', asked: '5', unit: 'box' },
        { parent: request.recordId },
      );
      const { recordId } = await does.make('load');
      await does.make(
        'load_lines',
        { line_number: '1', unit: 'box' },
        { parent: recordId, asked_line: asked.recordId },
      );
      say(
        'an empty one',
        await does.press('load', 'load_action_load', recordId),
        /PROGRESS_QUANTITY_INVALID/u,
      );
    },
  ],
  [
    'lines that are held',
    () => keptLines(),
    async ({ does, edit, say }) => {
      const season = await does.make('season');
      const crossing = async () => {
        const { recordId } = await does.make(
          'crossing',
          {},
          { season: season.recordId },
        );
        const car = await does.make(
          'crossing_lines',
          { line_number: '1', plate: 'A 1', weighed: YES },
          { parent: recordId },
        );
        say('a car', car.said, 'goes');
        return { recordId, car: car.recordId };
      };
      const [sold, planned] = [await crossing(), await crossing()];
      const sell = 'crossing_action_sell';
      say('sold', await does.press('crossing', sell, sold.recordId), 'goes');
      const plate = (car: string, value: string) =>
        edit('crossing_lines', car, { plate: value });
      say('the season is open', await plate(sold.car, 'A 2'), 'goes');
      say(
        'settled',
        await does.press('season', 'season_action_settle', season.recordId),
        'goes',
      );
      say('held', await plate(sold.car, 'A 3'), /MODULE_RECORD_KEPT/u);
      const more = await does.make(
        'crossing_lines',
        { line_number: '2', plate: 'B 1', weighed: YES },
        { parent: sold.recordId },
      );
      say('one more', more.said, /MODULE_RECORD_KEPT/u);
      say('one that is not sold', await plate(planned.car, 'A 4'), 'goes');
    },
  ],
  [
    'a value that is looked up',
    () => lookedUp(),
    async ({ does, say }) => {
      const [dear, silent] = [
        await does.make('quay', { fee: '12.5' }),
        await does.make('quay'),
      ];
      say('a quay with a fee', dear.said, 'goes');
      const passage = async (quay: string, values: Row = {}) =>
        (await does.make('passage', values as never, { quay })).said;
      say('it has one', await passage(dear.recordId), 'goes');
      say(
        'it has none',
        await passage(silent.recordId),
        /MODULE_STARTING_VALUE_REFUSED/u,
      );
      say('typed', await passage(silent.recordId, { fee: '3' }), 'goes');
    },
  ],
  [
    'a code that is said once, and a link that stays',
    () => once(),
    async ({ does, edit, say }) => {
      const one = await does.make('buoy', { code: 'N1' });
      say('the first', one.said, 'goes');
      say(
        'the same',
        (await does.make('buoy', { code: 'n1' })).said,
        /MODULE_UNIQUE_VIOLATION/u,
      );
      const two = await does.make('buoy', { code: 'N2' });
      say(
        'an edit to the same',
        await edit('buoy', two.recordId, { code: 'N1' }),
        /MODULE_UNIQUE_VIOLATION/u,
      );
      say('another', await edit('buoy', two.recordId, { code: 'N3' }), 'goes');
      say(
        'put away',
        await does.press('buoy', 'buoy_archive', one.recordId),
        'goes',
      );
      say(
        'then it is free',
        (await does.make('buoy', { code: 'N1' })).said,
        'goes',
      );
      const oil = await does.make('oil');
      await does.make('filling', {}, { oil: oil.recordId });
      say(
        'a kind that is named',
        await does.press('oil', 'oil_archive', oil.recordId),
        'goes',
      );
    },
  ],
  [
    'a link that does not stay',
    () => once(false),
    async ({ does, say }) => {
      const oil = await does.make('oil');
      await does.make('filling', {}, { oil: oil.recordId });
      say(
        'a kind that is named',
        await does.press('oil', 'oil_archive', oil.recordId),
        /MODULE_ARCHIVE_RESTRICTED/u,
      );
    },
  ],
];

const { PART = '0', OF = '1', ONLY = '' } = process.env;
for (const [at, [name, make, run]] of CASES.entries()) {
  if (at % Number(OF) !== Number(PART) || !name.includes(ONLY)) continue;
  test(name, { timeout: 500_000 }, async (t) => {
    const design = make();
    await withConfigWorld(
      `config-ordinary-${String(at)}`,
      design,
      hireRelease(design),
      async (world) => {
        const driver = new ConfigDriver(world, design, checkConfig(design));
        const no: string[] = [];
        await run({
          does: presses(world, driver),
          edit: async (local, recordId, patch) => {
            const { revision } = await world.world.read(
              `custom_${local}`,
              recordId,
            );
            return driver.invoke(
              driver.owner(),
              operation(`${local}_update`),
              {
                ...{ recordId, expectedRevision: revision },
                patch: Object.fromEntries(
                  Object.entries(patch).map(([key, value]) => [
                    field(`${local}_${key}`),
                    value as string,
                  ]),
                ),
              },
              false,
            );
          },
          fill: (recordId) =>
            driver.fillLines(
              driver.owner(),
              operation('lamp_fill_pattern'),
              recordId,
            ),
          say: (what, said, expect) => {
            t.diagnostic(`${what}: ${said.slice(0, 300)}`);
            if (expect === 'goes' ? said !== 'succeeded' : !expect.test(said))
              no.push(`${what}: ${said}`);
          },
        });
        assert.deepEqual(no, []);
      },
    );
  });
}

/** The types of the application itself, on every way that the check gives. */
if (Number(OF) - 1 === Number(PART) && 'our own types'.includes(ONLY))
  test('our own types', { timeout: 900_000 }, async (t) => {
    const design = hireBase();
    const here = {
      companies: [{ name: 'north', setUp: ['businessCalendar'] }],
    };
    const report = checkConfig(design, here);
    assert.ok(report.ways.size >= 9);
    await withConfigWorld(
      'config-ordinary-ours',
      design,
      hireRelease(design),
      async (world) => {
        const driver = new ConfigDriver(world, design, report, true);
        const no: string[] = [];
        for (const [id, ways] of report.ways)
          for (const way of ways) {
            const said = await pressWay(world, driver, way);
            t.diagnostic(`${id}: ${sayWay(way)}: ${said ?? 'goes'}`);
            if (said) no.push(`${id}: ${sayWay(way)}\n    ${said}`);
          }
        assert.deepEqual(no, []);
      },
    );
  });

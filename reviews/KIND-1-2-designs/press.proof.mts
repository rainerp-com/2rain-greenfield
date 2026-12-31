/** The designs in one application on PostgreSQL, each press by the page and, where
 * the page refuses, by the write behind it. By hand, as `config-alone.proof.ts`. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import { placeButtons } from '../../test/helpers/as-saved.js';
import { hireRelease } from '../../test/helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  operation,
} from '../../test/helpers/config-made-up.js';
import { presses } from '../../test/helpers/config-press.js';
import { pressWay, sayWay } from '../../test/helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type Run,
} from '../../test/helpers/config-world.js';
import { placedButton } from '../../test/helpers/engine-press.js';
import { DESIGNS } from './designs.mjs';

const PARTS = (process.env.PARTS ?? '1,2,3,4,5').split(',');
test(`designs ${PARTS.join(' ')}`, { timeout: 900_000 }, async (t) => {
  const design = designOf(
    DESIGNS.filter(({ key }) => PARTS.includes(key[0]!)).flatMap(
      ({ patches }) => patches(),
    ),
  );
  const hosts = ['ivy_hamper', 'oak_hamper', 'crate', 'roof'].filter((one) =>
    (design.entities as { entityId: string }[]).some(
      ({ entityId }) => entityId === entity(one),
    ),
  );
  if (hosts.length)
    placeButtons(
      ...hosts.map((one) => [`custom_${one}`, 'fillLines'] as const),
    )(design);
  const report = checkConfig(design);
  await withConfigWorld(
    `read-kind-1-2-${PARTS.join('')}`,
    design,
    hireRelease(design),
    async (world) => {
      const driver = new ConfigDriver(world, design, report);
      const does = presses(world, driver);
      const say = (what: string, said: unknown) =>
        t.diagnostic(
          `${what}: ${(typeof said === 'string' ? said : JSON.stringify(said)).slice(0, 700)}`,
        );
      const make = async (...of: Parameters<typeof does.make>) => {
        const { recordId, said } = await does.make(...of);
        if (said !== 'succeeded') say(`NOT MADE ${of[0]}`, said);
        return recordId;
      };
      const edit = async (local: string, recordId: string, patch: object) => {
        const { revision } = await world.world.read(
          `custom_${local}`,
          recordId,
        );
        return driver.invoke(
          driver.owner(),
          operation(`${local}_update`),
          { recordId, expectedRevision: revision, patch } as never,
          false,
        );
      };
      const page = async (who: Run, on: string, over: string, of: string) => {
        const at = {
          surfaceId: id(`surface.custom_${on}_detail`),
          actionId: placedButton('fillLines', `custom_${on}`, 'detail'),
          ...{ company: COMPANY, recordId: of, rowId: null },
        };
        const answers = { from: operation(`${on}_fill_${over}`) };
        const requestKey = randomUUID();
        const began = performance.now();
        const seen = (await who((view) =>
          world.runtime.stepButtons.read(
            view,
            at,
            { answers, search: {} },
            false,
            undefined,
            requestKey,
          ),
        ).catch((error: unknown) => ({ kind: String(error) }))) as {
          kind: string;
          sentence?: string;
          digest: string;
          proof?: string | null;
        };
        return {
          seen,
          took: Math.round(performance.now() - began),
          says:
            seen.kind === 'refused'
              ? `REFUSED ${String(seen.sentence)}`
              : `${seen.kind} ${JSON.stringify(seen).match(/“[^”]+” is looked up when[^"]*/u)?.[0] ?? '(nothing told)'}`,
          yes: () =>
            who((view) =>
              world.runtime.stepButtons.confirm(view, at, answers, {
                digest: seen.digest,
                proof: seen.proof ?? null,
                ...{ requestKey, carry: null },
              }),
            ).then(
              (done) => JSON.stringify(done),
              (error: unknown) =>
                `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
            ),
        };
      };
      const write = (on: string, over: string, of: string) =>
        driver.fillLines(driver.owner(), operation(`${on}_fill_${over}`), of);
      const both = async (
        what: string,
        on: string,
        over: string,
        of: string,
      ) => {
        const seen = await page(driver.owner(), on, over, of);
        say(`${what} | page`, seen.says);
        say(
          `${what} | ${seen.seen.kind === 'review' ? 'yes' : 'the write alone'}`,
          seen.seen.kind === 'review'
            ? await seen.yes()
            : await write(on, over, of),
        );
      };
      const linesOf = async (local: string) =>
        (await world.world.list(id(`query.custom_${local}_lines_list`))) as {
          values: Record<string, unknown>;
        }[];
      const part = async (of: string, run: () => Promise<void>) => {
        if (!PARTS.includes(of)) return;
        t.diagnostic(`---- ${of}`);
        await run().catch((error: unknown) =>
          say('BROKE OFF', String((error as Error).stack)),
        );
      };
      const hamper = async (n: string, cost?: string, mine?: string) => {
        const reed = await make(`${n}_reed`, cost ? { cost } : {});
        const pattern = await make(`${n}_pattern`);
        await make(
          `${n}_pattern_lines`,
          { line_number: '1', rods: '2', ...(mine ? { cost: mine } : {}) },
          { parent: pattern, reed },
        );
        return make(`${n}_hamper`, { how_many: '3' }, { pattern });
      };
      await part('1', async () => {
        for (const [n, cost, mine] of [
          ['ivy', '4', '8'],
          ['ivy', '4', undefined],
          ['oak', '4', undefined],
          ['oak', undefined, '8'],
          ['oak', undefined, undefined],
        ] as const)
          await both(
            `${n}, the reed ${String(cost)}, the pattern ${String(mine)}`,
            `${n}_hamper`,
            'pattern',
            await hamper(n, cost, mine),
          );
        for (const { values } of await linesOf('ivy_hamper'))
          say('a line', [
            values[field('ivy_hamper_lines_cost')],
            values[field('ivy_hamper_lines_price')],
          ]);
      });
      await part('2', async () => {
        for (const [n, there, mine] of [
          ['elm', true, true],
          ['ash', true, false],
          ['ash', false, true],
          ['ash', false, false],
        ] as const) {
          const shelf = await make(`${n}_shelf`);
          const room = await make(`${n}_room`, {}, there ? { shelf } : {});
          const kiln = await make(`${n}_kiln`, {}, { room });
          const order = await make(`${n}_order`, {}, {
            kiln,
            ...(mine ? { shelf } : {}),
          } as Record<string, string>);
          say(
            `${n}, the room ${String(there)}, the order ${String(mine)}`,
            await does.press(
              `${n}_order`,
              `${n}_order_${n}_firing_generate`,
              order,
            ),
          );
        }
      });
      await part('3', async () => {
        const [dear, none] = [
          await make('house', { rent: '70' }),
          await make('house'),
        ];
        const one = await make('lodger', {}, { house: dear });
        say(
          'another house, no rent',
          await does.setLink('lodger', 'house', one, none),
        );
        say(
          'the lodger then',
          (await world.world.read('custom_lodger', one)).values,
        );
        const plain = async (
          what: string,
          values: Record<string, string>,
          relations: Record<string, string> = {},
        ) => {
          const recordId = randomUUID();
          const { outcome } = await world.world.invoke(`${what}_create`, {
            recordId,
            relations,
            values: Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                id(`field.${key}`),
                value,
              ]),
            ),
          } as never);
          if (outcome !== 'succeeded') say(`NOT MADE ${what}`, outcome);
          return recordId;
        };
        const goods = await plain('item', {
          ...{ item_sku: 'TWINE', item_name: 'Twine' },
          item_base_unit: 'EA',
        });
        const seller = (name: string) =>
          plain('party', { party_name: name, party_number: name });
        const [first, second] = [await seller('Alder'), await seller('Birch')];
        for (const [supplier, price] of [
          [first, '3'],
          [second, '5'],
          [second, '6'],
        ] as const)
          await make(
            'supplier_prices',
            { currency: 'CAD', price, from_quantity: '1' },
            { item: goods, supplier },
          );
        const box = await make(
          'parcel',
          { currency: 'CAD', pieces: '2' },
          { goods, seller: first },
        );
        say(
          'the seller with two prices',
          await does
            .setLink('parcel', 'seller', box, second)
            .catch((error: unknown) => String(error)),
        );
        say(
          'the parcel then',
          (await world.world.read('custom_parcel', box)).values,
        );
      });
      await part('4', async () => {
        const [sort, bin] = [await make('sort'), await make('bin')];
        const jam = await make('jam', {}, { sort });
        const crate = async () => {
          const menu = await make('menu');
          await make(
            'menu_lines',
            { line_number: '1', jars: '2' },
            { parent: menu, jam },
          );
          return make('crate', { how_many: '1' }, { menu });
        };
        await both('nothing chosen before', 'crate', 'menu', await crate());
        await make(
          'crate_lines',
          { line_number: '9', jars: '1' },
          { parent: await crate(), jam, sort, bin },
        );
        await both('a bin chosen for its sort', 'crate', 'menu', await crate());
      });
      await part('5', async () => {
        const roof = async (prices: readonly (string | undefined)[]) => {
          const sketch = await make('sketch');
          const tiles: string[] = [];
          for (const [at, price] of prices.entries()) {
            const tile = await make('tile', {
              name: `Tile ${String(at)}`,
              ...(price ? { price } : {}),
            });
            tiles.push(tile);
            await make(
              'sketch_lines',
              { line_number: String(at + 1), pieces: '1' },
              { parent: sketch, tile },
            );
          }
          return {
            of: await make('roof', { how_many: '1' }, { sketch }),
            tiles,
          };
        };
        const few = await roof(['2', undefined]);
        const slater = world.people.get('somebody with the role “Slater”')!;
        const theirs = await page(slater, 'roof', 'sketch', few.of);
        say('a slater, one tile without a price | page', theirs.says);
        if (theirs.seen.kind === 'review')
          say('a slater, yes', await theirs.yes());
        await both('the owner, the same', 'roof', 'sketch', few.of);
        const two = await roof(['2']);
        const open = await page(driver.owner(), 'roof', 'sketch', two.of);
        say('two people | page', open.says);
        say(
          'two people | the price is emptied',
          await edit('tile', two.tiles[0]!, { [field('tile_price')]: null }),
        );
        say('two people | the yes', await open.yes());
        for (const [what, price] of [
          ['with a price', '2'],
          ['without one', undefined],
        ] as const) {
          const many = await roof(Array.from({ length: 100 }, () => price));
          for (const again of [1, 2]) {
            const seen = await page(driver.owner(), 'roof', 'sketch', many.of);
            say(
              `a hundred lines ${what}, ${String(again)}: ${String(seen.took)} ms`,
              seen.says,
            );
            if (again === 2 && seen.seen.kind === 'review') {
              const began = performance.now();
              const done = await seen.yes();
              say(
                `the yes: ${String(Math.round(performance.now() - began))} ms`,
                done,
              );
            }
          }
        }
      });
      let count = 0;
      const own = new Set(
        DESIGNS.filter(({ key }) => PARTS.includes(key[0]!)).flatMap(
          ({ asks }) => asks.map(entity),
        ),
      );
      for (const [type, ways] of report.ways)
        for (const way of own.has(type) ? ways : []) {
          count += 1;
          const said = await pressWay(world, driver, way);
          if (said) say(`WAY REFUSED ${type}: ${sayWay(way)}`, said);
        }
      say('ways pressed', String(count));
    },
  );
});

// postgres-suite: postgres-713 (estimate 150 s)
/**
 * BATCH-277: PICK-LIST-1 and KIND-COUNT-1. What is asked for by kind and has
 * not been picked stands on the list of the day with the kind and the number,
 * and says that nobody chose yet. Once picked, each stands there by its name
 * and at its place, and nothing twice. Machines are a test case only.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  pickSheetSaid,
  type PickSheetView,
} from '../../apps/web/src/daily-stock.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
  pickListUrl,
} from '../helpers/daily-stock-world.js';
import { FROM, kindYard, TO } from '../helpers/kind-count-world.js';
import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import {
  entity,
  field,
  N,
  withProofWorld,
  words,
} from '../helpers/proof-world.js';
import { UNIT } from '../helpers/several-units.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DAY = FROM.slice(0, 10);

test(
  'BATCH-277: asked for by kind, on the list of the day',
  {
    timeout: 900_000,
  },
  async (t) =>
    withProofWorld('batch-277-kind-list', KIND_STEPS('stop'), async (w) => {
      await w.clock('2027-06-10T07:00');
      const y = await kindYard(w);
      const [p1, p2] = y.pumps as [string, string, string];
      const { runtime } = w.app;
      const { tenantId, environmentId } = runtime.identity;
      const scope = { tenantId, environmentId };
      await openDailyStock(w.pool, scope, ['pickList']);
      await managerIsOwner({ app: w.app } as never, w.pool, scope);
      const { dailyStock } = runtime;
      const as = <T>(work: (view: never) => Promise<T>) =>
        runtime.entry.run(manager, (view) => work(view as never));
      assert.equal(
        await as((view) =>
          dailyStock.setPart(view, {
            company: COMPANY,
            part: 'pickList',
            itemId: null,
            on: true,
          }),
        ),
        null,
      );
      assert.equal(
        await as((view) =>
          dailyStock.sheet.setSource(
            view,
            COMPANY,
            {
              entityId: entity(UNIT),
              stages: [`${N}state.${UNIT}_agreed`],
              dayField: field(`${UNIT}_starts_at`),
              unitPlaces: {},
            },
            true,
          ),
        ),
        null,
      );
      const sheet = async (place: string | null = null) => {
        const read = await as((view) =>
          dailyStock.sheet.sheet(view, COMPANY, {
            from: DAY,
            to: DAY,
            undated: false,
            place,
          }),
        );
        assert.ok(!('withheld' in read), JSON.stringify(read));
        return read as PickSheetView;
      };
      /** [place, what, whose line, why its place is not known] */
      const units = (of: PickSheetView) =>
        of.groups
          .flatMap((group) =>
            group.units.map((unit) => [
              group.place,
              unit.what,
              unit.record.recordId,
              unit.noPlace ?? null,
            ]),
          )
          .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
      const page = async () =>
        words(
          await (
            await fetch(
              pickListUrl(w.app.baseUrl, { from: DAY, to: DAY }),
              manager,
            )
          ).text(),
        );

      const { order, unit, asks } = await y.lineOf('Alder');
      const other = await order.unit(FROM, TO);
      await other.move('agree');
      assert.equal(await asks.hold('2'), 'succeeded');
      assert.equal(await asks.confirm(), 'succeeded');

      await t.test('two asked for, nobody has picked', async () => {
        const waits = [
          null,
          '2 of Small, not chosen yet',
          unit.line,
          'notChosen',
        ];
        // Every shop reads it: whose machine it will be is not known.
        for (const place of [null, y.depot, y.out])
          assert.deepEqual(units(await sheet(place)), [waits]);
        assert.doesNotMatch(
          pickSheetSaid(await sheet()).join(' '),
          /Nothing is to be taken/u,
        );
        // A line has no name of its own: it is called by its first words.
        assert.match(await page(), /2 of Small, not chosen yet Unit 1/u);
      });

      await t.test('one picked: it by name, and one still waits', async () => {
        assert.equal(await asks.choose(p1), 'succeeded');
        assert.deepEqual(units(await sheet()), [
          [null, '1 of Small, not chosen yet', unit.line, 'notChosen'],
          ['Depot (DEPOT)', 'P-1', unit.line, null],
        ]);
      });

      await t.test('both picked: two by name, nothing twice', async () => {
        assert.equal(await asks.choose(p2, other.line), 'succeeded');
        const both = [
          ['Depot (DEPOT)', 'P-1', unit.line, null],
          ['Depot (DEPOT)', 'P-2', other.line, null],
        ];
        assert.deepEqual(units(await sheet()), both);
        assert.deepEqual(units(await sheet(y.depot)), both);
        assert.deepEqual(units(await sheet(y.out)), []);
        assert.doesNotMatch(await page(), /not chosen yet/u);
      });

      await t.test('no place is asked for of the kinds', async () => {
        const [offer] = (
          await as((view) => dailyStock.sheet.offers(view, COMPANY))
        ).filter(({ entityId }) => entityId === entity(UNIT));
        assert.deepEqual(
          offer!.units.map(({ label }) => label),
          ['Pumps'],
        );
      });
    }),
);

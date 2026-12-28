// postgres-suite: postgres-542 (estimate 230 s)
/**
 * MADE-PLAN-1, parts 1 and 2, in a second trade: a rental yard puts kits for
 * its own fleet together. By hand: 5 kits wanted, 1 on the shelf, 1 being laid
 * out by a draft: 3 to make, of 2 lamps and 4 cables each. A stage nobody gave
 * a meaning, or only a colour, counts for nothing; a shortcut opens a build
 * like the long way does, and each keeps its plan.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import type { CostPlanStanding } from '../../packages/canonical-model/src/cost-plan.js';
import {
  withBuyingList,
  buyingPages,
  type Page,
} from '../helpers/buying-orders-pages.js';
import { KIT, REPAIR, yardDesign } from '../helpers/made-plan-yard.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { companyDay, entity } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Available = Extract<CostPlanStanding, { status: 'available' }>;

test(
  'MADE-PLAN-1 in a rental yard: kits for its own fleet, planned and costed',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-plan-yard',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          ...withBuyingList(yardDesign(), undefined, 'plan'),
          'made-plan-yard',
          connection,
          pool,
        );
        try {
          const { books } = await partForRecordBooks(w, pool);
          const [kits, repairs] = [KIT, REPAIR].map((type) =>
            deriveLineStockIds(entity(`${type}_lines`)),
          ) as [
            ReturnType<typeof deriveLineStockIds>,
            ReturnType<typeof deriveLineStockIds>,
          ];
          await books.enable(repairs.issueOperationId);
          const p = buyingPages(w, pool, 'plan');
          const m = madeSteps(w);
          const figures = (page: Page, sku: string) => {
            const row = p.row(page, sku);
            return [
              'Needed for made parts',
              'On hand',
              'Promised',
              'On the way',
              'On drafts',
              'Missing',
            ].map((label) => row[label]!.split(' EA')[0]);
          };
          const build = async (
            name: string,
            sets: string,
            contents: readonly (readonly [string, string, string?])[],
          ) => {
            const { recordId } = await w.world.create(
              KIT,
              { name, sets, ready_on: companyDay(20) },
              { location: w.main, kit },
            );
            for (const [k, [product, count, unit]] of contents.entries())
              await w.world.create(
                `${KIT}_lines`,
                {
                  line_number: String(k + 1),
                  description: 'Content',
                  count,
                  unit: unit ?? 'EA',
                },
                { parent: recordId, product },
              );
            return recordId;
          };
          const kit = await w.item('SITE-LIGHT', { lead_time_days: '1' });
          const lamp = await w.item('LAMP', {
            lead_time_days: '3',
            standard_cost_cad: '20',
          });
          const cable = await w.item('CABLE', { standard_cost_cad: '1.5' });
          await m.partsList(
            'Site light kit',
            kit,
            [
              [lamp, '2'],
              [cable, '4'],
            ],
            { usual_one: true },
          );
          await m.stock(kit, '1', '50');
          await m.stock(cable, '10', '1.5');
          await m.sale('Fair', [[kit, '5']], companyDay(20));
          const first = await build('Kits, first', '1', [
            [lamp, '2'],
            [cable, '4'],
          ]);

          await t.test('only the stages the design names count', async () => {
            const drafted = await p.open();
            assert.deepEqual(figures(drafted, 'SITE-LIGHT'), [
              '0',
              '1',
              '5',
              '1',
              '0',
              '3',
            ]);
            // 4 kits' worth: the draft's own lines, and 3 more kits.
            assert.deepEqual(figures(drafted, 'LAMP'), [
              '8',
              '0',
              '0',
              '0',
              '0',
              '8',
            ]);
            assert.deepEqual(figures(drafted, 'CABLE'), [
              '16',
              '10',
              '0',
              '0',
              '0',
              '6',
            ]);
            assert.equal(
              p.row(drafted, 'LAMP')['Order or start by'],
              companyDay(16),
            );
            for (const move of ['lay_out', 'wait']) {
              await w.move(KIT, first, move);
              const page = await p.open();
              assert.deepEqual(
                figures(page, 'SITE-LIGHT').slice(3),
                ['0', '0', '4'],
                `after ${move} a stage nobody named counts`,
              );
              assert.match(
                page.text,
                /“Kit builds” count there in the stage a new one starts in and in the stages whose lines are promised, in no other/u,
              );
            }
            await w.move(KIT, first, 'go_on');
            assert.deepEqual(figures(await p.open(), 'SITE-LIGHT').slice(3), [
              '1',
              '0',
              '3',
            ]);
            assert.deepEqual(figures(await p.open(), 'LAMP').slice(0, 3), [
              '6',
              '0',
              '2',
            ]);
          });

          const standing = async (id: string) =>
            (await w.world.read(KIT, id)).costPlan as Available;
          await t.test(
            'opened the long way or by the shortcut, a build keeps its plan',
            async () => {
              const { plan } = await standing(first);
              // 2 lamps at 20.00 and 4 cables at 1.50.
              assert.deepEqual(plan!.lines.map((l) => l.minor).sort(), [
                '4000',
                '600',
              ]);
              const short = await build('Kits, second', '1', [
                [lamp, '2'],
                [cable, '2', 'BOX'],
              ]);
              await w.move(KIT, short, 'lay_out');
              assert.equal((await standing(short)).plan, null);
              await w.move(KIT, short, 'start');
              assert.deepEqual(
                (await standing(short)).plan!.lines.find(
                  (l) => l.item === cable,
                ),
                { item: cable, quantity: '2', left: 'unit', measure: 'BOX' },
                'boxes are planned as if they were cables',
              );
              // The design names the unit of these lines, so Take refuses.
              await assert.rejects(
                w.press(kits.takeOperationId, { recordId: short }),
              );
              // Nor does the plan for made parts count them; it names the line.
              assert.match(
                (await p.open()).text,
                /2 BOX on Kits, second cannot be counted in EA/u,
              );
              await w.move(KIT, short, 'cancel');
              // Another way to write the same unit is the same unit.
              const typed = await build('Kits, third', '1', [
                [cable, '4', ' ea'],
              ]);
              await w.move(KIT, typed, 'lay_out');
              await w.move(KIT, typed, 'start');
              assert.deepEqual(
                (await standing(typed)).plan!.lines.map((l) => l.minor),
                ['600'],
              );
            },
          );

          await t.test(
            'where the design names no unit, a field called Unit means nothing',
            async () => {
              const bolt = await w.item('BOLT', { standard_cost_cad: '2' });
              const filter = await w.item('FILTER', { standard_cost_cad: '4' });
              await m.stock(bolt, '10', '2');
              await m.stock(filter, '3', '4');
              const { recordId: repair } = await w.world.create(
                REPAIR,
                { name: 'Flat 7' },
                { location: w.main },
              );
              for (const [k, [product, count, unit]] of (
                [
                  [bolt, '10', 'ea'],
                  [filter, '3', 'Unit 7'],
                ] as const
              ).entries())
                await w.world.create(
                  `${REPAIR}_lines`,
                  {
                    line_number: String(k + 1),
                    description: 'Material',
                    count,
                    unit,
                  },
                  { parent: repair, product },
                );
              await w.move(REPAIR, repair, 'open');
              const slip = w.succeeded(
                await w.press(repairs.takeOperationId, { recordId: repair }),
              );
              await w.posted(repairs.issueOperationId, slip.recordId);
              const { plan, parts } = (await w.world.read(REPAIR, repair))
                .costPlan as Available;
              const minor = (
                of: readonly { item: string; minor?: string | null }[],
              ) =>
                [bolt, filter].map((i) => of.find((l) => l.item === i)?.minor);
              assert.deepEqual(minor(plan!.lines), ['2000', '1200']);
              assert.deepEqual(minor(parts), ['2000', '1200']);
            },
          );

          await t.test('drafted from the plan, once', async () => {
            const page = await p.open();
            const review = await p.read(await p.ask(page, [kit]), {
              madeAt: w.main,
            });
            assert.equal(review.status, 200, review.text.slice(-600));
            const made = await p.confirm(review);
            assert.match(made.text, /Done: 1 row/u);
            const after = await p.open();
            assert.equal(p.row(after, 'SITE-LIGHT').Missing, '0 EA');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

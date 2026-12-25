// postgres-suite: postgres-491 (estimate 190 s)
/**
 * MADE-PLAN-1, parts 1 and 2, in a second trade: a rental yard puts kits for
 * its own fleet together. By hand: 5 kits wanted, 1 on the shelf, 1 being laid
 * out by a draft: 3 to make, of 2 lamps and 4 cables each. A stage nobody gave
 * a meaning, or only a colour, counts for nothing; a shortcut opens a build
 * like the long way does, and each keeps its plan.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CostPlanStanding } from '../../packages/canonical-model/src/cost-plan.js';
import { buyingPages, type Page } from '../helpers/buying-orders-pages.js';
import { KIT, yardDesign } from '../helpers/made-plan-yard.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { companyDay } from '../helpers/part-for-record-designs.js';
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
          yardDesign(),
          undefined,
          'made-plan-yard',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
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
            },
          );

          await t.test('drafted from the plan, once', async () => {
            const page = await p.open();
            const review = await p.review(page, { [kit]: null });
            assert.equal(review.status, 200, review.text.slice(-600));
            const made = await p.confirm(review, {
              [`work_${kit}_place`]: w.main,
            });
            assert.match(made.text, /Drafts made/u);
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

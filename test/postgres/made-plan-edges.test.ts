// postgres-suite: postgres-431 (estimate 166 s)
/**
 * MADE-PLAN-1, part 1, on PostgreSQL: goods that are partly finished, parts
 * that are partly taken, lists inside lists, another company's records, and
 * people who may not read or make all of it. Worked out by hand.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { finishChange, finishSteps } from '../helpers/finish-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  withBuyingList,
  buyingPages,
  type Page,
} from '../helpers/buying-orders-pages.js';
import { LIST, PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { OUTSIDE, withBills } from '../helpers/part-for-record-bills.js';
import {
  changed,
  companyDay,
  entity,
  field,
  JOB,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** The same business, whose finished goods go into stock at their cost. */
function finishing() {
  const costed = changed(withBills(withoutPlan()), {
    kind: 'declareStockCosts',
    entity: entity(OUTSIDE),
  });
  // A field somebody called "Unit". The design does not say that it is the
  // unit of the stock, so taking a line counts in the item's own.
  return changed(changed(costed, finishChange(costed)), {
    kind: 'addField',
    entity: entity(`${JOB}_lines`),
    field: { label: 'Unit', type: 'text' },
  });
}

test(
  'MADE-PLAN-1: what is half made, half taken, elsewhere or not to be seen',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-plan-edges',
      async ({ connection, pool }) => {
        const design = changed(finishing(), PLANNING_DAYS);
        const service = await partForRecordService(
          ...withBuyingList(design, undefined, 'plan'),
          'made-plan-edges',
          connection,
          pool,
        );
        try {
          const w = await finishSteps(service, pool);
          const p = buyingPages(service, pool, 'plan');
          const m = madeSteps(service);
          /** Needed, on hand, promised, on the way, on drafts, missing. */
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
          const job = async (
            name: string,
            makes: string,
            count: string,
            parts: readonly (readonly [string, string, string?])[],
          ) => {
            const { recordId } = await w.world.create(
              JOB,
              { name, how_many: count },
              { location: w.main, makes },
            );
            for (const [k, [product, needed, unit]] of parts.entries())
              await w.world.create(
                `${JOB}_lines`,
                {
                  line_number: String(k + 1),
                  description: 'Part',
                  needed,
                  ...(unit && { unit }),
                },
                { parent: recordId, product },
              );
            await w.move(JOB, recordId, 'open');
            return recordId;
          };
          const frame = await w.item('FRAME', { lead_time_days: '5' });
          const sub = await w.item('SUB', { lead_time_days: '2' });
          const tube = await w.item('TUBE', { lead_time_days: '10' });
          const bolt = await w.item('BOLT');
          // A frame: 2 subs, and a set of bolts built inside: 6 bolts make 3.
          const set = await m.partsList('Set of bolts', null, [[bolt, '6']], {
            makes: '3',
          });
          const list = await m.partsList('Frame list', frame, [[sub, '2']], {
            usual_one: true,
          });
          await w.world.create(
            `${LIST}_lines`,
            { line_number: '2', qty: '1' },
            { parent: list, sub_list: set },
          );
          await m.partsList('Sub list', sub, [[tube, '3']], {
            usual_one: true,
          });
          await w.shelf([
            [sub, '1', '4'],
            [tube, '20', '1'],
            [bolt, '100', '0.1'],
          ]);
          await m.sale('Sale 1', [[frame, '4']], companyDay(60));

          await t.test('each level takes off its own stock first', async () => {
            const page = await p.open();
            assert.deepEqual(figures(page, 'FRAME'), [
              '0',
              '0',
              '4',
              '0',
              '0',
              '4',
            ]);
            // 4 x 2 - 1.
            assert.deepEqual(figures(page, 'SUB'), [
              '8',
              '1',
              '0',
              '0',
              '0',
              '7',
            ]);
            // 7 x 3 - 20.
            assert.deepEqual(figures(page, 'TUBE'), [
              '21',
              '20',
              '0',
              '0',
              '0',
              '1',
            ]);
            // 4 frames, 6 bolts for 3 sets: 2 each.
            assert.deepEqual(figures(page, 'BOLT'), [
              '8',
              '100',
              '0',
              '0',
              '0',
              '0',
            ]);
            assert.equal(
              p.row(page, 'SUB')['Order or start by'],
              companyDay(53),
            );
            assert.equal(
              p.row(page, 'TUBE')['Order or start by'],
              companyDay(43),
            );
          });

          await t.test(
            'what is finished stands in stock and is not still to come',
            async () => {
              const making = await job('Job 1', frame, '4', [
                [sub, '1'],
                [bolt, '8'],
              ]);
              await w.take(making);
              const taken = await p.open();
              assert.deepEqual(figures(taken, 'FRAME'), [
                '0',
                '0',
                '4',
                '4',
                '0',
                '0',
              ]);
              // Its parts are out, so nothing of them is promised any more.
              assert.deepEqual(figures(taken, 'BOLT').slice(2), [
                '0',
                '0',
                '0',
                '0',
              ]);
              await w.putIn(await w.finished(making, frame, '1'));
              const half = await p.open();
              assert.deepEqual(
                figures(half, 'FRAME'),
                ['0', '1', '4', '3', '0', '0'],
                'a finished frame is counted in stock and as still to come',
              );
              await w.move(JOB, making, 'close');
              assert.deepEqual(figures(await p.open(), 'FRAME'), [
                '0',
                '1',
                '4',
                '0',
                '0',
                '3',
              ]);
            },
          );

          await t.test(
            'two default lists of one item: named, not proposed',
            async () => {
              const second = await m.partsList(
                'Frame list B',
                frame,
                [[tube, '1']],
                {
                  usual_one: true,
                },
              );
              const page = await p.open();
              assert.match(
                page.text,
                /Sample FRAME has more than one parts list: “Frame list”, “Frame list B”/u,
              );
              assert.equal(p.box(page, frame), false);
              const refused = await p.press({ [`tick_${frame}`]: '1' });
              assert.equal(refused.status, 422, refused.text.slice(-600));
              assert.match(refused.text, /more than one parts list/u);
              const lines = await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${w.table(entity(`${LIST}_lines`)).name}
                WHERE ${w.table(entity(`${LIST}_lines`)).link(relation(`${LIST}_lines_parent`))} = $1`,
                [second],
              );
              for (const [type, id] of [
                [`${LIST}_lines`, lines.rows[0]!.id],
                [LIST, second],
              ] as const)
                w.succeeded(
                  await w.world.invoke(`${type}_archive`, {
                    recordId: id,
                    expectedRevision: (await w.world.read(type, id)).revision,
                  }),
                );
            },
          );

          await t.test(
            'what another company makes covers nothing here',
            async () => {
              const elsewhere = randomUUID();
              w.succeeded(
                await w.world.invoke('legal_entity_create', {
                  recordId: elsewhere,
                  relations: {},
                  values: {
                    [`${ns}field.legal_entity_name`]: 'Second company',
                    [`${ns}field.legal_entity_code`]: 'SECOND',
                    [`${ns}field.legal_entity_is_default`]: false,
                    [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                  },
                }),
              );
              w.succeeded(
                await w.world.invoke(`${JOB}_create`, {
                  recordId: randomUUID(),
                  legalEntityId: elsewhere,
                  values: {
                    [field(`${JOB}_name`)]: 'Made elsewhere',
                    [field(`${JOB}_how_many`)]: '9',
                  },
                  relations: {
                    [relation(`${JOB}_location`)]: w.main,
                    [relation(`${JOB}_makes`)]: frame,
                  },
                }),
              );
              const page = await p.open();
              assert.deepEqual(
                figures(page, 'FRAME'),
                ['0', '1', '4', '0', '0', '3'],
                'another company’s draft covers this one’s need',
              );
              assert.doesNotMatch(page.text, /Made elsewhere/u);
            },
          );

          const right = async (local: string, on: boolean) => {
            const { rowCount } = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
                WHERE permission_id=$1 AND revoked_at IS ${on ? 'NOT NULL' : 'NULL'}`,
              [`${ns}permission.${local}`],
            );
            assert.ok(rowCount, `nobody holds ${local}`);
          };
          await t.test(
            'without one list, each in turn, no other plan',
            async () => {
              const { asked } = await oneListAway({
                admin: pool,
                gateway: service.runtime.queryGateway,
                run: (work) =>
                  service.runtime.entry.run(service.manager, (view) =>
                    work(view as never),
                  ),
                company: COMPANY,
              });
              assert.deepEqual(asked, ['northstar.buying:source.made_plan']);
            },
          );
          await t.test(
            'one kind of record not to be read: no plan, and it says so',
            async () => {
              await right(`${LIST}_read`, false);
              const page = await p.open();
              await right(`${LIST}_read`, true);
              assert.equal(page.status, 422);
              assert.match(page.text, /You may not open Plan for made parts/u);
              assert.doesNotMatch(page.text, /Sample/u);
            },
          );

          await t.test(
            'who may only read sees no tick for what they may not make',
            async () => {
              // 4 frames now, 8 subs, 24 tubes and 20 on hand: 4 to buy.
              await m.sale('Sale 2', [[frame, '1']], companyDay(60));
              const open = await p.open();
              assert.equal(figures(open, 'TUBE')[5], '4');
              await right(`${JOB}_create`, false);
              const page = await p.open();
              const forced = await p.ask(open, [frame]);
              await right(`${JOB}_create`, true);
              // It is read, and only what may be made has a box.
              assert.equal(figures(page, 'FRAME')[5], '4');
              assert.equal(p.box(page, frame), false);
              assert.equal(p.box(page, tube), true);
              assert.equal(forced.status, 422);
              assert.match(
                forced.text,
                /None of the rows you ticked can be opened now/u,
              );
            },
          );

          await t.test(
            'all or none: a refused job leaves no order behind',
            async () => {
              const page = await p.open();
              const asked = await p.ask(page, [frame, tube]);
              const typed = {
                madeAt: w.main,
                place: w.main,
                [`supplier_${tube}`]: w.supplier,
                [`currency_${tube}`]: 'CAD',
                [`price_${tube}`]: '1',
              };
              const before = await p.count();
              const jobs = await m.jobs(pool);
              // The orders are written first; the number of the job is none a
              // job may have, which only writing it tells.
              const refused = await p.read(asked, {
                ...typed,
                [`quantity_${frame}`]: '99999999999999999999',
              });
              assert.equal(refused.status, 422, refused.text.slice(-600));
              assert.equal(
                await p.count(),
                before,
                'a press that failed part way left an order behind',
              );
              assert.deepEqual(await m.jobs(pool), jobs);
              const review = await p.read(asked, typed);
              assert.equal(review.status, 200, review.text.slice(-600));
              const made = await p.confirm(review);
              assert.match(made.text, /Done: 2 rows/u);
            },
          );

          await t.test(
            'a field called Unit that the design gives no meaning changes nothing',
            async () => {
              const clamp = await w.item('CLAMP');
              const clip = await w.item('CLIP');
              const making = await job('Job in boxes', clamp, '1', [
                [clip, '2', 'BOX'],
              ]);
              const page = await p.open();
              assert.doesNotMatch(
                page.text,
                /BOX on Job in boxes cannot be counted/u,
                'the field is read as the unit of the line',
              );
              assert.deepEqual(figures(page, 'CLIP'), [
                '0',
                '0',
                '2',
                '0',
                '0',
                '2',
              ]);
              // Taking it takes two as well.
              await w.shelf([[clip, '2', '1']]);
              await w.take(making);
              const { rows } = await pool.query<{ taken: string }>(
                `SELECT trim_scale(-sum(quantity_delta))::text AS taken FROM platform.inventory_movement_facts WHERE item_id = $1 AND effect = 'issue'`,
                [clip],
              );
              assert.deepEqual(rows, [{ taken: '2' }]);
            },
          );
        } finally {
          await service.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

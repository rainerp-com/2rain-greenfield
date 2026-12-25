// postgres-suite: postgres-489 (estimate 300 s)
/**
 * MADE-PLAN-1, part 2, on PostgreSQL: a job keeps what its parts were planned
 * to cost when it is opened, and its page shows that beside what it cost. By
 * hand: 12 of P at 2.00 and 4 of Q at 5.00 are 44.00. Then 12 of P (24.00) and
 * 4 of Q at 5.5625 (22.25) are taken and 10.00 is billed from outside: 56.25,
 * which is 12.25 more, before and after the frame it makes went into stock.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CostPlanStanding } from '../../packages/canonical-model/src/cost-plan.js';
import { finishDesign, finishSteps, IDS } from '../helpers/finish-world.js';
import { KEEPING } from '../helpers/made-plan.js';
import { changed, field, JOB, ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { visibleText } from '../helpers/visible-text.js';

type Available = Extract<CostPlanStanding, { status: 'available' }>;

test(
  'MADE-PLAN-1: the plan of a job’s cost is kept when it opens and never moves',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'cost-plan',
      async ({ connection, pool }) => {
        const service = await partForRecordService(
          changed(finishDesign(), KEEPING),
          undefined,
          'cost-plan',
          connection,
          pool,
        );
        try {
          const w = await finishSteps(service, pool);
          const page = async (id: string, actor = 'manager') => {
            const url = new URL('/', service.origin);
            url.searchParams.set('surface', `${ns}surface.${JOB}_detail`);
            url.searchParams.set('record', id);
            url.searchParams.set(
              `${ns}parameter.${JOB}_get_legal_entity_scope`,
              String(w.scope[2]),
            );
            const response = await fetch(url, {
              headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            // A space between cells, as a person sees them apart.
            const html = (await response.text()).replaceAll('<', ' <');
            return visibleText(html).replace(/\s+/gu, ' ');
          };
          const standing = async (id: string) =>
            (await w.world.read(JOB, id)).costPlan as Available;
          const p = await w.item('P', { standard_cost_cad: '2' });
          const q = await w.item('Q');
          await w.shelf([
            [p, '20', '2'],
            [q, '10', '5'],
          ]);
          const frame = await w.item('FRAME');
          const draft = await w.job('Job 0', [[p, '1']], true);
          assert.equal((await standing(draft.recordId)).plan, null);
          const { recordId: id, lines } = await w.making('Job 1', frame, '1', [
            [p, '12'],
            [q, '4'],
          ]);
          const { plan } = await standing(id);
          assert.deepEqual(
            plan!.lines
              .map((l) => [l.item, l.quantity, l.minor, l.from])
              .sort((a, b) => Number(b[1]) - Number(a[1])),
            [
              [p, '12', '2400', 'standard'],
              [q, '4', '2000', 'average'],
            ],
          );

          await t.test(
            'nothing that changes later moves the plan',
            async () => {
              const item = await w.world.read('item', p);
              await w.world.invoke('item_update', {
                recordId: p,
                expectedRevision: item.revision,
                patch: { [field('item_standard_cost_cad')]: '3' },
              });
              // The lines of an open job are fixed, so they cannot move it either.
              await assert.rejects(
                w.setNeeded(lines[0]!, '13'),
                /precondition/u,
              );
              assert.deepEqual((await standing(id)).plan, plan);
            },
          );

          await t.test(
            'what it cost stands beside it, with the difference',
            async () => {
              // Six more Q at 6.50: the ten and six are 5.5625 each on average.
              await w.shelf([[q, '6', '6.5']]);
              await w.take(id);
              await w.outside(id, '10');
              const { parts, plan: still } = await standing(id);
              assert.deepEqual(still, plan);
              const of = (item: string) => parts.find((x) => x.item === item)!;
              assert.deepEqual(
                [of(p).quantity, of(p).minor, of(q).quantity, of(q).minor],
                ['12', '2400', '4', '2225'],
              );
              const text = await page(id);
              assert.match(
                text,
                /Q · Sample Q 4 CAD 20\.00 4 CAD 22\.25 CAD 2\.25 more/u,
              );
              assert.match(
                text,
                /Total CAD CAD 44\.00 CAD 56\.25 CAD 12\.25 more/u,
              );
              assert.match(text, /Hours and overhead are in neither figure/u);
            },
          );

          await t.test(
            'goods put into stock keep what they cost here',
            async () => {
              const read = async () => {
                const { names, ...figures } = await standing(id);
                assert.ok(names[p]);
                return figures;
              };
              const before = await read();
              await w.putIn(await w.pressFinish(id));
              assert.ok(IDS.finish);
              assert.deepEqual(await read(), before);
            },
          );

          await t.test(
            'who may not see costs reads neither figure',
            async () => {
              const taken = await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                WHERE permission_id = $1 AND revoked_at IS NULL`,
                [`${ns}permission.vendor_bill_read`],
              );
              assert.ok(taken.rowCount);
              try {
                assert.deepEqual(await standing(id), { status: 'withheld' });
                const text = await page(id);
                assert.match(
                  text,
                  /What it was planned to cost and what it cost is not shown to you/u,
                );
                assert.doesNotMatch(text, /44\.00|56\.25/u);
              } finally {
                await pool.query(
                  'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
                  [`${ns}permission.vendor_bill_read`],
                );
              }
            },
          );

          await t.test(
            'an item nobody knows a cost of makes no total',
            async () => {
              const r = await w.item('R');
              const other = await w.job('Job 2', [[r, '1']]);
              const [line] = (await standing(other.recordId)).plan!.lines;
              assert.deepEqual(line, { item: r, quantity: '1' });
              assert.match(
                await page(other.recordId),
                /No cost was known then for R · Sample R, so the plan has no total/u,
              );
            },
          );

          await t.test(
            'taken off, nothing is shown and the kept plan stays stored',
            async () => {
              await service.publish({
                kind: KEEPING.kind,
                entity: KEEPING.entity,
                keeping: 'no',
              });
              assert.equal(await standing(id), undefined);
              assert.doesNotMatch(await page(id), /Planned and actual cost/u);
              const { rows } = await pool.query<{ lines: unknown }>(
                'SELECT lines FROM platform.cost_plans WHERE record_id = $1',
                [id],
              );
              assert.deepEqual(rows, [{ lines: plan!.lines }]);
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

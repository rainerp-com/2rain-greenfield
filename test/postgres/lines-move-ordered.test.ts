// postgres-suite: postgres-681 (estimate 310 s)
/**
 * LINES-MOVE-1 on PostgreSQL: what was ordered for a line goes with it, until
 * a bill names both the order and the record it was for. Each time the cost of
 * both jobs together is the same before and after.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import { moveChange } from '../helpers/lines-move-change.js';
import { linesMover } from '../helpers/lines-mover.js';
import {
  countsForJobs,
  JOB,
  orderedCostBase,
} from '../helpers/ordered-cost-designs.js';
import { entity, relation } from '../helpers/part-for-record-designs.js';
import {
  OUTSIDE,
  partForRecordBooks,
} from '../helpers/part-for-record-books.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('what was ordered for a line', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'lines-move-ordered',
    async ({ connection, pool }) => {
      const base = orderedCostBase();
      const w = await partForRecordService(
        base,
        {
          kind: 'changeSet',
          patches: [
            countsForJobs,
            moveChange(base, entity(JOB), relation(`${JOB}_lines_parent`)),
          ],
        },
        'lines-move-ordered',
        connection,
        pool,
      );
      try {
        const { drafted, ledger } = await partForRecordBooks(w, pool);
        const { move, review } = linesMover(
          w.runtime,
          `${NS}:operation.${JOB}_move_jobs_lines_generate`,
          async (id) => (await w.world.read(JOB, id)).revision,
        );
        const service = (sku: string) =>
          w.item(sku, {
            inventory_policy: `${NS}:option.item_inventory_policy_non_stocked`,
          });
        /** Posted, ordered, together, as the page of the job says them. */
        const figures = async (recordId: string) => {
          const url = new URL('/', w.origin);
          url.searchParams.set('surface', `${NS}:surface.${JOB}_detail`);
          url.searchParams.set('record', recordId);
          url.searchParams.set(
            `${NS}:parameter.${JOB}_get_legal_entity_scope`,
            COMPANY,
          );
          const html = await (
            await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            })
          ).text();
          const at = html.indexOf('data-record-ordered=');
          return at < 0
            ? null
            : (/CAD (\S+) (\S+) (\S+)/u
                .exec(
                  html
                    .slice(at, html.indexOf('</div>', at))
                    .replace(/<[^>]+>/gu, ' ')
                    .replace(/\s+/gu, ' '),
                )
                ?.slice(1) ?? null);
        };
        /** Two draft jobs; the first has a line that something is ordered for. */
        const two = async (item: string, name: string, rate: string) => {
          const one = await w.job(`${name}-1`, [[item, '1']], true);
          const other = await w.job(`${name}-2`, [], true);
          const order = await w.order(`Order ${name}`, [
            { item, quantity: '1', rate, for: one.lines[0]! },
          ]);
          return { one, other, orderLine: order.lines[0]! };
        };

        await t.test('ordered and not billed: 125.00 goes along', async () => {
          const { one, other } = await two(await service('GRIND'), 'G', '125');
          assert.deepEqual(await figures(one.recordId), [
            '0.00',
            '125.00',
            '125.00',
          ]);
          const choice = { lines: [one.lines[0]!], into: other.recordId };
          const shown = await review(one.recordId, choice);
          assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
          assert.equal(shown.rows[0]![1], 'what is ordered for it');
          const books = await ledger();
          assert.equal(
            await move(one.recordId, choice),
            'Moved: 1 line to G-2.',
          );
          assert.equal(await figures(one.recordId), null);
          assert.deepEqual(await figures(other.recordId), [
            '0.00',
            '125.00',
            '125.00',
          ]);
          assert.deepEqual(await ledger(), books);
        });
        await t.test(
          'billed with this job as its cost: the line stays, 125.00 on one job',
          async () => {
            const { one, other, orderLine } = await two(
              await service('WELD'),
              'W',
              '125',
            );
            const bill = await drafted(
              OUTSIDE,
              { item: 'Work' },
              { job: one.recordId, ordered_as: orderLine },
              '65',
            );
            await w.posted(`${NS}:operation.${OUTSIDE}_action_issue`, bill);
            const before = await figures(one.recordId);
            assert.deepEqual(before, ['65.00', '60.00', '125.00']);
            const says = await move(one.recordId, {
              lines: [one.lines[0]!],
              into: other.recordId,
            });
            assert.match(
              says,
              /a bill for what was ordered for it names this record as its cost\. Nothing was moved\./u,
              'a line went away from the bill of what was ordered for it',
            );
            assert.deepEqual(await figures(one.recordId), before);
            assert.equal(await figures(other.recordId), null);
          },
        );
        await t.test(
          'a pump of 32.00 on a draft of a bill: stays',
          async () => {
            const { one, other, orderLine } = await two(
              await w.item('PUMP'),
              'P',
              '32',
            );
            await drafted(
              OUTSIDE,
              { item: 'Pump' },
              { job: one.recordId, ordered_as: orderLine },
              '32',
            );
            assert.match(
              await move(one.recordId, {
                lines: [one.lines[0]!],
                into: other.recordId,
              }),
              /a bill for what was ordered for it names this record as its cost/u,
              'a line went away from the draft bill of its pump',
            );
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);

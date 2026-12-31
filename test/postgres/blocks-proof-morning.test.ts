// postgres-suite: postgres-987 (estimate 120 s)
/**
 * BLOCKS-PROOF-1 (f) on PostgreSQL: what is due opens its visit by itself each
 * morning, once. The company is made of blocks alone and one workflow of its
 * own; only the hands of the clock are moved here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MORNING_DESIGN,
  opensVisits,
} from '../helpers/blocks-proof-morning.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { clockDesk } from '../helpers/workflow-clock-desk.js';
import { field, relation } from '../helpers/workflow-flow-world.js';

const before = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);

test(
  '(f) what is due opens its visit each morning, once',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'blocks-proof-morning',
      async ({ connection, pool }) => {
        const desk = await clockDesk(
          connection,
          pool,
          'blocks-proof-morning',
          MORNING_DESIGN,
          ['lift', 'visit'],
        );
        try {
          // CANNOT BE SET UP: one run a morning that opens a visit for each lift.
          await assert.rejects(
            desk.automate(opensVisits(null)),
            /This workflow starts by the clock and no record begins it, so what it makes by itself, after a yes or without one, cannot be linked to a record\. Let it start once for each record of a view/u,
          );
          await desk.automate(opensVisits());
          const ada = await desk.approver();
          const clock = await desk.set(ada, 'opens-visits');
          const today = await desk.today();
          const lift = async (name: string, every: string, last: string) =>
            (
              await desk.world.create('custom_lift', {
                name,
                every_days: every,
                last_visit: last,
              })
            ).recordId;
          /** What a morning opened: the lifts, by name. */
          const visits = async () =>
            (
              await desk.world.list('northstar.app:query.custom_visit_list')
            ).map(({ recordId, revision, values }) => ({
              recordId,
              revision,
              name: String(values[field('visit_name')]),
              lift: String(values[relation('visit_lift')]),
            }));
          let morning = 0;
          const next = async () => {
            const known = new Set((await visits()).map((one) => one.recordId));
            morning += 1;
            await desk.due(clock, `2026-06-0${String(morning)}`);
            // Two hosts look at one moment.
            await Promise.all([desk.look(), desk.look()]);
            await desk.look();
            await desk.work();
            const runs = await desk.clockRuns(clock);
            assert.deepEqual(
              runs.filter(({ status }) => status !== 'COMPLETED'),
              [],
            );
            assert.equal(
              runs.length,
              3 * morning,
              'one run a morning for each lift',
            );
            return (await visits())
              .filter((one) => !known.has(one.recordId))
              .map(({ name }) => name)
              .sort();
          };

          // 90 days: last visited 91 days ago, exactly 90, and 89.
          await lift('Mill Lane 2', '90', before(today, 91));
          await lift('Quay 7', '90', before(today, 90));
          const tomorrow = await lift('Tower', '90', before(today, 89));
          assert.deepEqual(await next(), ['Mill Lane 2', 'Quay 7']);
          // The next morning both are still open: nothing is opened twice.
          assert.deepEqual(await next(), []);
          // Mill Lane is done today: due again in 90 days. Quay's visit is
          // written down as done 90 days ago: due again, and opened again.
          for (const [name, day] of [
            ['Mill Lane 2', today],
            ['Quay 7', before(today, 90)],
          ] as const) {
            const one = (await visits()).find((visit) => visit.name === name)!;
            await desk.world.invoke('custom_visit_update', {
              recordId: one.recordId,
              expectedRevision: one.revision,
              patch: { [field('visit_done_on')]: day },
            });
            await desk.world.invoke('custom_visit_action_finish', {
              recordId: one.recordId,
              expectedRevision: one.revision + 1,
            });
          }
          assert.deepEqual(await next(), ['Quay 7']);
          assert.deepEqual(await next(), []);
          assert.ok(
            (await visits()).every((one) => one.lift !== tomorrow),
            'a lift that is due tomorrow has no visit',
          );
          assert.equal((await visits()).length, 3);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

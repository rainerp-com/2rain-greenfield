// postgres-suite: postgres-842 (estimate 480 s)
/**
 * BATCH-284 on PostgreSQL: a workflow that reads a company's own query is told
 * of to nobody who may not read everything under it, also what only NAMES a row
 * (customers that every company shares); and one that reads a source which grows
 * by itself refuses no change: it rests, does nothing, and goes on again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { OPEN_DOCUMENTS_SOURCE } from '../../packages/canonical-model/src/index.js';
import { supplierTypes } from '../helpers/monthly-books-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CALLS,
  callThem,
  WHO_OWES_SOURCE,
  whoOwes,
} from '../helpers/who-owes-fixture.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { entity, field, state } from '../helpers/workflow-flow-world.js';

const DUE = 'northstar.steps:source.due';
const BILLS = ['office_bill', 'office_payment'];
const CALLER = [
  ['quillon', 'read'],
  ['quillon', 'update'],
  ...BILLS.map((type) => [type, 'read'] as const),
] as const;
const deskRole = {
  kind: 'saveStaffRole',
  role: {
    roleKey: 'desk',
    label: 'Desk',
    applicationPermissions: ['outing', 'quillon'].flatMap((type) => [
      `northstar.app:permission.custom_${type}_read`,
      `northstar.app:permission.custom_${type}_update`,
    ]),
  },
};
const hideHours = {
  kind: 'declareRoleReads',
  roleKey: 'desk',
  entity: entity('outing'),
  hiddenFields: [field('outing_hours_used')],
};

test(
  'who may not read all that stands under it is not told; a workflow rests and stops no change',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-query-told',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'told',
          ['zibbet', 'quillon', 'probe', 'outing', 'party', ...BILLS],
          [supplierTypes(), deskRole, hideHours],
        );
        const query = { kind: 'saveLogicBlock', block: whoOwes() };
        const make = async (name: string) =>
          (await desk.world.create('custom_quillon', { name })).recordId;
        const told = async (
          who: Awaited<ReturnType<typeof desk.person>>,
          record: string,
        ) =>
          who(
            async (answers, view) =>
              (await answers.open(view, { record })).rows,
          );
        const manager: Awaited<ReturnType<typeof desk.person>> = (act) =>
          desk.as('manager', act);
        /** The words of the runs on a record, at every door that tells them:
         * its list of runs, and what was proposed by itself. */
        const words = async (
          who: Awaited<ReturnType<typeof desk.person>>,
          record: string,
          workflowId: string,
        ) =>
          who(async (answers, view) => {
            const { runs } = await answers.runs(view, { record });
            const run = runs.find((one) => one.workflowId === workflowId);
            const step = run?.steps.find(({ kind }) => kind === 'propose');
            const alone =
              step?.about &&
              (
                await pool.query<{ id: string }>(
                  'SELECT proposal_id AS id FROM platform.workflow_proposals WHERE run_id=$1',
                  [run!.runId],
                )
              ).rows[0];
            return {
              listed: run !== undefined,
              says: step?.says ?? null,
              alone: alone
                ? ((await answers.told(view, alone.id))?.shown.says ?? null)
                : null,
            };
          });
        const WHOLE = { listed: true, says: CALLS, alone: CALLS };
        const NO_WORDS = { listed: true, says: null, alone: null };
        const proposed = async (record: string) => {
          const { rows } = await pool.query<{ id: string; digest: string }>(
            `SELECT proposal_id AS id, plan_digest AS digest FROM platform.workflow_proposals
              WHERE tenant_id=$1 AND record_id=$2 AND status='open' ORDER BY workflow_id`,
            [desk.tenantId, record],
          );
          return rows;
        };
        try {
          await desk.publish(query);

          await t.test(
            'without the customers: not told and no yes, by the query as by the engine itself',
            async () => {
              await desk.automate(callThem('call-by-query', WHO_OWES_SOURCE), [
                query,
              ]);
              await desk.automate(
                callThem('call-by-engine', OPEN_DOCUMENTS_SOURCE),
                [query],
              );
              const quillon = await make('Call them');
              await desk.work();
              const open = await proposed(quillon);
              assert.equal(open.length, 2);
              const without = await desk.person('caller', CALLER);
              const whole = await desk.person('caller-too', [
                ...CALLER,
                ['party', 'read'],
              ]);
              assert.equal((await told(whole, quillon)).length, 2);
              assert.doesNotMatch(
                JSON.stringify(await told(without, quillon)),
                new RegExp(CALLS, 'u'),
              );
              for (const { id, digest } of open) {
                const yes = await without((answers, view) =>
                  answers.yes(view, id, digest),
                );
                assert.notEqual(
                  (yes as { status?: string } | null)?.status,
                  'answered',
                  JSON.stringify(yes),
                );
              }
              assert.equal((await proposed(quillon)).length, 2);
              const [one] = open;
              const review = await whole((answers, view) =>
                answers.read(view, one!.id),
              );
              assert.match(JSON.stringify(review), new RegExp(CALLS, 'u'));
            },
          );

          await t.test(
            'the query is saved again without the customers: what was said of them before stays untold, and the owner still reads it',
            async () => {
              const quillon = await make('Said before');
              await desk.work();
              const without = await desk.person('reader', CALLER);
              const whole = await desk.person('reader-too', [
                ...CALLER,
                ['party', 'read'],
              ]);
              const by = (who: typeof without) =>
                words(who, quillon, 'call-by-query');
              assert.deepEqual(await by(without), NO_WORDS);
              assert.deepEqual(await by(whole), WHOLE);
              await desk.publish({
                kind: 'saveLogicBlock',
                block: whoOwes(true),
              });
              assert.deepEqual(await by(without), NO_WORDS);
              assert.deepEqual(await by(whole), WHOLE);
              assert.deepEqual(await by(manager), WHOLE);
              // What it says from now on rests on quillons alone.
              const later = await make('Said after');
              await desk.work();
              assert.deepEqual(
                await words(without, later, 'call-by-query'),
                WHOLE,
              );
            },
          );

          await t.test(
            'outings get a day to be done by: that goes live, what reads the days rests and does nothing, and goes on when the role sees all',
            async () => {
              await desk.automate(callThem('call-by-day', DUE), [query]);
              const before = await make('Before');
              await desk.work();
              const mine = async (record: string) =>
                (await desk.runs(record, 'call-by-day')).map(
                  ({ status }) => status,
                );
              assert.deepEqual(await mine(before), ['WAITING']);
              await desk.publish({
                kind: 'declareStepDeadline',
                entity: entity('outing'),
                state: state('outing_out'),
                dayField: field('outing_back_on'),
              });
              const rests = async () => {
                const card = (await desk.service.workflows()).find(
                  ({ workflowId }) => workflowId === 'call-by-day',
                )!;
                return 'rests' in card ? card.rests : null;
              };
              assert.match(
                String(await rests()),
                /may tell “Hours used” of Outings?, which “Desk” does not see/u,
              );
              // What it proposed before cannot be answered, and its words are told only
              // to who may read all of it.
              await desk.work();
              const [old] = (
                await pool.query<{ id: string; digest: string }>(
                  `SELECT proposal_id AS id, plan_digest AS digest FROM platform.workflow_proposals
                    WHERE tenant_id=$1 AND record_id=$2 AND workflow_id='call-by-day'`,
                  [desk.tenantId, before],
                )
              ).rows;
              const yes = await manager((answers, view) =>
                answers.yes(view, old!.id, old!.digest),
              );
              assert.notEqual(
                (yes as { answer?: string } | null)?.answer,
                'done',
                JSON.stringify(yes),
              );
              const outings = await desk.person('outings', [
                ...CALLER,
                ['outing', 'read'],
              ]);
              const quillons = await desk.person('quillons', CALLER);
              // It had read quillons alone; today the days tell outings too.
              for (const [who, told] of [
                [quillons, NO_WORDS],
                [outings, WHOLE],
                [manager, WHOLE],
              ] as const)
                assert.deepEqual(await words(who, before, 'call-by-day'), told);
              const after = await make('After');
              await desk.work();
              assert.deepEqual(
                await mine(after),
                [],
                'it began although it rests',
              );
              assert.equal(
                (await proposed(after)).length,
                2,
                'the others go on',
              );
              // The role is given everything back.
              await desk.publish({ ...hideHours, hiddenFields: [] });
              assert.equal(await rests(), null);
              const again = await make('Again');
              await desk.work();
              assert.deepEqual(await mine(again), ['WAITING']);
              // The day comes off the outings: what was said while it stood
              // there stays untold to who may not read them.
              await desk.publish({
                kind: 'declareStepDeadline',
                entity: entity('outing'),
                state: state('outing_out'),
                remove: 'yes',
              });
              for (const [who, told] of [
                [quillons, NO_WORDS],
                [outings, WHOLE],
                [manager, WHOLE],
              ] as const)
                assert.deepEqual(await words(who, again, 'call-by-day'), told);
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-816 (estimate 400 s)
/**
 * BATCH-284 on PostgreSQL: after any change of the design the words of an older
 * run are still there for who may read what it read, a single record or a sum
 * too, and still kept from who may not.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { CALLS, callThem } from '../helpers/who-owes-fixture.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import {
  levyOver250,
  NEEDS_SERVICE,
  RAISE,
  SAYS,
  trade,
  yes,
} from '../helpers/workflow-flow-levy.js';
import { entity, field } from '../helpers/workflow-flow-world.js';

const ON_HAND = 'northstar.app:query.inventory_movement_on_hand';
const on = (local: string) => `northstar.app:parameter.on_hand_${local}`;
const SOMETHING = '00000000-0000-4000-8000-000000000077';
/** What the role may do; what is kept from it is said only later. */
const TOUCHES = ['outing', 'zibbet', 'levy', 'quillon'].flatMap((type) =>
  ['read', 'update', 'create'].map((action) => [type, action] as const),
);
const role = (roleKey: string, label: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: TOUCHES.map(
      ([type, action]) => `northstar.app:permission.custom_${type}_${action}`,
    ),
  },
});

test(
  'the words of an older run stay with who may read what it read',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-words-kept',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'words',
          [
            'zibbet',
            'outing',
            'levy',
            'quillon',
            'probe',
            'inventory_movement',
          ],
          [role('yard', 'Yard')],
        );
        const at = trade(desk);
        type Reader = Awaited<ReturnType<typeof desk.person>>;
        const owner: Reader = (act) => desk.as('manager', act);
        /** What is told of each act of the runs on a record. */
        const told = async (who: Reader, record: string) =>
          who(async (answers, view) =>
            (await answers.runs(view, { record })).runs.flatMap(({ steps }) =>
              steps
                .filter(({ kind }) => kind === 'propose')
                .map(({ id, says, note, made }) => ({
                  id,
                  says,
                  note,
                  made: made !== null,
                })),
            ),
          );
        const unrelated = (label: string) =>
          desk.publish({
            kind: 'addField',
            entity: entity('probe'),
            field: { label, type: 'text' },
          });
        try {
          const yard = await desk.person('yard', TOUCHES, 'yard');
          await desk.automate(levyOver250());
          const { outing } = await at.back('Long one', '260');
          const open = await at.open(outing);
          const of = (act: string) =>
            open.find((one) => one.act === act)!.proposalId;
          const done = await yes(desk, of(RAISE));
          assert.equal(done?.status, 'answered', JSON.stringify(done));
          for (const one of (
            await pool.query<{ id: string }>(
              `SELECT proposal_id AS id FROM platform.workflow_proposals WHERE tenant_id=$1 AND act=$2 AND status='open'`,
              [desk.tenantId, NEEDS_SERVICE],
            )
          ).rows)
            await owner((answers, view) =>
              answers.no(view, one.id, 'Goodwill'),
            );
          await desk.work();
          const WHOLE = [
            { id: NEEDS_SERVICE, says: SAYS, note: 'Goodwill', made: false },
            { id: RAISE, says: SAYS, note: null, made: true },
          ];
          const NOTHING = WHOLE.map(({ id }) => ({
            id,
            says: null,
            note: null,
            made: false,
          }));

          await t.test(
            'it read one record: after a change elsewhere the owner reads the words, the reason and what was made',
            async () => {
              for (const who of [owner, yard])
                assert.deepEqual(await told(who, outing), WHOLE);
              await unrelated('Colour');
              for (const who of [owner, yard])
                assert.deepEqual(await told(who, outing), WHOLE);
            },
          );

          await t.test(
            'a field it had read is kept from a role now: it is told nothing of it, and the owner still all',
            async () => {
              // Beside the workflow that is refused, so it is taken off first.
              await desk.publish({
                kind: 'saveWorkflow',
                workflow: { workflowId: 'levy-over-250', takenOff: true },
              });
              await desk.publish({
                kind: 'declareRoleReads',
                roleKey: 'yard',
                entity: entity('outing'),
                hiddenFields: [field('outing_hours_used')],
              });
              assert.deepEqual(await told(yard, outing), NOTHING);
              assert.deepEqual(await told(owner, outing), WHOLE);
            },
          );

          await t.test(
            'it read a sum: who may not ask for the sum has no words, before and after a change',
            async () => {
              await desk.automate(
                callThem('call-by-sum', ON_HAND, {
                  [on('legal_entity_id')]: COMPANY,
                  [on('item_id')]: SOMETHING,
                  [on('location_id')]: SOMETHING,
                  [on('at_time')]: '2026-12-01T00:00:00.000Z',
                  [on('recorded_at_horizon')]: '2026-12-01T00:00:00.000Z',
                }),
              );
              const { recordId: quillon } = await desk.world.create(
                'custom_quillon',
                { name: 'Counted' },
              );
              await desk.work();
              const rights = [
                ['quillon', 'read'],
                ['quillon', 'update'],
              ] as const;
              const without = await desk.person('counts-not', rights);
              const counts = await desk.person('counts', [
                ...rights,
                ['inventory_movement', 'read'],
              ]);
              const ask = async (who: Reader) =>
                (await told(who, quillon)).map(({ says }) => says);
              const all = async () => [
                await ask(owner),
                await ask(counts),
                await ask(without),
              ];
              assert.deepEqual(await all(), [[CALLS], [CALLS], [null]]);
              await unrelated('Shade');
              assert.deepEqual(await all(), [[CALLS], [CALLS], [null]]);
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

// postgres-suite: postgres-456 (estimate 320 s)
/**
 * TAKEN-LINE-1, review round 1 (B1), on PostgreSQL: a repair order holds at
 * Submit and is started after an approval. The approval is declined, which lets
 * everything go; somebody then saves one line. That line must not be held for
 * alone: the approved Start would see a hold and hold nothing for the others.
 * Worked out by hand: 2 straps and 3 bolts, held 2 and 3, declined 0 and 0,
 * saved 0 and 0, started 2 and 3. And where nothing can be ordered for a
 * record, its page says which line is held for only in part.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent, op } from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  entity,
  JOB,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const HOST = ent('repair_order');
const move = (local: string) => op(`repair_order_action_${local}`);
const RESERVATION = `${NS}:entity.reservation`;
const rf = (name: string) => `${NS}:field.reservation_${name}`;
const START = move('start');

test(
  'TAKEN-LINE-1: a save after a declined approval',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'taken-line-declined',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'taken-line-declined',
          {
            before: [
              {
                kind: 'extendLifecycle',
                entity: HOST,
                states: [{ label: 'Requested', role: 'inProgress' }],
                transitions: [
                  { label: 'Submit', from: 'Open', to: 'Requested' },
                  { label: 'Start', from: 'Requested', to: 'Parts used' },
                ],
              },
              // A line's own step, which changes no quantity.
              {
                kind: 'declareLifecycle',
                entity: ent('repair_order_lines'),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Seen' }],
                transitions: [{ label: 'Check', from: 'Open', to: 'Seen' }],
              },
              ...['Parts used', 'Start'].map((action) => ({
                kind: 'requireApproval',
                entity: HOST,
                action,
              })),
            ],
            hold: {
              on: [move('parts_used'), move('submit')],
              releaseOn: [move('cancel'), move('invoice'), move('reopen')],
            },
            member: {
              take: {
                when: 'button',
                inStates: ['parts_used', 'done'].map(
                  (one) => `${NS}:state.custom_repair_order_${one}`,
                ),
              },
              beforeApproval: { hold: [move('submit')] },
            },
          } as never,
        );
        const reads = new pg.Pool({
          ...connection,
          max: 4,
          user: 'north_star_runtime',
        });
        try {
          const [tenantId, environmentId, managerId] =
            await w.app.runtime.entry.run(MANAGER, async (v) => [
              v.tenantId,
              v.environmentId,
              v.principalId,
            ]);
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId: tenantId!,
              environmentId: environmentId!,
              principalId,
            })).enter({});
          // Another person who may decide on Start in this company.
          const [other, role] = [randomUUID(), randomUUID()];
          for (const [sql, values] of [
            [
              'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)',
              [role, 'decides-start'],
            ],
            [
              'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)',
              [
                role,
                `${NS}:permission.custom_repair_order_approve_start`,
                HOST,
              ],
            ],
            [
              'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)',
              [randomUUID(), other, role, COMPANY],
            ],
          ] as const)
            await pool.query(sql, [tenantId, environmentId, ...values]);
          const approvals = new PostgresMoveApprovalService(reads);
          const decided = async (
            recordId: string,
            decision: 'APPROVED' | 'DECLINED',
          ) => {
            const revision = (
              await w.world.read('custom_repair_order', recordId)
            ).revision;
            const approvalId = await w.app.runtime.entry.run(
              MANAGER,
              async (v) =>
                approvals.request(v, await contextFor(managerId!), {
                  operationId: START,
                  recordId,
                  expectedRevision: revision,
                }),
            );
            assert.equal(
              await w.app.runtime.entry.run(MANAGER, async (v) =>
                approvals.decide(v, await contextFor(other), {
                  operationId: START,
                  recordId,
                  approvalId,
                  decision,
                }),
              ),
              'decided',
            );
          };
          const act = async (recordId: string, local: string) =>
            w.succeeded(
              await w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: (
                  await w.world.read('custom_repair_order', recordId)
                ).revision,
              }),
            );
          const heldFor = async (lines: readonly string[]) =>
            Promise.all(
              lines.map(async (line) => {
                const { rows } = await pool.query<{ n: string }>(
                  `SELECT trim_scale(coalesce(sum(${w.column(RESERVATION, rf('quantity'))}), 0))::text AS n
                     FROM ${w.table(RESERVATION)}
                    WHERE ${w.column(RESERVATION, rf('held_for_line'))} = $1
                      AND ${w.column(RESERVATION, rf('state'))} = $2`,
                  [line, `${NS}:option.reservation_state_active`],
                );
                return rows[0]!.n;
              }),
            );
          const check = async (line: string) =>
            w.succeeded(
              await w.world.invoke('custom_repair_order_lines_action_check', {
                recordId: line,
                expectedRevision: (
                  await w.world.read('custom_repair_order_lines', line)
                ).revision,
              }),
            );

          await t.test(
            'a line touched after a declined approval does not keep the approved move from holding for the others',
            async () => {
              const strap = await w.stockItem('STRAP', '2');
              const bolt = await w.stockItem('BOLT', '3');
              const job = await w.order('JOB-1', [
                { description: 'Straps', qty: '2', item: strap },
                { description: 'Bolts', qty: '3', item: bolt },
              ]);
              await act(job.recordId, 'submit');
              assert.deepEqual(await heldFor(job.lineIds), ['2', '3']);
              await decided(job.recordId, 'DECLINED');
              assert.deepEqual(await heldFor(job.lineIds), ['0', '0']);
              await check(job.lineIds[0]!);
              const between = await heldFor(job.lineIds);
              await decided(job.recordId, 'APPROVED');
              await act(job.recordId, 'start');
              assert.deepEqual(
                [between, await heldFor(job.lineIds)],
                [
                  ['0', '0'],
                  ['2', '3'],
                ],
                'the approved move does not hold for every line',
              );
            },
          );
        } finally {
          await reads.end();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'TAKEN-LINE-1: a line held for only in part says so where nothing can be ordered',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'taken-line-in-part',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withoutOrderingFor(true),
          {
            kind: 'extendLifecycle',
            entity: entity(JOB),
            states: [],
            transitions: [],
            editableIn: ['Open'],
          },
          'taken-line-in-part',
          connection,
          pool,
        );
        try {
          const seal = await w.item('SEAL');
          const o = await w.order('Shelf', [{ item: seal, quantity: '2' }]);
          await w.receive(
            await w.arrival('Truck', o.recordId, [
              { item: seal, quantity: '2', origin: o.lines[0]!, cost: '2' },
            ]),
          );
          const job = await w.job('In part', []);
          const page = async () =>
            (
              await fetch(
                `${w.origin}/?${new URLSearchParams({
                  surface: `${NS}:surface.${JOB}_detail`,
                  record: job.recordId,
                  [`${NS}:parameter.${JOB}_get_legal_entity_scope`]: COMPANY,
                }).toString()}`,
                w.manager,
              )
            ).text();
          assert.doesNotMatch(await page(), /data-held-in-part/u);
          const { recordId: line } = await w.world.create(
            `${JOB}_lines`,
            { line_number: '1', description: 'Seals', needed: '5' },
            { parent: job.recordId, product: seal },
          );
          assert.equal(await w.heldFor(line), 2);
          assert.match(
            await page(),
            /data-held-in-part><h2>Held for this record<\/h2><p>Line 1 · Sample SEAL still needs 5 EA: only 2 EA is held for this record\.<\/p>/u,
            'a part that is held only in part is not said',
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

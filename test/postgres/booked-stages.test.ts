// postgres-suite: postgres-252 (estimate 120 s)
/**
 * BOOKED-STAGES-1 on PostgreSQL: one design made through Customize (a record
 * with a customer, a period, amounts, stages with an approval, and a booking
 * that moves stock), then one record through its whole life. A Quote cannot
 * be held or contracted; Approve waits for somebody else's decision; the unit
 * is held, handed over and taken back only while Contracted, its stock moves
 * with it; the fields stay as they were approved; and the record is not closed or cancelled while a booking is live.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/index.js';
import { draftBookedRecord } from '../../packages/customization/src/index.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  COMPANY,
  NS,
  seededId,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { NAMES } from '../agent/arrange.js';
import { unitStockWorld, type Booking } from '../helpers/unit-stock-world.js';

const VISIT = 'custom_visit';
const APPROVE = `${NS}:operation.${VISIT}_action_approve`;

const outcome = async (run: () => Promise<unknown>) => {
  try {
    const r = (await run()) as { outcome?: string; error?: unknown };
    return r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r);
  } catch (error) {
    const e = error as { code?: string; message?: string; details?: unknown };
    return `${String(e.code)}: ${String(e.message)} ${JSON.stringify(e.details ?? null)}`;
  }
};

test('a booked record with stages is booked only once contracted, moves its stock, and is not closed while booked', async (t) => {
  await withAgentWorlds('booked-stages', async (worlds) => {
    const world = await worlds.fresh('booked-stages');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const opened = await openCustomizeService({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication: world.compiledApplication,
    });
    try {
      const { service } = opened;
      const design = await service.draft(
        draftBookedRecord(
          JSON.parse(
            readFileSync('apps/web/release/app.authored.json', 'utf8'),
          ),
          {
            label: 'Visit',
            customer: { target: `${NS}:entity.party`, label: 'Customer' },
            booked: { newLabel: 'Equipment' },
            stock: {
              itemLink: 'Stock item',
              homeLink: 'Available at',
              outLink: 'Out at',
            },
            stages: true,
            amounts: ['Agreed price', 'Deposit'],
          },
        ),
        'visualBuilder',
      );
      assert.ok(design.status === 'drafted', JSON.stringify(design));
      await service.approve(design.patchId);
      await service.activate(design.patchId);

      const u = await unitStockWorld(world, admin, {
        role: 'equipment',
        values: {},
      });
      const s = await u.stockedUnit();
      const wall = (hours: number) => ({
        schemaVersion: DATE_TIME_VALUE_VERSION,
        civil: u.local(hours),
      });
      const { recordId: visit } = await world.create(
        VISIT,
        {
          name: 'V-1',
          currency: 'CAD',
          starts_at: wall(0),
          ends_at: wall(6),
          agreed_price: '45',
          deposit: '300',
        },
        { customer: seededId(NAMES.lethbridge) },
      );
      const revision = async () => (await world.read(VISIT, visit)).revision;
      const move = async (action: string) =>
        outcome(async () =>
          world.invoke(`${VISIT}_action_${action}`, {
            recordId: visit,
            expectedRevision: await revision(),
          }),
        );
      const press = async (
        verb: string,
        args: Record<string, ImmutableJsonValue>,
      ) => {
        const reviewed =
          verb === 'start' || verb === 'return'
            ? await u.review(visit, verb, String(args.bookingId))
            : null;
        return world.invoke(`${VISIT}_equipment_${verb}`, {
          recordId: visit,
          expectedRevision: await revision(),
          arguments: { ...args, ...reviewed?.arguments },
        });
      };
      const hold = () =>
        press('hold', {
          resourceId: s.unit,
          quantity: '1',
          interval: { kind: 'now', end: u.local(6) },
        });
      const booked = async (run: Promise<{ capabilityResult?: unknown }>) =>
        (await run).capabilityResult as Booking;

      await t.test('Hold on a Quote is refused', async () => {
        assert.match(await outcome(hold), /booking\.ownerStateNotAllowed/u);
        assert.notEqual(await move('contract'), 'succeeded');
      });

      await t.test(
        'Approve waits for the decision of another person',
        async () => {
          assert.match(await move('approve'), /MODULE_MOVE_APPROVAL_REQUIRED/u);
          const login = new URL(world.databaseUrl);
          login.username = 'north_star_runtime';
          const pool = new pg.Pool({ connectionString: login.href });
          try {
            await approveByAnother(world, admin, pool, visit, await revision());
          } finally {
            await pool.end();
          }
          assert.equal(await move('approve'), 'succeeded');
          assert.match(
            await outcome(hold),
            /booking\.ownerStateNotAllowed/u,
            'an approved record is not contracted yet',
          );
          assert.equal(await move('contract'), 'succeeded');
        },
      );

      await t.test(
        'without a contract to sign too, a contracted record cannot be edited',
        async () => {
          assert.match(
            await outcome(async () =>
              world.invoke(`${VISIT}_update`, {
                recordId: visit,
                expectedRevision: await revision(),
                patch: { [`${NS}:field.${VISIT}_deposit`]: '250' },
              }),
            ),
            /MODULE_OPERATION_PRECONDITION_REFUSED/u,
          );
        },
      );

      await t.test(
        'contracted: held, handed over with its stock, and not closed or cancelled until it is back',
        async () => {
          const held = await booked(hold());
          const waits = /MODULE_MOVE_BOOKINGS_OPEN/u;
          assert.match(await move('close'), waits);
          const confirmed = await booked(
            press('confirm', {
              bookingId: held.bookingId,
              bookingRevision: held.revision,
            }),
          );
          assert.match(await move('cancel_contract'), waits);
          const out = await booked(
            press('start', {
              bookingId: held.bookingId,
              bookingRevision: confirmed.revision,
              reason: null,
            }),
          );
          assert.deepEqual(await u.sides(s), [0, 1]);
          assert.match(await move('close'), waits);
          await press('return', {
            bookingId: held.bookingId,
            bookingRevision: out.revision,
            reason: null,
          });
          assert.deepEqual(await u.sides(s), [1, 0]);
          assert.equal(await move('close'), 'succeeded');
        },
      );
    } finally {
      await opened.close();
      await admin.end();
      await (world as AgentWorld & { close(): Promise<void> }).close();
    }
  });
});

/** Somebody else, who holds the approval's own right, approves it. */
async function approveByAnother(
  world: AgentWorld,
  admin: pg.Pool,
  pool: pg.Pool,
  recordId: string,
  expectedRevision: number,
) {
  const view = <T>(run: (v: RequestRuntimeView) => Promise<T>) =>
    world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      run,
    );
  const [tenantId, environmentId, managerId] = await view(async (v) => [
    v.tenantId,
    v.environmentId,
    v.principalId,
  ]);
  const [principalId, roleId] = [randomUUID(), randomUUID()];
  await admin.query(
    'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)',
    [tenantId, environmentId, roleId, `bs-${roleId.slice(0, 8)}`],
  );
  await admin.query(
    'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)',
    [
      tenantId,
      environmentId,
      roleId,
      `${NS}:permission.${VISIT}_approve_approve`,
      `${NS}:entity.${VISIT}`,
    ],
  );
  await admin.query(
    'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)',
    [tenantId, environmentId, randomUUID(), principalId, roleId, COMPANY],
  );
  const contextFor = (id: string) =>
    new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId: tenantId!,
      environmentId: environmentId!,
      principalId: id,
    })).enter({});
  const approvals = new PostgresMoveApprovalService(pool);
  const at = { operationId: APPROVE, recordId };
  const approvalId = await view(async (v) =>
    approvals.request(v, await contextFor(managerId!), {
      ...at,
      expectedRevision,
    }),
  );
  assert.equal(
    await view(async (v) =>
      approvals.decide(v, await contextFor(managerId!), {
        ...at,
        approvalId,
        decision: 'APPROVED',
      }),
    ),
    'selfRefused',
    'the person who asked approved their own request',
  );
  assert.equal(
    await view(async (v) =>
      approvals.decide(v, await contextFor(principalId), {
        ...at,
        approvalId,
        decision: 'APPROVED',
      }),
    ),
    'decided',
  );
}

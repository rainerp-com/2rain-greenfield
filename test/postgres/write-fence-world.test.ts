// postgres-suite: postgres-308 (estimate 360 s)
/**
 * WRITE-FENCE-1 on PostgreSQL, the seeded distributor world (the generic
 * writer's interleavings are write-fence.test.ts):
 *  (X)  a capability executor (purchase order cancel, through the trust
 *       service) admitted before a swap refuses after it, and succeeds when
 *       retried under the current release.
 *  (S)  fix round F2: a reservation waiting on stock a posting holds does
 *       not hold the pointer, so an unrelated activation commits meanwhile;
 *       the reservation then refuses (retryable) and succeeds when retried.
 *  (P)  inventory posting admitted under R1 refuses after R1 -> R2 -> R1: the
 *       release is live again, the generation is not (ruling A1).
 *  (L)  ruling A2: as the pilot runtime login, which has no UPDATE on the
 *       pointer, an ordinary create and a posting both commit.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { INVENTORY_POSTING_CAPABILITY_ID } from '../../packages/postgres-provider/src/inventory-posting-service.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  trustedContextForRequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import {
  acquireStockIdentityLocks,
  STOCK_IDENTITY_LOCK_NAMESPACE,
} from '../../packages/postgres-provider/src/stock-serializer.js';
import {
  NAMES,
  openingStock,
  purchaseOrder,
  salesOrder,
} from '../agent/arrange.js';
import {
  COMPANY,
  NS,
  seededId,
  withAgentWorlds,
  worldOver,
  type AgentWorld,
} from '../agent/agent-world.js';
import {
  codeOf,
  holding,
  settle,
  trustKeyLock,
  waiters,
  within,
} from '../helpers/write-fence-race.js';

const stateOf = (record: { values: Record<string, unknown> }) =>
  String(
    record.values[`${NS}:derived_state_field.machine.purchase_order_lifecycle`],
  );

async function draftStock(
  world: AgentWorld,
  quantity: string,
): Promise<{ recordId: string; revision: number }> {
  const id = randomUUID();
  const now = new Date().toISOString();
  const document = await world.create(
    'inventory_transaction',
    {
      actor_id: 'write-fence',
      recorded_at: now,
      source_id: id,
      source_type: 'inventoryTransaction',
      state: `${NS}:option.inventory_transaction_state_draft`,
      effective_at: now,
      reason_code: 'SETUP',
      reason_narrative: 'Write fence stock',
      type: `${NS}:option.inventory_transaction_type_adjustment`,
    },
    {},
    id,
  );
  await world.create(
    'inventory_transaction_line',
    {
      from_location_id: null,
      to_location_id: seededId(NAMES.calgary),
      item_id: seededId(NAMES.notebook),
      line_number: '1',
      quantity,
      unit_id: 'EA',
    },
    { transaction: document.recordId },
  );
  return world.read('inventory_transaction', document.recordId);
}

// Enter both requests as the same signed-in manager. The receipt and the
// posting go through their ordinary gateways and protected transactions.
async function raceStaffReplayAndPosting(
  admin: pg.Pool,
  world: AgentWorld,
  reservation: { recordId: string; expectedRevision: number },
  key: string,
  originalInvocation: string,
) {
  const manager = await world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    trustedContextForRequestRuntimeView,
  );
  const { tenantId, environmentId, principalId } = manager;
  const digest = randomBytes(32);
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id, environment_id, principal_id, user_handle, display_name, recovery_contact, status)
     VALUES ($1,$2,$3,$4,'Manager','attended','active')`,
    [tenantId, environmentId, principalId, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.staff_sessions(tenant_id, environment_id, principal_id, family_id, method, assurance, authenticated_at, last_activity, absolute_deadline, identity_digest, application_digest, handoff_deadline, browser_binding)
     VALUES ($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
    [
      tenantId,
      environmentId,
      principalId,
      randomBytes(32),
      digest,
      randomBytes(32),
    ],
  );
  const url = new URL(world.databaseUrl);
  url.username = 'north_star_runtime';
  const pool = new pg.Pool({ connectionString: url.href });
  try {
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      staffRequestEntry(pool, () => ({
        tenantId,
        environmentId,
        digest,
        foreground: false,
      })),
      new PostgresRequestRuntimeViewService(pool),
      new PostgresCurrentPolicyGateway(pool, []),
    );
    const staff = worldOver({ ...world.runtime, entry }, world.databaseName);
    const replay = () =>
      settle(
        staff.invoke('reservation_reserve', reservation, {
          idempotencyKey: key,
        }),
      );
    const stock = {
      tenantId,
      environmentId,
      legalEntityId: COMPANY,
      itemId: seededId(NAMES.notebook),
      locationId: seededId(NAMES.calgary),
    };
    for (const postingFirst of [true, false]) {
      const document = await draftStock(world, '1');
      const post = () =>
        settle(
          staff.invoke('inventory_transaction_post', {
            recordId: document.recordId,
            expectedRevision: document.revision,
          }),
        );
      await holding(
        admin,
        (blocker) => acquireStockIdentityLocks(blocker, [stock]),
        async (release) => {
          const first = postingFirst ? post() : replay();
          assert.ok(
            await waiters(admin, 1, first),
            'the first staff write did not wait on stock',
          );
          const second = postingFirst ? replay() : post();
          assert.ok(
            await waiters(admin, 2, second),
            'the second staff write did not overlap the first',
          );
          // If both are waiting for stock, the posting can own stock while
          // waiting back on the session held by the replay. Observe this before
          // release as the trust transaction may internally retry a 40P01.
          const waiting = await admin.query<{ stocks: number }>(
            `SELECT count(*)::int AS stocks FROM pg_locks
            WHERE database = (SELECT oid FROM pg_database WHERE datname=current_database())
              AND NOT granted AND locktype='advisory' AND classid=$1 AND objsubid=2`,
            [STOCK_IDENTITY_LOCK_NAMESPACE],
          );
          await release();
          const [posted, replayed] = await Promise.all(
            postingFirst ? [first, second] : [second, first],
          );
          assert.equal(
            waiting.rows[0]?.stocks,
            1,
            'posting and replay queued for stock before serializing their staff session',
          );
          assert.ok(
            posted.ok && posted.value.outcome === 'succeeded',
            JSON.stringify(posted),
          );
          assert.ok(
            replayed.ok && replayed.value.outcome === 'succeeded',
            JSON.stringify(replayed),
          );
          assert.equal(replayed.value.trust?.invocationId, originalInvocation);
        },
      );
    }
  } finally {
    await pool.end();
  }
}

test(
  'WRITE-FENCE-1: a capability executor and inventory posting admitted before a swap refuse after it, even when the release returns; the pilot runtime login is fenced too',
  { timeout: 1_200_000 },
  async () => {
    await withAgentWorlds('write-fence-world', async (worlds) => {
      const world = await worlds.fresh('write-fence');
      const opened = await openCustomizeService({
        databaseUrl: world.databaseUrl,
        tenantSlug: world.tenantSlug,
      });
      const admin = new pg.Pool({
        connectionString: world.databaseUrl,
        max: 3,
      });
      try {
        const service = opened.service;
        const scope = world.runtime.identity;
        let swaps = 0;
        const swap = async () => {
          swaps += 1;
          const change = await service.draft(
            {
              kind: 'addRecordType',
              label: `Fence probe ${String(swaps)}`,
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text' }],
            },
            'visualBuilder',
          );
          assert.ok(change.status === 'drafted', JSON.stringify(change));
          await service.approve(change.patchId);
          await service.activate(change.patchId);
        };

        // (X) a capability executor (receiving order state, through the
        // trust service), paused at its request key while a swap commits.
        const order = await purchaseOrder(world, seededId(NAMES.cascade), [
          { item: seededId(NAMES.notebook), quantity: '2', price: '3' },
        ]);
        const cancelKey = randomUUID();
        await holding(
          admin,
          (blocker) =>
            blocker.query(
              'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
              trustKeyLock(
                scope,
                `${NS}:operation.purchase_order_cancel`,
                cancelKey,
              ),
            ),
          async (release) => {
            const current = await world.read('purchase_order', order.recordId);
            const cancel = settle(
              world.invoke(
                'purchase_order_cancel',
                {
                  recordId: order.recordId,
                  expectedRevision: current.revision,
                },
                { idempotencyKey: cancelKey },
              ),
            );
            assert.ok(
              await waiters(admin, 1, cancel),
              'the executor did not pause at its request key',
            );
            await swap();
            await release();
            assert.equal(
              codeOf(await cancel),
              'MODULE_WRITE_RELEASE_MOVED',
              'an executor admitted before a swap was not refused after it',
            );
          },
        );
        assert.match(
          stateOf(await world.read('purchase_order', order.recordId)),
          /:state\.purchase_order_released$/u,
          'the refused executor changed the order',
        );
        // Retryable: the same change under the current release succeeds.
        const again = await world.read('purchase_order', order.recordId);
        const cancelled = await world.invoke('purchase_order_cancel', {
          recordId: order.recordId,
          expectedRevision: again.revision,
        });
        assert.equal(cancelled.outcome, 'succeeded');

        // (S) fix round F2 (one lock order: stock serialization before the
        // request key and the pointer). A posting holds the stock serializer
        // of an item and location (here a blocker session takes exactly that
        // lock, as the posting does first; a real posting bounds its own
        // waits at 15 s); a reservation of the same stock waits for it. The
        // reservation must not hold the pointer while it waits, or an
        // unrelated activation times out behind it.
        const notebook = seededId(NAMES.notebook);
        const calgary = seededId(NAMES.calgary);
        await openingStock(world, notebook, calgary, '5');
        const sale = await salesOrder(world, seededId(NAMES.lethbridge), [
          { item: notebook, quantity: '2', price: '12.5' },
        ]);
        const reservation = await world.create(
          'reservation',
          {
            item_id: notebook,
            location_id: calgary,
            number: `RSV-${randomUUID().slice(0, 8)}`,
            quantity: '2',
            reason: 'Write fence stock order',
            state: `${NS}:option.reservation_state_draft`,
            unit_id: 'EA',
          },
          { order_line: sale.lines[0]! },
        );
        await holding(
          admin,
          (blocker) =>
            acquireStockIdentityLocks(blocker, [
              {
                tenantId: scope.tenantId,
                environmentId: scope.environmentId,
                legalEntityId: COMPANY,
                itemId: notebook,
                locationId: calgary,
              },
            ]),
          async (release) => {
            const reserve = settle(
              world.invoke('reservation_reserve', {
                recordId: reservation.recordId,
                expectedRevision: reservation.revision,
              }),
            );
            assert.ok(
              await waiters(admin, 1, reserve),
              'the reservation did not wait on the stock a posting holds',
            );
            const activated = await within(settle(swap()), 120_000);
            assert.ok(
              activated !== 'pending' && activated.ok,
              `an activation timed out behind a reservation waiting on stock (it held the pointer): ${activated === 'pending' ? 'pending' : String(codeOf(activated))}`,
            );
            await release();
            assert.equal(
              codeOf(await reserve),
              'MODULE_WRITE_RELEASE_MOVED',
              'the reservation admitted before the activation was not refused after it',
            );
          },
        );
        const reserveAgain = await world.read(
          'reservation',
          reservation.recordId,
        );
        const reserveInput = {
          recordId: reservation.recordId,
          expectedRevision: reserveAgain.revision,
        };
        const reserveKey = randomUUID();
        const reserved = await world.invoke(
          'reservation_reserve',
          reserveInput,
          { idempotencyKey: reserveKey },
        );
        assert.equal(
          reserved.outcome,
          'succeeded',
          `the refused reservation did not succeed when retried: ${JSON.stringify(reserved)}`,
        );

        assert.ok(reserved.trust);
        await raceStaffReplayAndPosting(
          admin,
          world,
          reserveInput,
          reserveKey,
          reserved.trust.invocationId,
        );

        // (P) inventory posting admitted under R1; the pointer moves to R2
        // and back to R1 (a new fence) before it reaches its fence.
        const movements = async () =>
          Number(
            (
              await admin.query<{ n: string }>(
                `SELECT count(*) AS n FROM platform.semantic_operation_receipts
                  WHERE tenant_id = $1 AND environment_id = $2 AND action_id = $3`,
                [
                  scope.tenantId,
                  scope.environmentId,
                  INVENTORY_POSTING_CAPABILITY_ID,
                ],
              )
            ).rows[0]?.n,
          );
        const document = await draftStock(world, '4');
        const postedBefore = await movements();
        // The request's view (pointer, release R1, fence f) is admitted, then
        // the pointer moves to R2 and back to R1 at fence f + 2 before the
        // posting runs: the release is live again, the generation is not.
        // (A blocker cannot pause posting this long: its own lock waits are
        // bounded at 15 s.)
        const post = await settle(
          world.invoke(
            'inventory_transaction_post',
            {
              recordId: document.recordId,
              expectedRevision: document.revision,
            },
            {
              afterAdmission: async () => {
                await swap();
                await service.rollback();
              },
            },
          ),
        );
        assert.equal(
          codeOf(post),
          'MODULE_WRITE_RELEASE_MOVED',
          `a posting admitted under R1 committed after R1 -> R2 -> R1: ${JSON.stringify(post)}`,
        );
        assert.equal(
          await movements(),
          postedBefore,
          'the refused posting recorded a receipt',
        );

        // (L) ruling A2: the pilot store revokes the runtime's UPDATE on the
        // pointer; the fence is taken by its definer, so writes still commit.
        // The world was installed as a demo store; re-claimed as pilot the way
        // the staff decision checks do, committed so every login sees it.
        await admin.query(`DO $$ BEGIN
          TRUNCATE north_star_internal.staff_store_mode;
          PERFORM platform.claim_staff_store_mode('pilot');
        END $$`);
        const privileged = await admin.query<{ update: boolean }>(
          `SELECT has_table_privilege('north_star_runtime',
                    'platform.active_release_pointers', 'UPDATE') AS update`,
        );
        assert.equal(privileged.rows[0]?.update, false);
        const pilotDocument = await draftStock(world, '3');
        const pilotPost = await world.invoke('inventory_transaction_post', {
          recordId: pilotDocument.recordId,
          expectedRevision: pilotDocument.revision,
        });
        assert.equal(
          pilotPost.outcome,
          'succeeded',
          `a posting as the pilot runtime login did not commit: ${JSON.stringify(pilotPost)}`,
        );
      } finally {
        await admin.end();
        await opened.close();
        await world.close();
      }
    });
  },
);

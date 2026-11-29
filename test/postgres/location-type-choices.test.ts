// postgres-suite: postgres-36 (estimate 300 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { NS, worldOver, type AgentWorld } from '../agent/agent-world.js';
import { canonical, f, ids, q, rel } from '../agent/arrange.js';
import {
  aggregateOnHand,
  reconcileOrders,
  runOrders,
} from '../helpers/builtin-order-journey.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const type = f('location_type');
const van = NS + ':option.custom_location_type_van';
const warehouse = NS + ':option.warehouse';
const store = NS + ':option.store';

async function typeOptions(world: AgentWorld) {
  return world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const create = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((op) => op.operationId === NS + ':operation.location_create');
      const field = create?.inputContract?.fields.find(
        (f) => f.fieldId === type,
      );
      assert.ok(field);
      return field.enumOptionIds;
    },
  );
}

async function countStock(world: AgentWorld, location: string) {
  const count = await world.create('stock_count', {
    kind: NS + ':option.stock_count_kind_initial',
    state: NS + ':option.stock_count_state_draft',
    location_id: location,
    counted_at: new Date().toISOString(),
    reason_code: 'PHYSICAL_COUNT',
    reason_narrative: 'Cycle count',
    count_type: NS + ':option.stock_count_count_type_cycle',
    counting_mode: NS + ':option.stock_count_counting_mode_open',
  });
  const command = async (action: string) => {
    const result = await world.invoke('stock_count_' + action, {
      recordId: count.recordId,
      expectedRevision: (await world.read('stock_count', count.recordId))
        .revision,
    });
    assert.equal(result.outcome, 'succeeded', action);
  };
  await command('start');
  const lines = await world.list(q('stock_count_count_lines'), {
    parentScope: {
      relationId: rel('stock_count_line_session'),
      recordId: count.recordId,
    },
  });
  assert.equal(lines.length, 1);
  const line = lines[0]!;
  assert.equal(line.values[f('stock_count_line_item_id')], ids().notebook);
  assert.equal(canonical(String(line.values[NS + ':metric.count_book'])), '4');
  const entered = await world.invoke('stock_count_line_update', {
    recordId: line.recordId,
    expectedRevision: line.revision,
    patch: { [f('stock_count_line_physical_quantity')]: '3' },
  });
  assert.equal(entered.outcome, 'succeeded');
  await command('review');
  await command('post');
  const movements = (await world.list(q('inventory_movement_list')))
    .filter(
      (m) => m.values[f('inventory_movement_source_type')] === 'stockCount',
    )
    .map((m) =>
      [
        'item_id',
        'location_id',
        'unit_id',
        'quantity_delta',
        'posting_role',
      ].map((key) =>
        canonical(String(m.values[f('inventory_movement_' + key)])),
      ),
    );
  const balances = (await world.list(q('posted_stock_balance_list'))).map((b) =>
    ['item_id', 'location_id', 'unit_id', 'posted_quantity'].map((key) =>
      canonical(String(b.values[f('posted_stock_balance_' + key)])),
    ),
  );
  assert.deepEqual(
    movements.map((m) => m.slice(0, 4)),
    [[ids().notebook, location, 'EA', '-1']],
  );
  assert.deepEqual(balances, [[ids().notebook, location, 'EA', '3']]);
  return { movements, balances };
}

test(
  'Van and Warehouse receive, reserve, ship, count and reconcile identically on one shared table',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'location-choices',
      async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const options = {
          databaseUrl,
          port: 0,
          seedProfile: 'distributor',
          purchaseOrdersRequireApproval: true,
        } as const;
        const custom = await startComposedApplication({
          ...options,
          tenantSlug: 'repair',
        });
        try {
          const plain = await startComposedApplication({
            ...options,
            tenantSlug: 'plain',
          });
          try {
            const repair = worldOver(
              custom.runtime,
              database,
              databaseUrl,
              'repair',
            );
            const control = worldOver(
              plain.runtime,
              database,
              databaseUrl,
              'plain',
            );
            assert.notEqual(
              custom.runtime.identity.tenantId,
              plain.runtime.identity.tenantId,
            );
            const original = await typeOptions(control);
            assert.ok(
              original.includes(warehouse) &&
                original.includes(store) &&
                !original.includes(van),
            );
            const opened = await openCustomizeService({
              databaseUrl,
              tenantSlug: 'repair',
            });
            try {
              const draft = await opened.service.draft(
                { kind: 'addChoice', enumField: type, option: 'Van' },
                'visualBuilder',
              );
              assert.ok(draft.status === 'drafted', JSON.stringify(draft));
              await opened.service.approve(draft.patchId);
              assert.equal(
                (await opened.service.activate(draft.patchId)).status,
                'activated',
              );
            } finally {
              await opened.close();
            }
            const widened = await typeOptions(repair);
            assert.deepEqual(widened, [...original, van]);
            assert.deepEqual(await typeOptions(control), original);

            const check = await pool.query<{ definition: string }>(
              "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2 AND contype = 'c'",
              [
                'north_star_module.' +
                  physicalNameFor('table', NS + ':entity.location'),
                physicalNameFor('constraint', type + '/enum-domain'),
              ],
            );
            assert.equal(check.rowCount, 1);
            const stored = Array.from(
              check.rows[0]!.definition.matchAll(/'([^']+)'/gu),
              (m) => m[1]!,
            );
            assert.deepEqual(stored.sort(), [...widened].sort());

            // Identical identifiers in distinct tenants make the stock identities directly comparable.
            const location = randomUUID();
            const instant = new Date().toISOString();
            const results = [];
            for (const [world, locationType] of [
              [repair, van],
              [control, warehouse],
            ] as const) {
              const created = await world.invoke('location_create', {
                recordId: location,
                relations: {},
                values: {
                  [f('location_code')]: 'SHOP',
                  [f('location_name')]: 'Repair stock',
                  [type]: world === repair ? van : store,
                },
              });
              assert.equal(created.outcome, 'succeeded');
              if (world === control) {
                const updated = await world.invoke('location_update', {
                  recordId: location,
                  expectedRevision: (await world.read('location', location))
                    .revision,
                  patch: { [type]: warehouse },
                });
                assert.equal(updated.outcome, 'succeeded');
              }
              assert.equal(
                (await world.read('location', location)).values[type],
                locationType,
              );
              const orders = await runOrders(world, false, instant, location);
              const count = await countStock(world, location);
              // Posting the count supersedes the pre-count aggregate anchor.
              assert.equal(
                await aggregateOnHand(world, ids().notebook, location),
                '3',
              );
              const reconciliation = await reconcileOrders(world);
              assert.deepEqual(reconciliation, {
                outcome: 'indeterminate',
                codes: ['SOURCE_DOCUMENT_TYPE_UNRECOGNIZED'],
              });
              results.push({ orders, count, reconciliation });
            }
            assert.deepEqual(results[0], results[1]);
          } finally {
            await plain.close();
          }
        } finally {
          await custom.close();
        }
      },
      { dataSizeMegabytes: 2048 },
    );
  },
);

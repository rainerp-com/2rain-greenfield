// postgres-suite: postgres-inventory
/**
 * LOT-SERIAL-1 (ADR-0016 v2, Proposed; review "upgrade is unproven"). A
 * database that posted stock under the release before the tracking member is
 * moved onto this release the way a deploy moves it: the server restarts on
 * the same database with the longer lineage and advances the active release.
 * Afterwards every movement, every posted balance and every cost component the
 * earlier release wrote reads exactly as before, and as "Not tracked" (v1, no
 * number); untracked stock still posts v1; a tracked movement posts only once
 * the owner has turned on "Track lots and serial numbers".
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { STOCK_TRACKING_SETTING } from '../../packages/domain/src/inventory/contracts.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import {
  enableStockTracking,
  STOCK_TRACKING_ENABLE_BINDING,
} from '../../packages/postgres-provider/src/stock-tracking-switch.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { closeFixtureApp } from '../helpers/close-fixture-app.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const ns = 'northstar.app';
const ITEM = '71000000-0000-4000-8000-000000000011';
const MAIN = '71000000-0000-4000-8000-000000000021';
const OTHER = '71000000-0000-4000-8000-000000000023';
const company = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;

type App = Awaited<ReturnType<typeof startComposedApplication>>;

function operations(app: App) {
  const invoke = (local: string, input: ImmutableJsonValue) =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=buyer' } },
      (view) => {
        const operationId = `${ns}:operation.${local}`;
        const operation = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).find((value) => value.operationId === operationId)!;
        return app.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              operation.confirmation === 'humanRequired'
                ? app.runtime.operationMediation.issueConfirmationGrant(
                    view,
                    operationId,
                    input,
                  )
                : null,
          },
          app.runtime.operationMediation.issueInvocation(view, 'UI'),
        );
      },
    );
  const create = async (
    local: string,
    values: Record<string, ImmutableJsonValue>,
    relations: Record<string, string> = {},
    scoped = true,
    recordId: string = randomUUID(),
  ) => {
    const result = await invoke(`${local}_create`, {
      recordId,
      ...(scoped ? { legalEntityId: company } : {}),
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          `${ns}:field.${local}_${name}`,
          value,
        ]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([name, value]) => [
          `${ns}:relation.${local}_${name}`,
          value,
        ]),
      ),
    });
    if (!result.readBack) throw new Error('create withheld');
    return result.readBack;
  };
  /** One stock document, posted. Lines: [from, to, quantity, number?]. */
  const post = async (
    type: 'adjustment' | 'transfer',
    item: string,
    lines: readonly (readonly [
      string | null,
      string | null,
      string,
      string?,
    ])[],
  ) => {
    const recordId = randomUUID();
    const header = await create(
      'inventory_transaction',
      {
        actor_id: 'stock-tracking-upgrade',
        effective_at: new Date().toISOString(),
        recorded_at: new Date().toISOString(),
        reason_code: 'COUNTED',
        reason_narrative: 'LOT-SERIAL-1 upgrade specimen',
        source_type: 'inventoryTransaction',
        source_id: recordId,
        state: `${ns}:option.inventory_transaction_state_draft`,
        type: `${ns}:option.inventory_transaction_type_${type}`,
      },
      {},
      true,
      recordId,
    );
    for (const [index, [from, to, quantity, number]] of lines.entries())
      await create(
        'inventory_transaction_line',
        {
          from_location_id: from,
          to_location_id: to,
          item_id: item,
          line_number: String(index + 1),
          quantity,
          unit_id: 'EA',
          ...(number === undefined ? {} : { tracking_number: number }),
        },
        { transaction: recordId },
      );
    const result = await invoke('inventory_transaction_post', {
      recordId,
      expectedRevision: header.revision,
    });
    assert.equal(result.outcome, 'succeeded');
    return recordId;
  };
  return { create, invoke, post };
}

test(
  'LOT-SERIAL-1 upgrade: stock posted before the tracking member reads exactly as before, as Not tracked',
  { timeout: 900_000 },
  async () => {
    const compiled = JSON.parse(
      readFileSync('apps/web/release/app.compiled.json', 'utf8'),
    ) as { applications: { normalizedDefinitionBytesBase64: string }[] };
    const declaresTracking = (release: {
      normalizedDefinitionBytesBase64: string;
    }) =>
      Buffer.from(release.normalizedDefinitionBytesBase64, 'base64')
        .toString('utf8')
        .includes('inventory_movement_tracking_number');
    // The previous release is the lineage without its tip, and it is the
    // release from before the tracking member.
    const previous = {
      ...compiled,
      applications: compiled.applications.slice(0, -1),
    };
    assert.equal(declaresTracking(previous.applications.at(-1)!), false);
    assert.equal(declaresTracking(compiled.applications.at(-1)!), true);

    const target = await governedStorageTarget();
    const entity = (local: string) =>
      target.entities.find(
        (value) => value.entityId === `${ns}:entity.${local}`,
      )!;
    const movement = entity('inventory_movement');
    const balance = entity('posted_stock_balance');
    const trackingColumn = fulfillmentColumn(
      movement,
      'inventory_movement_tracking_number',
    ).replaceAll('"', '');
    const versionColumn = fulfillmentColumn(
      movement,
      'inventory_movement_stock_dimension_set_version',
    );

    await withEphemeralPostgres(
      'stock-tracking-upgrade',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'stock-tracking-upgrade';
        const rows = async (table: string, tenant: string) =>
          (
            await pool.query<{ row: Record<string, unknown> }>(
              `SELECT to_jsonb(r) AS row FROM ${table} r WHERE tenant_id = $1
                ORDER BY to_jsonb(r)::text`,
              [tenant],
            )
          ).rows.map((value) => value.row);
        const onHand = async (tenant: string) =>
          (
            await pool.query<{ item: string; place: string; quantity: string }>(
              `SELECT ${fulfillmentColumn(movement, 'inventory_movement_item_id')}::text AS item,
                      ${fulfillmentColumn(movement, 'inventory_movement_location_id')}::text AS place,
                      sum(${fulfillmentColumn(movement, 'inventory_movement_quantity_delta')})::text AS quantity
                 FROM ${fulfillmentTable(movement)} WHERE tenant_id = $1
                GROUP BY 1, 2 ORDER BY 1, 2`,
              [tenant],
            )
          ).rows;

        // --- before: the previous release posts untracked stock -----------
        const before = await startComposedApplication({
          compiledApplication: previous,
          databaseUrl,
          port: 0,
          tenantSlug,
        });
        const tenant = before.runtime.identity.tenantId;
        const environment = before.runtime.identity.environmentId;
        let movementsBefore: Record<string, unknown>[];
        let balancesBefore: Record<string, unknown>[];
        let costsBefore: Record<string, unknown>[];
        let onHandBefore: Awaited<ReturnType<typeof onHand>>;
        try {
          const { post } = operations(before);
          await post('adjustment', ITEM, [[null, MAIN, '7']]);
          await post('transfer', ITEM, [[MAIN, OTHER, '2']]);
          await post('adjustment', ITEM, [[OTHER, null, '-1']]);
          movementsBefore = await rows(fulfillmentTable(movement), tenant);
          balancesBefore = await rows(fulfillmentTable(balance), tenant);
          costsBefore = await rows(
            'platform.inventory_cost_components',
            tenant,
          );
          onHandBefore = await onHand(tenant);
          assert.ok(movementsBefore.length >= 4, 'stock was posted before');
          for (const row of movementsBefore)
            assert.equal(
              Object.hasOwn(row, trackingColumn),
              false,
              'the previous release has no tracking column',
            );
        } finally {
          await closeFixtureApp(before, 'stock-tracking-upgrade-before');
        }

        // --- the deploy: same database, the longer lineage ----------------
        const after = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug,
        });
        try {
          assert.equal(after.runtime.identity.tenantId, tenant);
          // Every prior row reads exactly as before; the one added member is
          // empty on each, and its v1 stamp resolves it to "Not tracked".
          const movementsAfter = await rows(fulfillmentTable(movement), tenant);
          assert.equal(movementsAfter.length, movementsBefore.length);
          assert.deepEqual(
            movementsAfter.map((row) => {
              const { [trackingColumn]: number, ...rest } = row;
              assert.equal(number, null, 'Not tracked: no number');
              return rest;
            }),
            movementsBefore,
            'every prior movement is byte-for-byte what it was',
          );
          for (const row of movementsAfter)
            assert.match(
              String(row[versionColumn.replaceAll('"', '')]),
              /stock_dimension_set_version_v1$/u,
            );
          // The balance rows hold the same values. The release advance
          // re-verifies the projection and moves each row's optimistic
          // revision on (inherited platform behaviour, not this packet's);
          // no quantity, identity or company changes.
          const withoutRevision = (list: Record<string, unknown>[]) =>
            list.map((row) =>
              Object.fromEntries(
                Object.entries(row).filter(([key]) => key !== 'revision'),
              ),
            );
          const balancesAfter = await rows(fulfillmentTable(balance), tenant);
          assert.deepEqual(
            withoutRevision(balancesAfter),
            withoutRevision(balancesBefore),
            'every posted balance row holds what it held',
          );
          assert.deepEqual(
            await rows('platform.inventory_cost_components', tenant),
            costsBefore,
            'every cost component is what it was',
          );
          assert.deepEqual(await onHand(tenant), onHandBefore);

          // Untracked stock still posts v1, with no number.
          const { create, post } = operations(after);
          const plain = await post('adjustment', ITEM, [[null, MAIN, '1']]);
          const stamped = await pool.query<{
            version: string;
            number: unknown;
          }>(
            `SELECT ${versionColumn} AS version, "${trackingColumn}" AS number
               FROM ${fulfillmentTable(movement)}
              WHERE tenant_id = $1 AND ${fulfillmentColumn(movement, 'inventory_movement_source_id')} = $2`,
            [tenant, plain],
          );
          assert.equal(stamped.rows.length, 1);
          assert.match(stamped.rows[0]!.version, /_v1$/u);
          assert.equal(stamped.rows[0]!.number, null);

          // Only once the owner opens the door does a tracked movement post.
          await assert.rejects(
            create(
              'item',
              {
                sku: 'UPG-LOT',
                name: 'Upgrade lot',
                base_unit: 'EA',
                tracking: `${ns}:option.item_tracking_batch`,
              },
              {},
              false,
            ),
            /Track lots and serial numbers/u,
          );
          const owner = randomUUID();
          const role = randomUUID();
          await pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [tenant, environment, role, 'upgrade-owner'],
          );
          await pool.query(
            'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
            [
              tenant,
              environment,
              role,
              STOCK_TRACKING_ENABLE_BINDING.permissionId,
              STOCK_TRACKING_ENABLE_BINDING.resourceId,
            ],
          );
          await pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
            [tenant, environment, owner, role],
          );
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL ROLE north_star_runtime');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [tenant, environment, owner],
            );
            await enableStockTracking(
              client,
              company,
              STOCK_TRACKING_SETTING.confirmation,
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
          const lot = await create(
            'item',
            {
              sku: 'UPG-LOT',
              name: 'Upgrade lot',
              base_unit: 'EA',
              tracking: `${ns}:option.item_tracking_batch`,
            },
            {},
            false,
          );
          const tracked = await post('adjustment', lot.recordId, [
            [null, MAIN, '3', 'l-1'],
          ]);
          const lotRow = await pool.query<{ version: string; number: unknown }>(
            `SELECT ${versionColumn} AS version, "${trackingColumn}" AS number
               FROM ${fulfillmentTable(movement)}
              WHERE tenant_id = $1 AND ${fulfillmentColumn(movement, 'inventory_movement_source_id')} = $2`,
            [tenant, tracked],
          );
          assert.match(lotRow.rows[0]!.version, /_v2$/u);
          assert.equal(lotRow.rows[0]!.number, 'L-1');
          // The untracked item is still untracked and refuses a number.
          await assert.rejects(
            post('adjustment', ITEM, [[null, MAIN, '1', 'L-1']]),
            (error) =>
              error instanceof InventoryPostingError &&
              error.code === 'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
          );
        } finally {
          await closeFixtureApp(after, 'stock-tracking-upgrade-after');
        }
      },
    );
  },
);

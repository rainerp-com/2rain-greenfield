// postgres-suite: postgres-910 (estimate 200 s)
/**
 * COPY-LEFT-1 on PostgreSQL: ways of working of the starter that a company
 * takes later, when it has orders and arrivals already. "The bill comes first"
 * brings no value that is worked out and written, "Billed and open" brings
 * totals: both go live over the records that are there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  starterNames,
  type CustomizationPatch,
  type StarterDefinition,
} from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { seededId, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { company } from '../helpers/starter-rounds.js';

const SHOP: StarterDefinition = DISTRIBUTION_STARTER;

test(
  'later ways of the starter go live in a company that has arrivals and orders',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'copy-left-starter',
      async ({ connection }) => {
        const shop = company(SHOP);
        const take = (id: string) => {
          const set = shop.draft([
            {
              step: id,
              ...starterNames(SHOP.steps.find((one) => one.id === id)!),
            },
          ]);
          assert.ok('change' in set, JSON.stringify(set));
          shop.put(set.change);
          return set.change;
        };
        for (const id of [
          'purchase-orders',
          'goods-receipts',
          'supplier-bills',
          'sales-orders',
          'supplier-papers',
        ])
          take(id);
        const compiledApplication = installableRelease(
          shop.changes.map(({ change }) => change as CustomizationPatch),
        );
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(databaseUrl, 'copy-left-starter', {
          compiledApplication,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'copy-left-starter',
            compiledApplication: compiledApplication as never,
          });
          try {
            const location = seededId('Calgary warehouse');
            const arrival = await world.create(
              'custom_goods_receipts',
              { name: 'First arrival', currency: 'CAD' },
              { location },
            );
            const order = await world.create(
              'custom_sales_orders',
              { name: 'First order', currency: 'CAD' },
              { location, customer: seededId('Alpine Office Supply') },
            );
            for (const id of ['bill-first', 'billed-and-open']) {
              const drafted = await opened.service.draft(
                take(id),
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await opened.service.approve(drafted.patchId);
              await opened.service.activate(drafted.patchId);
            }
            // The records of before open, and the new total stands on them.
            assert.ok(
              await world.read('custom_goods_receipts', arrival.recordId),
            );
            const now = await world.read('custom_sales_orders', order.recordId);
            assert.match(
              String(
                now.values[
                  'northstar.app:field.custom_sales_orders_order_total'
                ],
              ),
              /^0(\.0+)?$/u,
            );
          } finally {
            await opened.close();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

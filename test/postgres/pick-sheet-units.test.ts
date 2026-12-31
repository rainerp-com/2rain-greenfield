// postgres-suite: postgres-900 (estimate 420 s)
/**
 * PICK-LIST-1 on PostgreSQL: a box of twelve. One order is entered in boxes and
 * keeps its line in pieces, another keeps the box on its line; both count in
 * pieces, by the company's own conversion. Where nobody said how many a unit
 * is, it stands apart and nothing is guessed.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  ensureScope,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  choosePicks,
  managerIsOwner,
  openDailyStock,
  pickListUrl,
  PICKS,
  sheetRows,
  TAKES_BUTTON,
} from '../helpers/daily-stock-world.js';
import {
  applyChain,
  ent,
  fld,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  sellingUnitHost,
  sellingUnitMember,
} from '../helpers/stock-dimensions-fixture.js';
import { words } from '../helpers/tracked-stock-world.js';

type Permission = {
  action: string;
  permissionId: string;
  resource: { targetId: string };
};

test(
  'PICK-LIST-1: a box of twelve counts as twelve',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'pick-sheet-units',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'pick-sheet-units',
          {
            lineStock: false,
            // One change: each that goes live is checked with thousands of records.
            before: [
              {
                kind: 'changeSet',
                patches: [
                  PICKS,
                  TAKES_BUTTON(),
                  {
                    kind: 'addField',
                    entity: ent('repair_order_lines'),
                    field: { label: 'Unit', type: 'text' },
                  },
                  lineStockMember({ noun: 'parts', unit: true }),
                ],
              },
            ],
          },
        );
        try {
          await w.ship(sellingUnitHost());
          // As stock-dimensions-selling-unit: the fixture grants the new
          // permissions of the unit lists before the release is verified.
          const permissionsOf = (chain: readonly unknown[]) => {
            const applied = applyChain(chain);
            assert.equal(applied.status, 'applied');
            return (
              applied as unknown as { authored: { permissions: Permission[] } }
            ).authored.permissions;
          };
          const before = new Set(
            permissionsOf([sellingUnitHost()]).map((p) => p.permissionId),
          );
          const added = currentPolicyBindingsFromPermissions(
            permissionsOf([sellingUnitHost(), sellingUnitMember()]).filter(
              (p) => !before.has(p.permissionId),
            ),
          );
          const identities = await ensureScope(
            pool,
            'pick-sheet-units',
            'production',
          );
          await provisionLocalDemoAuthorization(
            pool,
            identities.runtime,
            added,
          );
          await provisionLocalDemoAuthorization(
            pool,
            identities.manager,
            added,
            'local-demo-manager',
          );
          await w.ship(sellingUnitMember());

          await w.reloadPlan();
          const create = async (
            operation: string,
            values: Record<string, ImmutableJsonValue>,
            relations: Record<string, string> = {},
            company = true,
          ) => {
            const recordId = randomUUID();
            w.succeeded(
              await w.world.invoke(operation, {
                recordId,
                ...(company ? { legalEntityId: COMPANY } : {}),
                values,
                relations,
              }),
            );
            return recordId;
          };
          const unit = (code: string) =>
            create(
              'custom_unit_create',
              {
                [fld('unit_code')]: code,
                [fld('unit_name')]: code,
                [fld('unit_places')]: '0',
              },
              {},
              false,
            );

          const piece = await unit(w.baseUnit);
          const box = await unit('BOX');
          const washer = await w.stockItem('WASHER', '30');
          await create(
            'custom_unit_conversion_create',
            {
              [fld('unit_conversion_name')]: 'Box of 12',
              [fld('unit_conversion_stock_units')]: '12',
              [fld('unit_conversion_entered_units')]: '1',
            },
            {
              [rel('unit_conversion_from_unit')]: box,
              [rel('unit_conversion_to_unit')]: piece,
              [rel('unit_conversion_item')]: washer,
            },
          );
          const entered = await create(
            'custom_work_order_create',
            { [fld('work_order_name')]: 'Work 1' },
            { [rel('work_order_take_from')]: w.van },
          );
          await create(
            'custom_work_order_lines_create',
            {
              [fld('work_order_lines_line_number')]: '1',
              [fld('work_order_lines_entered_qty')]: '2',
              [fld('work_order_lines_entered_unit')]: 'BOX',
            },
            {
              [rel('work_order_lines_parent')]: entered,
              [rel('work_order_lines_item')]: washer,
            },
          );
          const inUnit = async (name: string, qty: string, code: string) => {
            const made = await w.order(name, [
              { description: 'Washers', qty, item: washer },
            ]);
            const recordId = made.lineIds[0]!;
            w.succeeded(
              await w.world.invoke('custom_repair_order_lines_update', {
                recordId,
                expectedRevision: (
                  await w.world.read('custom_repair_order_lines', recordId)
                ).revision,
                patch: { [fld('repair_order_lines_unit')]: code },
              } as Record<string, ImmutableJsonValue>),
            );
          };
          await inUnit('Repair 1', '1', 'BOX');
          await inUnit('Repair 2', '3', 'DRUM');

          const scope = {
            tenantId: w.app.runtime.identity.tenantId,
            environmentId: w.app.runtime.identity.environmentId,
          };
          await managerIsOwner(w, pool, scope);
          await openDailyStock(pool, scope, ['pickList']);
          for (const [type, stages] of [
            ['work_order', []],
            ['repair_order', [`${NS}state.custom_repair_order_open`]],
          ] as const)
            assert.equal(
              (await choosePicks(w.app.baseUrl, ent(type), { stages })).given,
              true,
              type,
            );
          const html = await (
            await fetch(pickListUrl(w.app.baseUrl), {
              headers: MANAGER.headers,
            })
          ).text();
          assert.deepEqual(
            sheetRows(html).map((row) => row.slice(1)),
            [
              [
                'WASHER (WASHER)',
                `36 ${w.baseUnit}`,
                '30',
                '6',
                `Repair 1 takes 6 of 12 (change the line to ${w.baseUnit} before it is taken); Work 1 takes 24`,
              ],
              [
                'WASHER (WASHER)',
                '3 DRUM',
                'Not known',
                'Not known',
                `Repair 2 needs 3 (change the line to ${w.baseUnit} before it is taken)`,
              ],
            ],
          );
          assert.match(
            words(html),
            /Of 1 item it is not known whether anything is short/u,
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

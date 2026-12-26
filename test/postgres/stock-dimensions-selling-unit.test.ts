// postgres-suite: postgres-300 (estimate 363 s)
/**
 * STOCK-DIMENSIONS-1 on PostgreSQL, through the Customize service a person
 * uses: a record type built in Customize whose lines take stock in a unit
 * the person enters. Two cases of four leave stock as eight each, through
 * the same slip a person confirms; half a case and an unknown unit are
 * refused before anything is stored. A work order is a test case only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ensureScope,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';
import { applyChain, ent, fld, rel } from '../helpers/line-stock-fixture.js';

type Permission = {
  action: string;
  permissionId: string;
  resource: { targetId: string };
};
import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  sellingUnitHost,
  sellingUnitMember,
} from '../helpers/stock-dimensions-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { answersBeforeAndNow } from '../helpers/stock-speed-answers.js';

const NS = 'northstar.app:';
const LINES = 'work_order_lines';
const SLIP = ent(`${LINES}_stock_slip`);
const SLIP_LINES = ent(`${LINES}_stock_slip_lines`);
const TAKE = `custom_${LINES}_stock_draft_take`;
const ISSUE = `${NS}operation.custom_${LINES}_stock_slip_take`;

test(
  'STOCK-DIMENSIONS-1: lines entered in cases take each from stock through a confirmed slip',
  { timeout: 1_200_000 },
  async () => {
    // STOCK-SPEED-1: the stock functions as they stood say the same of cases.
    const twins = answersBeforeAndNow(false);
    await withEphemeralPostgres(
      'stock-dimensions',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'stock-dimensions',
          { lineStock: false },
        );
        try {
          await w.ship(sellingUnitHost());
          // NOT A PRODUCT PATH (see the packet record): a release with a
          // quantity entry is verified under live grants, and Customize
          // grants a release's new permissions only after verification, so
          // the new Unit conversion read would be refused at activation.
          // The fixture grants exactly the new permissions first, as the
          // local demo does right after verification.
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
            'stock-dimensions',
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
          twins.begin();
          // The world's storage plan predates these types; names are derived.
          const table = (entityId: string) =>
            `north_star_module."${physicalNameFor('table', entityId)}"`;
          const column = (_entityId: string, fieldId: string) =>
            `"${physicalNameFor('column', fieldId)}"`;
          const relation = (relationId: string) =>
            `"${physicalNameFor('column', `${relationId}/target-record-id`)}"`;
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
          const base = await unit(w.baseUnit);
          const caseUnit = await unit('CS');
          await create(
            'custom_unit_conversion_create',
            {
              [fld('unit_conversion_name')]: 'Case of 4',
              [fld('unit_conversion_stock_units')]: '4',
              [fld('unit_conversion_entered_units')]: '1',
            },
            {
              [rel('unit_conversion_from_unit')]: caseUnit,
              [rel('unit_conversion_to_unit')]: base,
              [rel('unit_conversion_item')]: w.item,
            },
          );
          const order = await create(
            'custom_work_order_create',
            { [fld('work_order_name')]: 'WO-1' },
            { [rel('work_order_take_from')]: w.van },
          );
          let n = 0;
          const line = (quantity: string, code: string) => ({
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [fld(`${LINES}_line_number`)]: String(++n),
              [fld(`${LINES}_description`)]: 'Filters',
              [fld(`${LINES}_entered_qty`)]: quantity,
              [fld(`${LINES}_entered_unit`)]: code,
            },
            relations: {
              [rel(`${LINES}_parent`)]: order,
              [rel(`${LINES}_item`)]: w.item,
            },
          });
          const lineId = w.succeeded(
            await w.world.invoke(`custom_${LINES}_create`, line('2', 'CS')),
          ).recordId;
          const stored = (
            await pool.query<{ quantity: string; unit: string }>(
              `SELECT trim_scale(${column(ent(LINES), fld(`${LINES}_qty`))})::text AS quantity,
                      ${column(ent(LINES), fld(`${LINES}_stock_unit`))} AS unit
                 FROM ${table(ent(LINES))} WHERE record_id = $1`,
              [lineId],
            )
          ).rows[0];
          assert.deepEqual(
            stored,
            { quantity: '8', unit: w.baseUnit },
            'two cases of four were not stored as eight in the stock unit',
          );
          for (const [quantity, code, expected] of [
            ['0.5', 'CS', 'UNIT_CONVERSION_NOT_EXACT'],
            ['2', 'BOX', 'UNIT_CONVERSION_UNAVAILABLE'],
          ] as const)
            await assert.rejects(
              w.world.invoke(`custom_${LINES}_create`, line(quantity, code)),
              (e: Error & { code?: string }) => e.code === expected,
              `${quantity} ${code} was stored`,
            );

          const stockBefore = await w.onHand();
          w.succeeded(
            await w.world.invoke(TAKE, { recordId: order } as Record<
              string,
              ImmutableJsonValue
            >),
          );
          assert.equal(
            await w.onHand(),
            stockBefore,
            'Take moved stock by itself',
          );
          const slip = (
            await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${table(SLIP)}
                WHERE ${relation(rel(`${LINES}_stock_slip_work_order`))} = $1`,
              [order],
            )
          ).rows;
          assert.equal(slip.length, 1);
          const slipLines = (
            await pool.query<{ quantity: string; unit: string }>(
              `SELECT trim_scale(${column(SLIP_LINES, fld(`${LINES}_stock_slip_lines_quantity`))})::text AS quantity,
                      ${column(SLIP_LINES, fld(`${LINES}_stock_slip_lines_unit`))} AS unit
                 FROM ${table(SLIP_LINES)}
                WHERE ${relation(rel(`${LINES}_stock_slip_lines_parent`))} = $1`,
              [slip[0]!.id],
            )
          ).rows;
          assert.deepEqual(slipLines, [{ quantity: '8', unit: w.baseUnit }]);
          const posted = await w.post(
            await w.review(slip[0]!.id, ISSUE),
            ISSUE,
          );
          assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
          assert.equal(
            await w.onHand(),
            stockBefore - 8,
            'two cases did not leave stock as eight each',
          );
          twins.same({ check: 1, finish: 1 });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ).finally(() => twins.stop());
  },
);

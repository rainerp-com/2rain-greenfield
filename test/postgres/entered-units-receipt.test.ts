// postgres-suite: postgres-42 (estimate 150 s)
/**
 * INVENTORY-FOR-CUSTOM-APPS-1: an owner-built receipt entered in cases.
 * The line stores the stock quantity, the item's base unit and the cost per
 * stock unit that the receipt's stock posting reads, from the clerk's
 * quantity, unit and price per that unit, exactly or not at all.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  ENTERED,
  enteredUnitsApplication,
} from '../helpers/entered-units-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const field = (local: string) => `${ns}field.custom_${local}`;
const relation = (local: string) => `${ns}relation.custom_${local}`;

test(
  'a receipt line entered in cases stores each, the item unit and the cost per each',
  { timeout: 900_000 },
  async () => {
    const tenantSlug = 'entered-units';
    const { authored, bindings } = enteredUnitsApplication();
    const compiledApplication = rentalApplication(authored as never, bindings);
    await withEphemeralPostgres(
      tenantSlug,
      async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(pool, tenantSlug, 'production');
        const parsed = parseCompiledApplication(compiledApplication);
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parsed.application.normalizedDefinitionBytes,
            true,
          ),
        );
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await startRuntime(databaseUrl, tenantSlug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const create = async (
            operation: string,
            values: Record<string, ImmutableJsonValue>,
            relations: Record<string, string> = {},
            company: boolean = true,
          ) => {
            const recordId = randomUUID();
            const result = await world.invoke(operation, {
              recordId,
              ...(company ? { legalEntityId: COMPANY } : {}),
              values,
              relations,
            });
            assert.equal(
              result.outcome,
              'succeeded',
              operation + ' ' + JSON.stringify(result),
            );
            return recordId;
          };
          const refuse = async (
            operation: string,
            values: Record<string, ImmutableJsonValue>,
            relations: Record<string, string>,
            code: string,
            claim: string,
          ) =>
            assert.rejects(
              world.invoke(operation, {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values,
                relations,
              }),
              (e: Error & { code?: string }) => e.code === code,
              claim,
            );
          const location = await create(
            'location_create',
            {
              [ns + 'field.location_code']: 'MAIN',
              [ns + 'field.location_name']: 'Main',
              [ns + 'field.location_type']: ns + 'option.warehouse',
            },
            {},
            false,
          );
          const item = await create(
            'item_create',
            {
              [ns + 'field.item_sku']: 'GLOVE',
              [ns + 'field.item_name']: 'Gloves',
              [ns + 'field.item_base_unit']: 'EA',
            },
            {},
            false,
          );
          const unit = (code: string) =>
            create(
              'custom_unit_create',
              {
                [field('unit_code')]: code,
                [field('unit_name')]: code,
                [field('unit_places')]: '0',
              },
              {},
              false,
            );
          const each = await unit('EA');
          const caseUnit = await unit('CS');
          await create(
            'custom_unit_conversion_create',
            {
              [field('unit_conversion_name')]: 'Case of 24 gloves',
              [field('unit_conversion_stock_units')]: '24',
              [field('unit_conversion_entered_units')]: '1',
            },
            {
              [relation('unit_conversion_from_unit')]: caseUnit,
              [relation('unit_conversion_to_unit')]: each,
              [relation('unit_conversion_item')]: item,
            },
          );
          const request = await create(
            'custom_source_requests_create',
            { [field('source_requests_name')]: 'Request 1' },
            { [relation('source_requests_location')]: location },
          );
          const requestLine = await create(
            'custom_source_requests_lines_create',
            {
              [field('source_requests_lines_line_number')]: '1',
              [field('source_requests_lines_description')]: 'Gloves',
              [field('source_requests_lines_requested')]: '48',
              [field('source_requests_lines_unit')]: 'EA',
            },
            {
              [relation('source_requests_lines_parent')]: request,
              [relation('source_requests_lines_product')]: item,
            },
          );
          const receipt = await create(
            'custom_arrivals_create',
            {
              [field('arrivals_name')]: 'Arrival 1',
              [field('arrivals_currency')]: 'CAD',
              [field('arrivals_received_at')]: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: '2026-12-01T09:00',
                zone: 'America/Edmonton',
              },
            },
            {
              [relation('arrivals_location')]: location,
              [relation('arrivals_source')]: request,
            },
          );
          const links = {
            [relation('arrivals_lines_parent')]: receipt,
            [relation('arrivals_lines_product')]: item,
            [relation('arrivals_lines_stock_location')]: location,
            [relation('arrivals_lines_origin')]: requestLine,
          };
          let lineNumber = 0;
          const entered = (quantity: string, code: string, price: string) => ({
            [field('arrivals_lines_line_number')]: String(++lineNumber),
            [field('arrivals_lines_description')]: 'Gloves',
            [ENTERED.quantity]: quantity,
            [ENTERED.unit]: code,
            [ENTERED.unitCost]: price,
          });
          const line = await create(
            'custom_arrivals_lines_create',
            entered('2', 'CS', '24'),
            links,
          );
          const column = (id: string) =>
            '"' + physicalNameFor('column', id) + '"';
          const stored = async (recordId: string) =>
            (
              await pool.query(
                `SELECT trim_scale(${column(ENTERED.stockQuantity)})::text AS quantity,
                  ${column(ENTERED.stockUnit)} AS unit,
                  trim_scale(${column(ENTERED.stockCost)})::text AS cost,
                  trim_scale(${column(ENTERED.quantity)})::text AS entered
                FROM north_star_module."${physicalNameFor('table', ENTERED.line)}" WHERE record_id=$1`,
                [recordId],
              )
            ).rows[0];
          assert.deepEqual(
            await stored(line),
            { quantity: '48', unit: 'EA', cost: '1', entered: '2' },
            'the stock posting would read the entered figures',
          );
          const count = async () =>
            (
              await pool.query(
                `SELECT count(*)::int AS n FROM north_star_module."${physicalNameFor('table', ENTERED.line)}"`,
              )
            ).rows[0].n as number;
          const before = await count();
          await refuse(
            'custom_arrivals_lines_create',
            entered('0.5', 'CS', '24'),
            links,
            'UNIT_CONVERSION_NOT_EXACT',
            'half a case in a whole-number unit was rounded',
          );
          await refuse(
            'custom_arrivals_lines_create',
            entered('2', 'BOX', '24'),
            links,
            'UNIT_CONVERSION_UNAVAILABLE',
            'an unknown unit was stored',
          );
          const typed = await world
            .invoke('custom_arrivals_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                ...entered('2', 'CS', '24'),
                [ENTERED.stockCost]: '24',
              },
              relations: links,
            })
            .then(
              () => 'stored',
              (e: Error & { code?: string }) => e.code,
            );
          assert.ok(
            typed === 'UNIT_ENTRY_GROUP_INVALID' ||
              typed === 'MODULE_FIELD_UNSUPPORTED',
            'a clerk typed the cost per stock unit: ' + typed,
          );
          // A new price alone converts under the factor the line recorded.
          const repriced = await world.invoke('custom_arrivals_lines_update', {
            recordId: line,
            expectedRevision: 1,
            patch: { [ENTERED.unitCost]: '36' },
          });
          assert.equal(repriced.outcome, 'succeeded', JSON.stringify(repriced));
          assert.deepEqual(
            await stored(line),
            { quantity: '48', unit: 'EA', cost: '1.5', entered: '2' },
            'a new case price kept the old cost per each',
          );
          assert.equal(await count(), before, 'a refused line was stored');
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

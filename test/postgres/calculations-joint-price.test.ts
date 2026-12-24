// postgres-suite: postgres-301 (estimate 109 s)
/**
 * CALCULATIONS-JOINT-1 round 2: a calculation that sets the price per entered
 * unit on a receipt line. The cost per stock unit, which the stock posting
 * reads, is converted again from the price the calculation set.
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
import { ENTERED } from '../helpers/entered-units-fixture.js';
import { enteredPriceBlockApplication } from '../helpers/entered-price-block-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const field = (local: string) => `${ns}field.custom_${local}`;
const relation = (local: string) => `${ns}relation.custom_${local}`;

test(
  'a price per case that a calculation sets is the price the stored cost per each is converted from',
  { timeout: 900_000 },
  async () => {
    const tenantSlug = 'calculations-joint-price';
    const { authored, bindings } = enteredPriceBlockApplication();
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
                  trim_scale(${column(ENTERED.quantity)})::text AS entered,
                  trim_scale(${column(ENTERED.unitCost)})::text AS price
                FROM north_star_module."${physicalNameFor('table', ENTERED.line)}" WHERE record_id=$1`,
                [recordId],
              )
            ).rows[0];
          // Typed 24.00; the calculation sets 1 x 36 per case of 24.
          assert.deepEqual(
            await stored(line),
            {
              quantity: '48',
              unit: 'EA',
              cost: '1.5',
              entered: '2',
              price: '36',
            },
            'the stock cost was converted from a price the line no longer holds',
          );
          const updated = await world.invoke('custom_arrivals_lines_update', {
            recordId: line,
            expectedRevision: 1,
            patch: { [field('arrivals_lines_line_number')]: '2' },
          });
          assert.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
          assert.deepEqual(
            await stored(line),
            {
              quantity: '48',
              unit: 'EA',
              cost: '3',
              entered: '2',
              price: '72',
            },
            'an edit whose calculation set a new price kept the old stock cost',
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

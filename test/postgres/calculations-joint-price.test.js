"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-410 (estimate 176 s)
/**
 * CALCULATIONS-JOINT-1 round 2: a calculation that sets the price per entered
 * unit on a receipt line. The cost per stock unit, which the stock posting
 * reads, is converted again from the price the calculation set.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const entered_units_fixture_js_1 = require("../helpers/entered-units-fixture.js");
const entered_price_block_fixture_js_1 = require("../helpers/entered-price-block-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const field = (local) => `${ns}field.custom_${local}`;
const relation = (local) => `${ns}relation.custom_${local}`;
(0, node_test_1.default)('a price per case that a calculation sets is the price the stored cost per each is converted from', { timeout: 900_000 }, async () => {
    const tenantSlug = 'calculations-joint-price';
    const { authored, bindings } = (0, entered_price_block_fixture_js_1.enteredPriceBlockApplication)();
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings);
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'production');
        const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)(parsed.application.normalizedDefinitionBytes, true));
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const create = async (operation, values, relations = {}, company = true) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const result = await world.invoke(operation, {
                    recordId,
                    ...(company ? { legalEntityId: agent_world_js_1.COMPANY } : {}),
                    values,
                    relations,
                });
                strict_1.default.equal(result.outcome, 'succeeded', operation + ' ' + JSON.stringify(result));
                return recordId;
            };
            const location = await create('location_create', {
                [ns + 'field.location_code']: 'MAIN',
                [ns + 'field.location_name']: 'Main',
                [ns + 'field.location_type']: ns + 'option.warehouse',
            }, {}, false);
            const item = await create('item_create', {
                [ns + 'field.item_sku']: 'GLOVE',
                [ns + 'field.item_name']: 'Gloves',
                [ns + 'field.item_base_unit']: 'EA',
            }, {}, false);
            const unit = (code) => create('custom_unit_create', {
                [field('unit_code')]: code,
                [field('unit_name')]: code,
                [field('unit_places')]: '0',
            }, {}, false);
            const each = await unit('EA');
            const caseUnit = await unit('CS');
            await create('custom_unit_conversion_create', {
                [field('unit_conversion_name')]: 'Case of 24 gloves',
                [field('unit_conversion_stock_units')]: '24',
                [field('unit_conversion_entered_units')]: '1',
            }, {
                [relation('unit_conversion_from_unit')]: caseUnit,
                [relation('unit_conversion_to_unit')]: each,
                [relation('unit_conversion_item')]: item,
            });
            const request = await create('custom_source_requests_create', { [field('source_requests_name')]: 'Request 1' }, { [relation('source_requests_location')]: location });
            const requestLine = await create('custom_source_requests_lines_create', {
                [field('source_requests_lines_line_number')]: '1',
                [field('source_requests_lines_description')]: 'Gloves',
                [field('source_requests_lines_requested')]: '48',
                [field('source_requests_lines_unit')]: 'EA',
            }, {
                [relation('source_requests_lines_parent')]: request,
                [relation('source_requests_lines_product')]: item,
            });
            const receipt = await create('custom_arrivals_create', {
                [field('arrivals_name')]: 'Arrival 1',
                [field('arrivals_currency')]: 'CAD',
                [field('arrivals_received_at')]: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: '2026-12-01T09:00',
                    zone: 'America/Edmonton',
                },
            }, {
                [relation('arrivals_location')]: location,
                [relation('arrivals_source')]: request,
            });
            const links = {
                [relation('arrivals_lines_parent')]: receipt,
                [relation('arrivals_lines_product')]: item,
                [relation('arrivals_lines_stock_location')]: location,
                [relation('arrivals_lines_origin')]: requestLine,
            };
            let lineNumber = 0;
            const entered = (quantity, code, price) => ({
                [field('arrivals_lines_line_number')]: String(++lineNumber),
                [field('arrivals_lines_description')]: 'Gloves',
                [entered_units_fixture_js_1.ENTERED.quantity]: quantity,
                [entered_units_fixture_js_1.ENTERED.unit]: code,
                [entered_units_fixture_js_1.ENTERED.unitCost]: price,
            });
            const line = await create('custom_arrivals_lines_create', entered('2', 'CS', '24'), links);
            const column = (id) => '"' + (0, storage_js_1.physicalNameFor)('column', id) + '"';
            const stored = async (recordId) => (await pool.query(`SELECT trim_scale(${column(entered_units_fixture_js_1.ENTERED.stockQuantity)})::text AS quantity,
                  ${column(entered_units_fixture_js_1.ENTERED.stockUnit)} AS unit,
                  trim_scale(${column(entered_units_fixture_js_1.ENTERED.stockCost)})::text AS cost,
                  trim_scale(${column(entered_units_fixture_js_1.ENTERED.quantity)})::text AS entered,
                  trim_scale(${column(entered_units_fixture_js_1.ENTERED.unitCost)})::text AS price
                FROM north_star_module."${(0, storage_js_1.physicalNameFor)('table', entered_units_fixture_js_1.ENTERED.line)}" WHERE record_id=$1`, [recordId])).rows[0];
            // Typed 24.00; the calculation sets 1 x 36 per case of 24.
            strict_1.default.deepEqual(await stored(line), {
                quantity: '48',
                unit: 'EA',
                cost: '1.5',
                entered: '2',
                price: '36',
            }, 'the stock cost was converted from a price the line no longer holds');
            const updated = await world.invoke('custom_arrivals_lines_update', {
                recordId: line,
                expectedRevision: 1,
                patch: { [field('arrivals_lines_line_number')]: '2' },
            });
            strict_1.default.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
            strict_1.default.deepEqual(await stored(line), {
                quantity: '48',
                unit: 'EA',
                cost: '3',
                entered: '2',
                price: '72',
            }, 'an edit whose calculation set a new price kept the old stock cost');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

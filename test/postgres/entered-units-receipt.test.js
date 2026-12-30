"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-313 (estimate 357 s)
/**
 * INVENTORY-FOR-CUSTOM-APPS-1: an owner-built receipt entered in cases.
 * The line stores the stock quantity, the item's base unit and the cost per
 * stock unit that the receipt's stock posting reads, from the clerk's
 * quantity, unit and price per that unit, exactly or not at all.
 */
require("../helpers/use-orders-design.js");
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
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const field = (local) => `${ns}field.custom_${local}`;
const relation = (local) => `${ns}relation.custom_${local}`;
(0, node_test_1.default)('a receipt line entered in cases stores each, the item unit and the cost per each', { timeout: 900_000 }, async () => {
    const tenantSlug = 'entered-units';
    const { authored, bindings } = (0, entered_units_fixture_js_1.enteredUnitsApplication)();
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
            const refuse = async (operation, values, relations, code, claim) => strict_1.default.rejects(world.invoke(operation, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values,
                relations,
            }), (e) => e.code === code, claim);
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
            strict_1.default.deepEqual(await stored(line), {
                quantity: '48',
                unit: 'EA',
                cost: '1',
                entered: '2',
                price: '24',
            }, 'the stock posting would read the entered figures');
            const count = async () => (await pool.query(`SELECT count(*)::int AS n FROM north_star_module."${(0, storage_js_1.physicalNameFor)('table', entered_units_fixture_js_1.ENTERED.line)}"`)).rows[0].n;
            const before = await count();
            await refuse('custom_arrivals_lines_create', entered('0.5', 'CS', '24'), links, 'UNIT_CONVERSION_NOT_EXACT', 'half a case in a whole-number unit was rounded');
            await refuse('custom_arrivals_lines_create', entered('2', 'BOX', '24'), links, 'UNIT_CONVERSION_UNAVAILABLE', 'an unknown unit was stored');
            const typed = await world
                .invoke('custom_arrivals_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    ...entered('2', 'CS', '24'),
                    [entered_units_fixture_js_1.ENTERED.stockCost]: '24',
                },
                relations: links,
            })
                .then(() => 'stored', (e) => e.code);
            strict_1.default.ok(typed === 'UNIT_ENTRY_GROUP_INVALID' ||
                typed === 'MODULE_FIELD_UNSUPPORTED', 'a clerk typed the cost per stock unit: ' + typed);
            // A new price alone converts under the factor the line recorded.
            const repriced = await world.invoke('custom_arrivals_lines_update', {
                recordId: line,
                expectedRevision: 1,
                patch: { [entered_units_fixture_js_1.ENTERED.unitCost]: '36' },
            });
            strict_1.default.equal(repriced.outcome, 'succeeded', JSON.stringify(repriced));
            strict_1.default.deepEqual(await stored(line), {
                quantity: '48',
                unit: 'EA',
                cost: '1.5',
                entered: '2',
                price: '36',
            }, 'a new case price kept the old cost per each');
            strict_1.default.equal(await count(), before, 'a refused line was stored');
            const update = (recordId, expectedRevision, patch) => world.invoke('custom_arrivals_lines_update', {
                recordId,
                expectedRevision,
                patch,
            });
            const direct = {
                [entered_units_fixture_js_1.ENTERED.quantity]: null,
                [entered_units_fixture_js_1.ENTERED.unit]: null,
                [entered_units_fixture_js_1.ENTERED.stockQuantity]: '48',
            };
            // Clearing the entered pair to type the stock quantity directly
            // never rereads the price per case as a cost per each.
            const cleared = await update(line, 2, direct);
            strict_1.default.equal(cleared.outcome, 'succeeded', JSON.stringify(cleared));
            strict_1.default.deepEqual(await stored(line), {
                quantity: '48',
                unit: 'EA',
                cost: null,
                entered: null,
                price: null,
            }, 'a cleared line kept the price per case as the cost per each');
            // A price typed in the same write is kept and converts per each.
            const second = await create('custom_arrivals_lines_create', entered('2', 'CS', '24'), links);
            const typedPrice = await update(second, 1, {
                ...direct,
                [entered_units_fixture_js_1.ENTERED.unitCost]: '1',
            });
            strict_1.default.equal(typedPrice.outcome, 'succeeded', JSON.stringify(typedPrice));
            strict_1.default.deepEqual(await stored(second), {
                quantity: '48',
                unit: 'EA',
                cost: '1',
                entered: null,
                price: '1',
            }, 'the price typed with a direct stock quantity was discarded');
            // A new entered unit without a new price is refused: the old price
            // was per case, not per each.
            const third = await create('custom_arrivals_lines_create', entered('2', 'CS', '24'), links);
            await strict_1.default.rejects(update(third, 1, {
                [entered_units_fixture_js_1.ENTERED.quantity]: '48',
                [entered_units_fixture_js_1.ENTERED.unit]: 'EA',
            }), (e) => e.code === 'UNIT_ENTRY_GROUP_INVALID', 'a price per case was reread as a price per each');
            const repricedUnit = await update(third, 1, {
                [entered_units_fixture_js_1.ENTERED.quantity]: '48',
                [entered_units_fixture_js_1.ENTERED.unit]: 'EA',
                [entered_units_fixture_js_1.ENTERED.unitCost]: '1',
            });
            strict_1.default.equal(repricedUnit.outcome, 'succeeded', JSON.stringify(repricedUnit));
            strict_1.default.deepEqual(await stored(third), {
                quantity: '48',
                unit: 'EA',
                cost: '1',
                entered: '48',
                price: '1',
            }, 'a new unit with its own price did not convert');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a shipment line entered in cases stores each in the item unit, which is what its slip takes', { timeout: 900_000 }, async () => {
    const tenantSlug = 'entered-units-ship';
    const { authored, bindings } = (0, entered_units_fixture_js_1.enteredUnitsShipmentApplication)();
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
            const shipment = await create('custom_shipment_create', { [field('shipment_name')]: 'Shipment 1' }, { [relation('shipment_location')]: location });
            const line = await create('custom_shipment_lines_create', {
                [field('shipment_lines_line_number')]: '1',
                [field('shipment_lines_description')]: 'Gloves',
                [field('shipment_lines_entered_quantity')]: '2',
                [field('shipment_lines_entered_unit')]: 'CS',
            }, {
                [relation('shipment_lines_parent')]: shipment,
                [relation('shipment_lines_product')]: item,
            });
            const column = (local) => '"' + (0, storage_js_1.physicalNameFor)('column', field(local)) + '"';
            const row = (await pool.query(`SELECT trim_scale(${column('shipment_lines_shipped')})::text AS quantity,
                ${column('shipment_lines_unit')} AS unit
              FROM north_star_module."${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.custom_shipment_lines')}" WHERE record_id=$1`, [line])).rows[0];
            strict_1.default.deepEqual(row, { quantity: '48', unit: 'EA' }, 'a slip would take the entered cases as each');
            await strict_1.default.rejects(world.invoke('custom_shipment_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('shipment_lines_line_number')]: '2',
                    [field('shipment_lines_description')]: 'Gloves',
                    [field('shipment_lines_entered_quantity')]: '0.5',
                    [field('shipment_lines_entered_unit')]: 'CS',
                },
                relations: {
                    [relation('shipment_lines_parent')]: shipment,
                    [relation('shipment_lines_product')]: item,
                },
            }), (e) => e.code === 'UNIT_CONVERSION_NOT_EXACT', 'half a case was rounded on a shipment line');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

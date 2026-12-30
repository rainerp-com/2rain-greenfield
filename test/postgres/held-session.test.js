"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-371 (estimate 158 s)
/**
 * HELD-SESSION-2: a signed-in person's write holds their session row until it
 * ends. Every question the write asks meanwhile -- may this person override
 * the price, read the linked record, the total, the unit -- is decided on the
 * connection that holds the row, so the page never waits for itself.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const held_session_fixture_js_1 = require("../helpers/held-session-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const code = (expected) => (error) => {
    strict_1.default.equal(error.code, expected, String(error));
    return true;
};
/** Wait for a fact the database reports, at most fifteen seconds. */
async function until(fact) {
    const end = performance.now() + 15_000;
    while (!(await fact())) {
        strict_1.default.ok(performance.now() < end, 'the awaited fact never came');
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
}
(0, node_test_1.default)("a signed-in person's save never waits for the session row it holds", { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('held-session', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = (0, held_session_fixture_js_1.heldSessionApplication)();
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, (await (0, composed_application_runtime_js_1.ensureScope)(pool, 'held-session', 'production')).runtime, (0, serving_gateways_js_1.releasePolicyBindings)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
            .normalizedDefinitionBytes, true));
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'held-session', {
            compiledApplication,
        });
        const staff = await (0, held_session_fixture_js_1.signedIn)(pool, runtime, databaseUrl, String(connection.database));
        const save = (what, operation, input) => staff.settled(what, staff.world.invoke(operation, input));
        const custom = async (local, values, relations = {}, scoped = true) => {
            const result = await save(local, `custom_${local}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                ...(scoped ? { legalEntityId: agent_world_js_1.COMPANY } : {}),
                values,
                relations,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack;
        };
        const standard = async (local, values, relations = {}, scoped = false) => {
            const named = (kind, given) => Object.fromEntries(Object.entries(given).map(([name, value]) => [
                `${NS}:${kind}.${local}_${name}`,
                value,
            ]));
            const result = await save(local, `${local}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                ...(scoped ? { legalEntityId: agent_world_js_1.COMPANY } : {}),
                values: named('field', values),
                relations: named('relation', relations),
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack;
        };
        const override = (allowed) => pool.query(`UPDATE platform.current_policy_permission_grants
                SET revoked_at = CASE WHEN $2 THEN NULL ELSE transaction_timestamp() END
              WHERE permission_id = $1`, [`${NS}:permission.price_override`, allowed]);
        let typePrice;
        try {
            await t.test('typing a price over a looked-up price', async () => {
                const party = await standard('party', {
                    number: 'C-1',
                    name: 'Customer',
                });
                await standard('party_role', {
                    kind: `${NS}:option.customer`,
                    status: `${NS}:option.active`,
                }, { party: party.recordId });
                const item = await standard('item', {
                    sku: 'STEEL',
                    name: 'Steel',
                    base_unit: 'EA',
                    price_cad: '12.5',
                });
                const order = await standard('sales_order', {
                    customer_party_id: party.recordId,
                    order_date: new Date().toISOString(),
                    currency: 'CAD',
                    ship_to_name: 'Dock',
                    ship_to_street: '1 Main St',
                    ship_to_city: 'Calgary',
                    ship_to_region: 'AB',
                    ship_to_postal_code: 'T2P 0A1',
                    ship_to_country: 'Canada',
                }, {}, true);
                const line = (number, price) => save('typing a price', 'sales_order_line_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [`${NS}:field.sales_order_line_item_id`]: item.recordId,
                        [`${NS}:field.sales_order_line_unit_id`]: 'EA',
                        [`${NS}:field.sales_order_line_line_number`]: number,
                        [`${NS}:field.sales_order_line_ordered_quantity`]: '4',
                        [`${NS}:field.sales_order_line_unit_price`]: price,
                    },
                    relations: {
                        [`${NS}:relation.sales_order_line_order`]: order.recordId,
                    },
                });
                typePrice = line;
                const typed = await line('1', '13');
                strict_1.default.equal(typed.readBack.values[`${NS}:field.sales_order_line_price_basis`], 'override');
                strict_1.default.ok((await override(false)).rowCount);
                await strict_1.default.rejects(line('2', '13'), code('MODULE_RESOLVED_OVERRIDE_DENIED'), 'a price was typed without the permission');
                await override(true);
            });
            const pattern = await custom('pattern', {
                [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Pattern',
                [(0, line_fill_fixture_js_1.field)('pattern_batch')]: '4',
            });
            await custom('pattern_lines', {
                [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: 'Strip',
                [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: '2.5',
                [(0, line_fill_fixture_js_1.field)('pattern_lines_line_number')]: '1',
            }, { [line_fill_fixture_js_1.fill.sourceLines]: pattern.recordId });
            await t.test('filling lines whose rule reads a linked record', async () => {
                const sheet = await custom('sheet', {
                    [(0, line_fill_fixture_js_1.field)('sheet_name')]: 'Sheet',
                    [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: '9',
                }, { [line_fill_fixture_js_1.fill.sourceLink]: pattern.recordId });
                const preview = await staff.settled('the fill preview', staff.world.runtime.entry.run({ headers: {} }, (view) => runtime.operationGateway.previewLineFill(view, line_fill_fixture_js_1.fill.id, sheet.recordId)));
                const filled = await save('filling lines', 'custom_sheet_fill', preview.input);
                strict_1.default.equal(filled.outcome, 'succeeded');
                strict_1.default.equal(filled.capabilityResult.lines.length, 1);
            });
            await t.test('a rule that reads a total', async () => {
                const order = await custom('work_order', {
                    [(0, filtered_aggregates_fixture_js_1.o)('name')]: 'Frame',
                    [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10',
                    [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '100',
                });
                await custom('visit', {
                    [(0, filtered_aggregates_fixture_js_1.v)('status')]: 'Open',
                    [(0, filtered_aggregates_fixture_js_1.v)('hours')]: '5',
                    [(0, filtered_aggregates_fixture_js_1.v)('visit_date')]: '2026-03-05',
                }, { [filtered_aggregates_fixture_js_1.LINK]: order.recordId });
                const limit = (hours) => save('a rule over a total', 'custom_work_order_update', {
                    recordId: order.recordId,
                    expectedRevision: 1,
                    patch: { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: hours },
                });
                await strict_1.default.rejects(limit('4'), code('MODULE_VALIDATION_REFUSED'));
                strict_1.default.equal((await limit('5')).outcome, 'succeeded');
            });
            await t.test('a quantity entered in a unit', async () => {
                const { unit, owner } = measured_entry_fixture_js_1.cut;
                await custom('measure', {
                    [unit.codeId]: 'EA',
                    [unit.labelId]: 'Each',
                    [unit.placesId]: '0',
                }, {}, false);
                const spec = await custom('specification', {
                    [`${NS}:field.custom_specification_name`]: 'Fitting',
                    [owner.baseCodeId]: 'EA',
                });
                const ticket = await custom('cut_ticket', {
                    [`${NS}:field.custom_cut_ticket_name`]: 'Trial',
                    [measured_entry_fixture_js_1.cut.enteredCodeId]: 'EA',
                    [measured_entry_fixture_js_1.cut.enteredFieldId]: '2',
                }, { [owner.relationId]: spec.recordId });
                strict_1.default.match(String(ticket.values[measured_entry_fixture_js_1.cut.fieldId]), /^2(\.0+)?$/u);
            });
            await t.test('a session that ends while the save waits decides nothing', async () => {
                const lines = async () => (await pool.query(`SELECT count(*)::int AS n FROM platform.semantic_operation_receipts
                      WHERE action_id = $1`, [`${NS}:operation.sales_order_line_create`])).rows[0].n;
                const before = await lines();
                const clock = async (sql) => (await pool.query(sql)).rows[0].yes;
                await pool.query(`UPDATE platform.staff_sessions
                    SET absolute_deadline = clock_timestamp() + interval '4 seconds'`);
                // The save checks the session, then waits here for the policy
                // epoch, before it asks whether the price may be typed.
                const blocker = await pool.connect();
                try {
                    await blocker.query('BEGIN');
                    await blocker.query('SELECT 1 FROM platform.current_policy_epochs FOR UPDATE');
                    const saving = typePrice('3', '13').then(() => 'saved', (error) => error);
                    await until(() => clock(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'
                        AND query LIKE '%lock_current_policy_epoch%') AS yes`));
                    // Its row is held: nobody can end the session under the save.
                    const revoker = await pool.connect();
                    try {
                        await revoker.query("SET lock_timeout = '300ms'");
                        await strict_1.default.rejects(revoker.query('UPDATE platform.staff_sessions SET revoked_at = now()'), { code: '55P03' });
                    }
                    finally {
                        await revoker.query('RESET lock_timeout');
                        revoker.release();
                    }
                    await until(() => clock(`SELECT bool_and(clock_timestamp() > absolute_deadline) AS yes
                       FROM platform.staff_sessions`));
                    await blocker.query('ROLLBACK');
                    strict_1.default.match(String(await saving), /staff session expired/u, 'an expired session still decided inside its save');
                    strict_1.default.equal(await lines(), before);
                }
                finally {
                    await blocker.query('ROLLBACK');
                    blocker.release();
                }
                await pool.query(`UPDATE platform.staff_sessions SET revoked_at = now(),
                        absolute_deadline = now() + interval '11 hours'`);
                await strict_1.default.rejects(typePrice('4', '13'), /staff session (?:required|expired)/u);
            });
        }
        finally {
            await staff.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

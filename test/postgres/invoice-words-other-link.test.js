"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-270 (estimate 98 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL: a button that writes no words, and a billed
 * record that a person links to another product by an action of its own. The
 * change is in the record's history, so nothing but the comparison of links
 * can say that the typed words may be untrue now. Trips and products are a
 * test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const invoice_words_fixture_js_1 = require("../helpers/invoice-words-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('INVOICE-WORDS-1: typed words never stay beside a record that links to another thing now', { timeout: 600_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('invoice-words-other-link', async ({ connection, pool }) => {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, invoice_words_fixture_js_1.invoiceWordsApplication)([], {
            productChange: true,
        }),
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'invoice-words-other-link',
        port: 0,
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        const day = (await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone])).rows[0].day;
        const invoke = async (operation, input) => {
            const result = await world.invoke(operation, input);
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
        };
        const shared = async (local, values) => (await invoke(`custom_${local}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: {},
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                (0, invoice_words_fixture_js_1.field)(`${local}_${k}`),
                v,
            ])),
        })).readBack.recordId;
        const client = await shared('client', { name: 'Acme' });
        const chair = await shared('product', {
            name: 'Blue chair',
            code: 'CH-1',
        });
        const table = await shared('product', {
            name: 'Oak table',
            code: 'TB-2',
        });
        const revision = async (local, recordId) => (await world.read(`custom_${local}`, recordId)).revision;
        const trip = (await world.create('custom_trip', {
            name: 'Trip 1',
            currency: 'CAD',
            hours: '2',
            rate: '45',
            done_on: day,
        }, { client, product: chair })).recordId;
        await invoke('custom_trip_action_finish', {
            recordId: trip,
            expectedRevision: await revision('trip', trip),
        });
        const invoice = (await world.create('custom_invoice', {
            name: 'Trips',
            currency: 'CAD',
            period_from: day,
            period_to: day,
        }, { client })).recordId;
        const collect = async () => (await invoke('custom_invoice_collect_generate', {
            recordId: invoice,
            expectedRevision: await revision('invoice', invoice),
        })).capabilityResult.notes;
        /** The product of the trip, chosen and confirmed by a person. */
        const setProduct = async (target) => {
            const operationId = (0, invoice_words_fixture_js_1.id)('operation', invoice_words_fixture_js_1.SET_PRODUCT);
            const input = {
                recordId: trip,
                expectedRevision: await revision('trip', trip),
                target,
            };
            const { entry, operationGateway, operationMediation } = app.runtime;
            const result = await entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
            }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const lines = async () => (await pool.query(`SELECT line_id::text AS id FROM platform.open_item_supplied_lines
                  WHERE item_id=$1 AND released_at IS NULL`, [invoice])).rows;
        const said = async () => {
            const [only, ...rest] = await lines();
            strict_1.default.deepEqual(rest, []);
            const { recordId, values } = await world.read('custom_invoice_lines', only.id);
            return { recordId, item: values[(0, invoice_words_fixture_js_1.field)('invoice_lines_item')] };
        };
        strict_1.default.deepEqual(await collect(), []);
        const line = await said();
        strict_1.default.equal(line.item ?? null, null);
        await invoke('custom_invoice_lines_update', {
            recordId: line.recordId,
            expectedRevision: await revision('invoice_lines', line.recordId),
            patch: { [(0, invoice_words_fixture_js_1.field)('invoice_lines_item')]: 'To the hall' },
        });
        // A stage is no other thing: the words stay.
        await invoke('custom_trip_action_check', {
            recordId: trip,
            expectedRevision: await revision('trip', trip),
        });
        strict_1.default.deepEqual(await collect(), []);
        strict_1.default.equal((await said()).item, 'To the hall');
        await setProduct(table);
        strict_1.default.deepEqual(await collect(), [
            'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “To the hall”. Read the new words, and type yours again if they still fit.',
        ]);
        strict_1.default.equal((await said()).item ?? null, null);
    }
    finally {
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));

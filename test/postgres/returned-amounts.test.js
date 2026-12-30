"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-521 (estimate 330 s)
/**
 * EXT-FIELDS-1 (review round 1, B2) on PostgreSQL, through the Customize
 * service: an amount typed in CAD under a field that is rolled back never
 * comes back as USD, neither for a new change nor for one drafted before the
 * field was live. In CAD it comes back as it was typed. So does a text field
 * on a built-in type, after another change went live in between.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customer_rate_fixture_js_1 = require("../helpers/customer-rate-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const rate = (code) => ({
    ...customer_rate_fixture_js_1.OWN_RATE_FIELD,
    field: { ...customer_rate_fixture_js_1.OWN_RATE_FIELD.field, currency: { kind: 'fixed', code } },
});
const REFUSED = '"Own hourly rate" held amounts in CAD before it was taken away, and they would come back as amounts in USD. Choose another name.';
(0, node_test_1.default)('a rate typed in CAD never comes back in USD', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('returned-amounts', async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const options = { databaseUrl, tenantSlug: 'returned-amounts' };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const world = (0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, options.tenantSlug);
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const drafted = async (code) => {
                const draft = await service.draft(rate(code), 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                return draft.patchId;
            };
            const publish = async (patchId) => {
                await service.approve(patchId);
                const live = await service.activate(patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const customer = (0, node_crypto_1.randomUUID)();
            const held = async () => (await world.read('party', customer)).values[customer_rate_fixture_js_1.OWN_RATE];
            const early = await drafted('USD');
            const cad = await drafted('CAD');
            await publish(cad);
            const made = await world.invoke('party_create', {
                recordId: customer,
                values: {
                    [`${agent_world_js_1.NS}:field.party_number`]: 'C-85',
                    [`${agent_world_js_1.NS}:field.party_name`]: 'Account A',
                    [customer_rate_fixture_js_1.OWN_RATE]: '85',
                },
                relations: {},
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            strict_1.default.equal(Number(await held()), 85);
            await service.rollback();
            strict_1.default.equal(await held(), undefined);
            // Drafted before the field was live: refused where it is approved.
            await strict_1.default.rejects(service.approve(early), (error) => {
                strict_1.default.equal(error.message, REFUSED);
                return true;
            }, 'a change drafted earlier brings the CAD amounts back in USD');
            const again = await service.draft(rate('USD'), 'visualBuilder');
            strict_1.default.equal(again.status === 'refused' ? again.message : again.status, REFUSED, 'the CAD amounts come back in USD');
            // Another name is a new field; the same currency is the same field.
            const other = await service.draft({
                ...rate('USD'),
                field: { ...rate('USD').field, label: 'Own rate (US)' },
            }, 'visualBuilder');
            strict_1.default.equal(other.status, 'drafted', JSON.stringify(other));
            // Drafted again it is the change saved first; its review says what
            // comes back (ROLLBACK-DRIFT-2).
            const same = await drafted('CAD');
            strict_1.default.equal(same, cad);
            strict_1.default.match((await service.reviewChange(same)).renderedDiff, /comes back, because this was here and was taken away: “Own hourly rate” on Party\.$/u);
            await publish(same);
            strict_1.default.equal(Number(await held()), 85);
            // ROLLBACK-DRIFT-2: a text field on a built-in type is in its search
            // key. Taken back, it stops no later change, and returns as typed.
            const text = async (label) => {
                const draft = await service.draft({
                    kind: 'addField',
                    entity: `${agent_world_js_1.NS}:entity.party`,
                    field: { label, type: 'text' },
                }, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await publish(draft.patchId);
            };
            const gate = `${agent_world_js_1.NS}:field.custom_party_gate_code`;
            await text('Gate code');
            const second = (0, node_crypto_1.randomUUID)();
            const typed = await world.invoke('party_create', {
                recordId: second,
                values: {
                    [`${agent_world_js_1.NS}:field.party_number`]: 'C-86',
                    [`${agent_world_js_1.NS}:field.party_name`]: 'Account B',
                    [gate]: 'Blue 7',
                },
                relations: {},
            });
            strict_1.default.equal(typed.outcome, 'succeeded', JSON.stringify(typed));
            await service.rollback();
            await text('Door note');
            await text('Gate code');
            strict_1.default.equal((await world.read('party', second)).values[gate], 'Blue 7');
            const { rows } = await pool.query('SELECT (pg_database_size(current_database())/1048576)::int mb');
            console.log(`# database size ${String(rows[0].mb)} MB`);
        }
        finally {
            await close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-753 (estimate 90 s)
/**
 * FACTS-OF-DATES-1 on PostgreSQL: a company rule that asks whether a link of
 * the record is filled in. A hire that comes back with a loader named on it is
 * charged for cleaning; one without is not. The rule is told yes or no, never
 * which loader. Test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const company_rule_world_js_1 = require("../helpers/company-rule-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const f = (local) => `northstar.app:field.custom_${local}`;
const rule = (0, company_rule_fixture_js_1.cleaningRule)({
    steps: [(0, company_rule_fixture_js_1.chargeStep)()],
    block: {
        label: 'Loader rule',
        inputs: [{ key: 'named', label: 'A loader is named', type: 'boolean' }],
        body: 'return { charge: input.named };',
        examples: [
            { label: 'With', input: { named: true }, output: { charge: true } },
            { label: 'Without', input: { named: false }, output: { charge: false } },
        ],
    },
    use: {
        entityId: company_rule_fixture_js_1.HIRE,
        inputs: [{ port: 'named', fieldId: company_rule_fixture_js_1.HIRE_LOADER, link: 'filled' }],
        proposes: { transitionId: company_rule_fixture_js_1.RETURNED, position: 1, steps: [(0, company_rule_fixture_js_1.chargeStep)()] },
    },
});
(0, node_test_1.default)('a company rule is told whether a link is filled in', {
    timeout: 900_000,
}, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('when-then-rule', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: (0, company_rule_world_js_1.customerARelease)([rule]).compiled,
            databaseUrl,
            tenantSlug: 'when-then-rule',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database), databaseUrl, 'when-then-rule');
            const a = (0, company_rule_world_js_1.hirePresses)(runtime, world, pool, runtime.identity.tenantId);
            const client = (await world.invoke('custom_client_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [f('client_name')]: 'Acme' },
            })).readBack.recordId;
            const loader = (await world.create('custom_loader', { name: 'Loader 7' })).recordId;
            const hire = async (name, links) => (await world.create('custom_hire', {
                name,
                charge_quantity: '1',
                cleaning_price: '150',
                returned_on: '2026-12-23',
                currency: 'CAD',
            }, { client, ...links })).recordId;
            for (const [name, links, says, made] of [
                ['With', { loader }, /A loader is named yes\): asks for/u, 1],
                ['Without', {}, /A loader is named no\): nothing to add/u, 0],
            ]) {
                const id = await hire(name, links);
                const shown = await a.page('custom_hire', company_rule_fixture_js_1.RETURNED_OP, id);
                strict_1.default.equal(shown.statusCode, 200, shown.html);
                strict_1.default.match(shown.text, says);
                strict_1.default.ok((await shown.confirm()).statusCode < 400);
                strict_1.default.equal((await a.raised(id)).length, made);
                strict_1.default.equal(await a.stage('custom_hire', id), 'returned');
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

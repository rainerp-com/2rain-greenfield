"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-368 (estimate 159 s)
/**
 * BATCH-267, what COMPANY-RULES-1 and MANY-MAKERS-1 could not show alone: a
 * hire has two buttons that make an Extra charge, one from its parts and one
 * from its washing, and the company's rule asks for the washing. A charge of
 * 60.00 for parts stands already. The rule's 150.00 is still made, once, and
 * when the rule asks for nothing the page never advises to remove the parts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const company_rule_world_js_1 = require("../helpers/company-rule-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const id = (local) => `northstar.app:${local}`;
const field = (local) => id(`field.custom_${local}`);
const parent = (table) => id(`relation.custom_${table}_parent`);
const table = (entity, label) => ({
    kind: 'addLineTable',
    entity,
    label,
    fields: [
        { label: 'What', type: 'text' },
        { label: 'Amount', type: 'decimal', scale: 2 },
    ],
});
const button = (label, lines) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: company_rule_fixture_js_1.HIRE,
    target: {
        kind: 'create',
        entity: company_rule_fixture_js_1.CHARGE,
        backLink: id('relation.custom_extra_charge_hire'),
        header: [
            { from: field('hire_name'), to: field('extra_charge_name') },
            { from: field('hire_currency'), to: field('extra_charge_currency') },
            {
                from: id('relation.custom_hire_client'),
                to: id('relation.custom_extra_charge_client'),
            },
        ],
        lines: {
            from: parent(lines),
            to: parent('extra_charge_lines'),
            map: ['what', 'amount'].map((one) => ({
                from: field(`${lines}_${one}`),
                to: field(`extra_charge_lines_${one}`),
            })),
        },
        repeat: 'once',
    },
});
/** A's application without the button that copies no lines: that one stands for
 * every other button of the hire, so it is never beside a second one. */
const own = () => (0, company_rule_world_js_1.customerAChanges)().map((change) => {
    const set = change;
    return set.patches
        ? {
            ...change,
            patches: set.patches.filter(({ label }) => label !== 'Raise cleaning charge'),
        }
        : change;
});
/** The two buttons in place of the one the example draws. */
function release() {
    const more = [
        table(company_rule_fixture_js_1.CHARGE, 'Lines'),
        table(company_rule_fixture_js_1.HIRE, 'Parts'),
        table(company_rule_fixture_js_1.HIRE, 'Washing'),
        button('Charge parts', 'hire_lines'),
        button('Charge washing', 'hire_washing'),
    ];
    const { authored } = (0, company_rule_world_js_1.customerARelease)(more, own());
    const operationOf = (label) => authored.documentGenerations.find((one) => one.label === label).operationId;
    const washing = operationOf('Charge washing');
    const { step } = (0, company_rule_fixture_js_1.chargeStep)();
    return {
        parts: operationOf('Charge parts'),
        washing,
        compiled: (0, company_rule_world_js_1.customerARelease)([
            ...more,
            (0, company_rule_fixture_js_1.cleaningRule)({
                steps: [
                    (0, company_rule_fixture_js_1.proposed)('charge', washing, {
                        operationKind: step.operationKind,
                    }),
                ],
            }),
        ], own()).compiled,
    };
}
(0, node_test_1.default)('a rule asks for its own button’s charge: the one another button made neither stops it nor is named', { timeout: 900_000 }, async () => {
    const { compiled, parts, washing } = release();
    strict_1.default.notEqual(washing, company_rule_world_js_1.RAISE_OP);
    await (0, postgres_js_1.withEphemeralPostgres)('company-rule-two-buttons', async ({ connection, pool }) => {
        const { user, host, port, database } = connection;
        const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: compiled,
            databaseUrl,
            tenantSlug: 'rule-two',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(database), databaseUrl, 'rule-two');
            const a = (0, company_rule_world_js_1.hirePresses)(runtime, world, pool, runtime.identity.tenantId);
            const client = (await world.invoke('custom_client_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [field('client_name')]: 'Acme' },
            })).readBack.recordId;
            const hire = async (name, hours) => {
                const { recordId } = await world.create('custom_hire', { name, hours_used: hours, currency: 'CAD' }, { client });
                for (const [lines, what, amount] of [
                    ['custom_hire_lines', 'Filter', '60'],
                    ['custom_hire_washing', 'Wash', '150'],
                ])
                    await world.create(lines, { line_number: '1', what, amount }, { parent: recordId });
                await world.invoke(parts.replace(id('operation.'), ''), {
                    recordId,
                    expectedRevision: (await world.read('custom_hire', recordId))
                        .revision,
                });
                return recordId;
            };
            const amounts = async (recordId) => {
                const { rows } = await pool.query(`SELECT operation_id AS button FROM platform.docgen_raised_records
                WHERE source_record_id=$1 AND released_at IS NULL ORDER BY raised_at`, [recordId]);
                return rows.map(({ button }) => button);
            };
            const over = await hire('H-over', '251');
            strict_1.default.deepEqual(await amounts(over), [parts]);
            const shown = await a.page('custom_hire', company_rule_fixture_js_1.RETURNED_OP, over);
            strict_1.default.equal(shown.statusCode, 200, shown.html);
            strict_1.default.match(shown.text, /asks for “Charge washing”/u);
            strict_1.default.doesNotMatch(shown.text, /from an earlier press still stands/u);
            strict_1.default.ok((await shown.confirm()).statusCode < 400);
            strict_1.default.deepEqual(await amounts(over), [parts, washing], 'the parts charge kept the washing from being charged');
            // Reopened: now its own charge stands, and no second one is made.
            await world.invoke('custom_hire_action_reopen', {
                recordId: over,
                expectedRevision: (await world.read('custom_hire', over)).revision,
            });
            const again = await a.page('custom_hire', company_rule_fixture_js_1.RETURNED_OP, over);
            strict_1.default.match(again.text, /from an earlier press still stands/u);
            strict_1.default.ok((await again.confirm()).statusCode < 400);
            strict_1.default.deepEqual(await amounts(over), [parts, washing]);
            const under = await hire('H-under', '249');
            const less = await a.page('custom_hire', company_rule_fixture_js_1.RETURNED_OP, under);
            strict_1.default.match(less.text, /nothing to add\./u);
            strict_1.default.doesNotMatch(less.text, /still stands|Open it to remove it/u, 'the page advises to remove what another button made');
            strict_1.default.ok((await less.confirm()).statusCode < 400);
            strict_1.default.deepEqual(await amounts(under), [parts]);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-335 (estimate 137 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, the template path: an approved
 * calculation is used on the LINE record type of a tenant-built rental
 * contract (it reads a line's item and sets the line's item code on every
 * save, and its guard refuses a forbidden item). One header create, through
 * the real create operation, inserts a published template member line and an
 * entered template line; each is stored with its calculated value. A
 * template line whose guard is false refuses the whole create, and neither
 * the header nor any line is stored.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_template_binding_js_1 = require("../../packages/customization/src/record-template-binding.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ITEM_CODE = (0, line_totals_fixture_js_1.l)('item_code');
const GUARD_MESSAGE = 'A forbidden item cannot be rented.';
const ITEM_RULES = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'rental-item-rules',
    label: 'Rental item rules',
    description: 'The item code is the item in capitals; a forbidden item is refused.',
    inputs: [{ key: 'item', label: 'Item', type: 'text' }],
    outputs: [
        { key: 'code', label: 'Item code', type: 'text' },
        { key: 'allowed', label: 'Allowed', type: 'boolean' },
    ],
    body: "return { code: input.item.toUpperCase(), allowed: input.item !== 'Forbidden' };",
    examples: [
        {
            label: 'An excavator',
            input: { item: 'Excavator' },
            output: { code: 'EXCAVATOR', allowed: true },
        },
        {
            label: 'A forbidden item',
            input: { item: 'Forbidden' },
            output: { code: 'FORBIDDEN', allowed: false },
        },
    ],
    uses: [
        {
            entityId: line_totals_fixture_js_1.LINES,
            inputs: [{ port: 'item', fieldId: (0, line_totals_fixture_js_1.l)('item') }],
            sets: [{ port: 'code', fieldId: ITEM_CODE, when: 'always' }],
            guards: [{ port: 'allowed', message: GUARD_MESSAGE }],
        },
    ],
});
/** The template rental contract, its lines with an item code, and the block. */
function authoredWithBlock() {
    const authored = (0, line_totals_fixture_js_1.variantAuthored)([{ label: 'Item code', type: 'text' }]);
    const injected = (0, line_totals_fixture_js_1.rentalContractAuthored)({
        template: true,
        maximumLines: 200,
    });
    for (const key of [
        'createOnlyFields',
        'derivedDecimals',
        'rollups',
        'formulaRules',
    ])
        authored[key] = injected[key];
    authored.logicBlocks = [
        { ...ITEM_RULES, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(ITEM_RULES) },
    ];
    return authored;
}
const rows = async (pool, table) => Number((await pool.query(`SELECT count(*) AS n FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)}`)).rows[0]?.n);
(0, node_test_1.default)('template lines run the calculation and its guard on every line a create inserts', { timeout: 900_000 }, async () => {
    const tenantSlug = 'logic-block-template-lines';
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authoredWithBlock());
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const { read } = (0, line_totals_suite_js_1.arrange)(world);
            // The template binding is activated through Customize, whose
            // admission has the verifier connection template verification needs.
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug,
                compiledApplication: compiledApplication,
            });
            try {
                const offers = (await opened.service.targets()).templateBindings;
                const offer = offers.find((entry) => entry.frame.formId === line_totals_fixture_js_1.TEMPLATE_FORM);
                strict_1.default.ok(offer, 'the rental form offers no template binding');
                const drafted = await opened.service.draft((0, record_template_binding_js_1.draftTemplateBinding)(offers, {
                    formId: line_totals_fixture_js_1.TEMPLATE_FORM,
                    contextId: null,
                    required: false,
                    lifecycle: 'active',
                    fields: offer.columns.map((column) => ({
                        fieldId: column.fieldId,
                        copyEligible: true,
                    })),
                }), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
            }
            finally {
                await opened.close();
            }
            const library = runtime.recordTemplates;
            const run = (work) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, work);
            const target = { company: agent_world_js_1.COMPANY, form: line_totals_fixture_js_1.TEMPLATE_FORM };
            const review = await run((view) => library.review(view, target, null, 0, {
                version: 1,
                label: 'Standard hire',
                columns: [{ fieldId: (0, line_totals_fixture_js_1.l)('item'), caption: 'Item' }],
                members: [
                    {
                        key: 'delivery',
                        kind: 'row',
                        caption: 'Delivery',
                        cells: { [(0, line_totals_fixture_js_1.l)('item')]: 'Delivery' },
                    },
                ],
            }));
            const published = await run((view) => library.publish(view, review.reviewId, review.digest));
            await run((view) => library.assign(view, target, 'wholeType', 0, published.revisionId));
            // One create inserts the template's member line and an entered
            // template line under the new header.
            const create = async (item) => {
                const entered = (0, node_crypto_1.randomUUID)();
                const input = {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    relations: {},
                    values: { [(0, line_totals_fixture_js_1.h)('name')]: 'Templated hire', [(0, line_totals_fixture_js_1.h)('currency')]: 'USD' },
                    templateLines: [
                        {
                            recordId: entered,
                            values: {
                                [(0, line_totals_fixture_js_1.l)('item')]: item,
                                [(0, line_totals_fixture_js_1.l)('days')]: '2',
                                [(0, line_totals_fixture_js_1.l)('daily_rate')]: '15',
                                // Typed into the calculated field: it does not count.
                                [ITEM_CODE]: 'typed',
                            },
                        },
                    ],
                };
                const key = (0, node_crypto_1.randomUUID)();
                await run((view) => library.prepareCreate(view, line_totals_fixture_js_1.TEMPLATE_FORM, key, input));
                const created = await world.invoke('custom_rental_contract_create', input, { idempotencyKey: key });
                return { created, input, entered };
            };
            const { created, input, entered } = await create('Excavator');
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const pin = await run((view) => library.application(view, target, input.recordId));
            const member = pin?.memberRows.delivery;
            strict_1.default.ok(member, JSON.stringify(pin));
            strict_1.default.equal((await read(member)).values[ITEM_CODE], 'DELIVERY', 'a template line was stored without its calculated value');
            strict_1.default.equal((await read(entered)).values[ITEM_CODE], 'EXCAVATOR', 'a template line was stored without its calculated value');
            // A template line whose guard is false refuses the whole create:
            // neither the header nor any line is stored.
            const headerTable = await (0, line_totals_suite_js_1.tableHolding)(pool, input.recordId);
            const lineTable = await (0, line_totals_suite_js_1.tableHolding)(pool, entered);
            const headersBefore = await rows(pool, headerTable);
            const linesBefore = await rows(pool, lineTable);
            await strict_1.default.rejects(create('Forbidden'), { code: 'MODULE_LOGIC_GUARD_REFUSED', message: GUARD_MESSAGE }, 'a template line skipped the guard');
            strict_1.default.equal(await rows(pool, headerTable), headersBefore, 'a template line skipped the guard');
            strict_1.default.equal(await rows(pool, lineTable), linesBefore, 'a template line skipped the guard');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

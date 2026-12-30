"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-271 (estimate 97 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, line fill: an approved calculation is used
 * on the line record type a line fill creates. It reads the amount the fill
 * scales from the source, sets a second ordinary field of the line on every
 * save, and guards the amount. Line fill writes each line through the one
 * shared preparation site (`applyLogicBlocksToWrite`), so every filled line
 * carries the calculated value, and a filled line whose guard is false
 * refuses the whole fill: no line is stored.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const postgres_js_1 = require("../helpers/postgres.js");
const LINES = (0, line_fill_fixture_js_1.id)('entity', 'sheet_lines');
const GUARD_MESSAGE = 'A filled line is at most 100.00.';
/** Doubles each line's amount, and allows at most 100.00 on a line. */
const LINE_CHECK = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'sheet-line-check',
    label: 'Sheet line check',
    description: 'Doubles the line amount into Doubled; a line amount above 100.00 is refused.',
    inputs: [{ key: 'amount', label: 'Amount (cents)', type: 'integer' }],
    outputs: [
        { key: 'allowed', label: 'Allowed', type: 'boolean' },
        { key: 'doubled', label: 'Doubled (cents)', type: 'integer' },
    ],
    body: 'return { allowed: input.amount <= 10000, doubled: input.amount * 2 };',
    examples: [
        {
            label: 'A small line',
            input: { amount: 563 },
            output: { allowed: true, doubled: 1126 },
        },
        {
            label: 'A line over the limit',
            input: { amount: 12500 },
            output: { allowed: false, doubled: 25000 },
        },
    ],
    uses: [
        {
            entityId: LINES,
            inputs: [
                { port: 'amount', fieldId: (0, line_fill_fixture_js_1.field)('sheet_lines_amount'), decimals: 2 },
            ],
            sets: [
                {
                    port: 'doubled',
                    fieldId: (0, line_fill_fixture_js_1.field)('sheet_lines_doubled'),
                    when: 'always',
                    decimals: 2,
                },
            ],
            guards: [{ port: 'allowed', message: GUARD_MESSAGE }],
        },
    ],
});
(0, node_test_1.default)('line fill runs the calculation and its guard on every line it creates', { timeout: 900_000 }, async () => {
    const slug = 'logic-block-line-fill';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const fixture = (0, line_fill_fixture_js_1.fillFixture)(false, {}, [
            {
                kind: 'addField',
                entity: LINES,
                field: { label: 'Doubled', type: 'decimal', scale: 2 },
            },
            { kind: 'saveLogicBlock', block: LINE_CHECK },
        ]);
        const blocks = fixture.authored
            .logicBlocks;
        strict_1.default.equal(blocks?.length, 1, 'the block was not saved on the app');
        const authored = {
            ...fixture.authored,
            logicBlocks: [
                { ...LINE_CHECK, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(LINE_CHECK) },
            ],
        };
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, fixture.bindings);
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, slug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const preview = (record) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.operationGateway.previewLineFill(view, line_fill_fixture_js_1.fill.id, record));
            const pattern = (await world.invoke('custom_pattern_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Pattern',
                    [(0, line_fill_fixture_js_1.field)('pattern_batch')]: '4',
                },
            })).readBack.recordId;
            for (const number of [1, 2, 3])
                await world.invoke('custom_pattern_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: 'Strip',
                        [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: '2.5',
                        [(0, line_fill_fixture_js_1.field)('pattern_lines_line_number')]: String(number),
                    },
                    relations: { [line_fill_fixture_js_1.fill.sourceLines]: pattern },
                });
            const sheet = async (ordered) => (await world.invoke('custom_sheet_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('sheet_name')]: 'Sheet',
                    [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: ordered,
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLink]: pattern },
            })).readBack.recordId;
            // 9 ordered from a batch of 4: each line is 2.5 x 9 / 4 = 5.63.
            const target = await sheet('9');
            const reviewed = await preview(target);
            strict_1.default.equal(reviewed.rows.length, 3);
            strict_1.default.equal(reviewed.rows[0]?.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '5.63');
            const receipt = await world.invoke('custom_sheet_fill', reviewed.input);
            strict_1.default.equal(receipt.outcome, 'succeeded');
            const generated = receipt.capabilityResult
                .lines;
            strict_1.default.equal(generated.length, 3);
            const table = await (0, line_totals_suite_js_1.tableHolding)(pool, generated[0]);
            // Archiving runs no calculation: its read-back is what the fill
            // stored on each line.
            const stored = [];
            for (const recordId of generated)
                stored.push((await world.invoke('custom_sheet_lines_archive', {
                    recordId,
                    expectedRevision: 1,
                })).readBack.values[(0, line_fill_fixture_js_1.field)('sheet_lines_doubled')]);
            strict_1.default.deepEqual(stored, ['11.26', '11.26', '11.26'], 'line fill stored a line without its calculated value');
            // 200 ordered from a batch of 4: each line is 125.00, over the
            // guard's limit; the whole fill is refused and stores no line.
            const over = await sheet('200');
            const overReview = await preview(over);
            strict_1.default.equal(overReview.rows[0]?.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '125');
            const count = async () => Number((await pool.query(`SELECT count(*) AS n FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)}`)).rows[0]?.n);
            const before = await count();
            await strict_1.default.rejects(world.invoke('custom_sheet_fill', overReview.input), { code: 'MODULE_LOGIC_GUARD_REFUSED', message: GUARD_MESSAGE }, 'line fill skipped the guard');
            strict_1.default.equal(await count(), before, 'line fill skipped the guard');
            // Nothing was claimed: the refused target still reviews as empty.
            strict_1.default.equal((await preview(over)).rows.length, 3);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

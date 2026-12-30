"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-237 (estimate 76 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, header-driven line re-derivation: an
 * approved logic block used on a LINE type reads the line's derived value
 * (quantity required = quantity per x the header quantity, G16-LINKED-READS-S2)
 * and sets an ordinary line field (the issue quantity, with a tenth more for
 * scrap), guarded by a bound on the quantity required. A header edit that
 * re-derives its lines runs the block on each re-derived line inside the same
 * transaction (`rederiveLine` -> `prepareMutationOnClient` ->
 * `applyLogicBlocksToWrite`): the calculated field follows the new derived
 * value, and a re-derivation past the guard refuses the header edit whole.
 *
 * Rental is a test case only: every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const linked_reads_s2_fixture_js_1 = require("../helpers/linked-reads-s2-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const without_document_posting_js_1 = require("../helpers/without-document-posting.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
/** The ordinary line field the block sets. */
const ISSUE = (0, line_totals_fixture_js_1.l)('issue_quantity');
const ISSUE_BLOCK = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'line-issue-quantity',
    label: 'Line issue quantity',
    description: 'Issues the quantity required plus a tenth for scrap (rounded up to the hundredth); a line may require at most 100.',
    inputs: [
        { key: 'required', label: 'Required (hundredths)', type: 'integer' },
    ],
    outputs: [
        { key: 'issue', label: 'Issue quantity (hundredths)', type: 'integer' },
        { key: 'allowed', label: 'Within the limit', type: 'boolean' },
    ],
    body: 'return { issue: input.required + Math.ceil(input.required / 10), allowed: input.required <= 10000 };',
    examples: [
        {
            label: 'Ten required',
            input: { required: 1000 },
            output: { issue: 1100, allowed: true },
        },
        {
            label: 'A hundred and fifty required',
            input: { required: 15000 },
            output: { issue: 16500, allowed: false },
        },
    ],
    uses: [
        {
            entityId: linked_reads_s2_fixture_js_1.LINES,
            inputs: [{ port: 'required', fieldId: linked_reads_s2_fixture_js_1.REQUIRED, decimals: 2 }],
            sets: [
                {
                    port: 'issue',
                    fieldId: ISSUE,
                    when: 'always',
                    decimals: 2,
                    minimum: 0,
                },
            ],
            guards: [{ port: 'allowed', message: 'A line may require at most 100.' }],
        },
    ],
});
/**
 * The S2 fixture's header and line patches, the line table with one more
 * ordinary field (the issue quantity), the S2 derived values, and the block.
 */
function rederiveAuthored() {
    (0, line_totals_fixture_js_1.patchedAuthored)();
    const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
    const result = customization.applyCustomizationPatches(base, [
        {
            ...line_totals_fixture_js_1.contractType,
            fields: [
                ...line_totals_fixture_js_1.contractType.fields,
                { label: 'Quantity', type: 'decimal', scale: 2 },
                { label: 'Planned', type: 'decimal', scale: 2 },
                {
                    label: 'Cost rate',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                },
            ],
        },
        {
            ...line_totals_fixture_js_1.lineTable,
            fields: [
                ...line_totals_fixture_js_1.lineTable.fields,
                { label: 'Quantity per', type: 'decimal', scale: 2 },
                { label: 'Required', type: 'decimal', scale: 2 },
                { label: 'Planned required', type: 'decimal', scale: 2 },
                { label: 'Issue quantity', type: 'decimal', scale: 2 },
            ],
        },
        ...linked_reads_s2_fixture_js_1.MEMBERS,
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    return {
        ...authored,
        logicBlocks: [{ ...ISSUE_BLOCK, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(ISSUE_BLOCK) }],
    };
}
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)}`;
const column = (fieldId) => (0, storage_js_1.physicalNameFor)('column', fieldId);
(0, node_test_1.default)('a header edit that re-derives a line recomputes its calculated field and meets its guard', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-rederive', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = rederiveAuthored();
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'logic-block-rederive', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const header = async (quantity) => {
                const result = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.h)('name')]: 'Work order',
                        [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                        [linked_reads_s2_fixture_js_1.QUANTITY]: quantity,
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            let number = 0;
            const addLine = async (headerId, per) => {
                const result = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: String(++number),
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Steel',
                        [linked_reads_s2_fixture_js_1.QUANTITY_PER]: per,
                        // Typed, but the block sets it on every save.
                        [ISSUE]: '1',
                    },
                    relations: { [linked_reads_s2_fixture_js_1.PARENT]: headerId },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const lineRows = async (ids) => Promise.all(ids.map(async (recordId) => {
                const row = await pool.query(`SELECT ${column(linked_reads_s2_fixture_js_1.REQUIRED)}::text AS required,
                          ${column(ISSUE)}::text AS issue,
                          revision
                     FROM ${table(linked_reads_s2_fixture_js_1.LINES)} WHERE record_id = $1`, [recordId]);
                return [
                    canonical(row.rows[0]?.required ?? null),
                    canonical(row.rows[0]?.issue ?? null),
                    Number(row.rows[0]?.revision),
                ];
            }));
            const headerRow = async (recordId) => {
                const row = await pool.query(`SELECT ${column(linked_reads_s2_fixture_js_1.QUANTITY)}::text AS quantity, revision
                 FROM ${table(linked_reads_s2_fixture_js_1.CONTRACT)} WHERE record_id = $1`, [recordId]);
                return [
                    canonical(row.rows[0]?.quantity ?? null),
                    Number(row.rows[0]?.revision),
                ];
            };
            const editHeader = async (recordId, quantity) => {
                const current = await world.read('custom_rental_contract', recordId);
                return world.invoke('custom_rental_contract_update', {
                    recordId,
                    expectedRevision: current.revision,
                    patch: { [linked_reads_s2_fixture_js_1.QUANTITY]: quantity },
                });
            };
            // On create, the block reads the derived quantity required.
            const order = await header('10');
            const ids = [
                (await addLine(order.recordId, '1')).recordId,
                (await addLine(order.recordId, '2')).recordId,
            ];
            strict_1.default.deepEqual(await lineRows(ids), [
                ['10', '11', 1],
                ['20', '22', 1],
            ]);
            // A header edit re-derives each line; the block recomputes the
            // calculated field from the new derived value in the same commit.
            const edited = await editHeader(order.recordId, '4');
            strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
            strict_1.default.deepEqual(await lineRows(ids), [
                ['4', '4.4', 2],
                ['8', '8.8', 2],
            ], 'a re-derived line kept a stale calculated value');
            const settledHeader = await headerRow(order.recordId);
            strict_1.default.equal(settledHeader[0], '4');
            // A header edit that would re-derive a line past the guard is
            // refused whole; neither the header nor any line changes.
            await strict_1.default.rejects(() => editHeader(order.recordId, '60'), (error) => {
                strict_1.default.equal(error.code, 'MODULE_LOGIC_GUARD_REFUSED', 'line re-derivation skipped the guard');
                strict_1.default.equal(error.message, 'A line may require at most 100.');
                return true;
            }, 'line re-derivation skipped the guard');
            strict_1.default.deepEqual(await headerRow(order.recordId), settledHeader, 'line re-derivation skipped the guard');
            strict_1.default.deepEqual(await lineRows(ids), [
                ['4', '4.4', 2],
                ['8', '8.8', 2],
            ], 'line re-derivation skipped the guard');
        }
        finally {
            await runtime.close();
        }
    });
});

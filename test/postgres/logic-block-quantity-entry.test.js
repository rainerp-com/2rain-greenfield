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
// postgres-suite: postgres-383 (estimate 149 s)
/**
 * SANDBOXED-LOGIC-2 third review on PostgreSQL: an approved calculation that
 * sets a line's measured quantity (the entered amount and its unit), on a
 * line type that also carries a two-step formula chain:
 *
 *   Required   = Quantity per x the header's Quantity      (block input)
 *   Net price  = Unit price x the header's Factor          (header-derived)
 *   Amount     = Net price x the entered amount            (block-set)
 *   Tax        = Amount x 0.1                              (third step)
 *
 * The block packs the required count: by the each below twelve, by the box
 * of twelve from twelve. The base quantity and its evidence follow the
 * block's entered amount and unit through the platform's own conversion
 * (review follow-up 2: the quantity entry is prepared again after the block,
 * on create and on an edit). A formula may not read the base quantity of an
 * entry whose base unit its header names (`invalidQuantityEntry`, the
 * compiler refuses it), so the amount reads the entered amount the block
 * sets. A header edit that changes both the Factor and the Quantity
 * re-derives the line (review L-A): the stored amount is the NEW net price
 * times the NEW entered amount, never the old net price times the new
 * amount. A second header edit whose correct new amount equals the stored
 * one (half the quantity at double the price) stores that amount and the tax
 * read from it, never the amount (and tax) the header's re-derive computed
 * from the old quantity before the block ran (fourth review). Each assertion names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 *
 * Packing is a test case only: every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const linked_reads_s2_fixture_js_1 = require("../helpers/linked-reads-s2-fixture.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const HEADER = `${NS}:entity.custom_specification`;
const LINES = `${NS}:entity.custom_specification_lines`;
const hf = (slug) => `${NS}:field.custom_specification_${slug}`;
const lf = (slug) => `${NS}:field.custom_specification_lines_${slug}`;
const QUANTITY = hf('quantity');
const FACTOR = hf('factor');
const QUANTITY_PER = lf('quantity_per');
const REQUIRED = lf('required');
const UNIT_PRICE = lf('unit_price');
const NET_PRICE = lf('net_price');
const AMOUNT = lf('amount');
const TAX = lf('tax');
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left,
    right,
});
const field = (fieldId) => ({ kind: 'field', fieldId });
/** Review L-A: the re-derived line kept the old net price in its amount. */
const STALE_CHAIN = 'a re-derived line stored its amount from the old header-derived net price';
/** Review follow-up 2: the quantity entry was not prepared after the block. */
const STALE_BASE = 'the base quantity did not follow the quantity a calculation set';
/**
 * Fourth review (L-A remainder): a recomputed amount equal to the stored one
 * left the header re-derive's pre-block amount (old quantity) in the write,
 * and the tax reading it kept the value computed from that amount.
 */
const STALE_CARRIED = 'a re-derived line kept the amount its header re-derive computed from the old quantity';
function quantityAuthored() {
    const { authored: measured, entry } = (0, measured_entry_fixture_js_1.measuredTemplateFixture)();
    const parent = entry.owner.relationId;
    // A line editor shows at most fifteen fields and the quantity entry uses
    // thirteen; its nine evidence fields are platform outputs nobody types, so
    // the fixture takes them off the editor (they stay on the line) to make
    // room for the five fields this scenario adds.
    const evidence = new Set(Object.values(entry.evidence));
    for (const surface of measured.surfaces) {
        const editor = surface.documentEditor;
        if (editor?.parentRelationId === parent)
            editor.lineFields = editor.lineFields.filter((f) => !evidence.has(f.fieldId));
    }
    const decimal = (label) => ({ label, type: 'decimal', scale: 2 });
    const result = customization.applyCustomizationPatches(measured, [
        ...[decimal('Quantity'), decimal('Factor')].map((f) => ({
            kind: 'addField',
            entity: HEADER,
            field: f,
        })),
        ...[
            decimal('Quantity per'),
            decimal('Required'),
            decimal('Unit price'),
            decimal('Net price'),
            decimal('Amount'),
            decimal('Tax'),
        ].map((f) => ({ kind: 'addField', entity: LINES, field: f })),
        (0, linked_reads_s2_fixture_js_1.derived)(LINES, REQUIRED, times(field(QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(QUANTITY, parent))),
        (0, linked_reads_s2_fixture_js_1.derived)(LINES, NET_PRICE, times(field(UNIT_PRICE), (0, linked_reads_s2_fixture_js_1.headerPath)(FACTOR, parent))),
        (0, linked_reads_s2_fixture_js_1.derived)(LINES, AMOUNT, times(field(NET_PRICE), field(entry.enteredFieldId))),
        (0, linked_reads_s2_fixture_js_1.derived)(LINES, TAX, times(field(AMOUNT), { kind: 'decimalLiteral', value: '0.1' })),
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const block = index_js_1.LogicBlockDefinitionSchema.parse({
        logicBlockId: 'line-pack-size',
        label: 'Line pack size',
        description: 'Packs the required count (rounded up): by the each below twelve, by the box of twelve from twelve.',
        inputs: [
            { key: 'required', label: 'Required (hundredths)', type: 'integer' },
        ],
        outputs: [
            { key: 'count', label: 'Entered count', type: 'integer' },
            { key: 'unit', label: 'Entered unit', type: 'text' },
        ],
        body: 'const each = Math.ceil(input.required / 100); return each >= 12 ? { count: Math.ceil(each / 12), unit: "BOX" } : { count: each, unit: "EA" };',
        examples: [
            {
                label: 'Six required',
                input: { required: 600 },
                output: { count: 6, unit: 'EA' },
            },
            {
                label: 'Twenty-four required',
                input: { required: 2400 },
                output: { count: 2, unit: 'BOX' },
            },
        ],
        uses: [
            {
                entityId: LINES,
                inputs: [{ port: 'required', fieldId: REQUIRED, decimals: 2 }],
                sets: [
                    {
                        port: 'count',
                        fieldId: entry.enteredFieldId,
                        when: 'always',
                        decimals: 0,
                    },
                    { port: 'unit', fieldId: entry.enteredCodeId, when: 'always' },
                ],
                guards: [],
            },
        ],
    });
    const authored = {
        ...result.authored,
        logicBlocks: [{ ...block, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block) }],
    };
    return { authored, bindings: result.permissionBindings, entry, parent };
}
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)}`;
const column = (fieldId) => (0, storage_js_1.physicalNameFor)('column', fieldId);
(0, node_test_1.default)('a calculation that sets a line quantity: the base follows it on create and edit, and a header re-derivation stores the new chain', { timeout: 900_000 }, async () => {
    const { authored, bindings, entry: b, parent } = quantityAuthored();
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-quantity-entry', async ({ connection, pool }) => {
        const tenantSlug = 'logic-block-quantity-entry';
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings);
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'production');
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
            .normalizedDefinitionBytes, true));
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const u = b.unit, c = b.conversion;
            const unit = async (code) => {
                const created = await world.invoke('custom_measure_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [u.labelId]: code,
                        [u.codeId]: code,
                        [u.placesId]: '0',
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return created.readBack.recordId;
            };
            const each = await unit('EA');
            const box = await unit('BOX');
            const ratio = await world.invoke('custom_ratio_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                relations: { [c.fromRelationId]: box, [c.toRelationId]: each },
                values: {
                    [`${NS}:field.custom_ratio_name`]: 'Box of twelve',
                    [c.numeratorId]: '12',
                    [c.denominatorId]: '1',
                },
            });
            strict_1.default.equal(ratio.outcome, 'succeeded', JSON.stringify(ratio));
            const header = await world.invoke('custom_specification_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [hf('name')]: 'Order',
                    [b.owner.baseCodeId]: 'EA',
                    [QUANTITY]: '2',
                    [FACTOR]: '1.5',
                },
            });
            strict_1.default.equal(header.outcome, 'succeeded', JSON.stringify(header));
            const headerId = header.readBack.recordId;
            const lineRow = async (recordId) => {
                const row = await pool.query(`SELECT ${[
                    REQUIRED,
                    b.enteredFieldId,
                    b.enteredCodeId,
                    b.fieldId,
                    b.baseCodeId,
                    b.evidence.numerator,
                    b.evidence.denominator,
                    NET_PRICE,
                    AMOUNT,
                    TAX,
                ]
                    .map((id, i) => `${column(id)}::text AS c${i}`)
                    .join(', ')}
                 FROM ${table(LINES)} WHERE record_id = $1`, [recordId]);
                const r = row.rows[0] ?? {};
                return {
                    required: canonical(r.c0 ?? null),
                    entered: canonical(r.c1 ?? null),
                    unit: r.c2 ?? null,
                    base: canonical(r.c3 ?? null),
                    baseUnit: r.c4 ?? null,
                    ratio: `${String(r.c5 ?? null)}/${String(r.c6 ?? null)}`,
                    net: canonical(r.c7 ?? null),
                    amount: canonical(r.c8 ?? null),
                    tax: canonical(r.c9 ?? null),
                };
            };
            // Create: Required 3 x 2 = 6 -> 6 EA; base 6 EA; Net 10 x 1.5 =
            // 15; Amount 15 x 6 = 90. The clerk types no quantity.
            const lineId = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('custom_specification_lines_create', {
                recordId: lineId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [lf('line_number')]: '1',
                    [lf('name')]: 'Bolts',
                    [QUANTITY_PER]: '3',
                    [UNIT_PRICE]: '10',
                },
                relations: { [parent]: headerId },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            strict_1.default.deepEqual(await lineRow(lineId), {
                required: '6',
                entered: '6',
                unit: 'EA',
                base: '6',
                baseUnit: 'EA',
                ratio: '1/1',
                net: '15',
                amount: '90',
                tax: '9',
            }, STALE_BASE);
            // Edit: Quantity per 3 -> 12 makes Required 24 -> 2 BOX; the base
            // is converted (24 EA, ratio 12/1); Amount 15 x 2 = 30.
            const edit = async (patch) => {
                const current = await world.read('custom_specification_lines', lineId);
                const result = await world.invoke('custom_specification_lines_update', {
                    recordId: lineId,
                    expectedRevision: current.revision,
                    patch,
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            await edit({ [QUANTITY_PER]: '12' });
            strict_1.default.deepEqual(await lineRow(lineId), {
                required: '24',
                entered: '2',
                unit: 'BOX',
                base: '24',
                baseUnit: 'EA',
                ratio: '12/1',
                net: '15',
                amount: '30',
                tax: '3',
            }, STALE_BASE);
            // And back: Quantity per 12 -> 3 makes Required 6 -> 6 EA.
            await edit({ [QUANTITY_PER]: '3' });
            strict_1.default.deepEqual(await lineRow(lineId), {
                required: '6',
                entered: '6',
                unit: 'EA',
                base: '6',
                baseUnit: 'EA',
                ratio: '1/1',
                net: '15',
                amount: '90',
                tax: '9',
            }, STALE_BASE);
            // Review L-A: one header edit changes the Factor (Net price 15 ->
            // 20) and the Quantity (Required 6 -> 24, so the block packs 2
            // BOX, base 24). Amount = 20 x 2 = 40, never 15 x 2 = 30.
            const current = await world.read('custom_specification', headerId);
            const headerEdit = await world.invoke('custom_specification_update', {
                recordId: headerId,
                expectedRevision: current.revision,
                patch: { [QUANTITY]: '8', [FACTOR]: '2' },
            });
            strict_1.default.equal(headerEdit.outcome, 'succeeded', JSON.stringify(headerEdit));
            strict_1.default.deepEqual(await lineRow(lineId), {
                required: '24',
                entered: '2',
                unit: 'BOX',
                base: '24',
                baseUnit: 'EA',
                ratio: '12/1',
                net: '20',
                amount: '40',
                tax: '4',
            }, STALE_CHAIN);
            // Fourth review: half the quantity at double the price. Header
            // Quantity 8 -> 4 (Required 24 -> 12, the block packs 1 BOX, base
            // 12) and Factor 2 -> 4 (Net price 20 -> 40). The header's
            // re-derive first computes Amount 40 x 2 (the old entered amount)
            // = 80 and Tax 8; after the block Amount = 40 x 1 = 40, equal to
            // the stored 40, and Tax 4. Stored: 40 and 4, never 80 and 8.
            const before = await world.read('custom_specification', headerId);
            const halfEdit = await world.invoke('custom_specification_update', {
                recordId: headerId,
                expectedRevision: before.revision,
                patch: { [QUANTITY]: '4', [FACTOR]: '4' },
            });
            strict_1.default.equal(halfEdit.outcome, 'succeeded', JSON.stringify(halfEdit));
            strict_1.default.deepEqual(await lineRow(lineId), {
                required: '12',
                entered: '1',
                unit: 'BOX',
                base: '12',
                baseUnit: 'EA',
                ratio: '12/1',
                net: '40',
                amount: '40',
                tax: '4',
            }, STALE_CARRIED);
        }
        finally {
            await runtime.close();
        }
    });
});

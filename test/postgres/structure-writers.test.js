"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-210 (estimate 60 s)
/**
 * BOM-3a, design read amendment 9: the acyclic check sits on the single
 * line-write path, so a writer that is not a person typing a line is held to
 * it too. Here the writers are:
 *
 * - a line fill into the list type itself (X29, `lineFills`): filling list L
 *   from list M copies M's lines, Sub-list links included; when M names L,
 *   the fill would make L contain itself and is refused, all or nothing (no
 *   line of the fill is stored);
 * - "Makes item" set later on a list (LINK-SET-LATER on a header link; fix
 *   round, finding 3): every live line naming that item then names the list,
 *   so a set that closes a loop is refused by name.
 *
 * A parts list is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const structure_fixture_js_1 = require("../helpers/structure-fixture.js");
const without_document_posting_js_1 = require("../helpers/without-document-posting.js");
const FILL = 'northstar.app:operation.custom_parts_list_fill';
const SET_MAKES = 'northstar.app:operation.custom_parts_list_set_makes_item';
const COPY_FROM = (0, structure_fixture_js_1.rel)('parts_list_copy_from');
const NUMBER = (0, structure_fixture_js_1.fld)('parts_list_lines_line_number');
function application() {
    const patches = [
        (0, structure_fixture_js_1.listChange)(),
        {
            kind: 'addLink',
            entity: structure_fixture_js_1.LIST,
            label: 'Copy from',
            target: structure_fixture_js_1.LIST,
        },
        {
            kind: 'declareLifecycle',
            entity: structure_fixture_js_1.LIST,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Released' }],
            transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
        },
        (0, structure_fixture_js_1.structureMember)(),
    ];
    const result = (0, index_js_1.applyCustomizationPatches)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))), patches.map((p) => index_js_1.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const operations = result.authored.operations;
    const update = operations.find((o) => o.operationId === 'northstar.app:operation.custom_parts_list_update');
    strict_1.default.ok(update, 'the Parts list update operation');
    const setMakes = { ...update };
    delete setMakes.precondition;
    Object.assign(setMakes, {
        operationId: SET_MAKES,
        label: 'Set makes item',
        confirmation: 'humanRequired',
        effect: {
            entity: update.effect.entity,
            kind: 'setRelationEffect',
            relationId: structure_fixture_js_1.MAKES_ITEM,
            schemaVersion: update.effect.schemaVersion,
        },
    });
    const authored = {
        ...result.authored,
        operations: [...operations, setMakes],
        lineFills: [
            {
                id: FILL,
                targetEntity: structure_fixture_js_1.LIST,
                targetLines: structure_fixture_js_1.PARENT,
                sourceLink: COPY_FROM,
                sourceLines: structure_fixture_js_1.PARENT,
                scale: { targetQuantityField: structure_fixture_js_1.MAKES, sourceBatchField: structure_fixture_js_1.MAKES },
                map: [
                    { from: NUMBER, to: NUMBER, scaled: false },
                    { from: structure_fixture_js_1.QTY, to: structure_fixture_js_1.QTY, scaled: true },
                    { from: structure_fixture_js_1.CHILD, to: structure_fixture_js_1.CHILD, scaled: false },
                ],
                allowedStates: ['northstar.app:state.custom_parts_list_draft'],
            },
        ],
    };
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('BOM-3a: a line fill into the list type is held to the acyclic check', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('structure-writers', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'structure-writers', {
            compiledApplication: application(),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const MANAGER = {
                headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const list = async (name, copyFrom) => {
                const result = await world.invoke('custom_parts_list_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [structure_fixture_js_1.NAME]: name, [structure_fixture_js_1.MAKES]: '1' },
                    relations: copyFrom ? { [COPY_FROM]: copyFrom } : {},
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            let number = 0;
            const line = async (listId, child) => {
                const result = await world.invoke('custom_parts_list_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [NUMBER]: String((number += 1)), [structure_fixture_js_1.QTY]: '2' },
                    relations: {
                        [structure_fixture_js_1.PARENT]: listId,
                        ...(child ? { [structure_fixture_js_1.CHILD]: child } : {}),
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const fill = async (target) => {
                const preview = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.previewLineFill(view, FILL, target));
                try {
                    const result = await world.invoke('custom_parts_list_fill', preview.input);
                    return result.outcome;
                }
                catch (error) {
                    const e = error;
                    return `${String(e.code)}: ${String(e.message)}`;
                }
            };
            const seededItem = (0, seed_js_1.composedApplicationSeed)('distributor').find((r) => r.operationId === 'northstar.app:operation.item_create');
            const item = async (sku) => {
                const result = await world.invoke('item_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        ...seededItem.values,
                        'northstar.app:field.item_sku': sku,
                        'northstar.app:field.item_name': sku,
                    },
                    relations: {},
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            const itemLine = async (listId, itemId) => {
                const result = await world.invoke('custom_parts_list_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [NUMBER]: String((number += 1)), [structure_fixture_js_1.QTY]: '1' },
                    relations: { [structure_fixture_js_1.PARENT]: listId, [structure_fixture_js_1.ITEM]: itemId },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const revisionOf = async (listId) => Number((await world.read('custom_parts_list', listId)).revision);
            // A set is opened from the record's company (LINK-SET-LATER).
            const setMakes = async (listId, itemId) => {
                const input = {
                    recordId: listId,
                    expectedRevision: await revisionOf(listId),
                    target: itemId,
                };
                try {
                    const result = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: SET_MAKES,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: runtime.operationMediation.issueConfirmationGrant(view, SET_MAKES, input),
                    }, runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
                    return result.outcome === 'succeeded'
                        ? 'succeeded'
                        : JSON.stringify(result);
                }
                catch (error) {
                    const e = error;
                    return `${String(e.code)}: ${String(e.message)}`;
                }
            };
            const lines = async (listId) => (await world.list('northstar.app:query.custom_parts_list_lines_list', { parentScope: { recordId: listId, relationId: structure_fixture_js_1.PARENT } })).length;
            await t.test('a fill whose copied lines name nothing above the target is stored', async () => {
                const leaf = await list('Leaf');
                await line(leaf);
                const source = await list('Source');
                await line(source, leaf);
                await line(source);
                const target = await list('Target', source);
                strict_1.default.equal(await fill(target), 'succeeded');
                strict_1.default.equal(await lines(target), 2);
            });
            await t.test('a fill that would make the target contain itself is refused, and stores nothing', async () => {
                // The template is chosen when the target is made; then a line
                // of the template names the target.
                const template = await list('Template');
                const target = await list('Frame', template);
                await line(template);
                await line(template, target);
                strict_1.default.equal(await fill(target), 'STRUCTURE_CYCLE: Frame cannot contain itself.', 'a fill making the target contain itself was not refused');
                strict_1.default.equal(await lines(target), 0, 'all or nothing');
            });
            await t.test('a fill that would close a longer loop is refused, naming the path', async () => {
                const template = await list('Kit template');
                const target = await list('Kit', template);
                const inner = await list('Inner');
                await line(inner, target);
                await line(template, inner);
                strict_1.default.equal(await fill(target), 'STRUCTURE_CYCLE: Kit cannot contain Inner: Inner already contains Kit (Inner → Kit).', 'a fill closing a longer loop was not refused');
                strict_1.default.equal(await lines(target), 0, 'all or nothing');
            });
            await t.test('setting "Makes item" later on a list that names that item is refused: it cannot contain itself', async () => {
                const bolt = await item('BOM3A-SELF');
                const self = await list('Self kit');
                await itemLine(self, bolt);
                strict_1.default.equal(await setMakes(self, bolt), 'STRUCTURE_CYCLE: Self kit cannot contain itself.', 'makes-set-later self loop was not refused');
            });
            await t.test('setting "Makes item" later that closes a loop through two items is refused, naming the path', async () => {
                // Upper makes item U; Lower holds item U (Lower → Upper).
                // Upper holds item L; setting Lower to make L closes Upper → Lower → Upper.
                const upperItem = await item('BOM3A-U');
                const lowerItem = await item('BOM3A-L');
                const upper = await list('Upper');
                const lower = await list('Lower');
                strict_1.default.equal(await setMakes(upper, upperItem), 'succeeded');
                await itemLine(lower, upperItem);
                await itemLine(upper, lowerItem);
                strict_1.default.equal(await setMakes(lower, lowerItem), 'STRUCTURE_CYCLE: Upper cannot contain Lower: Lower already contains Upper (Lower → Upper).', 'makes-set-later loop was not refused');
                // An item no line names: nothing to loop.
                strict_1.default.equal(await setMakes(lower, await item('BOM3A-FREE')), 'succeeded');
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

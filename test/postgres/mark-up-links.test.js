"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-603 (estimate 200 s)
/**
 * MARKUP-1 on PostgreSQL (ruling R6): a saved record gets another order. What
 * it costs follows the order; what a customer was told stays, and the record
 * says what the price would be now. (The link of a line is never changed.)
 *
 * Subcontracts and orders are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const mark_up_fixture_js_1 = require("../helpers/mark-up-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const N = 'northstar.app:';
const WORK = 'custom_subcontracts';
const SET = `${WORK}_set_ordered_as`;
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const start = (name, from, more = {}) => ({
    kind: 'declareStartingValue',
    entity: (0, mark_up_fixture_js_1.entity)(WORK),
    fieldId: (0, mark_up_fixture_js_1.field)(`${WORK}_${name}`),
    from,
    ...more,
});
const STEPS = [
    (0, mark_up_fixture_js_1.changeSet)([
        {
            kind: 'addRecordType',
            label: 'Subcontracts',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                money('Cost'),
                money('Price'),
            ],
        },
        {
            kind: 'addLink',
            entity: (0, mark_up_fixture_js_1.entity)(WORK),
            target: (0, mark_up_fixture_js_1.entity)(mark_up_fixture_js_1.ORDERED),
            label: 'Ordered as',
            required: false,
        },
    ]),
    start('cost', `${(0, mark_up_fixture_js_1.relation)(`${WORK}_ordered_as`)} ${(0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.ORDERED}_amount`)}`),
    start('price', (0, mark_up_fixture_js_1.beside)(WORK, 'cost'), { percent: '25' }),
];
/** No change kind writes this action yet: the link of a saved record is set. */
function design() {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        ...mark_up_fixture_js_1.MARK_UP_TYPES,
        ...STEPS.map((one, at) => ({ name: String(at), draft: () => one })),
    ]);
    authored.package = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package;
    const operations = authored.operations;
    const update = operations.find((one) => one.operationId === `${N}operation.${WORK}_update`);
    operations.push({
        ...update,
        operationId: `${N}operation.${SET}`,
        label: 'Set the order',
        confirmation: 'humanRequired',
        effect: {
            ...update.effect,
            kind: 'setRelationEffect',
            relationId: (0, mark_up_fixture_js_1.relation)(`${WORK}_ordered_as`),
        },
    });
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('another order on the record: the cost follows, the price stays', async () => {
    const w = await (0, time_clock_world_js_1.timeWorld)('mark-up-links', design());
    const invoke = (operation, input) => w.run(w.ana.actor, async (view) => {
        const operationId = `${N}operation.${operation}`;
        const { operationMediation, operationGateway } = w.world.runtime;
        const done = await operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operation === SET
                ? operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    });
    const create = async (type, values, links = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke(`${type}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: Object.fromEntries(Object.entries((0, starting_values_world_js_1.typed)(values)).map(([key, value]) => [
                (0, mark_up_fixture_js_1.field)(`${type}_${key}`),
                value,
            ])),
            relations: Object.fromEntries(Object.entries(links).map(([key, id]) => [
                (0, mark_up_fixture_js_1.relation)(`${type}_${key}`),
                id,
            ])),
        });
        return recordId;
    };
    const read = async (id) => (await w.run(w.ana.actor, (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${N}query.${WORK}_get`,
        arguments: { recordId: id, [(0, time_clock_world_js_1.SCOPE)(WORK)]: agent_world_js_1.COMPANY },
    }))).records[0];
    const of = await create(mark_up_fixture_js_1.ORDERS, { name: 'Order', currency: 'CAD' });
    const ordered = (number, amount) => create(mark_up_fixture_js_1.ORDERED, { line_number: number, what: 'Work', amount }, { parent: of });
    const [first, dearer] = [
        await ordered('1', '120'),
        await ordered('2', '200'),
    ];
    const work = await create(WORK, { name: 'Grinding' }, { ordered_as: first });
    const shown = async () => {
        const { values } = await read(work);
        return [
            Number(values[(0, mark_up_fixture_js_1.field)(`${WORK}_cost`)]),
            Number(values[(0, mark_up_fixture_js_1.field)(`${WORK}_price`)]),
            values[(0, mark_up_fixture_js_1.field)(`${WORK}_price_comes_from`)],
        ];
    };
    strict_1.default.deepEqual(await shown(), [120, 150, 'Cost 120.00 plus 25 %']);
    await invoke(SET, {
        recordId: work,
        expectedRevision: (await read(work)).revision,
        target: dearer,
    });
    const [cost, price, note] = await shown();
    strict_1.default.deepEqual([cost, price], [200, 150]);
    strict_1.default.match(String(note), /^Cost 120\.00 plus 25 %\. Since then: Cost 200\.00 plus 25 %, which makes 250\.00, 100\.00 more than here/u);
});

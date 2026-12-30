"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-639 (estimate 200 s)
/**
 * START-UNDO-1 beside stock and bills: an action that makes a follow-up and a
 * slip is undone with both; a slip that was taken, or an order on a draft bill
 * of 1,500.00, refuses the whole.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const press_undo_draft_js_1 = require("../../packages/customization/src/press-undo-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ORDER = (0, line_stock_fixture_js_1.ent)('repair_order');
const b = docgen_fixture_js_1.DOCGEN_BILL;
const f = b.field;
const USED = (0, line_stock_fixture_js_1.op)('repair_order_action_parts_used');
const UNDO_USED = (0, line_stock_fixture_js_1.op)('repair_order_undo_repair_order_action_parts_used_generate');
const UNDO_DEAL = (0, line_stock_fixture_js_1.op)('deal_undo_deal_work_order_generate_generate');
const button = (label, source, target) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source,
    target,
});
const types = () => [
    {
        kind: 'addRecordType',
        label: 'Follow up',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: (0, line_stock_fixture_js_1.ent)('follow_up'), label: 'Job', target: ORDER },
    {
        kind: 'declareLifecycle',
        entity: (0, line_stock_fixture_js_1.ent)('follow_up'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
        transitions: [
            { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
        ],
    },
    // What follows a follow-up, as the check of a delivery does.
    {
        kind: 'addRecordType',
        label: 'Check',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    {
        kind: 'addLink',
        entity: (0, line_stock_fixture_js_1.ent)('check'),
        label: 'Follow up',
        target: (0, line_stock_fixture_js_1.ent)('follow_up'),
    },
    {
        kind: 'declareLifecycle',
        entity: (0, line_stock_fixture_js_1.ent)('check'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
        transitions: [
            { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
        ],
    },
    ...(0, docgen_fixture_js_1.docgenBillTypes)().patches.map((patch) => patch.kind === 'declareLifecycle' && patch.entity === b.order
        ? {
            ...patch,
            states: patch.states.map((state) => state.label === 'Cancelled' ? { ...state, role: 'blocked' } : state),
            transitions: [
                ...patch.transitions,
                { label: 'Call off', from: 'Open', to: 'Cancelled', cancels: true },
            ],
        }
        : patch),
    {
        kind: 'addRecordType',
        label: 'Deal',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
        ],
    },
    {
        kind: 'addLink',
        entity: (0, line_stock_fixture_js_1.ent)('deal'),
        label: 'Client',
        target: b.client,
        required: true,
    },
    {
        kind: 'addLineTable',
        entity: (0, line_stock_fixture_js_1.ent)('deal'),
        label: 'Lines',
        fields: [
            { label: 'Part', type: 'text' },
            {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    },
    { kind: 'addLink', entity: b.order, label: 'Deal', target: (0, line_stock_fixture_js_1.ent)('deal') },
];
const buttons = () => {
    const bill = (0, docgen_fixture_js_1.billWorkOrder)();
    const target = bill.target;
    const { role, taxCode, ...lines } = target.lines;
    void role;
    void taxCode;
    return [
        button('Make follow up', ORDER, {
            kind: 'create',
            entity: (0, line_stock_fixture_js_1.ent)('follow_up'),
            backLink: (0, line_stock_fixture_js_1.rel)('follow_up_job'),
            header: [{ from: (0, line_stock_fixture_js_1.fld)('repair_order_name'), to: (0, line_stock_fixture_js_1.fld)('follow_up_name') }],
            repeat: 'eachPress',
        }),
        button('Make check', (0, line_stock_fixture_js_1.ent)('follow_up'), {
            kind: 'create',
            entity: (0, line_stock_fixture_js_1.ent)('check'),
            backLink: (0, line_stock_fixture_js_1.rel)('check_follow_up'),
            header: [{ from: (0, line_stock_fixture_js_1.fld)('follow_up_name'), to: (0, line_stock_fixture_js_1.fld)('check_name') }],
            repeat: 'once',
        }),
        {
            kind: 'declareFollower',
            entity: (0, line_stock_fixture_js_1.ent)('follow_up'),
            madeBy: (0, line_stock_fixture_js_1.op)('follow_up_check_generate'),
            stages: [`${(0, line_stock_fixture_js_1.ent)('follow_up').replace(':entity.', ':state.')}_open`],
            callOff: [(0, line_stock_fixture_js_1.op)('check_action_drop')],
        },
        button('Make work order', (0, line_stock_fixture_js_1.ent)('deal'), {
            kind: 'create',
            entity: b.order,
            backLink: (0, line_stock_fixture_js_1.rel)('work_order_deal'),
            header: [
                { from: (0, line_stock_fixture_js_1.fld)('deal_name'), to: f('work_order_name') },
                { from: (0, line_stock_fixture_js_1.fld)('deal_currency'), to: f('work_order_currency') },
                { from: (0, line_stock_fixture_js_1.rel)('deal_client'), to: b.orderClient },
            ],
            lines: {
                from: (0, line_stock_fixture_js_1.rel)('deal_lines_parent'),
                to: b.orderLinesParent,
                map: [
                    { from: (0, line_stock_fixture_js_1.fld)('deal_lines_part'), to: f('work_order_lines_part') },
                    { from: (0, line_stock_fixture_js_1.fld)('deal_lines_amount'), to: f('work_order_lines_amount') },
                ],
            },
            repeat: 'once',
        }),
        { ...bill, target: { ...target, lines, earned: { kind: 'pressDay' } } },
    ];
};
const steps = () => [
    ...[
        'repair_order_follow_up_generate',
        'repair_order_lines_stock_draft_take',
    ].map((press) => ({
        kind: 'addLinkedStep',
        entity: ORDER,
        action: 'Parts used',
        operation: (0, line_stock_fixture_js_1.op)(press),
    })),
];
(0, node_test_1.default)('with a slip, and with a draft bill', (t) => (0, postgres_js_1.withEphemeralPostgres)('start-undo-stock', async ({ connection, pool }) => {
    const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'start-undo-stock');
    try {
        for (const patches of [types(), buttons(), steps()])
            await w.ship({ kind: 'changeSet', patches });
        // The undo buttons are the ones the form of Customize offers.
        const offered = (await w.opened.service.targets()).pressUndos ?? [];
        const patches = [
            [USED, 'Undo parts used'],
            [(0, line_stock_fixture_js_1.op)('deal_work_order_generate'), 'Undo this start'],
        ].map(([press, label]) => (0, press_undo_draft_js_1.draftPressUndo)(offered, label, { press }));
        await w.ship({ kind: 'changeSet', patches });
        await w.reloadPlan();
        const { runtime } = w.app;
        const gateway = runtime.operationGateway;
        const run = (body) => runtime.entry.run(line_stock_world_js_1.MANAGER, body);
        const invoke = (operationId, input, grant) => run((view) => gateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: grant ??
                runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
        }, runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
        /** Reviewed, read with what follows it, and confirmed, as its page does. */
        const press = (recordId) => run(async (view) => {
            const ui = (follows) => runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY, undefined, follows);
            const prepared = await gateway.prepareMoveReview(view, ui(), USED, recordId, agent_world_js_1.COMPANY);
            strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
            const request = () => ({
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: USED,
                input: prepared.input,
                confirmationGrant: prepared.grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            });
            const asked = await gateway.previewFollows(view, request(), ui());
            return gateway.invoke(view, request(), ui(asked?.digest));
        });
        const undo = async (local, recordId, by) => {
            const expectedRevision = (await w.world.read(local, recordId))
                .revision;
            const shown = await run((view) => gateway.previewTaskStep(view, by, {
                recordId,
                expectedRevision,
                company: agent_world_js_1.COMPANY,
            }));
            if (shown?.kind !== 'preview')
                return shown?.message ?? 'null';
            return invoke(by, {
                recordId,
                expectedRevision,
                arguments: { reason: 'too early' },
                read: String(shown.carries?.read),
            }).then((done) => done.capabilityResult.notes.join(), (error) => error.cause?.message ?? error.message);
        };
        const stage = async (local, recordId) => String((await w.world.read(local, recordId)).values[`northstar.app:derived_state_field.machine.${local}`]).slice(`northstar.app:state.${local}_`.length);
        const slips = async (recordId) => (await pool.query(`SELECT record_id::text AS id, ${w.column((0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip'), 'northstar.app:derived_state_field.machine.custom_repair_order_lines_stock_slip')}::text AS state
                 FROM ${w.table((0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip'))}
                WHERE ${w.relation((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order'))}=$1 ORDER BY 2`, [recordId])).rows.map(({ id, state }) => ({
            id,
            state: state.split('_slip_')[1],
        }));
        const byHand = async (type, id, action) => w.world.invoke(`custom_${type}_action_${action}`, {
            recordId: id,
            expectedRevision: (await w.world.read(`custom_${type}`, id))
                .revision,
        });
        const SLIP = 'repair_order_lines_stock_slip';
        const linked = async (type, by, to) => (await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, line_stock_fixture_js_1.ent)(type))}
                WHERE ${w.relation((0, line_stock_fixture_js_1.rel)(`${type}_${by}`))}=$1 ORDER BY 1`, [to])).rows.map(({ id }) => id);
        await t.test('a follow-up and a waiting slip go back with the stage', async () => {
            const { recordId } = await w.order('R1', [
                { description: 'belt', qty: '2', item: w.item },
            ]);
            await press(recordId);
            strict_1.default.deepEqual((await slips(recordId)).map((s) => s.state), ['ready']);
            strict_1.default.equal(await undo('custom_repair_order', recordId, UNDO_USED), 'Undone: 3 records are called off.');
            strict_1.default.equal(await stage('custom_repair_order', recordId), 'open');
            strict_1.default.deepEqual((await slips(recordId)).map((s) => s.state), ['discarded']);
            await press(recordId);
            strict_1.default.deepEqual((await slips(recordId)).map((s) => s.state), ['discarded', 'ready']);
            // Two parts leave the shelf: from now on nothing is undone.
            const waiting = (await slips(recordId)).find((s) => s.state === 'ready');
            await w.post(await w.review(waiting.id));
            strict_1.default.match(await undo('custom_repair_order', recordId, UNDO_USED), /something has happened with what this press made, so none of it is taken back/u, 'parts that were taken stayed taken under a press that was undone');
            strict_1.default.equal(await stage('custom_repair_order', recordId), 'parts_used');
        });
        await t.test('a check that another press made still stops it', async () => {
            const { recordId } = await w.order('R2', [
                { description: 'belt', qty: '1', item: w.item },
            ]);
            await press(recordId);
            const [slip] = await slips(recordId);
            const [follow] = await linked('follow_up', 'job', recordId);
            const [check] = await linked('check', 'follow_up', follow);
            await byHand(SLIP, slip.id, 'discard');
            await byHand('check', check, 'drop');
            // Another press makes a check again: that one still stands.
            await w.world.invoke('custom_follow_up_check_generate', {
                recordId: follow,
                expectedRevision: (await w.world.read('custom_follow_up', follow)).revision,
            });
            strict_1.default.match(await undo('custom_repair_order', recordId, UNDO_USED), /none of it is taken back\. Follow up “R2” had a record made from it, is named by Check “R2”/u, 'a check that another press made was left behind');
            const later = (await linked('check', 'follow_up', follow)).find((id) => id !== check);
            await byHand('check', later, 'drop');
            strict_1.default.match(await undo('custom_repair_order', recordId, UNDO_USED), /had a record made from it|is named by Check/u, 'a record of another press, dropped or not, counts');
        });
        await t.test('the rest is undone, and the list says what was called off before', async () => {
            const { recordId } = await w.order('R3', [
                { description: 'belt', qty: '1', item: w.item },
            ]);
            await press(recordId);
            const [slip] = await slips(recordId);
            const [follow] = await linked('follow_up', 'job', recordId);
            const [check] = await linked('check', 'follow_up', follow);
            await byHand(SLIP, slip.id, 'discard');
            await byHand('check', check, 'drop');
            const shown = await run(async (view) => gateway.previewTaskStep(view, UNDO_USED, {
                recordId,
                expectedRevision: (await w.world.read('custom_repair_order', recordId)).revision,
                company: agent_world_js_1.COMPANY,
            }));
            strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
            strict_1.default.equal(JSON.stringify(shown).split('is called off already').length - 1, 2);
            strict_1.default.equal(await undo('custom_repair_order', recordId, UNDO_USED), 'Undone: 1 record is called off.');
            strict_1.default.equal(await stage('custom_repair_order', recordId), 'open');
            strict_1.default.equal(await stage('custom_follow_up', follow), 'dropped');
            await press(recordId);
            const [again] = (await slips(recordId)).filter((one) => one.state === 'ready');
            strict_1.default.ok(again, 'the start did not work again');
            // All of it called off by hand: nothing is left to undo.
            const now = (await linked('follow_up', 'job', recordId)).find((id) => id !== follow);
            const [its] = await linked('check', 'follow_up', now);
            await byHand(SLIP, again.id, 'discard');
            await byHand('check', its, 'drop');
            await byHand('follow_up', now, 'drop');
            strict_1.default.match(await undo('custom_repair_order', recordId, UNDO_USED), /nothing that “Parts used” made for this record still stands/u);
        });
        await t.test('an order on a draft bill of 1,500.00 is not called off', async () => {
            const client = (0, node_crypto_1.randomUUID)();
            await w.world.invoke('custom_client_create', {
                recordId: client,
                relations: {},
                values: { [f('client_name')]: 'Acme' },
            });
            const deal = (0, node_crypto_1.randomUUID)();
            await w.world.invoke('custom_deal_create', {
                recordId: deal,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_stock_fixture_js_1.fld)('deal_name')]: 'D1',
                    [(0, line_stock_fixture_js_1.fld)('deal_currency')]: 'CAD',
                },
                relations: { [(0, line_stock_fixture_js_1.rel)('deal_client')]: client },
            });
            await w.world.invoke('custom_deal_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_stock_fixture_js_1.fld)('deal_lines_line_number')]: '1',
                    [(0, line_stock_fixture_js_1.fld)('deal_lines_part')]: 'North',
                    [(0, line_stock_fixture_js_1.fld)('deal_lines_amount')]: '1500',
                },
                relations: { [(0, line_stock_fixture_js_1.rel)('deal_lines_parent')]: deal },
            });
            const make = async () => w.world.invoke('custom_deal_work_order_generate', {
                recordId: deal,
                expectedRevision: (await w.world.read('custom_deal', deal))
                    .revision,
            });
            await make();
            strict_1.default.equal(await undo('custom_deal', deal, UNDO_DEAL), 'Undone: 1 record is called off.');
            await make();
            const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${w.table(b.order)}
              WHERE ${w.relation((0, line_stock_fixture_js_1.rel)('work_order_deal'))}=$1
                AND ${w.column(b.order, 'northstar.app:derived_state_field.machine.custom_work_order')}::text LIKE '%_open'`, [deal]);
            strict_1.default.equal(rows.length, 1);
            await w.world.invoke('custom_work_order_invoice_generate', {
                recordId: rows[0].id,
                expectedRevision: (await w.world.read('custom_work_order', rows[0].id)).revision,
            });
            strict_1.default.equal(await undo('custom_deal', deal, UNDO_DEAL), 'Undo this start: something has happened with what this press made, so none of it is taken back. Work order “D1” is on a bill or a draft of one.', 'an order was called off while a draft bill still charges it');
            strict_1.default.equal(await stage('custom_work_order', rows[0].id), 'open');
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));

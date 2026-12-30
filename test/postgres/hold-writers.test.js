"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-162 (estimate 464 s)
/**
 * HOLD-WRITERS-1 on PostgreSQL (review of batch 246, findings H1, M1 to M3,
 * L1, L2): every way a record moves meets its stock hold as the by-hand
 * press does. One repair order an owner built in Customize holds parts at
 * "Parts used" (asks for Units) and at "Quick parts"; its lines need
 * "Per unit" x the order's Units; a line can be dropped (asks for Per
 * unit); a Dispatch starts and stops the job through linked steps.
 * Industry names are test cases only (rule 17).
 *
 * Claims with an expected-red control (test/evidence/HOLD-WRITERS-1.
 * expected-red.json): the customer decision door's own re-read refuses a
 * move the hold names (H1); a hold move that sets what the lines' quantities
 * read is refused before anything is held (M2); a line's move that changes
 * the held quantity meets the hold (M3).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const NS = 'northstar.app';
const RESERVATION = `${NS}:entity.reservation`;
const rf = (name) => `${NS}:field.reservation_${name}`;
const move = (local) => (0, line_stock_fixture_js_1.op)(`repair_order_action_${local}`);
const UNITS = (0, line_stock_fixture_js_1.fld)('repair_order_units');
const PER_UNIT = (0, line_stock_fixture_js_1.fld)('repair_order_lines_per_unit');
const FACTOR = (0, line_stock_fixture_js_1.fld)('repair_order_lines_factor');
const NEEDED = (0, line_stock_fixture_js_1.fld)('repair_order_lines_needed');
const STATE = `${NS}:derived_state_field.machine.custom_repair_order`;
const FEEDS = /LINE_STOCK_HOLD_REFUSED: This move sets a value the lines' quantities read, so stock cannot be held on it; set the value before this move\./u;
const refusal = (result) => {
    const r = result;
    return `${r.error?.code ?? r.code ?? r.outcome}: ${r.error?.message ?? r.message ?? ''}`;
};
const rejected = async (promise) => {
    try {
        return refusal(await promise);
    }
    catch (error) {
        const e = error;
        // A linked step's refusal names its reason, B's code and B's sentence.
        return e.details?.reason
            ? `${String(e.code)}: ${e.details.reason} ${String(e.details.engineCode)}: ${String(e.details.message)}`
            : `${String(e.code)}: ${String(e.message)}`;
    }
};
/** Shipped after the repair order, before "Lines take stock". */
const before = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addField',
                entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                field: { label: 'Units', type: 'decimal', scale: 2 },
            },
            {
                kind: 'addField',
                entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
                field: { label: 'Per unit', type: 'decimal', scale: 2 },
            },
            {
                kind: 'addField',
                entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
                field: { label: 'Factor', type: 'decimal', scale: 2 },
            },
            {
                kind: 'addField',
                entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
                field: { label: 'Needed', type: 'decimal', scale: 2 },
            },
        ],
    },
    // Review B2: the held quantity reads the order's Units through a chain
    // (Needed = Factor, Factor = Per unit x the order's Units), so the hold
    // move's check must follow the line's values in evaluation order; the
    // first link of the chain is the direct header read.
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
        value: {
            kind: 'derived',
            fieldId: FACTOR,
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: PER_UNIT },
                right: {
                    kind: 'path',
                    relationIds: [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')],
                    fieldId: UNITS,
                },
            },
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
        value: {
            kind: 'derived',
            fieldId: NEEDED,
            expression: { kind: 'field', fieldId: FACTOR },
        },
    },
    // The approval declares the argument; taking it off keeps the argument.
    {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        action: 'Parts used',
        argumentFields: [UNITS],
    },
    {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        action: 'Parts used',
        required: false,
    },
    // After the approval is off: two moves on one edge share it.
    {
        kind: 'extendLifecycle',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        states: [],
        transitions: [{ label: 'Quick parts', from: 'Open', to: 'Parts used' }],
        editableIn: ['Parts used'],
    },
    {
        kind: 'declareLifecycle',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
        transitions: [{ label: 'Drop', from: 'Open', to: 'Dropped' }],
    },
    {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
        action: 'Drop',
        argumentFields: [PER_UNIT],
    },
    {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
        action: 'Drop',
        required: false,
    },
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Dispatch',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: (0, line_stock_fixture_js_1.ent)('dispatch'),
                label: 'Job',
                target: (0, line_stock_fixture_js_1.ent)('repair_order'),
            },
            {
                kind: 'declareLifecycle',
                entity: (0, line_stock_fixture_js_1.ent)('dispatch'),
                initial: 'Open',
                states: [
                    { label: 'Open' },
                    { label: 'Started', role: 'inProgress' },
                    { label: 'Stopped', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Start', from: 'Open', to: 'Started' },
                    { label: 'Stop', from: 'Started', to: 'Stopped' },
                ],
            },
        ],
    },
    {
        kind: 'addLinkedStep',
        entity: (0, line_stock_fixture_js_1.ent)('dispatch'),
        action: 'Start',
        link: (0, line_stock_fixture_js_1.rel)('dispatch_job'),
        operation: move('quick_parts'),
    },
    {
        kind: 'addLinkedStep',
        entity: (0, line_stock_fixture_js_1.ent)('dispatch'),
        action: 'Stop',
        link: (0, line_stock_fixture_js_1.rel)('dispatch_job'),
        operation: move('reopen'),
    },
];
/**
 * The changes above in two change sets (at most 16 changes each), applied in
 * the same order: one publish each instead of one per change. The world
 * took 1000 s to build with fourteen publishes; its cases take seconds.
 */
const shippedTogether = (changes) => {
    const flat = changes.flatMap((c) => c.kind === 'changeSet'
        ? c.patches
        : [c]);
    const half = Math.ceil(flat.length / 2);
    return [
        { kind: 'changeSet', patches: flat.slice(0, half) },
        { kind: 'changeSet', patches: flat.slice(half) },
    ];
};
(0, node_test_1.default)('HOLD-WRITERS-1: the decision door, a hold move with values, a line move and a linked move each meet the stock hold', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('hold-writers', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'hold-writers', {
            before: shippedTogether(before),
            hold: {
                on: [move('parts_used'), move('quick_parts')],
                releaseOn: [move('cancel'), move('invoice'), move('reopen')],
            },
            member: { quantity: NEEDED },
        });
        // Progress on the console: subtests report only when the test ends.
        const step = (name, body) => t.test(name, async () => {
            console.log(`hold-writers: ${name}`);
            await body();
        });
        try {
            const option = (state) => `${NS}:option.reservation_state_${state}`;
            const holds = async (recordId) => (await pool.query(`SELECT r.${w.column(RESERVATION, rf('state'))} AS state,
                        trim_scale(r.${w.column(RESERVATION, rf('quantity'))})::text AS quantity
                   FROM ${w.table(RESERVATION)} r
                  WHERE r.${w.column(RESERVATION, rf('held_for_record'))} = $1
                  ORDER BY r.${w.column(RESERVATION, rf('number'))}, r.revision`, [recordId])).rows;
            const live = async (recordId) => (await holds(recordId))
                .filter((h) => h.state === option('active'))
                .map((h) => h.quantity);
            const read = (recordId) => w.world.read('custom_repair_order', recordId);
            /** A repair order taking from the van; one stocked line. */
            const job = async (name, units, perUnit) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('custom_repair_order_create', {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_name')]: name,
                        [UNITS]: units,
                    },
                    relations: { [(0, line_stock_fixture_js_1.rel)('repair_order_take_from')]: w.van },
                }));
                const lineId = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('custom_repair_order_lines_create', {
                    recordId: lineId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_line_number')]: '1',
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_description')]: 'Hose',
                        [PER_UNIT]: perUnit,
                    },
                    relations: {
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')]: recordId,
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_item')]: w.item,
                    },
                }));
                return { recordId, lineId };
            };
            const press = async (recordId, local, args) => w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: (await read(recordId)).revision,
                ...(args ? { arguments: args } : {}),
            });
            await step('H1: the decision door’s own re-read refuses a move the hold names, and keeps an ordinary one', async () => {
                const edge = async (operationId) => Number((await pool.query(`SELECT count(*) AS n
                         FROM platform.active_release_pointers p,
                              platform.contact_decision_edge(
                                platform.document_app(p.tenant_id, p.environment_id),
                                $1, $2)`, [(0, line_stock_fixture_js_1.ent)('repair_order'), operationId])).rows[0]?.n);
                strict_1.default.equal(await edge(move('quick_parts')), 0, 'the decision door would place a hold it never places');
                strict_1.default.equal(await edge(move('cancel')), 0, 'the decision door would make a release it never makes');
                strict_1.default.equal(await edge(move('done')), 1);
            });
            await step('B1: the door counts a move out of the take steps only from a take step, and refuses any such move while a slip waits', async () => {
                // The released binding with take steps put in, as a release
                // that declares them would carry them.
                const app = `jsonb_set(platform.document_app(p.tenant_id, p.environment_id), '{operations}',
                (SELECT jsonb_agg(CASE WHEN o #>> '{lineStock,host,entity}' = $1
                    THEN jsonb_set(o, '{lineStock,host,takeIn}', $3::jsonb) ELSE o END ORDER BY i)
                   FROM jsonb_array_elements(platform.document_app(p.tenant_id, p.environment_id)->'operations')
                        WITH ORDINALITY x(o, i)))`;
                const takeIn = (states, leaveMoves) => JSON.stringify({
                    field: STATE,
                    states: states.map((st) => `${NS}:state.custom_repair_order_${st}`),
                    leaveMoves,
                });
                const edge = async (operationId, taking) => Number((await pool.query(`SELECT count(*) AS n FROM platform.active_release_pointers p,
                              platform.contact_decision_edge(${app}, $1, $2)`, [(0, line_stock_fixture_js_1.ent)('repair_order'), operationId, taking])).rows[0]?.n);
                // Done starts in Parts used: refused when that is a take step,
                // offered when the take steps are elsewhere.
                strict_1.default.equal(await edge(move('done'), takeIn(['parts_used'], [move('done')])), 0, 'a customer decision could move the record out of a take step');
                strict_1.default.equal(await edge(move('done'), takeIn(['open'], [move('done')])), 1, 'a move starting before the take steps was refused');
                // A slip waits on a record whose take steps changed under it.
                const waiting = await job('JOB-H', '1', '1');
                const idle = await job('JOB-I', '1', '1');
                w.succeeded(await w.take(waiting.recordId));
                const waits = async (recordId, operationId) => (await pool.query(`SELECT platform.contact_decision_slip_waits(p.tenant_id, p.environment_id, ${app},
                              platform.document_storage(p.tenant_id, p.environment_id), $1, $2, $4::uuid, $5::uuid) AS waits
                       FROM platform.active_release_pointers p`, [
                    (0, line_stock_fixture_js_1.ent)('repair_order'),
                    operationId,
                    takeIn(['parts_used'], [move('done')]),
                    agent_world_js_1.COMPANY,
                    recordId,
                ])).rows[0]?.waits;
                strict_1.default.equal(await waits(waiting.recordId, move('done')), true, 'a customer decision could leave the take steps while a slip waits');
                strict_1.default.equal(await waits(idle.recordId, move('done')), false);
                strict_1.default.equal(await waits(waiting.recordId, move('invoice')), false);
            });
            await step('H1 (review, lower): the door’s re-read refuses a decision on a record type with a calculation reading its step', async () => {
                const edge = async (fieldId) => Number((await pool.query(`SELECT count(*) AS n FROM platform.active_release_pointers p,
                              platform.contact_decision_edge(
                                jsonb_set(platform.document_app(p.tenant_id, p.environment_id), '{logicBlocks}',
                                  jsonb_build_array(jsonb_build_object('uses', jsonb_build_array(jsonb_build_object(
                                    'entityId', $1::text, 'inputs', jsonb_build_array(jsonb_build_object('port', 'step', 'fieldId', $3::text))))))),
                                $1, $2)`, [(0, line_stock_fixture_js_1.ent)('repair_order'), move('done'), fieldId])).rows[0]?.n);
                strict_1.default.equal(await edge(STATE), 0, 'a customer decision would skip a calculation that reads the step');
                strict_1.default.equal(await edge(UNITS), 1);
            });
            await step('M1 cannot happen through Customize: a calculation may not read the record’s step', async () => {
                const drafted = await w.opened.service.draft({
                    kind: 'saveLogicBlock',
                    block: {
                        logicBlockId: 'units-at-step',
                        label: 'Units at a step',
                        description: 'Sets four units whatever the step.',
                        inputs: [{ key: 'step', label: 'Step', type: 'text' }],
                        outputs: [
                            { key: 'units', label: 'Units', type: 'integer' },
                        ],
                        body: 'return { units: 4 };',
                        examples: [
                            {
                                label: 'Any step',
                                input: { step: 'x' },
                                output: { units: 4 },
                            },
                        ],
                        uses: [
                            {
                                entityId: (0, line_stock_fixture_js_1.ent)('repair_order'),
                                inputs: [{ port: 'step', fieldId: STATE }],
                                sets: [
                                    { port: 'units', fieldId: UNITS, when: 'always' },
                                ],
                                guards: [],
                            },
                        ],
                    },
                }, 'visualBuilder');
                strict_1.default.notEqual(drafted.status, 'drafted');
                // Review (lower): refused for the reason, not any malformed draft.
                strict_1.default.match(JSON.stringify(drafted), /The calculation uses [^"]*derived_state_field[^"]*, which is not a field of /u);
            });
            await step('M2: a hold move that sets the value the lines’ quantities read is refused by name, nothing held, nothing stored', async () => {
                // Branch A: nothing needed before the move, 6 after.
                const empty = await job('JOB-A', '0', '2');
                strict_1.default.match(await rejected(press(empty.recordId, 'parts_used', { [UNITS]: '3' })), FEEDS, 'the hold move held the lines before their quantities');
                strict_1.default.deepEqual(await live(empty.recordId), []);
                strict_1.default.equal((await read(empty.recordId)).revision, 1);
                // Branch B: 2 needed before the move, 6 after.
                const some = await job('JOB-B', '1', '2');
                strict_1.default.match(await rejected(press(some.recordId, 'parts_used', { [UNITS]: '3' })), FEEDS);
                strict_1.default.deepEqual(await live(some.recordId), []);
                // The same move without a new value holds what is stored.
                w.succeeded(await press(some.recordId, 'parts_used', { [UNITS]: '1' }));
                strict_1.default.deepEqual(await live(some.recordId), ['2']);
                w.succeeded(await press(some.recordId, 'reopen'));
                strict_1.default.deepEqual(await live(some.recordId), []);
            });
            await step('M3: a line’s own move that changes the held quantity meets the hold, and a waiting slip', async () => {
                const held = await job('JOB-C', '1', '2');
                w.succeeded(await press(held.recordId, 'quick_parts'));
                strict_1.default.deepEqual(await live(held.recordId), ['2']);
                const line = await w.world.read('custom_repair_order_lines', held.lineId);
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_lines_action_drop', {
                    recordId: held.lineId,
                    expectedRevision: line.revision,
                    arguments: { [PER_UNIT]: '0' },
                })), /LINE_STOCK_HOLD_REFUSED: Parts are held for this record\. Release the hold before changing the lines\./u, 'a line move changed the held quantity under the hold');
                strict_1.default.deepEqual(await live(held.recordId), ['2']);
                w.succeeded(await press(held.recordId, 'reopen'));
                // Nothing held, a slip waiting: the line move waits for it.
                const waiting = await job('JOB-D', '1', '1');
                w.succeeded(await w.take(waiting.recordId));
                const waitingLine = await w.world.read('custom_repair_order_lines', waiting.lineId);
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_lines_action_drop', {
                    recordId: waiting.lineId,
                    expectedRevision: waitingLine.revision,
                    arguments: { [PER_UNIT]: '0' },
                })), /LINE_STOCK_SLIP_WAITING: Parts slip .+ is waiting\. Take or discard it before changing the lines\./u);
                // TAKEN-LINE-1: the 1 part is taken. Neither the line's own move
                // nor a number of the order it is calculated from lowers it.
                const slip = (await w.slips(waiting.recordId)).at(-1);
                w.succeeded(await w.post(await w.review(slip.id)));
                const out = /LINE_STOCK_PARTS_OUT: Line 1 · .+: 1 .*taken from stock and not put back, so this line cannot be lowered to 0\./u;
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_lines_action_drop', {
                    recordId: waiting.lineId,
                    expectedRevision: waitingLine.revision,
                    arguments: { [PER_UNIT]: '0' },
                })), out, 'a line move lowered a line whose part is out');
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_update', {
                    recordId: waiting.recordId,
                    expectedRevision: (await read(waiting.recordId)).revision,
                    patch: { [UNITS]: '0' },
                })), out, 'an order number lowered a line whose part is out');
            });
            await step('TAKEN-LINE-1: a line added later that is only partly held says so on the page', async () => {
                const clamp = await w.stockItem('CLAMP-1', '5');
                const open = await job('JOB-P', '1', '1');
                w.succeeded(await press(open.recordId, 'quick_parts'));
                const inPart = async () => {
                    const lines = await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => w.app.runtime.orderedFor.heldInPart(view, agent_world_js_1.COMPANY, {
                        entityId: (0, line_stock_fixture_js_1.ent)('repair_order'),
                        recordId: open.recordId,
                    }));
                    strict_1.default.ok(lines !== 'withheld');
                    return lines;
                };
                strict_1.default.deepEqual(await inPart(), []);
                const added = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('custom_repair_order_lines_create', {
                    recordId: added,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_line_number')]: '2',
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_description')]: 'Clamp',
                        [PER_UNIT]: '8',
                    },
                    relations: {
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')]: open.recordId,
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_item')]: clamp,
                    },
                }));
                strict_1.default.deepEqual((await live(open.recordId)).toSorted(), [
                    '1',
                    '5',
                ]);
                strict_1.default.deepEqual((await inPart()).map((l) => [
                    l.lineNumber,
                    l.item,
                    l.needs,
                    l.held,
                    l.open,
                ]), [[2, 'CLAMP-1', '8', '5', '3']], 'a line that is only partly held does not say so');
                w.succeeded(await press(open.recordId, 'reopen'));
                strict_1.default.deepEqual(await inPart(), []);
            });
            await step('L1, L2: a linked step holds, releases once, waits for a slip and refuses a short hold as its rule', async () => {
                const dispatch = async (jobId) => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    w.succeeded(await w.world.invoke('custom_dispatch_create', {
                        recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: { [(0, line_stock_fixture_js_1.fld)('dispatch_name')]: 'D' },
                        relations: { [(0, line_stock_fixture_js_1.rel)('dispatch_job')]: jobId },
                    }));
                    return recordId;
                };
                const linked = (recordId, verb) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
                    const operationId = (0, line_stock_fixture_js_1.op)(`dispatch_action_${verb}`);
                    const prepared = (await w.app.runtime.operationGateway.prepareMoveReview(view, w.app.runtime.operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY));
                    return w.app.runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input: (prepared.input ?? null),
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: prepared.grant ?? null,
                    }, w.app.runtime.operationMediation.issueInvocation(view, 'UI'));
                });
                const dispatchState = async (recordId) => (await w.world.read('custom_dispatch', recordId)).values[`${NS}:derived_state_field.machine.custom_dispatch`];
                const one = await job('JOB-E', '1', '3');
                const d1 = await dispatch(one.recordId);
                w.succeeded(await linked(d1, 'start'));
                strict_1.default.deepEqual(await live(one.recordId), ['3']);
                w.succeeded(await linked(d1, 'stop'));
                strict_1.default.deepEqual(await live(one.recordId), []);
                strict_1.default.deepEqual((await holds(one.recordId)).map((h) => h.state), [option('released')]);
                // A waiting slip on the job rolls the dispatch back.
                const two = await job('JOB-F', '1', '1');
                const d2 = await dispatch(two.recordId);
                w.succeeded(await linked(d2, 'start'));
                w.succeeded(await w.take(two.recordId));
                strict_1.default.match(await rejected(linked(d2, 'stop')), /^MODULE_LINKED_STEP_REFUSED: rule LINE_STOCK_SLIP_WAITING: Parts slip .+ is waiting\. Take or discard it/u);
                strict_1.default.equal(await dispatchState(d2), `${NS}:state.custom_dispatch_started`);
                strict_1.default.deepEqual(await live(two.recordId), ['1']);
                // More than is free: the step's rule, with the sentence.
                const big = await job('JOB-G', '1', '500');
                const d3 = await dispatch(big.recordId);
                strict_1.default.match(await rejected(linked(d3, 'start')), /^MODULE_LINKED_STEP_REFUSED: rule LINE_STOCK_HOLD_REFUSED: Only .+ is free at this location/u, 'a linked hold move short of stock was not the step’s rule');
                strict_1.default.equal(await dispatchState(d3), `${NS}:state.custom_dispatch_open`);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

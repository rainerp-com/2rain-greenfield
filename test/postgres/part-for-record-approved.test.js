"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-361 (estimate 154 s)
/**
 * BATCH-260 on PostgreSQL: PART-FOR-JOB-1 beside ONE-DOOR-1. Closing a job needs
 * an approval and also finishes the case it links to. What arrived for the job
 * and is held for it is let go with the approved Close, once; when the case
 * refuses its step nothing is let go, and the approval is kept.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const CASE = 'custom_case';
const CLOSE = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_close`;
/** Close needs an approval, and finishes the case the job links to. */
const design = () => (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withOrderingFor)(true), {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Case',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, part_for_record_designs_js_1.entity)(CASE),
            initial: 'Open',
            states: [
                { label: 'Open' },
                { label: 'Finished' },
                { label: 'Stopped' },
            ],
            transitions: [
                { label: 'Finish', from: 'Open', to: 'Finished' },
                { label: 'Stop', from: 'Open', to: 'Stopped' },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            label: 'Case',
            target: (0, part_for_record_designs_js_1.entity)(CASE),
        },
        {
            kind: 'requireApproval',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            action: 'Close',
            requesterMayDecide: true,
        },
        {
            kind: 'extendLifecycle',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            states: [],
            transitions: [],
            stock: {
                lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
                beforeApproval: { take: ['Open'], hold: ['Open'] },
            },
        },
        {
            kind: 'addLinkedStep',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            action: 'Close',
            link: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_case`),
            operation: `${part_for_record_designs_js_1.ns}operation.${CASE}_action_finish`,
        },
    ],
});
(0, node_test_1.default)('BATCH-260: an approved close with a linked step lets go of what arrived once, and of nothing when the step is refused', { timeout: 900_000 }, async () => {
    const authored = design();
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-approved', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'part-for-record-approved', connection, pool);
        try {
            const { runtime, world } = w;
            const as = (work) => runtime.entry.run(w.manager, work);
            const stateOf = async (type, id) => String(Object.entries((await world.read(type, id)).values).find(([key]) => key.endsWith(`machine.${type}`))?.[1])
                .split('_')
                .at(-1);
            /** How often a hold for this line was let go. */
            const letGo = async (line) => {
                const r = w.table((0, part_for_record_designs_js_1.entity)('reservation'));
                const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${r.name}
                WHERE ${r.column((0, part_for_record_designs_js_1.field)('reservation_held_for_line'))} = $1
                  AND ${r.column((0, part_for_record_designs_js_1.field)('reservation_state'))} = $2`, [line, `${part_for_record_designs_js_1.ns}option.reservation_state_released`]);
                return rows[0].n;
            };
            /** A job with 3 held on arrival, approved for Close, reviewed. */
            const ready = async (name) => {
                const item = await w.item(name.toUpperCase());
                const { recordId: linked } = await world.create(CASE, { name });
                const { recordId } = await world.create(part_for_record_designs_js_1.JOB, { name }, { customer: w.customer, location: w.main, case: linked });
                const { recordId: line } = await world.create(`${part_for_record_designs_js_1.JOB}_lines`, { line_number: '1', description: 'Part', needed: '3' }, { parent: recordId, product: item });
                const order = await w.order(`Order ${name}`, [
                    { item, quantity: '3', for: line },
                ]);
                await w.receive(await w.arrival(`Truck ${name}`, order.recordId, [
                    { item, quantity: '3', origin: order.lines[0], cost: '4' },
                ]));
                await w.move(part_for_record_designs_js_1.JOB, recordId, 'open');
                strict_1.default.equal(await w.heldFor(line), 3);
                const { revision } = await world.read(part_for_record_designs_js_1.JOB, recordId);
                const approvalId = await as((view) => runtime.recordApprovals.submit(view, CLOSE, { recordId, expectedRevision: revision }, agent_world_js_1.COMPANY));
                strict_1.default.equal(await as((view) => runtime.recordApprovals.decide(view, approvalId, 'APPROVED', 'Checked')), 'decided');
                /** The review as the page shows it; the answer confirms it. */
                const reviewed = async () => {
                    const prepared = await as((view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), CLOSE, recordId, agent_world_js_1.COMPANY));
                    return () => as((view) => runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: CLOSE,
                        input: prepared.input ?? null,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: prepared.grant ?? null,
                    }, runtime.operationMediation.issueInvocation(view, 'UI')));
                };
                const approval = async () => (await pool.query('SELECT status FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0]?.status;
                const states = async () => [
                    await stateOf(part_for_record_designs_js_1.JOB, recordId),
                    await stateOf(CASE, linked),
                ];
                return { line, reviewed, approval, states, linked };
            };
            const both = await ready('Both');
            strict_1.default.equal((await (await both.reviewed())()).outcome, 'succeeded');
            strict_1.default.deepEqual(await both.states(), ['closed', 'finished']);
            strict_1.default.deepEqual([await w.heldFor(both.line), await letGo(both.line)], [0, 1], 'an approved close keeps what arrived, or lets it go twice');
            // The case is stopped between the review and the yes, so it cannot be
            // finished any more.
            const refused = await ready('Refused');
            const confirm = await refused.reviewed();
            await w.move(CASE, refused.linked, 'stop');
            await strict_1.default.rejects(confirm(), {
                code: 'MODULE_LINKED_STEP_REFUSED',
            });
            strict_1.default.deepEqual(await refused.states(), ['open', 'stopped']);
            strict_1.default.deepEqual([
                await w.heldFor(refused.line),
                await letGo(refused.line),
                await refused.approval(),
            ], [3, 0, 'APPROVED'], 'a close whose linked step is refused lets go of the goods');
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.finishVisit = exports.APPROVAL_NUMBER = exports.CONTRACT_NUMBER = exports.QUOTE_NUMBER = exports.STEP = exports.TYPES = exports.moveId = exports.VISIT = exports.JOB = exports.HIRE = void 0;
/**
 * SMALL-GAPS-275: a number that an action gives, beside the one a record has
 * from its first save. A hire has a quote number and gets a contract number at
 * “Agree”; a workshop's job gets an approval number at “Approve” or “Approve
 * by phone”, also when a visit's own action makes that move. Test words only
 * (rule 17).
 */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.HIRE = 'custom_hires';
exports.JOB = 'custom_jobs';
exports.VISIT = 'custom_visits';
const name = { label: 'Name', type: 'text', required: true };
const stages = (type, states, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const moveId = (authored, type, label) => String(authored.stateMachines
    .find((m) => m.entity.targetId === (0, proof_names_js_1.entity)(type))
    .transitions.find((t) => t.label === label).transitionId);
exports.moveId = moveId;
exports.TYPES = {
    name: 'Hires, jobs and visits',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Hires', [name]),
        stages(exports.HIRE, ['Quote', 'Agreed', 'Closed'], [
            ['Agree', 'Quote', 'Agreed'],
            ['Back to quote', 'Agreed', 'Quote'],
            ['Close', 'Agreed', 'Closed'],
            // Leads to the same stage, and is no new agreement.
            ['Reopen', 'Closed', 'Agreed'],
        ]),
        (0, three_in_one_setup_js_1.recordType)('Jobs', [name]),
        stages(exports.JOB, ['Draft', 'Approved'], [
            ['Approve', 'Draft', 'Approved'],
            ['Approve by phone', 'Draft', 'Approved'],
            ['Take back', 'Approved', 'Draft'],
        ]),
        (0, three_in_one_setup_js_1.recordType)('Visits', [name]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Job', (0, proof_names_js_1.entity)(exports.JOB), false),
        stages(exports.VISIT, ['Planned', 'Done'], [['Finish', 'Planned', 'Done']]),
    ]),
};
exports.STEP = {
    name: 'Finishing a visit approves its job',
    draft: () => ({
        kind: 'addLinkedStep',
        entity: (0, proof_names_js_1.entity)(exports.VISIT),
        action: 'Finish',
        link: (0, proof_names_js_1.relation)(`${exports.VISIT}_job`),
        operation: `${proof_names_js_1.N}operation.${exports.JOB}_action_approve`,
    }),
};
exports.QUOTE_NUMBER = {
    name: 'A hire has a quote number',
    draft: () => ({
        kind: 'declareNumbering',
        entity: (0, proof_names_js_1.entity)(exports.HIRE),
        label: 'Quote number',
        prefix: 'Q',
        start: '1',
        earlier: 'inOrder',
        name: 'yes',
    }),
};
exports.CONTRACT_NUMBER = {
    name: 'Agreeing a hire gives its contract number',
    draft: (authored) => ({
        kind: 'declareNumbering',
        entity: (0, proof_names_js_1.entity)(exports.HIRE),
        label: 'Contract number',
        prefix: 'C',
        start: '1',
        onMoves: [(0, exports.moveId)(authored, exports.HIRE, 'Agree')],
    }),
};
exports.APPROVAL_NUMBER = {
    name: 'Approving a job gives its approval number',
    draft: (authored) => ({
        kind: 'declareNumbering',
        entity: (0, proof_names_js_1.entity)(exports.JOB),
        label: 'Approval number',
        prefix: 'A',
        start: '0101',
        onMoves: ['Approve', 'Approve by phone'].map((label) => (0, exports.moveId)(authored, exports.JOB, label)),
    }),
};
/** A visit's own action, reviewed with its step and then confirmed, as on the
 * page: it approves the job of the visit. */
const finishVisit = (runtime, company, recordId) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
    const { operationGateway, operationMediation } = runtime;
    const operationId = `${proof_names_js_1.N}operation.${exports.VISIT}_action_finish`;
    const reviewed = await operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, recordId, company);
    return operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: reviewed.grant ?? null,
    }, operationMediation.issueInvocation(view, 'UI'));
});
exports.finishVisit = finishVisit;

import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { flowBranchWords } from '../../canonical-model/src/workflow-flow.js';
function duration(ms) {
    for (const [unit, size] of [
        ['day', 86400000],
        ['hour', 3600000],
        ['minute', 60000],
        ['second', 1000],
    ])
        if (ms > 0 && ms % size === 0)
            return `${ms / size} ${unit}${ms === size ? '' : 's'}`;
    return `${ms} ms`;
}
export function renderWorkflowReview(workflow, source, verification, labels, unattended, 
/** Acts it proposes that nobody may do as the rights stand. */
nobody = []) {
    const label = (id) => labels.get(id) ?? id;
    const { sites, coverage, journals } = verification;
    if (!journals.length || coverage.length !== journals.length)
        throw new Error('Workflow review is missing a fixture');
    const seen = new Set(coverage.flat());
    const quoted = (text) => JSON.stringify(text).replace(/[\u007f-\u009f\u2028\u2029]/gu, (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
    function step(encoded, index, before) {
        const call = JSON.parse(encoded);
        const proposal = (ticket) => {
            const asked = JSON.parse(before[ticket].request);
            return `the proposal ${label('act' in asked ? asked.act : '')}`;
        };
        const site = sites[index];
        const target = 'id' in call
            ? call.id
            : 'operationId' in call
                ? call.operationId
                : 'act' in call
                    ? call.act
                    : null;
        if (!site || site.method !== call.kind || site.target !== target)
            throw new Error('Workflow sample disagrees with its call site');
        switch (call.kind) {
            case 'now':
                return 'Reads the current time without asking.';
            case 'sleep':
                return `Waits ${duration(call.milliseconds)} without asking.`;
            case 'query':
                return `Reads ${label(call.id)} without asking.`;
            case 'operation':
                return unattended.has(call.id)
                    ? `Runs ${label(call.id)} without asking.`
                    : `Requests ${label(call.id)}. This action requires human approval.`;
            case 'requestApproval':
                return `Asks a person to approve ${quoted(call.summary)}${target ? ' (' + label(target) + ')' : ''}.`;
            case 'propose':
                return `Proposes ${label(call.act)} and says ${quoted(call.says)}. Nothing happens until a person who may do it says yes.`;
            case 'withdraw':
                return `Takes back ${proposal(call.ticket)}, if nobody answered it.`;
            case 'waitFor':
                return `Waits for ${call.branches
                    .map((branch) => flowBranchWords(branch, label, proposal))
                    .join(', or for ')}, whichever comes first.`;
            case 'waitForEvent':
                return 'Waits for a receipt event without asking.';
        }
    }
    const lines = [
        'Sample runs from the tests the drafter wrote, with made-up values. Each shows what the script does in that case, not every case.',
        ...coverage.slice(0, 5).flatMap((indices, i) => {
            const journal = journals[i];
            if (indices.length !== journal.length)
                throw new Error('Workflow sample is incomplete');
            return [
                `Test ${i + 1}`,
                ...(journal.length
                    ? journal.map(({ request }, n) => step(request, indices[n], journal))
                    : ['Finishes without making a call.']),
            ];
        }),
        ...nobody.map((act) => `Nobody here may do ${label(act)} today, so nobody could say yes to it. Give somebody that right first.`),
        'Calls in the script',
        ...sites.map((site, i) => `Line ${site.line}: ${site.method}${site.target ? ' — ' + label(site.target) : ''}${site.branch ? ' (conditional)' : ''}${site.loop ? ' (in a loop)' : ''}${site.fields.length ? ' · inputs: ' + site.fields.map(label).join(', ') : ''}${seen.has(i) ? '' : ' · not shown in any test'}`),
        ...[
            ...workflow.grants.operations,
            ...workflow.grants.queries,
            ...(workflow.grants.reads ?? []),
            ...(workflow.grants.proposes ?? []),
        ]
            .filter((id) => !sites.some((site) => site.target === id))
            .map((id) => `${label(id)} — declared but never called`),
        'Body digest ' + workflow.bodyDigest,
        'Source',
        source,
    ];
    return reviewed(workflow.bodyDigest, lines.join('\n'));
}
/** What whoever approves reads when a workflow is taken off. */
export const renderWorkflowTakenOff = ({ workflowId }) => reviewed(workflowId, `Takes off the workflow ${workflowId}. Nothing starts it any more. Its open runs stand still, and what they still ask can no longer be answered. What was done stays.`);
function reviewed(of, text) {
    const digest = createHash('sha256')
        .update(canonicalize(['northstar.workflow-review/v1', of, text]))
        .digest('hex');
    return { text, digest };
}
export function workflowReviewDecision(patchId, renderedDigest, pointer) {
    return createHash('sha256')
        .update(canonicalize([
        'northstar.workflow-review-decision/v1',
        patchId,
        renderedDigest,
        pointer.releaseId,
        pointer.pointerId,
        pointer.fence,
    ]))
        .digest('hex');
}

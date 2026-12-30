import { approvalStepLines } from '../../../packages/runtime/src/approval-card.js';
import { listWholeness } from '../../../packages/customization/src/step-list-words.js';
/**
 * ONE-DOOR-1 (b): what the approver reads of the linked step an action also
 * does, on the Record approvals page and in the record page's own rail alike.
 */
const h = (value) => value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export function recordApprovalSteps(operations, request, 
/** The record type's name on the application's own pages. */
typeLabel, 
/** STEPS-2 (a): what a field, or a choice of it, is called. */
fieldLabel, 
/** STEPS-2: how the page draws the figures a step posts. */
table) {
    const steps = request.linkedSteps ?? [];
    // STEPS-1: the approver reads every step, in the order they run.
    const told = approvalStepLines(operations, steps, typeLabel, fieldLabel)
        .map(({ access, sentence, figures }) => `<p data-approval-linked-step="${access}">${h(sentence)}</p>${table ? figureTables(figures, table) : ''}`)
        .join('');
    return steps.length > 1
        ? `${told}<p data-approval-steps-together>The action and its steps are one confirmation. ${listWholeness(steps.some(({ whenRefused }) => whenRefused !== undefined))}</p>`
        : told;
}
/** STEPS-2: the figures of a posting step, then the lines of its invoice. */
function figureTables(figures, table) {
    if (!figures)
        return '';
    return [
        ...(figures.rows.length ? [table(figures.columns, figures.rows)] : []),
        ...(figures.lines?.tables ?? []).map(({ title, columns, rows, more }) => `<p>${h(title)}</p>${rows.length ? table(columns, rows) : '<p>No lines.</p>'}${more ? `<p>And ${String(more)} more lines.</p>` : ''}`),
    ].join('');
}

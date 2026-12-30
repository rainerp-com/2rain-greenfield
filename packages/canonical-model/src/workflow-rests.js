/**
 * CODE-FLOW-1: what a workflow proposes and reads has to be there, and has to be
 * something a workflow may propose or read. That is asked with force ONCE, when
 * a person drafts the workflow. Afterwards a design may lose an act, or gain an
 * approval on it, and we may change a list or an entry of our own: then the
 * workflow RESTS. Nothing starts it, whoever approves the change reads why, and
 * no other change of the company is ever refused for it.
 */
import { COMPANY_QUERY_PROVIDER } from './company-query.js';
import { engineCatalogue, figureReadsWhole, readsWhole, } from './engine-sources.js';
import { linkableAction } from './linked-step.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { keptFromRole } from './role-reads.js';
import { STEP_CATALOG } from './step-catalog.js';
/** What the effects of an operation are that a person's button does to ONE
 * record that is there: only such an act can be proposed. */
export const PROPOSABLE_EFFECTS = new Set([
    'updateRecordEffect',
    'transitionStateEffect',
    'archiveRecordEffect',
    'restoreRecordEffect',
    'registeredCapabilityEffect',
]);
/**
 * CODE-FLOW-1: why an act cannot be a prepared press, or null. The list is
 * closed: an act that commits in several parts, decides something, gives a
 * right or is a person's own clock is none, and says so when it is drafted.
 */
export function proposalProblem(design, operationId) {
    const revision = design;
    const operation = revision.operations.find((one) => one.operationId === operationId && one.lifecycle !== 'retired');
    if (!operation)
        return 'It proposes an act that is not there any more.';
    const act = `“${operation.label ?? operationId}”`;
    if (operation.effect.kind === 'createRecordEffect')
        return `A workflow makes a new record by itself or proposes a button that makes one; it cannot propose ${act}.`;
    const merged = mergedSteps(revision);
    const move = merged.stateMachines
        ?.flatMap(({ transitions }) => transitions)
        .find(({ transitionId }) => transitionId === operation.effect.transition?.targetId);
    if (move?.approval !== undefined || operation.changeApproval !== undefined)
        return `${act} needs an approval of its own, so a workflow cannot propose it: a person asks for it on the record.`;
    if ((move && stepsOfMove(merged, move).length > 0) ||
        operation.opens !== undefined)
        return `A workflow cannot propose ${act} yet: it also does other steps, and those are read on the record's own page. A person presses it there.`;
    if (operation.effect.kind !== 'registeredCapabilityEffect')
        return PROPOSABLE_EFFECTS.has(operation.effect.kind)
            ? null
            : `A workflow cannot propose ${act}.`;
    const types = revision
        .entities;
    const kind = types
        .map(({ entityId }) => linkableAction(revision, operationId, String(entityId)))
        .find((one) => one?.kind)?.kind;
    if (!kind || !STEP_CATALOG[kind].workflowMayPrepare)
        return `A workflow cannot propose ${act} yet: its button does more than one yes can prepare. A person presses it on the record.`;
    if (kind !== 'makeRecord')
        return null;
    const button = (revision
        .documentGenerations ?? []).find((one) => one.operationId === operationId);
    return button?.target?.repeat === 'once'
        ? null
        : `A workflow can propose only a button that makes its record once for each record; ${act} makes another at every press.`;
}
/** BATCH-284: what the body of a workflow can be handed whole: what a query can
 * read, and the answer of a company's own query. */
export const readableByWorkflow = (source) => source.provider === COMPANY_QUERY_PROVIDER || readsWhole(source);
/** Of these sources and figures, the ones a workflow may read, by their IDs. */
export const workflowReadsOf = (sources, figures) => ({
    sources: new Map([...sources]
        .filter(readableByWorkflow)
        .map((one) => [one.sourceId, one])),
    figures: new Map([...figures]
        .filter(figureReadsWhole)
        .map((one) => [one.figureId, one])),
});
/** Why a source or a figure of an engine cannot be read, or null. */
function readProblem(catalogue, id) {
    const source = catalogue.sources.get(id);
    const figure = catalogue.figures.get(id);
    return source
        ? readableByWorkflow(source)
            ? null
            : `A workflow cannot read “${source.label}”: what it tells depends on the person who looks, on a day somebody asks for, or is worked out for a page.`
        : figure
            ? figureReadsWhole(figure)
                ? null
                : `A workflow cannot read “${figure.label}”: it is worked out for the person and the page that show it.`
            : `It reads ${id}, and no engine of this design gives that.`;
}
/** Why one rests whose start or grant does not resolve any more: the compiler
 * finds that, and names the workflow in the release. */
export const WORKFLOW_LOST_ITS_GROUND = 'What starts it, or an action or list it uses, is not there any more or has changed.';
/** What whoever approves reads of one that rests from now on. */
export const workflowRestsLine = (workflowId, why) => `The workflow “${workflowId}” rests from now on: nothing starts it. ${why}`;
/** Or its own examples: it is tried again before each release. */
export const WORKFLOW_EXAMPLES_FAIL = 'Its own examples no longer pass in this version: something it makes or reads asks for more than it gives. Save it again with examples that pass.';
/** Why this workflow cannot run in this design, or null. */
export function workflowRestsBecause(design, { grants }, 
/** The catalogue of this very design, where it was asked for already. */
catalogue) {
    const { proposes = [], reads = [] } = grants;
    for (const act of proposes) {
        const problem = proposalProblem(design, act);
        if (problem)
            return problem;
    }
    if (!reads.length)
        return null;
    const known = catalogue ?? engineCatalogue(design);
    for (const id of reads) {
        const problem = readProblem(known, id);
        if (problem)
            return problem;
    }
    // What stands under a list it reads can grow without anybody touching it.
    const kept = keptFromRole(design, reads, known);
    return kept
        ? `What it reads may tell ${kept}, and it could pass that on. It goes on by itself when that is not so any more.`
        : null;
}

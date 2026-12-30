import { recordReadState } from '../../runtime/src/record-read-state.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { takesAnew, } from '../../canonical-model/src/record-hold.js';
import { moveTargetNow, readLinkedRecord, stepTargetNow, } from './linked-step-runner.js';
import { stepOf } from './record-holds.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
/** The compiled steps of an approved move; empty for every other operation. */
export function approvedSteps(definition) {
    return definition.effect.kind === 'transitionStateEffect' &&
        definition.effect.approval
        ? (definition.effect.linkedSteps ?? [])
        : [];
}
/**
 * The approved steps with the record each is about now: the one the link
 * names, or the one an exchange gave the record since (`moveTargetNow`), as
 * the step itself finds it. Under the module role.
 */
async function stepsNow(client, storage, view, definition, recordId) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const now = [];
    for (const step of approvedSteps(definition)) {
        // STEPS-2: what the list makes is not there yet; its figures are bound.
        if (step.madeBy) {
            now.push({ step, source: null, does: 'other', takes: false });
            continue;
        }
        const source = await readLinkedRecord(client, storage, definition.effect.entity.targetId, step, recordId);
        const move = step.operationKind === 'move'
            ? catalog.find((one) => one.operationId === step.operationId &&
                one.effect.kind === 'transitionStateEffect')
            : undefined;
        if (!move) {
            // STEPS-1 (c): an engine action over a link that can have a unit drafts
            // from the one this record has now; an exchange since asks again.
            const signed = source?.target;
            if (signed)
                source.target = await stepTargetNow(client, view, definition, step, undefined, recordId, signed);
            now.push({
                step,
                source,
                does: 'other',
                takes: false,
                ...(source?.target !== signed ? { exchanged: true } : {}),
            });
            continue;
        }
        const { does, stopped } = stepOf(catalog, definition, step.relationId, move.effect);
        if (does !== 'other' && source?.target)
            source.target = await moveTargetNow(client, view, definition, step, { definition: move }, recordId, source.target);
        now.push({
            step,
            source,
            does,
            takes: takesAnew(does, move.effect.fromStateId, stopped),
        });
    }
    return now;
}
/** What an approval is bound to of each step, as the records are now. */
export async function boundSteps(client, storage, view, definition, recordId) {
    if (!approvedSteps(definition).length)
        return [];
    return (await stepsNow(client, storage, view, definition, recordId)).map(({ step, source, does, exchanged }) => does === 'other'
        ? exchanged
            ? { ...step, about: source?.target ?? null }
            : step
        : { ...step, does, about: source?.target ?? null });
}
/**
 * STEPS-2: may the approver read what a posting step posts? The record itself,
 * and everything its button's review reads: a stored cost is told only to a
 * person who may read what it was worked out from.
 */
async function mayReadPosted(queries, view, operation, company, storage, said) {
    if (!queries || !operation || company === null)
        return 'unavailable';
    const eligible = queries.previewEligibility?.bind(queries);
    if (!eligible)
        return 'unavailable';
    try {
        for (const queryId of new Set([
            operation.readBackQueryId,
            ...(storage.documentStock?.operations
                .find(({ operationId }) => operationId === operation.operationId)
                ?.reads.map(({ queryId }) => queryId) ?? []),
            // STEPS-2 (c): the lines of the invoice, by the reads that drew them.
            ...(said?.lines?.queryIds ?? []),
        ]))
            if (!queryId ||
                (await eligible(view, queryId, company)) !== 'eligible')
                return 'policy';
        return !said?.issued ||
            (await customerName(queries, view, said.issued, company))
            ? 'read'
            : 'policy';
    }
    catch {
        return 'unavailable';
    }
}
/** The invoice's customer as this reader may know it; null when they may not. */
async function customerName(queries, view, { customerRecord }, company) {
    const { entityId, recordId } = customerRecord;
    const name = (await readRecordLabels(queries, view, entityId, [recordId], company)).get(recordId);
    return name === undefined || name === UNOPENABLE_RECORD ? null : name;
}
export async function approvalLinkedSteps(
/** One read under the module role, in the caller's scope. */
read, 
/** The reader's own queries; absent, nothing can be shown to be readable. */
queries, view, definition, record, 
/** STEPS-2: what the asker read of each posting step. */
figures = []) {
    const steps = approvedSteps(definition);
    const effect = definition.effect;
    if (!steps.length || effect.kind !== 'transitionStateEffect')
        return [];
    const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
    const told = [];
    const found = await read((client, storage) => stepsNow(client, storage, view, definition, record.recordId));
    for (const { step, source, does, takes } of found) {
        if (step.madeBy && step.setField) {
            // The design's own value, on a record that is not there yet.
            told.push({
                operationId: step.operationId,
                targetEntityId: step.targetEntityId,
                acts: true,
                made: true,
                setField: step.setField,
                access: 'read',
            });
            continue;
        }
        if (step.madeBy) {
            const said = figures.find(({ stepId }) => stepId === step.stepId);
            const access = await mayReadPosted(queries, view, operations.find((op) => op.operationId === step.operationId), record.companyId, await read((_client, storage) => Promise.resolve(storage)), said);
            told.push({
                operationId: step.operationId,
                targetEntityId: step.targetEntityId,
                posts: true,
                access,
                ...(access === 'read' && said
                    ? {
                        figures: {
                            summary: said.summary,
                            columns: said.columns,
                            rows: said.rows,
                            ...(said.issued ? { issued: said.issued } : {}),
                            ...(said.lines ? { lines: said.lines } : {}),
                            ...(said.day ? { day: said.day } : {}),
                        },
                    }
                    : {}),
            });
            continue;
        }
        const design = {
            operationId: step.operationId,
            targetEntityId: step.targetEntityId,
            ...(step.whenRefused ? { whenRefused: step.whenRefused } : {}),
            ...(step.operationKind === 'action' ? { acts: true } : {}),
            ...(step.setField ? { setField: step.setField } : {}),
            ...(step.relationId === undefined ? { own: true } : {}),
        };
        if (!source || source.company !== record.companyId) {
            told.push({ ...design, access: 'unavailable' });
            continue;
        }
        if (!source.target) {
            told.push({ ...design, access: 'empty' });
            continue;
        }
        // Asked as the reader, of the query that reads the linked type, in the
        // record's company (a linked step stays in one company).
        const access = await recordReadState(queries, view, {
            recordType: step.targetEntityId,
            recordId: source.target,
            companyId: source.company,
        });
        told.push({
            ...design,
            access,
            ...(access === 'read' ? { targetRecordId: source.target } : {}),
            // No rule stands on an action that needs an approval (`asked`).
            ...(access === 'read' && does !== 'other' && does !== 'asked'
                ? { does: takes ? 'takes' : does }
                : {}),
        });
    }
    return told;
}

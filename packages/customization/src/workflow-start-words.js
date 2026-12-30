import { engineFactDeclarations } from '../../canonical-model/src/engine-facts.js';
import { TIME_CLOCK_STATE_FACT, TIME_CLOCK_VALUES, } from '../../canonical-model/src/time-clock.js';
import { givesOldStart } from '../../canonical-model/src/workflow-trigger-events.js';
/**
 * HAPPENED-1: what starts an automation, in the words of the screen, for the
 * person who approves it. A name that cannot be found is shown as its ID,
 * never left out.
 */
export function workflowStartWords(trigger, revision) {
    if (typeof trigger === 'string')
        return givesOldStart(revision)
            ? 'A posted goods receipt starts it.'
            : 'Nothing here starts it: this version posts no goods receipt of its own.';
    const { entities, fields, stateMachines = [] } = revision;
    const type = `“${entities.find((e) => e.entityId === trigger.recordTypeId)?.label ??
        trigger.recordTypeId}”`;
    const from = (label) => (label ? ` from “${label}”` : '');
    switch (trigger.kind) {
        case 'recordCreated':
            return `Each new ${type} record starts it.`;
        case 'recordTransitioned': {
            const states = stateMachines.flatMap((m) => m.states);
            const label = (id) => id && (states.find((s) => s.stateId === id)?.label ?? id);
            return `Each ${type} record that moves${from(label(trigger.fromStateId))} to “${label(trigger.toStateId)}” starts it.`;
        }
        case 'engineFactChanged': {
            const values = engineFactDeclarations(revision).find((d) => d.factId === trigger.factId &&
                d.ownerTypeId === trigger.recordTypeId)?.values ?? [];
            const label = (id) => id && (values.find((v) => v.valueId === id)?.label ?? id);
            // Who may read what it makes learns this, with or without “See time”.
            const told = trigger.factId === TIME_CLOCK_STATE_FACT
                ? ` Whoever may read what it makes learns that somebody ${trigger.toValueId === TIME_CLOCK_VALUES.clockedOut ? 'left' : 'began work on'} that record, and when, but not who.`
                : '';
            return `Each time “${label(trigger.toValueId)}” is recorded on a ${type} record${from(label(trigger.fromValueId))}, it starts.${told}`;
        }
        case 'scheduledOnField':
            return `The date in “${fields.find((f) => f.fieldId === trigger.fieldId)?.label ??
                trigger.fieldId}” of a ${type} record starts it.`;
        case 'conditionOnRecord':
            return `A ${type} record starts it when its condition becomes true.`;
    }
}
/**
 * CODE-FLOW-1: an act a workflow may propose, as its button says it and on
 * which record type, for the person who approves the workflow. A type that
 * cannot be told from the design is left out; the act itself never is.
 */
export function actWords(operationId, revision) {
    const rows = (key) => {
        const found = revision[key];
        return Array.isArray(found) ? found : [];
    };
    const target = (value) => value?.targetId;
    const operation = rows('operations').find((one) => one.operationId === operationId);
    const effect = operation?.effect;
    const transition = target(effect?.transition);
    const type = target(effect?.entity) ??
        (transition &&
            target(rows('stateMachines').find((machine) => machine.transitions.some((one) => one.transitionId === transition))?.entity)) ??
        rows('documentGenerations').find((one) => one.operationId === operationId)
            ?.sourceEntityId;
    const on = rows('entities').find((one) => one.entityId === type)?.label;
    return `“${String(operation?.label ?? operationId)}”${on ? ` on “${String(on)}”` : ''}`;
}

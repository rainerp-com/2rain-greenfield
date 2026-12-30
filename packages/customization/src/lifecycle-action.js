import { z } from 'zod';
import { isTenantId } from './apply/shared.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => row.lifecycle !== 'retired';
const idOf = (value) => value?.targetId;
const ASKED = new Set([
    'dateFieldType',
    'textFieldType',
    'booleanFieldType',
    'enumFieldType',
]);
export function lifecycleActionTargets(design) {
    return rows(design, 'stateMachines')
        .filter(active)
        .flatMap((machine) => {
        const entity = String(idOf(machine.entity));
        const type = rows(design, 'entities').find((one) => one.entityId === entity);
        if (!type || !active(type) || !isTenantId(entity))
            return [];
        const edit = rows(design, 'operations').find((op) => active(op) &&
            op.effect?.kind === 'updateRecordEffect' &&
            idOf(op.effect.entity) === entity);
        return [
            {
                entity,
                label: String(type.label ?? entity),
                states: rows(machine, 'states').map((state) => String(state.label)),
                fields: rows(design, 'fields')
                    .filter((field) => active(field) &&
                    idOf(field.entity) === entity &&
                    !field.numbering &&
                    ASKED.has(String(field.fieldType?.kind)))
                    .map((field) => ({
                    id: String(field.fieldId),
                    label: String(field.label ?? field.fieldId),
                })),
                ...(edit ? { editRight: String(idOf(edit.permission)) } : {}),
            },
        ];
    })
        .sort((a, b) => a.label.localeCompare(b.label));
}
export const LifecycleActionDraft = z.strictObject({
    entity: z.string().min(1).max(180),
    action: z.string().trim().min(1).max(80),
    from: z.string().trim().min(1).max(80),
    to: z.string().trim().min(1).max(80),
    asks: z.array(z.string().min(1).max(180)).max(8).optional(),
    /** Whoever may edit the record may do it; else it gets a right of its own. */
    sharesEditRight: z.boolean().optional(),
});
export function draftLifecycleAction(targets, input) {
    const choice = LifecycleActionDraft.parse(input);
    const target = targets.find(({ entity }) => entity === choice.entity);
    if (!target)
        throw new Error('Choose a listed record type with stages.');
    const known = (label) => target.states.find((state) => state.toLowerCase() === label.toLowerCase());
    const from = known(choice.from);
    if (!from)
        throw new Error(`Choose the stage it starts in: ${target.states.join(', ')}.`);
    if (choice.asks?.some((id) => !target.fields.some((one) => one.id === id)))
        throw new Error(`Choose listed fields of ${target.label}.`);
    const to = known(choice.to) ?? choice.to;
    return {
        kind: 'extendLifecycle',
        entity: target.entity,
        states: known(choice.to) ? [] : [{ label: choice.to }],
        transitions: [
            {
                label: choice.action,
                from,
                to,
                ...(choice.asks?.length ? { asks: choice.asks } : {}),
                ...(choice.sharesEditRight && target.editRight
                    ? { right: target.editRight }
                    : {}),
            },
        ],
    };
}
/** What the owner and the approver read of an added action. */
export function lifecycleActionSentence(target, added) {
    const asks = (added.asks ?? []).map((id) => target.fields.find((one) => one.id === id)?.label ?? id);
    return `“${added.label}” moves a ${target.label} from ${added.from} to ${added.to}.${asks.length ? ` The person fills in ${asks.join(', ')} first, and it is stored with the move.` : ''} ${added.right ? `Whoever may edit a ${target.label} may do it; it makes no right of its own.` : 'It gets a right of its own, which nobody has until you give it.'}`;
}

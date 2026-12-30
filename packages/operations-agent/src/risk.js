import { effectKind } from './catalog.js';
export function operationRisk(catalog, operation, writtenFieldIds, immediateEdits) {
    const kind = effectKind(operation);
    const tier = operation.tier;
    if (tier !== 'o0' && tier !== 'o1')
        return {
            riskClass: 'needsYes',
            reason: 'The assistant cannot tell what this does, so it needs your OK.',
        };
    if ('booking' in operation &&
        operation.booking?.bindingVersion === 'booking.exactSet/v1')
        return {
            riskClass: 'needsYes',
            reason: 'Changing these resource reservations needs your OK.',
        };
    // LINK-SET-LATER S1 (confirm2 B2): a link change runs only after a
    // person's yes, whatever its catalog says about confirmation. The plan is
    // not run at once and the yes on the plan card is the confirmation.
    if (kind === 'setRelationEffect')
        return {
            riskClass: 'needsYes',
            reason: 'Changing a link needs your OK.',
        };
    if (tier === 'o1')
        return {
            riskClass: 'needsYes',
            reason: "This moves stock or money, or settles a document's status for good, so it needs your OK.",
        };
    if (operation.confirmation !== 'none')
        return {
            riskClass: 'needsYes',
            reason: 'This change needs your OK.',
        };
    if (kind === 'createRecordEffect')
        return { riskClass: 'needsYes', reason: 'Adding a record needs your OK.' };
    if (kind === 'updateRecordEffect') {
        const keys = operation.inputContract?.closedArgumentKeys ?? [];
        const entity = catalog.operationEntity(operation);
        if (catalog.confirmationRequiredFor.has(entity) ||
            writtenFieldIds.some((id) => catalog.confirmationRequiredFor.has(id)))
            return {
                riskClass: 'needsYes',
                reason: 'This changes a setting, so it needs your OK.',
            };
        // A field another operation of the record type writes only with the
        // person's confirmation (a period's reopen) is guarded: changing it, or
        // putting it back, needs that confirmation too.
        const fields = new Set(operation.inputContract?.writableFieldIds ?? []);
        const guarded = catalog.operations.some((candidate) => candidate !== operation &&
            candidate.confirmation !== 'none' &&
            catalog.operationEntity(candidate) === entity &&
            (candidate.inputContract?.writableFieldIds ?? []).some((field) => fields.has(field)));
        if (guarded)
            return {
                riskClass: 'needsYes',
                reason: 'This changes something that always needs your OK.',
            };
        // The owner of the record type decides which of its fields may change at
        // once. A type no capability owns follows the release's own compiled
        // declaration, which never loosens an owned type.
        const owner = immediateEdits.find((declaration) => declaration.ownedEntityIds.includes(entity));
        const compiled = catalog.reversibility.get(operation.operationId);
        const compiledFields = new Map((compiled?.fields ?? []).map((field) => [field.fieldId, field]));
        const declared = new Map(owner
            ? // A consumer the release declares (a tenant workflow, rule or
                // billing plan reading the field) still makes an owned field ask.
                owner.immediateFields.flatMap((field) => compiledFields
                    .get(field.fieldId)
                    ?.because.includes('readByConsumer')
                    ? []
                    : [[field.fieldId, field]])
            : writtenFieldIds.flatMap((fieldId) => {
                const field = compiledFields.get(fieldId);
                return field &&
                    field.undo === 'exact' &&
                    field.inverse === 'restorePriorValues' &&
                    field.reach === 'record'
                    ? [
                        [
                            fieldId,
                            compiled?.holdsWhile
                                ? { holdsWhile: compiled.holdsWhile }
                                : {},
                        ],
                    ]
                    : [];
            }));
        const holdsWhile = writtenFieldIds.flatMap((field) => {
            const condition = declared.get(field)?.holdsWhile;
            return condition ? [condition] : [];
        });
        return keys.includes('patch') &&
            keys.includes('expectedRevision') &&
            operation.infrastructure?.optimisticRevision === 'compareAndIncrement' &&
            writtenFieldIds.length > 0 &&
            writtenFieldIds.every((field) => declared.has(field) && fields.has(field))
            ? {
                riskClass: 'reversible',
                reason: 'Undo puts the old values back.',
                inverse: {
                    kind: 'restorePriorValues',
                    operationId: operation.operationId,
                },
                ...(holdsWhile.length > 0 ? { holdsWhile } : {}),
            }
            : {
                riskClass: 'needsYes',
                reason: 'The assistant cannot verify Undo for this change, so it needs your OK.',
            };
    }
    return {
        riskClass: 'needsYes',
        reason: kind === 'archiveRecordEffect'
            ? 'Archiving needs your OK.'
            : kind === 'restoreRecordEffect'
                ? 'Bringing back an archived record needs your OK.'
                : kind === 'transitionStateEffect'
                    ? "Changing a document's status needs your OK."
                    : 'This change cannot be undone, so it needs your OK.',
    };
}
/**
 * AI-EMPLOYEE-S1: the owner's confirmation classes (design note §5.1), riskiest
 * last. An AI employee's plan is classed by its riskiest step; the owner's
 * setting for that class decides whether it asks. The host classes from the
 * compiled operation, never from anything the model says.
 */
export const CONFIRMATION_CLASSES = Object.freeze([
    'read',
    'reversibleEdit',
    'createUpdate',
    'bulk',
    'deleteRetire',
    'customize',
    'permissions',
    'signForBusiness',
    'outwardSend',
    'moneyMoving',
]);
/** A plan writing more records than this is a bulk change. */
export const BULK_PLAN_STEPS = 10;
/** A capability that sends outside the company (email, SMS, message, portal). */
const outwardCapability = /(?:^|[:._-])(?:communications?|email|sms|message|messages|notify|notifications?|send|outbound)(?:$|[._-])/u;
export function confirmationClassOf(operation, risk) {
    const effect = operation.effect;
    const capability = effect?.capability?.targetId ?? '';
    if (outwardCapability.test(capability.split(':capability.')[1] ?? ''))
        return 'outwardSend';
    const tier = operation.tier;
    // o1 moves stock or money or settles a document for good; an operation the
    // host cannot class is treated as the riskiest class.
    if (tier !== 'o0' && tier !== 'o1')
        return 'moneyMoving';
    if (tier === 'o1')
        return 'moneyMoving';
    const kind = effectKind(operation);
    if (kind === 'archiveRecordEffect')
        return 'deleteRetire';
    return risk.riskClass === 'reversible' ? 'reversibleEdit' : 'createUpdate';
}
/** The classes a plan touches: its steps', plus bulk when it is large. */
export function planConfirmationClasses(classes) {
    return classes.length > BULK_PLAN_STEPS ? [...classes, 'bulk'] : [...classes];
}
/**
 * Whether the owner's settings let a plan run without asking: only when no
 * class the plan touches is set to ask (review fix 2: an "ask" on a lower
 * class is never skipped because a riskier class runs).
 */
export function settingsRunPlan(settings, classes) {
    return planConfirmationClasses(classes).every((value) => settings[value] !== 'ask');
}
/** The riskiest class of a plan, counting a large plan as bulk. */
export function planConfirmationClass(classes) {
    const rank = (value) => CONFIRMATION_CLASSES.indexOf(value);
    return planConfirmationClasses(classes).reduce((riskiest, value) => (rank(value) > rank(riskiest) ? value : riskiest), 'read');
}

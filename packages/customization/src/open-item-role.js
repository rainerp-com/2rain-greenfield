import { BroughtButtonSchema } from '../../canonical-model/src/popup-actions.js';
import { CanonicalIdSchema, HELD_MONEY_ROLE, OPEN_ITEM_APPLY_CAPABILITY, OPEN_ITEM_CARRY_IN_CAPABILITY, OPEN_ITEM_ISSUE_CAPABILITY, OPEN_ITEM_UNAPPLY_CAPABILITY, OPEN_ITEM_VOID_CAPABILITY, } from '@north-star/canonical-model';
import { z } from 'zod';
import { WrittenPage } from './rows-pages.js';
/**
 * OPEN-ITEM-1 slice 3: two Customize members that give a tenant-built record
 * type the open-item role from inside the app (no definition-file edit).
 *
 * `declareOpenItem` names a record type's roles (counterparty link, currency,
 * number, dates, figures, lines or an entered amount, the five states and
 * the issue and void actions) and its number series. Applying it turns the
 * generated issue and void actions into the core's person-confirmed
 * operations, makes update, archive and restore draft-only, assigns the
 * number at issue per company, makes the currency create-only and keeps the
 * core-written figures out of every editor.
 *
 * `declareOpenItemApplication` names a record type that moves amounts from a
 * credit-side open item to a debit-side one of the same direction. Its create
 * becomes the core's apply, its archive the core's unapply, its update and
 * restore go, and every field but the amount becomes optional (only the core
 * writes it).
 *
 * The compiler's binder (`bindOpenItems`) still checks every role; these
 * members refuse, typed, what applying would make unsafe or silently change:
 * a second declaration of one record type (its direction, side and number
 * series are fixed once declared), a number field that already counts in a
 * series, an application across directions or sides.
 */
const id = CanonicalIdSchema;
export const DeclareOpenItemSchema = z.strictObject({
    kind: z.literal('declareOpenItem'),
    /** A tenant record type, company owned, with its lifecycle declared. */
    entity: id,
    direction: z.enum(['receivable', 'payable']),
    side: z.enum(['debit', 'credit']),
    /** The required link to the counterparty (a relation ID). */
    counterparty: id,
    currencyField: id,
    numberField: id,
    documentDateField: id.optional(),
    dueDateField: id.optional(),
    subtotalField: id,
    totalField: id,
    appliedField: id,
    balanceField: id,
    /** An item with lines: the line table's parent link and its amount field. */
    lines: z.strictObject({ relation: id, amountField: id }).optional(),
    /** A line-less item: its entered amount. */
    amountField: id.optional(),
    /** CREDIT-PART-1: a customer credit that takes back lines of one invoice:
     * its required link to the invoice, its lines' to the invoice line. */
    creditsLines: z
        .strictObject({
        invoice: id,
        line: id,
        /** BILL-TAKEN-1: how much of the invoice line comes back, optional. */
        quantity: id.optional(),
        /** CREDIT-LINE-ACCOUNT-1: each line lowers the account its own line was
         * billed to. Said for a supplier's bill and for an invoice whose lines
         * choose their account, and for no other: both are money parts of their
         * own, held back by this word where a signed-in owner may not set them up. */
        eachAccount: z.literal(true).optional(),
    })
        .optional(),
    /** SUPPLIER-CREDIT-1: a supplier credit for goods sent back: its required
     * link to the return, its lines' to the return line and their quantity. */
    returnedGoods: z
        .strictObject({ return: id, line: id, quantity: id })
        .optional(),
    /** State IDs of the record type's lifecycle. */
    states: z.strictObject({
        draft: id,
        open: id,
        partiallySettled: id,
        settled: id,
        void: id,
    }),
    /** The lifecycle's draft -> open transition (a transition ID). */
    issue: id,
    /** The lifecycle's open -> void transition, when it can be voided. */
    void: id.optional(),
    /** The series every issued number counts in, per company. */
    numbering: z.strictObject({
        prefix: z.string().regex(/^[A-Z][A-Z0-9]{0,7}$/u),
        minimumDigits: z.int().min(1).max(12).optional(),
        start: z.int().min(1).max(1_000_000_000).optional(),
    }),
    /**
     * MARK-SENT-1: "notMarked" leaves "Mark as sent" and the "Issued, not sent"
     * filter out of this document; "marked" gives them to a supplier's one.
     * Absent: a customer's document has them; a supplier's, and money held for a
     * record, does not.
     */
    sending: z.enum(['marked', 'notMarked']).optional(),
    /** Written when the change is drafted, never by its author: the buttons it
     * brings (BUTTON-ACTS-1). None stored, none written. */
    buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
export const DeclareOpenItemApplicationSchema = z.strictObject({
    kind: z.literal('declareOpenItemApplication'),
    /** A tenant record type, company owned, that is not itself an open item. */
    entity: id,
    /** Its required link to the credit-side item the amount comes from. */
    source: id,
    /** Its required link to the debit-side item the amount settles. */
    target: id,
    amountField: id,
    /**
     * OPEN-ITEM-TARGET-AUTHOR-1 (opt-in, written only as `true`): the target
     * type's own issue becomes the one person-confirmed operation that issues
     * the target and applies one named, already posted source to it for its
     * whole total (`targetIssue`, `openItem.issueApply/v2`), so the target is
     * never posted alone. Absent, the declaration is exactly as before.
     */
    targetIssue: z.literal(true).optional(),
});
/**
 * OO-2a (OPENING-OPEN-ITEMS note §2): give a declared open-item type its
 * carry-in, the person-confirmed action that brings an item still open at
 * cut-over into the books for the amount still owed. Needs the type's posting
 * rule (declareOpenItemPosting) first. `legacyGrossField` keeps the old
 * system's original gross as evidence; it is never posted.
 */
export const DeclareOpenItemCarryInSchema = z.strictObject({
    kind: z.literal('declareOpenItemCarryIn'),
    /** IMPORT-BOOKS-1: the page for rows its list also gets, whole, as it was
     * written when this was drafted. A member from before has none. */
    writes: WrittenPage.optional(),
    /** A tenant record type already declared an open item. */
    entity: id,
    /** An optional money field of the type for the original gross. */
    legacyGrossField: id.optional(),
    /** MOVE-IN-1: the date field it is due on, where the type names none yet, or
     * 'new' for a new field “Due date”. The form and the assistant always say it.
     * Absent: recorded before it could be said, and applied as it was then. */
    dueDateField: z.union([z.literal('new'), id]).optional(),
});
const version = 'v6';
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: version,
    targetId,
});
/** The refusal of a second declaration (upgrade replay reads it as a collision). */
export const OPEN_ITEM_ROLE_DECLARED = 'This record type already has its open-item role: its direction, side and number series are fixed once declared.';
/** The refusal of a second carry-in (upgrade replay reads it as a collision). */
export const OPEN_ITEM_CARRY_IN_DECLARED = 'This open-item type already has its carry-in.';
function rows(authored, key) {
    const value = authored[key];
    return Array.isArray(value) ? value : [];
}
function targetOf(value) {
    return value && typeof value === 'object'
        ? value.targetId
        : undefined;
}
function isTenantLocal(canonical) {
    return (canonical.split(':')[1] ?? '')
        .split('.')
        .slice(1)
        .join('.')
        .startsWith('custom_');
}
function entityLocal(entityId) {
    return (entityId.split(':')[1] ?? '').split('.').slice(1).join('.');
}
/** Common checks: a live, company-owned tenant record type not yet declared. */
function declarable(authored, entityId) {
    const entity = rows(authored, 'entities').find((entry) => entry.entityId === entityId);
    if (!entity || !isTenantLocal(entityId) || entity.lifecycle === 'retired')
        return 'Choose a record type you built.';
    if (entity.companyOwnership !== 'entityOwned')
        return 'An open item or application belongs to one company: choose a company-owned record type.';
    if (rows(authored, 'openItems').some((entry) => entry.entityId === entityId) ||
        rows(authored, 'openItemApplications').some((entry) => entry.entityId === entityId))
        return OPEN_ITEM_ROLE_DECLARED;
    return entity;
}
function fieldOf(authored, entityId, fieldId) {
    return rows(authored, 'fields').find((entry) => entry.fieldId === fieldId && targetOf(entry.entity) === entityId);
}
function operationOf(authored, operationId) {
    return rows(authored, 'operations').find((entry) => entry.operationId === operationId);
}
/** A person-confirmed core operation in place of a generated one. */
function toCore(operation, capabilityId) {
    operation.effect = {
        capability: ref('capabilityReference', capabilityId),
        kind: 'registeredCapabilityEffect',
        schemaVersion: version,
    };
    operation.tier = 'o1';
    operation.confirmation = 'humanRequired';
    delete operation.precondition;
}
function requireCapabilities(authored, ids) {
    const present = rows(authored, 'capabilityRequirements');
    const missing = ids.filter((capabilityId) => !present.some((entry) => entry.capabilityId === capabilityId));
    authored.capabilityRequirements = [
        ...present,
        ...missing.map((capabilityId) => ({
            capabilityId,
            capabilityVersion: 1,
            declaredEffects: ['recordMutation'],
            kind: 'capabilityRequirement',
            requiredProjections: [
                'storage',
                'policy',
                'query',
                'operation',
                'surface',
                'agent',
                'reporting',
                'verification',
            ],
            schemaVersion: version,
            supportStatus: 'supported',
        })),
    ];
}
/** The generated operation that moves the record across `transitionId`. */
function transitionOperation(authored, entityId, transitionId) {
    const namespace = String(authored.package.namespace);
    return rows(authored, 'operations').find((entry) => {
        const effect = entry.effect;
        return (effect?.kind === 'transitionStateEffect' &&
            targetOf(effect.transition) === transitionId &&
            entry.lifecycle !== 'retired' &&
            String(entry.operationId).startsWith(`${namespace}:operation.${entityLocal(entityId)}_action_`));
    });
}
/** Whether what a credit takes back was billed to accounts of its own lines. */
function creditsEachAccount(authored, patch) {
    if (patch.direction === 'payable')
        return true;
    const invoice = targetOf(rows(authored, 'relations').find((one) => one.relationId === patch.creditsLines?.invoice)?.targetEntity);
    const rule = rows(authored, 'openItemPostings').find((one) => one.openItemEntityId === invoice)?.counterRole;
    return rule?.lineRoleFieldId !== undefined;
}
export function applyDeclareOpenItem(authored, patch) {
    const entity = declarable(authored, patch.entity);
    if (typeof entity === 'string')
        return entity;
    const namespace = String(authored.package.namespace);
    const local = entityLocal(patch.entity);
    if ((patch.lines === undefined) === (patch.amountField === undefined))
        return 'Name either the line table (lines) or an entered amount (amountField), not both.';
    if (patch.creditsLines &&
        creditsEachAccount(authored, patch) !==
            (patch.creditsLines.eachAccount === true))
        return patch.creditsLines.eachAccount
            ? 'This credit takes back lines that all went to one account. Say that each line lowers its own account only for a supplier’s bill, or for an invoice whose lines choose their account.'
            : 'This credit takes back lines of a supplier’s bill, or of an invoice whose lines choose their account. Say that each line lowers the account it was billed to (creditsLines.eachAccount).';
    const roleFields = [
        patch.currencyField,
        patch.numberField,
        patch.documentDateField,
        patch.dueDateField,
        patch.subtotalField,
        patch.totalField,
        patch.appliedField,
        patch.balanceField,
        patch.amountField,
    ].filter((fieldId) => fieldId !== undefined);
    for (const fieldId of roleFields)
        if (!fieldOf(authored, patch.entity, fieldId))
            return `The field ${fieldId} is not a field of this record type.`;
    const number = fieldOf(authored, patch.entity, patch.numberField);
    // Re-pointing a field that already counts in a series would restart or
    // fork its numbers: refused, never silently replaced.
    if (number.numbering !== undefined)
        return 'The number field already counts in a number series: choose a field without numbering.';
    const machine = rows(authored, 'stateMachines').find((entry) => targetOf(entry.entity) === patch.entity);
    if (!machine)
        return 'Declare the record type’s lifecycle (draft, open, partially settled, settled, void) first.';
    const stateIds = new Set((machine.states ?? []).map((entry) => String(entry.stateId)));
    for (const stateId of Object.values(patch.states))
        if (!stateIds.has(stateId))
            return `The state ${stateId} is not a state of this record type’s lifecycle.`;
    const issue = transitionOperation(authored, patch.entity, patch.issue);
    if (!issue)
        return 'The issue action is a transition of this record type’s lifecycle.';
    const voiding = patch.void === undefined
        ? undefined
        : transitionOperation(authored, patch.entity, patch.void);
    if (patch.void !== undefined && !voiding)
        return 'The void action is a transition of this record type’s lifecycle.';
    const machineId = String(machine.machineId);
    const verbs = ['update', 'archive', 'restore'].map((verb) => operationOf(authored, `${namespace}:operation.${local}_${verb}`));
    if (verbs.some((entry) => !entry))
        return 'The record type keeps its generated update, archive and restore.';
    number.numbering = {
        kind: 'documentSequence',
        sequenceId: `${namespace}:sequence.${entityLocal(patch.numberField)}`,
        prefix: patch.numbering.prefix,
        minimumDigits: patch.numbering.minimumDigits ?? 6,
        start: patch.numbering.start ?? 1,
        assignOn: { transitionId: patch.issue },
        scope: 'legalEntity',
    };
    // Update, archive and restore act on a draft only.
    for (const operation of verbs)
        operation.precondition = {
            field: ref('fieldReference', `${namespace}:derived_state_field.${machineId.split(':')[1]}`),
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: version,
            value: {
                kind: 'textValue',
                schemaVersion: version,
                value: patch.states.draft,
            },
        };
    toCore(issue, OPEN_ITEM_ISSUE_CAPABILITY);
    if (voiding)
        toCore(voiding, OPEN_ITEM_VOID_CAPABILITY);
    // A core-written figure is nobody's input, so no editor offers it.
    const written = new Set([
        patch.numberField,
        patch.subtotalField,
        patch.totalField,
        patch.appliedField,
        patch.balanceField,
    ]);
    for (const surface of rows(authored, 'surfaces')) {
        const editor = surface.documentEditor;
        if (!editor)
            continue;
        for (const key of ['headerFields', 'lineFields', 'createValues'])
            if (Array.isArray(editor[key]))
                editor[key] = editor[key].filter((entry) => !written.has(String(entry.fieldId)));
    }
    requireCapabilities(authored, [
        OPEN_ITEM_ISSUE_CAPABILITY,
        ...(voiding ? [OPEN_ITEM_VOID_CAPABILITY] : []),
    ]);
    // The currency is fixed when the document is created.
    authored.createOnlyFields = [
        ...rows(authored, 'createOnlyFields').filter((entry) => entry.fieldId !== patch.currencyField),
        {
            schemaVersion: version,
            fieldId: patch.currencyField,
            entityId: patch.entity,
        },
    ];
    authored.openItems = [
        ...rows(authored, 'openItems'),
        {
            schemaVersion: version,
            entityId: patch.entity,
            direction: patch.direction,
            side: patch.side,
            counterpartyRelationId: patch.counterparty,
            currencyFieldId: patch.currencyField,
            numberFieldId: patch.numberField,
            ...(patch.documentDateField === undefined
                ? {}
                : { documentDateFieldId: patch.documentDateField }),
            ...(patch.dueDateField === undefined
                ? {}
                : { dueDateFieldId: patch.dueDateField }),
            subtotalFieldId: patch.subtotalField,
            totalFieldId: patch.totalField,
            appliedFieldId: patch.appliedField,
            balanceFieldId: patch.balanceField,
            ...(patch.lines === undefined
                ? {}
                : {
                    lines: {
                        relationId: patch.lines.relation,
                        amountFieldId: patch.lines.amountField,
                    },
                }),
            ...(patch.amountField === undefined
                ? {}
                : { amountFieldId: patch.amountField }),
            ...(patch.creditsLines === undefined
                ? {}
                : {
                    credits: {
                        invoiceRelationId: patch.creditsLines.invoice,
                        lineRelationId: patch.creditsLines.line,
                        ...(patch.creditsLines.quantity !== undefined && {
                            quantityFieldId: patch.creditsLines.quantity,
                        }),
                    },
                }),
            ...(patch.returnedGoods === undefined
                ? {}
                : {
                    returned: {
                        returnRelationId: patch.returnedGoods.return,
                        lineRelationId: patch.returnedGoods.line,
                        quantityFieldId: patch.returnedGoods.quantity,
                    },
                }),
            states: { machineId, ...patch.states },
            issue: {
                operationId: String(issue.operationId),
                transitionId: patch.issue,
            },
            ...(voiding
                ? {
                    void: {
                        operationId: String(voiding.operationId),
                        transitionId: patch.void,
                    },
                }
                : {}),
            ...(patch.sending === undefined ? {} : { sending: patch.sending }),
        },
    ];
    return null;
}
export function applyDeclareOpenItemApplication(authored, patch) {
    const entity = declarable(authored, patch.entity);
    if (typeof entity === 'string')
        return entity;
    const namespace = String(authored.package.namespace);
    const local = entityLocal(patch.entity);
    if (!fieldOf(authored, patch.entity, patch.amountField))
        return `The field ${patch.amountField} is not a field of this record type.`;
    const relations = rows(authored, 'relations');
    const end = (relationId) => {
        const relation = relations.find((entry) => entry.relationId === relationId);
        if (!relation ||
            targetOf(relation.sourceEntity) !== patch.entity ||
            relation.required !== true)
            return undefined;
        return rows(authored, 'openItems').find((entry) => entry.entityId === targetOf(relation.targetEntity));
    };
    const source = end(patch.source);
    const target = end(patch.target);
    if (!source || source.side !== 'credit')
        return 'The source is a required link to a credit-side open item declared earlier.';
    if (!target || target.side !== 'debit')
        return 'The target is a required link to a debit-side open item declared earlier.';
    // A payable-side document never settles a receivable one.
    if (source.direction !== target.direction)
        return 'An application stays within one direction: a payable never settles a receivable.';
    // BUILDER-CUSTOMER-REFUND-1: a receivable debit crediting cash pays the
    // customer back. Every credit applied to it must already have posted, or
    // the refund would pay out a credit the books never recorded. Checked at
    // each application, so a later change or a replay cannot append one.
    // BILL-CONTROL-1: nor may a supplier's payment that never posted be paid back
    // or stand as paid ahead: a type that is issued with a payment used on it.
    const postings = rows(authored, 'openItemPostings');
    const funded = target.direction === 'payable' &&
        rows(authored, 'openItemApplications').some((one) => one.targetIssue !== undefined &&
            targetOf(relations.find((r) => r.relationId === one.targetRelationId)
                ?.targetEntity) === target.entityId);
    const customerRefund = postings.some((rule) => rule.openItemEntityId === target.entityId &&
        target.direction === 'receivable' &&
        rule.counterRole?.allowedRoleIds?.some(
        // DEPOSIT-HOLD-1: nor may money be held that the books never took in.
        (id) => id === 'northstar.ledger:role.cash' || id === HELD_MONEY_ROLE));
    if ((customerRefund ||
        (funded &&
            postings.some((rule) => rule.openItemEntityId === target.entityId))) &&
        !postings.some((rule) => rule.openItemEntityId === source.entityId))
        return funded
            ? 'Money paid ahead or paid back draws only on a payment to the supplier that has posted.'
            : 'A refund or a hold draws only on a customer credit that has posted.';
    const other = relations.find((relation) => targetOf(relation.sourceEntity) === patch.entity &&
        relation.required === true &&
        relation.lifecycle !== 'retired' &&
        relation.relationId !== patch.source &&
        relation.relationId !== patch.target);
    if (other)
        return 'The core writes only the company, both ends and the amount: every other link of an application type is optional.';
    const operationId = (verb) => `${namespace}:operation.${local}_${verb}`;
    const create = operationOf(authored, operationId('create'));
    const archive = operationOf(authored, operationId('archive'));
    if (!create || !archive)
        return 'The record type keeps its generated create and archive.';
    // OPEN-ITEM-TARGET-AUTHOR-1: the target's own issue is the combined
    // operation. The binder checks the rest (both postings, the unapply, the
    // target's void, no carry-in) on the finished definition.
    const targetIssue = patch.targetIssue === true
        ? String(target.issue?.operationId ?? '')
        : undefined;
    if (targetIssue !== undefined) {
        if (!targetIssue || !operationOf(authored, targetIssue))
            return 'Target issue needs the target type’s own issue action.';
        if (!target.void)
            return 'Target issue needs the target type’s void, so a mistaken target can be corrected.';
        if (target.carryIn !== undefined)
            return 'A target issued with its application has no carry-in: it would post alone.';
        if (rows(authored, 'openItemApplications').some((other) => other.targetIssue?.operationId === targetIssue))
            return 'One application issues each target type.';
    }
    // Only the core writes an application: every field but the amount is
    // optional (the record type's name included).
    for (const field of rows(authored, 'fields'))
        if (targetOf(field.entity) === patch.entity &&
            field.fieldId !== patch.amountField &&
            field.presence === 'required')
            field.presence = 'optional';
    // Capability owned: its create becomes the apply, its archive the unapply,
    // and its other generic writes go.
    const generic = ['update', 'restore'].map(operationId);
    authored.operations = rows(authored, 'operations').filter((entry) => !generic.includes(String(entry.operationId)));
    toCore(create, OPEN_ITEM_APPLY_CAPABILITY);
    toCore(archive, OPEN_ITEM_UNAPPLY_CAPABILITY);
    requireCapabilities(authored, [
        OPEN_ITEM_APPLY_CAPABILITY,
        OPEN_ITEM_UNAPPLY_CAPABILITY,
    ]);
    authored.openItemApplications = [
        ...rows(authored, 'openItemApplications'),
        {
            schemaVersion: version,
            entityId: patch.entity,
            sourceRelationId: patch.source,
            targetRelationId: patch.target,
            amountFieldId: patch.amountField,
            applyOperationId: String(create.operationId),
            unapplyOperationId: String(archive.operationId),
            ...(targetIssue === undefined
                ? {}
                : { targetIssue: { operationId: targetIssue } }),
        },
    ];
    return null;
}
export function applyDeclareOpenItemCarryIn(authored, patch) {
    const items = rows(authored, 'openItems');
    const item = items.find((entry) => entry.entityId === patch.entity);
    if (!item || !isTenantLocal(patch.entity))
        return 'Declare this record type an open item first (declareOpenItem).';
    if (item.carryIn !== undefined)
        return OPEN_ITEM_CARRY_IN_DECLARED;
    if (!rows(authored, 'openItemPostings').some((rule) => rule.openItemEntityId === patch.entity))
        return 'openItem.carryInWithoutPosting: a carry-in posts under the type’s own posting rule; declare its posting first (declareOpenItemPosting).';
    if (patch.legacyGrossField !== undefined &&
        !fieldOf(authored, patch.entity, patch.legacyGrossField))
        return `The field ${patch.legacyGrossField} is not a field of this record type.`;
    const issue = operationOf(authored, String(item.issue?.operationId));
    if (!issue)
        return 'The record type keeps its issue action.';
    const namespace = String(authored.package.namespace);
    const operationId = `${namespace}:operation.${entityLocal(patch.entity)}_action_carry_in`;
    if (operationOf(authored, operationId))
        return `The action ${operationId} already exists.`;
    // The issue's read-back, module and permission, under its own operation.
    const carry = { ...structuredClone(issue), operationId };
    carry.label = 'Carry in';
    toCore(carry, OPEN_ITEM_CARRY_IN_CAPABILITY);
    authored.operations = [...rows(authored, 'operations'), carry];
    requireCapabilities(authored, [OPEN_ITEM_CARRY_IN_CAPABILITY]);
    if (patch.legacyGrossField !== undefined)
        // Written only by the carry-in, so no editor offers it.
        for (const surface of rows(authored, 'surfaces')) {
            const editor = surface.documentEditor;
            if (!editor)
                continue;
            for (const key of ['headerFields', 'lineFields', 'createValues'])
                if (Array.isArray(editor[key]))
                    editor[key] = editor[key].filter((entry) => entry.fieldId !== patch.legacyGrossField);
        }
    authored.openItems = items.map((entry) => entry === item
        ? {
            ...entry,
            carryIn: {
                operationId,
                ...(patch.legacyGrossField === undefined
                    ? {}
                    : { legacyGrossFieldId: patch.legacyGrossField }),
            },
        }
        : entry);
    return null;
}

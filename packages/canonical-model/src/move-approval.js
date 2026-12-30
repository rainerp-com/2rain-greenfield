/**
 * X30-APPROVAL-BLOCK: approval as a general block on a lifecycle move, and on
 * a declared change (rulings X1-X14, docs/design-notes/X30-APPROVAL-BLOCK.md).
 *
 * A transition may declare `approval`: the move runs only with a decision, by
 * a holder of the declared decider permission in the record's company, on
 * exactly the move, arguments, release and stored revision image that were
 * submitted. An update operation may declare `changeApproval`: while the
 * header's lifecycle is in one of its states the change is applied only by a
 * decision on the staged, immutable operation.
 *
 * Operation-catalog floor 21 (family top + 1 on this branch; renumbered at
 * merge): the compiled effect or operation carries the approval, so an older
 * reader that would run it unguarded refuses the release instead.
 */
import { compiledApprovalLines, } from './approval-lines.js';
import { approvalStepsProblem, compiledApprovalAmount, } from './approval-amount.js';
import { stateFieldIdOf } from './record-fact.js';
export const MOVE_APPROVAL_OPERATION_READER = 39;
export const MOVE_ARGUMENT_OPERATION_READER = 41;
export const DECLARED_MOVE_ARGUMENT_OPERATION_READER = 42;
export const STAGED_CHANGE_WRITER_OPERATION_READER = 43;
/** BILL-CONTROL-1: a runtime below this rung would issue a document without its
 * approval, or not compare its lines. Provisional number. */
export const APPROVED_ISSUE_OPERATION_READER = 277;
/** The one stable refusal of a move that has no valid decision. */
export const MOVE_APPROVAL_REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
/** A change under approval made directly, not by applying a decision. */
export const CHANGE_APPROVAL_REQUIRED = 'MODULE_CHANGE_APPROVAL_REQUIRED';
/** Applying a proposed change the record or release has moved past. */
export const CHANGE_APPROVAL_STALE = 'MODULE_CHANGE_APPROVAL_STALE';
const listOf = (value) => Array.isArray(value) ? value : [];
/** The act that makes a transition the books make: by its transition. */
export function issueOperations(revision) {
    return new Map(listOf(revision.openItems).map(({ issue }) => [
        issue.transitionId,
        issue.operationId,
    ]));
}
/** Whether an engine's act waits for an approval, or one looks at lines. */
export function declaresApprovedIssue(revision) {
    // A release may hold no design.
    if (!revision)
        return false;
    const issued = issueOperations(revision);
    return listOf(revision.stateMachines).some((machine) => listOf(machine.transitions).some(({ transitionId, approval }) => approval !== undefined &&
        (approval.lines !== undefined || issued.has(transitionId))));
}
/**
 * Why Issue of this type cannot wait for an approval, or null: something else
 * issues it as well, and would be stopped for good.
 */
function issueProblem(revision, entityId) {
    const from = revision;
    if (listOf(from.cardCollections).some((one) => one.receiptEntityId === entityId))
        return 'Card payments issue this document by themselves, so its Issue cannot wait for an approval.';
    const issuesToo = listOf(from.openItemApplications).some((one) => one.issueWithApplication !== undefined &&
        listOf(from.relations).some((link) => link.relationId === one.sourceRelationId &&
            link.targetEntity.targetId === entityId));
    return issuesToo
        ? 'Another action issues this document as well, together with its use, so its Issue cannot wait for an approval.'
        : null;
}
/** Presence is decided from the declaration, never from a floor. */
export function declaresMoveApprovals(definition) {
    if (!definition || typeof definition !== 'object')
        return false;
    const source = definition;
    const machines = source.stateMachines;
    const operations = source.operations;
    return ((Array.isArray(machines) &&
        machines.some((machine) => Array.isArray(machine.transitions) &&
            machine.transitions.some((transition) => transition.approval !== undefined))) ||
        (Array.isArray(operations) &&
            operations.some((operation) => operation.changeApproval !== undefined)));
}
export function declaresStagedChangeWriter(definition) {
    const operations = definition?.operations;
    return (Array.isArray(operations) &&
        operations.some((operation) => operation.stagedChangeWriter !== undefined ||
            operation.effect?.gatedWrites?.some((write) => write.bound === 'approvedValue')));
}
export function declaresTransitionArguments(definition) {
    const machines = definition?.stateMachines;
    return (Array.isArray(machines) &&
        machines.some((machine) => machine.transitions?.some((transition) => transition.argumentFields !== undefined)));
}
export function declaresMoveArguments(definition) {
    const machines = definition?.stateMachines;
    return (Array.isArray(machines) &&
        machines.some((machine) => machine.transitions?.some(({ approval }) => approval !== null &&
            typeof approval === 'object' &&
            'argumentFields' in approval)));
}
/** A field an order's total is made of: a number, or what taxes it. */
function isAmountInput(source, fieldId) {
    const kind = source.fields.find((field) => field.fieldId === fieldId)?.fieldType?.kind;
    return (kind === 'exactDecimalFieldType' ||
        kind === 'moneyFieldType' ||
        /_tax_code_id$/u.test(fieldId));
}
/**
 * Every active operation's compiled approvals, derived from the stored
 * definition: the move approval its transition declares and the change
 * approval it declares. The compiler emits exactly these, and release
 * admission compares the catalog with them both ways (X5), so forged catalog
 * bytes can neither drop nor widen an approval. A declaration that does not
 * bind is reported, never silently left out.
 */
export function compiledApprovalBindings(revision) {
    const argumentsByOperation = new Map();
    const moves = new Map();
    const acts = new Map();
    const issues = issueOperations(revision);
    const changes = new Map();
    let problem = null;
    const refuse = (subject, rule) => {
        problem ??= { subject, rule };
    };
    const machines = revision.stateMachines.filter((machine) => machine.lifecycle !== 'retired');
    const decider = (permissionId, entityId, subject) => {
        const permission = revision.permissions.find((candidate) => candidate.permissionId === permissionId);
        if (!permission ||
            permission.action !== 'transition' ||
            permission.resource.targetId !== entityId) {
            refuse(subject, "An approval's decider is a transition permission on the approved record type.");
            return null;
        }
        return { permissionId, resourceId: entityId };
    };
    // OWNER-APPROVER-1: the approver names a staff role this definition
    // declares (a role the owner made).
    const approverOf = (approver, subject) => {
        if (!approver)
            return {};
        if (approver.kind !== 'role' ||
            !revision.staffRoles?.some((role) => role.roleKey === approver.roleKey)) {
            refuse(subject, "An approval's named approver is a staff role of this application.");
            return null;
        }
        return { approver: { kind: 'role', roleKey: approver.roleKey } };
    };
    // APPROVE-BY-AMOUNT-1: the amount and the steps go together, and nobody else
    // is named beside them.
    const byAmount = (approval, entityId, argumentFieldIds, subject, fromStateId) => {
        const { amount, steps, lines } = approval;
        if (!amount && !steps && !lines)
            return {};
        const no = (rule) => {
            refuse(subject, rule);
            return null;
        };
        if (!amount !== !steps?.length)
            return no('An approval by amount names the amount and who approves.');
        if (approval.approver || approval.requesterMayDecide)
            return no('An approval by amount names who approves in its steps only, and the person who asks does not decide.');
        const all = [
            ...(lines ? [{ lines: true, approver: lines.approver }] : []),
            ...(steps ?? []),
        ];
        for (const { approver } of all)
            if (approver.kind === 'role' && !approverOf(approver, subject))
                return null;
        const problem = approvalStepsProblem(all);
        if (problem)
            return no(problem);
        let compared;
        if (lines) {
            if (argumentFieldIds)
                return no('An action whose approval looks at the lines does not also ask for values.');
            const made = compiledApprovalLines(revision, entityId, lines, fromStateId);
            if ('rule' in made)
                return no(made.rule);
            compared = made;
        }
        const byLines = compared ? { lines: compared } : {};
        if (!amount)
            return { ...byLines, steps: all };
        const compiled = compiledApprovalAmount(revision, entityId, amount);
        if ('rule' in compiled)
            return no(compiled.rule);
        // The amount is read before the move, so the move may not write it.
        if (argumentFieldIds?.some((id) => compiled.kind !== 'orderTotal' ||
            isAmountInput(revision, id) ||
            id === compiled.currencyFieldId))
            return no('An action whose approval goes by the amount does not also ask for values that could change the amount.');
        return { amount: compiled, ...byLines, steps: all };
    };
    for (const machine of machines)
        for (const transition of machine.transitions) {
            if (!transition.approval && !transition.argumentFields)
                continue;
            const act = issues.get(transition.transitionId);
            const operations = revision.operations.filter((candidate) => candidate.lifecycle !== 'retired' &&
                (act !== undefined && transition.approval
                    ? candidate.operationId === act
                    : candidate.effect.kind === 'transitionStateEffect' &&
                        candidate.effect.transition?.targetId ===
                            transition.transitionId));
            const stopped = act !== undefined && transition.approval
                ? transition.argumentFields || transition.approval.argumentFields
                    ? 'Issue of a document asks for no values, so its approval covers none.'
                    : issueProblem(revision, machine.entity.targetId)
                : null;
            if (stopped) {
                refuse(transition.transitionId, stopped);
                continue;
            }
            if (!operations.length) {
                refuse(transition.transitionId, transition.approval
                    ? 'An action that needs an approval is performed by an active generic move.'
                    : 'An action that declares arguments is performed by an active generic move.');
                continue;
            }
            if (transition.argumentFields && transition.approval?.argumentFields) {
                refuse(transition.transitionId, 'Declare a move’s argument fields once.');
                continue;
            }
            const argumentFieldIds = (transition.argumentFields ?? transition.approval?.argumentFields)
                ?.map((field) => field.targetId)
                .sort();
            if (argumentFieldIds &&
                (new Set(argumentFieldIds).size !== argumentFieldIds.length ||
                    argumentFieldIds.some((id) => id === machine.stateField?.fieldId ||
                        !revision.fields.some((field) => field.fieldId === id &&
                            field.lifecycle !== 'retired' &&
                            field.entity.targetId === machine.entity.targetId)))) {
                refuse(transition.transitionId, 'A move argument names a distinct writable field of its own record.');
                continue;
            }
            for (const operation of operations) {
                if (argumentFieldIds)
                    argumentsByOperation.set(operation.operationId, {
                        entityId: machine.entity.targetId,
                        fieldIds: argumentFieldIds,
                    });
                if (!transition.approval)
                    continue;
                const permission = decider(transition.approval.decider.targetId, machine.entity.targetId, transition.transitionId);
                const named = approverOf(transition.approval.approver, transition.transitionId);
                const amounts = byAmount(transition.approval, machine.entity.targetId, argumentFieldIds, transition.transitionId, transition.fromState?.targetId ?? machine.initialState.targetId);
                if (permission && named && amounts && act !== undefined)
                    acts.set(operation.operationId, {
                        entityId: machine.entity.targetId,
                        stateFieldId: stateFieldIdOf(machine),
                        fromStateId: transition.fromState?.targetId ?? machine.initialState.targetId,
                        transitionId: transition.transitionId,
                    });
                if (permission && named && amounts)
                    moves.set(operation.operationId, {
                        ...named,
                        ...(argumentFieldIds ? { argumentFieldIds } : {}),
                        deciderPermissionId: permission.permissionId,
                        deciderResourceId: permission.resourceId,
                        requesterMayDecide: transition.approval.requesterMayDecide === true,
                        ...amounts,
                    });
            }
        }
    for (const operation of revision.operations) {
        const approval = operation.changeApproval;
        if (operation.lifecycle === 'retired' ||
            (!approval && !operation.stagedChangeWriter))
            continue;
        const entityId = operation.effect.entity?.targetId;
        if (operation.effect.kind !== 'updateRecordEffect' || !entityId) {
            refuse(operation.operationId, 'A change approval is declared on an update operation.');
            continue;
        }
        let writer;
        if (operation.stagedChangeWriter) {
            const delegate = revision.operations.find((entry) => entry.operationId === operation.stagedChangeWriter?.targetId &&
                entry.lifecycle !== 'retired' &&
                entry.effect.kind === 'registeredCapabilityEffect');
            const fieldIds = delegate?.effect.gatedWrites
                ?.filter((write) => write.bound === 'approvedValue')
                .map(({ field }) => field.targetId)
                .sort();
            if (!delegate ||
                !revision.queries?.some((query) => query.queryId === delegate.readBack?.targetId &&
                    query.sourceEntity.targetId === entityId &&
                    query.lifecycle !== 'retired') ||
                !revision.permissions.some((permission) => permission.permissionId === delegate.permission?.targetId &&
                    permission.resource.targetId === entityId) ||
                !fieldIds?.length ||
                !fieldIds.every((id) => revision.fields.some((field) => field.fieldId === id &&
                    field.entity.targetId === entityId &&
                    field.lifecycle !== 'retired'))) {
                refuse(operation.operationId, 'A staged change writer is an active capability operation declaring its writable fields on the updated record type.');
                continue;
            }
            writer = { operationId: delegate.operationId, fieldIds };
        }
        if (!approval)
            continue;
        // The operation edits a header that has a lifecycle, or one of its lines.
        const own = machines.find((machine) => machine.entity.targetId === entityId);
        const parent = own
            ? undefined
            : revision.relations.find((relation) => relation.lifecycle !== 'retired' &&
                relation.ownership === 'parentScopedChild' &&
                relation.sourceEntity.targetId === entityId);
        const header = own ??
            (parent &&
                machines.find((machine) => machine.entity.targetId === parent.targetEntity.targetId));
        if (!header?.stateField) {
            refuse(operation.operationId, 'A change approval edits a record with a lifecycle, or a line of one.');
            continue;
        }
        const states = new Set(header.states.map(({ stateId }) => stateId));
        const stateIds = [
            ...new Set(approval.whileIn.map(({ targetId }) => targetId)),
        ].sort();
        if (stateIds.some((stateId) => !states.has(stateId)) ||
            // Verification and every create start in the initial state, and the
            // initial state is where a record is drafted: it never needs one.
            stateIds.includes(header.initialState.targetId)) {
            refuse(operation.operationId, "A change approval names states of the header's lifecycle other than its first.");
            continue;
        }
        const permission = decider(approval.decider.targetId, header.entity.targetId, operation.operationId);
        const named = approverOf(approval.approver, operation.operationId);
        if (!permission || !named)
            continue;
        changes.set(operation.operationId, {
            ...named,
            ...(writer ? { writer } : {}),
            deciderPermissionId: permission.permissionId,
            deciderResourceId: permission.resourceId,
            header: {
                entityId: header.entity.targetId,
                relationId: parent?.relationId ?? null,
                stateFieldId: header.stateField.fieldId,
            },
            requesterMayDecide: approval.requesterMayDecide === true,
            stateIds,
        });
    }
    return { moves, acts, changes, argumentsByOperation, problem };
}

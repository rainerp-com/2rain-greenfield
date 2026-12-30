/**
 * X30-APPROVAL-BLOCK: an approval is admitted only where every writer of the
 * approved lifecycle goes through the check (X5), decided per EDGE
 * (X15, LEAD-C2 amendment).
 *
 * Only the generic transition writer consumes a move decision and only the
 * generic update writer applies a change decision. A capability operation
 * declares the transitions it performs (`effect.transitions`), and the single
 * state writer refuses a capability move on an edge its operation did not
 * declare and every move on an approved edge without a decision consumed in
 * the same transaction. So the compiler admits an approval on a lifecycle
 * when:
 * - no declared block (documentPosting) moves the record (its SQL writer
 *   names no transition);
 * - every transition of the lifecycle is performed by an active generic move
 *   or declared by an active capability operation; and
 * - no capability-declared transition, and no other transition without the
 *   same approval, shares the approved transition's edge (from-state ->
 *   to-state). This is the early error; the state writer is the binding check.
 */
import { pricedValues } from '../../canonical-model/src/starting-value-schema.js';
import {
  type ApprovalBindingProblem,
  type CompiledMoveApproval,
  compiledApprovalBindings,
  issueOperations,
} from '../../canonical-model/src/move-approval.js';
import { compiledLinkedSteps } from '../../canonical-model/src/linked-step.js';
import { mergedSteps } from '../../canonical-model/src/merged-steps.js';
import { bindLineTotals } from '../../canonical-model/src/line-totals.js';
import { quantityEntriesFor } from '../../canonical-model/src/quantity-entry.js';
import { bindOpenItems } from '../../canonical-model/src/open-item.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import {
  byNameOnlyPermissions,
  selectionHolds,
} from '../../canonical-model/src/permission-by-name.js';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { compiledCapabilityDeclarations } from '../../canonical-model/src/capability-moves.js';
import {
  blockMovedMachines,
  isBlockMoved,
  type MachineSource,
} from './workflows.js';
import { resolveLegalEntityFamily } from './conformance.js';

type Machine = Omit<
  NonNullable<MachineSource['stateMachines']>[number],
  'transitions'
> & {
  readonly transitions: readonly {
    readonly transitionId: string;
    readonly approval?: unknown;
    readonly fromState: { readonly targetId: string };
    readonly toState: { readonly targetId: string };
  }[];
};

/** The permission of the query that reads a record of this type, if any does. */
function readPermission(
  revision: VersionedNormalizedApplicationPackage,
  entityId: string,
): string | undefined {
  return (
    recordReadQuery(revision, entityId) as
      { readonly permission?: { readonly targetId: string } } | undefined
  )?.permission?.targetId;
}

/**
 * What whoever approves this action or these edits must be able to read: the
 * record, and (ONE-DOOR-1) every linked record the action's step changes.
 * READ-RIGHT-1: asked of the query that reads the type, never of another
 * query it has, such as its bookings.
 */
/** APPROVAL-STEPS-1: the linked types this approver's own steps read. */
const readByStepsOf = (
  { inOrder, steps = [] }: CompiledMoveApproval,
  roleKey: string,
): readonly string[] => {
  const keys = new Set(
    steps.flatMap(({ approver, order }) =>
      approver.kind === 'role' && approver.roleKey === roleKey
        ? (order?.reads ?? [])
        : [],
    ),
  );
  return (inOrder?.known ?? []).flatMap(({ key, from }) =>
    from.kind === 'linked' && keys.has(key) ? [from.entityId] : [],
  );
};
/** What `compiledLinkedSteps` reads of a design. */
type MoveSource = Parameters<typeof compiledLinkedSteps>[0];

function approverReads(
  revision: VersionedNormalizedApplicationPackage,
  subject: string,
  entityId: string,
  linked: readonly string[] = [],
) {
  return [
    entityId,
    ...(
      compiledLinkedSteps(
        mergedSteps(revision as unknown as MoveSource),
      ).moves.get(subject) ?? []
    ).map(({ targetEntityId }) => targetEntityId),
    // APPROVAL-STEPS-1: and every linked type its steps go by.
    ...new Set(linked),
  ].map((id) => ({ id, permissionId: readPermission(revision, id) }));
}

/**
 * READ-RIGHT-1: the staff roles of a design that hold the right to approve
 * something but not to read it, one sentence each, for the Customize page.
 * Each comes with the record types it names: whoever may not read one of them
 * is not shown the sentence. A live design may have them: nobody in such a role can approve, and
 * what they are asked waits. A change that names such a role as the approver is
 * refused when it is saved (below); this also names one that is already live.
 */
export function approversWithoutRead(
  revision: VersionedNormalizedApplicationPackage,
): readonly {
  readonly sentence: string;
  readonly entityIds: readonly string[];
}[] {
  const bound = compiledApprovalBindings(revision as Revision);
  if (bound.problem) return [];
  const byName = byNameOnlyPermissions(revision);
  const typeLabel = (id: string) =>
    revision.entities.find((one) => one.entityId === id)?.label ?? id;
  const permissionLabel = (id: string) =>
    (
      revision.permissions.find((one) => one.permissionId === id) as
        { readonly label?: string } | undefined
    )?.label ?? id;
  const said = new Map<string, readonly string[]>();
  for (const role of (revision.languageVersion === 'v6'
    ? revision.staffRoles
    : undefined) ?? [])
    for (const [subject, approval] of [...bound.moves, ...bound.changes]) {
      const holds = (id: string) =>
        selectionHolds(role.applicationPermissions, id, byName);
      if (!holds(approval.deciderPermissionId)) continue;
      for (const { id, permissionId } of approverReads(
        revision,
        subject,
        approval.deciderResourceId,
      ))
        if (permissionId !== undefined && !holds(permissionId))
          said.set(
            `The staff role “${role.label}” holds “${permissionLabel(approval.deciderPermissionId)}” on “${typeLabel(approval.deciderResourceId)}” but may not read a “${typeLabel(id)}”, so people who have only this role cannot approve: what they are asked waits. Add “${permissionLabel(permissionId)}” (${permissionId}) to the role, then give it again to everyone who has it.`,
            [...new Set([approval.deciderResourceId, id])],
          );
    }
  return [...said].map(([sentence, entityIds]) => ({ sentence, entityIds }));
}

type Revision = Parameters<typeof compiledApprovalBindings>[0] &
  Parameters<typeof compiledCapabilityDeclarations>[0] &
  MachineSource & {
    readonly languageVersion: string;
  };

interface NamedApproverProblem extends NonNullable<ApprovalBindingProblem> {
  /** What is wrong with this naming, one key each. */
  readonly keys: readonly string[];
  /** Whether the check of before READ-RIGHT-1 accepts it, so it may be live. */
  readonly recordable: boolean;
}

/**
 * OWNER-APPROVER-1 (D5): an approver nobody could ever be is refused, on every
 * release, so a later role change is caught too. The named role must hold the
 * Approve right, the record type's view (whoever may not read a record cannot
 * approve it, BATCH-250A) and, for a proposed change, the right to make that
 * change (it is applied as its approver); a role with all permissions does not
 * hold one given by name only. And staff roles are given per company (0118),
 * so a record type shared between companies can never have a named approver.
 *
 * READ-RIGHT-1: a naming the earlier check accepted is `recordable`. Every
 * save, review, approval and platform upgrade compiles the recorded changes
 * again, so the compiler goes on accepting it (`moveApprovalProblem`); only
 * the change being saved is held to the read (`newNamedApproverProblem`).
 */
function namedApproverProblems(
  revision: Revision & VersionedNormalizedApplicationPackage,
  bound: ReturnType<typeof compiledApprovalBindings>,
): readonly NamedApproverProblem[] {
  const byName = byNameOnlyPermissions(revision);
  const found: NamedApproverProblem[] = [];
  // APPROVE-BY-AMOUNT-1: each step's role is held to the same.
  const namings = [...bound.moves, ...bound.changes].flatMap(
    ([subject, approval]) =>
      [
        approval.approver,
        ...(approval.steps ?? []).map(({ approver }) => approver),
      ].flatMap((approver) =>
        approver?.kind === 'role'
          ? [[subject, approval, approver.roleKey] as const]
          : [],
      ),
  );
  for (const [subject, approval, roleKey] of namings) {
    const role = revision.staffRoles?.find((one) => one.roleKey === roleKey) as
      | {
          readonly label: string;
          readonly applicationPermissions: 'all' | readonly string[];
        }
      | undefined;
    const entity = revision.entities.find(
      (one) => one.entityId === approval.deciderResourceId,
    );
    if (!role || !entity) continue; // The binding above already refused it.
    const key = (what: string) => JSON.stringify([subject, roleKey, what]);
    const family = resolveLegalEntityFamily(revision.package.packageId, entity);
    if (
      family.status !== 'classified' ||
      family.classification !== 'entityOwned'
    ) {
      found.push({
        subject,
        keys: [key('shared')],
        recordable: false,
        rule: `“${entity.label}” is shared between companies, and a staff role is given to a person in one company, so nobody could ever approve as “${role.label}”. Leave the approver unnamed there.`,
      });
      continue;
    }
    const operation = revision.operations.find(
      (one) => one.operationId === subject,
    );
    const lacks = (id: string | undefined): id is string =>
      id !== undefined &&
      !selectionHolds(role.applicationPermissions, id, byName);
    const always = [
      approval.deciderPermissionId,
      'stateIds' in approval ? operation?.permission?.targetId : undefined,
    ];
    const read = approverReads(
      revision,
      subject,
      entity.entityId,
      readByStepsOf(approval, roleKey),
    );
    const recordable = ![
      ...always,
      ...earlierReads(
        revision,
        operation?.readBack?.targetId,
        subject,
        entity.entityId,
      ),
    ].some(lacks);
    const unread = read.find(({ permissionId }) => permissionId === undefined);
    if (unread) {
      found.push({
        subject,
        keys: [key(`nothing reads ${unread.id}`)],
        recordable,
        rule: `The staff role “${role.label}” is named as the approver of “${entity.label}”, but this application has nothing that reads a “${
          revision.entities.find((one) => one.entityId === unread.id)?.label ??
          unread.id
        }” record for a person, so nobody could approve. Leave the approval out or, where it is already on, ask the assistant in Customize to take it off.`,
      });
      continue;
    }
    const missing = [
      always[0],
      read[0]!.permissionId,
      always[1],
      ...read.slice(1).map(({ permissionId }) => permissionId),
    ].filter(lacks);
    if (missing.length)
      found.push({
        subject,
        keys: missing.map(key),
        recordable,
        rule: `The staff role “${role.label}” is named as the approver of “${entity.label}” but may not ${missing
          .map((id) => {
            const label = (
              revision.permissions.find(
                (permission) => permission.permissionId === id,
              ) as { readonly label?: string } | undefined
            )?.label;
            return `“${label ?? id}” (${id})`;
          })
          .join(
            ' and ',
          )}, so nobody could approve. Add it to the role first, or name another role.`,
      });
  }
  return found;
}

/**
 * The reads the check of before READ-RIGHT-1 asked of a named approver: the
 * action's own read-back, else the first single-record query of the type, and
 * each linked type's read-back. Kept only to know what may be recorded: never
 * ask it whether a person may read.
 */
function earlierReads(
  revision: VersionedNormalizedApplicationPackage,
  readBackId: string | undefined,
  subject: string,
  entityId: string,
): readonly (string | undefined)[] {
  type Query = {
    readonly permission?: { readonly targetId: string };
  };
  const gets = (revision.queries ?? []).filter(
    (query) =>
      query.lifecycle !== 'retired' &&
      'queryType' in query &&
      query.queryType === 'get' &&
      query.sourceEntity.targetId === entityId,
  );
  const view = (gets.find((query) => query.queryId === readBackId) ??
    gets[0]) as Query | undefined;
  const linked =
    compiledLinkedSteps(
      mergedSteps(revision as unknown as MoveSource),
    ).moves.get(subject) ?? [];
  return [
    view?.permission?.targetId,
    ...linked.map(({ targetEntityId }) => {
      const create = revision.operations.find(
        ({ lifecycle, effect }) =>
          lifecycle !== 'retired' &&
          effect.kind === 'createRecordEffect' &&
          effect.entity.targetId === targetEntityId,
      );
      return (
        (revision.queries ?? []).find(
          ({ queryId }) => queryId === create?.readBack?.targetId,
        ) as Query | undefined
      )?.permission?.targetId;
    }),
  ];
}

/**
 * READ-RIGHT-1: a named approver who could never approve, brought in by the
 * change being saved: what is wrong in `next` and was not already so in `live`.
 * Asked where a change is saved (the draft, the form, the assistant) and never
 * of a recorded one. What the live design has already does not stop another
 * change; the approval form says it (`approversWithoutRead`).
 */
export function newNamedApproverProblem(
  live: VersionedNormalizedApplicationPackage,
  next: VersionedNormalizedApplicationPackage,
): ApprovalBindingProblem {
  const problems = (revision: VersionedNormalizedApplicationPackage) => {
    const bound = compiledApprovalBindings(revision as Revision);
    return bound.problem
      ? []
      : namedApproverProblems(revision as typeof revision & Revision, bound);
  };
  const before = new Set(problems(live).flatMap(({ keys }) => keys));
  const added = problems(next).find(({ keys }) =>
    keys.some((one) => !before.has(one)),
  );
  return added ? { subject: added.subject, rule: added.rule } : null;
}

export function moveApprovalProblem(
  revision: Revision & VersionedNormalizedApplicationPackage,
): ApprovalBindingProblem {
  const bound = compiledApprovalBindings(revision);
  if (bound.problem) return bound.problem;
  // Never the stricter rule for what may be recorded: see above.
  const unreachable = namedApproverProblems(revision, bound).find(
    ({ recordable }) => !recordable,
  );
  if (unreachable)
    return { subject: unreachable.subject, rule: unreachable.rule };
  const declared = compiledCapabilityDeclarations(revision);
  if (declared.problem) return declared.problem;
  if (declared.operations.size > 0 && revision.languageVersion !== 'v6')
    return {
      subject: [...declared.operations.keys()][0]!,
      rule: 'A capability declares its moves and gated writes in a v6 application.',
    };
  if (
    bound.moves.size === 0 &&
    bound.changes.size === 0 &&
    bound.argumentsByOperation.size === 0
  )
    return null;
  // Release admission binds approvals to their declaration on v6 only.
  if (revision.languageVersion !== 'v6')
    return {
      subject: [
        ...bound.moves.keys(),
        ...bound.changes.keys(),
        ...bound.argumentsByOperation.keys(),
      ][0]!,
      rule: 'An approval is declared in a v6 application.',
    };
  const active = (revision.operations ?? []).filter(
    (operation) => operation.lifecycle !== 'retired',
  );
  const generic = new Map<string, string>();
  for (const operation of active)
    if (
      operation.effect.kind === 'transitionStateEffect' &&
      operation.effect.transition
    )
      generic.set(operation.effect.transition.targetId, operation.operationId);
  const capabilityMoves = [...declared.operations.values()].flatMap(
    ({ moves }) => moves,
  );
  const declaredTransitions = new Set(
    capabilityMoves.map(({ transitionId }) => transitionId),
  );
  // BILL-CONTROL-1: the books alone move a document of theirs (`bindOpenItems`
  // refuses every other writer), and each of their moves goes through the one
  // state writer, which holds an approved Issue to its decision. So they cover
  // an approval on Issue itself, and nothing else: they consume no decision on
  // another move, nor on edits of a document that is already issued.
  const books = new Set(
    (
      (revision as { openItems?: readonly { readonly entityId: string }[] })
        .openItems ?? []
    ).map(({ entityId }) => entityId),
  );
  const issuedBy = new Map(
    [...issueOperations(revision as { openItems?: unknown })].map(
      ([transitionId, operationId]) => [operationId, transitionId],
    ),
  );
  const moved = blockMovedMachines(revision);
  const machines = ((revision as MachineSource).stateMachines ?? []).filter(
    (machine) => machine.lifecycle !== 'retired',
  ) as readonly Machine[];
  const uncovered =
    'An approval is declared only on a lifecycle that no other writer moves undeclared: every transition is a generic move or declared by the capability that performs it, and no declared block moves the record.';
  const covers = (entityId: string, onIssue = false): boolean =>
    machines
      .filter((machine) => machine.entity.targetId === entityId)
      .every(
        (machine) =>
          !isBlockMoved(machine, moved) &&
          machine.transitions.length > 0 &&
          machine.transitions.every(
            ({ transitionId }) =>
              generic.has(transitionId) ||
              declaredTransitions.has(transitionId) ||
              (onIssue && books.has(entityId)),
          ),
      );
  const approvedTransitions = new Set(
    machines.flatMap((machine) =>
      machine.transitions
        .filter((transition) => transition.approval !== undefined)
        .map(({ transitionId }) => transitionId),
    ),
  );
  for (const operationId of new Set([
    ...bound.moves.keys(),
    ...bound.argumentsByOperation.keys(),
  ])) {
    const approval = bound.moves.get(operationId);
    const args = bound.argumentsByOperation.get(operationId);
    if (
      approval &&
      !covers(approval.deciderResourceId, issuedBy.has(operationId))
    )
      return { subject: operationId, rule: uncovered };
    const operation = active.find(
      (candidate) => candidate.operationId === operationId,
    )!;
    const transitionId =
      operation.effect.transition?.targetId ?? issuedBy.get(operationId)!;
    const machine = machines.find((candidate) =>
      candidate.transitions.some(
        (transition) => transition.transitionId === transitionId,
      ),
    )!;
    const edge = machine.transitions.find(
      (transition) => transition.transitionId === transitionId,
    )!;
    if (args) {
      const entity = args.entityId;
      const totals = bindLineTotals(revision);
      const items = bindOpenItems(revision);
      const fields = revision.fields.filter(
        (field) => field.entity.targetId === entity,
      );
      const protectedFields = new Set([
        // Only header pricing can capture the civil day. Transition
        // arguments survive removal of an approval and bypass that writer.
        ...pricedValues(revision.resolvedValues).flatMap(
          ({ selectionPolicy }) =>
            selectionPolicy ? [selectionPolicy.frozenDateFieldId] : [],
        ),
        // Only the measured-entry writer validates the unit and records conversion evidence.
        ...quantityEntriesFor(revision, entity)
          .filter((binding) => binding.entityId === entity)
          .flatMap((binding) => [
            binding.fieldId,
            binding.enteredCodeId,
            binding.enteredFieldId,
            binding.baseCodeId,
            ...Object.values(binding.evidence),
          ]),
        ...fields
          .filter((field) => 'numbering' in field && field.numbering)
          .map((field) => field.fieldId),
        ...(totals.status === 'bound'
          ? (totals.binding.createOnly.get(entity) ?? [])
          : []),
        ...(totals.status === 'bound'
          ? (totals.binding.derived.get(entity) ?? []).map(
              (field) => field.fieldId,
            )
          : []),
        ...(items.status === 'bound'
          ? (items.binding.protectedFields.get(entity) ?? [])
          : []),
      ]);
      if (args.fieldIds.some((field) => protectedFields.has(field)))
        return {
          subject: operationId,
          rule: 'A move argument must be writable after creation.',
        };
      for (const [changeId, change] of bound.changes) {
        const writer = active.find(
          (candidate) => candidate.operationId === changeId,
        );
        if (
          writer?.effect.entity?.targetId === entity &&
          (change.header.entityId !== entity ||
            change.stateIds.includes(edge.fromState.targetId))
        )
          return {
            subject: operationId,
            rule: 'Move arguments cannot write a record under a separate staged change approval.',
          };
      }
    }
    if (!approval) continue;
    const sameEdge = (from: string, to: string) =>
      from === edge.fromState.targetId && to === edge.toState.targetId;
    if (
      capabilityMoves.some(
        (move) =>
          move.entityId === machine.entity.targetId &&
          sameEdge(move.fromStateId, move.toStateId),
      )
    )
      return {
        subject: operationId,
        rule: "A capability declares no transition on an approved transition's edge (from-state to to-state).",
      };
    if (
      machine.transitions.some(
        (other) =>
          other.transitionId !== transitionId &&
          sameEdge(other.fromState.targetId, other.toState.targetId) &&
          !approvedTransitions.has(other.transitionId),
      )
    )
      return {
        subject: operationId,
        rule: "Every transition on an approved transition's edge declares an approval too.",
      };
  }
  for (const [operationId, approval] of bound.changes)
    if (!covers(approval.header.entityId))
      return { subject: operationId, rule: uncovered };
  return null;
}

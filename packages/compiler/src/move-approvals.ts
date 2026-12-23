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
import {
  type ApprovalBindingProblem,
  compiledApprovalBindings,
} from '../../canonical-model/src/move-approval.js';
import { compiledLinkedSteps } from '../../canonical-model/src/linked-step.js';
import { bindLineTotals } from '../../canonical-model/src/line-totals.js';
import { quantityEntriesFor } from '../../canonical-model/src/quantity-entry.js';
import { bindOpenItems } from '../../canonical-model/src/open-item.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import {
  byNameOnlyPermissions,
  selectionHolds,
} from '../../canonical-model/src/permission-by-name.js';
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

/**
 * The read permission of each record type a move's linked step acts on: the
 * one of the query the type's create reads back (a type may have other get
 * queries, such as its bookings, with rights of their own).
 */
function linkedReads(
  revision: VersionedNormalizedApplicationPackage,
  operationId: string,
): readonly (string | undefined)[] {
  const steps =
    compiledLinkedSteps(
      revision as unknown as Parameters<typeof compiledLinkedSteps>[0],
    ).moves.get(operationId) ?? [];
  return steps.map(({ targetEntityId }) => {
    const create = revision.operations.find(
      ({ lifecycle, effect }) =>
        lifecycle !== 'retired' &&
        effect.kind === 'createRecordEffect' &&
        effect.entity.targetId === targetEntityId,
    );
    return (
      (revision.queries ?? []).find(
        ({ queryId }) => queryId === create?.readBack?.targetId,
      ) as { readonly permission?: { readonly targetId: string } } | undefined
    )?.permission?.targetId;
  });
}

type Revision = Parameters<typeof compiledApprovalBindings>[0] &
  Parameters<typeof compiledCapabilityDeclarations>[0] &
  MachineSource & {
    readonly languageVersion: string;
  };

/**
 * OWNER-APPROVER-1 (D5): an approver nobody could ever be is refused, on every
 * release, so a later role change is caught too. The named role must hold the
 * Approve right, the record type's view (whoever may not read a record cannot
 * approve it, BATCH-250A) and, for a proposed change, the right to make that
 * change (it is applied as its approver); a role with all permissions does not
 * hold one given by name only. And staff roles are given per company (0118),
 * so a record type shared between companies can never have a named approver.
 */
function namedApproverProblem(
  revision: Revision & VersionedNormalizedApplicationPackage,
  bound: ReturnType<typeof compiledApprovalBindings>,
): ApprovalBindingProblem {
  const byName = byNameOnlyPermissions(revision);
  for (const [subject, approval] of [...bound.moves, ...bound.changes]) {
    if (!approval.approver) continue;
    const { roleKey } = approval.approver;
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
    const family = resolveLegalEntityFamily(revision.package.packageId, entity);
    if (
      family.status !== 'classified' ||
      family.classification !== 'entityOwned'
    )
      return {
        subject,
        rule: `“${entity.label}” is shared between companies, and a staff role is given to a person in one company, so nobody could ever approve as “${role.label}”. Leave the approver unnamed there.`,
      };
    const operation = revision.operations.find(
      (one) => one.operationId === subject,
    );
    const gets = (revision.queries ?? []).filter(
      (query) =>
        query.lifecycle !== 'retired' &&
        'queryType' in query &&
        query.queryType === 'get' &&
        query.sourceEntity.targetId === entity.entityId,
    );
    const view =
      gets.find((query) => query.queryId === operation?.readBack?.targetId) ??
      gets[0];
    const needed = [
      approval.deciderPermissionId,
      (view as { permission?: { targetId: string } } | undefined)?.permission
        ?.targetId,
      ...('stateIds' in approval ? [operation?.permission?.targetId] : []),
      // ONE-DOOR-1: they approve the action's linked step too, and whoever
      // may not read the linked record cannot approve it.
      ...linkedReads(revision, subject),
    ].filter((id) => id !== undefined);
    const missing = needed.filter(
      (id) => !selectionHolds(role.applicationPermissions, id, byName),
    );
    if (missing.length)
      return {
        subject,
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
      };
  }
  return null;
}

export function moveApprovalProblem(
  revision: Revision & VersionedNormalizedApplicationPackage,
): ApprovalBindingProblem {
  const bound = compiledApprovalBindings(revision);
  if (bound.problem) return bound.problem;
  const unreachable = namedApproverProblem(revision, bound);
  if (unreachable) return unreachable;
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
  const moved = blockMovedMachines(revision);
  const machines = ((revision as MachineSource).stateMachines ?? []).filter(
    (machine) => machine.lifecycle !== 'retired',
  ) as readonly Machine[];
  const uncovered =
    'An approval is declared only on a lifecycle that no other writer moves undeclared: every transition is a generic move or declared by the capability that performs it, and no declared block moves the record.';
  const covers = (entityId: string): boolean =>
    machines
      .filter((machine) => machine.entity.targetId === entityId)
      .every(
        (machine) =>
          !isBlockMoved(machine, moved) &&
          machine.transitions.length > 0 &&
          machine.transitions.every(
            ({ transitionId }) =>
              generic.has(transitionId) ||
              declaredTransitions.has(transitionId),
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
    if (approval && !covers(approval.deciderResourceId))
      return { subject: operationId, rule: uncovered };
    const operation = active.find(
      (candidate) => candidate.operationId === operationId,
    )!;
    const transitionId = operation.effect.transition!.targetId;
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
        ...(revision.resolvedValues ?? []).flatMap(({ selectionPolicy }) =>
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

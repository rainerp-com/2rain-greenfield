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
export const MOVE_APPROVAL_OPERATION_READER = 39;
export const MOVE_ARGUMENT_OPERATION_READER = 41;
export const DECLARED_MOVE_ARGUMENT_OPERATION_READER = 42;
export const STAGED_CHANGE_WRITER_OPERATION_READER = 43;

/** The one stable refusal of a move that has no valid decision. */
export const MOVE_APPROVAL_REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
/** A change under approval made directly, not by applying a decision. */
export const CHANGE_APPROVAL_REQUIRED = 'MODULE_CHANGE_APPROVAL_REQUIRED';
/** Applying a proposed change the record or release has moved past. */
export const CHANGE_APPROVAL_STALE = 'MODULE_CHANGE_APPROVAL_STALE';

/**
 * OWNER-APPROVER-1: who the owner named to decide: one staff role the
 * definition declares, or one person. It narrows the decider permission.
 */
export type CompiledApprover =
  | { readonly kind: 'role'; readonly roleKey: string }
  | { readonly kind: 'person'; readonly principalId: string };

/** The compiled form a transition effect carries when approval is declared. */
export interface CompiledMoveApproval {
  /** OWNER-APPROVER-1: absent, every holder of the decider permission decides. */
  readonly approver?: CompiledApprover;
  readonly argumentFieldIds?: readonly string[];
  /** The declared decider permission. */
  readonly deciderPermissionId: string;
  /** The decider permission's resource (the record type it is declared on). */
  readonly deciderResourceId: string;
  /** Whether the requester may decide their own request (default false). */
  readonly requesterMayDecide: boolean;
}

/** The compiled form an update operation carries for a change approval. */
export interface CompiledChangeApproval extends CompiledMoveApproval {
  readonly writer?: {
    readonly operationId: string;
    readonly fieldIds: readonly string[];
  };
  /** The header whose lifecycle gates the change, and how to reach it. */
  readonly header: {
    readonly entityId: string;
    /** The line's parent relation; null when the operation edits the header. */
    readonly relationId: string | null;
    readonly stateFieldId: string;
  };
  /** The header states in which the change needs a decision. */
  readonly stateIds: readonly string[];
}

interface ApprovalSource {
  readonly stateMachines?: readonly {
    readonly transitions?: readonly {
      readonly approval?: unknown;
      readonly argumentFields?: unknown;
    }[];
  }[];
  readonly operations?: readonly {
    readonly changeApproval?: unknown;
    readonly stagedChangeWriter?: unknown;
    readonly effect?: {
      readonly gatedWrites?: readonly { readonly bound: string }[];
    };
  }[];
}

/** Presence is decided from the declaration, never from a floor. */
export function declaresMoveApprovals(definition: unknown): boolean {
  if (!definition || typeof definition !== 'object') return false;
  const source = definition as ApprovalSource;
  const machines = source.stateMachines;
  const operations = source.operations;
  return (
    (Array.isArray(machines) &&
      machines.some(
        (machine) =>
          Array.isArray(machine.transitions) &&
          machine.transitions.some(
            (transition: { readonly approval?: unknown }) =>
              transition.approval !== undefined,
          ),
      )) ||
    (Array.isArray(operations) &&
      operations.some(
        (operation: { readonly changeApproval?: unknown }) =>
          operation.changeApproval !== undefined,
      ))
  );
}

export function declaresStagedChangeWriter(definition: unknown): boolean {
  const operations = (definition as ApprovalSource | null)?.operations;
  return (
    Array.isArray(operations) &&
    operations.some(
      (operation: NonNullable<ApprovalSource['operations']>[number]) =>
        operation.stagedChangeWriter !== undefined ||
        operation.effect?.gatedWrites?.some(
          (write) => write.bound === 'approvedValue',
        ),
    )
  );
}

export function declaresTransitionArguments(definition: unknown): boolean {
  const machines = (definition as ApprovalSource | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some(
      (machine: NonNullable<ApprovalSource['stateMachines']>[number]) =>
        machine.transitions?.some(
          (transition) => transition.argumentFields !== undefined,
        ),
    )
  );
}

export function declaresMoveArguments(definition: unknown): boolean {
  const machines = (definition as ApprovalSource | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some(
      (machine: NonNullable<ApprovalSource['stateMachines']>[number]) =>
        machine.transitions?.some(
          ({ approval }) =>
            approval !== null &&
            typeof approval === 'object' &&
            'argumentFields' in approval,
        ),
    )
  );
}

interface BindingSource {
  readonly fields: readonly {
    readonly fieldId: string;
    readonly entity: { readonly targetId: string };
    readonly lifecycle?: string | undefined;
  }[];
  readonly operations: readonly {
    readonly operationId: string;
    readonly lifecycle?: string | undefined;
    readonly stagedChangeWriter?: { readonly targetId: string } | undefined;
    readonly readBack?: { readonly targetId: string } | undefined;
    readonly permission?: { readonly targetId: string } | undefined;
    readonly effect: {
      readonly gatedWrites?:
        | readonly {
            readonly field: { readonly targetId: string };
            readonly bound: string;
          }[]
        | undefined;
      readonly kind: string;
      readonly entity?: { readonly targetId: string };
      readonly transition?: { readonly targetId: string };
    };
    readonly changeApproval?:
      | {
          readonly approver?: CompiledApprover | undefined;
          readonly decider: { readonly targetId: string };
          readonly requesterMayDecide?: boolean | undefined;
          readonly whileIn: readonly { readonly targetId: string }[];
        }
      | undefined;
  }[];
  readonly queries?: readonly {
    readonly queryId: string;
    readonly sourceEntity: { readonly targetId: string };
    readonly lifecycle?: string | undefined;
  }[];
  readonly permissions: readonly {
    readonly permissionId: string;
    readonly action: string;
    readonly resource: { readonly targetId: string };
  }[];
  /** OWNER-APPROVER-1: the staff roles a role approver may name. */
  readonly staffRoles?: readonly { readonly roleKey: string }[] | undefined;
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string | undefined;
    readonly ownership: string;
    readonly sourceEntity: { readonly targetId: string };
    readonly targetEntity: { readonly targetId: string };
  }[];
  readonly stateMachines: readonly {
    readonly lifecycle?: string | undefined;
    readonly entity: { readonly targetId: string };
    readonly stateField?: { readonly fieldId: string };
    readonly initialState: { readonly targetId: string };
    readonly states: readonly { readonly stateId: string }[];
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly argumentFields?:
        readonly { readonly targetId: string }[] | undefined;
      readonly approval?:
        | {
            readonly approver?: CompiledApprover | undefined;
            readonly argumentFields?:
              readonly { readonly targetId: string }[] | undefined;
            readonly decider: { readonly targetId: string };
            readonly requesterMayDecide?: boolean | undefined;
          }
        | undefined;
    }[];
  }[];
}

/** Why one declared approval does not bind, or null. */
export type ApprovalBindingProblem = {
  readonly subject: string;
  readonly rule: string;
} | null;

/**
 * Every active operation's compiled approvals, derived from the stored
 * definition: the move approval its transition declares and the change
 * approval it declares. The compiler emits exactly these, and release
 * admission compares the catalog with them both ways (X5), so forged catalog
 * bytes can neither drop nor widen an approval. A declaration that does not
 * bind is reported, never silently left out.
 */
export function compiledApprovalBindings(revision: BindingSource): {
  readonly argumentsByOperation: ReadonlyMap<
    string,
    { entityId: string; fieldIds: readonly string[] }
  >;
  readonly moves: ReadonlyMap<string, CompiledMoveApproval>;
  readonly changes: ReadonlyMap<string, CompiledChangeApproval>;
  readonly problem: ApprovalBindingProblem;
} {
  const argumentsByOperation = new Map<
    string,
    { entityId: string; fieldIds: readonly string[] }
  >();
  const moves = new Map<string, CompiledMoveApproval>();
  const changes = new Map<string, CompiledChangeApproval>();
  let problem: ApprovalBindingProblem = null;
  const refuse = (subject: string, rule: string) => {
    problem ??= { subject, rule };
  };
  const machines = revision.stateMachines.filter(
    (machine) => machine.lifecycle !== 'retired',
  );
  const decider = (
    permissionId: string,
    entityId: string,
    subject: string,
  ): { permissionId: string; resourceId: string } | null => {
    const permission = revision.permissions.find(
      (candidate) => candidate.permissionId === permissionId,
    );
    if (
      !permission ||
      permission.action !== 'transition' ||
      permission.resource.targetId !== entityId
    ) {
      refuse(
        subject,
        "An approval's decider is a transition permission on the approved record type.",
      );
      return null;
    }
    return { permissionId, resourceId: entityId };
  };
  // OWNER-APPROVER-1: a role approver names a staff role this definition
  // declares (a role the owner made); a person is one principal.
  const approverOf = (
    approver: CompiledApprover | undefined,
    subject: string,
  ): { approver?: CompiledApprover } | null => {
    if (!approver) return {};
    if (
      approver.kind === 'role' &&
      !revision.staffRoles?.some((role) => role.roleKey === approver.roleKey)
    ) {
      refuse(
        subject,
        "An approval's named approver is a staff role of this application, or one person.",
      );
      return null;
    }
    return {
      approver:
        approver.kind === 'role'
          ? { kind: 'role', roleKey: approver.roleKey }
          : { kind: 'person', principalId: approver.principalId },
    };
  };
  for (const machine of machines)
    for (const transition of machine.transitions) {
      if (!transition.approval && !transition.argumentFields) continue;
      const operations = revision.operations.filter(
        (candidate) =>
          candidate.lifecycle !== 'retired' &&
          candidate.effect.kind === 'transitionStateEffect' &&
          candidate.effect.transition?.targetId === transition.transitionId,
      );
      if (!operations.length) {
        refuse(
          transition.transitionId,
          transition.approval
            ? 'An action that needs an approval is performed by an active generic move.'
            : 'An action that declares arguments is performed by an active generic move.',
        );
        continue;
      }
      if (transition.argumentFields && transition.approval?.argumentFields) {
        refuse(
          transition.transitionId,
          'Declare a move’s argument fields once.',
        );
        continue;
      }
      const argumentFieldIds = (
        transition.argumentFields ?? transition.approval?.argumentFields
      )
        ?.map((field) => field.targetId)
        .sort();
      if (
        argumentFieldIds &&
        (new Set(argumentFieldIds).size !== argumentFieldIds.length ||
          argumentFieldIds.some(
            (id) =>
              id === machine.stateField?.fieldId ||
              !revision.fields.some(
                (field) =>
                  field.fieldId === id &&
                  field.lifecycle !== 'retired' &&
                  field.entity.targetId === machine.entity.targetId,
              ),
          ))
      ) {
        refuse(
          transition.transitionId,
          'A move argument names a distinct writable field of its own record.',
        );
        continue;
      }
      for (const operation of operations) {
        if (argumentFieldIds)
          argumentsByOperation.set(operation.operationId, {
            entityId: machine.entity.targetId,
            fieldIds: argumentFieldIds,
          });
        if (!transition.approval) continue;
        const permission = decider(
          transition.approval.decider.targetId,
          machine.entity.targetId,
          transition.transitionId,
        );
        const named = approverOf(
          transition.approval.approver,
          transition.transitionId,
        );
        if (permission && named)
          moves.set(operation.operationId, {
            ...named,
            ...(argumentFieldIds ? { argumentFieldIds } : {}),
            deciderPermissionId: permission.permissionId,
            deciderResourceId: permission.resourceId,
            requesterMayDecide: transition.approval.requesterMayDecide === true,
          });
      }
    }
  for (const operation of revision.operations) {
    const approval = operation.changeApproval;
    if (
      operation.lifecycle === 'retired' ||
      (!approval && !operation.stagedChangeWriter)
    )
      continue;
    const entityId = operation.effect.entity?.targetId;
    if (operation.effect.kind !== 'updateRecordEffect' || !entityId) {
      refuse(
        operation.operationId,
        'A change approval is declared on an update operation.',
      );
      continue;
    }
    let writer: CompiledChangeApproval['writer'];
    if (operation.stagedChangeWriter) {
      const delegate = revision.operations.find(
        (entry) =>
          entry.operationId === operation.stagedChangeWriter?.targetId &&
          entry.lifecycle !== 'retired' &&
          entry.effect.kind === 'registeredCapabilityEffect',
      );
      const fieldIds = delegate?.effect.gatedWrites
        ?.filter((write) => write.bound === 'approvedValue')
        .map(({ field }) => field.targetId)
        .sort();
      if (
        !delegate ||
        !revision.queries?.some(
          (query) =>
            query.queryId === delegate.readBack?.targetId &&
            query.sourceEntity.targetId === entityId &&
            query.lifecycle !== 'retired',
        ) ||
        !revision.permissions.some(
          (permission) =>
            permission.permissionId === delegate.permission?.targetId &&
            permission.resource.targetId === entityId,
        ) ||
        !fieldIds?.length ||
        !fieldIds.every((id) =>
          revision.fields.some(
            (field) =>
              field.fieldId === id &&
              field.entity.targetId === entityId &&
              field.lifecycle !== 'retired',
          ),
        )
      ) {
        refuse(
          operation.operationId,
          'A staged change writer is an active capability operation declaring its writable fields on the updated record type.',
        );
        continue;
      }
      writer = { operationId: delegate.operationId, fieldIds };
    }
    if (!approval) continue;
    // The operation edits a header that has a lifecycle, or one of its lines.
    const own = machines.find(
      (machine) => machine.entity.targetId === entityId,
    );
    const parent = own
      ? undefined
      : revision.relations.find(
          (relation) =>
            relation.lifecycle !== 'retired' &&
            relation.ownership === 'parentScopedChild' &&
            relation.sourceEntity.targetId === entityId,
        );
    const header =
      own ??
      (parent &&
        machines.find(
          (machine) => machine.entity.targetId === parent.targetEntity.targetId,
        ));
    if (!header?.stateField) {
      refuse(
        operation.operationId,
        'A change approval edits a record with a lifecycle, or a line of one.',
      );
      continue;
    }
    const states = new Set(header.states.map(({ stateId }) => stateId));
    const stateIds = [
      ...new Set(approval.whileIn.map(({ targetId }) => targetId)),
    ].sort();
    if (
      stateIds.some((stateId) => !states.has(stateId)) ||
      // Verification and every create start in the initial state, and the
      // initial state is where a record is drafted: it never needs one.
      stateIds.includes(header.initialState.targetId)
    ) {
      refuse(
        operation.operationId,
        "A change approval names states of the header's lifecycle other than its first.",
      );
      continue;
    }
    const permission = decider(
      approval.decider.targetId,
      header.entity.targetId,
      operation.operationId,
    );
    const named = approverOf(approval.approver, operation.operationId);
    if (!permission || !named) continue;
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
  return { moves, changes, argumentsByOperation, problem };
}

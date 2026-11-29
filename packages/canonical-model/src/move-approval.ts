/**
 * X30-APPROVAL-BLOCK: approval as a general block on a lifecycle move.
 *
 * A transition may declare `approval`: the move runs only with a decision,
 * by a holder of the declared decider permission in the record's company,
 * on the exact stored revision image that was submitted. Any later change to
 * the record voids the decision (design note docs/design-notes/X30-APPROVAL-BLOCK.md).
 *
 * Operation-catalog floor 17 (family top + 1 on this branch; renumbered at
 * merge): the compiled transition effect carries `approval`, so an older
 * reader that would run the move unguarded refuses the release instead.
 */
export const MOVE_APPROVAL_OPERATION_READER = 17;

/** The one stable refusal of a move that has no valid decision. */
export const MOVE_APPROVAL_REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';

/** The compiled form a transition effect carries when approval is declared. */
export interface CompiledMoveApproval {
  /** The declared decider permission. */
  readonly deciderPermissionId: string;
  /** The decider permission's resource (the record type it is declared on). */
  readonly deciderResourceId: string;
  /** Whether the requester may decide their own request (default false). */
  readonly requesterMayDecide: boolean;
}

interface ApprovalSource {
  readonly stateMachines?: readonly {
    readonly transitions?: readonly { readonly approval?: unknown }[];
  }[];
}

/** Presence is decided from the declaration, never from a floor. */
export function declaresMoveApprovals(definition: unknown): boolean {
  if (!definition || typeof definition !== 'object') return false;
  const machines = (definition as ApprovalSource).stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some(
      (machine) =>
        Array.isArray(machine.transitions) &&
        machine.transitions.some(
          (transition: { readonly approval?: unknown }) =>
            transition.approval !== undefined,
        ),
    )
  );
}

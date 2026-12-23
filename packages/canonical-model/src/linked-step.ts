import { z } from 'zod';

/**
 * LINKED-STEP slice 1 (`docs/design-notes/LINKED-STEP.md`, Status AMENDED 2):
 * a person's confirmed move on record A also does one linkable operation on
 * the record B that A's stored link names, in the same transaction, under the
 * same confirmation. S1 admits exactly one step per move, the confirmation
 * moment as its time, *Stop* on an empty link, and Hand over (`start`) on a
 * unit or pool `booking.fulfilment/v1` role as the only linkable operation.
 *
 * Reader rung 103 (operation family; next above the base's top, renumbered at
 * merge). A runtime that cannot read `linkedSteps` would run the move alone,
 * so a release declaring one is refused below it.
 */
export const LINKED_STEP_OPERATION_READER = 103;

/**
 * LINKED-STEP-MOVE slice 1a (`docs/design-notes/LINKED-STEP-MOVE.md`, Status
 * AMENDED): a step whose "then do" is a lifecycle move a person confirms on
 * the linked record (`operationKind: 'move'`). A runtime below this rung would
 * read the step as a hand-over, so a release declaring one is refused below
 * it. Operation family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_MOVE_OPERATION_READER = 127;

/**
 * LINKED-STEP slice 2 (note §11 S2): Return is the second linkable operation.
 * A runtime at rung 103 would refuse a Return step at review (its state read
 * reads Hand over only), so a release declaring one asks for this rung.
 * Operation family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_RETURN_OPERATION_READER = 108;

/**
 * ONE-DOOR-1 (b): a move that needs an approval may also do a linked step; the
 * step is part of what is approved. A runtime below this rung would refuse the
 * catalog, or bind an approval that says nothing of the step, so a release
 * declaring both is refused below it. Operation family; provisional, renumbered
 * at merge.
 */
export const LINKED_STEP_APPROVAL_OPERATION_READER = 173;

/**
 * BOOKING-EDGES-1, round 5: a step between two stages that stop bookings says
 * whether its record still has the other one afterwards (`keeps`). A lower
 * runtime would let the other record be booked again too early. Operation
 * family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_KEEPS_OPERATION_READER = 187;

/** The one refusal code family a step raises (`linkedStep.<reason>`). */
export const LINKED_STEP_REFUSALS = [
  'linkEmpty',
  'noBooking',
  'notConfirmed',
  // In use with no hand-over row (an imported booking): nobody recorded who
  // handed it over or when, so the step cannot record "already out" either.
  'notRecorded',
  'notStarted',
  'ended',
  // S2 Return: the booking in that role is not out (held or confirmed).
  'notOut',
  'stale',
  'permission',
  'unavailable',
  'tryAgain',
  'refused',
  // LINKED-STEP-MOVE (amendment 11): B is in neither the move's from-state
  // nor its to-state; a rule bound to B's move refused (its own sentence is
  // carried in the refusal's `message`).
  'wrongState',
  'rule',
  // LINKED-STEP-MOVE-2: B's move declares an approval, and no standing
  // decision covers B exactly as it is now.
  'needsApproval',
  // BATCH-262: A's move needs an approval, which covers this step as designed;
  // as B stands, the step would leave B there or move it another way.
  'notAsApproved',
] as const;
export type LinkedStepRefusal = (typeof LINKED_STEP_REFUSALS)[number];

// The language schemas import this file, so it declares its own ID shape
// (as line-stock.ts does) instead of importing schemas.ts.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/** The authored step, on a state-machine transition (S1: at most one). */
export const LinkedStepDefinition = z.strictObject({
  kind: z.literal('linkedStep'),
  /** A single stored link on the move's record type. */
  relationId: id,
  /** The linkable operation on the linked record type. */
  operationId: id,
  /** S1: the engine records its own confirmation instant (no `effectiveAt`). */
  time: z.literal('confirmation'),
  /** S1: an empty link stops the move. */
  whenLinkEmpty: z.literal('stop'),
  schemaVersion: z.string().min(1).max(40),
  stepId: id,
  /**
   * LINKED-STEP-MOVE: `move` = the operation is a move on the linked record
   * type; absent = Hand over (every S1 step keeps its bytes).
   */
  operationKind: z.literal('move').optional(),
  /**
   * BOOKING-EDGES-1, on a move between two stages of the linked type that stop
   * bookings: after it, this record still has the linked one. Absent: it
   * passes it on.
   */
  keeps: z.literal(true).optional(),
});
export type LinkedStepDefinition = z.infer<typeof LinkedStepDefinition>;

/** The compiled step a move's catalog effect carries (`effect.linkedSteps`). */
export const CompiledLinkedStep = z.strictObject({
  operationId: id,
  relationId: id,
  stepId: id,
  targetEntityId: id,
  time: z.literal('confirmation'),
  whenLinkEmpty: z.literal('stop'),
  /** LINKED-STEP-MOVE: present only on a move step (rung 109). */
  operationKind: z.literal('move').optional(),
  /** BOOKING-EDGES-1: the owner's word (rung 187). */
  keeps: z.literal(true).optional(),
});
export type CompiledLinkedStep = z.infer<typeof CompiledLinkedStep>;
export const CompiledLinkedSteps = z.array(CompiledLinkedStep).min(1).max(1);

/** The reviewed step inside a reviewed grant (no labels, no sentences). */
export const ReviewedLinkedStep = z.strictObject({
  stepId: id,
  targetRecordId: z.uuid(),
  targetRevision: z.int().min(1),
  bookingId: z.uuid(),
  bookingRevision: z.int().min(1),
  expect: z.enum(['handOver', 'alreadyOut', 'return', 'alreadyReturned']),
});
export type ReviewedLinkedStep = z.infer<typeof ReviewedLinkedStep>;

/**
 * LINKED-STEP-MOVE: a reviewed move step — ids, a revision and an outcome
 * only; the from/to states come from the pinned release, never the token.
 */
export const ReviewedLinkedMove = z.strictObject({
  stepId: id,
  targetRecordId: z.uuid(),
  targetRevision: z.int().min(1),
  // BOOKING-EDGES-1: `stillHeld` = another record keeps B where it is, so A
  // lets go of its own hold and B does not move. `letGo` = nobody else holds
  // B, and it stays where it is for a press by hand. `goesOn` = A still has
  // B, which somebody moved elsewhere meanwhile, and B stays there.
  expect: z.enum(['move', 'alreadyMoved', 'stillHeld', 'letGo', 'goesOn']),
  /** BOOKING-EDGES-1: `move` by B's own move from where it stands now, when
   * that is not the step's; absent, the step's move. */
  operationId: id.optional(),
  /** BOOKING-EDGES-1: the review named other records that have B. */
  shared: z.literal(true).optional(),
});
export type ReviewedLinkedMove = z.infer<typeof ReviewedLinkedMove>;
export const ReviewedLinkedSteps = z
  .array(z.union([ReviewedLinkedStep, ReviewedLinkedMove]))
  .min(1)
  .max(1);

/** Is this reviewed entry a move step's? */
export function isReviewedLinkedMove(
  step: ReviewedLinkedStep | ReviewedLinkedMove,
): step is ReviewedLinkedMove {
  return (
    step.expect === 'move' ||
    step.expect === 'alreadyMoved' ||
    staysWhereItIs(step.expect)
  );
}

/** BOOKING-EDGES-1: outcomes that leave the linked record where it stands. */
export function staysWhereItIs(
  outcome: string,
): outcome is 'stillHeld' | 'letGo' | 'goesOn' {
  return outcome === 'stillHeld' || outcome === 'letGo' || outcome === 'goesOn';
}

type Ref = { readonly targetId: string };
interface StepSource {
  readonly stateMachines: readonly {
    readonly lifecycle?: string;
    readonly entity: Ref;
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly fromState?: Ref;
      readonly toState?: Ref;
      readonly approval?: unknown;
      readonly argumentFields?: readonly Ref[] | undefined;
      readonly linkedSteps?: readonly LinkedStepDefinition[] | undefined;
    }[];
  }[];
  readonly operations: readonly {
    readonly operationId: string;
    readonly lifecycle?: string;
    readonly confirmation: string;
    readonly effect: {
      readonly kind: string;
      readonly transition?: Ref;
      readonly capability?: Ref;
    };
    readonly booking?: unknown;
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string;
    readonly ownership: string;
    readonly sourceEntity: Ref;
    readonly targetEntity: Ref;
  }[];
}

/** LINKED-STEP-MOVE: does any active move declare a move step (rung 109)? */
export function declaresLinkedMove(definition: unknown): boolean {
  const machines = (definition as Partial<StepSource> | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some(
      (machine: StepSource['stateMachines'][number]) =>
        machine.lifecycle !== 'retired' &&
        machine.transitions?.some(
          (transition: { readonly linkedSteps?: unknown }) =>
            Array.isArray(transition.linkedSteps) &&
            transition.linkedSteps.some(
              (step: { readonly operationKind?: unknown }) =>
                step?.operationKind === 'move',
            ),
        ),
    )
  );
}

/** ONE-DOOR-1 (b): does any active move need an approval and do a step? */
export function declaresApprovedLinkedStep(definition: unknown): boolean {
  const machines = (definition as Partial<StepSource> | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some(
      (machine: StepSource['stateMachines'][number]) =>
        machine.lifecycle !== 'retired' &&
        machine.transitions?.some(
          (transition) =>
            transition.approval !== undefined &&
            transition.linkedSteps !== undefined,
        ),
    )
  );
}

/** BOOKING-EDGES-1: does any active move's step keep the linked record? */
export function declaresKeptLink(definition: unknown): boolean {
  const machines = (definition as Partial<StepSource> | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some(
      (machine: StepSource['stateMachines'][number]) =>
        machine.lifecycle !== 'retired' &&
        machine.transitions?.some((transition) =>
          transition.linkedSteps?.some((step) => step.keeps === true),
        ),
    )
  );
}

/** Presence is decided from the declaration, never from a floor. */
export function declaresLinkedSteps(definition: unknown): boolean {
  const machines = (definition as Partial<StepSource> | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    machines.some((machine: StepSource['stateMachines'][number]) =>
      machine.transitions?.some(
        (transition: { readonly linkedSteps?: unknown }) =>
          transition.linkedSteps !== undefined,
      ),
    )
  );
}

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The booking binding of a linkable operation, or null. S1: Hand over
 * (`start`); S2: Return (`return`); each on a unit or pool
 * `booking.fulfilment/v1` role, confirmed by a person. A class role is
 * refused (it consumes grants through `booking_apply_class` and refuses any
 * time).
 */
export function linkableBooking(operation: {
  readonly confirmation: string;
  readonly lifecycle?: string;
  readonly effect: { readonly kind: string };
  readonly booking?: unknown;
}): {
  readonly ownerEntity: string;
  readonly resourceEntity: string;
  readonly slotId: string;
  readonly kind: 'unit' | 'pool';
  readonly operation: 'start' | 'return';
} | null {
  const b = operation.booking;
  if (
    operation.lifecycle === 'retired' ||
    operation.confirmation !== 'humanRequired' ||
    operation.effect.kind !== 'registeredCapabilityEffect' ||
    !record(b) ||
    b.bindingVersion !== 'booking.fulfilment/v1' ||
    (b.operation !== 'start' && b.operation !== 'return') ||
    (b.kind !== 'unit' && b.kind !== 'pool') ||
    typeof b.ownerEntity !== 'string' ||
    typeof b.resourceEntity !== 'string' ||
    typeof b.slotId !== 'string'
  )
    return null;
  return {
    ownerEntity: b.ownerEntity,
    resourceEntity: b.resourceEntity,
    slotId: b.slotId,
    kind: b.kind,
    operation: b.operation,
  };
}

/**
 * LINKED-STEP-MOVE (note §2, M1-M4): the target transition of a move a linked
 * step may do, or null. Definition-level only: active, a person confirms it,
 * a state move of the linked type, no argument fields (M3), no linked step of
 * its own (M4). A move that declares an approval qualifies (M2 lifted,
 * LINKED-STEP-MOVE-2): B's by-hand body consumes the decision on B's current
 * image in A's transaction, and without one the whole confirmation refuses. The compiler adds the rules that need the
 * whole revision or the storage plan (parent states, progress, the 0127 keys,
 * customer links; `linkedStepProblem`).
 */
export function linkableMove(
  revision: Pick<StepSource, 'stateMachines' | 'operations'>,
  operationId: string,
  targetEntityId: string,
): {
  readonly transitionId: string;
  readonly problem: string | null;
  /** B's move runs only with a standing approval of B as it is. */
  readonly needsApproval: boolean;
} | null {
  const operation = revision.operations.find(
    (op) => op.operationId === operationId,
  );
  if (
    !operation ||
    operation.lifecycle === 'retired' ||
    operation.confirmation !== 'humanRequired' ||
    operation.effect.kind !== 'transitionStateEffect' ||
    !operation.effect.transition
  )
    return null;
  const transitionId = operation.effect.transition.targetId;
  const machine = revision.stateMachines.find(
    (m) =>
      m.lifecycle !== 'retired' &&
      m.entity.targetId === targetEntityId &&
      m.transitions.some((t) => t.transitionId === transitionId),
  );
  const transition = machine?.transitions.find(
    (t) => t.transitionId === transitionId,
  );
  if (!transition) return null;
  const needsApproval = transition.approval !== undefined;
  if (transition.argumentFields !== undefined)
    return {
      transitionId,
      needsApproval,
      problem: 'A move that asks for values cannot be a linked step yet.',
    };
  if (transition.linkedSteps !== undefined)
    return {
      transitionId,
      needsApproval,
      problem: 'A linked step cannot do a move that has a linked step itself.',
    };
  return { transitionId, needsApproval, problem: null };
}

/** S2: does any active move step into a Return (rung 108)? */
export function declaresLinkedReturn(revision: unknown): boolean {
  const source = revision as Partial<StepSource> | null;
  if (!Array.isArray(source?.stateMachines)) return false;
  const returns = new Set(
    (source.operations ?? [])
      .filter((op) => linkableBooking(op)?.operation === 'return')
      .map((op) => op.operationId),
  );
  return source.stateMachines.some(
    (machine: StepSource['stateMachines'][number]) =>
      machine.lifecycle !== 'retired' &&
      machine.transitions?.some(
        (
          transition: StepSource['stateMachines'][number]['transitions'][number],
        ) =>
          (transition.linkedSteps ?? []).some((step: LinkedStepDefinition) =>
            returns.has(step.operationId),
          ),
      ),
  );
}

export type LinkedStepProblem = {
  readonly subject: string;
  readonly rule: string;
} | null;

/**
 * Every active move's compiled steps, derived from the stored definition
 * (definition-level rules 1, 2, 4, 6, 7 of note §2). The storage-level rules
 * (3 company, 5 ownership trees) are the compiler's
 * (`linkedStepStorageProblem`), because only the storage plan knows which
 * record types are company-owned and which links own a child. The compiler
 * emits exactly these and release admission compares the catalog with them
 * both ways, so catalog bytes can neither drop nor widen a step.
 */
export function compiledLinkedSteps(revision: StepSource): {
  readonly moves: ReadonlyMap<string, readonly CompiledLinkedStep[]>;
  /** Per move: A's record type and Y's resource type, for the storage rules. */
  readonly endpoints: ReadonlyMap<
    string,
    {
      readonly sourceEntityId: string;
      readonly targetEntityId: string;
      readonly resourceEntityId: string;
      readonly relationId: string;
      /** The move's own argument fields (rule 1: none may write the link). */
      readonly argumentFieldIds: readonly string[];
      /** LINKED-STEP-MOVE: present on a move step. */
      readonly operationKind?: 'move';
      /** LINKED-STEP-MOVE: the step's operation on the linked type. */
      readonly stepOperationId: string;
      /** The move's own transition (A's edge). */
      readonly transitionId: string;
    }
  >;
  readonly problem: LinkedStepProblem;
} {
  const moves = new Map<string, readonly CompiledLinkedStep[]>();
  const endpoints = new Map<
    string,
    {
      sourceEntityId: string;
      targetEntityId: string;
      resourceEntityId: string;
      relationId: string;
      argumentFieldIds: readonly string[];
      operationKind?: 'move';
      stepOperationId: string;
      transitionId: string;
    }
  >();
  let problem: LinkedStepProblem = null;
  const refuse = (subject: string, rule: string) => {
    problem ??= { subject, rule };
  };
  const steps = new Set<string>();
  const pairs = new Set<string>();
  for (const machine of revision.stateMachines) {
    if (machine.lifecycle === 'retired') continue;
    for (const transition of machine.transitions) {
      const declared = transition.linkedSteps;
      if (declared === undefined) continue;
      const subject = transition.transitionId;
      if (declared.length !== 1) {
        refuse(subject, 'A move does one linked step.');
        continue;
      }
      // ONE-DOOR-1 (b): an approval covers the record and the step. Values the
      // asker enters are a third thing to approve: still refused with a step.
      if (
        transition.approval !== undefined &&
        (transition.argumentFields !== undefined ||
          (record(transition.approval) &&
            transition.approval.argumentFields !== undefined))
      ) {
        refuse(
          subject,
          'A move that needs an approval and asks for values cannot also do a linked step yet.',
        );
        continue;
      }
      const moveOps = revision.operations.filter(
        (op) =>
          op.lifecycle !== 'retired' &&
          op.effect.kind === 'transitionStateEffect' &&
          op.effect.transition?.targetId === transition.transitionId,
      );
      if (
        moveOps.length !== 1 ||
        moveOps[0]!.confirmation !== 'humanRequired'
      ) {
        refuse(
          subject,
          'A linked step rides one active move that a person confirms.',
        );
        continue;
      }
      const step = declared[0]!;
      if (steps.has(step.stepId)) {
        refuse(step.stepId, 'A linked step is declared once.');
        continue;
      }
      steps.add(step.stepId);
      const source = machine.entity.targetId;
      const relation = revision.relations.find(
        (r) => r.relationId === step.relationId && r.lifecycle !== 'retired',
      );
      if (
        !relation ||
        relation.sourceEntity.targetId !== source ||
        relation.ownership !== 'reference'
      ) {
        refuse(
          step.stepId,
          'A linked step follows a single stored link on the moved record type.',
        );
        continue;
      }
      const target = relation.targetEntity.targetId;
      const operation = revision.operations.find(
        (op) => op.operationId === step.operationId,
      );
      if (step.operationKind === 'move') {
        // LINKED-STEP-MOVE M1-M4: a move a person confirms on the linked type.
        const move = linkableMove(revision, step.operationId, target);
        if (!move || move.problem) {
          refuse(
            step.stepId,
            move?.problem ??
              'A linked step does a move a person confirms on the linked record type.',
          );
          continue;
        }
      }
      const booking =
        step.operationKind === 'move' || !operation
          ? null
          : linkableBooking(operation);
      if (
        step.operationKind !== 'move' &&
        (!booking || booking.ownerEntity !== target)
      ) {
        refuse(
          step.stepId,
          operation &&
            record(operation.booking) &&
            operation.booking.kind === 'class'
            ? 'A linked step cannot hand over or return a class booking.'
            : 'A linked step does Hand over or Return on a unit or pool booking of the linked record type.',
        );
        continue;
      }
      if (
        booking &&
        record(operation?.booking) &&
        operation.booking.stock !== undefined
      ) {
        // UNIT-STOCK-1: the step runs inside A's own write and never enters
        // the stock kernel, so the unit would leave with no stock moved.
        refuse(
          step.stepId,
          'A linked step cannot hand over or return a unit whose stock moves with it. Use Hand over or Return on the booking.',
        );
        continue;
      }
      if (step.keeps && step.operationKind !== 'move') {
        refuse(
          step.stepId,
          'Only a step that moves the linked record says whether this one still has it.',
        );
        continue;
      }
      if (target === source) {
        refuse(step.stepId, 'A linked step names another record type.');
        continue;
      }
      if (pairs.has(`${target}\u0000${source}`)) {
        refuse(step.stepId, 'Two record types cannot step into each other.');
        continue;
      }
      pairs.add(`${source}\u0000${target}`);
      const operationId = moveOps[0]!.operationId;
      moves.set(operationId, [
        {
          operationId: step.operationId,
          relationId: step.relationId,
          stepId: step.stepId,
          targetEntityId: target,
          time: 'confirmation',
          whenLinkEmpty: 'stop',
          ...(step.operationKind === 'move'
            ? { operationKind: 'move' as const }
            : {}),
          ...(step.keeps ? { keeps: true as const } : {}),
        },
      ]);
      endpoints.set(operationId, {
        sourceEntityId: source,
        targetEntityId: target,
        // A move step books nothing: its "resource" tree is B's own.
        resourceEntityId: booking ? booking.resourceEntity : target,
        relationId: step.relationId,
        argumentFieldIds: (transition.argumentFields ?? []).map(
          (field) => field.targetId,
        ),
        ...(step.operationKind === 'move'
          ? { operationKind: 'move' as const }
          : {}),
        stepOperationId: step.operationId,
        transitionId: transition.transitionId,
      });
    }
  }
  return { moves, endpoints, problem };
}

/** BOOKING-EDGES-1: what still holds a record, in words: named only where the person may read. */
export function stillHeldBy(
  /** Each holder's type and title, or null where it may not be named. */
  holders: readonly (string | null)[],
): string {
  const named = holders.filter((name): name is string => name !== null);
  const others = holders.length - named.length;
  const parts = [
    ...named.slice(0, 3),
    ...(others || named.length > 3
      ? [named.length ? 'another record' : 'another record you cannot see']
      : []),
  ];
  const many = parts.length > 1;
  return `${parts.join(' and ')} still ${many ? 'hold' : 'holds'} it`;
}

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
 * LINKED-STEP slice 2 (note §11 S2): Return is the second linkable operation.
 * A runtime at rung 103 would refuse a Return step at review (its state read
 * reads Hand over only), so a release declaring one asks for this rung.
 * Operation family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_RETURN_OPERATION_READER = 108;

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
export const ReviewedLinkedSteps = z.array(ReviewedLinkedStep).min(1).max(1);

type Ref = { readonly targetId: string };
interface StepSource {
  readonly stateMachines: readonly {
    readonly lifecycle?: string;
    readonly entity: Ref;
    readonly transitions: readonly {
      readonly transitionId: string;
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
      if (transition.approval !== undefined) {
        refuse(
          subject,
          'A move that needs an approval cannot also do a linked step.',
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
      const booking = operation ? linkableBooking(operation) : null;
      if (!booking || booking.ownerEntity !== target) {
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
        },
      ]);
      endpoints.set(operationId, {
        sourceEntityId: source,
        targetEntityId: target,
        resourceEntityId: booking.resourceEntity,
        relationId: step.relationId,
        argumentFieldIds: (transition.argumentFields ?? []).map(
          (field) => field.targetId,
        ),
      });
    }
  }
  return { moves, endpoints, problem };
}

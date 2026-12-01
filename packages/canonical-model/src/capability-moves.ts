/**
 * X30-APPROVAL-BLOCK, rulings X15-X18 (LEAD-C2 amendment): coverage of an
 * approved lifecycle by EDGE.
 *
 * A capability operation declares the transitions it performs
 * (`effect.transitions`) and the gated fields it writes with their bound
 * (`effect.gatedWrites`). The compiled effect carries both, resolved: each move
 * with its record type, state field and edge (from-state -> to-state), each
 * write with its record type, field and bound. The single state writer
 * (record-state-move.ts in the provider) refuses a capability move on an edge
 * its operation did not declare, and refuses every move on an approved edge
 * that the same transaction did not consume a decision for; the compiler
 * refuses, as an early error, a capability-declared transition that shares an
 * approved transition's edge.
 *
 * Operation-catalog floor 22 (family top + 1 on this branch; renumbered at
 * merge): an older reader would ignore the declaration and let an undeclared
 * capability move an approved lifecycle, so it refuses the release instead.
 * Presence is decided from the declaration (`declaresCapabilityMoves`), never
 * from a floor.
 */
export const CAPABILITY_MOVE_OPERATION_READER = 32;

/** A capability moved a record by an edge its operation does not declare. */
export const CAPABILITY_MOVE_UNDECLARED = 'MODULE_CAPABILITY_MOVE_UNDECLARED';
/** A capability wrote a gated field outside its declared bound. */
export const CAPABILITY_WRITE_UNBOUND = 'MODULE_CAPABILITY_WRITE_UNBOUND';

/**
 * The bounds a capability may declare for a gated field. `lowerToFact`: the
 * write sets the field to the value of the capability's own fact for that row,
 * read under the row's lock, and never raises it (a line's ordered quantity
 * closed down to what was received). Nothing else is written through it.
 */
export const GATED_WRITE_BOUNDS = Object.freeze([
  'lowerToFact',
  'approvedValue',
] as const);
export type GatedWriteBound = (typeof GATED_WRITE_BOUNDS)[number];

/** One declared capability move, resolved. */
export interface CompiledCapabilityMove {
  readonly transitionId: string;
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly fromStateId: string;
  readonly toStateId: string;
}

/** One declared gated write, resolved. */
export interface CompiledGatedWrite {
  readonly entityId: string;
  readonly fieldId: string;
  readonly bound: GatedWriteBound;
}

interface DeclarationSource {
  readonly operations?: readonly {
    readonly effect?: {
      readonly kind?: string;
      readonly transitions?: unknown;
      readonly gatedWrites?: unknown;
    };
  }[];
}

/** Presence is decided from the declaration, never from a floor. */
export function declaresCapabilityMoves(definition: unknown): boolean {
  if (!definition || typeof definition !== 'object') return false;
  const operations = (definition as DeclarationSource).operations;
  return (
    Array.isArray(operations) &&
    operations.some(
      (operation) =>
        operation.effect?.kind === 'registeredCapabilityEffect' &&
        (operation.effect.transitions !== undefined ||
          operation.effect.gatedWrites !== undefined),
    )
  );
}

interface BindingSource {
  readonly operations: readonly {
    readonly operationId: string;
    readonly lifecycle?: string | undefined;
    readonly effect: {
      readonly kind: string;
      readonly transitions?:
        readonly { readonly targetId: string }[] | undefined;
      readonly gatedWrites?:
        | readonly {
            readonly field: { readonly targetId: string };
            readonly bound: string;
          }[]
        | undefined;
    };
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly entity: { readonly targetId: string };
  }[];
  readonly stateMachines: readonly {
    readonly lifecycle?: string | undefined;
    readonly entity: { readonly targetId: string };
    readonly stateField?: { readonly fieldId: string };
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly fromState: { readonly targetId: string };
      readonly toState: { readonly targetId: string };
    }[];
  }[];
}

/**
 * Every active capability operation's declared moves and gated writes,
 * resolved from the stored definition. A declaration that does not resolve
 * (an unknown or retired transition, a field of no record type, a bound not
 * in GATED_WRITE_BOUNDS) is reported, never silently left out.
 */
export function compiledCapabilityDeclarations(revision: BindingSource): {
  readonly operations: ReadonlyMap<
    string,
    {
      readonly moves: readonly CompiledCapabilityMove[];
      readonly gatedWrites: readonly CompiledGatedWrite[];
    }
  >;
  readonly problem: { readonly subject: string; readonly rule: string } | null;
} {
  const result = new Map<
    string,
    { moves: CompiledCapabilityMove[]; gatedWrites: CompiledGatedWrite[] }
  >();
  let problem: { subject: string; rule: string } | null = null;
  const machines = revision.stateMachines.filter(
    (machine) => machine.lifecycle !== 'retired',
  );
  for (const operation of revision.operations) {
    const effect = operation.effect;
    if (
      operation.lifecycle === 'retired' ||
      (effect.transitions === undefined && effect.gatedWrites === undefined)
    )
      continue;
    if (effect.kind !== 'registeredCapabilityEffect') {
      problem ??= {
        subject: operation.operationId,
        rule: 'Only a capability operation declares the moves and gated writes it performs.',
      };
      continue;
    }
    const moves: CompiledCapabilityMove[] = [];
    for (const { targetId } of effect.transitions ?? []) {
      const machine = machines.find((candidate) =>
        candidate.transitions.some(
          (transition) => transition.transitionId === targetId,
        ),
      );
      const transition = machine?.transitions.find(
        (candidate) => candidate.transitionId === targetId,
      );
      if (!machine?.stateField || !transition) {
        problem ??= {
          subject: operation.operationId,
          rule: 'A capability declares only transitions of an active lifecycle.',
        };
        continue;
      }
      moves.push({
        transitionId: targetId,
        entityId: machine.entity.targetId,
        stateFieldId: machine.stateField.fieldId,
        fromStateId: transition.fromState.targetId,
        toStateId: transition.toState.targetId,
      });
    }
    const gatedWrites: CompiledGatedWrite[] = [];
    for (const write of effect.gatedWrites ?? []) {
      const field = revision.fields.find(
        (candidate) => candidate.fieldId === write.field.targetId,
      );
      if (
        !field ||
        !(GATED_WRITE_BOUNDS as readonly string[]).includes(write.bound)
      ) {
        problem ??= {
          subject: operation.operationId,
          rule: 'A capability declares a gated write of a declared field, with a known bound.',
        };
        continue;
      }
      gatedWrites.push({
        entityId: field.entity.targetId,
        fieldId: field.fieldId,
        bound: write.bound as GatedWriteBound,
      });
    }
    // Code-unit order, never locale order (determinism).
    const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    moves.sort((a, b) => byKey(a.transitionId, b.transitionId));
    gatedWrites.sort((a, b) => byKey(a.fieldId, b.fieldId));
    if (
      new Set(moves.map(({ transitionId }) => transitionId)).size !==
        moves.length ||
      new Set(gatedWrites.map(({ fieldId }) => fieldId)).size !==
        gatedWrites.length
    )
      problem ??= {
        subject: operation.operationId,
        rule: 'A capability declares each transition and gated field once.',
      };
    result.set(operation.operationId, { moves, gatedWrites });
  }
  return { operations: result, problem };
}

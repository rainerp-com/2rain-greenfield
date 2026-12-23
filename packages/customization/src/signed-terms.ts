/**
 * SIGNED-MOVE-1 (review B1): when a record whose move waits for a signature
 * can be edited, and the words for it. The limit belongs to the waiting rule,
 * never to the signature slot alone. It starts in the state the move reaches,
 * holds in every state after it, and goes when the rule goes.
 *
 * The limit is written as "any of these states" (`anyPredicate`). Every other
 * edit rule of a record (a line table, a counted record, a customer decision)
 * is one plain state comparison, so the shape alone says whose limit it is.
 */
import { requiredFieldOfRule } from '../../canonical-model/src/formula-validation-bindings.js';
import { lockedStatesOf } from '../../canonical-model/src/locked-stages.js';
import { anyOfTextEqualities } from '../../canonical-model/src/predicate-kernel.js';

type Row = Record<string, unknown>;

/**
 * What a signed receipt tells the customer besides the fields the link shows
 * (0130 `signature_sign_body`, 0232 `signature_title_disclosed`). The author
 * and the approver of a signature read the same words.
 */
export const RECEIPT_NAMES =
  'The receipt names your company, the kind of record, the customer as your staff wrote them in the record, and the name typed at signing. It names the record by its title only if that field is one the customer is shown, and by its ID otherwise. If the signature is voided, the customer can read who voided it and why.';
export interface SignedTermsSource {
  readonly entities: readonly unknown[];
  readonly operations?: readonly unknown[] | undefined;
  readonly stateMachines?: readonly unknown[] | undefined;
  readonly formulaRules?: readonly unknown[] | undefined;
  readonly documentFields?: readonly unknown[] | undefined;
  readonly customerLinks?: readonly unknown[] | undefined;
}

const rows = (value: readonly unknown[] | undefined) => (value ?? []) as Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const quoted = (labels: readonly string[]) => {
  const names = labels.map((label) => `“${label}”`);
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;
};

const machineOf = (source: SignedTermsSource, entityId: string) =>
  rows(source.stateMachines).find(
    (m) => m.lifecycle !== 'retired' && ref(m.entity) === entityId,
  );
const labelOf = (source: SignedTermsSource, entityId: string) =>
  String(
    rows(source.entities).find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** The rules on a type whose whole check is "this slot is signed". */
export function rulesWaitingFor(
  source: SignedTermsSource,
  entityId: string,
  fieldId?: string,
): readonly Row[] {
  const slots = new Set(
    rows(source.documentFields)
      .filter(
        (f) =>
          f.type === 'signature' &&
          f.entityId === entityId &&
          (fieldId === undefined || f.fieldId === fieldId),
      )
      .map((f) => String(f.fieldId)),
  );
  return rows(source.formulaRules).filter(
    (rule) =>
      rule.targetId === entityId && slots.has(requiredFieldOfRule(rule) ?? ''),
  );
}

/** The states the given operations move a record into. */
function reached(
  source: SignedTermsSource,
  machine: Row,
  operationIds: readonly string[],
): string[] {
  return rows(source.operations).flatMap((operation) => {
    if (!operationIds.includes(String(operation.operationId))) return [];
    const moved = ref((operation.effect as Row | undefined)?.transition);
    return rows(machine.transitions as unknown[])
      .filter((t) => t.transitionId === moved)
      .map((t) => ref(t.toState));
  });
}

/**
 * The states where the terms are fixed: each state a waiting move reaches and
 * every state after it. A state that leads back into a waiting move and can
 * be reached without one is not "after": the record waits again there.
 */
export function signedStates(
  source: SignedTermsSource,
  entityId: string,
  also: readonly string[] = [],
): readonly string[] {
  const machine = machineOf(source, entityId);
  if (!machine) return [];
  const targets = new Set(
    reached(source, machine, [
      ...also,
      ...rulesWaitingFor(source, entityId).flatMap(
        (rule) => rule.boundOperationIds as string[],
      ),
    ]),
  );
  if (!targets.size) return [];
  const moves = rows(machine.transitions as unknown[]).map((t) => ({
    from: ref(t.fromState),
    to: ref(t.toState),
  }));
  const walk = (from: readonly string[], through: (to: string) => boolean) => {
    const seen = new Set(from);
    for (const state of seen)
      for (const move of moves)
        if (move.from === state && through(move.to)) seen.add(move.to);
    return seen;
  };
  const initial = ref(machine.initialState);
  const before = walk([initial], (to) => !targets.has(to));
  const after = walk([...targets], () => true);
  return rows(machine.states as unknown[])
    .map((state) => String(state.stateId))
    .filter(
      (state) =>
        after.has(state) &&
        state !== initial &&
        (targets.has(state) ||
          !before.has(state) ||
          ![...walk([state], () => true)].some((to) => targets.has(to))),
    );
}

export type EditLimit =
  /** Edited in every state. */
  | { readonly kind: 'none' }
  /** The limit this module writes. */
  | { readonly kind: 'signed'; readonly states: readonly string[] }
  /** Any other rule; `states` when it names one state. */
  | { readonly kind: 'other'; readonly states?: readonly string[] };

export function editLimitOf(precondition: unknown): EditLimit {
  if (precondition === undefined || precondition === null)
    return { kind: 'none' };
  const any = anyOfTextEqualities(precondition);
  if (any === null) return { kind: 'none' };
  if (any?.fieldId.includes(':derived_state_field.'))
    return { kind: 'signed', states: any.values };
  const one = precondition as Row;
  const only = anyOfTextEqualities({ kind: 'anyPredicate', terms: [one] });
  return only?.fieldId.includes(':derived_state_field.')
    ? { kind: 'other', states: only.values }
    : { kind: 'other' };
}

const updateOf = (source: SignedTermsSource, entityId: string) =>
  rows(source.operations).find(
    (o) =>
      o.operationId === entityId.replace(':entity.', ':operation.') + '_update',
  );

function stateLabels(
  source: SignedTermsSource,
  entityId: string,
  states: readonly string[],
): string[] {
  return rows(machineOf(source, entityId)?.states as unknown[])
    .filter((state) => states.includes(String(state.stateId)))
    .map((state) => String(state.label));
}

/** The stages a record can be edited in, by name; empty when in every one. */
export function editableStageLabels(
  source: SignedTermsSource,
  entityId: string,
): readonly string[] {
  const limit = editLimitOf(updateOf(source, entityId)?.precondition);
  return limit.kind === 'none'
    ? []
    : stateLabels(source, entityId, limit.states ?? []);
}

/** The actions that take a locked record back to a stage where it can be
 * edited, each with the stage it leaves; empty when there is none. */
function waysBack(source: SignedTermsSource, entityId: string): string {
  const machine = machineOf(source, entityId);
  const locked = lockedStatesOf(machine);
  const editable = new Set(editableStageLabels(source, entityId));
  const name = (state: string) => stateLabels(source, entityId, [state])[0]!;
  const moves = rows(machine?.transitions as unknown[]).filter(
    (t) =>
      locked.includes(ref(t.fromState)) && editable.has(name(ref(t.toState))),
  );
  return moves.length
    ? ` To edit it again a person takes it back: ${moves.map((t) => `“${String(t.label)}” from “${name(ref(t.fromState))}” to “${name(ref(t.toState))}”`).join(', ')}.`
    : '';
}

const lockedWords = (type: string, states: readonly string[]) =>
  `${type} can no longer be edited while it is ${quoted(states)}. That includes records already there. In its other stages, editing stays as it is.`;
const freedWords = (type: string, states: readonly string[]) =>
  `${type} can be edited again while it is ${quoted(states)}.`;

/** Before the rule is drafted: what waiting on these moves does to edits. */
export function signedTermsWords(
  source: SignedTermsSource,
  entityId: string,
  operationIds: readonly string[],
): string {
  const type = labelOf(source, entityId);
  const update = updateOf(source, entityId);
  return editLimitOf(update?.precondition).kind === 'other'
    ? `When ${type} can be edited stays as it is.`
    : lockedWords(
        type,
        stateLabels(
          source,
          entityId,
          signedStates(source, entityId, operationIds),
        ),
      );
}

/** Retiring a slot: the moves that stop waiting for it, for its form. */
export function waitingMoveLabels(
  source: SignedTermsSource,
  entityId: string,
  rules: readonly Row[],
): string[] {
  const bound = rules.flatMap((rule) => rule.boundOperationIds as string[]);
  const moved = new Set(
    rows(source.operations)
      .filter((o) => bound.includes(String(o.operationId)))
      .map((o) => ref((o.effect as Row | undefined)?.transition)),
  );
  return rows(machineOf(source, entityId)?.transitions as unknown[])
    .filter((t) => moved.has(String(t.transitionId)))
    .map((t) => String(t.label));
}

export const noLongerWaitsWords = (
  type: string,
  moves: readonly string[],
  slot: string,
) =>
  `${moves.map((move) => `“${move}”`).join(' and ')} on ${type} no longer ${moves.length === 1 ? 'waits' : 'wait'} for “${slot}”: a person can press ${moves.length === 1 ? 'it' : 'them'} with no signature.`;

const decided = (source: SignedTermsSource, entityId: string) =>
  rows(source.customerLinks).some(
    (link) =>
      (link.purpose as Row | undefined)?.kind === 'decide' &&
      link.entityId === entityId,
  );

/**
 * BOOKED-STAGES-1: where the action that waits for a signature leaves only
 * locked stages, its document is made only there (`signingStages` in the
 * compiler). One line for each signature this holds for, by its slot.
 */
function askedOnlyIn(source: SignedTermsSource, entityId: string) {
  const machine = machineOf(source, entityId);
  const locked = lockedStatesOf(machine);
  const type = labelOf(source, entityId);
  return rows(source.documentFields)
    .filter(
      (f) =>
        f.type === 'signature' &&
        f.lifecycle !== 'retired' &&
        f.entityId === entityId,
    )
    .flatMap((slot) => {
      const moved = new Set(
        rows(source.operations)
          .filter((o) =>
            rulesWaitingFor(source, entityId, String(slot.fieldId)).some(
              (rule) =>
                (rule.boundOperationIds as string[]).includes(
                  String(o.operationId),
                ),
            ),
          )
          .map((o) => ref((o.effect as Row | undefined)?.transition)),
      );
      const from = rows(machine?.transitions as unknown[])
        .filter((t) => moved.has(String(t.transitionId)))
        .map((t) => ref(t.fromState));
      return from.length && from.every((state) => locked.includes(state))
        ? [
            `The document for “${String(slot.label)}” can be made and sent only while ${type} is ${quoted(stateLabels(source, entityId, from))}.`,
          ]
        : [];
    });
}

/**
 * The approver's lines: said only when the states a record can be edited in
 * change, because of a move that waits for a signature or a customer decision.
 */
export function editLimitChanges(
  from: SignedTermsSource,
  to: SignedTermsSource,
): string[] {
  return rows(to.entities).flatMap((entity) => {
    const entityId = String(entity.entityId);
    const before = updateOf(from, entityId);
    const after = updateOf(to, entityId);
    if (!after || !machineOf(to, entityId)) return [];
    const was = editLimitOf(before?.precondition);
    const is = editLimitOf(after.precondition);
    // BOOKED-STAGES-1: a stage the owner locks is always said, also where the
    // lines of the record already stop its edits.
    const locks = lockedStatesOf(machineOf(to, entityId)).some(
      (state) => !lockedStatesOf(machineOf(from, entityId)).includes(state),
    );
    if (
      was.kind !== 'signed' &&
      is.kind !== 'signed' &&
      !locks &&
      !(decided(to, entityId) && !decided(from, entityId))
    )
      return [];
    // Each side over its own states: a new state was not closed before.
    const closed = (source: SignedTermsSource, limit: EditLimit) => {
      if (limit.kind === 'none') return [];
      const { states } = limit;
      return states
        ? rows(machineOf(source, entityId)?.states as unknown[])
            .map((state) => String(state.stateId))
            .filter((state) => !states.includes(state))
        : null;
    };
    const [wasClosed, isClosed] = [closed(from, was), closed(to, is)];
    if (!wasClosed || !isClosed) return [];
    const type = String(entity.label);
    const locked = isClosed.filter((state) => !wasClosed.includes(state));
    const freed = wasClosed.filter((state) => !isClosed.includes(state));
    return [
      ...(locked.length
        ? [
            (before
              ? lockedWords(type, stateLabels(to, entityId, locked))
              : `${type} cannot be edited while it is ${quoted(stateLabels(to, entityId, locked))}.`) +
              waysBack(to, entityId),
          ]
        : []),
      ...(freed.length
        ? [freedWords(type, stateLabels(to, entityId, freed))]
        : []),
      ...askedOnlyIn(to, entityId).filter(
        (line) => !askedOnlyIn(from, entityId).includes(line),
      ),
    ];
  });
}

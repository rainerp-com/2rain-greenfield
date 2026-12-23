import {
  chosenBillStages,
  hasStageMeaning,
  isCancelledEnd,
  listOr,
} from '../../canonical-model/src/bill-stages.js';
import type { DocumentGenerationDeclaration } from '../../canonical-model/src/document-generation-schema.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { parsePinnedOperationCatalog } from './semantic-operation-gateway.js';

type Json = Record<string, unknown>;
const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];
type View = Pick<RequestRuntimeView, 'projections'>;

/** The buttons of a release that bill a record's own lines or time. */
export const billButtonsOf = (
  view: View,
  entityId: string,
): readonly DocumentGenerationDeclaration[] =>
  rows(
    (view.projections.surface.payload as Json | null)?.documentGenerations,
  ).filter(
    (button) =>
      button.sourceEntityId === entityId &&
      (button.target as Json).kind === 'bill',
  ) as unknown as DocumentGenerationDeclaration[];

export interface BillStop {
  /** Marked as cancelled, and no action takes it to a stage that is billed. */
  readonly ended: boolean;
  /** No action takes it to a stage in which it is billed. */
  readonly deadEnd: boolean;
  /** Why it is not billed and the way on: "RP-12", or "This Order". */
  sentence(subject: string): string;
  /** Only where it stands: "RP-12 is Cancelled." */
  stageOnly(subject: string): string;
}

/** The field a record's moves write its stage to. */
export const stageFieldOf = (
  view: View,
  entityId: string,
): string | undefined => movesOf(view, entityId)[0]?.stateFieldId;

const movesOf = (view: View, entityId: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
    ({ effect, label, lifecycle }) =>
      lifecycle === 'active' &&
      effect.kind === 'transitionStateEffect' &&
      effect.entity.targetId === entityId
        ? [
            {
              from: effect.fromStateId,
              to: effect.toStateId,
              cancels: 'cancels' in effect && effect.cancels === true,
              stateFieldId: effect.stateFieldId,
              label: `“${label ?? 'the next action'}”`,
            },
          ]
        : [],
  );

/**
 * BILL-LINES-STAGE-1: whether this button bills a record that is in this
 * stage, and the words when it does not; `null` when it does. The page, its
 * confirmation, the press (by page, assistant or direct request) and the
 * confirmation of a move all ask this one function. It reads the released
 * design and grants nothing.
 */
export function billStop(
  view: View,
  button: DocumentGenerationDeclaration,
  state: string | null,
): BillStop | null {
  const { sourceEntityId } = button;
  const chosen = chosenBillStages(button);
  const surfaces = (view.projections.surface.payload as Json | null)?.surfaces;
  const moves = movesOf(view, sourceEntityId);
  const cancelled =
    state !== null &&
    isCancelledEnd(state, moves, hasStageMeaning(surfaces, state, 'blocked'));
  if (chosen ? chosen.includes(state ?? '') : !cancelled) return null;

  const options = rows(
    rows(surfaces)
      .flatMap((surface) => rows(surface.fields))
      .find((field) => field.fieldId === moves[0]?.stateFieldId)?.options,
  );
  const own = `${sourceEntityId.slice(sourceEntityId.indexOf(':entity.') + 8)}_`;
  const named = (id: string) => {
    const label = options.find((option) => option.optionId === id)?.label;
    if (typeof label === 'string') return label;
    // A Customize state ID ends in its record type's name and its label.
    const local = id.slice(id.indexOf(':state.') + 7);
    const words = (
      local.startsWith(own) ? local.slice(own.length) : local
    ).replace(/_/gu, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  const is = state === null ? 'in no state' : named(state);
  const ways = new Map<string | null, readonly string[]>([[state, []]]);
  let way: readonly string[] | undefined;
  for (const [at, taken] of ways) {
    if (taken.length && chosen?.includes(at ?? '')) {
      way = taken;
      break;
    }
    for (const move of moves)
      if (move.from === at && !ways.has(move.to))
        ways.set(move.to, [...taken, move.label]);
  }
  const ended = cancelled && !way;
  const time =
    (button.target as { readonly lines?: { readonly kind?: string } }).lines
      ?.kind === 'time';
  return {
    ended,
    deadEnd: !way,
    stageOnly: (subject) => `${subject} is ${is}.`,
    sentence: (subject) =>
      ended
        ? `${subject} is ${is}: nothing more is billed. ${BY_HAND}`
        : `${subject} is ${is}; bill ${time ? 'its time' : 'it'} once it is ${listOr((chosen ?? []).map(named))}.` +
          // Approved time keeps the words it had.
          (!button.gateStateIds?.length
            ? ''
            : way
              ? ` Press ${way.join(', then ')} first.`
              : ` No action takes it there. ${BY_HAND}`),
  };
}
const BY_HAND =
  'To bill what is still owed, type an invoice for its customer by hand.';

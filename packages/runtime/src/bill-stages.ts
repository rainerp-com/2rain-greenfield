import {
  chosenBillStages,
  hasStageMeaning,
  isCalledOff,
  listOr,
} from '../../canonical-model/src/bill-stages.js';
import type { DocumentGenerationDeclaration } from '../../canonical-model/src/document-generation-schema.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { parsePinnedOperationCatalog } from './semantic-operation-gateway.js';

type Json = Record<string, unknown>;
const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];
type View = Pick<RequestRuntimeView, 'projections'>;

/** The buttons of a release that bill a record's own lines or time; of every
 * record type where none is named. */
export const billButtonsOf = (
  view: View,
  entityId?: string,
): readonly DocumentGenerationDeclaration[] =>
  rows(
    (view.projections.surface.payload as Json | null)?.documentGenerations,
  ).filter(
    (button) =>
      (entityId === undefined || button.sourceEntityId === entityId) &&
      (button.target as Json).kind === 'bill',
  ) as unknown as DocumentGenerationDeclaration[];

/** The buttons on a type of invoice that collect records of this type. */
export const collectButtonsOf = (
  view: View,
  invoiceEntityId: string,
  entityId: string,
): readonly DocumentGenerationDeclaration[] =>
  rows(
    (view.projections.surface.payload as Json | null)?.documentGenerations,
  ).filter(
    (button) =>
      button.sourceEntityId === invoiceEntityId &&
      (button.target as Json).kind === 'collect' &&
      rows((button.target as Json).sources).some(
        (source) => source.entityId === entityId,
      ),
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
 * SECTIONS-ONE-BILL-1: the stages in which a record of this type is cancelled,
 * by the batch's one rule (`isCalledOff`); `first` is the one it starts in, as
 * its storage fills it (`firstStageOf`), undefined where it is not known. One
 * that is brought back stands again. The database reads them by the same rule
 * (`docgen_raised_over`, 0308).
 */
export function cancelledStagesOf(
  view: View,
  entityId: string,
  first: string | undefined,
): readonly string[] {
  const surfaces = (view.projections.surface.payload as Json | null)?.surfaces;
  const moves = movesOf(view, entityId);
  return [...new Set(moves.map(({ to }) => to))].filter((state) =>
    isCalledOff(
      state,
      moves,
      hasStageMeaning(surfaces, state, 'blocked'),
      first,
    ),
  );
}

/**
 * BILLED-STANDS-1: the stages in which a line of a button that names none can
 * be billed and issued: all but those that are called off. Null for a type
 * without such a stage.
 */
export function liveStagesOf(
  view: View,
  entityId: string,
  first: string | undefined,
): readonly string[] | null {
  const moves = movesOf(view, entityId);
  const surfaces = (view.projections.surface.payload as Json | null)?.surfaces;
  const all = [...new Set(moves.flatMap(({ from, to }) => [from, to]))];
  const live = all.filter(
    (state) =>
      !isCalledOff(
        state,
        moves,
        hasStageMeaning(surfaces, state, 'blocked'),
        first,
      ),
  );
  return live.length < all.length ? live : null;
}

/**
 * BILL-LINES-STAGE-1: whether this button bills a record that is in this
 * stage, and the words when it does not; `null` when it does. The page, its
 * confirmation, the press (by page, assistant or direct request) and the
 * confirmation of a move all ask this one function. It reads the released
 * design and grants nothing. The press knows the first stage (`first`) and
 * decides; a page does not, and says less rather than something untrue.
 */
export function billStop(
  view: View,
  button: DocumentGenerationDeclaration,
  state: string | null,
  first?: string,
): BillStop | null {
  const { sourceEntityId } = button;
  const chosen = chosenBillStages(button);
  const surfaces = (view.projections.surface.payload as Json | null)?.surfaces;
  const moves = movesOf(view, sourceEntityId);
  const cancelled =
    state !== null &&
    isCalledOff(
      state,
      moves,
      hasStageMeaning(surfaces, state, 'blocked'),
      first,
    );
  if (chosen ? chosen.includes(state ?? '') : !cancelled) return null;

  const { is, names, way } = stageRoute(
    view,
    sourceEntityId,
    state,
    chosen ?? liveStagesOf(view, sourceEntityId, first) ?? [],
  );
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
        : `${subject} is ${is}; bill ${time ? 'its time' : 'it'} once it is ${names}.` +
          // Approved time keeps the words it had.
          (!button.gateStateIds?.length
            ? ''
            : way
              ? ` Press ${way.join(', then ')} first.`
              : ` No action takes it there. ${BY_HAND}`),
  };
}

/**
 * From one stage to the nearest of some others: how the stages are called and
 * the actions that lead there, none when it is there already; undefined when
 * no action does.
 */
export function stageRoute(
  view: View,
  entityId: string,
  state: string | null,
  goals: readonly string[],
): {
  readonly is: string;
  readonly names: string;
  readonly way: readonly string[] | undefined;
} {
  const moves = movesOf(view, entityId);
  const options = rows(
    rows((view.projections.surface.payload as Json | null)?.surfaces)
      .flatMap((surface) => rows(surface.fields))
      .find((field) => field.fieldId === moves[0]?.stateFieldId)?.options,
  );
  const own = `${entityId.slice(entityId.indexOf(':entity.') + 8)}_`;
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
  const ways = new Map<string | null, readonly string[]>([[state, []]]);
  let way: readonly string[] | undefined;
  for (const [at, taken] of ways) {
    if (at !== null && goals.includes(at)) {
      way = taken;
      break;
    }
    for (const move of moves)
      if (move.from === at && !ways.has(move.to))
        ways.set(move.to, [...taken, move.label]);
  }
  return {
    is: state === null ? 'in no state' : named(state),
    names: listOr(goals.map(named)),
    way,
  };
}

/** The stages a draft this button makes now can be issued in; none: every. */
export const issueStagesOf = (
  button: DocumentGenerationDeclaration,
): readonly string[] | undefined => {
  const { holdStateIds, lines } = button.target as {
    readonly holdStateIds?: readonly string[];
    readonly lines?: { readonly kind?: string };
  };
  return (
    holdStateIds ?? (lines?.kind === 'time' ? undefined : button.gateStateIds)
  );
};

export const BY_HAND =
  'To bill what is still owed, type an invoice for its customer by hand.';

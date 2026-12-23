/**
 * HAS-NOW-1: "may this record finish?", asked once, of the one place that says
 * what it still has (`who-has.ts`). A record finishes by an action after which
 * no action leads on, or by one its owner marked as cancelling it.
 *
 * A lock-out is worse than a miss. So something stops a record only while a
 * person can still give it back: a booking whose role still has its Return, a
 * clock whose person can still stop it, a unit of a linked step that another
 * action gives back from this very stage, after which the record can finish.
 * Anything else lets the record finish as before.
 *
 * Money held for a record stays with its own block (`held-money.ts`): it warns
 * and never refuses, and refusing would be a new rule.
 */
import type { PoolClient } from 'pg';

import {
  CANCEL_EFFECT_SENTENCES,
  MOVE_BOOKINGS_OPEN,
} from '../../canonical-model/src/cancel-effects.js';
import type {
  RegisteredOperationDefinition,
  RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { holdLinks, stepOf } from './record-holds.js';
import { hasNow, type Has } from './who-has.js';

/** The refusal of finishing a record that still has something. */
export const RECORD_STILL_HAS = 'MODULE_RECORD_STILL_HAS';

type Catalog = readonly RegisteredOperationDefinition[];
type Move = RegisteredTransitionOperationDefinition;

export interface FinishingMove {
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly fromStateId: string;
  readonly toStateId: string;
}

const live = (operation: RegisteredOperationDefinition) =>
  operation.lifecycle !== 'retired';
const bookingOf = (operation: RegisteredOperationDefinition) =>
  'booking' in operation && live(operation) ? operation.booking : undefined;
const clockOf = (operation: RegisteredOperationDefinition) =>
  'timeClock' in operation && live(operation) ? operation.timeClock : undefined;

/** Every edge an active action makes on one lifecycle, of any kind. */
function edgesOf(catalog: Catalog, move: FinishingMove) {
  return catalog.filter(live).flatMap(({ effect }) =>
    effect.kind === 'transitionStateEffect'
      ? effect.entity.targetId === move.entityId &&
        effect.stateFieldId === move.stateFieldId
        ? [
            {
              from: effect.fromStateId,
              to: effect.toStateId,
              cancels: effect.cancels === true,
            },
          ]
        : []
      : effect.kind === 'registeredCapabilityEffect'
        ? (effect.moves ?? []).flatMap((one) =>
            one.entityId === move.entityId &&
            one.stateFieldId === move.stateFieldId
              ? [
                  {
                    from: one.fromStateId,
                    to: one.toStateId,
                    cancels: false,
                  },
                ]
              : [],
          )
        : [],
  );
}

/** Whether no action leads on from where this move ends. */
export function finishes(catalog: Catalog, move: FinishingMove): boolean {
  return !edgesOf(catalog, move).some(
    ({ from, to }) => from === move.toStateId && to !== move.toStateId,
  );
}

/** Whether a record in this stage can still come to an end, other than by
 * being cancelled: nobody is told to cancel a record in order to close it. */
function canFinish(
  catalog: Catalog,
  move: FinishingMove,
  state: string,
): boolean {
  const edges = edgesOf(catalog, move);
  const seen = new Set([state]);
  for (const at of seen) {
    const on = edges.filter(({ from, to }) => from === at && to !== at);
    if (!on.length) return true;
    for (const { to, cancels } of on) if (!cancels) seen.add(to);
  }
  return false;
}

/** Whether this step of an action lets go of what its link names. */
function stepLetsGo(
  catalog: Catalog,
  source: Pick<Move, 'effect'>,
  step: NonNullable<Move['effect']['linkedSteps']>[number] | undefined,
): boolean {
  if (step?.operationKind !== 'move') return false;
  const target = catalog.find(
    (one): one is Move =>
      live(one) &&
      one.operationId === step.operationId &&
      one.effect.kind === 'transitionStateEffect',
  );
  return (
    target !== undefined &&
    stepOf(catalog, source as Move, step.relationId, target.effect).does ===
      'lets'
  );
}

/** The other action that gives back, from this stage, what a step took. */
export function giveBackAction(
  catalog: Catalog,
  move: FinishingMove,
  writer: RegisteredOperationDefinition,
  hold: Pick<Has, 'relationId'>,
): string | null {
  const moves = catalog.filter(
    (one): one is Move =>
      live(one) && one.effect.kind === 'transitionStateEffect',
  );
  const found = moves.find(({ operationId, effect }) => {
    if (
      operationId === writer.operationId ||
      effect.cancels === true ||
      effect.entity.targetId !== move.entityId ||
      effect.stateFieldId !== move.stateFieldId ||
      effect.fromStateId !== move.fromStateId
    )
      return false;
    const step = effect.linkedSteps?.find(
      (one) =>
        one.operationKind === 'move' && one.relationId === hold.relationId,
    );
    return (
      stepLetsGo(catalog, { effect }, step) &&
      canFinish(catalog, move, effect.toStateId)
    );
  });
  return found ? (found.label ?? found.operationId) : null;
}

const asks = new WeakMap<Catalog, boolean>();
/** Whether anything in this release can be had at all. */
export function anythingHeld(catalog: Catalog): boolean {
  const known = asks.get(catalog);
  if (known !== undefined) return known;
  const answer =
    holdLinks(catalog).length > 0 ||
    catalog.some((one) => Boolean(bookingOf(one) ?? clockOf(one)));
  if (Object.isFrozen(catalog)) asks.set(catalog, answer);
  return answer;
}

/** What stops the record, by the block that handed it over. */
export interface StillHas {
  readonly bookings: readonly Has[];
  readonly clocks: readonly Has[];
  /** Each with the action that gives it back. */
  readonly steps: readonly { readonly has: Has; readonly action: string }[];
}

/** Of all a record has, what a person can and must give back first. */
export function mustGiveBack(
  catalog: Catalog,
  move: FinishingMove & { readonly recordId: string },
  writer: RegisteredOperationDefinition,
  has: readonly Has[],
): StillHas {
  const { effect } = writer;
  const own =
    effect.kind === 'transitionStateEffect' ? (effect.linkedSteps ?? []) : [];
  const cancels =
    effect.kind === 'transitionStateEffect' && effect.cancels === true;
  // A unit this very action gives back by its own step is not kept: End takes
  // the loader to the check, and its booking is returned before or after.
  const givenBack = new Set(
    has.flatMap((one) =>
      one.holder.recordId === move.recordId &&
      own.some(
        (step) =>
          step.relationId === one.relationId &&
          stepLetsGo(catalog, writer as Move, step),
      )
        ? [one.held.recordId]
        : [],
    ),
  );
  return {
    bookings: has.filter(
      (one) =>
        one.source === 'booking' &&
        !givenBack.has(one.held.recordId) &&
        !one.part &&
        catalog
          .map(bookingOf)
          .some(
            (booking) =>
              booking?.ownerEntity === one.holder.entityId &&
              booking.slotId === one.by &&
              booking.operation === 'return',
          ),
    ),
    clocks: has.filter(
      (one) =>
        one.source === 'clock' &&
        one.canEnd &&
        catalog
          .map(clockOf)
          .some(
            (clock) =>
              clock?.entityId === one.holder.entityId &&
              clock.blockId === one.by &&
              clock.operation === 'clockOut',
          ),
    ),
    steps: cancels
      ? [] // A cancelled record lets go of what its steps took, and says so.
      : has.flatMap((one) => {
          if (
            one.relationId === undefined ||
            one.holder.recordId !== move.recordId ||
            own.some((step) => step.relationId === one.relationId)
          )
            return [];
          const action = giveBackAction(catalog, move, writer, one);
          return action === null ? [] : [{ has: one, action }];
        }),
  };
}

export const FINISH_SENTENCES = Object.freeze({
  clocks: (move: string, many: number) =>
    `${move} cannot go ahead while ${many === 1 ? 'someone is' : `${String(many)} people are`} still clocked in on this record. ${many === 1 ? 'That person presses' : 'Each of them presses'} Clock out first, then ${move} again. Nothing was changed.`,
  step: (move: string, took: string, action: string) =>
    `${move} cannot go ahead while this record still has what ${took} took. Press ${action} first: it gives it back. Nothing was changed.`,
});

/**
 * Under the record's row lock, in the transaction of the move: the refusal of
 * a finishing move, in the words of the block that still has something out, or
 * null. The caller throws it, which takes the whole move back.
 */
export async function finishRefusal(
  client: PoolClient,
  given: {
    readonly releaseId: string;
    readonly catalog: Catalog;
    readonly writer: RegisteredOperationDefinition;
    readonly cancelling: boolean;
    readonly move: FinishingMove & { readonly recordId: string };
    readonly label: string;
    /** The bookings by role, and whether this person may be told them. */
    readonly bookings: () => Promise<{
      readonly open: readonly {
        readonly role: string;
        readonly slotId: string;
        readonly state: 'hold' | 'confirmed' | 'inUse';
      }[];
      readonly named: boolean;
    }>;
  },
): Promise<{
  readonly code: string;
  readonly message: string;
  readonly slotIds?: readonly string[];
} | null> {
  const { catalog, move, label } = given;
  if (!anythingHeld(catalog)) return null;
  if (!given.cancelling && !finishes(catalog, move)) return null;
  const { has } = await hasNow(client, given.releaseId, move);
  if (!has.length) return null;
  const still = mustGiveBack(catalog, move, given.writer, has);
  if (still.bookings.length) {
    const { open, named } = await given.bookings();
    const slots = new Set(still.bookings.map((one) => one.by));
    return {
      code: MOVE_BOOKINGS_OPEN,
      message: CANCEL_EFFECT_SENTENCES.bookingsOpen(
        label,
        open.filter((one) => one.state === 'inUse' && slots.has(one.slotId)),
        named,
      ),
      slotIds: [...slots],
    };
  }
  if (still.clocks.length)
    return {
      code: RECORD_STILL_HAS,
      message: FINISH_SENTENCES.clocks(label, still.clocks.length),
    };
  const [step] = still.steps;
  return step
    ? {
        code: RECORD_STILL_HAS,
        message: FINISH_SENTENCES.step(
          label,
          catalog.find((one) => one.operationId === step.has.by)?.label ??
            'an earlier action',
          step.action,
        ),
      }
    : null;
}

/**
 * BOOKING-EDGES-1, round 5: every record that has a bookable record keeps its
 * own stored hold on it (`platform.record_holds`, migration 0261). The state
 * writer writes one in the transaction of the move whose linked step took the
 * other record, and closes it when a step lets go, or when the record is
 * cancelled or archived. While any counts, no move takes the held record out
 * of the stages that stop bookings: not another holder's step, not a press by
 * hand. What a step does is `stepDoes`; nothing is read from a design's shape.
 */
import type { PoolClient } from 'pg';

import {
  blockedStatesOf,
  stepDoes,
  type StepDoes,
} from '../../canonical-model/src/record-hold.js';
import type {
  RegisteredOperationDefinition,
  RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';

/** The refusal of a by-hand (or raced) move while a record still holds. */
export const RECORD_STILL_HELD = 'MODULE_RECORD_STILL_HELD';

export interface RecordHolder {
  readonly entityId: string;
  readonly recordId: string;
}
/** The move by which a record has another one, and the link it is about. */
export interface HeldBy {
  readonly operationId: string;
  readonly relationId: string;
}
type Move = RegisteredTransitionOperationDefinition;
type Catalog = readonly RegisteredOperationDefinition[];

/** One link over which records of a type take hold of another type's. */
export interface HoldLink {
  readonly entityId: string;
  readonly relationId: string;
  readonly heldEntityId: string;
  readonly heldStateFieldId: string;
  /** The held type's stages that stop bookings. */
  readonly stopped: ReadonlySet<string>;
  /** The holder type's own get, which decides whether it may be named. */
  readonly readQueryId: string;
}

const linksByCatalog = new WeakMap<Catalog, readonly HoldLink[]>();
/** Every link with a step into or out of a stage that stops bookings. */
export function holdLinks(catalog: Catalog): readonly HoldLink[] {
  const known = linksByCatalog.get(catalog);
  if (known) return known;
  const moves = catalog.flatMap((operation) =>
    operation.lifecycle !== 'retired' &&
    operation.effect.kind === 'transitionStateEffect'
      ? [operation as Move]
      : [],
  );
  const links = new Map<string, HoldLink>();
  for (const move of moves)
    for (const step of move.effect.linkedSteps ?? []) {
      const effect =
        step.operationKind === 'move'
          ? moves.find((one) => one.operationId === step.operationId)?.effect
          : undefined;
      if (!effect || links.has(step.relationId)) continue;
      const stopped = blockedStatesOf(
        catalog,
        step.targetEntityId,
        effect.stateFieldId,
      );
      if (stopped.has(effect.fromStateId) || stopped.has(effect.toStateId))
        links.set(step.relationId, {
          entityId: move.effect.entity.targetId,
          relationId: step.relationId,
          heldEntityId: step.targetEntityId,
          heldStateFieldId: effect.stateFieldId,
          stopped,
          readQueryId: move.readBackQueryId,
        });
    }
  const found = [...links.values()];
  if (Object.isFrozen(catalog)) linksByCatalog.set(catalog, found);
  return found;
}

/** What the linked step of this move does to the record it names. */
export function stepOf(
  catalog: Catalog,
  source: Move,
  relationId: string,
  step: Move['effect'],
): { readonly does: StepDoes; readonly stopped: ReadonlySet<string> } {
  const stopped = blockedStatesOf(
    catalog,
    step.entity.targetId,
    step.stateFieldId,
  );
  return {
    stopped,
    does: stepDoes(
      {
        from: step.fromStateId,
        to: step.toStateId,
        keeps: source.effect.linkedSteps?.find(
          (one) => one.relationId === relationId,
        )?.keeps,
      },
      source.effect.cancels === true,
      stopped,
    ),
  };
}

/**
 * The links over which this record may be held, for a move that would let it
 * be booked again; empty for any other. The state writer refuses such a move,
 * by hand or by a step, while a record holds it.
 */
export function linksThatHold(
  catalog: Catalog,
  effect: RegisteredOperationDefinition['effect'],
): readonly HoldLink[] {
  if (effect.kind !== 'transitionStateEffect') return [];
  const { entity, stateFieldId, fromStateId, toStateId } =
    effect as Move['effect'];
  return holdLinks(catalog).filter(
    (link) =>
      link.heldEntityId === entity.targetId &&
      link.heldStateFieldId === stateFieldId &&
      link.stopped.has(fromStateId) &&
      !link.stopped.has(toStateId),
  );
}

/** Runs one statement as the runtime login, the only one that may ask; a
 * writer's module role is put back after it. */
export async function asRuntime<T>(
  client: PoolClient,
  run: () => Promise<T>,
): Promise<T> {
  const role = 'north_star_module_runtime';
  const { rows } = await client.query<{ role: string }>(
    'SELECT current_user::text AS role',
  );
  if (rows[0]?.role !== role) return run();
  await client.query('RESET ROLE');
  const answer = await run();
  await client.query(`SET LOCAL ROLE ${role}`);
  return answer;
}

/**
 * The live records that hold this one. The caller has the held record's row
 * locked, and whoever takes or lets go locks that row too, so a hold is never
 * missed: the later of the two waits.
 */
export async function readHolds(
  client: PoolClient,
  releaseId: string,
  links: readonly HoldLink[],
  heldId: string,
  asking: { readonly recordId: string; readonly relationId: string } | null,
): Promise<{
  readonly holders: readonly RecordHolder[];
  /** The asking record had one over its link before. */
  readonly had: boolean;
  /** Where the asking record has this one: the move of its own that says so. */
  readonly by?: HeldBy | null;
}> {
  if (!links.length) return { holders: [], had: false };
  const { rows } = await asRuntime(client, () =>
    client.query<{
      holds: { holders: RecordHolder[]; had: boolean; by: HeldBy | null };
    }>(
      'SELECT north_star_internal.record_holds_of($1,$2,$3,$4,$5,$6,$7) AS holds',
      [
        releaseId,
        links[0]!.heldEntityId,
        heldId,
        links.map((link) => link.relationId),
        [...links[0]!.stopped],
        asking?.recordId ?? null,
        asking?.relationId ?? null,
      ],
    ),
  );
  return rows[0]!.holds;
}

/**
 * The record a link stands for now. The link stays as it was signed; a booking
 * of the holder that exchanged its record (UNIT-EXCHANGE-1) has another one,
 * and that is the one the holder's own actions move and wait for, also once
 * that booking is returned or cancelled. `taking`: only a step that starts
 * where the linked record can be booked begins again with the link then.
 */
export async function unitNow(
  client: PoolClient,
  releaseId: string,
  holder: RecordHolder,
  relationId: string,
  linkedEntityId: string,
  linkedId: string,
  taking: boolean,
): Promise<string> {
  const { rows } = await asRuntime(client, () =>
    client.query<{ holds: { now: string } }>(
      "SELECT north_star_internal.record_holds_of($1,$2,$3,'{}','{}',$4,$5,$6,$7) AS holds",
      [
        releaseId,
        linkedEntityId,
        linkedId,
        holder.recordId,
        relationId,
        holder.entityId,
        taking,
      ],
    ),
  );
  return rows[0]!.holds.now;
}

/**
 * After an exchange inside a booking, in its transaction: the record that
 * booked has the other one from that instant, where it had the first. Both
 * routes of the booking engine come here, with and without stock. Its writer
 * reads the instant from the booking's own event. Answers whether a hold was
 * passed on: not on the same press again, and not where there was none.
 */
export async function writeExchange(
  client: PoolClient,
  given: {
    readonly releaseId: string;
    readonly links: readonly HoldLink[];
    readonly holderId: string;
    readonly bookingId: string;
    readonly unitId: string;
    readonly operationId: string;
  },
): Promise<boolean> {
  if (!given.links.length) return false;
  const action = async (value: string) =>
    client.query("SELECT set_config('north_star.creation_action',$1,true)", [
      value,
    ]);
  return asRuntime(client, async () => {
    let passed = false;
    // The booking engine names no governed action of its own; a posting before
    // this has sealed its own. What stood here stands again afterwards.
    const { rows } = await client.query<{ before: string | null }>(
      "SELECT current_setting('north_star.creation_action',true) AS before",
    );
    await action(given.operationId);
    for (const link of given.links) {
      const written = await client.query<{ passed: boolean }>(
        'SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6,$7,$8) AS passed',
        [
          given.releaseId,
          'exchanged',
          link.entityId,
          given.holderId,
          link.relationId,
          given.operationId,
          given.bookingId,
          given.unitId,
        ],
      );
      passed ||= written.rows[0]!.passed;
    }
    await action(rows[0]!.before ?? '');
    return passed;
  });
}

/**
 * The stage into which a record's own step put the record it has: that of the
 * step of `by`, the move its hold names. Null where the release has no such
 * step (a record that was opened about it).
 */
export function stagePutBy(catalog: Catalog, by: HeldBy): string | null {
  const move = (operationId: string | undefined) =>
    catalog.find(
      (one): one is Move =>
        one.operationId === operationId &&
        one.effect.kind === 'transitionStateEffect',
    )?.effect;
  const step = move(by.operationId)?.linkedSteps?.find(
    (one) => one.operationKind === 'move' && one.relationId === by.relationId,
  );
  return move(step?.operationId)?.toStateId ?? null;
}

/** Carries the refusal of the unit's own action through a stock posting, which
 * would read any other error as its own. */
export class ExchangeMoveRefused extends Error {
  constructor(override readonly cause: unknown) {
    super('exchange stage');
  }
}

/** The links over which a record that books may have what it books. */
export const exchangedLinks = (
  catalog: Catalog,
  booking:
    | { readonly ownerEntity: string; readonly resourceEntity: string }
    | undefined,
): readonly HoldLink[] =>
  holdLinks(catalog).filter(
    (link) =>
      link.entityId === booking?.ownerEntity &&
      link.heldEntityId === booking.resourceEntity,
  );

/** Writes, in the caller's transaction, what this move of the holder did:
 * `relationId` null stands for all of its links. */
export async function writeHold(
  client: PoolClient,
  releaseId: string,
  what: 'took' | 'letGo' | 'moved',
  holder: RecordHolder,
  relationId: string | null,
  operationId: string,
): Promise<void> {
  await asRuntime(client, () =>
    client.query('SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6)', [
      releaseId,
      what,
      holder.entityId,
      holder.recordId,
      relationId,
      operationId,
    ]),
  );
}

/**
 * After a record's own move or archive: a cancelled or archived one lets go of
 * all it has, any other move changes nothing. A type no step of which takes
 * anything has nothing to say. (What the move's own step did is written by
 * `runLinkedMove`, once the other record moved.)
 */
export async function writeOwnMove(
  client: PoolClient,
  view: {
    readonly release: { readonly releaseId: string };
  },
  catalog: Catalog,
  holder: RecordHolder,
  operationId: string,
  ends: boolean,
): Promise<void> {
  if (holdLinks(catalog).some((link) => link.entityId === holder.entityId))
    await writeHold(
      client,
      view.release.releaseId,
      ends ? 'letGo' : 'moved',
      holder,
      null,
      operationId,
    );
}

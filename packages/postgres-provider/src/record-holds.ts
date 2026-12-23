/**
 * BOOKING-EDGES-1, round 5: every record that has a bookable record keeps its
 * own stored hold on it (`platform.record_holds`, migration 0238). The state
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
 * The links over which this record may be held, for a write that would let it
 * be booked again or take it away; empty for any other. The state writer
 * refuses such a write, by hand or by a step, while a record holds it.
 */
export function linksThatHold(
  catalog: Catalog,
  effect: RegisteredOperationDefinition['effect'],
): readonly HoldLink[] {
  if (effect.kind === 'transitionStateEffect') {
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
  return effect.kind === 'archiveRecordEffect'
    ? holdLinks(catalog).filter(
        (link) => link.heldEntityId === effect.entity.targetId,
      )
    : [];
}

/** Runs one statement as the runtime login, the only one that may ask; a
 * writer's module role is put back after it. */
async function asRuntime<T>(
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
}> {
  if (!links.length) return { holders: [], had: false };
  const { rows } = await asRuntime(client, () =>
    client.query<{ holds: { holders: RecordHolder[]; had: boolean } }>(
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

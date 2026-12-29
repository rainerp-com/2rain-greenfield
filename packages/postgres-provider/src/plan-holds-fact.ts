/**
 * ROUTES-3A: whether all that a place plan checks of one trip holds, asked by
 * the action the company chose. The same reading and the same words as the
 * list (`place-plan-read.ts`), so the two never say different things.
 *
 * Who refuses holds what it rests on still first: the trip against a new stop,
 * its stops, then what they and the trip link to, link by link. It never waits,
 * as no fact does.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
} from '../../canonical-model/src/move-condition.js';
import {
  boundPlacePlans,
  planRests,
  type BoundPlacePlan,
} from '../../canonical-model/src/place-plan.js';
import { tripHolds } from '../../canonical-model/src/place-plan-route.js';
import { roleHiddenFieldIds } from '../../runtime/src/role-reads.js';
import { companyDays } from './condition-sql.js';
import { dueStorage } from './meter-readings.js';
import { readPlannedTrips } from './place-plan-read.js';
import { hidden, tells, type Asked, type FactAnswer } from './record-facts.js';

type PlanHolds = Extract<CompiledMoveCondition, { kind: 'planHolds' }>;

/** Everything one step further along the links that the plan reads, held. */
async function holdLinked(
  { client, storage: stored, given }: Asked<PlanHolds>,
  plan: BoundPlacePlan,
  stopIds: readonly string[],
): Promise<void> {
  const storage = stored as unknown as StorageTargetPayloadV1;
  const linked = async (
    entityId: string,
    ids: readonly string[],
    relationId: string,
  ) => {
    const at = dueStorage(storage, entityId);
    const { rows } = await client.query<{ id: string }>(
      `SELECT DISTINCT r.${at.column(relationId)}::text AS id FROM ${at.table} r
        WHERE ${at.live('r')} AND r.${at.id} = ANY($2::uuid[])
          AND r.${at.column(relationId)} IS NOT NULL`,
      [given.company, ids],
    );
    return rows.map(({ id }) => id);
  };
  const numbers = plan.limits.flatMap((one) => [
    ...one.amount.map((ref) => ({ ref, from: stopIds, of: plan.entityId })),
    ...[...one.counts, ...one.most].map((ref) => ({
      ref,
      from: [given.recordId],
      of: plan.tripEntityId,
    })),
  ]);
  // The nearer link before the further one: what it leads to then stays.
  for (const step of [0, 1]) {
    const held = new Map<string, Set<string>>();
    for (const { ref, from, of } of numbers) {
      if (ref.path.length <= step) continue;
      let [ids, at] = [from, of];
      for (let n = 0; n <= step; n += 1) {
        ids = ids.length ? await linked(at, ids, ref.path[n]!) : [];
        at = ref.entityIds[n]!;
      }
      const all = held.get(at) ?? new Set<string>();
      ids.forEach((id) => all.add(id));
      held.set(at, all);
    }
    for (const entityId of [...held.keys()].sort()) {
      const at = dueStorage(storage, entityId);
      await client.query(
        `SELECT 1 FROM ${at.table} r
          WHERE ${at.live('r')} AND r.${at.id} = ANY($2::uuid[])
          ORDER BY r.${at.id} FOR SHARE NOWAIT`,
        [given.company, [...held.get(entityId)!]],
      );
    }
  }
}

export async function planHoldsFact(
  asked: Asked<PlanHolds>,
  /** Holds the stops of the trip; null where it only looks. */
  holdStops: ((plan: BoundPlacePlan) => Promise<readonly string[]>) | null,
): Promise<FactAnswer | null> {
  const { client, storage, given, condition, names } = asked;
  const plan = boundPlacePlans(given.view.projections.surface.payload).find(
    (one) => one.entityId === condition.planEntityId,
  );
  if (!plan || given.company === null)
    throw new Error(`No place plan stands behind ${condition.planEntityId}`);
  if (holdStops) await holdLinked(asked, plan, await holdStops(plan));
  const [company] = await companyDays(client, [given.company]);
  const [found] = await readPlannedTrips(
    client,
    storage as unknown as StorageTargetPayloadV1,
    plan,
    { company: company!, since: null, tripIds: [given.recordId] },
  );
  if (!found) throw new Error('The trip that moves cannot be read');
  const holds = tripHolds(found.trip);
  if (holds === 'yes') return null;
  // A field that some role does not see is told to nobody here: the list, which
  // asks each person's own rights, tells it.
  const kept = roleHiddenFieldIds(given.view);
  const rests = planRests(plan);
  const may =
    condition.readQueryIds.every((queryId) => names.mayRead(queryId)) &&
    ![...rests.fieldIds, ...(rests.nameFieldIds ?? [])].some((id) =>
      kept.has(id),
    );
  const fails = holds === 'no';
  const { trip, titles } = found;
  const said = [
    { at: null, all: [trip.times, trip.load] },
    ...trip.stops.map((stop) => ({
      at: titles.get(stop.id) || null,
      all: [stop.times, stop.load],
    })),
  ].flatMap(({ at, all }) => {
    const words = all.flatMap((one) => (fails ? one.fails : one.gaps));
    return words.length ? [{ at, words: words.join(' ') }] : [];
  });
  const sentence = MOVE_CONDITION_SENTENCES.planHolds(
    given.subject,
    plan.label,
    may ? said : null,
    fails,
  );
  return may ? tells(sentence, plan.entityId, said.length) : hidden(sentence);
}

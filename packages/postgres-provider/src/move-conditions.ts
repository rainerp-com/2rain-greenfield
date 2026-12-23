/**
 * BOOKING-EDGES-1 (N8): decides what the owner wants looked at before a move
 * (`move-condition.ts`): the state of the record this one links to, and
 * whether this record is booked. The state writer asks under the record's row
 * lock and refuses; the confirmation asks the same question to warn.
 */
import type { PoolClient } from 'pg';

import { unitNow } from './record-holds.js';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
  type WaitingBooking,
} from '../../canonical-model/src/move-condition.js';

/** One live booking of a record as the thing booked (migration 0260). */
export interface BookedBy {
  readonly entityId: string;
  readonly recordId: string;
  readonly state: 'hold' | 'confirmed' | 'inUse';
  /** The hours as entered, in the business calendar. */
  readonly start: string;
  readonly end: string;
  /** The same hours as instants. */
  readonly from: string;
  readonly until: string;
}
export async function bookingsOfRecord(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  recordId: string,
  principalId: string,
  company: string | null,
  /** A page's own snapshot (0260); a writer or a review reads what is
   * committed now. */
  page = false,
): Promise<readonly BookedBy[]> {
  const { rows } = await client.query<{ blocked: { booked: BookedBy[] } }>(
    'SELECT north_star_internal.booking_move_open($1,$2,$3,$4,$5,$6,$7,$8,$9) AS blocked',
    [
      releaseId,
      entityId,
      recordId,
      // No move is asked about: these name none, so nothing owned is due.
      page ? '' : 'northstar.none:field.none',
      'northstar.none:state.none',
      false,
      principalId,
      company,
      '{}',
    ],
  );
  return rows[0]!.blocked.booked;
}

type Storage = {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns: readonly {
      readonly canonicalFieldId?: string | null;
      readonly physicalName: string;
    }[];
    readonly legalEntity?: { readonly column: string } | undefined;
    readonly recordIdentity: { readonly column: string };
    readonly archive: { readonly archivedAtColumn: string };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly sourceEntityId: string;
    readonly targetEntityId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
};
const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('move condition storage name is not an identifier');
  return `"${name}"`;
};

/** How the caller names records: under the person's own reads. */
export interface ConditionNames {
  readonly type: (entityId: string) => string;
  /** A record's title where the person may read it, else null. */
  readonly title: (
    entityId: string,
    recordId: string,
  ) => Promise<string | null>;
  readonly state: (entityId: string, stateId: string) => string;
}

/** The facts, in words, of the conditions this record does not meet now. */
export async function unmetConditions(
  client: PoolClient,
  storage: Storage,
  given: {
    readonly releaseId: string;
    readonly principalId: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string | null;
    readonly subject: string;
  },
  conditions: readonly CompiledMoveCondition[],
  names: ConditionNames,
): Promise<readonly string[]> {
  const facts: string[] = [];
  for (const condition of conditions) {
    if (condition.kind === 'notBooked') {
      const booked = await bookingsOfRecord(
        client,
        given.releaseId,
        given.entityId,
        given.recordId,
        given.principalId,
        given.company,
      );
      if (!booked.length) continue;
      const waiting: WaitingBooking[] = [];
      for (const one of booked) {
        const title = await names.title(one.entityId, one.recordId);
        waiting.push({
          by: title ? `${names.type(one.entityId)} ${title}` : null,
          state: one.state,
          start: one.start.replace('T', ' ').slice(0, 16),
          end: one.end.replace('T', ' ').slice(0, 16),
        });
      }
      facts.push(MOVE_CONDITION_SENTENCES.booked(given.subject, waiting));
      continue;
    }
    const source = storage.entities.find((e) => e.entityId === given.entityId);
    const link = storage.relations.find(
      (r) =>
        r.relationId === condition.relationId &&
        r.sourceEntityId === given.entityId &&
        r.targetEntityId === condition.targetEntityId,
    );
    const target = storage.entities.find(
      (e) => e.entityId === condition.targetEntityId,
    );
    const state = target?.columns.find(
      (c) => c.canonicalFieldId === condition.targetStateFieldId,
    );
    if (!source || !link || !target || !state)
      throw new Error(`move condition ${condition.relationId} has no storage`);
    // Both records belong to one company. A link to a record that is gone,
    // archived or another company's is not met, and names nothing.
    const read = async (now: string | null) =>
      (
        await client.query<{ linked: string | null; state: string | null }>(
          `SELECT coalesce($2::uuid, s.${q(link.relationColumn.physicalName)})::text AS linked,
              t.${q(state.physicalName)}::text AS state
         FROM north_star_module.${q(source.physicalTableName)} s
         LEFT JOIN north_star_module.${q(target.physicalTableName)} t
           ON t.tenant_id = s.tenant_id AND t.environment_id = s.environment_id
          AND t.${q(target.recordIdentity.column)} = coalesce($2::uuid, s.${q(link.relationColumn.physicalName)})
          AND t.${q(target.archive.archivedAtColumn)} IS NULL
          AND t.${q(target.legalEntity!.column)} = s.${q(source.legalEntity!.column)}
        WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
          AND s.environment_id = north_star_internal.trusted_environment_id()
          AND s.${q(source.recordIdentity.column)} = $1`,
          [given.recordId, now],
        )
      ).rows[0];
    let row = await read(null);
    if (row?.linked === null) continue;
    // Once its booking exchanged the linked record, the one it has now counts.
    const now = row?.linked
      ? await unitNow(
          client,
          given.releaseId,
          given,
          condition.relationId,
          condition.targetEntityId,
          row.linked,
          false,
        )
      : null;
    if (now && now !== row?.linked) row = await read(now);
    if (row?.state && condition.stateIds.includes(row.state)) continue;
    facts.push(
      MOVE_CONDITION_SENTENCES.linked(
        names.type(condition.targetEntityId),
        row?.state && row.linked
          ? await names.title(condition.targetEntityId, row.linked)
          : null,
        row?.state ? names.state(condition.targetEntityId, row.state) : null,
        condition.stateIds.map((id) =>
          names.state(condition.targetEntityId, id),
        ),
      ),
    );
  }
  return facts;
}

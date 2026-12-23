/**
 * SERVICE-DUE-1: the stored readings of a meter, and the check on a write.
 *
 * A reading is a record of a declared type that carries a number, its day and
 * a link to the record with the meter. Readings are put in one order wherever
 * they are read: by day; within a day the ordinary ones first, then the first
 * reading of a new meter, then one stored lower with a reason; then by value.
 * (Records hold no time of day, and within a day a meter rises.)
 *
 * The check runs inside the shared record writer, in the write's own
 * transaction, so a page, an import, a button, the assistant and a linked step
 * all meet it: a reading lower than the one before it is refused unless it
 * says why or says the meter is new. Two people who write readings of one
 * meter at one time wait for each other on one key.
 */
import type { PoolClient } from 'pg';

import {
  dueAgainOf,
  sameMeter,
  type BoundMeterReading,
} from '../../canonical-model/src/due-again.js';
import type {
  StorageEntityTarget,
  StorageTargetPayloadV1,
} from '../../compiler/src/storage.js';

export const METER_READING_REFUSED = 'MODULE_METER_READING_REFUSED';

const quoted = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`meter storage identifier is invalid: ${identifier}`);
  return `"${identifier}"`;
};

/** Physical names of one company-owned type, from the pinned storage. */
export function dueStorage(storage: StorageTargetPayloadV1, entityId: string) {
  const entity: StorageEntityTarget | undefined = storage.entities.find(
    (e) => e.entityId === entityId,
  );
  if (!entity?.legalEntity)
    throw new Error(`due storage is missing ${entityId}`);
  const column = (id: string) => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
      entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
      storage.relations.find(
        (r) => r.relationId === id && r.sourceEntityId === entityId,
      )?.relationColumn.physicalName;
    if (!name) throw new Error(`due storage is missing ${id}`);
    return quoted(name);
  };
  const id = quoted(entity.recordIdentity.column);
  const archived = quoted(entity.archive.archivedAtColumn);
  return {
    table: `north_star_module.${quoted(entity.physicalTableName)}`,
    column,
    id,
    archived,
    /** Live rows of one company; `$1` is the company in every read here. */
    live: (alias: string) =>
      `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
       AND ${alias}.environment_id = north_star_internal.trusted_environment_id()
       AND ${alias}.legal_entity_id = $1::uuid AND ${alias}.${archived} IS NULL`,
  };
}

/** The declared sources of one meter of one record type. */
export const sourcesOf = (
  readings: readonly BoundMeterReading[],
  ownerEntityId: string,
  meter: string,
) =>
  readings.filter(
    (r) => r.ownerEntityId === ownerEntityId && sameMeter(r.meter, meter),
  );

/** The one order of the readings of a meter. */
export const READING_ORDER = 'day, fresh, reasoned, value, record_id';

/** Every live reading of a meter, one row each; `where` narrows by owner. */
export function readingRows(
  storage: StorageTargetPayloadV1,
  sources: readonly BoundMeterReading[],
  where: (ownerColumn: string) => string = () => 'true',
): string {
  return sources
    .map((source) => {
      const at = dueStorage(storage, source.entityId);
      const owner = 'r.' + at.column(source.relationId);
      return `SELECT '${source.entityId}'::text AS entity_id, ${owner} AS owner_id, r.${at.id} AS record_id,
           r.${at.column(source.dayFieldId)}::date AS day,
           r.${at.column(source.readingFieldId)}::numeric AS value,
           ${source.newMeterFieldId === undefined ? 'false' : `COALESCE(r.${at.column(source.newMeterFieldId)}, false)`} AS fresh,
           (COALESCE(btrim(r.${at.column(source.reasonFieldId)}), '') <> '') AS reasoned
         FROM ${at.table} r
        WHERE ${at.live('r')} AND ${owner} IS NOT NULL
          AND r.${at.column(source.dayFieldId)} IS NOT NULL
          AND r.${at.column(source.readingFieldId)} IS NOT NULL
          AND ${where(owner)}`;
    })
    .join('\n UNION ALL ');
}

interface Reading {
  readonly entityId: string;
  readonly recordId: string;
  readonly day: string;
  readonly value: string;
  readonly fresh: boolean;
  readonly reasoned: boolean;
}

export interface MeterWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
  readonly relations: Readonly<Record<string, unknown>>;
  readonly linkSet?:
    { readonly relationId: string; readonly target: string | null } | undefined;
  readonly company: () => Promise<string | null>;
}

/**
 * Refuses a write that would let a meter go backwards without a word. Only a
 * write that touches the reading itself is checked: changing another field of
 * an old record never brings up an old reading.
 */
export async function requireMeterReading(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  write: MeterWrite,
  refuse: (message: string) => Error,
): Promise<void> {
  const { readings } = dueAgainOf(surfacePayload);
  const own = readings.filter((r) => r.entityId === write.entityId);
  if (own.length === 0) return;
  const { effectKind } = write;
  const creating = effectKind === 'createRecordEffect';
  const archiving = effectKind === 'archiveRecordEffect';
  const restoring = effectKind === 'restoreRecordEffect';
  for (const source of own) {
    const touched = [
      source.dayFieldId,
      source.readingFieldId,
      source.reasonFieldId,
      ...(source.newMeterFieldId === undefined ? [] : [source.newMeterFieldId]),
    ];
    if (
      !creating &&
      !archiving &&
      !restoring &&
      !touched.some((id) => Object.hasOwn(write.patch, id)) &&
      !Object.hasOwn(write.relations, source.relationId) &&
      write.linkSet?.relationId !== source.relationId
    )
      continue;
    const company = await write.company();
    if (company === null)
      throw new Error('meter check could not resolve the write company');
    const at = dueStorage(storage, source.entityId);
    const stored = creating
      ? undefined
      : (
          await client.query<{
            owner: string | null;
            day: string | null;
            value: string | null;
            fresh: boolean | null;
            reason: string | null;
          }>(
            `SELECT r.${at.column(source.relationId)}::text AS owner,
                    to_char(r.${at.column(source.dayFieldId)}, 'YYYY-MM-DD') AS day,
                    r.${at.column(source.readingFieldId)}::text AS value,
                    ${source.newMeterFieldId === undefined ? 'false' : `r.${at.column(source.newMeterFieldId)}`} AS fresh,
                    r.${at.column(source.reasonFieldId)} AS reason
               FROM ${at.table} r
              WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
                AND r.environment_id = north_star_internal.trusted_environment_id()
                AND r.legal_entity_id = $1::uuid AND r.${at.id} = $2::uuid`,
            [company, write.recordId],
          )
        ).rows[0];
    const after = (fieldId: string | undefined, before: unknown) =>
      fieldId !== undefined && Object.hasOwn(write.patch, fieldId)
        ? write.patch[fieldId]
        : before;
    const text = (value: unknown) =>
      value === null || value === undefined || value === ''
        ? null
        : String(value as string | number | boolean);
    const shape = (
      owner: string | null,
      day: string | null,
      value: string | null,
      fresh: unknown,
      reason: unknown,
    ) => ({
      owner,
      day,
      value,
      fresh: fresh === true || fresh === 'true',
      reasoned: (text(reason) ?? '').trim() !== '',
    });
    const old =
      stored && !restoring
        ? shape(
            stored.owner,
            stored.day,
            stored.value,
            stored.fresh,
            stored.reason,
          )
        : null;
    const next = archiving
      ? null
      : shape(
          write.linkSet?.relationId === source.relationId
            ? write.linkSet.target
            : text(write.relations[source.relationId] ?? stored?.owner),
          text(after(source.dayFieldId, stored?.day)),
          text(after(source.readingFieldId, stored?.value)),
          after(source.newMeterFieldId, stored?.fresh),
          after(source.reasonFieldId, stored?.reason),
        );
    if (next?.value != null && next.owner !== null) {
      if (next.day === null)
        throw refuse(
          `Fill in ${source.dayLabel}: ${source.readingLabel} counts from its day.`,
        );
      const late = await client.query<{ late: boolean }>(
        // The latest day it can be anywhere; the company's own day decides
        // when a reading starts to count.
        `SELECT $1::date > ((transaction_timestamp() AT TIME ZONE 'UTC') + interval '14 hours')::date AS late`,
        [next.day],
      );
      if (late.rows[0]?.late !== false)
        throw refuse(
          `${source.dayLabel} is in the future. A reading is of today or an earlier day.`,
        );
    }
    const meters = [
      ...new Set([old?.owner, next?.owner].filter((x) => x != null)),
    ].sort();
    for (const owner of meters)
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended(
           'northstar.meter:' || north_star_internal.trusted_tenant_id()::text
           || '|' || north_star_internal.trusted_environment_id()::text
           || '|' || $1::text || '|' || $2::text || '|' || $3::text, 0))`,
        [company, owner, source.meter.trim().toLowerCase()],
      );
    const rows = readingRows(
      storage,
      sourcesOf(readings, source.ownerEntityId, source.meter),
      (owner) => `${owner} = $2::uuid`,
    );
    /** The reading before the end of a day and the first one after that day. */
    const around = async (owner: string, day: string) =>
      (
        await client.query<Reading>(
          `WITH readings AS (SELECT * FROM (${rows}) all_readings WHERE record_id <> $3::uuid)
           SELECT entity_id AS "entityId", record_id::text AS "recordId", to_char(day, 'YYYY-MM-DD') AS day,
                  value::text AS value, fresh, reasoned
             FROM ((SELECT * FROM readings WHERE day <= $4::date
                     ORDER BY day DESC, fresh DESC, reasoned DESC, value DESC, record_id DESC LIMIT 1)
                   UNION ALL
                   (SELECT * FROM readings WHERE day > $4::date
                     ORDER BY ${READING_ORDER} LIMIT 1)) near
            ORDER BY day, fresh, reasoned, value, record_id`,
          [company, owner, write.recordId, day],
        )
      ).rows;
    const lower = async (a: string, b: string) =>
      (
        await client.query<{ lower: boolean }>(
          'SELECT $1::numeric < $2::numeric AS lower',
          [a, b],
        )
      ).rows[0]?.lower === true;
    // The figure is named only when it stands on a record of the type being
    // written: a reading of another type may be one this person may not read.
    const named = (r: Reading) =>
      r.entityId === write.entityId ? `: ${plain(r.value)} on ${r.day}` : '';
    const wayOut = `Say why in ${source.reasonLabel}${source.newMeterLabel === undefined ? '' : `, or say with ${source.newMeterLabel} that the meter is new`}.`;
    // Where the reading is put: not below the one before it, and the one
    // after it not below this one, unless a reason or a new meter says so.
    if (next?.value != null && next.owner !== null && next.day !== null) {
      const near = await around(next.owner, next.day);
      const before = near.filter((r) => r.day <= next.day!).at(-1);
      const later = near.find((r) => r.day > next.day!);
      const explained = next.fresh || next.reasoned;
      if (before && !explained && (await lower(next.value, before.value)))
        throw refuse(
          `The last reading of ${source.meter} is higher than this one${named(before)}. ${wayOut}`,
        );
      if (
        later &&
        !later.fresh &&
        !later.reasoned &&
        !explained &&
        (await lower(later.value, next.value))
      )
        throw refuse(
          `A later reading of ${source.meter} is lower than this one${named(later)}. ${wayOut}`,
        );
    }
    // Where it was taken from: the two that become neighbours. Its own new
    // place was just checked, so it stands between them if it still does.
    if (old?.value != null && old.owner !== null && old.day !== null) {
      const near = await around(old.owner, old.day);
      const before = near.filter((r) => r.day <= old.day!).at(-1);
      const later = near.find((r) => r.day > old.day!);
      const between =
        next?.value != null &&
        next.owner === old.owner &&
        next.day !== null &&
        before !== undefined &&
        later !== undefined &&
        next.day >= before.day &&
        next.day < later.day;
      if (
        before &&
        later &&
        !between &&
        !later.fresh &&
        !later.reasoned &&
        (await lower(later.value, before.value))
      )
        throw refuse(
          `Without this reading ${source.meter} would go down without a word: the reading after it is lower than the one before it. Give the later reading its reason first.`,
        );
    }
  }
}

/** 620.0000 as 620; the digits are never rounded. */
export const plain = (value: string) =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;

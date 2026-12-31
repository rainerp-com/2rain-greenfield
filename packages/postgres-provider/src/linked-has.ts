/**
 * OUTSIDE-1-A3: is there at least one record of a type that names what this
 * record links to, or the record itself, in one of these stages and valid long
 * enough? One function answers it (`linkedHasNow`): to an action that needs one
 * and to "asked only when ...". Same linked record, same company, stage, day and
 * not archived are asked in one statement.
 *
 * An action that goes by the answer holds the record it found (FOR SHARE), so
 * that nobody takes it back before the action is done. It never waits: a step of
 * that record's own action may hold it and wait for this one. One that somebody
 * else is changing at this moment is passed over; is it the only one, nobody can
 * tell, and the person tries again.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  linkedHasPhrase,
  type CompiledLinkedHas,
} from '../../canonical-model/src/linked-has-schema.js';
import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
} from '../../canonical-model/src/move-condition.js';
import { companyDays, type CompanyDay } from './condition-sql.js';
import { calendarOfMoment } from './day-spans.js';
import { storedConditionColumn } from './list-condition-sql.js';
import {
  busy,
  hidden,
  holdsStill,
  q,
  tells,
  type Asked,
  type FactAnswer,
} from './record-facts.js';
import { unitNow } from './record-holds.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
export interface NamedRecord {
  readonly releaseId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly company: string | null;
}
export type LinkedHasNow =
  /** `held`: one is there, and it is held still where that was asked. */
  | { readonly is: 'there' }
  /** Nothing that counts names it; `named`: the ID it was looked for by. */
  | { readonly is: 'none'; readonly named: string }
  /** The link is empty, or leads to a record that is archived or away. */
  | { readonly is: 'noLink' }
  | { readonly is: 'gone' }
  /** The record's own day is empty: nobody can tell what is long enough. */
  | { readonly is: 'noDay' }
  /** Only one that somebody else is changing at this moment. */
  | { readonly is: 'busy' };

const HERE = (of: string) =>
  `${of}.tenant_id = north_star_internal.trusted_tenant_id()
          AND ${of}.environment_id = north_star_internal.trusted_environment_id()`;
const entityOf = (storage: StorageTargetPayloadV1, entityId: string) => {
  const found = storage.entities.find((one) => one.entityId === entityId);
  if (!found)
    throw new Error(`${entityId}, which a rule asks for, is not kept`);
  return found;
};
const linkOf = (
  storage: StorageTargetPayloadV1,
  relationId: string,
  from: string,
) => {
  const found = storage.relations.find(
    (one) => one.relationId === relationId && one.sourceEntityId === from,
  );
  if (!found)
    throw new Error(`${relationId}, which a rule asks by, is not kept`);
  return q(found.relationColumn.physicalName);
};
/** Whether a field of a row keeps a moment, not a day. */
function isMoment(entity: StorageEntity, fieldId: string): boolean {
  const stored = entity.columns.find((c) => c.canonicalFieldId === fieldId);
  return (
    stored !== undefined &&
    storedConditionColumn(entity, stored, q).as === 'moment'
  );
}
/** That moment itself. */
function momentOf(entity: StorageEntity, of: string, fieldId: string): string {
  const stored = entity.columns.find((c) => c.canonicalFieldId === fieldId)!;
  return storedConditionColumn(entity, stored, (name) => `${of}.${q(name)}`)
    .sql;
}
/** A date of a row, or the company's day a moment falls on. */
function dayOf(
  entity: StorageEntity,
  of: string,
  fieldId: string,
  bind: (value: unknown) => string,
  day: CompanyDay | undefined,
): string {
  const stored = entity.columns.find((c) => c.canonicalFieldId === fieldId);
  if (!stored) throw new Error(`${fieldId}, which a rule asks by, is not kept`);
  const { sql, as } = storedConditionColumn(
    entity,
    stored,
    (name) => `${of}.${q(name)}`,
  );
  if (as === 'day') return sql;
  if (as !== 'moment' || !day)
    throw new Error(`${fieldId}, which a rule asks by, is no day`);
  // CALENDAR-SET-1: by the calendar of that moment.
  const its = calendarOfMoment(
    sql,
    day.spans,
    `${bind(day.zone)}::text`,
    `${bind(day.boundary)}::time`,
  );
  return `(${sql} AT TIME ZONE ${its.zone} - ${its.boundary})::date`;
}
const binder = (values: unknown[]) => (value: unknown) =>
  `$${String(values.push(value))}`;

export async function linkedHasNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  record: NamedRecord,
  asked: CompiledLinkedHas,
  /** The caller acts by the answer. */
  holds: boolean,
  known?: CompanyDay,
): Promise<LinkedHasNow> {
  const { company, entityId, recordId } = record;
  if (company === null)
    throw new Error('what names a record is asked within one company');
  const { through, until } = asked;
  const own = entityOf(storage, entityId);
  const source = entityOf(storage, asked.sourceEntityId);
  const target = through && entityOf(storage, through.entityId);
  // Two moments are compared as moments; a day and a moment by the company's day.
  const exact =
    until !== undefined &&
    isMoment(own, until.own.fieldId) &&
    isMoment(source, until.theirs.fieldId);
  const day =
    known ??
    (until && !exact ? (await companyDays(client, [company]))[0] : undefined);
  const read = async (now: string | null) => {
    const values: unknown[] = [recordId, now, company];
    const link = through
      ? `coalesce($2::uuid, s.${linkOf(storage, through.relationId, entityId)})`
      : `coalesce($2::uuid, s.${q(own.recordIdentity.column)})`;
    const { rows } = await client.query<{
      named: string | null;
      there: boolean;
      day: string | null;
    }>(
      `SELECT ${link}::text AS named,
              ${target ? `t.${q(target.recordIdentity.column)} IS NOT NULL` : 'true'} AS there,
              ${!until ? 'NULL::text' : exact ? `(${momentOf(own, 's', until.own.fieldId)})::text` : `to_char(${dayOf(own, 's', until.own.fieldId, binder(values), day)}, 'YYYY-MM-DD')`} AS day
         FROM north_star_module.${q(own.physicalTableName)} s
         ${
           target
             ? `LEFT JOIN north_star_module.${q(target.physicalTableName)} t
           ON ${HERE('t')}
          AND t.${q(target.recordIdentity.column)} = ${link}
          AND t.${q(target.archive.archivedAtColumn)} IS NULL
          ${target.legalEntity ? `AND t.${q(target.legalEntity.column)} = $3::uuid` : ''}`
             : ''
         }
        WHERE ${HERE('s')} AND s.${q(own.recordIdentity.column)} = $1
          AND $3::uuid IS NOT NULL`,
      values,
    );
    if (!rows[0]) throw new Error('a rule on a record that is not there');
    return rows[0];
  };
  let row = await read(null);
  if (row.named === null) return { is: 'noLink' };
  if (through) {
    // Once its booking exchanged the linked record, the one it has now counts.
    const now = await unitNow(
      client,
      record.releaseId,
      record,
      through.relationId,
      through.entityId,
      row.named,
      false,
    );
    if (now && now !== row.named) row = await read(now);
  }
  if (!row.there) return { is: 'gone' };
  if (until && row.day === null) return { is: 'noDay' };
  const named = row.named!;
  const find = async (lock: '' | 'FOR SHARE OF p SKIP LOCKED') => {
    const values: unknown[] = [];
    const bind = binder(values);
    const state = source.columns.find(
      (c) => c.canonicalFieldId === asked.sourceStateFieldId,
    );
    if (!state || !source.legalEntity)
      throw new Error(`${asked.sourceEntityId} has no stage or no company`);
    const { rows } = await client.query(
      `SELECT 1
         FROM north_star_module.${q(source.physicalTableName)} p
        WHERE ${HERE('p')}
          AND p.${linkOf(storage, asked.relationId, asked.sourceEntityId)} = ${bind(named)}::uuid
          AND p.${q(source.legalEntity.column)} = ${bind(company)}::uuid
          AND p.${q(source.archive.archivedAtColumn)} IS NULL
          AND p.${q(state.physicalName)}::text = ANY(${bind(asked.stateIds)}::text[])
          ${!until ? '' : exact ? `AND ${momentOf(source, 'p', until.theirs.fieldId)} >= ${bind(row.day)}::timestamptz` : `AND ${dayOf(source, 'p', until.theirs.fieldId, bind, day)} >= ${bind(row.day)}::date`}
          ${source.entityId === entityId ? `AND p.${q(source.recordIdentity.column)} <> ${bind(recordId)}::uuid` : ''}
        LIMIT 1
        ${lock}`,
      values,
    );
    return rows.length > 0;
  };
  if (!holds) return (await find('')) ? { is: 'there' } : { is: 'none', named };
  if (await find('FOR SHARE OF p SKIP LOCKED')) return { is: 'there' };
  return (await find('')) ? { is: 'busy' } : { is: 'none', named };
}

type Condition = Extract<CompiledMoveCondition, { kind: 'linkedHas' }>;
const SENTENCES = {
  none: (subject: string, phrase: string) =>
    `${subject} needs a ${phrase}. There is none.`,
  noLink: (subject: string, link: string, phrase: string) =>
    `${subject} needs a ${phrase}, and “${link}” on it is empty.`,
  noDay: (subject: string, own: string, phrase: string) =>
    `${subject} needs a ${phrase}. “${own}” on it is empty, so nobody can tell. Fill it in first.`,
};

/** Those that name it and do not count, for a person who may read them. */
async function besides(
  { client, storage, given, condition, names }: Asked<Condition>,
  named: string,
) {
  const kept = storage as StorageTargetPayloadV1;
  const source = entityOf(kept, condition.sourceEntityId);
  const state = source.columns.find(
    (c) => c.canonicalFieldId === condition.sourceStateFieldId,
  )!;
  const { rows } = await client.query<{ id: string; state: string }>(
    `SELECT p.${q(source.recordIdentity.column)}::text AS id,
            p.${q(state.physicalName)}::text AS state
       FROM north_star_module.${q(source.physicalTableName)} p
      WHERE ${HERE('p')}
        AND p.${linkOf(kept, condition.relationId, condition.sourceEntityId)} = $1::uuid
        AND p.${q(source.legalEntity!.column)} = $2::uuid
        AND p.${q(source.archive.archivedAtColumn)} IS NULL
        AND p.${q(source.recordIdentity.column)} <> $3::uuid
      ORDER BY p.${q(state.physicalName)}::text = ANY($4::text[]) DESC,
               p.${q(source.recordIdentity.column)}
      LIMIT 20`,
    [named, given.company, given.recordId, condition.stateIds],
  );
  const of = condition.sourceEntityId;
  const told = await names.told(
    rows.map(({ id }) => ({ entityId: of, recordId: id })),
  );
  return rows.flatMap(({ id, state: stateId }) => {
    const may = told(of, id);
    return may?.title ? [{ recordId: id, title: may.title, stateId }] : [];
  });
}

/** What an action that needs such a record is told; null when it is there. */
export async function linkedHasFact(
  asked: Asked<Condition>,
): Promise<FactAnswer | null> {
  const { client, storage, given, condition, names } = asked;
  const now = await linkedHasNow(
    client,
    storage as StorageTargetPayloadV1,
    given,
    condition,
    holdsStill(asked),
  );
  if (now.is === 'there') return null;
  if (now.is === 'busy') throw busy(given.subject);
  const { through, until, sourceEntityId } = condition;
  const stage = (id: string) => names.state(sourceEntityId, id);
  const phrase = linkedHasPhrase({
    label: condition.label,
    through: through?.words,
    states: condition.stateIds.map(stage),
    until: until && [until.theirs.label, until.own.label],
  });
  if (now.is === 'gone')
    return hidden(MOVE_CONDITION_SENTENCES.linkedGone(through!.words, null));
  if (now.is === 'noLink')
    return tells(
      SENTENCES.noLink(given.subject, through!.words, phrase),
      sourceEntityId,
    );
  if (now.is === 'noDay')
    return tells(
      SENTENCES.noDay(given.subject, until!.own.label, phrase),
      sourceEntityId,
    );
  const missing = SENTENCES.none(given.subject, phrase);
  const seen = (await besides(asked, now.named)).slice(0, 3);
  // Who may read none of them is told what is asked, and nothing of what is there.
  if (!seen.length) return hidden(missing);
  // Without a date nothing but the stage counts: this one came into it since.
  if (!until && seen.some((one) => condition.stateIds.includes(one.stateId)))
    throw busy(given.subject);
  return tells(
    `${missing} ${seen
      .map(
        ({ title, stateId }) =>
          `${condition.label} ${title} is ${stage(stateId)}${condition.stateIds.includes(stateId) ? `, but “${until!.theirs.label}” there is earlier or empty` : ''}.`,
      )
      .join(' ')}`,
    sourceEntityId,
    null,
    seen,
  );
}

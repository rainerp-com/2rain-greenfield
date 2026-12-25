/**
 * SERVICE-DUE-1 with MERGE-RECORDS-1: a merge writes no other record, so the
 * readings, finished follow-ups and first figures of the duplicate stay with
 * it. Where they are newer than what the record that stays has, that one would
 * lose their use and read as not due, or due too late: the merge is refused,
 * and names what would be left behind. Once the work was done again on the one
 * that stays (or, for a meter nothing is due by, its reading was entered
 * there), what is left behind no longer counts, and the merge goes on.
 */
import type { PoolClient } from 'pg';

import {
  dueAgainOf,
  nameKey,
  type BoundDueRule,
} from '../../canonical-model/src/due-again.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { dueStorage, readingRows, sourcesOf } from './meter-readings.js';
import type { OpenReference } from './record-merge-references.js';

interface Newest {
  readonly entity_id: string;
  readonly record_id: string;
}

/** The first "last done" of the records of a rule, as day and figure. */
const firstRows = (
  storage: StorageTargetPayloadV1,
  rule: BoundDueRule,
  owner: 'due' | 'about',
): string | null => {
  const { start } = rule;
  if (!start || (owner === 'about' && !rule.aboutRelationId)) return null;
  const due = dueStorage(storage, rule.entityId);
  const figure = start.readingFieldId;
  return `SELECT ${owner === 'about' ? `d.${due.column(rule.aboutRelationId!)}` : `d.${due.id}`} AS owner_id, d.${due.id} AS due_id,
      '${rule.entityId}'::text AS entity_id, d.${due.id} AS record_id, d.${due.column(start.dayFieldId)}::date AS day,
      ${figure === undefined ? 'NULL::numeric' : `d.${due.column(figure)}::numeric`} AS value
    FROM ${due.table} d WHERE ${due.live('d')} AND d.${due.column(start.dayFieldId)} IS NOT NULL`;
};

/** The finished follow-ups of a rule, by the record that was due. */
const finishedRows = (
  storage: StorageTargetPayloadV1,
  rule: BoundDueRule,
  bind: (value: unknown) => string,
): string => {
  const job = dueStorage(storage, rule.followUp.entityId);
  return `SELECT f.${job.column(rule.done.relationId)} AS due_id, '${rule.followUp.entityId}'::text AS entity_id,
      f.${job.id} AS record_id, f.${job.column(rule.done.dayFieldId)}::date AS day, NULL::numeric AS value
    FROM ${job.table} f WHERE ${job.live('f')} AND f.${job.column(rule.done.relationId)} IS NOT NULL
      AND f.${job.column(rule.followUp.stateFieldId)} = ANY(${bind(rule.done.stateIds)}::text[])`;
};

/**
 * What is newest on the duplicate, and whether something on the one that
 * stays is as new: `theirs` against each record `ours` groups by. A day
 * without a date counts as the newest there is.
 */
const compare = (theirs: string, ours: string) => `
  WITH theirs AS MATERIALIZED (${theirs}), ours AS MATERIALIZED (${ours}),
    last AS (SELECT * FROM theirs ORDER BY day DESC NULLS FIRST, value DESC NULLS LAST, record_id LIMIT 1),
    base AS (SELECT DISTINCT ON (due_id) * FROM ours ORDER BY due_id, day DESC NULLS LAST, value DESC NULLS LAST)
  SELECT l.entity_id, l.record_id::text AS record_id FROM last l
   WHERE EXISTS (SELECT 1 FROM base b
      WHERE (b.day > l.day OR (b.day = l.day AND (l.value IS NULL OR b.value >= l.value))) IS NOT TRUE)`;

export async function dueLeftBehind(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  entityId: string,
  duplicateId: string,
  keepId: string,
  company: string | null,
): Promise<readonly OpenReference[]> {
  const { readings, rules } = dueAgainOf(surfacePayload);
  if (company === null) return [];
  const found: OpenReference[] = [];
  const ask = async (
    name: string,
    build: (bind: (value: unknown) => string) => readonly [string, string],
  ) => {
    const values: unknown[] = [company, duplicateId, keepId];
    const [theirs, ours] = build((value) => '$' + String(values.push(value)));
    const { rows } = await client.query<Newest>(compare(theirs, ours), values);
    for (const row of rows)
      found.push({
        entityId: row.entity_id,
        recordId: row.record_id,
        company,
        why: [{ kind: 'due', say: name }],
      });
  };
  const all = (parts: readonly (string | null)[]) =>
    parts.filter((part) => part !== null).join(' UNION ALL ');
  const COLUMNS = 'entity_id, record_id, day, value';
  const readingsOf = (meter: string, id: string) =>
    `SELECT ${COLUMNS} FROM (${readingRows(storage, sourcesOf(readings, entityId, meter), (owner) => `${owner} = ${id}`)}) r`;

  for (const rule of rules) {
    const own = rule.entityId === entityId;
    if (!own && rule.about?.entityId !== entityId) continue;
    const column = own ? 'due' : 'about';
    // The meter is the duplicate's own unless the rule reads a third record's.
    const metered = rule.use && (!own || !rule.about);
    await ask(rule.label, (bind) => {
      const done = finishedRows(storage, rule, bind);
      const first = firstRows(storage, rule, column);
      const due = dueStorage(storage, rule.entityId);
      const belongs = (id: string) =>
        own
          ? `SELECT ${id} AS due_id`
          : `SELECT d.${due.id} AS due_id FROM ${due.table} d WHERE ${due.live('d')} AND d.${due.column(rule.aboutRelationId!)} = ${id}`;
      const last = (id: string) =>
        all([
          `SELECT f.due_id, ${COLUMNS} FROM (${done}) f WHERE f.due_id IN (${belongs(id)})`,
          first &&
            `SELECT due_id, ${COLUMNS} FROM (${first}) s WHERE owner_id = ${id}`,
        ]);
      return [
        all([
          `SELECT ${COLUMNS} FROM (${last('$2::uuid')}) theirs_done`,
          metered ? readingsOf(rule.use!.meter, '$2::uuid') : null,
        ]),
        // Each record that is due about the one that stays has its own last
        // done; its figure is the highest reading of that day.
        `SELECT b.due_id, l.day, ${metered ? `GREATEST(l.value, (SELECT max(r.value) FROM (${readingsOf(rule.use!.meter, '$3::uuid')}) r WHERE r.day = l.day))` : 'l.value'} AS value
           FROM (${belongs('$3::uuid')}) b LEFT JOIN (${last('$3::uuid')}) l ON l.due_id = b.due_id`,
      ];
    });
  }
  // The meter itself, for whatever counts on it later.
  const meters = new Map(
    readings
      .filter((r) => r.ownerEntityId === entityId)
      .map((r) => [nameKey(r.meter), r.meter]),
  );
  for (const meter of meters.values())
    await ask(meter, () => {
      const starts = rules
        .filter(
          (rule) =>
            rule.use &&
            nameKey(rule.use.meter) === nameKey(meter) &&
            rule.start?.readingFieldId !== undefined &&
            (rule.about?.entityId ?? rule.entityId) === entityId,
        )
        .map((rule) => firstRows(storage, rule, rule.about ? 'about' : 'due'));
      const of = (id: string) =>
        all([
          readingsOf(meter, id),
          ...starts.map(
            (start) =>
              start &&
              `SELECT ${COLUMNS} FROM (${start}) s WHERE owner_id = ${id} AND value IS NOT NULL`,
          ),
        ]);
      return [
        of('$2::uuid'),
        `SELECT one.due_id, l.day, l.value FROM (SELECT $3::uuid AS due_id) one LEFT JOIN (${of('$3::uuid')}) l ON true`,
      ];
    });
  return found;
}

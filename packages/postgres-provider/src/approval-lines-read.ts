/**
 * BILL-CONTROL-1: the lines of a record that are over a limit now, from stored
 * rows, in the caller's transaction. The caller holds the record's row lock,
 * which every writer of its lines takes too. Nobody's right to read is asked
 * here: the figures decide who must approve; who is shown them is asked by the
 * caller (`CompiledApprovalLines.reads`).
 *
 * Where lines count together, records that name the same other record take
 * turns: one advisory lock for each of those, in one order, right after the
 * record's own lock and before any other. So of two that together are more than
 * the whole, the second one counts the first. Nothing else takes these locks.
 */
import type { PoolClient, QueryResultRow } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  limitWords,
  overLimit,
  type CompiledApprovalLines,
  type CompiledLineLimit,
  type LineCurrency,
  type LineOver,
  type LineUnit,
} from '../../canonical-model/src/approval-lines.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

interface Reader {
  readonly entity: (entityId: string) => StorageEntity;
  readonly table: (entity: StorageEntity) => string;
  readonly column: (entity: StorageEntity, fieldId: string) => string;
  readonly link: (relationId: string) => string;
}

function readerOf(storage: StorageTargetPayloadV1): Reader {
  const missing = (what: string): never => {
    throw new Error(`an approval compares ${what}, which is not stored`);
  };
  return {
    entity: (entityId) =>
      storage.entities.find((one) => one.entityId === entityId) ??
      missing(entityId),
    table: (entity) => `north_star_module.${quoted(entity.physicalTableName)}`,
    column: (entity, fieldId) =>
      quoted(
        entity.columns.find((one) => one.canonicalFieldId === fieldId)
          ?.physicalName ??
          entity.derivedStateFields?.find((one) => one.fieldId === fieldId)
            ?.physicalName ??
          missing(fieldId),
      ),
    link: (relationId) =>
      quoted(
        storage.relations.find((one) => one.relationId === relationId)
          ?.relationColumn.physicalName ?? missing(relationId),
      ),
  };
}

/** Rows of this tenant, and of the record's own company where they have one. */
const scoped = (alias: string, entity: StorageEntity, company: number) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()${
       entity.legalEntity
         ? ` AND ($${String(company)}::uuid IS NULL OR ${alias}.${quoted(entity.legalEntity.column)} = $${String(company)}::uuid)`
         : ''
     }`;

interface Found extends QueryResultRow {
  readonly line: string;
  readonly number: string | null;
  readonly title: string | null;
  readonly value: string | null;
  readonly named: string | null;
  readonly limit: string | null;
  readonly own: string | null;
  readonly theirs: string | null;
  readonly unit: string | null;
  readonly their_unit: string | null;
}

export async function readLinesOver(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  declared: CompiledApprovalLines,
  recordId: string,
  company: string | null,
  /** True where the record is about to move: wait for the turn of each. */
  hold: boolean,
): Promise<readonly LineOver[]> {
  const read = readerOf(storage);
  const lines = read.entity(declared.entityId);
  const id = (entity: StorageEntity) => quoted(entity.recordIdentity.column);
  const live = (alias: string, entity: StorageEntity) =>
    `${alias}.${quoted(entity.archive.archivedAtColumn)} IS NULL`;
  const over: LineOver[] = [];

  /** `l` -> `a` (-> `b`): the record the figure is compared with is `last`. */
  const joins = (check: CompiledLineLimit, from: string, at: number) => {
    let left = from;
    const text = check.through.map(({ relationId, entityId }, step) => {
      const alias = `${from}_${String(step)}`;
      const entity = read.entity(entityId);
      const joined = `LEFT JOIN ${read.table(entity)} ${alias} ON ${alias}.${id(entity)} = ${left}.${read.link(relationId)} AND ${scoped(alias, entity, at)}`;
      left = alias;
      return joined;
    });
    return { text: text.join('\n'), last: left };
  };
  const theirType = (check: CompiledLineLimit) =>
    read.entity(check.through.at(-1)!.entityId);

  const together = declared.checks.filter((check) => check.together);
  if (hold && together.length) {
    const keys = new Set<string>();
    for (const check of together) {
      const { text, last } = joins(check, 'l', 2);
      const { rows } = await client.query<{ named: string }>(
        `SELECT DISTINCT ${last}.${id(theirType(check))}::text AS named
           FROM ${read.table(lines)} l ${text}
          WHERE ${scoped('l', lines, 2)} AND l.${read.link(declared.relationId)} = $1
            AND ${live('l', lines)} AND ${last}.${id(theirType(check))} IS NOT NULL`,
        [recordId, company],
      );
      for (const { named } of rows) keys.add(named);
    }
    for (const key of [...keys].sort())
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended('north_star.approval_lines:'
           || north_star_internal.trusted_tenant_id() || ':'
           || north_star_internal.trusted_environment_id() || ':' || $1::text, 0))`,
        [key],
      );
  }

  const header = read.entity(
    storage.relations.find((one) => one.relationId === declared.relationId)!
      .targetEntityId,
  );
  const inCurrency = (
    currency: LineCurrency | undefined,
    alias: string,
    entity: StorageEntity,
  ): { select: string; join: string } => {
    if (!currency) return { select: 'NULL::text', join: '' };
    if ('code' in currency) return { select: `'${currency.code}'`, join: '' };
    if (!currency.via)
      return {
        select: `${alias}.${read.column(entity, currency.fieldId)}::text`,
        join: '',
      };
    const of = read.entity(
      storage.relations.find((one) => one.relationId === currency.via)!
        .targetEntityId,
    );
    const held = `${alias}_c`;
    return {
      select: `${held}.${read.column(of, currency.fieldId)}::text`,
      join: `LEFT JOIN ${read.table(of)} ${held} ON ${held}.${id(of)} = ${alias}.${read.link(currency.via)} AND ${scoped(held, of, 2)}`,
    };
  };

  const inUnit = (
    unit: LineUnit | undefined,
    alias: string,
    entity: StorageEntity,
  ) =>
    !unit
      ? 'NULL::text'
      : 'code' in unit
        ? `'${unit.code}'::text`
        : `nullif(btrim(${alias}.${read.column(entity, unit.fieldId)}::text), '')`;

  for (const check of declared.checks) {
    const { text, last } = joins(check, 'l', 2);
    const theirs = theirType(check);
    const own = inCurrency(check.currency?.own, 'l', lines);
    const other = inCurrency(check.currency?.theirs, last, theirs);
    const figure = read.column(lines, check.fieldId);
    // All lines that name the same record: this record's own, and those of
    // others that went on from where this one stands and were not withdrawn.
    const all = check.together ? joins(check, 'o', 2) : undefined;
    const unit = inUnit(check.units?.own, 'l', lines);
    // What is added up of all of them, and one unit only where all agree on it.
    const added = (what: string, alone: string) =>
      all
        ? `CASE WHEN ${last}.${id(theirs)} IS NULL OR l.${figure} IS NULL THEN ${alone} ELSE (
           SELECT ${what}
             FROM ${read.table(lines)} o
             JOIN ${read.table(header)} oh ON oh.${id(header)} = o.${read.link(declared.relationId)} AND ${scoped('oh', header, 2)}
             ${all.text}
            WHERE ${scoped('o', lines, 2)} AND ${live('o', lines)} AND ${live('oh', header)}
              AND ${all.last}.${id(theirs)} = ${last}.${id(theirs)}
              AND (oh.${id(header)} = $1 OR oh.${read.column(header, declared.stateFieldId)}::text <> ALL($3::text[]))) END`
        : alone;
    const value = added(`sum(o.${figure})`, `l.${figure}`);
    const every = inUnit(check.units?.own, 'o', lines);
    const units = added(
      `CASE WHEN count(*) = count(${every}) THEN CASE WHEN count(DISTINCT lower(${every})) = 1 THEN min(${every}) ELSE string_agg(DISTINCT ${every}, ' + ') END END`,
      unit,
    );
    const { rows } = await client.query<Found>(
      `SELECT l.${id(lines)}::text AS line,
              ${declared.numberFieldId ? `l.${read.column(lines, declared.numberFieldId)}::text` : 'NULL::text'} AS number,
              ${declared.titleFieldId ? `l.${read.column(lines, declared.titleFieldId)}::text` : 'NULL::text'} AS title,
              trim_scale((${value})::numeric)::text AS value,
              ${last}.${id(theirs)}::text AS named,
              trim_scale(${last}.${read.column(theirs, check.againstFieldId)}::numeric)::text AS "limit",
              ${own.select} AS own, ${other.select} AS theirs,
              ${units} AS unit, ${inUnit(check.units?.theirs, last, theirs)} AS their_unit
         FROM ${read.table(lines)} l ${text} ${own.join} ${other.join}
        WHERE ${scoped('l', lines, 2)} AND l.${read.link(declared.relationId)} = $1
          AND ${live('l', lines)}
          -- One place for the kinds of stage that do not count, used or not.
          AND $3::text[] IS NOT NULL
        ORDER BY ${declared.numberFieldId ? `l.${read.column(lines, declared.numberFieldId)}, ` : ''}l.${id(lines)}`,
      [recordId, company, [...declared.notCounted]],
    );
    for (const row of rows) {
      if (row.named === null && check.whenNone !== 'ask') continue;
      const comparable =
        (!check.currency || (row.own !== null && row.own === row.theirs)) &&
        (!check.units ||
          (row.unit !== null &&
            row.unit.toLowerCase() === row.their_unit?.toLowerCase()));
      // What cannot be compared is not let through in silence.
      if (
        row.value !== null &&
        row.limit !== null &&
        comparable &&
        overLimit(row.value, row.limit, check) === false
      )
        continue;
      over.push({
        lineId: row.line,
        line:
          [row.number, row.title?.trim()].filter(Boolean).join(' ') || 'Line',
        what: check.label,
        value: row.value,
        against: `${check.againstLabel} (at most ${limitWords(check)} more)`,
        limit: row.limit,
        currency: row.own,
        theirCurrency: row.theirs,
        ...(check.units && { unit: row.unit, theirUnit: row.their_unit }),
        ...(check.together ? { together: true as const } : {}),
      });
    }
  }
  return over;
}

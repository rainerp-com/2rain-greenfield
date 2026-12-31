/**
 * SMART-LIST-1: a condition (`packages/canonical-model/src/condition.ts`) as one
 * predicate of the asker's own statement, so that a page, its counts, a total
 * and a file hold the same rows. What a design or a person wrote is always a
 * bound value; a column comes from whoever asks, never from the condition.
 */
import type { PoolClient } from 'pg';

import {
  asksToday,
  operandKey,
  plainWords,
  type Condition,
  type ConditionOperand,
  type ConditionValue,
  type TodayOperand,
} from '../../canonical-model/src/condition.js';
import { calendarOfMoment, type DaySpans } from './day-spans.js';
import { asRuntime } from './record-holds.js';

/** One value of the row: its SQL, and what it is. */
export interface ConditionColumn {
  readonly sql: string;
  readonly as: 'day' | 'moment' | 'number' | 'text' | 'yesNo' | 'link';
  /** The SQL of its currency, for an amount whose row names one. */
  readonly currency?: string;
}

/** The day it is for one company, and how a moment falls on a day of its. */
export interface CompanyDay {
  readonly company: string;
  readonly day: string;
  readonly zone: string;
  readonly boundary: string;
  /** The calendars it had and has, where there is more than one. */
  readonly spans?: DaySpans;
}

export interface ConditionScope {
  /** Refuses what this person or this row does not have. */
  readonly column: (operand: ConditionValue['operand']) => ConditionColumn;
  readonly bind: (value: unknown) => string;
  /** Each company the rows may belong to, all of one instant. */
  readonly days: readonly CompanyDay[];
  /** The SQL of the row's own company; needed with more than one. */
  readonly company?: string;
  readonly refuse: (message: string) => never;
}

/**
 * Each company's day, all from one instant: now, or `asOf`, the instant the
 * first page of a list was read at. A row is judged by its own company's day.
 */
export async function companyDays(
  client: PoolClient,
  companies: readonly string[],
  asOf: string | null = null,
): Promise<readonly CompanyDay[]> {
  if (companies.length === 0) return [];
  const { rows } = await asRuntime(client, () =>
    client.query<CompanyDay>(
      `SELECT c.company::text AS company, r.time_zone AS zone, r.business_day_boundary::text AS boundary,
              to_char(CASE WHEN $2::timestamptz IS NULL THEN r.business_day
                           ELSE ($2::timestamptz AT TIME ZONE coalesce(o.zone, r.time_zone)
                                 - coalesce(o.boundary, r.business_day_boundary))::date END,
                      'YYYY-MM-DD') AS day, s.spans
         FROM unnest($1::uuid[]) c(company)
        CROSS JOIN LATERAL platform.business_calendar_read(c.company) r
        CROSS JOIN LATERAL (SELECT platform.business_calendar_spans(c.company) AS spans) s
         LEFT JOIN LATERAL (SELECT x.span->>'zone' AS zone, (x.span->>'boundary')::time AS boundary
           FROM jsonb_array_elements(coalesce(s.spans, '[]')) WITH ORDINALITY x(span, at)
          WHERE x.span->>'until' IS NULL OR $2::timestamptz < (x.span->>'until')::timestamptz
          ORDER BY x.at LIMIT 1) o ON true`,
      [companies, asOf],
    ),
  );
  return rows.map(({ spans, ...day }) => (spans ? { ...day, spans } : day));
}

/** Whether a condition cannot be answered without a company's day. */
export function needsDays(
  condition: Condition,
  column: (operand: ConditionValue['operand']) => ConditionColumn,
): boolean {
  if (asksToday(condition)) return true;
  const walk = (one: Condition): boolean => {
    if (
      one.kind === 'required' ||
      one.kind === 'hasWords' ||
      one.kind === 'linkedHas'
    )
      return false;
    if (one.kind === 'dayOfMonth')
      return (
        one.operand.kind !== 'literal' &&
        one.operand.kind !== 'today' &&
        column(one.operand).as === 'moment'
      );
    if (one.kind === 'not' || one.kind === 'someLine') return walk(one.term);
    if (one.kind !== 'comparison') return one.terms.some(walk);
    return [one.left, one.right].some(
      (side) =>
        side.kind !== 'literal' &&
        side.kind !== 'today' &&
        column(side).as === 'moment',
    );
  };
  return walk(condition);
}

const OPERATORS = {
  equal: '=',
  notEqual: '<>',
  lessThan: '<',
  lessThanOrEqual: '<=',
  greaterThan: '>',
  greaterThanOrEqual: '>=',
} as const;

/** `plainWords` of a text of the row, step for step. The collation is ICU's, as
 * the language's own small letters are. */
const wordsSql = (text: string) =>
  `btrim(regexp_replace(replace(lower(regexp_replace(normalize(${text}, NFKD), '[\\u0300-\\u036f]', '', 'g') COLLATE "und-x-icu"), 'ς', 'σ'), '[\\u0001-\\u002f\\u003a-\\u0040\\u005b-\\u0060\\u007b-\\u00bf\\u2000-\\u206f\\u3000-\\u303f]+', ' ', 'g'))`;

export function conditionSql(
  condition: Condition,
  scope: ConditionScope,
): string {
  const { bind, days, company, refuse } = scope;
  /** Something of the row's own company: a constant when there is only one. */
  const ofCompany = (key: 'day' | 'zone' | 'boundary', type: string) => {
    if (days.length === 1) return `${bind(days[0]![key])}::${type}`;
    if (days.length === 0 || company === undefined)
      return refuse('a day is asked of rows that belong to a company');
    return `(SELECT d.value::${type} FROM unnest(${bind(days.map((one) => one.company))}::uuid[], ${bind(days.map((one) => one[key]))}::text[]) d(company, value) WHERE d.company = ${company})`;
  };
  const today = ({ of, add }: TodayOperand) => {
    const now = ofCompany('day', 'date');
    const moved = `${bind(add)}::int`;
    return of === 'day'
      ? `(${now} + ${moved})`
      : of === 'week'
        ? `(date_trunc('week', ${now})::date + 7 * ${moved})`
        : `(date_trunc('month', ${now}) + make_interval(months => ${moved}))::date`;
  };
  const dayOf = (one: ConditionColumn) => {
    if (one.as !== 'moment') return one.sql;
    const by = (
      spans: DaySpans | undefined,
      zone: string,
      boundary: string,
    ) => {
      const its = calendarOfMoment(one.sql, spans, zone, boundary);
      return `(${one.sql} AT TIME ZONE ${its.zone} - ${its.boundary})::date`;
    };
    if (days.length > 1 && company !== undefined && days.some((c) => c.spans))
      return `(CASE ${company} ${days
        .map(
          (c) =>
            `WHEN ${bind(c.company)}::uuid THEN ${by(c.spans, `${bind(c.zone)}::text`, `${bind(c.boundary)}::time`)}`,
        )
        .join(' ')} END)`;
    return by(
      days[0]?.spans,
      ofCompany('zone', 'text'),
      ofCompany('boundary', 'time'),
    );
  };
  type Side = ConditionColumn & { readonly code?: string };
  const side = (operand: ConditionOperand): Side => {
    if (operand.kind === 'today') return { sql: today(operand), as: 'day' };
    if (operand.kind !== 'literal') return scope.column(operand);
    const { scalar } = operand;
    switch (scalar.kind) {
      case 'date':
        return { sql: `${bind(scalar.value)}::date`, as: 'day' };
      case 'boolean':
        return { sql: `${bind(scalar.value)}::boolean`, as: 'yesNo' };
      case 'text':
        return { sql: `${bind(scalar.value)}::text`, as: 'text' };
      case 'integer':
      case 'decimal':
        return {
          sql: `${bind(scalar.value)}::numeric`,
          as: 'number',
          ...(scalar.kind === 'decimal' &&
            scalar.currency !== null && { code: scalar.currency }),
        };
      default:
        return refuse('a moment is never written into a condition');
    }
  };
  const comparison = (
    one: Extract<Condition, { kind: 'comparison' }>,
  ): string => {
    const [left, right] = [side(one.left), side(one.right)];
    const dated = left.as === 'day' || right.as === 'day';
    const [a, b] = dated ? [dayOf(left), dayOf(right)] : [left.sql, right.sql];
    const kind = (of: Side) => (of.as === 'moment' && dated ? 'day' : of.as);
    if (kind(left) !== kind(right) || left.as === 'link')
      return refuse('a condition compares two values of one kind');
    if (
      (left.as === 'text' || left.as === 'yesNo') &&
      one.operator !== 'equal' &&
      one.operator !== 'notEqual'
    )
      return refuse('a value without an order is only the same or not');
    const holds = `${a} ${OPERATORS[one.operator]} ${b}`;
    // An amount in another currency is neither more nor less than this one.
    const same = [
      ...(right.code !== undefined && left.currency
        ? [`${left.currency} = ${bind(right.code)}::text`]
        : []),
      ...(left.currency && right.currency
        ? [`${left.currency} = ${right.currency}`]
        : []),
    ];
    return same.length
      ? `CASE WHEN ${same.join(' AND ')} THEN ${holds} END`
      : holds;
  };
  const walk = (one: Condition): string => {
    switch (one.kind) {
      case 'required':
        return one.operand.kind === 'literal' || one.operand.kind === 'today'
          ? refuse('only a value of the row is filled in or empty')
          : `(${scope.column(one.operand).sql} IS NOT NULL)`;
      case 'comparison':
        return `(${comparison(one)})`;
      case 'hasWords': {
        const text = side(one.operand);
        const words = plainWords(one.words);
        if (text.as !== 'text' || words === '')
          return refuse('words are looked for in a text');
        return `(strpos(' ' || ${wordsSql(text.sql)} || ' ', ${bind(` ${words} `)}::text) > 0)`;
      }
      case 'dayOfMonth': {
        const day = side(one.operand);
        if (day.as !== 'day' && day.as !== 'moment')
          return refuse('a day of the month is asked of a day');
        return `(extract(day FROM ${dayOf(day)}) BETWEEN ${bind(one.first)}::int AND ${bind(one.last)}::int)`;
      }
      case 'not':
        return `(NOT ${walk(one.term)})`;
      case 'someLine':
        return refuse('a list is not kept by the lines of its records');
      case 'linkedHas':
        return refuse('a list is not kept by what names its records');
      default:
        return `(${one.terms.map(walk).join(one.kind === 'all' ? ' AND ' : ' OR ')})`;
    }
  };
  // What is neither true nor false is not kept.
  return `coalesce(${walk(condition)}, false)`;
}

/** Of the amounts a condition compares with a named currency, those in another
 * one: rows that are left out without being compared, to be counted and said. */
export function notComparedSql(
  condition: Condition,
  scope: Pick<ConditionScope, 'column' | 'bind'>,
): string | null {
  const parts = new Map<string, string>();
  const walk = (one: Condition): void => {
    if (one.kind === 'not') walk(one.term);
    else if (one.kind === 'all' || one.kind === 'any') one.terms.forEach(walk);
    else if (
      one.kind === 'comparison' &&
      one.left.kind !== 'literal' &&
      one.left.kind !== 'today' &&
      one.right.kind === 'literal' &&
      one.right.scalar.kind === 'decimal' &&
      one.right.scalar.currency !== null
    ) {
      const { currency: code } = one.right.scalar;
      const { sql, currency } = scope.column(one.left);
      if (currency)
        parts.set(
          `${operandKey(one.left)} ${code}`,
          `(${sql} IS NOT NULL AND ${currency} IS DISTINCT FROM ${scope.bind(code)}::text)`,
        );
    }
  };
  walk(condition);
  return parts.size ? `(${[...parts.values()].join(' OR ')})` : null;
}

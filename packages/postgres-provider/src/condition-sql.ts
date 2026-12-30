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
  type Condition,
  type ConditionOperand,
  type ConditionValue,
  type TodayOperand,
} from '../../canonical-model/src/condition.js';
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
                           ELSE ($2::timestamptz AT TIME ZONE r.time_zone - r.business_day_boundary)::date END,
                      'YYYY-MM-DD') AS day
         FROM unnest($1::uuid[]) c(company)
        CROSS JOIN LATERAL platform.business_calendar_read(c.company) r`,
      [companies, asOf],
    ),
  );
  return rows;
}

/** Whether a condition cannot be answered without a company's day. */
export function needsDays(
  condition: Condition,
  column: (operand: ConditionValue['operand']) => ConditionColumn,
): boolean {
  if (asksToday(condition)) return true;
  const walk = (one: Condition): boolean => {
    if (one.kind === 'required' || one.kind === 'linkedHas') return false;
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
  const dayOf = (one: ConditionColumn) =>
    one.as === 'moment'
      ? `(${one.sql} AT TIME ZONE ${ofCompany('zone', 'text')} - ${ofCompany('boundary', 'time')})::date`
      : one.sql;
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

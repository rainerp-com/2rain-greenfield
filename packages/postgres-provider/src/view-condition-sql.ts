/**
 * SMART-LIST-1: the tests of a saved view as one predicate of the list's own
 * statement (`listSharedRecords`), so the page, each tab's count, a card and
 * the CSV hold the same rows. Columns come from the compiled storage only; what
 * a person or a design wrote is always a bound value.
 */
import type { PoolClient } from 'pg';

import {
  asksToday,
  type ViewConditions,
  type ViewTest,
} from '../../canonical-model/src/view-conditions.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { SharedListContractError } from '../../runtime/src/list-behavior/contract.js';
import { dateTimeCheck } from './date-time-storage.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { asRuntime } from './record-holds.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];

/** The day it is for the company, and how a moment is put on a day of its. */
export interface CompanyDay {
  readonly day: string;
  readonly zone: string;
  readonly boundary: string;
}

/** One value to compare: its SQL, and whether it is a day or a moment. */
interface Compared {
  readonly sql: string;
  readonly as: 'day' | 'instant' | 'number' | 'text' | 'link';
}

export interface ViewConditionScope {
  readonly entity: StorageEntity;
  readonly storage: StorageTargetPayloadV1 | null;
  /** The columns the list's query reads for this person. */
  readonly selected: readonly StorageEntity['columns'][number][];
  /** A physical column of the listed row, quoted and qualified. */
  readonly column: (physicalName: string) => string;
  readonly bind: (value: unknown) => string;
  readonly today: CompanyDay | null;
}

const refuse = (subject: string, message: string): never => {
  throw new SharedListContractError(
    'LIST_FIELD_NOT_AUTHORIZED',
    message,
    subject,
  );
};

/** The company's day, read once when a view or one of the counts asks for it. */
export async function companyDayFor(
  client: PoolClient,
  query: {
    readonly conditions?: ViewConditions;
    readonly viewCounts?: readonly { readonly conditions?: ViewConditions }[];
  },
  scope: { readonly legalEntityIds: readonly string[] } | null,
): Promise<CompanyDay | null> {
  const tests = [query, ...(query.viewCounts ?? [])].flatMap(
    ({ conditions }) => conditions?.tests ?? [],
  );
  const asked = tests.find(asksToday);
  // A moment falls on a day of the company's own, whatever it is compared with.
  const days = asked ?? tests.find(({ is }) => is === 'betweenDays');
  if (!days) return null;
  const companies = scope?.legalEntityIds ?? [];
  if (companies.length !== 1)
    return asked
      ? refuse(asked.of, 'a day of today is asked in one company')
      : null;
  const { businessDate, zone, boundary } = await asRuntime(client, () =>
    companyAccountHorizon(client, companies[0]!),
  );
  return { day: businessDate, zone, boundary };
}

function comparedValue(
  { entity, storage, selected, column }: ViewConditionScope,
  of: string,
): Compared {
  const found = selected.find((one) => one.canonicalFieldId === of);
  if (!found) {
    const link = storage?.relations.find(
      (one) => one.relationId === of && one.sourceEntityId === entity.entityId,
    );
    return link
      ? { sql: column(link.relationColumn.physicalName), as: 'link' }
      : refuse(of, 'a comparison reads a field the list query selects');
  }
  const sql = column(found.physicalName);
  const moment = dateTimeCheck(entity, of);
  if (moment) return { sql: column(moment.columns.instant), as: 'instant' };
  const contract = found.fieldContract;
  switch (contract.fieldKind) {
    case 'dateFieldType':
      return { sql: `${sql}::date`, as: 'day' };
    case 'dateTimeFieldType':
      return contract.temporal.timezoneSemantics === 'utcInstant'
        ? { sql, as: 'instant' }
        : refuse(of, 'a comparison reads a day or a UTC instant');
    case 'integerFieldType':
    case 'exactDecimalFieldType':
    case 'quantityFieldType':
      return { sql: `${sql}::numeric`, as: 'number' };
    default:
      return { sql: `nullif(${sql}::text, '')`, as: 'text' };
  }
}

function testPredicate(scope: ViewConditionScope, test: ViewTest): string {
  const { bind, today } = scope;
  const { sql, as } = comparedValue(scope, test.of);
  if (test.is === 'empty') return `${sql} IS NULL`;
  if (test.is === 'filled') return `${sql} IS NOT NULL`;
  if (
    test.is === 'moreThan' ||
    test.is === 'lessThan' ||
    test.is === 'between'
  ) {
    if (as !== 'number')
      return refuse(test.of, 'only a number is compared with a number');
    const number = (value: string) => `${bind(value)}::numeric`;
    const holds =
      test.is === 'between'
        ? `${sql} BETWEEN ${number(test.low)} AND ${number(test.high)}`
        : `${sql} ${test.is === 'moreThan' ? '>' : '<'} ${number(test.value)}`;
    // An amount in another currency is neither more nor less than this one.
    return test.currency === undefined || test.currencyField === undefined
      ? holds
      : `${comparedValue(scope, test.currencyField).sql} = ${bind(test.currency)} AND ${holds}`;
  }
  const dayOf = (): string => {
    if (as === 'day') return sql;
    if (as !== 'instant')
      return refuse(test.of, 'only a day is compared with a day');
    if (!today)
      return refuse(test.of, 'a moment falls on a day of one company');
    return `(${sql} AT TIME ZONE ${bind(today.zone)}::text - ${bind(today.boundary)}::time)::date`;
  };
  const day = dayOf();
  if (test.is === 'betweenDays')
    return `${day} BETWEEN ${bind(test.from)}::date AND ${bind(test.to)}::date`;
  const now = `${bind(today?.day ?? refuse(test.of, 'no day is known'))}::date`;
  const back = () => `${bind('days' in test ? test.days : 0)}::int`;
  switch (test.is) {
    case 'beforeToday':
      return `${day} < ${now}`;
    case 'today':
      return `${day} = ${now}`;
    case 'afterToday':
      return `${day} > ${now}`;
    case 'thisWeek':
      return `date_trunc('week', ${day}) = date_trunc('week', ${now})`;
    case 'thisMonth':
      return `date_trunc('month', ${day}) = date_trunc('month', ${now})`;
    case 'lastDays':
      return `${day} BETWEEN ${now} - ${back()} AND ${now}`;
    case 'nextDays':
      return `${day} BETWEEN ${now} AND ${now} + ${back()}`;
    case 'olderThanDays':
      return `${day} < ${now} - ${back()}`;
  }
}

/** Every test, or any: a value that is not there makes no test hold. */
export function viewConditionPredicate(
  { match, tests }: ViewConditions,
  scope: ViewConditionScope,
): string {
  const each = tests.map(
    (test) => `coalesce((${testPredicate(scope, test)}), false)`,
  );
  return `(${each.join(match === 'all' ? ' AND ' : ' OR ')})`;
}

/**
 * ACCRUE-1: what came, what was said and what was drafted, read once for a page
 * or, under the company's key, for a press; the arithmetic is
 * `expected-work.ts`. The lines are those every report reads (0412), so the gate
 * of the statements is asked again by the database. Who may be told is asked
 * before, of everything a rule rests on (`restsOfExpected`). It writes nothing.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import {
  expectedOf,
  fromMinor,
  minorOf,
  numbersIn,
  type BoundExpected,
  type ExpectedDone,
  type ExpectedPapers,
} from '../../canonical-model/src/expected.js';
import {
  EXPECTED,
  EXPECTED_LIMIT,
  EXPECTED_PROVIDER,
  EXPECTED_STATES,
  expectedPartId,
  expectedRuleOption,
} from '../../canonical-model/src/expected-source.js';
import {
  atPrice,
  earnedThrough,
  endOfMonth,
  expectedRows,
  leftOfWork,
  lessQuantities,
  MOST_MONTHS_LOOKED_AT,
  owedRows,
  type CamePaper,
  type ExpectedRow,
  type ExpectedTake,
  type HandEntry,
  type WorkBill,
} from '../../canonical-model/src/expected-work.js';
import {
  monthOf,
  monthsOn,
  monthWords,
  repeatDayWords,
} from '../../canonical-model/src/monthly-books.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { stageFieldOf } from '../../runtime/src/bill-stages.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { storageOf } from './charge-so-far.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { companyDays } from './condition-sql.js';
import { personOf, SourceListRefusal } from './engine-read-common.js';
import { engineRelationSql } from './engine-relation-sql.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { cancelledStagesIn } from './first-stage.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { recordNameSql } from './record-name-sql.js';
import { journalShapeOf } from './repeating-journals.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

/** How the two logins of a read are reached: on their own, or inside the one
 * transaction of a press. */
export interface ExpectedReach {
  readonly login: <T>(read: (client: PoolClient) => Promise<T>) => Promise<T>;
  readonly tables: <T>(read: (client: PoolClient) => Promise<T>) => Promise<T>;
  /** Take the company's key first, so that nobody says or takes meanwhile. */
  readonly locking: boolean;
}
export const reachOfPage = (
  pool: Pool,
  view: RequestRuntimeView,
): ExpectedReach => ({
  login: (read) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      read,
    ),
  tables: (read) => moduleRead(pool, view, read),
  locking: false,
});
export const reachInside = (
  client: PoolClient,
  locking: boolean,
): ExpectedReach => ({
  login: (read) => read(client),
  tables: (read) => withModuleRuntimeRole(client, () => read(client)),
  locking,
});

export interface ExpectedAccount {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly kind: string;
  readonly class: string;
  readonly active: boolean;
}
export interface Word {
  readonly id: string;
  readonly by: string;
  readonly rule: string;
  readonly thing: string;
  readonly kind:
    | 'numbers'
    | 'account'
    | 'cost'
    | 'counted'
    | 'month'
    | 'good'
    | 'paper'
    | 'hand';
  readonly words: Readonly<Record<string, string | number | boolean>>;
  readonly on: string;
}
export interface Take {
  /** The form it was pressed on, and by whom. */
  readonly form: string;
  readonly by: string;
  readonly rule: string;
  readonly thing: string;
  readonly month: string;
  readonly end: string;
  readonly part: 'entry' | 'opposite';
  readonly number: number;
  readonly draft: string;
  readonly of?: string;
  readonly currency: string;
  readonly amount: string;
  readonly entry?: number;
  readonly posted?: string;
  readonly turnedBack?: boolean;
  /** As posted: a person may have changed the draft. */
  readonly lines?: readonly {
    readonly account: string;
    readonly side: 'D' | 'C';
    readonly amount: string;
  }[];
}
export interface Kept {
  readonly today: string;
  readonly booksStart: string | null;
  readonly closedThrough: string | null;
  readonly ofGoods: readonly string[];
  readonly accounts: readonly ExpectedAccount[];
  readonly repeated: readonly string[];
  readonly words: readonly Word[];
  readonly takes: readonly Take[];
}

/** One thing that is kept apart: who, on which account, in which currency. */
export interface ExpectedThing {
  readonly key: string;
  readonly rule: BoundExpected;
  readonly party: { readonly typeId: string; readonly id: string } | null;
  readonly partyName: string | null;
  readonly account: ExpectedAccount | null;
  readonly currency: string | null;
  readonly income: boolean;
  /** One known thing: finished work, or a paper that says its days. */
  readonly one?: PaperRecord & {
    /** `counted`: so much of a list, of no single record. */
    readonly kind: 'done' | 'period' | 'counted';
    /** `counted`: whether nobody said yet what one costs, or up to which day
     * it stands in the books at this month-end. */
    readonly unsaid?: (end: string) => boolean;
    /** Why it is owed, up to the last day of a month. */
    readonly why: (lastDay: string) => string;
    readonly from: string;
    readonly to: string;
    /** The papers that name it. */
    readonly billIds: ReadonlySet<string>;
  };
}
/** A paper by its record, as a page may open it. */
export interface PaperRecord {
  readonly typeId: string;
  readonly id: string;
  readonly name: string;
}
export interface FoundRow {
  readonly rowId: string;
  readonly thing: ExpectedThing;
  readonly row: ExpectedRow;
  readonly papers: ReadonlyMap<string, PaperRecord & CamePaper>;
  readonly take?: Take;
}
export interface Expected {
  readonly kept: Kept;
  readonly rows: readonly FoundRow[];
  readonly words: readonly Word[];
}

export const minorUnitOf = (currency: string): number =>
  (CURRENCY_MINOR_UNITS_V0 as Readonly<Record<string, number>>)[currency] ?? 2;
const NO_MONEY = '-';
const thingKey = (
  party: { readonly typeId: string; readonly id: string } | null,
  what: string,
  currency: string,
) => `${party ? `${party.typeId} ${party.id}` : NO_MONEY}|${what}|${currency}`;
const thingParts = (key: string) => {
  const [party = NO_MONEY, what = '', currency = NO_MONEY] = key.split('|');
  const [typeId = '', id = ''] = party.split(' ');
  return { party: party === NO_MONEY ? null : { typeId, id }, what, currency };
};
/** The scopes a word may stand for, the closest first. */
export const scopesOf = (thing: ExpectedThing): readonly string[] => [
  thing.key,
  ...(thing.party ? [`party ${thing.party.typeId} ${thing.party.id}`] : []),
  ...(thing.account ? [`account ${thing.account.id}`] : []),
  '',
];
export const rowIdOf = (
  { key, rule }: ExpectedThing,
  { month, end }: Pick<ExpectedRow, 'month' | 'end'>,
) =>
  createHash('sha256')
    .update(JSON.stringify([rule.id, key, month, end]))
    .digest('hex')
    .slice(0, 40);

const HERE =
  'tenant_id=north_star_internal.trusted_tenant_id() AND x.environment_id=north_star_internal.trusted_environment_id()';

/** A type's table with its party's name, for a statement. */
function tableOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  papers: ExpectedPapers,
) {
  const entity = storage.entities.find((e) => e.entityId === papers.entityId);
  const relationOf = (relationId: string | undefined) =>
    storage.relations.find((r) => r.relationId === relationId);
  const relation = relationOf(papers.party?.relationId);
  // A line has its party, its stage and its currency on the record it is of.
  const above = papers.parent && relationOf(papers.parent.relationId);
  const parent = storage.entities.find(
    (e) => e.entityId === papers.parent?.entityId,
  );
  if (
    !entity?.legalEntity ||
    (papers.party && !relation) ||
    (papers.parent && (!above || !parent))
  )
    return null;
  const column = (fieldId: string | undefined) => {
    const named = (e: typeof entity, alias: string) => {
      // A stage has a column of its own kind; without it no stage would count.
      const found =
        e.columns.find((c) => c.canonicalFieldId === fieldId) ??
        e.derivedStateFields.find((c) => c.fieldId === fieldId);
      return found && `${alias}.${q(found.physicalName)}`;
    };
    return named(entity, 'x') ?? (parent && named(parent, 'h'));
  };
  const linked = (relationId: string | undefined) => {
    const found = relationOf(relationId);
    return (
      found &&
      `${found.sourceEntityId === entity.entityId ? 'x' : 'h'}.${q(found.relationColumn.physicalName)}`
    );
  };
  const party = papers.party
    ? recordNameSql(view, storage, papers.party.entityId, 'p')
    : null;
  const own = recordNameSql(view, storage, papers.entityId, 'n');
  const partyId = linked(papers.party?.relationId) ?? 'NULL::uuid';
  const id = `x.${q(entity.recordIdentity.column)}`;
  return {
    id,
    day: column(papers.dayFieldId),
    column,
    linked,
    live: [
      `x.${q(entity.archive.archivedAtColumn)} IS NULL`,
      ...(parent ? [`h.${q(parent.archive.archivedAtColumn)} IS NULL`] : []),
    ].join(' AND '),
    selected: `${id}::text AS id,${partyId}::text AS party,${party?.sql ?? 'NULL::text'} AS party_name,${own?.sql ?? 'NULL::text'} AS name`,
    from: `north_star_module.${q(entity.physicalTableName)} x
      ${
        parent
          ? `JOIN north_star_module.${q(parent.physicalTableName)} h ON h.tenant_id=x.tenant_id AND h.environment_id=x.environment_id
             AND h.${q(parent.recordIdentity.column)}=x.${q(above!.relationColumn.physicalName)}`
          : ''
      }
      ${party ? party.on(partyId, '$1') : ''} ${own ? own.on(id, '$1') : ''}`,
    where: `x.${HERE} AND x.${q(entity.legalEntity.column)}=$1::uuid`,
  };
}

interface Line {
  readonly id: string;
  readonly party: string | null;
  readonly party_name: string | null;
  readonly name: string | null;
  readonly day: string;
  readonly code: string | null;
  readonly currency: string | null;
  readonly net: string | null;
}
class TooMany extends Error {}
/** More papers than this behind one list are not told in part. */
const PAPERS_MOST = 100_000;
const limited = <T>(rows: readonly T[]) => {
  if (rows.length > PAPERS_MOST) throw new TooMany();
  return rows;
};

/** What the books hold of one record on one account. */
interface Booked {
  readonly type: string;
  readonly record: string;
  readonly code: string;
  readonly class: string;
  readonly currency: string;
  /** By a paper, less what took it back; and by hand, in the same way. */
  readonly day: string | null;
  readonly net: string | null;
  readonly hand_day: string | null;
  readonly hand_entry: string | null;
  readonly hand_net: string | null;
}
/** The lines of the books on cost and income accounts, by the record they came
 * from: read once, by the reader every report has. Every record with a line on
 * an account of goods is told apart. */
async function booksOf(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  { ofGoods }: Kept,
  since: string,
) {
  const { rows } = await client.query<Booked & { goods: boolean }>(
    `WITH l AS MATERIALIZED (SELECT * FROM north_star_internal.ledger_source_lines($1,$2,$3,$4,$5::date,'9999-12-31'::date) WHERE from_record IS NOT NULL),
      goods AS (SELECT DISTINCT from_type,from_record FROM l WHERE code=ANY($6::text[])),
      hands AS (SELECT DISTINCT from_type,from_record FROM l WHERE how='manual')
     SELECT l.from_type AS type,l.from_record::text AS record,l.code,l.class,l.currency,
        min(l.day) FILTER (WHERE h.from_record IS NULL)::text AS day,
        (sum(l.net) FILTER (WHERE h.from_record IS NULL))::text AS net,
        min(l.day) FILTER (WHERE l.how='manual')::text AS hand_day,min(l.entry) FILTER (WHERE l.how='manual') AS hand_entry,
        (sum(l.net) FILTER (WHERE h.from_record IS NOT NULL))::text AS hand_net,
        bool_or(g.from_record IS NOT NULL) AS goods
       FROM l LEFT JOIN goods g USING (from_type,from_record) LEFT JOIN hands h USING (from_type,from_record)
      WHERE l.class IN ('expense','income') AND l.how IN ('posting','reversal','manual')
      GROUP BY 1,2,3,4,5 HAVING sum(l.net)<>0 LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
      since,
      ofGoods,
    ],
  );
  return limited(rows).filter(({ goods }) => !goods);
}
/** The papers of a type behind these lines, each with its party. */
async function papersOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: ExpectedPapers,
  booked: readonly Booked[],
): Promise<readonly Line[]> {
  const table = tableOf(view, storage, one);
  const lines = booked.filter(
    (line) =>
      line.type === one.entityId &&
      line.net !== null &&
      line.class === (one.side === 'income' ? 'income' : 'expense'),
  );
  if (!table || !lines.length) return [];
  const { rows } = await client.query<
    Pick<Line, 'id' | 'party' | 'party_name' | 'name'>
  >(
    `SELECT ${table.selected} FROM ${table.from} WHERE ${table.where} AND ${table.id}=ANY($2::uuid[])`,
    [company, [...new Set(lines.map(({ record }) => record))]],
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return lines.flatMap(({ record, day, code, currency, net }) => {
    const paper = byId.get(record);
    return paper && day ? [{ ...paper, day, code, currency, net }] : [];
  });
}
/** Papers of a type that stand in no books yet, dated since a day. */
async function draftsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: ExpectedPapers,
  since: string,
): Promise<readonly Line[]> {
  const table = tableOf(view, storage, one);
  if (!table?.day || !one.posted) return [];
  const state = table.column(one.posted.stageFieldId);
  if (!state) throw new Error(`${one.entityId} has no column for its stage`);
  const { rows } = await client.query<Line>(
    `SELECT ${table.selected},to_char(${table.day},'YYYY-MM-DD') AS day,NULL AS code,NULL AS currency,NULL AS net
       FROM ${table.from} WHERE ${table.where} AND ${table.live} AND ${table.day}>=$2::date
        AND (${state} IS NULL OR NOT ${state}=ANY($3::text[])) LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      since,
      [
        ...one.posted.stageIds,
        ...cancelledStagesIn(view, storage, one.entityId),
      ],
    ],
  );
  return limited(rows);
}
/** The records of any type, by their day. */
async function recordsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: ExpectedPapers,
  since: string,
): Promise<readonly Line[]> {
  const table = tableOf(view, storage, one);
  if (!table?.day) return [];
  const state = table.column(stageFieldOf(view, one.entityId));
  const currency = one.amount?.currency;
  const code =
    currency && 'fieldId' in currency
      ? `${table.column(currency.fieldId) ?? 'NULL'}::text`
      : '$4::text';
  const { rows } = await client.query<Line>(
    `SELECT ${table.selected},to_char(${table.day},'YYYY-MM-DD') AS day,NULL AS code,${code} AS currency,
        ${table.column(one.amount?.fieldId) ?? 'NULL'}::text AS net
       FROM ${table.from} WHERE ${table.where} AND ${table.live} AND ${table.day}>=$2::date
        ${state ? `AND (${state} IS NULL OR NOT ${state}=ANY($3::text[]))` : 'AND $3::text[] IS NOT NULL'}
        AND ($4::text IS NULL OR $4::text<>'') LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      since,
      cancelledStagesIn(view, storage, one.entityId),
      currency && 'code' in currency ? currency.code : null,
    ],
  );
  return limited(rows);
}

/** Finished work, and what it comes to. */
interface Work extends Line {
  readonly quantity: string | null;
}
async function worksOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: ExpectedPapers,
  done: ExpectedDone,
  since: string,
  ids: readonly string[],
): Promise<readonly Work[]> {
  const table = tableOf(view, storage, one);
  const money = table?.column(one.amount?.fieldId);
  if (!table?.day || !money) return [];
  const own = stageFieldOf(view, one.entityId);
  const staged = own ? one.entityId : (one.parent?.entityId ?? one.entityId);
  const state = table.column(own ?? stageFieldOf(view, staged));
  const { currency } = one.amount!;
  const { rows } = await client.query<Work>(
    `SELECT ${table.selected},to_char(${table.day},'YYYY-MM-DD') AS day,NULL AS code,${money}::text AS net,
        ${'code' in currency ? '$6::text' : `coalesce(${table.column(currency.fieldId) ?? 'NULL'}::text,$6::text)`} AS currency,
        ${table.column(done.quantityFieldId) ?? 'NULL'}::text AS quantity
       FROM ${table.from} WHERE ${table.where} AND ${table.live} AND (${table.day}>=$2::date OR ${table.id}=ANY($3::uuid[]))
        AND ${money} IS NOT NULL AND ${state ? `(${state} IS NULL OR NOT ${state}=ANY($4::text[]))` : '$4::text[] IS NOT NULL'}
        AND ${state ? `($5::text[] IS NULL OR ${state}=ANY($5::text[]))` : '($5::text[] IS NULL OR true)'}
        ${done.itemRelationIds.map((id) => `AND ${table.linked(id) ?? 'NULL'} IS NULL`).join(' ')}
      LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      since,
      ids,
      cancelledStagesIn(view, storage, staged),
      done.stateIds ?? null,
      'code' in currency ? currency.code : null,
    ],
  );
  return limited(rows);
}
/** The papers that name this work, each with what of it they bill. */
interface Billed {
  readonly work: string;
  readonly id: string;
  readonly name: string | null;
  readonly day: string;
  readonly amount: string | null;
  readonly quantity: string | null;
}
async function billsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  { bill }: ExpectedDone,
  works: readonly string[],
): Promise<readonly Billed[]> {
  const paperId = bill.parent?.entityId ?? bill.entityId;
  const table = tableOf(view, storage, {
    entityId: bill.entityId,
    label: '',
    listQueryId: bill.listQueryId,
    dayFieldId: bill.dayFieldId,
    ...(bill.parent && {
      parent: { ...bill.parent, listQueryId: bill.listQueryId },
    }),
  });
  const work = table?.linked(bill.relationId);
  const paper = storage.entities.find((e) => e.entityId === paperId);
  if (!table?.day || !work || !paper || !works.length) return [];
  const named = recordNameSql(view, storage, paperId, 'w');
  const id = `${bill.parent ? 'h' : 'x'}.${q(paper.recordIdentity.column)}`;
  const { rows } = await client.query<Billed>(
    `SELECT ${work}::text AS work,${id}::text AS id,${named?.sql ?? 'NULL::text'} AS name,to_char(${table.day},'YYYY-MM-DD') AS day,
        sum(${table.column(bill.amountFieldId) ?? 'NULL::numeric'})::text AS amount,
        CASE WHEN count(*)=count(${table.column(bill.quantityFieldId) ?? 'NULL'}) THEN sum(${table.column(bill.quantityFieldId) ?? 'NULL::numeric'}) END::text AS quantity
       FROM ${table.from} ${named ? named.on(id, '$1') : ''}
      WHERE ${table.where} AND ${table.live} AND ${work}=ANY($2::uuid[]) GROUP BY 1,2,3,4 LIMIT ${String(PAPERS_MOST + 1)}`,
    [company, works],
  );
  return limited(rows);
}
/** Papers of a type by where they stand: the day they were booked, or that they
 * were taken back. One that is not told of stands in no books yet. */
async function standingOf(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  typeId: string,
  since: string,
): Promise<ReadonlyMap<string, string | null>> {
  const { rows } = await client.query<{ id: string; day: string | null }>(
    `SELECT from_record::text AS id,CASE WHEN bool_or(takes_back='yes') THEN NULL ELSE min(day)::text END AS day
       FROM north_star_internal.ledger_source_lines($1,$2,$3,$4,$5::date,'9999-12-31'::date) WHERE from_type=$6 GROUP BY 1`,
    [
      company,
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
      since,
      typeId,
    ],
  );
  return new Map(rows.map(({ id, day }) => [id, day]));
}
/** The days these papers say they are for. */
async function periodsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: ExpectedPapers,
  period: NonNullable<BoundExpected['period']>,
  since: string,
): Promise<
  ReadonlyMap<string, { readonly from: string; readonly to: string }>
> {
  const table = tableOf(view, storage, one);
  const [from, to] = [
    table?.column(period.fromFieldId),
    table?.column(period.toFieldId),
  ];
  if (!table || !from || !to) return new Map();
  const { rows } = await client.query<{ id: string; from: string; to: string }>(
    `SELECT ${table.id}::text AS id,to_char(${from},'YYYY-MM-DD') AS "from",to_char(${to},'YYYY-MM-DD') AS "to"
       FROM ${table.from} WHERE ${table.where} AND ${from}<=${to} AND ${to}>=$2::date LIMIT ${String(PAPERS_MOST + 1)}`,
    [company, since],
  );
  return new Map(limited(rows).map(({ id, ...days }) => [id, days]));
}
/** How much of a list there was on each day: read by the engine whose it is, with
 * its own function and its own rights, as any list over it is. */
async function countedOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  counted: NonNullable<BoundExpected['counted']>,
  since: string,
): Promise<readonly { readonly day: string; readonly much: string }[]> {
  const source = view.engines?.sources.find(
    ({ sourceId }) => sourceId === counted.sourceId,
  );
  const reader = source && engineSourceReader(source.provider);
  const columns = [counted.dayColumnId, counted.quantityColumnId].map(
    (columnId) => source?.columns.find((one) => one.columnId === columnId),
  );
  const [day, much] = columns;
  if (!source || !reader?.source || !day || !much)
    throw new SourceListRefusal('SOURCE_LIST_CHANGED');
  const companies = await companyDays(client, [company]);
  const relation = await reader.source(
    {
      client,
      view,
      storage,
      companies,
      period: { from: since, to: companies[0]!.day },
      person: await personOf(client),
      own: new Map(),
      hidden: new Set(),
      remaining: () => REPORT_READER_POLICY.statementMs,
    },
    source.sourceId,
    source.parts.map(({ partId }) => partId),
  );
  if (relation.kind === 'tooMany') throw new TooMany();
  if (relation.kind === 'refused')
    throw new SourceListRefusal('SOURCE_LIST_CHANGED');
  const values: unknown[] = [];
  const { text, columnName } = engineRelationSql(
    relation,
    [day, much],
    (value) => {
      values.push(value);
      return `$${String(values.length)}`;
    },
  );
  const { rows } = await client.query<{ day: string; much: string }>(
    `SELECT to_char(r.${columnName(day.columnId)},'YYYY-MM-DD') AS day,sum(r.${columnName(much.columnId)})::text AS much
       FROM (${text}) r WHERE r.${columnName(day.columnId)} IS NOT NULL AND r.${columnName(much.columnId)} IS NOT NULL GROUP BY 1`,
    values,
  );
  return rows;
}
/** What these records say: up to which day it is paid, and since when that is in
 * the books. A day that is paid later leaves the month before it as it was. */
async function paidThrough(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  paid: ExpectedPapers & { readonly onFieldId: string },
): Promise<readonly { readonly through: string; readonly on: string }[]> {
  const table = tableOf(view, storage, paid);
  const on = table?.column(paid.onFieldId);
  if (!table?.day || !on) return [];
  const state = table.column(stageFieldOf(view, paid.entityId));
  const { rows } = await client.query<{ through: string; on: string }>(
    `SELECT to_char(${table.day},'YYYY-MM-DD') AS through,to_char(${on},'YYYY-MM-DD') AS "on" FROM ${table.from}
      WHERE ${table.where} AND ${table.live} AND ${table.day} IS NOT NULL AND ${on} IS NOT NULL
        AND ${state ? `(${state} IS NULL OR NOT ${state}=ANY($2::text[]))` : '$2::text[] IS NOT NULL'} LIMIT ${String(PAPERS_MOST + 1)}`,
    [company, cancelledStagesIn(view, storage, paid.entityId)],
  );
  return limited(rows);
}
/** Of these journals, the ones whose draft is archived. */
async function archivedOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  drafts: readonly string[],
): Promise<ReadonlySet<string>> {
  const shape = drafts.length ? journalShapeOf(view, storage) : null;
  const entity = storage.entities.find((e) => e.entityId === shape?.entityId);
  if (!entity?.legalEntity) return new Set();
  const id = `x.${q(entity.recordIdentity.column)}`;
  const { rows } = await client.query<{ id: string }>(
    `SELECT ${id}::text AS id FROM north_star_module.${q(entity.physicalTableName)} x
      WHERE x.${HERE} AND x.${q(entity.legalEntity.column)}=$1::uuid AND ${id}=ANY($2::uuid[])
        AND x.${q(entity.archive.archivedAtColumn)} IS NULL`,
    [company, drafts],
  );
  const live = new Set(rows.map((row) => row.id));
  return new Set(drafts.filter((draft) => !live.has(draft)));
}

interface Building {
  readonly thing: ExpectedThing;
  readonly papers: Map<string, PaperRecord & CamePaper>;
}

/** What was said and drafted for these rules; null for a company without
 * books. */
export async function keptOf(
  reach: ExpectedReach,
  view: RequestRuntimeView,
  company: string,
  rules: readonly BoundExpected[],
): Promise<Kept | null> {
  const { rows } = await reach.login((client) =>
    client.query<{ kept: Kept | null }>(
      'SELECT platform.expected_read($1,$2,$3::text[],$4) AS kept',
      [
        view.release.releaseId,
        company,
        rules.map(({ id }) => id),
        reach.locking,
      ],
    ),
  );
  return rows[0]!.kept;
}

/** Every row of the rules that are asked for, or null: more than one read may
 * tell. */
export async function readExpected(
  reach: ExpectedReach,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  ruleIds?: readonly string[],
): Promise<Expected | null> {
  const rules = expectedOf(view.projections.surface.payload).filter(
    ({ id }) => ruleIds === undefined || ruleIds.includes(id),
  );
  const kept = await keptOf(reach, view, company, rules);
  // A company without books has no month that ends.
  if (!kept) return null;
  const looked = Math.max(
    ...rules.map(({ numbers }) => numbers.months),
    ...kept.words.map(({ kind, words }) =>
      kind === 'numbers' ? Number(words.months) : 1,
    ),
    1,
  );
  const now = monthOf(kept.today);
  const oldest = monthsOn(now, -MOST_MONTHS_LOOKED_AT);
  const open = kept.closedThrough ? monthOf(kept.closedThrough) : oldest;
  const since = [
    monthsOn(open > oldest ? open : oldest, -(2 * looked + 1)),
    ...kept.takes.map(({ month }) => monthsOn(month, -(looked + 1))),
  ].sort()[0]!;
  try {
    return await reach.tables((client) =>
      rowsOf(client, view, storage, company, rules, kept, since),
    );
  } catch (error) {
    if (error instanceof TooMany) return null;
    throw error;
  }
}

async function rowsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  rules: readonly BoundExpected[],
  kept: Kept,
  since: string,
): Promise<Expected> {
  const byCode = new Map(kept.accounts.map((one) => [one.code, one]));
  const byId = new Map(kept.accounts.map((one) => [one.id, one]));
  const things = new Map<string, Building>();
  const names = new Map<string, string>();
  const building = (
    rule: BoundExpected,
    key: string,
    income: boolean,
  ): Building => {
    const at = `${rule.id} ${key}`;
    const known = things.get(at);
    if (known) return known;
    const { party, what, currency } = thingParts(key);
    const one: Building = {
      thing: {
        key,
        rule,
        party,
        partyName: party ? (names.get(party.id) ?? null) : null,
        account: byId.get(what) ?? null,
        currency: currency === NO_MONEY ? null : currency,
        income,
      },
      papers: new Map(),
    };
    things.set(at, one);
    return one;
  };
  const partyOf = (one: ExpectedPapers, line: Line) => {
    if (!one.party || line.party === null) return null;
    if (line.party_name !== null) names.set(line.party, line.party_name);
    return { typeId: one.party.entityId, id: line.party };
  };
  const paperOf = (
    one: ExpectedPapers,
    line: Line,
    posted: boolean,
    income = false,
  ): PaperRecord & CamePaper => {
    const minor =
      line.net === null
        ? null
        : minorOf(line.net, minorUnitOf(line.currency ?? ''));
    return {
      typeId: one.entityId,
      id: line.id,
      name: line.name ?? one.label,
      day: line.day,
      amount: minor === null ? null : income ? -minor : minor,
      posted,
    };
  };
  const hand: Booked[] = [];
  const waiting: { party: string; paper: PaperRecord & CamePaper }[] = [];
  const known: {
    readonly thing: ExpectedThing;
    readonly papers: ReadonlyMap<string, PaperRecord & CamePaper>;
    readonly monthAt: (end: string) => string | null;
    readonly owedAt: (lastDay: string) => bigint;
  }[] = [];
  // A paper that says its days answers their month, whatever rule asks.
  const periods = new Map<string, { from: string; to: string }>();
  for (const { papers, period } of rules)
    if (period)
      for (const [id, days] of await periodsOf(
        client,
        view,
        storage,
        company,
        papers[0]!,
        period,
        since,
      ))
        periods.set(id, days);
  // The books are read once, whichever rules ask.
  let read: Promise<readonly Booked[]> | undefined;
  const inBooks = () => (read ??= booksOf(client, view, company, kept, since));
  for (const rule of rules)
    if (rule.period) {
      const [paper] = rule.papers as [ExpectedPapers];
      const booked = await inBooks();
      for (const line of await papersOf(
        client,
        view,
        storage,
        company,
        paper,
        booked,
      )) {
        const days = periods.get(line.id);
        const account = byCode.get(line.code!);
        const party = partyOf(paper, line);
        const minor = minorUnitOf(line.currency!);
        const amount = minorOf(line.net!, minor);
        // One that is dated in the first month of its days owes nothing before.
        if (!days || !account || !party || amount <= 0n) continue;
        if (monthOf(line.day) <= monthOf(days.from)) continue;
        const came = paperOf(paper, line, true);
        const total = amountWords(amount, line.currency)!;
        known.push({
          thing: {
            key: thingKey(
              party,
              `period:${line.id}:${account.id}`,
              line.currency!,
            ),
            rule,
            party,
            partyName: line.party_name,
            account,
            currency: line.currency,
            income: false,
            one: {
              kind: 'period',
              typeId: paper.entityId,
              id: line.id,
              name: came.name,
              ...days,
              billIds: new Set([line.id]),
              why: (lastDay) =>
                `“${came.name}” of ${repeatDayWords(line.day)} is for ${repeatDayWords(days.from)} to ${repeatDayWords(days.to)}, ${total} in all: its days up to ${repeatDayWords(lastDay)}`,
            },
          },
          papers: new Map([[line.id, came]]),
          monthAt: (end) => (end >= monthOf(days.from) ? end : null),
          owedAt: (lastDay) =>
            line.day <= lastDay
              ? 0n
              : earnedThrough({ ...days, amount }, lastDay),
        });
      }
    } else if (rule.counted) {
      const { counted } = rule;
      const mine = kept.words.filter(
        (one) => one.kind === 'counted' && one.rule === rule.id,
      );
      const said = mine.at(-1)?.words;
      const recorded = counted.paid
        ? await paidThrough(client, view, storage, company, counted.paid)
        : [];
      /** Up to which day it stands in the books at a month-end: as its records
       * say, or as a person said of that very month-end. */
      const throughAt = (end: string): string | undefined =>
        [
          ...recorded
            .filter(({ on }) => on <= endOfMonth(end))
            .map(({ through }) => through),
          ...mine
            .filter(({ words }) => words.end === end && words.through)
            .slice(-1)
            .map(({ words }) => String(words.through)),
        ]
          .sort()
          .at(-1);
      const unit = view.engines?.sources
        .find(({ sourceId }) => sourceId === counted.sourceId)
        ?.columns.find(({ columnId }) => columnId === counted.quantityColumnId);
      const unitWord =
        unit?.value.kind === 'quantity' && typeof unit.value.unit === 'string'
          ? unit.value.unit
          : '';
      const days = await countedOf(
        client,
        view,
        storage,
        company,
        counted,
        since,
      );
      const currency = said ? String(said.currency) : 'CAD';
      const minor = minorUnitOf(currency);
      const rate = said ? String(said.rate) : null;
      const unsaid = (end: string) =>
        rate === null || throughAt(end) === undefined;
      const muchBy = (lastDay: string) => {
        const through = throughAt(monthOf(lastDay));
        return days
          .filter(
            ({ day }) =>
              day <= lastDay && (through === undefined || day > through),
          )
          .reduce((sum, { much }) => lessQuantities(sum, [`-${much}`]), '0');
      };
      known.push({
        thing: {
          key: thingKey(null, 'counted', said ? currency : NO_MONEY),
          rule,
          party: null,
          partyName: null,
          account: null,
          currency: said ? currency : null,
          income: false,
          one: {
            kind: 'counted',
            typeId: '',
            id: '',
            name: rule.label,
            from: since,
            to: kept.today,
            billIds: new Set(),
            unsaid,
            // How much in all, and never whose.
            why: (lastDay) => {
              const through = throughAt(monthOf(lastDay));
              return [
                `${plainNumber(muchBy(lastDay))}${unitWord && ` ${unitWord}`}`,
                ...(through === undefined
                  ? []
                  : [`after ${repeatDayWords(through)}`]),
                `up to ${repeatDayWords(lastDay)}${rate === null ? '' : `, at ${amountWords(atPrice('1', rate, minor), currency)!}`}`,
              ].join(' ');
            },
          },
        },
        papers: new Map(),
        monthAt: (end) => end,
        owedAt: (lastDay) => {
          const much = muchBy(lastDay);
          if (/^0(\.0*)?$/u.test(much)) return 0n;
          // Something is there and nobody said the rest: that is asked.
          return unsaid(monthOf(lastDay)) ? 1n : atPrice(much, rate!, minor);
        },
      });
    } else if (rule.done) {
      const [work] = rule.papers as [ExpectedPapers];
      const { done } = rule;
      const taken = kept.takes.flatMap(({ rule: id, thing }) =>
        id === rule.id
          ? (/\|done:([0-9a-f-]{36})\|/u.exec(thing)?.[1] ?? [])
          : [],
      );
      const works = await worksOf(
        client,
        view,
        storage,
        company,
        work,
        done,
        since,
        taken,
      );
      const billType = done.bill.parent?.entityId ?? done.bill.entityId;
      const standing = await standingOf(client, view, company, billType, since);
      const bills = new Map<string, Billed[]>();
      for (const one of await billsOf(
        client,
        view,
        storage,
        company,
        done,
        works.map(({ id }) => id),
      ))
        // A paper that was taken back bills nothing.
        if (standing.get(one.id) !== null)
          bills.set(one.work, [...(bills.get(one.work) ?? []), one]);
      for (const line of works) {
        const party = partyOf(work, line);
        if (
          !party ||
          !line.currency ||
          (done.quantityFieldId && !line.quantity)
        )
          continue;
        const minor = minorUnitOf(line.currency);
        const priced = done.quantityFieldId
          ? { quantity: line.quantity!, price: line.net! }
          : undefined;
        const amount = priced
          ? atPrice(priced.quantity, priced.price, minor)
          : minorOf(line.net!, minor);
        const mine = (bills.get(line.id) ?? []).map(
          (one): WorkBill & PaperRecord => ({
            typeId: billType,
            id: one.id,
            name: one.name ?? 'The paper',
            day: standing.get(one.id) ?? one.day,
            posted: standing.has(one.id),
            amount: minorOf(one.amount ?? '0', minor),
            ...(one.quantity !== null && { quantity: one.quantity }),
          }),
        );
        const name = line.name ?? work.label;
        const standingAt = (lastDay: string) =>
          mine.filter(({ posted, day }) => posted && day <= lastDay);
        known.push({
          thing: {
            key: thingKey(party, `done:${line.id}`, line.currency),
            rule,
            party,
            partyName: line.party_name,
            account: null,
            currency: line.currency,
            income: false,
            one: {
              kind: 'done',
              typeId: work.entityId,
              id: line.id,
              name,
              from: line.day,
              to: line.day,
              billIds: new Set(mine.map(({ id }) => id)),
              why: (lastDay) => {
                const billed = standingAt(lastDay).length;
                return `“${name}” was finished on ${repeatDayWords(line.day)}: ${priced ? `${plainNumber(priced.quantity)} at ${amountWords(minorOf(priced.price, minor), line.currency)!}` : amountWords(amount, line.currency)!}, before tax. ${billed ? `${String(billed)} ${billed === 1 ? 'paper has' : 'papers have'} billed a part of it` : 'No paper that names it is in the books'} on ${repeatDayWords(lastDay)}`;
              },
            },
          },
          papers: new Map(mine.map((one) => [one.id, one])),
          monthAt: (end) =>
            end >= monthOf(line.day) ? monthOf(line.day) : null,
          owedAt: (lastDay) =>
            leftOfWork(
              { amount, ...(priced && { priced }) },
              standingAt(lastDay),
              minor,
            ),
        });
      }
    } else if (rule.books) {
      const booked = await inBooks();
      hand.push(
        ...booked.filter(
          (line) => line.class === 'expense' && line.hand_entry !== null,
        ),
      );
      for (const one of rule.papers) {
        const income = one.side === 'income';
        for (const line of await papersOf(
          client,
          view,
          storage,
          company,
          one,
          booked,
        )) {
          const account = byCode.get(line.code!);
          const party = partyOf(one, line);
          if (!account || !party) continue;
          building(
            rule,
            thingKey(party, account.id, line.currency!),
            income,
          ).papers.set(line.id, paperOf(one, line, true, income));
        }
        if (one.credit) continue;
        // Which account a draft will stand on is not known: it is taken for
        // everything of its party, which asks for less and never twice.
        for (const line of await draftsOf(
          client,
          view,
          storage,
          company,
          one,
          monthsOn(monthOf(kept.today), -MOST_MONTHS_LOOKED_AT),
        ))
          if (line.party !== null)
            waiting.push({
              party: line.party,
              paper: paperOf(one, line, false, income),
            });
      }
    } else
      for (const one of rule.papers)
        for (const line of await recordsOf(
          client,
          view,
          storage,
          company,
          one,
          since,
        )) {
          const currency = one.amount ? line.currency : null;
          building(
            rule,
            thingKey(partyOf(one, line), one.entityId, currency ?? NO_MONEY),
            false,
          ).papers.set(line.id, paperOf(one, line, true));
        }
  // What was drafted stays owed, also when no paper of it is read any more.
  for (const { rule: id, thing } of kept.takes) {
    const rule = rules.find((one) => one.id === id);
    if (rule && !rule.done && !rule.period && !rule.counted)
      building(rule, thing, false);
  }
  for (const { thing, papers } of things.values())
    if (thing.rule.books)
      for (const { party, paper } of waiting)
        if (
          thing.party?.id === party &&
          thing.rule.papers.some(
            ({ entityId, side }) =>
              entityId === paper.typeId && (side === 'income') === thing.income,
          )
        )
          papers.set(paper.id, paper);
  const gone = await archivedOf(
    client,
    view,
    storage,
    company,
    kept.takes.map(({ draft }) => draft),
  );
  const ours = new Set(kept.takes.map(({ draft }) => draft));
  const rows = [...things.values()].flatMap(({ thing, papers }) =>
    rowsOfThing(
      thing,
      papers,
      kept,
      gone,
      hand.filter(
        ({ code, currency, record }) =>
          code === thing.account?.code &&
          currency === thing.currency &&
          !ours.has(record),
      ),
      periods,
    ),
  );
  for (const { thing, papers, monthAt, owedAt } of known)
    rows.push(...rowsOfKnown(thing, papers, monthAt, owedAt, kept, gone));
  const once = onlyOnce(rows, kept);
  if (once.length > EXPECTED_LIMIT) throw new TooMany();
  return { kept, rows: once, words: kept.words };
}

/** The newest entry of each month and month-end whose draft is there. */
function takesOf(
  thing: ExpectedThing,
  kept: Kept,
  gone: ReadonlySet<string>,
): {
  readonly newest: ReadonlyMap<string, Take>;
  readonly takes: readonly ExpectedTake[];
} {
  const minor = minorUnitOf(thing.currency ?? '');
  const live = kept.takes.filter(
    (one) =>
      one.thing === thing.key &&
      one.rule === thing.rule.id &&
      !gone.has(one.draft),
  );
  const newest = new Map<string, Take>();
  for (const one of live)
    if (one.part === 'entry') newest.set(`${one.month} ${one.end}`, one);
  const takes = [...newest.values()].map((one): ExpectedTake => {
    const opposite = live.findLast(({ of }) => of === one.draft);
    return {
      month: one.month,
      end: one.end,
      draftId: one.draft,
      state: one.posted === undefined ? 'draft' : 'posted',
      amount: minorOf(one.posted ?? one.amount, minor),
      drafted: minorOf(one.amount, minor),
      ...(opposite && {
        opposite: {
          draftId: opposite.draft,
          posted: opposite.posted !== undefined,
        },
      }),
      turnedBack: one.turnedBack === true,
    };
  });
  return { newest, takes };
}
/** What a person said of single months: not expected, or from one on. */
function dismissedOf(own: readonly Word[]) {
  const months = new Map<string, boolean>();
  let never: string | undefined;
  for (const { kind, words } of own)
    if (kind === 'month' || (kind === 'hand' && words.is === true))
      months.set(String(words.month), words.is === true);
    else if (kind === 'good')
      never = words.is === true ? String(words.month) : undefined;
  return {
    dismissed: new Set(
      [...months].flatMap(([month, is]) => (is ? [month] : [])),
    ),
    ...(never !== undefined && { never }),
  };
}
/** The rows of finished work, or of a paper that says its days. */
function rowsOfKnown(
  thing: ExpectedThing,
  papers: ReadonlyMap<string, PaperRecord & CamePaper>,
  monthAt: (end: string) => string | null,
  owedAt: (lastDay: string) => bigint,
  kept: Kept,
  gone: ReadonlySet<string>,
): readonly FoundRow[] {
  const { newest, takes } = takesOf(thing, kept, gone);
  const own = kept.words.filter(
    (word) => word.rule === thing.rule.id && word.thing === thing.key,
  );
  const rows = owedRows({
    today: kept.today,
    closedThrough: kept.closedThrough,
    booksStart: kept.booksStart,
    from:
      thing.one?.kind === 'counted'
        ? 0n
        : minorOf(thing.rule.numbers.from, minorUnitOf(thing.currency!)),
    monthAt,
    owedAt,
    papers: [...papers.values()],
    takes,
    ...dismissedOf(own),
  });
  return rows
    .map((row) =>
      row.state === 'missing' && thing.one?.unsaid?.(row.end)
        ? { ...row, state: 'look' as const, amount: null }
        : row,
    )
    .map((row) => {
      const take = row.take && newest.get(`${row.month} ${row.end}`);
      return {
        rowId: rowIdOf(thing, row),
        thing,
        row,
        papers,
        ...(take && { take }),
      };
    });
}

const RANK = { period: 0, done: 1, counted: 2, repeats: 3 } as const;
const rankOf = ({ thing }: FoundRow) => RANK[thing.one?.kind ?? 'repeats'];
/** The account a cost goes to: its own, or the one a person chose for it. */
export const costAccountOf = (
  thing: ExpectedThing,
  { words, accounts }: Pick<Kept, 'words' | 'accounts'>,
): ExpectedAccount | null => {
  if (thing.account) return thing.account;
  const said = scopesOf(thing)
    .map((scope) =>
      words.findLast(
        (one) =>
          one.kind === 'cost' &&
          one.rule === thing.rule.id &&
          one.thing === scope,
      ),
    )
    .find((one) => one !== undefined)?.words.code;
  return accounts.find(({ code, active }) => active && code === said) ?? null;
};
/**
 * One thing is asked for once, whichever way it is known: what a paper says of
 * its days goes before finished work, and that before what repeats. They are one
 * thing where they are of one party, for one month, at one month-end, and on one
 * account or on one that is not known. What has an entry already stays, and the
 * others go: a second entry for it is never offered.
 */
function onlyOnce(rows: readonly FoundRow[], kept: Kept): readonly FoundRow[] {
  const LIVE: ReadonlySet<ExpectedRow['state']> = new Set([
    'drafted',
    'overtaken',
    'stands',
    'both',
  ]);
  const covers = (found: FoundRow, month: string) =>
    found.thing.one?.kind === 'period'
      ? monthOf(found.thing.one.from) <= month && found.thing.one.to >= month
      : found.row.month === month;
  const same = (a: FoundRow, b: FoundRow) => {
    if (
      a.thing.party === null ||
      a.thing.party.id !== b.thing.party?.id ||
      a.row.end !== b.row.end ||
      a.thing.currency !== b.thing.currency ||
      !(covers(a, b.row.month) || covers(b, a.row.month))
    )
      return false;
    const [one, other] = [
      costAccountOf(a.thing, kept),
      costAccountOf(b.thing, kept),
    ];
    return one === null || other === null || one.id === other.id;
  };
  return rows.filter((one) => {
    if (LIVE.has(one.row.state) || one.row.state === 'dismissed') return true;
    return !rows.some(
      (other) =>
        other !== one &&
        other.row.state !== 'dismissed' &&
        rankOf(other) !== rankOf(one) &&
        (LIVE.has(other.row.state) || rankOf(other) < rankOf(one)) &&
        same(one, other),
    );
  });
}

function rowsOfThing(
  thing: ExpectedThing,
  papers: ReadonlyMap<string, PaperRecord & CamePaper>,
  kept: Kept,
  gone: ReadonlySet<string>,
  hand: readonly Booked[],
  periods: ReadonlyMap<string, { readonly from: string; readonly to: string }>,
): readonly FoundRow[] {
  const minor = minorUnitOf(thing.currency ?? '');
  const mine = kept.words.filter(({ rule }) => rule === thing.rule.id);
  const own = mine.filter((word) => word.thing === thing.key);
  const said = scopesOf(thing)
    .map((scope) =>
      mine.findLast((one) => one.kind === 'numbers' && one.thing === scope),
    )
    .find((one) => one !== undefined);
  const numbers = numbersIn(
    (said?.words as unknown as BoundExpected['numbers'] | undefined) ??
      thing.rule.numbers,
    minor,
  );
  const others = new Set<string>();
  const months = new Map<string, string>();
  for (const { kind, words } of own)
    if (kind === 'paper') months.set(String(words.paper), String(words.month));
    else if (kind === 'hand' && words.is !== true)
      others.add(String(words.entry));
  const { newest, takes } = takesOf(thing, kept, gone);
  return expectedRows({
    numbers,
    today: kept.today,
    closedThrough: kept.closedThrough,
    booksStart: kept.booksStart,
    papers: [...papers.values()].map((one) => {
      const month = months.get(one.id);
      const period = periods.get(one.id);
      return {
        ...one,
        ...(month !== undefined && { said: month }),
        ...(period && { period }),
      };
    }),
    takes,
    ...dismissedOf(own),
    hand: hand
      .filter(({ hand_entry }) => !others.has(hand_entry!))
      .map((one): HandEntry => ({
        entry: one.hand_entry!,
        day: one.hand_day!,
        amount: minorOf(one.hand_net!, minor),
      })),
  }).map((row) => {
    const take = row.take && newest.get(`${row.month} ${row.end}`);
    return {
      rowId: rowIdOf(thing, row),
      thing,
      row,
      papers,
      ...(take && { take }),
    };
  });
}

// ---- In words ----------------------------------------------------------------

export const amountWords = (
  amount: bigint | null,
  currency: string | null,
): string | null =>
  amount === null || currency === null
    ? null
    : `${currency} ${moneyText(fromMinor(amount, minorUnitOf(currency)))}`;
/** Why it is expected, without a name. */
export function whyWords({ thing, row, papers }: FoundRow): string {
  if (thing.one) return thing.one.why(endOfMonth(row.end));
  const { why } = row;
  const last = why.came
    .flatMap(({ paperIds }) => paperIds)
    .map((id) => papers.get(id)!)
    .sort((a, b) => (a.day < b.day ? -1 : 1))
    .at(-1);
  const average = amountWords(why.average, thing.currency);
  return [
    `It came in ${String(why.came.length)} of the ${String(why.looked)} months before`,
    ...(average ? [`${average} on average of those that came`] : []),
    ...(last ? [`the last one is of ${repeatDayWords(last.day)}`] : []),
  ].join(', ');
}
export function noteWords(found: FoundRow, kept: Kept): string | null {
  const { row, thing, papers, take } = found;
  const paper = row.paper && papers.get(row.paper.id);
  const named =
    paper &&
    `“${paper.name}” of ${repeatDayWords(paper.day)}${paper.amount === null ? '' : `, ${amountWords(paper.amount, thing.currency)!}`}`;
  const carried =
    row.month < row.end && !thing.one
      ? `${monthWords(row.month)}’s own is still not here on ${repeatDayWords(endOfMonth(row.end))}. `
      : '';
  const back = `turns back on ${repeatDayWords(monthsOn(row.end, 1))}`;
  const says: Readonly<Record<ExpectedRow['state'], string | null>> = {
    missing: thing.income
      ? 'Nothing is drafted for income: your company makes this one itself.'
      : named
        ? `${named} is dated later. The entry goes into this month all the same, and the difference falls into the later one.`
        : null,
    both: `${named ?? 'The paper'} is in this month, and so is our entry ${String(take?.entry ?? '')}. Draft the opposite, so that it counts once.`,
    overtaken: `${named ?? 'The paper'} came in this month. The draft cannot be posted. Reopen it if it is marked ready, and archive it.`,
    look: thing.one?.unsaid
      ? `Say with “What is regular here” what one costs on average, and up to which day it stood in the books on ${repeatDayWords(endOfMonth(row.end))}. Nothing can be drafted before.`
      : `${row.hand?.length === 1 ? 'An entry' : 'Entries'} by hand on this account may be it: ${(row.hand ?? []).map((one) => `entry ${one.entry} of ${repeatDayWords(one.day)}, ${amountWords(one.amount, thing.currency)!}`).join('; ')}. Say whether it is.`,
    here: `${named ?? 'It'} is here and not in the books. Post it.`,
    soon: 'Its usual day has passed. It can be drafted once the month has ended.',
    drafted: `The draft is made. A person posts it; it ${back}.${named ? ` ${named} has come since, in a later month.` : ''}`,
    stands: `${take?.turnedBack ? `It was turned back on ${repeatDayWords(monthsOn(row.end, 1))}` : kept.today > endOfMonth(row.end) ? `It waits to be turned back on ${repeatDayWords(monthsOn(row.end, 1))}` : `It ${back}`}.${named ? ` ${named} has come since.` : ''}`,
    dismissed: null,
  };
  const repeats =
    thing.account && kept.repeated.includes(thing.account.code)
      ? ` A journal that repeats uses account ${thing.account.code} too.`
      : '';
  return `${carried}${says[row.state] ?? ''}${repeats}`.trim() || null;
}
/** A quantity without the zeros at its end. */
const plainNumber = (text: string) =>
  text.includes('.') ? text.replace(/0+$/u, '').replace(/\.$/u, '') : text;
/** Whether one press can draft something for it. */
export const canDraft = ({ row, thing }: FoundRow): boolean =>
  !thing.income &&
  (thing.account !== null || thing.one !== undefined) &&
  thing.currency !== null &&
  row.amount !== null &&
  row.amount > 0n &&
  (row.state === 'missing' ||
    (row.state === 'both' && row.take?.opposite === undefined));

function valuesOf(
  found: FoundRow,
  kept: Kept,
  journalType: string | undefined,
): Record<string, string | null> {
  const { row, thing, papers, take } = found;
  const minor = minorUnitOf(thing.currency ?? '');
  const money = (amount: bigint | null) =>
    amount === null || thing.currency === null
      ? null
      : fromMinor(amount, minor);
  const last =
    (thing.one?.kind === 'counted' ? undefined : thing.one) ??
    (row.paper && papers.get(row.paper.id)) ??
    row.why.came
      .flatMap(({ paperIds }) => paperIds)
      .map((id) => papers.get(id)!)
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .at(-1);
  return {
    [EXPECTED.rule]: expectedRuleOption(thing.rule.id),
    [EXPECTED.with]: thing.partyName,
    [EXPECTED.withRecord]: thing.party
      ? `${thing.party.typeId} ${thing.party.id}`
      : null,
    [EXPECTED.account]: thing.account
      ? `${thing.account.code} ${thing.account.label}`
      : null,
    [EXPECTED.month]: monthWords(row.month),
    [EXPECTED.day]: endOfMonth(row.end),
    [EXPECTED.state]: EXPECTED_STATES[row.state],
    [EXPECTED.amount]: money(row.amount),
    [EXPECTED.currency]: thing.currency,
    [EXPECTED.lowest]: money(row.why.lowest),
    [EXPECTED.highest]: money(row.why.highest),
    [EXPECTED.why]: whyWords(found),
    [EXPECTED.last]: last?.name ?? null,
    [EXPECTED.lastRecord]: last ? `${last.typeId} ${last.id}` : null,
    [EXPECTED.draft]: take
      ? take.entry === undefined
        ? 'Draft'
        : `Entry ${String(take.entry)}`
      : null,
    [EXPECTED.draftRecord]:
      take && journalType ? `${journalType} ${take.draft}` : null,
    [EXPECTED.note]: noteWords(found, kept),
    [EXPECTED.can]: canDraft(found) ? 'yes' : 'no',
  };
}

registerEngineSourceReader({
  provider: EXPECTED_PROVIDER,
  prepare: async ({
    view,
    company,
    pool,
    partIds,
    declared,
  }): Promise<EngineRelation> => {
    const storage = await storageOf(pool, view);
    const asked = expectedOf(view.projections.surface.payload)
      .map(({ id }) => id)
      .filter((id) => partIds.includes(expectedPartId(id)));
    if (!asked.length) return { kind: 'rows', rows: [] };
    const found = await readExpected(
      reachOfPage(pool, view),
      view,
      storage,
      company,
      asked,
    ).catch((error: unknown) => {
      if ((error as Error).message === 'ledger.unavailable')
        return 'kept back' as const;
      throw error;
    });
    // The database asks the right to the journal again, and says no more.
    if (found === 'kept back') return { kind: 'rows', rows: [], partly: true };
    if (!found) return { kind: 'tooMany' };
    const journal = journalShapeOf(view, storage)?.entityId;
    const columns = new Set(declared?.columns.map(({ columnId }) => columnId));
    return {
      kind: 'rows',
      rows: found.rows.map((one) => ({
        rowId: one.rowId,
        values: Object.fromEntries(
          Object.entries(valuesOf(one, found.kept, journal)).filter(
            ([columnId]) => !declared || columns.has(columnId),
          ),
        ),
      })),
    };
  },
});

/**
 * ACCRUE-1: what came, what was said and what was drafted, read once for a page
 * or, under the company's key, for a press; the arithmetic is
 * `no-bill-yet-work.ts`. The lines are those every report reads (0417), so the gate
 * of the statements is asked again by the database. Who may be told is asked
 * before, of everything a rule rests on (`restsOfNoBillYet`). It writes nothing.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import {
  noBillYetOf,
  fromMinor,
  minorOf,
  numbersIn,
  type BoundNoBillYet,
  type NoBillYetDone,
  type NoBillYetPapers,
} from '../../canonical-model/src/no-bill-yet.js';
import {
  NO_BILL_YET,
  NO_BILL_YET_LIMIT,
  NO_BILL_YET_PROVIDER,
  NO_BILL_YET_STATES,
  noBillYetPartId,
  noBillYetRuleOption,
} from '../../canonical-model/src/no-bill-yet-source.js';
import {
  atPrice,
  earnedThrough,
  endOfMonth,
  noBillYetRows,
  firstOpenMonth,
  leftOfWork,
  lessQuantities,
  likeWork,
  MOST_MONTHS_LOOKED_AT,
  owedRows,
  mayBe,
  owedAfter,
  owedBeside,
  paidBefore,
  standsAt,
  type CamePaper,
  type DaysPaper,
  type NoBillYetRow,
  type NoBillYetTake,
  type HandEntry,
  type PaidOnce,
  type PaidRecord,
  type SaidByHand,
  type Stood,
  type StoodBefore,
  type WorkBill,
  type WorkFacts,
} from '../../canonical-model/src/no-bill-yet-work.js';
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
import { calendarOfMoment, type DaySpans } from './day-spans.js';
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
import { UNTITLED_RECORD } from './record-labels.js';
import { recordNameSql } from './record-name-sql.js';
import {
  finalTargets,
  readMergeDocuments,
  standingMerges,
} from './record-merge-state.js';
import { journalShapeOf } from './repeating-journals.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

/** How the two logins of a read are reached: on their own, or inside the one
 * transaction of a press. */
export interface NoBillYetReach {
  readonly login: <T>(read: (client: PoolClient) => Promise<T>) => Promise<T>;
  readonly tables: <T>(read: (client: PoolClient) => Promise<T>) => Promise<T>;
  /** Take the company's key first, so that nobody says or takes meanwhile. */
  readonly locking: boolean;
}
export const reachOfPage = (
  pool: Pool,
  view: RequestRuntimeView,
): NoBillYetReach => ({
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
): NoBillYetReach => ({
  login: (read) => read(client),
  tables: (read) => withModuleRuntimeRole(client, () => read(client)),
  locking,
});

export interface NoBillYetAccount {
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
    | 'hand'
    | 'apart';
  readonly words: Readonly<Record<string, string | number | boolean>>;
  readonly on: string;
}
export interface Take {
  /** The form it was pressed on, and by whom. */
  readonly form: string;
  readonly by: string;
  readonly rule: string;
  readonly thing: string;
  /** As it was taken: its party may have been merged into another since. */
  readonly takenAs: string;
  readonly month: string;
  readonly end: string;
  /** What was taken for a month before this one was settled by then. */
  readonly openFrom: string;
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
    /** Its job and its marks, by the kind of mark. */
    readonly marks: Readonly<Record<string, string>>;
  }[];
}
export interface Kept {
  readonly today: string;
  /** What its books are mostly kept in; null before the first entry. */
  readonly currency: string | null;
  readonly booksStart: string | null;
  readonly closedThrough: string | null;
  readonly ofGoods: readonly string[];
  readonly accounts: readonly NoBillYetAccount[];
  readonly repeated: readonly string[];
  /** Entries by hand that were turned back, by their number: on which day. */
  readonly back: Readonly<Record<string, string>>;
  readonly words: readonly Word[];
  readonly takes: readonly Take[];
}

/** One thing that is kept apart: who, on which account, in which currency. */
export interface NoBillYetThing {
  readonly key: string;
  readonly rule: BoundNoBillYet;
  readonly party: { readonly typeId: string; readonly id: string } | null;
  readonly partyCalled: string | null;
  readonly account: NoBillYetAccount | null;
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
    /** Why less of it is owed than was drafted, where no paper says it. */
    readonly less?: (lastDay: string) => string;
    /** Papers in the books at that day that were taken back since, and for
     * which this one may stand; null: none. */
    readonly before?: (lastDay: string) => string | null;
    /** What stood there and may be this very cost, where nobody can know it. */
    readonly unsure?: (lastDay: string) => Unsure | null;
    /** What would be owed at that day without what is the same, or may be. */
    readonly without?: (lastDay: string) => bigint | null;
    /** What a person may say of each of those, whether it was taken off or not. */
    readonly answers?: (lastDay: string) => readonly Answer[];
    /** What is said beside the amount: what was taken off, or what was not. */
    readonly beside?: (lastDay: string) => string | null;
    readonly from: string;
    readonly to: string;
    /** The papers that name it. */
    readonly billIds: ReadonlySet<string>;
  };
}
export interface Unsure {
  readonly says: string;
  /** What to do where it is another cost, and where it is the same one. */
  readonly other: string;
  readonly same?: string;
}
/** That one of them is something else, by what it is kept as. */
interface Answer {
  readonly key: string;
  readonly label: string;
  /** What to do where it turns out to be wrong: no answer takes it back. */
  readonly back: string;
}
/** A paper by its record, as a page may open it. */
export interface PaperRecord {
  readonly typeId: string;
  readonly id: string;
  readonly name: string;
  /** Its own, where it is another one than the thing's. */
  readonly currency?: string;
}
/** An entry by hand, with the account it stands on. */
export interface HandOn extends HandEntry {
  readonly code: string;
}
export interface FoundRow {
  readonly rowId: string;
  readonly thing: NoBillYetThing;
  readonly row: NoBillYetRow;
  readonly papers: ReadonlyMap<string, PaperRecord & CamePaper>;
  readonly take?: Take;
  /** Entries by hand that may be it, on whatever account, where nobody said yet
   * on which account it is. */
  readonly maybe?: readonly HandOn[];
  /** The other ways it is known: they are not asked for beside this row. */
  readonly also?: readonly FoundRow[];
  /** Papers of the same party on the same account, in another currency. */
  readonly foreign?: readonly PaperRecord[];
}
export interface NoBillYet {
  readonly kept: Kept;
  readonly rows: readonly FoundRow[];
  readonly words: readonly Word[];
  /** The oldest month that is still owed, or in a month that is open. */
  readonly openFrom: string;
}
/** More is behind it than one read may tell. */
export const TOO_MUCH = 'tooMuch';
export const TOO_MUCH_WORDS =
  'More is behind “Expected and not here” than one page can work out, so nothing can be drafted or posted from it. In Customize, look back over fewer months, start from a higher amount, or choose the stages that count. Closing the months that are done helps too.';

export const minorUnitOf = (currency: string): number =>
  (CURRENCY_MINOR_UNITS_V0 as Readonly<Record<string, number>>)[currency] ?? 2;
const NO_MONEY = '-';
/** What is known by itself is known by that alone: by no party, no currency and
 * no month, for each of those can be corrected after its entry was made. */
const knownKey = (what: string) => `${NO_MONEY}|${what}|${NO_MONEY}`;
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
/** A record of which a person said that it is another cost than this thing. */
const recordKey = (id: string) => `record:${id}`;
/** Of a paper: it is for no work that the rule tells of. */
const noWorkKey = (id: string) => `${recordKey(id)}:none`;
/** Of a pay record: it was not in the books at the end of this month, and so at
 * no month-end before it. */
const notInBooksKey = (id: string, end: string) => `${recordKey(id)}:${end}`;
/** The scopes a word may stand for, the closest first. */
export const scopesOf = (thing: NoBillYetThing): readonly string[] => [
  thing.key,
  ...(thing.party ? [`party ${thing.party.typeId} ${thing.party.id}`] : []),
  ...(thing.account ? [`account ${thing.account.id}`] : []),
  '',
];
/** `nth`: the draft of a second entry that stands for the same. */
const rowIdOf = (
  { key, rule }: NoBillYetThing,
  { month, end }: Pick<NoBillYetRow, 'month' | 'end'>,
  nth?: string,
) =>
  createHash('sha256')
    .update(JSON.stringify([rule.id, key, month, end, ...(nth ? [nth] : [])]))
    .digest('hex')
    .slice(0, 40);

const HERE =
  'tenant_id=north_star_internal.trusted_tenant_id() AND x.environment_id=north_star_internal.trusted_environment_id()';

/** A type's table with its party's name, for a statement. */
function tableOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  papers: NoBillYetPapers,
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
    // The first day it was archived, it or the record it is of.
    archivedAt: `least(${[
      `x.${q(entity.archive.archivedAtColumn)}`,
      ...(parent ? [`h.${q(parent.archive.archivedAtColumn)}`] : []),
    ].join(',')})`,
    live: [
      `x.${q(entity.archive.archivedAtColumn)} IS NULL`,
      ...(parent ? [`h.${q(parent.archive.archivedAtColumn)} IS NULL`] : []),
    ].join(' AND '),
    selected: `${id}::text AS id,${partyId}::text AS party,${party?.sql ?? 'NULL::text'} AS party_called,${own?.sql ?? 'NULL::text'} AS name`,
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
  readonly party_called: string | null;
  readonly name: string | null;
  readonly day: string;
  readonly code: string | null;
  readonly currency: string | null;
  readonly net: string | null;
  readonly stood?: Stood;
  /** It was booked before the books are read, and taken back since. */
  readonly older?: true;
}
/** The day of what was booked before the books are read. */
const BEFORE = '0001-01-01';
class TooMany extends Error {}
/** More papers than this behind one list are not told in part. */
const PAPERS_MOST = 100_000;
const limited = <T>(rows: readonly T[]) => {
  if (rows.length > PAPERS_MOST) throw new TooMany();
  return rows;
};

/** What the books hold of one record on one account, day by day. */
interface Booked {
  readonly type: string;
  readonly record: string;
  readonly code: string;
  readonly class: string;
  readonly currency: string;
  /** Written by hand: the number of the entry. */
  readonly hand: string | null;
  readonly days: readonly string[];
  readonly nets: readonly string[];
  /** The first of these days takes it back: it was booked before them all. */
  readonly older: boolean;
}
interface Books {
  readonly booked: readonly Booked[];
  /** Papers by where they stood after each day something was booked on them. One
   * that is not told of stands in no books. */
  readonly standing: ReadonlyMap<string, Stood>;
}
/** The lines of the books, read once, by the reader every report has: those on
 * cost and income accounts by the record they came from, and of these types what
 * stood of each paper. A record with a line on an account of goods is left out.
 * What takes a paper back is dated on the day of the press, so it is read day by
 * day: until then the paper stood. */
async function booksOf(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  { ofGoods }: Kept,
  since: string,
  billTypes: readonly string[],
): Promise<Books> {
  const { rows } = await client.query<Booked & { stands: string[] | null }>(
    `WITH l AS MATERIALIZED (SELECT from_type,from_record,code,class,currency,day,net,how,entry,takes_back='yes' AS back
        FROM north_star_internal.ledger_source_lines($1,$2,$3,$4,$5::date,'9999-12-31'::date) WHERE from_record IS NOT NULL),
      goods AS (SELECT DISTINCT from_type,from_record FROM l WHERE code=ANY($6::text[])),
      hands AS (SELECT from_type,from_record,min(entry) AS hand FROM l WHERE how='manual' GROUP BY 1,2),
      d AS (SELECT from_type,from_record,code,class,currency,day,sum(net) AS net,bool_and(back) AS back FROM l
        WHERE class IN ('expense','income') AND how IN ('posting','reversal','manual') GROUP BY 1,2,3,4,5,6 HAVING sum(net)<>0),
      b AS (SELECT from_type,from_record,code,currency,day,sum(net) AS net,bool_and(back) AS back
        FROM l WHERE from_type=ANY($7::text[]) GROUP BY 1,2,3,4,5),
      -- One that was booked before these days starts with what is taken back.
      s AS (SELECT from_type,from_record,day,first_value(back) OVER w AS older,
          sum(net) OVER w-CASE WHEN first_value(back) OVER w THEN first_value(net) OVER w ELSE 0 END AS net
        FROM b WINDOW w AS (PARTITION BY from_type,from_record,code,currency ORDER BY day)),
      t AS (SELECT from_type,from_record,day,bool_or(net<>0) AS stands,bool_or(older) AS older FROM s GROUP BY 1,2,3)
     (SELECT d.from_type AS type,d.from_record::text AS record,d.code,d.class,d.currency,h.hand,
        array_agg(d.day::text ORDER BY d.day) AS days,array_agg(d.net::text ORDER BY d.day) AS nets,(array_agg(d.back ORDER BY d.day))[1] AS older,NULL::text[] AS stands
       FROM d LEFT JOIN hands h USING (from_type,from_record)
      WHERE NOT EXISTS (SELECT FROM goods g WHERE (g.from_type,g.from_record)=(d.from_type,d.from_record))
      GROUP BY 1,2,3,4,5,6 LIMIT ${String(PAPERS_MOST + 1)})
     UNION ALL
     (SELECT from_type,from_record::text,NULL,NULL,NULL,NULL,array_agg(day::text ORDER BY day),NULL,bool_or(older),
        array_agg(CASE WHEN stands THEN '1' ELSE '0' END ORDER BY day) FROM t GROUP BY 1,2 LIMIT ${String(PAPERS_MOST + 1)})`,
    [
      company,
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
      since,
      ofGoods,
      billTypes,
    ],
  );
  const booked = limited(rows.filter(({ stands }) => !stands));
  const standing = limited(rows.filter(({ stands }) => stands));
  return {
    booked,
    standing: new Map(
      standing.map(({ record, days, stands, older }) => [
        record,
        [
          ...(older ? [{ day: BEFORE, amount: 1n }] : []),
          ...days.map((day, i) => ({ day, amount: BigInt(stands![i]!) })),
        ],
      ]),
    ),
  };
}
/** What stood after each of the days, in minor units. */
function stoodOf(
  { days, nets, currency, older }: Booked,
  sign: 1n | -1n = 1n,
): Stood {
  const minor = minorUnitOf(currency);
  const moved = nets.map((net) => sign * minorOf(net, minor));
  let amount = older ? -moved[0]! : 0n;
  return [
    ...(older ? [{ day: BEFORE, amount }] : []),
    ...days.map((day, i) => {
      amount += moved[i]!;
      return { day, amount };
    }),
  ];
}
/** An entry by hand on one account, as it stood. */
function handOf(
  line: Booked,
  back: Kept['back'],
): HandOn & { readonly currency: string } {
  const stood = stoodOf(line);
  const turned = back[line.hand!];
  return {
    code: line.code,
    currency: line.currency,
    entry: line.hand!,
    day: line.days[0]!,
    amount: stood[0]!.amount,
    stood: turned ? [...stood, { day: turned, amount: 0n }] : stood,
  };
}
/** The papers of a type behind these lines, each with its party. */
async function papersOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: NoBillYetPapers,
  booked: readonly Booked[],
): Promise<readonly Line[]> {
  const table = tableOf(view, storage, one);
  const lines = booked.filter(
    (line) =>
      line.type === one.entityId &&
      line.hand === null &&
      line.class === (one.side === 'income' ? 'income' : 'expense'),
  );
  if (!table || !lines.length) return [];
  const { rows } = await client.query<
    Pick<Line, 'id' | 'party' | 'party_called' | 'name'>
  >(
    `SELECT ${table.selected} FROM ${table.from} WHERE ${table.where} AND ${table.id}=ANY($2::uuid[])`,
    [company, [...new Set(lines.map(({ record }) => record))]],
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return lines.flatMap((line) => {
    const paper = byId.get(line.record);
    if (!paper) return [];
    const stood = stoodOf(line, one.side === 'income' ? -1n : 1n);
    // One day alone needs no history.
    const amount = stood.findLast((at) => at.amount !== 0n)!.amount;
    return [
      {
        ...paper,
        day: stood[0]!.day,
        code: line.code,
        currency: line.currency,
        net: fromMinor(amount, minorUnitOf(line.currency)),
        ...(stood.length > 1 && { stood }),
        ...(line.older && { older: true as const }),
      },
    ];
  });
}
/** Papers of a type that stand in no books yet, dated since a day. */
async function draftsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: NoBillYetPapers,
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
  one: NoBillYetPapers,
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
interface Work extends Omit<Line, 'day'> {
  readonly day: string | null;
  readonly quantity: string | null;
  readonly archived: boolean;
  /** In a stage that counts, and naming no goods. */
  readonly counts: boolean;
  readonly archived_on: string | null;
  readonly called_off: boolean;
}
/** A moment as a day of the company. */
const dayOfMoment = (
  moment: string,
  spans: DaySpans | undefined,
  zone: string,
  boundary: string,
) => {
  const its = calendarOfMoment(
    moment,
    spans,
    `${zone}::text`,
    `${boundary}::text`,
  );
  return `to_char((${moment} AT TIME ZONE ${its.zone}-${its.boundary}::interval)::date,'YYYY-MM-DD')`;
};
async function worksOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: NoBillYetPapers,
  done: NoBillYetDone,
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
  const counts = [
    state
      ? `(${state} IS NULL OR NOT ${state}=ANY($4::text[]))`
      : '$4::text[] IS NOT NULL',
    state
      ? `($5::text[] IS NULL OR coalesce(${state}=ANY($5::text[]),false))`
      : '($5::text[] IS NULL OR true)',
    ...done.itemRelationIds.map(
      (id) => `${table.linked(id) ?? 'NULL'} IS NULL`,
    ),
  ].join(' AND ');
  const [calendar] = await companyDays(client, [company]);
  const off = state ? `coalesce(${state}=ANY($4::text[]),false)` : 'false';
  // One that was drafted for is read whatever became of it: its entry stands.
  // One that was archived or called off may have been entered again.
  const { rows } = await client.query<Work>(
    `SELECT ${table.selected},to_char(${table.day},'YYYY-MM-DD') AS day,NULL AS code,${money}::text AS net,
        ${'code' in currency ? '$6::text' : `coalesce(${table.column(currency.fieldId) ?? 'NULL'}::text,$6::text)`} AS currency,
        ${table.column(done.quantityFieldId) ?? 'NULL'}::text AS quantity,NOT (${table.live}) AS archived,(${counts}) AS counts,
        ${dayOfMoment(table.archivedAt, calendar!.spans, '$7', '$8')} AS archived_on,${off} AS called_off
       FROM ${table.from} WHERE ${table.where}
        AND (${table.id}=ANY($3::uuid[]) OR (${table.day}>=$2::date AND ${money} IS NOT NULL AND (NOT (${table.live}) OR ${off} OR ${counts})))
      LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      since,
      ids,
      cancelledStagesIn(view, storage, staged),
      done.stateIds ?? null,
      'code' in currency ? currency.code : null,
      calendar!.zone,
      calendar!.boundary,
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
  readonly currency: string | null;
  /** By its stage: in the books, or taken back. */
  readonly booked: boolean;
  readonly void: boolean;
}
async function billsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  { bill }: NoBillYetDone,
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
  const stage = table.column(bill.stageFieldId) ?? 'NULL::text';
  const { rows } = await client.query<Billed>(
    `SELECT ${work}::text AS work,${id}::text AS id,${named?.sql ?? 'NULL::text'} AS name,to_char(${table.day},'YYYY-MM-DD') AS day,
        sum(${table.column(bill.amountFieldId) ?? 'NULL::numeric'})::text AS amount,
        CASE WHEN count(*)=count(${table.column(bill.quantityFieldId) ?? 'NULL'}) THEN sum(${table.column(bill.quantityFieldId) ?? 'NULL::numeric'}) END::text AS quantity,
        ${table.column(bill.currencyFieldId) ?? 'NULL'}::text AS currency,
        coalesce(${stage}=ANY($3::text[]),false) AS booked,coalesce(${stage}=$4,false) AS void
       FROM ${table.from} ${named ? named.on(id, '$1') : ''}
      WHERE ${table.where} AND ${table.live} AND ${work}=ANY($2::uuid[]) GROUP BY 1,2,3,4,7,8,9 LIMIT ${String(PAPERS_MOST + 1)}`,
    [company, works, bill.bookedStageIds, bill.voidStageId],
  );
  return limited(rows);
}
/** Papers of these suppliers that name no work at all, each with what it comes
 * to: one may be for a work all the same. */
async function namelessOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  { bill }: NoBillYetDone,
  parties: readonly string[],
  since: string,
): Promise<readonly (Omit<Line, 'code'> & { readonly net: string })[]> {
  const paperId = bill.parent?.entityId ?? bill.entityId;
  const { paperQueryId, ...party } = bill.party;
  const table = tableOf(view, storage, {
    entityId: bill.entityId,
    label: '',
    listQueryId: bill.listQueryId,
    dayFieldId: bill.dayFieldId,
    party,
    ...(bill.parent && {
      parent: { ...bill.parent, listQueryId: paperQueryId },
    }),
  });
  const work = table?.linked(bill.relationId);
  const whose = table?.linked(party.relationId);
  const amount = table?.column(bill.amountFieldId);
  const paper = storage.entities.find((e) => e.entityId === paperId);
  if (!table?.day || !work || !whose || !amount || !paper || !parties.length)
    return [];
  const named = recordNameSql(view, storage, paperId, 'w');
  const id = `${bill.parent ? 'h' : 'x'}.${q(paper.recordIdentity.column)}`;
  const { rows } = await client.query<Omit<Line, 'code'> & { net: string }>(
    `SELECT ${id}::text AS id,${whose}::text AS party,NULL AS party_called,${named?.sql ?? 'NULL::text'} AS name,to_char(${table.day},'YYYY-MM-DD') AS day,
        ${table.column(bill.currencyFieldId) ?? 'NULL'}::text AS currency,sum(${amount})::text AS net
       FROM ${table.from} ${named ? named.on(id, '$1') : ''}
      WHERE ${table.where} AND ${table.live} AND ${whose}=ANY($2::uuid[]) AND ${table.day}>=$3::date
      GROUP BY 1,2,4,5,6 HAVING count(${work})=0 AND sum(${amount})>0 LIMIT ${String(PAPERS_MOST + 1)}`,
    [company, parties, since],
  );
  return limited(rows);
}
/** The days these papers say they are for. */
async function periodsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  one: NoBillYetPapers,
  period: NonNullable<BoundNoBillYet['period']>,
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
  counted: NonNullable<BoundNoBillYet['counted']>,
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
interface Paid extends PaidRecord {
  readonly id: string;
  readonly name: string | null;
}
/** What these records say: up to which day it is paid, and since when that is in
 * the books. A day that is paid later leaves the month before it as it was. One
 * that is archived or called off by now is told of as that. */
async function paidThrough(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  paid: NoBillYetPapers & { readonly onFieldId: string },
): Promise<readonly Paid[]> {
  const table = tableOf(view, storage, paid);
  const on = table?.column(paid.onFieldId);
  if (!table?.day || !on) return [];
  const state = table.column(stageFieldOf(view, paid.entityId));
  const [calendar] = await companyDays(client, [company]);
  const off = state ? `coalesce(${state}=ANY($2::text[]),false)` : 'false';
  const { rows } = await client.query<
    Omit<Paid, 'gone'> & { archived_on: string | null; called_off: boolean }
  >(
    `SELECT ${table.selected},to_char(${table.day},'YYYY-MM-DD') AS through,to_char(${on},'YYYY-MM-DD') AS "on",
        ${dayOfMoment(table.archivedAt, calendar!.spans, '$3', '$4')} AS archived_on,${off} AS called_off FROM ${table.from}
      WHERE ${table.where} AND ${table.day} IS NOT NULL AND ${on} IS NOT NULL AND $2::text[] IS NOT NULL LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      cancelledStagesIn(view, storage, paid.entityId),
      calendar!.zone,
      calendar!.boundary,
    ],
  );
  return limited(rows).map(
    ({ id, name, through, on: since, archived_on, called_off }) => ({
      id,
      name,
      through,
      on: since,
      ...((called_off || archived_on !== null) && {
        gone: called_off ? null : archived_on,
      }),
    }),
  );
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

type Stated = PaperRecord & DaysPaper;
interface Building {
  readonly thing: NoBillYetThing;
  readonly papers: Map<string, PaperRecord & CamePaper>;
}

/** Of the types the rules name as a party: which record each one that was merged
 * away became. Restoring it takes that back. */
async function mergedParties(
  reach: NoBillYetReach,
  storage: StorageTargetPayloadV1,
  rules: readonly BoundNoBillYet[],
): Promise<Merged> {
  const found = new Map<string, string>();
  for (const typeId of new Set(
    rules.flatMap(({ papers }) =>
      papers.flatMap(({ party }) => party?.entityId ?? []),
    ),
  )) {
    const entity = storage.entities.find((e) => e.entityId === typeId);
    const documents = await reach.login((client) =>
      readMergeDocuments(client, typeId),
    );
    if (!entity || !documents.length) continue;
    const standing = await reach.tables((client) =>
      standingMerges(client, entity, documents),
    );
    for (const [from, into] of finalTargets(standing))
      found.set(`${typeId} ${from}`, into);
  }
  return found;
}
type Merged = ReadonlyMap<string, string>;
/** What was said and taken for a party that was merged away counts for the one
 * that stayed. */
function stayed(kept: Kept, merged: Merged): Kept {
  if (!merged.size) return kept;
  const at = (thing: string) =>
    thing.replace(
      /^(party )?([^ |]+) ([^ |]+)/u,
      (all, scope: string | undefined, typeId: string, id: string) => {
        const into = merged.get(`${typeId} ${id}`);
        return into ? `${scope ?? ''}${typeId} ${into}` : all;
      },
    );
  return {
    ...kept,
    words: kept.words.map((one) => ({
      ...one,
      thing: at(one.thing),
      ...(one.kind === 'apart' && {
        words: { ...one.words, thing: at(String(one.words.thing)) },
      }),
    })),
    takes: kept.takes.map((one) => ({ ...one, thing: at(one.thing) })),
  };
}
/** Since when the books are read, and what was taken and said since then. Each
 * draft says which month was the oldest that was still owed when it was made
 * (0442): the books are read back to that one, and never to the first draft
 * there ever was. What was settled counts as long as its month is read. */
function readSince(
  kept: Kept,
  rules: readonly BoundNoBillYet[],
): { readonly kept: Kept; readonly since: string } {
  const looked = Math.max(
    ...rules.map(({ numbers }) => numbers.months),
    ...kept.words.map(({ kind, words }) =>
      kind === 'numbers' ? Number(words.months) : 1,
    ),
    1,
  );
  const always = monthsOn(firstOpenMonth(kept), -(2 * looked + 1));
  const owed = kept.takes.at(-1)?.openFrom ?? always;
  const first = owed < always ? owed : always;
  const takes = kept.takes.filter(({ month }) => month >= first);
  // An entry by hand that was it is owed again once it is turned back.
  const words = kept.words.filter(
    ({ kind, words: { month } }) => kind !== 'hand' || String(month) >= first,
  );
  return {
    kept: { ...kept, takes, words },
    since: [
      always,
      ...[
        ...takes.map(({ month }) => month),
        ...words.flatMap(({ kind, words: { month, is } }) =>
          kind === 'hand' && is === true ? [String(month)] : [],
        ),
      ]
        .filter((month) => month < always || month >= owed)
        .map((month) => monthsOn(month, -(looked + 1))),
    ].sort()[0]!,
  };
}

/** What was said and drafted for these rules; null for a company without
 * books. */
export async function keptOf(
  reach: NoBillYetReach,
  view: RequestRuntimeView,
  company: string,
  rules: readonly BoundNoBillYet[],
): Promise<Kept | null> {
  const { rows } = await reach.login((client) =>
    client.query<{ kept: Kept | null }>(
      'SELECT platform.no_bill_yet_read($1,$2,$3::text[],$4) AS kept',
      [
        view.release.releaseId,
        company,
        rules.map(({ id }) => id),
        reach.locking,
      ],
    ),
  );
  const kept = rows[0]!.kept;
  return (
    kept && {
      ...kept,
      takes: kept.takes.map((one) => ({ ...one, takenAs: one.thing })),
    }
  );
}

/** Every row of the rules that are asked for; null for a company without
 * books. */
export async function readNoBillYet(
  reach: NoBillYetReach,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  ruleIds?: readonly string[],
): Promise<NoBillYet | typeof TOO_MUCH | null> {
  const rules = noBillYetOf(view.projections.surface.payload).filter(
    ({ id }) => ruleIds === undefined || ruleIds.includes(id),
  );
  // Every draft is asked for, whichever rules are: an entry made for another
  // rule is ours, and none by hand.
  const every = await keptOf(
    reach,
    view,
    company,
    noBillYetOf(view.projections.surface.payload),
  );
  // A company without books has no month that ends.
  if (!every) return null;
  const ours = new Set(every.takes.map(({ draft }) => draft));
  const asked = new Set(rules.map(({ id }) => id));
  const all: Kept = {
    ...every,
    words: every.words.filter(({ rule }) => asked.has(rule)),
    takes: every.takes.filter(({ rule }) => asked.has(rule)),
  };
  const merged = await mergedParties(reach, storage, rules);
  const { kept, since } = readSince(stayed(all, merged), rules);
  try {
    return await reach.tables((client) =>
      rowsOf(client, view, storage, company, rules, kept, since, merged, ours),
    );
  } catch (error) {
    if (error instanceof TooMany) return TOO_MUCH;
    throw error;
  }
}

/** The names of the records that others were merged into. */
async function namesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  merged: Merged,
): Promise<ReadonlyMap<string, string>> {
  const found = new Map<string, string>();
  const byType = new Map<string, Set<string>>();
  for (const [from, into] of merged) {
    const [typeId = ''] = from.split(' ');
    byType.set(typeId, (byType.get(typeId) ?? new Set()).add(into));
  }
  for (const [typeId, ids] of byType) {
    const name = recordNameSql(view, storage, typeId, 'n');
    if (!name) continue;
    const { rows } = await client.query<{ id: string; name: string | null }>(
      `SELECT v.id::text AS id,${name.sql} AS name FROM unnest($2::uuid[]) v(id) ${name.on('v.id', '$1')} WHERE $1::uuid IS NOT NULL`,
      [company, [...ids]],
    );
    for (const { id, name: called } of rows) if (called) found.set(id, called);
  }
  return found;
}
/** Finished work that is told of today. */
interface LiveWork extends WorkFacts {
  /** What its own papers leave of it. */
  readonly ownOwed: (lastDay: string) => bigint | null;
  /** A person said that this record is another cost. */
  readonly isOther: (id: string) => boolean;
  readonly namedAfter: (lastDay: string) => boolean;
}
interface WorkGroup {
  readonly works: LiveWork[];
  /** Records that were archived or called off, with what still stands of them. */
  readonly olds: (WorkFacts & {
    readonly calledOff: boolean;
    readonly archivedOn: string | null;
    readonly label: string;
    readonly at: (
      lastDay: string,
      withEntry: boolean,
    ) => {
      readonly left: bigint | null;
      readonly says: string;
      readonly entry: boolean;
    } | null;
  })[];
  /** Papers that name no work. */
  readonly nameless: {
    readonly id: string;
    readonly day: string;
    readonly amount: bigint;
    readonly stood: Stood;
    readonly takenBack: boolean;
    readonly label: string;
    readonly says: (lastDay: string) => string;
  }[];
}
interface Before extends StoodBefore {
  readonly id: string;
  readonly label: string;
  readonly says: string;
  readonly entry: boolean;
  /** It names no work, so it can be for none at all. */
  readonly nameless?: true;
}
interface Beside {
  readonly before: readonly Before[];
  readonly owed: bigint | null;
  /** By its own papers alone. */
  readonly own: bigint | null;
}
/** What stood in the books at a day and may be this very work. What surely is
 * another one's is not asked about here. */
function stoodBefore(
  one: LiveWork,
  owed: bigint,
  { works, olds, nameless }: WorkGroup,
  lastDay: string,
  withEntry: boolean,
): readonly Before[] {
  const found: Before[] = [];
  const surely = (is: (work: LiveWork) => boolean, id: string) => {
    const all = works.filter((work) => is(work) && !work.isOther(id));
    return { mine: all.length === 1 && all[0] === one, none: !all.length, all };
  };
  for (const old of olds) {
    // Archived before this one was finished, it is another work.
    if (
      !likeWork(one, old) ||
      (old.archivedOn !== null && old.archivedOn < one.day!) ||
      one.isOther(old.id)
    )
      continue;
    const at = old.at(lastDay, withEntry);
    if (!at) continue;
    const sure = surely((work) => likeWork(work, old) === 'same', old.id);
    if (sure.none || sure.all.includes(one))
      found.push({ id: old.id, label: old.label, ...at, sure: sure.mine });
  }
  for (const old of nameless) {
    // One that stands still is asked about only where it comes to just as much.
    if (
      old.day < monthOf(one.day!) ||
      !(old.takenBack || old.amount === owed) ||
      !standsAt(old, lastDay) ||
      one.isOther(old.id)
    )
      continue;
    const sure = surely(
      (work) =>
        old.takenBack &&
        work.day! <= lastDay &&
        old.day >= monthOf(work.day!) &&
        work.ownOwed(lastDay) === old.amount &&
        work.namedAfter(lastDay),
      old.id,
    );
    if (sure.none || sure.all.includes(one))
      found.push({
        id: old.id,
        label: old.label,
        left: old.amount,
        says: `${old.says(lastDay)}${old.takenBack ? ' and was taken back since' : ''}`,
        entry: false,
        nameless: true,
        sure: sure.mine,
      });
  }
  return found;
}
/** One known thing with what is owed of it at each month-end. */
interface KnownThing {
  readonly thing: NoBillYetThing;
  readonly papers: ReadonlyMap<string, PaperRecord & CamePaper>;
  readonly monthAt: (end: string) => string | null;
  readonly owedAt: (lastDay: string) => bigint | null;
  /** Where it can be another one from one month-end to the next. */
  readonly currencyAt?: (end: string) => string | null;
  /** Since which month an entry by hand may be it. */
  readonly handSince?: (end: string) => string;
}

async function rowsOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  rules: readonly BoundNoBillYet[],
  kept: Kept,
  since: string,
  merged: Merged,
  /** The drafts of every rule. */
  ours: ReadonlySet<string>,
): Promise<NoBillYet> {
  const byCode = new Map(kept.accounts.map((one) => [one.code, one]));
  const byId = new Map(kept.accounts.map((one) => [one.id, one]));
  const things = new Map<string, Building>();
  const names = new Map(await namesOf(client, view, storage, company, merged));
  const building = (
    rule: BoundNoBillYet,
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
        partyCalled: party ? (names.get(party.id) ?? null) : null,
        account: byId.get(what) ?? null,
        currency: currency === NO_MONEY ? null : currency,
        income,
      },
      papers: new Map(),
    };
    things.set(at, one);
    return one;
  };
  const partyOf = (
    one: NoBillYetPapers,
    line: Pick<Line, 'party' | 'party_called'>,
  ) => {
    if (!one.party || line.party === null) return null;
    const typeId = one.party.entityId;
    const into = merged.get(`${typeId} ${line.party}`);
    if (into) return { typeId, id: into };
    if (line.party_called !== null) names.set(line.party, line.party_called);
    return { typeId, id: line.party };
  };
  const paperOf = (
    one: NoBillYetPapers,
    line: Line,
    posted: boolean,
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
      amount: minor,
      posted,
      ...(line.stood && { stood: line.stood }),
    };
  };
  const gone = await archivedOf(
    client,
    view,
    storage,
    company,
    kept.takes.map(({ draft }) => draft),
  );
  /** Our own entry for a thing, while it stands at a month-end. */
  const entryAt = (rule: BoundNoBillYet, key: string, lastDay: string) => {
    const { takes } = ofThing(kept, rule.id, key);
    const there = takes.filter(
      ({ draft, posted }) => posted !== undefined && !gone.has(draft),
    );
    return there.find(
      (one) =>
        one.part === 'entry' &&
        one.end === monthOf(lastDay) &&
        !there.some(({ of }) => of === one.draft),
    );
  };
  const entryWords = (one: Take) =>
    `our entry ${String(one.entry)} of ${repeatDayWords(endOfMonth(one.end))}, ${amountWords(minorOf(one.posted!, minorUnitOf(one.currency)), one.currency)!}`;
  const saidOther = (rule: BoundNoBillYet, key: string, id: string) =>
    ofThing(kept, rule.id, key).words.some(
      ({ kind, words }) =>
        kind === 'apart' &&
        words.rule === rule.id &&
        words.thing === recordKey(id),
    );
  const waiting: { party: string; paper: PaperRecord & CamePaper }[] = [];
  const known: KnownThing[] = [];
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
  const billTypes = rules.flatMap(({ done }) =>
    done ? [done.bill.parent?.entityId ?? done.bill.entityId] : [],
  );
  let read: Promise<Books> | undefined;
  const inBooks = () =>
    (read ??= booksOf(client, view, company, kept, since, billTypes));
  for (const rule of rules)
    if (rule.period) {
      const [paper] = rule.papers as [NoBillYetPapers];
      const { booked } = await inBooks();
      // By party, account and currency, with those that were taken back.
      const stated = new Map<string, Stated[]>();
      // The same, of those that say no days and were taken back.
      const undated = new Map<string, (PaperRecord & CamePaper)[]>();
      // One that was booked and taken back on one day leaves no line in the
      // books; what was drafted for it may stand all the same.
      const at = ({ record, code }: Booked) => `${record} ${code}`;
      const there = new Set(booked.map(at));
      const nowhere = kept.takes.flatMap((take): Booked[] => {
        const [, id, on] =
          /\|period:([0-9a-f-]{36}):([0-9a-f-]{36})\|/u.exec(take.thing) ?? [];
        const account = byId.get(on ?? '');
        return id &&
          account &&
          take.rule === rule.id &&
          take.part === 'entry' &&
          !there.has(`${id} ${account.code}`)
          ? [
              {
                type: paper.entityId,
                record: id,
                code: account.code,
                class: 'expense',
                currency: take.currency,
                hand: null,
                days: [BEFORE, BEFORE],
                nets: ['1', '-1'],
                older: false,
              },
            ]
          : [];
      });
      for (const line of await papersOf(client, view, storage, company, paper, [
        ...booked,
        // One paper may stand on two accounts, with an entry for each.
        ...new Map(nowhere.map((one) => [at(one), one])).values(),
      ])) {
        const days = periods.get(line.id);
        const account = byCode.get(line.code!);
        const party = partyOf(paper, line);
        const minor = minorUnitOf(line.currency!);
        const amount = minorOf(line.net!, minor);
        if (!account || !party || amount <= 0n) continue;
        const came = paperOf(paper, line, true);
        const at = thingKey(party, account.id, line.currency!);
        const silent = undated.get(at) ?? [];
        undated.set(at, silent);
        if (!days) {
          if (line.stood?.at(-1)?.amount === 0n) silent.push(came);
          continue;
        }
        const same = stated.get(at) ?? [];
        stated.set(at, same);
        const own: Stated = { ...came, ...days, amount };
        same.push(own);
        // One that was taken back says nothing of any month any more.
        if (line.stood?.at(-1)?.amount === 0n) continue;
        // One that is dated in the first month of its days owes nothing before.
        if (monthOf(line.day) <= monthOf(days.from)) continue;
        const key = (id: string) => knownKey(`period:${id}:${account.id}`);
        const entryOf = (id: string, lastDay: string) =>
          entryAt(rule, key(id), lastDay);
        const beside = (lastDay: string) =>
          owedBeside(
            own,
            same,
            lastDay,
            ({ id }) => !entryOf(line.id, lastDay) && !!entryOf(id, lastDay),
          );
        /** Each that was taken back, with its amount. */
        const before = (lastDay: string) => {
          const { papers } = beside(lastDay);
          return papers.length
            ? `${papers
                .map(
                  (one) =>
                    `“${one.name}”${one.day === BEFORE ? '' : ` of ${repeatDayWords(one.day)}`}, ${amountWords(one.amount, line.currency)!},`,
                )
                .join(
                  ' and ',
                )} ${papers.length === 1 ? 'was' : 'were'} in the books on ${repeatDayWords(lastDay)} and taken back since`
            : null;
        };
        const total = amountWords(amount, line.currency)!;
        known.push({
          thing: {
            key: key(line.id),
            rule,
            party,
            partyCalled: names.get(party.id) ?? null,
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
              before,
              unsure: (lastDay) => {
                const { entered = [] } = beside(lastDay);
                return entered.length
                  ? {
                      says: `${entered
                        .map(
                          ({ id, name }) =>
                            `${capital(entryWords(entryOf(id, lastDay)!))}, still stands, and “${name}”, for which it was made, was taken back since.`,
                        )
                        .join(' ')} This one may stand for the same.`,
                      other: `Draft the opposite of ${entered.length === 1 ? 'that entry' : 'those entries'} first: then this one is worked out again.`,
                    }
                  : null;
              },
              beside: (lastDay) => {
                const old = silent.filter(
                  (one) =>
                    one.day >= monthOf(days.from) && standsAt(one, lastDay),
                );
                return old.length
                  ? `${old
                      .map(
                        (one) =>
                          `“${one.name}” of ${repeatDayWords(one.day)}, ${amountWords(one.amount, line.currency)!},`,
                      )
                      .join(
                        ' and ',
                      )} ${old.length === 1 ? 'was' : 'were'} in the books on ${repeatDayWords(lastDay)} and taken back since. ${old.length === 1 ? 'It says' : 'They say'} no days, so nothing is taken off for ${old.length === 1 ? 'it' : 'them'}: look whether this one is the same.`
                  : null;
              },
              less: (lastDay) =>
                before(lastDay) ??
                `“${came.name}” comes to ${amountWords(earnedThrough(own, lastDay), line.currency)!} for its days up to ${repeatDayWords(lastDay)} now`,
              why: (lastDay) =>
                `“${came.name}” of ${repeatDayWords(line.day)} is for ${repeatDayWords(days.from)} to ${repeatDayWords(days.to)}, ${total} in all: its days up to ${repeatDayWords(lastDay)}`,
            },
          },
          papers: new Map([[line.id, came]]),
          monthAt: (end) => (end >= monthOf(days.from) ? end : null),
          handSince: () => monthOf(days.from),
          owedAt: (lastDay) => beside(lastDay).owed,
        });
      }
    } else if (rule.counted) {
      const { counted } = rule;
      const mine = kept.words.filter(
        (one) => one.kind === 'counted' && one.rule === rule.id,
      );
      /** What one costs, as it was said for that month-end or for the last one
       * before it: another average later changes no month that is past. */
      const saidAt = (end: string) =>
        mine
          .filter(({ words }) => String(words.end) <= end)
          .reduce<Word | undefined>(
            (last, one) =>
              !last || String(one.words.end) >= String(last.words.end)
                ? one
                : last,
            undefined,
          )?.words;
      const key = knownKey(
        `counted:${counted.sourceId}:${counted.quantityColumnId}`,
      );
      const records = counted.paid
        ? await paidThrough(client, view, storage, company, counted.paid)
        : [];
      const recorded = records.filter(({ gone: off }) => off === undefined);
      /** Up to which day it stands in the books at a month-end: as its records
       * say, or as a person said of that very month-end. */
      const knownThrough = (end: string): string | undefined =>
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
      const muchAfter = (lastDay: string, through: string | undefined) =>
        days
          .filter(
            ({ day }) =>
              day <= lastDay && (through === undefined || day > through),
          )
          .reduce((sum, { much }) => lessQuantities(sum, [`-${much}`]), '0');
      const none = (much: string) => /^0(\.0*)?$/u.test(much);
      /** Of what an old record said was paid, what no other says today. */
      const paidBy = ({ through }: Paid, lastDay: string) =>
        muchAfter(
          through < lastDay ? through : lastDay,
          knownThrough(monthOf(lastDay)),
        );
      const notThen = ({ id }: Paid, end: string) =>
        ofThing(kept, rule.id, key).words.some(
          ({ kind, words }) =>
            kind === 'apart' &&
            words.rule === rule.id &&
            String(words.thing).startsWith(notInBooksKey(id, '')) &&
            String(words.thing) >= notInBooksKey(id, end),
        );
      const olds = new Map<string, readonly PaidOnce<Paid>[]>();
      const oldAt = (lastDay: string) => {
        let found = olds.get(lastDay);
        if (!found)
          olds.set(
            lastDay,
            (found = paidBefore(
              records.filter(
                (one) =>
                  one.gone === undefined ||
                  (!notThen(one, monthOf(lastDay)) &&
                    !none(paidBy(one, lastDay))),
              ),
              lastDay,
              knownThrough(monthOf(lastDay)),
            )),
          );
        return found;
      };
      const unsaid = (end: string) =>
        saidAt(end) === undefined || knownThrough(end) === undefined;
      const muchBy = (lastDay: string) =>
        muchAfter(lastDay, knownThrough(monthOf(lastDay)));
      const nameOf = ({ name }: Paid) => `“${name ?? counted.paid!.label}”`;
      known.push({
        thing: {
          // Two lists are two things, though neither has a party.
          key,
          rule,
          party: null,
          partyCalled: null,
          account: null,
          currency: null,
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
            unsure: (lastDay) => {
              const all = oldAt(lastDay);
              const said = saidAt(monthOf(lastDay));
              if (!all.length || !said) return null;
              const currency = String(said.currency);
              return {
                says: all
                  .map(({ old, again }) =>
                    [
                      `${nameOf(old)} said that it was paid up to ${repeatDayWords(old.through)}, in the books since ${repeatDayWords(old.on)}: ${amountWords(atPrice(paidBy(old, lastDay), String(said.rate), minorUnitOf(currency)), currency)!} of this. It was ${old.gone ? `archived on ${repeatDayWords(old.gone)}` : 'called off'}.`,
                      ...again.map(
                        (one) =>
                          `${nameOf(one)} says that same day now, in the books since ${repeatDayWords(one.on)}.`,
                      ),
                    ].join(' '),
                  )
                  .join(' '),
                other: `If that was not in the books on ${repeatDayWords(lastDay)}, say so with “Say what it is”.`,
                same: 'If it was, give its last day as “Paid up to” with “What is regular”.',
              };
            },
            without: (lastDay) => {
              const said = saidAt(monthOf(lastDay));
              return said && oldAt(lastDay).length
                ? atPrice(
                    muchBy(lastDay),
                    String(said.rate),
                    minorUnitOf(String(said.currency)),
                  )
                : null;
            },
            answers: (lastDay) =>
              saidAt(monthOf(lastDay))
                ? oldAt(lastDay).map(({ old }) => ({
                    key: notInBooksKey(old.id, monthOf(lastDay)),
                    label: `${nameOf(old)}, up to ${repeatDayWords(old.through)}, was not in the books on ${repeatDayWords(lastDay)}`,
                    back: 'If it was in the books after all, give its last day as “Paid up to” with “What is regular”.',
                  }))
                : [],
            // How much in all, and never whose.
            why: (lastDay) => {
              const through = knownThrough(monthOf(lastDay));
              const said = saidAt(monthOf(lastDay));
              const currency = String(said?.currency);
              return [
                `${plainNumber(muchBy(lastDay))}${unitWord && ` ${unitWord}`}`,
                ...(through === undefined
                  ? []
                  : [`after ${repeatDayWords(through)}`]),
                `up to ${repeatDayWords(lastDay)}${said ? `, at ${amountWords(atPrice('1', String(said.rate), minorUnitOf(currency)), currency)!}` : ''}`,
              ].join(' ');
            },
          },
        },
        papers: new Map(),
        monthAt: (end) => end,
        currencyAt: (end) => {
          const said = saidAt(end);
          return said ? String(said.currency) : null;
        },
        owedAt: (lastDay) => {
          const much = muchBy(lastDay);
          if (none(much)) return 0n;
          // Something is there and nobody said the rest: that is asked.
          const end = monthOf(lastDay);
          const said = saidAt(end);
          if (!said || unsaid(end)) return 1n;
          if (oldAt(lastDay).length) return null;
          return atPrice(
            much,
            String(said.rate),
            minorUnitOf(String(said.currency)),
          );
        },
      });
    } else if (rule.done) {
      const [work] = rule.papers as [NoBillYetPapers];
      const { done } = rule;
      const taken = new Set(
        kept.takes.flatMap(({ rule: id, thing }) =>
          id === rule.id
            ? (/\|done:([0-9a-f-]{36})\|/u.exec(thing)?.[1] ?? [])
            : [],
        ),
      );
      const works = await worksOf(
        client,
        view,
        storage,
        company,
        work,
        done,
        since,
        [...taken],
      );
      /** Papers of which a person said that they are for none of this work: said
       * once, it counts for all of it. */
      const forNone = new Set(
        kept.words.flatMap(({ kind, rule: of, words }) =>
          kind === 'apart' && of === rule.id && words.rule === rule.id
            ? [String(words.thing)]
            : [],
        ),
      );
      const billType = done.bill.parent?.entityId ?? done.bill.entityId;
      const { standing } = await inBooks();
      const bills = new Map<string, Billed[]>();
      for (const one of await billsOf(
        client,
        view,
        storage,
        company,
        done,
        works.map(({ id }) => id),
      ))
        // One the books do not tell of by now was taken back long ago.
        if (standing.has(one.id) || !one.void) {
          const all = bills.get(one.work);
          if (all) all.push(one);
          else bills.set(one.work, [one]);
        }
      /** By party and currency: what is told of today, and what stood in the
       * books and may be one of them: an old record, or a paper that names no
       * work. */
      const groups = new Map<string, WorkGroup>();
      const groupOf = (
        party: { readonly typeId: string; readonly id: string },
        currency: string,
      ) => {
        const at = thingKey(party, '', currency);
        const group = groups.get(at) ?? { works: [], olds: [], nameless: [] };
        groups.set(at, group);
        return group;
      };
      for (const line of works) {
        const party = partyOf(work, line);
        const { day, currency } = line;
        const counts =
          !line.archived &&
          line.counts &&
          day !== null &&
          party !== null &&
          currency !== null &&
          line.net !== null &&
          (!done.quantityFieldId || line.quantity !== null);
        const again =
          (line.archived || line.called_off) &&
          party !== null &&
          currency !== null &&
          line.net !== null;
        if (!counts && !again && !taken.has(line.id)) continue;
        const minor = minorUnitOf(currency ?? '');
        const priced =
          counts && done.quantityFieldId
            ? { quantity: line.quantity!, price: line.net! }
            : undefined;
        const amount = !counts
          ? 0n
          : priced
            ? atPrice(priced.quantity, priced.price, minor)
            : minorOf(line.net!, minor);
        const mine = (bills.get(line.id) ?? []).map(
          (one): WorkBill & PaperRecord => {
            const stood = standing.get(one.id);
            const other =
              one.currency !== null && one.currency !== currency
                ? one.currency
                : undefined;
            return {
              typeId: billType,
              id: one.id,
              name: one.name ?? 'The paper',
              day: stood && stood[0]!.day !== BEFORE ? stood[0]!.day : one.day,
              // One that was booked before the books are read stands since.
              posted: stood !== undefined || one.booked,
              ...(stood && { stood }),
              amount: minorOf(
                one.amount ?? '0',
                other === undefined ? minor : minorUnitOf(other),
              ),
              ...(other !== undefined && {
                currency: other,
                otherCurrency: true as const,
              }),
              ...(one.quantity !== null && { quantity: one.quantity }),
            };
          },
        );
        const name = line.name ?? work.label;
        const standingAt = (lastDay: string) =>
          mine.filter((one) => standsAt(one, lastDay));
        const key = knownKey(`done:${line.id}`);
        const ownOwed = (lastDay: string) =>
          leftOfWork(
            { amount, ...(priced && { priced }) },
            standingAt(lastDay),
            minor,
          );
        const facts = (comesTo: bigint): WorkFacts => ({
          id: line.id,
          day,
          name: line.name === UNTITLED_RECORD ? null : line.name,
          amount: comesTo,
        });
        if (again)
          groupOf(party, currency).olds.push({
            ...facts(
              done.quantityFieldId
                ? line.quantity === null
                  ? 0n
                  : atPrice(line.quantity, line.net!, minor)
                : minorOf(line.net!, minor),
            ),
            archivedOn: line.archived_on,
            calledOff: line.archived_on === null,
            label: `“${name}”${day === null ? '' : ` of ${repeatDayWords(day)}`}`,
            at: (lastDay, withEntry) => {
              const papers = standingAt(lastDay).filter(({ posted }) => posted);
              const entry = withEntry ? entryAt(rule, key, lastDay) : undefined;
              if (!papers.length && !entry) return null;
              return {
                entry: entry !== undefined,
                left:
                  entry || papers.some(({ otherCurrency }) => otherCurrency)
                    ? null
                    : papers.reduce((sum, one) => sum + one.amount, 0n),
                says: `“${name}” was ${line.archived ? 'archived' : 'called off'}, and ${[
                  ...papers.map(
                    (one) =>
                      `“${one.name}” of ${repeatDayWords(one.day)}, ${amountWords(one.amount, one.currency ?? currency)!}, that names it`,
                  ),
                  ...(entry ? [`${entryWords(entry)}, made for it`] : []),
                ].join(
                  ' and ',
                )} stood in the books on ${repeatDayWords(lastDay)}`,
              };
            },
          });
        if (!counts && !taken.has(line.id)) continue;
        const own: LiveWork | null = counts
          ? {
              ...facts(amount),
              ownOwed,
              isOther: (id) =>
                forNone.has(noWorkKey(id)) || saidOther(rule, key, id),
              // It was entered again with a paper that names it.
              namedAfter: (lastDay) =>
                mine.some(
                  (one) =>
                    one.posted &&
                    one.day > lastDay &&
                    standsAt(one, kept.today),
                ),
            }
          : null;
        const group = counts ? groupOf(party, currency) : null;
        if (own) group!.works.push(own);
        const beside = new Map<string, Beside>();
        const besideAt = (lastDay: string): Beside => {
          let found = beside.get(lastDay);
          if (!found) {
            const owed = ownOwed(lastDay);
            const before =
              own && owed && day !== null && day <= lastDay
                ? stoodBefore(
                    own,
                    owed,
                    group!,
                    lastDay,
                    !entryAt(rule, key, lastDay),
                  )
                : [];
            beside.set(
              lastDay,
              (found = { before, own: owed, owed: owedAfter(owed, before) }),
            );
          }
          return found;
        };
        const owedAt = (lastDay: string) => besideAt(lastDay).owed;
        const less = (lastDay: string) =>
          line.archived
            ? `“${name}” was archived`
            : !line.counts
              ? `“${name}” was called off, or is in a stage that does not count`
              : day === null
                ? `“${name}” says no day any more on which it was finished`
                : !counts
                  ? `“${name}” does not say any more what it comes to, or who did it`
                  : day > lastDay
                    ? `“${name}” was moved to another month: it is finished on ${repeatDayWords(day)} now`
                    : `“${name}” comes to ${amountWords(owedAt(lastDay), currency) ?? 'something else'} now`;
        known.push({
          thing: {
            key: knownKey(`done:${line.id}`),
            rule,
            party,
            partyCalled: party ? (names.get(party.id) ?? null) : null,
            account: null,
            currency,
            income: false,
            one: {
              kind: 'done',
              typeId: work.entityId,
              id: line.id,
              name,
              from: day ?? kept.today,
              to: day ?? kept.today,
              billIds: new Set(mine.map(({ id }) => id)),
              less,
              unsure: (lastDay) => {
                const { before, owed } = besideAt(lastDay);
                if (owed !== null || !before.length) return null;
                const one = before.length === 1;
                return {
                  says: `${before.map(({ says }) => says).join('. ')}. ${one ? 'It' : 'Each of them'} may be this same work.`,
                  other: `${before.some(({ entry }) => entry) ? 'Draft the opposite of that entry first. ' : ''}If ${one ? 'it' : 'one'} is something else, say so with “Say what it is”.`,
                  same: `If it is the same, say there that it does not come for ${monthWords(monthOf(lastDay))}${entryAt(rule, key, lastDay) ? ': then the opposite of our entry can be drafted' : ''}; if something is left, it is written by hand.`,
                };
              },
              without: (lastDay) => {
                const { before, own: alone } = besideAt(lastDay);
                return before.length ? alone : null;
              },
              answers: (lastDay) =>
                besideAt(lastDay).before.flatMap(({ id, label, nameless }) => [
                  {
                    key: recordKey(id),
                    label: `${label} is something else: both are owed`,
                    back: 'No other answer takes this back. If it is the same after all, say “It does not come any more” on the row of the first month this work is owed for; if something is left, it is written by hand.',
                  },
                  ...(nameless
                    ? [
                        {
                          key: noWorkKey(id),
                          label: `${label} is for no work of ${names.get(party!.id) ?? 'this supplier'} in this list: all of that is owed`,
                          back: 'No other answer takes this back. If it is for one of them after all, say “It does not come any more” on the row of the first month that work is owed for; if something is left, it is written by hand.',
                        },
                      ]
                    : []),
                ]),
              beside: (lastDay) => {
                const { before, owed } = besideAt(lastDay);
                return owed !== null && before[0]
                  ? `${before[0].says}, so it is taken off. If it is something else, say so with “Say what it is”.`
                  : null;
              },
              why: (lastDay) => {
                if (!counts || day > lastDay) return less(lastDay);
                const billed = standingAt(lastDay).length;
                return `“${name}” was finished on ${repeatDayWords(day)}: ${priced ? `${plainNumber(priced.quantity)} at ${amountWords(minorOf(priced.price, minor), currency)!}` : amountWords(amount, currency)!}, before tax. ${billed ? `${String(billed)} ${billed === 1 ? 'paper has' : 'papers have'} billed a part of it` : 'No paper that names it is in the books'} on ${repeatDayWords(lastDay)}`;
              },
            },
          },
          papers: new Map(mine.map((one) => [one.id, one])),
          monthAt: (end) =>
            counts && end >= monthOf(day) ? monthOf(day) : null,
          owedAt,
        });
      }
      // Asked only of the suppliers of work that is owed still.
      const parties = new Set<string>();
      let first: string | undefined;
      for (const [at, group] of groups)
        for (const one of group.works) {
          const month = monthOf(one.day!);
          const open = firstOpenMonth(kept);
          for (
            let end = month > open ? month : open;
            endOfMonth(end) < kept.today;
            end = monthsOn(end, 1)
          )
            if (one.ownOwed(endOfMonth(end))) {
              const { id } = thingParts(at).party!;
              for (const [from, into] of merged)
                if (into === id) parties.add(from.split(' ')[1]!);
              parties.add(id);
              if (first === undefined || month < first) first = month;
              break;
            }
        }
      if (first !== undefined)
        for (const line of await namelessOf(
          client,
          view,
          storage,
          company,
          done,
          [...parties],
          first,
        )) {
          const stood = standing.get(line.id);
          const into =
            merged.get(`${done.bill.party.entityId} ${line.party!}`) ??
            line.party!;
          const group =
            line.currency !== null &&
            groups.get(
              thingKey(
                { typeId: done.bill.party.entityId, id: into },
                '',
                line.currency,
              ),
            );
          if (!stood || !group) continue;
          const amount = minorOf(line.net, minorUnitOf(line.currency!));
          const day = stood[0]!.day === BEFORE ? line.day : stood[0]!.day;
          group.nameless.push({
            id: line.id,
            day,
            amount,
            stood,
            takenBack: stood.at(-1)!.amount === 0n,
            label: `“${line.name ?? 'The paper'}” of ${repeatDayWords(day)}`,
            says: (lastDay) =>
              `“${line.name ?? 'The paper'}” of ${repeatDayWords(day)}, ${amountWords(amount, line.currency)!}, names no work and stood in the books on ${repeatDayWords(lastDay)}`,
          });
        }
    } else if (rule.books) {
      const { booked } = await inBooks();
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
          // Its own month is not read, so its way back is no credit of another.
          if (line.older) continue;
          const account = byCode.get(line.code!);
          const party = partyOf(one, line);
          if (!account || !party) continue;
          building(
            rule,
            thingKey(party, account.id, line.currency!),
            income,
          ).papers.set(line.id, paperOf(one, line, true));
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
        )) {
          const party = partyOf(one, line);
          if (party)
            waiting.push({
              party: party.id,
              paper: paperOf(one, line, false),
            });
        }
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
  // An entry that stands keeps its row, also where nothing tells any more what
  // it was made for.
  const told = new Set(
    known.map(({ thing: { rule, key } }) => `${rule.id} ${key}`),
  );
  for (const { rule: id, thing: key, currency } of kept.takes) {
    const rule = rules.find((one) => one.id === id);
    if (!rule || !(rule.done ?? rule.period ?? rule.counted)) continue;
    if (told.has(`${id} ${key}`)) continue;
    told.add(`${id} ${key}`);
    const less = () =>
      rule.period
        ? 'The paper it was worked out from was taken back, or says other days now'
        : 'What it was made for is not told of any more';
    known.push({
      thing: {
        key,
        rule,
        party: null,
        partyCalled: null,
        account: null,
        currency,
        income: false,
        one: {
          kind: rule.period ? 'period' : rule.done ? 'done' : 'counted',
          typeId: '',
          id: '',
          name: rule.label,
          from: kept.today,
          to: kept.today,
          billIds: new Set(),
          why: less,
          less,
        },
      },
      papers: new Map(),
      monthAt: () => null,
      owedAt: () => 0n,
    });
  }
  // By hand on accounts of costs: they may be it, whichever way it is known.
  const hand = rules.some(({ books }) => books)
    ? (await inBooks()).booked
        .filter(
          (line) =>
            line.class === 'expense' &&
            line.hand !== null &&
            !ours.has(line.record),
        )
        .map((line) => handOf(line, kept.back))
    : [];
  const rows = [...things.values()].flatMap(({ thing, papers }) =>
    rowsOfThing(
      thing,
      papers,
      kept,
      gone,
      hand.filter(
        ({ code, currency }) =>
          code === thing.account?.code && currency === thing.currency,
      ),
      periods,
    ),
  );
  otherCurrencies(rows, things);
  for (const one of known) rows.push(...rowsOfKnown(one, kept, gone, hand));
  const once = onlyOnce(rows, kept);
  if (once.length > NO_BILL_YET_LIMIT) throw new TooMany();
  return {
    kept,
    rows: once,
    words: kept.words,
    openFrom: openFrom(rows, kept),
  };
}
/** The oldest month that is not settled: of anything that is owed still, and of
 * an entry whose month-end is open or was the last one closed. Asked before one
 * row stands for another. */
const openFrom = (rows: readonly FoundRow[], kept: Kept): string => {
  const open = firstOpenMonth(kept);
  return [
    open,
    ...rows.flatMap(({ row }) =>
      row.state === 'dismissed' && !row.hand ? [] : [row.month],
    ),
    ...kept.takes.flatMap(({ month, end }) =>
      end >= monthsOn(open, -1) ? [month] : [],
    ),
  ].sort()[0]!;
};
/** Bills of the same party on the same account in another currency are named
 * beside what is missing: one may be it. */
function otherCurrencies(
  rows: FoundRow[],
  things: ReadonlyMap<string, Building>,
) {
  const byAccount = new Map<string, Building[]>();
  const at = ({ rule, party, account }: NoBillYetThing) =>
    `${rule.id} ${party?.id ?? ''} ${account?.id ?? ''}`;
  for (const one of things.values()) {
    if (!one.thing.account || !one.thing.party) continue;
    const all = byAccount.get(at(one.thing));
    if (all) all.push(one);
    else byAccount.set(at(one.thing), [one]);
  }
  for (const [i, found] of rows.entries()) {
    const { thing, row } = found;
    if (row.state !== 'missing' && row.state !== 'look') continue;
    const foreign = (byAccount.get(at(thing)) ?? []).flatMap((other) =>
      other.thing.currency === thing.currency || other.thing.currency === null
        ? []
        : [...other.papers.values()].flatMap((paper) =>
            paper.posted &&
            monthOf(paper.day) === row.month &&
            (paper.amount ?? 0n) > 0n &&
            standsAt(paper, endOfMonth(row.end))
              ? [{ ...paper, currency: other.thing.currency! }]
              : [],
          ),
    );
    if (foreign.length) rows[i] = { ...found, foreign };
  }
}

/** What was said and taken, by rule and thing, and looked up once. */
const byThing = new WeakMap<
  Kept,
  {
    readonly words: ReadonlyMap<string, readonly Word[]>;
    readonly takes: ReadonlyMap<string, readonly Take[]>;
  }
>();
function ofThing(kept: Kept, rule: string, thing: string) {
  let all = byThing.get(kept);
  if (!all) {
    const group = <T extends { rule: string; thing: string }>(
      list: readonly T[],
    ) => {
      const found = new Map<string, T[]>();
      for (const one of list) {
        const at = `${one.rule} ${one.thing}`;
        const same = found.get(at);
        if (same) same.push(one);
        else found.set(at, [one]);
      }
      return found;
    };
    all = { words: group(kept.words), takes: group(kept.takes) };
    byThing.set(kept, all);
  }
  const at = `${rule} ${thing}`;
  return { words: all.words.get(at) ?? [], takes: all.takes.get(at) ?? [] };
}

/** The newest entry of each month and month-end whose draft is there. Two that
 * were taken for two parties, one of which was merged into the other since, are
 * two entries that stand. */
function takesOf(
  thing: NoBillYetThing,
  kept: Kept,
  gone: ReadonlySet<string>,
): {
  readonly byDraft: ReadonlyMap<string, Take>;
  readonly takes: readonly NoBillYetTake[];
} {
  const live = ofThing(kept, thing.rule.id, thing.key).takes.filter(
    (one) => !gone.has(one.draft),
  );
  const newest = new Map<string, Take>();
  for (const one of live)
    if (one.part === 'entry')
      newest.set(`${one.takenAs} ${one.month} ${one.end}`, one);
  const takes = [...newest.values()].map((one): NoBillYetTake => {
    const opposite = live.findLast(({ of }) => of === one.draft);
    const minor = minorUnitOf(one.currency);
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
  return {
    byDraft: new Map([...newest.values()].map((one) => [one.draft, one])),
    takes,
  };
}
/** What a person said of single months: not expected, or from one on; and which
 * entries by hand were it, or were not. The newest word counts. */
function saidOf(
  own: readonly Word[],
  /** Finished work is one thing, whatever month it is said to be of today: an
   * entry that was it was it at every month-end. That it does not come counts
   * from the month-end it was said at. */
  at = (month: string) => month,
) {
  const months = new Map<string, boolean>();
  const said = new Map<string, Set<string>>();
  const others = new Set<string>();
  let never: string | undefined;
  for (const { kind, words } of own) {
    const month = String(words.month);
    const is = words.is === true;
    if (kind === 'month') {
      months.set(month, is);
      // “It is expected again” takes back that an entry was it, too.
      if (!is) said.delete(at(month));
    } else if (kind === 'good') never = is ? month : undefined;
    else if (kind === 'hand') {
      const entry = String(words.entry);
      for (const all of said.values()) all.delete(entry);
      if (is) {
        others.delete(entry);
        said.set(at(month), (said.get(at(month)) ?? new Set()).add(entry));
      } else others.add(entry);
    }
  }
  return {
    dismissed: new Set(
      [...months].flatMap(([month, is]) => (is ? [month] : [])),
    ),
    ...(never !== undefined && { never }),
    said: said as SaidByHand,
    others,
  };
}
/** Each row by its ID; a second entry for the same has one of its own. */
function foundRows(
  rows: readonly NoBillYetRow[],
  byDraft: ReadonlyMap<string, Take>,
  of: (row: NoBillYetRow) => Omit<FoundRow, 'rowId' | 'row' | 'take'>,
): readonly FoundRow[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const found = of(row);
    const take = row.take && byDraft.get(row.take.draftId);
    const first = rowIdOf(found.thing, row);
    const rowId =
      seen.has(first) && take ? rowIdOf(found.thing, row, take.draft) : first;
    seen.add(rowId);
    return { ...found, rowId, row, ...(take && { take }) };
  });
}
/** The rows of finished work, of a paper that says its days, or of a list. */
function rowsOfKnown(
  { thing, papers, monthAt, owedAt, currencyAt, handSince }: KnownThing,
  kept: Kept,
  gone: ReadonlySet<string>,
  hand: readonly (HandOn & { readonly currency: string })[],
): readonly FoundRow[] {
  const { byDraft, takes } = takesOf(thing, kept, gone);
  const done = thing.one!.kind === 'done';
  const at = (month: string) => (done ? ALL_MONTHS : month);
  const { dismissed, never, said, others } = saidOf(
    ofThing(kept, thing.rule.id, thing.key).words,
    at,
  );
  const wereIt = new Set([...said.values()].flatMap((all) => [...all]));
  const currencyOf = (end: string) =>
    currencyAt ? currencyAt(end) : thing.currency;
  const account = costAccountOf(thing, kept);
  const byHand = (end: string) =>
    hand.filter(
      ({ entry, currency }) =>
        !others.has(entry) && currency === currencyOf(end),
    );
  const rows = owedRows({
    today: kept.today,
    closedThrough: kept.closedThrough,
    booksStart: kept.booksStart,
    from:
      thing.one!.kind === 'counted' || thing.currency === null
        ? 0n
        : minorOf(thing.rule.numbers.from, minorUnitOf(thing.currency)),
    monthAt,
    owedAt,
    ...(thing.one!.without && { without: thing.one!.without }),
    papers: [...papers.values()],
    takes: takes.map((one) => ({
      ...one,
      ...(monthAt(one.end) !== null &&
        byDraft.get(one.draftId)!.currency !== currencyOf(one.end) && {
          otherCurrency: true as const,
        }),
    })),
    dismissed: (end) =>
      dismissed.has(end) || (never !== undefined && end >= never),
    hand: (end) =>
      byHand(end).filter(
        ({ entry, code }) => code === account?.code || wereIt.has(entry),
      ),
    ...(handSince && { handSince }),
    said: (month) => said.get(at(month)),
  });
  return foundRows(rows, byDraft, (row) => {
    const currency =
      (row.take && byDraft.get(row.take.draftId)?.currency) ??
      currencyOf(row.end);
    const maybe =
      row.state === 'missing'
        ? mayBe(
            byHand(row.end),
            handSince?.(row.end) ?? row.month,
            endOfMonth(row.end),
            new Map([[row.month, said.get(at(row.month)) ?? new Set()]]),
          )
        : [];
    return {
      thing: currency === thing.currency ? thing : { ...thing, currency },
      papers,
      ...(maybe.length && { maybe }),
    };
  }).map((found) =>
    found.row.state === 'missing' && thing.one?.unsaid?.(found.row.end)
      ? {
          ...found,
          row: { ...found.row, state: 'look' as const, amount: null },
        }
      : found,
  );
}
/** Stands for every month of a thing that is one, whatever month it is of. */
const ALL_MONTHS = '0000-01-01';

const RANK = { period: 0, done: 1, counted: 2, repeats: 3 } as const;
const rankOf = ({ thing }: FoundRow) => RANK[thing.one?.kind ?? 'repeats'];
/** The account a cost goes to: its own, or the one a person chose for it. */
export const costAccountOf = (
  thing: NoBillYetThing,
  kept: Kept,
): NoBillYetAccount | null => {
  if (thing.account) return thing.account;
  const said = scopesOf(thing)
    .map((scope) =>
      ofThing(kept, thing.rule.id, scope).words.findLast(
        ({ kind }) => kind === 'cost',
      ),
    )
    .find((one) => one !== undefined)?.words.code;
  return (
    kept.accounts.find(({ code, active }) => active && code === said) ?? null
  );
};
/**
 * One thing is asked for once, whichever way it is known: what a paper says of
 * its days goes before finished work, and that before what repeats. They are one
 * thing where they are of one party, for one month, at one month-end, and on one
 * account or on one that is not known, unless a person said that they are two.
 * What has an entry already stays, and the others go: a second entry for it is
 * never offered. The row that stays names those that went.
 */
function onlyOnce(rows: readonly FoundRow[], kept: Kept): readonly FoundRow[] {
  const LIVE: ReadonlySet<NoBillYetRow['state']> = new Set([
    'drafted',
    'overtaken',
    'stands',
    'asks',
    'both',
  ]);
  const aside = ({ row }: FoundRow) =>
    row.state === 'dismissed' || row.state === 'came';
  const covers = (found: FoundRow, month: string) =>
    found.thing.one?.kind === 'period'
      ? monthOf(found.thing.one.from) <= month && found.thing.one.to >= month
      : found.row.month === month;
  const isApart = (a: FoundRow, b: FoundRow) =>
    ofThing(kept, a.thing.rule.id, a.thing.key).words.some(
      ({ kind, words }) =>
        kind === 'apart' &&
        words.rule === b.thing.rule.id &&
        words.thing === b.thing.key,
    );
  const accounts = new Map<string, string | undefined>();
  const accountOf = ({ thing }: FoundRow) => {
    const at = `${thing.rule.id} ${thing.key}`;
    if (!accounts.has(at)) accounts.set(at, costAccountOf(thing, kept)?.id);
    return accounts.get(at);
  };
  const same = (a: FoundRow, b: FoundRow) => {
    if (!(covers(a, b.row.month) || covers(b, a.row.month))) return false;
    const [one, other] = [accountOf(a), accountOf(b)];
    return (
      (one === undefined || other === undefined || one === other) &&
      !isApart(a, b) &&
      !isApart(b, a)
    );
  };
  // Only rows of one party at one month-end can be the same, and only where they
  // are known in different ways.
  const groups = new Map<string, FoundRow[][]>();
  const groupOf = ({ thing, row }: FoundRow) =>
    `${thing.party!.id} ${row.end} ${thing.currency ?? ''}`;
  for (const one of rows) {
    if (one.thing.party === null || aside(one)) continue;
    const at = groupOf(one);
    let group = groups.get(at);
    if (!group) groups.set(at, (group = [[], [], [], []]));
    group[rankOf(one)]!.push(one);
  }
  const also = new Map<FoundRow, FoundRow[]>();
  const left = rows.filter((one) => {
    if (LIVE.has(one.row.state) || aside(one) || one.thing.party === null)
      return true;
    const rank = rankOf(one);
    const before = groups
      .get(groupOf(one))!
      .flatMap((others, at) =>
        at === rank
          ? []
          : at < rank
            ? others
            : others.filter(({ row }) => LIVE.has(row.state)),
      )
      .filter((other) => same(one, other));
    for (const other of before)
      also.set(other, [...(also.get(other) ?? []), one]);
    return !before.length;
  });
  return left.map((one) => {
    const others = also.get(one);
    return others ? { ...one, also: others } : one;
  });
}

function rowsOfThing(
  thing: NoBillYetThing,
  papers: ReadonlyMap<string, PaperRecord & CamePaper>,
  kept: Kept,
  gone: ReadonlySet<string>,
  hand: readonly HandOn[],
  periods: ReadonlyMap<string, { readonly from: string; readonly to: string }>,
): readonly FoundRow[] {
  const minor = minorUnitOf(thing.currency ?? '');
  const own = ofThing(kept, thing.rule.id, thing.key).words;
  const regular = scopesOf(thing)
    .map((scope) =>
      ofThing(kept, thing.rule.id, scope).words.findLast(
        ({ kind }) => kind === 'numbers',
      ),
    )
    .find((one) => one !== undefined);
  const numbers = numbersIn(
    (regular?.words as unknown as BoundNoBillYet['numbers'] | undefined) ??
      thing.rule.numbers,
    minor,
  );
  const months = new Map<string, string>();
  for (const { kind, words } of own)
    if (kind === 'paper') months.set(String(words.paper), String(words.month));
  const { others, ...said } = saidOf(own);
  const { byDraft, takes } = takesOf(thing, kept, gone);
  const rows = noBillYetRows({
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
    ...said,
    hand: hand.filter(({ entry }) => !others.has(entry)),
  });
  return foundRows(rows, byDraft, () => ({ thing, papers }));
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
/** What may be the same cost, where that is why no amount is worked out. */
export const unsureOf = ({ thing, row }: FoundRow): Unsure | null =>
  row.owed === null || (row.state === 'look' && row.amount === null)
    ? (thing.one?.unsure?.(endOfMonth(row.end)) ?? null)
    : null;
/** What a person may say of each that is the same, or may be. */
export const answersOf = ({ thing, row }: FoundRow): readonly Answer[] =>
  thing.one?.answers?.(endOfMonth(row.end)) ?? [];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const handWords = (one: HandEntry, currency: string | null) =>
  `entry ${one.entry} of ${repeatDayWords(one.day)}, ${amountWords(one.amount, currency)!}`;
export function noteWords(found: FoundRow, kept: Kept): string | null {
  const { row, thing, papers, take } = found;
  const nameOf = (one: PaperRecord & CamePaper) =>
    `“${one.name}” of ${repeatDayWords(one.day)}${one.amount === null ? '' : `, ${amountWords(one.amount, one.currency ?? thing.currency)!}`}`;
  const paper = row.paper && papers.get(row.paper.id);
  const named = paper && nameOf(paper);
  const lastDay = endOfMonth(row.end);
  const carried =
    row.month < row.end && !thing.one
      ? `${monthWords(row.month)}’s own is still not here on ${repeatDayWords(lastDay)}. `
      : '';
  const back = `turns back on ${repeatDayWords(monthsOn(row.end, 1))}`;
  // Less is owed than was drafted, and no paper is the reason.
  const less = named ? null : (thing.one?.less?.(lastDay) ?? null);
  const month = monthWords(row.end);
  // Taken back since, and this one may stand for it.
  const before = thing.one?.before?.(lastDay) ?? null;
  // It may be there already, and nobody can know it.
  const unsure = unsureOf(found);
  const posted = `${take?.turnedBack ? `It was turned back on ${repeatDayWords(monthsOn(row.end, 1))}` : kept.today > lastDay ? `It waits to be turned back on ${repeatDayWords(monthsOn(row.end, 1))}` : `It ${back}`}.${named ? ` ${named} has come since.` : ''}`;
  const says: Readonly<Record<NoBillYetRow['state'], string | null>> = {
    missing: thing.income
      ? 'Nothing is drafted for income: your company makes this one itself.'
      : named
        ? `${named} is dated later. ${before ? `${before}, so it is taken off. ` : ''}The entry goes into this month all the same, and the difference falls into the later one.`
        : null,
    both: unsure
      ? `${unsure.says} Our entry ${String(take?.entry ?? '')} for this one stands too. ${unsure.other} If it is the same, draft the opposite, so that it counts once.`
      : `${less ?? `${named ?? 'The paper'} is in this month`}, and ${less ? '' : 'so is '}our entry ${String(take?.entry ?? '')}${less ? ` still stands in ${month}` : ''}. Draft the opposite, so that ${less ? 'the month is right again' : 'it counts once'}.`,
    overtaken: `${
      unsure && !row.unwanted
        ? `${unsure.says} ${unsure.other}`.replace(/\.$/u, '')
        : row.unwanted
          ? 'Somebody said that it does not come'
          : (less ?? `${named ?? 'The paper'} came in this month`)
    }. The draft cannot be posted. Reopen it if it is marked ready, and archive it.`,
    look: thing.one?.unsaid?.(row.end)
      ? `Say with “What is regular here” what one costs on average, and up to which day it stood in the books on ${repeatDayWords(lastDay)}. Nothing can be drafted before.`
      : unsure
        ? `${before ? `${before}. ` : ''}${unsure.says} ${[unsure.other, unsure.same ?? []].flat().join(' ')} Nothing can be drafted before.`
        : (row.owed === null || row.amount === null) && before
          ? `${before}. This one may stand for ${before.includes(' were in the books ') ? 'them' : 'it'}, so what is left to draft is not worked out. Say with “Say what it is” that nothing more comes for ${month}; if something is left, it is written by hand.`
          : row.owed === null || row.amount === null
            ? `${named ?? 'A paper in another currency'} names it, in another currency than ${thing.currency ?? 'its own'} and without a quantity, so how much is left is not worked out. Say with “Say what it is” that it is billed whole; what is left of it is written by hand.`
            : `${row.hand?.length === 1 ? 'An entry' : 'Entries'} by hand on this account may be it: ${(row.hand ?? []).map((one) => handWords(one, thing.currency)).join('; ')}. Say whether it is.`,
    here: `${named ?? 'It'} is here and not in the books. Post it.`,
    soon: 'Its usual day has passed. It can be drafted once the month has ended.',
    drafted: `The draft is made. A person posts it; it ${back}.${named ? ` ${named} has come since, in a later month.` : ''}`,
    stands: posted,
    asks: `${posted}${unsure ? ` ${[unsure.says, unsure.other, unsure.same ?? []].flat().join(' ')}` : ''}`,
    dismissed: row.hand?.[0]
      ? `Somebody said that it was ${handWords(row.hand[0], thing.currency)}. It is owed again once that entry is turned back.`
      : null,
    came: `More came than usual: ${(row.placed ?? []).map((one) => `${nameOf(papers.get(one.paper.id)!)}, is taken for ${monthWords(one.month)}`).join('; ')}. Say with “Say what it is” if one is for another month.`,
  };
  // Drafted for less than what is owed now: hours that were clocked late.
  const drafted = row.take && (row.take.drafted ?? row.take.amount);
  const short =
    row.take &&
    row.owed &&
    row.owed > drafted! &&
    row.owed > row.take.amount &&
    (row.state === 'stands' || row.state === 'drafted')
      ? ` ${amountWords(row.owed, thing.currency)!} is owed now: ${amountWords(row.owed - row.take.amount, thing.currency)!} more than ${row.state === 'stands' ? 'the entry says. Write that by hand' : 'the draft says. Archive it and draft it again'}.`
      : '';
  // A bill for the whole at a lower price would leave a rest for ever.
  const billed =
    row.state === 'missing' && thing.one?.kind === 'done'
      ? [...papers.values()].find((one) => standsAt(one, lastDay))
      : undefined;
  const rest = billed
    ? ` If ${nameOf(billed)}, was for all of it, say “It does not come any more” with “Say what it is”: that ends it.`
    : '';
  const beside =
    row.state === 'missing' ||
    row.state === 'look' ||
    row.state === 'drafted' ||
    // What was taken off is why nothing is left, or less than our entry says.
    (thing.one?.kind === 'done' &&
      (row.takenOff || row.state === 'both' || row.state === 'overtaken'))
      ? (thing.one?.beside?.(lastDay) ?? null)
      : null;
  const foreign = (found.foreign ?? []).length
    ? ` ${found.foreign!.map((one) => nameOf(one as PaperRecord & CamePaper)).join('; ')} came in this month in another currency. It may be this one: say so with “Say what it is”.`
    : '';
  const also = (found.also ?? []).length
    ? ` Not asked for beside this one, because it may be the same: ${found.also!.map((one) => `“${alsoName(one)}”${one.row.amount === null ? '' : `, ${amountWords(one.row.amount, one.thing.currency)!}`}`).join('; ')}. If both are owed, say so with “Say what it is”.`
    : '';
  const repeats =
    thing.account && kept.repeated.includes(thing.account.code)
      ? ` A journal that repeats uses account ${thing.account.code} too.`
      : '';
  return (
    `${carried}${says[row.state] ?? ''}${short}${rest}${beside ? ` ${beside}` : ''}${foreign}${also}${repeats}`.trim() ||
    null
  );
}
/** What another way of knowing it is called. */
export const alsoName = ({ thing }: FoundRow): string =>
  thing.one && thing.one.name !== thing.rule.label
    ? `${thing.rule.label}: ${thing.one.name}`
    : thing.rule.label;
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
    (thing.one?.typeId ? thing.one : undefined) ??
    (row.paper && papers.get(row.paper.id)) ??
    row.why.came
      .flatMap(({ paperIds }) => paperIds)
      .map((id) => papers.get(id)!)
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .at(-1);
  return {
    [NO_BILL_YET.rule]: noBillYetRuleOption(thing.rule.id),
    [NO_BILL_YET.with]: thing.partyCalled,
    [NO_BILL_YET.withRecord]: thing.party
      ? `${thing.party.typeId} ${thing.party.id}`
      : null,
    [NO_BILL_YET.account]: thing.account
      ? `${thing.account.code} ${thing.account.label}`
      : null,
    [NO_BILL_YET.month]: monthWords(row.month),
    [NO_BILL_YET.day]: endOfMonth(row.end),
    [NO_BILL_YET.state]: NO_BILL_YET_STATES[row.state],
    [NO_BILL_YET.amount]: money(row.amount),
    [NO_BILL_YET.currency]: thing.currency,
    [NO_BILL_YET.lowest]: money(row.why.lowest),
    [NO_BILL_YET.highest]: money(row.why.highest),
    [NO_BILL_YET.why]: whyWords(found),
    [NO_BILL_YET.last]: last?.name ?? null,
    [NO_BILL_YET.lastRecord]: last ? `${last.typeId} ${last.id}` : null,
    [NO_BILL_YET.draft]: take
      ? take.entry === undefined
        ? 'Draft'
        : `Entry ${String(take.entry)}`
      : null,
    [NO_BILL_YET.draftRecord]:
      take && journalType ? `${journalType} ${take.draft}` : null,
    [NO_BILL_YET.note]: noteWords(found, kept),
    [NO_BILL_YET.can]: canDraft(found) ? 'yes' : 'no',
  };
}

registerEngineSourceReader({
  provider: NO_BILL_YET_PROVIDER,
  prepare: async ({
    view,
    company,
    pool,
    partIds,
    declared,
  }): Promise<EngineRelation> => {
    const storage = await storageOf(pool, view);
    const asked = noBillYetOf(view.projections.surface.payload)
      .map(({ id }) => id)
      .filter((id) => partIds.includes(noBillYetPartId(id)));
    if (!asked.length) return { kind: 'rows', rows: [] };
    const found = await readNoBillYet(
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
    if (found === TOO_MUCH) return { kind: 'tooMany' };
    // A company without books has no month that ends.
    if (!found) return { kind: 'rows', rows: [] };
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

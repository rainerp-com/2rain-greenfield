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
  endOfMonth,
  expectedRows,
  MOST_MONTHS_LOOKED_AT,
  type CamePaper,
  type ExpectedRow,
  type ExpectedTake,
  type HandEntry,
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
import {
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
  readonly rule: string;
  readonly thing: string;
  readonly kind: 'numbers' | 'account' | 'month' | 'good' | 'paper' | 'hand';
  readonly words: Readonly<Record<string, string | number | boolean>>;
  readonly on: string;
}
export interface Take {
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
  const relation = storage.relations.find(
    (r) => r.relationId === papers.party?.relationId,
  );
  if (!entity?.legalEntity || (papers.party && !relation)) return null;
  const column = (fieldId: string | undefined) => {
    const found = entity.columns.find((c) => c.canonicalFieldId === fieldId);
    return found && `x.${q(found.physicalName)}`;
  };
  const party = papers.party
    ? recordNameSql(view, storage, papers.party.entityId, 'p')
    : null;
  const own = recordNameSql(view, storage, papers.entityId, 'n');
  const partyId = relation
    ? `x.${q(relation.relationColumn.physicalName)}`
    : 'NULL::uuid';
  const id = `x.${q(entity.recordIdentity.column)}`;
  return {
    id,
    day: column(papers.dayFieldId),
    column,
    archived: `x.${q(entity.archive.archivedAtColumn)}`,
    selected: `${id}::text AS id,${partyId}::text AS party,${party?.sql ?? 'NULL::text'} AS party_name,${own?.sql ?? 'NULL::text'} AS name`,
    from: `north_star_module.${q(entity.physicalTableName)} x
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
  if (!table?.day) return [];
  const state = table.column(stageFieldOf(view, one.entityId));
  // What was posted, also what was taken back since, is no draft.
  const { rows } = await client.query<Line>(
    `WITH posted AS MATERIALIZED (SELECT DISTINCT from_record FROM north_star_internal.ledger_source_lines($1,$5,$6,$7,$2::date,'9999-12-31'::date) WHERE from_type=$3)
     SELECT ${table.selected},to_char(${table.day},'YYYY-MM-DD') AS day,NULL AS code,NULL AS currency,NULL AS net
       FROM ${table.from} WHERE ${table.where} AND ${table.archived} IS NULL AND ${table.day}>=$2::date
        AND NOT EXISTS (SELECT FROM posted WHERE from_record=${table.id})
        ${state ? `AND (${state} IS NULL OR NOT ${state}=ANY($4::text[]))` : 'AND $4::text[] IS NOT NULL'}
      LIMIT ${String(PAPERS_MOST + 1)}`,
    [
      company,
      since,
      one.entityId,
      cancelledStagesIn(view, storage, one.entityId),
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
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
       FROM ${table.from} WHERE ${table.where} AND ${table.archived} IS NULL AND ${table.day}>=$2::date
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
  const { kept } = (
    await reach.login((client) =>
      client.query<{ kept: Kept | null }>(
        'SELECT platform.expected_read($1,$2,$3::text[],$4) AS kept',
        [
          view.release.releaseId,
          company,
          rules.map(({ id }) => id),
          reach.locking,
        ],
      ),
    )
  ).rows[0]!;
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
  for (const rule of rules)
    if (rule.books) {
      const booked = await booksOf(client, view, company, kept, since);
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
    if (rule) building(rule, thing, false);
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
    ),
  );
  if (rows.length > EXPECTED_LIMIT) throw new TooMany();
  return { kept, rows, words: kept.words };
}

function rowsOfThing(
  thing: ExpectedThing,
  papers: ReadonlyMap<string, PaperRecord & CamePaper>,
  kept: Kept,
  gone: ReadonlySet<string>,
  hand: readonly Booked[],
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
  // The newest word of each month, paper and entry.
  const dismissed = new Map<string, boolean>();
  const others = new Set<string>();
  const months = new Map<string, string>();
  let never: string | undefined;
  for (const { kind, words } of own)
    if (kind === 'month') dismissed.set(String(words.month), words.is === true);
    else if (kind === 'good')
      never = words.is === true ? String(words.month) : undefined;
    else if (kind === 'paper')
      months.set(String(words.paper), String(words.month));
    else if (kind === 'hand') {
      if (words.is === true) dismissed.set(String(words.month), true);
      else others.add(String(words.entry));
    }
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
      ...(opposite && {
        opposite: {
          draftId: opposite.draft,
          posted: opposite.posted !== undefined,
        },
      }),
      turnedBack: one.turnedBack === true,
    };
  });
  return expectedRows({
    numbers,
    today: kept.today,
    closedThrough: kept.closedThrough,
    booksStart: kept.booksStart,
    papers: [...papers.values()].map((one) => {
      const month = months.get(one.id);
      return month === undefined ? one : { ...one, said: month };
    }),
    takes,
    dismissed: new Set(
      [...dismissed].flatMap(([month, is]) => (is ? [month] : [])),
    ),
    ...(never !== undefined && { never }),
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
    row.month < row.end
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
    look: `${row.hand?.length === 1 ? 'An entry' : 'Entries'} by hand on this account may be it: ${(row.hand ?? []).map((one) => `entry ${one.entry} of ${repeatDayWords(one.day)}, ${amountWords(one.amount, thing.currency)!}`).join('; ')}. Say whether it is.`,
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
/** Whether one press can draft something for it. */
export const canDraft = ({ row, thing }: FoundRow): boolean =>
  !thing.income &&
  thing.account !== null &&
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
    );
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

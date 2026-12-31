/**
 * BOOKS-REPORT-1: the ledger's own half of what it lists (0378): the lines it
 * posted and what its accounts hold, as relations. The database asks the gate
 * of the statements again. It writes nothing, and it knows no report.
 */
import {
  ACCOUNT_KINDS,
  BOOKS_BALANCES_SOURCE,
  BOOKS_COLUMNS as C,
  BOOKS_LINES_SOURCE,
  BOOKS_PROVIDER,
  BOOKS_WHEN_PAID_SOURCE,
  BOOKS_WHY_PAID_SOURCE,
  GOODS_CHOICE,
  GOODS_COUNT,
  markColumns,
  OTHER_RECORD,
} from '../../canonical-model/src/books-sources.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import { sqlText } from './engine-typed-rows.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { groupOf, type GroupedAccount } from './ledger-groups.js';
import { asRuntime } from './record-holds.js';
import { recordNameSql } from './record-name-sql.js';

/** What stands in a row for a name the ledger keeps from this person. */
const HIDDEN_MARK = 'One that is not shown to you';
const HIDDEN_JOB = 'Another job';
const CLASSES = ['asset', 'liability', 'equity', 'income', 'expense'] as const;
/** The group of every kind in every class, and of a kind the chart gets later. */
const GROUPS = Object.fromEntries(
  CLASSES.flatMap((one: GroupedAccount['class']) =>
    [...Object.keys(ACCOUNT_KINDS), ''].map((kind) => [
      `${one}/${kind}`,
      groupOf({ class: one, group: `northstar.ledger:role.${kind}` }),
    ]),
  ),
);
const gate = ({ companies, view }: EngineReadAt) => [
  companies[0]!.company,
  view.release.releaseId,
  view.pointer.fence,
  view.entryPolicyVersion,
];
const daysOf = async (at: EngineReadAt) =>
  (
    await at.client.query<{ start: string; closed: string | null }>(
      'SELECT books_start::text AS start,closed_through::text AS closed FROM north_star_internal.ledger_source_days($1,$2,$3,$4)',
      gate(at),
    )
  ).rows[0];

/** There are no days for two reasons. Whoever passes the gate of the statements
 * is told the other one: the books of this company have not started. */
const neverStarted = async (at: EngineReadAt): Promise<boolean> =>
  asRuntime(at.client, async () => {
    const { rows } = await at.client.query<{ may: boolean }>(
      'SELECT platform.ledger_report_access($1,$2,$3,$4) AS may',
      gate(at),
    );
    return rows[0]!.may;
  });

/** The type of the paper an entry came from, and its customer or supplier. */
export function partyJoins(at: EngineReadAt) {
  const links = new Map(
    parsePinnedOperationCatalog(at.view.projections.operation.payload).flatMap(
      (op) => {
        const item = (
          op as {
            openItem?: {
              item?: { entityId?: string; counterpartyRelationId?: string };
            };
          }
        ).openItem?.item;
        return item?.entityId && item.counterpartyRelationId
          ? [[item.entityId, item.counterpartyRelationId] as const]
          : [];
      },
    ),
  );
  const joins: string[] = [];
  const cases: string[] = [];
  const records: string[] = [];
  const values: string[] = [];
  let n = 0;
  for (const [typeId, relationId] of links) {
    const paper = at.storage.entities.find((e) => e.entityId === typeId);
    const relation = at.storage.relations.find(
      (r) => r.relationId === relationId,
    );
    if (!paper || !relation) continue;
    n += 1;
    const party = recordNameSql(
      at.view,
      at.storage,
      relation.targetEntityId,
      `p${String(n)}`,
    );
    if (!party) continue;
    const doc = `d${String(n)}`;
    values.push(typeId);
    const own = `b.from_type=$OWN${String(values.length)}$`;
    joins.push(
      `LEFT JOIN north_star_module.${q(paper.physicalTableName)} ${doc}
         ON ${own} AND ${doc}.tenant_id=north_star_internal.trusted_tenant_id()
        AND ${doc}.environment_id=north_star_internal.trusted_environment_id()
        AND ${doc}.${q(paper.recordIdentity.column)}=b.from_record${paper.legalEntity ? ` AND ${doc}.${q(paper.legalEntity.column)}=$1::uuid` : ''}`,
      party.on(`${doc}.${q(relation.relationColumn.physicalName)}`, '$1'),
    );
    const link = `${doc}.${q(relation.relationColumn.physicalName)}`;
    cases.push(`WHEN ${own} AND ${link} IS NOT NULL THEN ${party.sql}`);
    records.push(
      `WHEN ${own} THEN ${sqlText(`${relation.targetEntityId} `)}||${link}::text`,
    );
  }
  return { joins, cases, values, records };
}
/** CASH-BASIS-1: every type of paper this design settles, with its table. */
const paperNames = (at: EngineReadAt) =>
  [
    ...new Set(
      parsePinnedOperationCatalog(
        at.view.projections.operation.payload,
      ).flatMap((op) => {
        const { openItem } = op as {
          openItem?: { item?: { entityId?: string } };
        };
        return openItem?.item?.entityId ? [openItem.item.entityId] : [];
      }),
    ),
  ].map((typeId) => ({ typeId }));
/** What the paper of a row is called, or what settled it. */
export function paperJoins(
  at: EngineReadAt,
  side: 'from' | 'by',
  alias: string,
  types: readonly { readonly typeId: string }[] = paperNames(at),
) {
  const joins: string[] = [];
  const cases: string[] = [];
  const values: string[] = [];
  for (const [i, { typeId }] of types.entries()) {
    const paper = recordNameSql(
      at.view,
      at.storage,
      typeId,
      `${alias}${String(i)}`,
    );
    if (!paper) continue;
    values.push(typeId);
    const own = `b.${side}_type=$OWN${String(values.length)}$`;
    joins.push(paper.on(`CASE WHEN ${own} THEN b.${side}_record END`, '$1'));
    cases.push(`WHEN ${own} THEN ${paper.sql}`);
  }
  return { joins, cases, values };
}
const UNFOLLOWED =
  'Not told: a payment here cannot be followed to the paper it settled, or a kind of paper was taken out of the design. A figure without it would be too small.';
function jobJoins(at: EngineReadAt) {
  const types =
    (
      at.view.projections.query.payload as {
        ledgerCostObjects?: { types?: readonly { entityId: string }[] };
      }
    ).ledgerCostObjects?.types ?? [];
  const joins: string[] = [];
  const cases: string[] = [];
  const values: string[] = [];
  for (const [i, { entityId }] of types.entries()) {
    const job = recordNameSql(at.view, at.storage, entityId, `j${String(i)}`);
    if (!job) continue;
    values.push(entityId);
    const own = `b.job_type=$OWN${String(values.length)}$`;
    joins.push(job.on(`CASE WHEN ${own} THEN b.job_record END`, '$1'));
    cases.push(`WHEN ${own} THEN ${job.sql}`);
  }
  // Told only to who may read every type of job there is; one that is hidden
  // then is of a type the ledger names to nobody.
  if (cases.length) cases.push(`WHEN b.job_type='hidden' THEN '${HIDDEN_JOB}'`);
  return { joins, cases, values };
}

/** The kinds of mark this release declares, as its catalogue holds them. */
const marksOf = (at: EngineReadAt) =>
  (
    at.view.projections.query.payload as {
      ledgerDimensions?: {
        kinds?: readonly { dimensionId: string; entityId: string }[];
      };
    }
  ).ledgerDimensions?.kinds ?? [];

/** The joins of a name, its text and the record that is called so. */
export type PlacedNames = ReturnType<typeof jobJoins> & {
  readonly records?: readonly string[];
};
/** The joins of a name and its text, with their values bound where they go;
 * `record`: the record itself, so that two of one name stay two. */
export function nameColumn(
  bind: (value: unknown) => string,
  { joins, cases, values, records = [] }: PlacedNames,
): {
  readonly joins: readonly string[];
  readonly sql: string;
  readonly record: string;
} {
  const places = values.map((value) => bind(value));
  const placed = (text: string) =>
    text.replace(/\$OWN(\d+)\$/gu, (_, n: string) => places[Number(n) - 1]!);
  return {
    joins: joins.map(placed),
    // Who is told this column may read every type that has one, so a
    // hidden type that is left has none.
    sql: cases.length ? placed(`CASE ${cases.join(' ')} END`) : 'NULL::text',
    record: records.length
      ? placed(`CASE ${records.join(' ')} END`)
      : 'NULL::text',
  };
}

/** The types whose documents are journals a person wrote. */
const journalTypes = (at: EngineReadAt): readonly string[] =>
  parsePinnedOperationCatalog(at.view.projections.operation.payload).flatMap(
    (op) => {
      const { documentPosting } = op as {
        documentPosting?: { engine?: string; header?: { entity?: string } };
      };
      return documentPosting?.engine === JOURNAL_ENGINE &&
        documentPosting.header?.entity
        ? [documentPosting.header.entity]
        : [];
    },
  );

registerEngineSourceReader({
  provider: BOOKS_PROVIDER,
  async source(at, sourceId): Promise<EngineRelation> {
    const days = await daysOf(at);
    if (!days)
      return (await neverStarted(at))
        ? { kind: 'refused', notYet: true }
        : { kind: 'refused' };
    // The functions of the ledger keep their plans. After five readings on one
    // connection PostgreSQL would take a plan made for any company and any days:
    // it goes through all entries once for each account, and a year of 100,000
    // entries took nine seconds in place of one (EXPLAIN-1). And what it would
    // compile first is read before it is compiled. In this transaction alone.
    await at.client.query(
      "SELECT set_config('plan_cache_mode','force_custom_plan',true),set_config('jit','off',true)",
    );
    const said = [
      `Books start ${days.start}, closed through ${days.closed ?? 'no day yet'}.`,
    ];
    const values: unknown[] = gate(at);
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    // The block asks for the columns it uses; without that, for all.
    const wanted = (columnId: string) =>
      !at.declared || at.declared.columns.some((c) => c.columnId === columnId);
    // A value a statement does not use has no kind: it is bound where it is read.
    const groupSql = () =>
      `coalesce(${bind(JSON.stringify(GROUPS))}::jsonb->>(b.class||'/'||b.kind),$${String(values.length)}::jsonb->>(b.class||'/'))`;
    const account = {
      code: C.code,
      account: C.account,
      kind: C.kind,
      currency: C.currency,
      debit: C.debit,
      credit: C.credit,
      net: C.net,
      account_group: C.group,
    };
    const atHome = {
      home_debit: C.homeDebit,
      home_credit: C.homeCredit,
      home_net: C.homeNet,
      home_currency: C.homeCurrency,
    };
    if (sourceId === BOOKS_BALANCES_SOURCE) {
      if (at.day === undefined) throw new Error('Balances stand at a day');
      return {
        kind: 'statement',
        text: `SELECT b.*,${groupSql()} AS account_group
          FROM north_star_internal.ledger_source_balances($1,$2,$3,$4,${bind(at.day)}::date) b`,
        values,
        columns: { ...account, ...atHome, this_year: C.thisYear },
        said,
      };
    }
    const byPaid =
      sourceId === BOOKS_WHEN_PAID_SOURCE || sourceId === BOOKS_WHY_PAID_SOURCE;
    if ((sourceId !== BOOKS_LINES_SOURCE && !byPaid) || !at.period)
      throw new Error(`The ledger does not list ${sourceId}`);
    const named = (
      columnId: string | readonly string[],
      found: () => PlacedNames,
    ) =>
      [columnId].flat().some(wanted)
        ? nameColumn(bind, found())
        : { joins: [], sql: 'NULL::text', record: 'NULL::text' };
    const party = named([C.party, C.partyRecord], () => partyJoins(at));
    const job =
      sourceId === BOOKS_WHY_PAID_SOURCE
        ? { joins: [], sql: 'NULL::text' }
        : named(C.job, () => jobJoins(at));
    const marks = marksOf(at).flatMap(({ dimensionId, entityId }, i) => {
      const ids = markColumns(dimensionId);
      if (!Object.values(ids).some(wanted)) return [];
      const alias = `m${String(i)}`;
      const called = recordNameSql(at.view, at.storage, entityId, alias);
      if (!called) return [];
      const [kind, type] = [bind(dimensionId), bind(entityId)];
      const id = `(b.marks->>${kind}::text)`;
      // Who is told this column may read the list, so none is `hidden` here;
      // one that is all the same stands in a row of its own, never as if the
      // line had no mark.
      const said = (sql: string | null) =>
        `CASE WHEN ${id}='hidden' THEN '${HIDDEN_MARK}' ELSE ${sql ?? 'NULL::text'} END`;
      return [
        {
          join: called.on(`nullif(${id},'hidden')`, '$1'),
          columns: [
            [alias, ids.record, `${type}::text||' '||${id}`],
            [`${alias}_title`, ids.title, said(called.sql)],
            [`${alias}_name`, ids.name, said(called.name)],
            [`${alias}_code`, ids.code, said(called.code)],
          ] as const,
        },
      ];
    });
    const papers = at.declared?.columns.find(
      (c) => c.columnId === C.from,
    )?.value;
    // Asked for the record alone, its column names the same types.
    const record = at.declared?.columns.find(
      (c) => c.columnId === C.record,
    )?.value;
    const known =
      papers?.kind === 'choice'
        ? papers.options.map((o) => o.optionId)
        : record?.kind === 'record'
          ? [...record.typeIds]
          : [];
    if (byPaid) {
      const goods = at.chosen?.[GOODS_CHOICE];
      // The block refuses a report that does not say; so does the database.
      if (goods === undefined || !(goods in GOODS_COUNT))
        return { kind: 'refused' };
      const kinds = bind([
        ...new Set([...known, ...paperNames(at).map(({ typeId }) => typeId)]),
      ]);
      const typeOf = (column: string) =>
        `CASE WHEN ${column}=ANY(${kinds}::text[]) THEN ${column} WHEN ${column} IS NOT NULL THEN ${bind(OTHER_RECORD)}::text END`;
      const lines = sourceId === BOOKS_WHEN_PAID_SOURCE;
      const paper = named(C.paper, () => paperJoins(at, 'from', 'f'));
      const paidBy = lines
        ? named(C.paidBy, () => paperJoins(at, 'by', 'y'))
        : { joins: [], sql: 'NULL::text' };
      return {
        kind: 'statement',
        text: `SELECT b.*,${lines ? `${groupSql()} AS account_group,${typeOf('b.by_type')} AS settled_by,${paidBy.sql} AS settled_with,${job.sql} AS job,` : ''}
            ${typeOf('b.from_type')} AS came_from,${paper.sql} AS paper,${party.sql} AS party,${party.record} AS party_record
          FROM north_star_internal.${lines ? 'ledger_cash_lines' : 'ledger_cash_steps'}($1,$2,$3,$4,${bind(goods)},${bind(at.period.from)}::date,${bind(at.period.to)}::date) b
          ${[...party.joins, ...(lines ? job.joins : []), ...paper.joins, ...paidBy.joins].join(' ')}`,
        values,
        columns: {
          currency: C.currency,
          amount: C.paidAmount,
          came_from: C.from,
          paper: C.paper,
          party: C.party,
          party_record: C.partyRecord,
          ...(lines
            ? {
                day: C.day,
                entry: C.entry,
                code: C.code,
                account: C.account,
                kind: C.kind,
                account_group: C.group,
                what: C.what,
                counts: C.counts,
                settled_by: C.paidByType,
                settled_with: C.paidBy,
                job: C.job,
              }
            : { reason: C.reason }),
        },
        refusals: { 'ledger.settlementsUnknown': UNFOLLOWED },
        said,
      };
    }
    const paper = named(C.paper, () =>
      paperJoins(
        at,
        'from',
        'f',
        known
          .filter((typeId) => typeId !== OTHER_RECORD)
          .map((typeId) => ({ typeId })),
      ),
    );
    return {
      kind: 'statement',
      text: `SELECT b.*,${groupSql()} AS account_group,
          -- A hidden type that is left is none of those the column names.
          CASE WHEN b.from_type=ANY(${bind(known)}::text[]) THEN b.from_type WHEN b.from_type IS NOT NULL THEN ${bind(OTHER_RECORD)}::text END AS came_from,
          CASE WHEN b.takes_back='yes' THEN 'nowhere' WHEN b.from_type IS NULL THEN 'nowhere'
            WHEN b.how='manual' AND b.from_type=ANY(${bind(journalTypes(at))}::text[]) THEN 'journal' ELSE 'paper' END AS undone_at,
          ${party.sql} AS party,${party.record} AS party_record,${job.sql} AS job,${paper.sql} AS paper,
          ${wanted(C.record) ? `CASE WHEN b.from_type=ANY(${bind(known)}::text[]) THEN b.from_type||' '||b.from_record END` : 'NULL::text'} AS record${marks
            .flatMap(({ columns }) =>
              columns.map(([as, , sql]) => `,${sql} AS mark_${as}`),
            )
            .join('')}
        FROM north_star_internal.ledger_source_lines($1,$2,$3,$4,${bind(at.period.from)}::date,${bind(at.period.to)}::date) b
        ${[...party.joins, ...job.joins, ...paper.joins, ...marks.map(({ join }) => join)].join(' ')}`,
      values,
      columns: {
        ...account,
        ...atHome,
        booked_with: C.bookedWith,
        paper: C.paper,
        record: C.record,
        day: C.day,
        entry: C.entry,
        how: C.how,
        takes_back: C.takesBack,
        undone_at: C.undoneAt,
        came_from: C.from,
        party: C.party,
        party_record: C.partyRecord,
        job: C.job,
        ...Object.fromEntries(
          marks.flatMap(({ columns }) =>
            columns.map(([as, columnId]) => [`mark_${as}`, columnId]),
          ),
        ),
      },
      said,
      keptAs: [HIDDEN_MARK, HIDDEN_JOB],
    };
  },
});

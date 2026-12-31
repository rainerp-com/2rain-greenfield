/**
 * The reading halves of `standing-open-sources.ts`, one for each engine. Each
 * answers with one statement in the block's own snapshot; the ledger's gate and
 * the bank's are asked again by the functions of 0402 and 0378. Nothing is
 * worked out a second way: what stock is worth beside the books is the ledger's
 * own reconciliation of it, and what is owed is what stands on the papers.
 */
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import {
  BANK_FITS,
  BANK_FITS_SOURCE,
  BANK_LEFT,
  BANK_LEFT_SOURCE,
  BANK_LINES,
  BANK_LINES_SOURCE,
  BANK_PAPERS,
  BANK_PAPERS_SOURCE,
  BANK_PROVIDER,
  BANK_MATCHES,
  BANK_MATCHES_SOURCE,
  BANK_STATEMENTS,
  BANK_STATEMENTS_SOURCE,
  OWED_BESIDE,
  OWED_PROVIDER,
  OWED_WHAT,
  STOCK_BESIDE,
  STOCK_BESIDE_PROVIDER,
  UNPOSTED,
  UNPOSTED_PROVIDER,
  unpostedPartId,
} from '../../canonical-model/src/standing-open-sources.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import { fieldOf } from './line-stock-position-read.js';
import { dueStorage } from './meter-readings.js';
import { quotedIdentifier as quoted } from './record-table.js';

const NOTHING: EngineRelation = { kind: 'rows', rows: [] };
/** The company as the column `company` names it. */
export const companyTypeOf = ({ storage }: EngineReadAt) =>
  storage.entities.find(({ entityId }) =>
    entityId.endsWith(':entity.legal_entity'),
  )!.entityId;
export const booksGate = ({ companies, view }: EngineReadAt) => [
  companies[0]!.company,
  view.release.releaseId,
  view.pointer.fence,
  view.entryPolicyVersion,
];
/** Whether the books say anything to this person: they have started, and the
 * ledger's own right to its figures is held. */
const booksAnswer = async (at: EngineReadAt) =>
  (
    await at.client.query(
      'SELECT FROM north_star_internal.ledger_source_days($1,$2,$3,$4)',
      booksGate(at),
    )
  ).rows.length > 0;
const issued = ({ view }: EngineReadAt): readonly OpenItemTypeBinding[] =>
  parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
    (op) =>
      op.lifecycle === 'active' &&
      'openItem' in op &&
      isOpenItemIssue(op.openItem) &&
      op.openItem.item.posting
        ? [op.openItem.item]
        : [],
  );

/** Of each type: the drafts, by the field of its stage and what is no draft. */
const drafts = (at: EngineReadAt) => [
  ...issued(at).map((item) => ({
    entityId: item.entityId,
    nameFieldId: fieldOf(item.entityId, 'name'),
    dateFieldId: item.posting!.documentDateFieldId,
    stateFieldId: item.stateFieldId,
    state: item.states.draft,
    is: '=' as const,
  })),
  ...parsePinnedOperationCatalog(at.view.projections.operation.payload).flatMap(
    (op) => {
      const { documentPosting: post } = op as unknown as {
        readonly documentPosting?: {
          readonly engine: string;
          readonly header: { readonly entity: string };
          readonly state: { readonly field: string; readonly to: string };
          readonly roles: { readonly date: string; readonly memo?: string };
        };
      };
      return op.lifecycle === 'active' && post?.engine === JOURNAL_ENGINE
        ? [
            {
              entityId: post.header.entity,
              nameFieldId:
                post.roles.memo ?? fieldOf(post.header.entity, 'name'),
              dateFieldId: post.roles.date,
              stateFieldId: post.state.field,
              // A journal that was marked ready is not in the books either.
              state: post.state.to,
              is: '<>' as const,
            },
          ]
        : [];
    },
  ),
];

registerEngineSourceReader({
  provider: UNPOSTED_PROVIDER,
  source: (at, _sourceId, partIds) => {
    const values: unknown[] = [at.companies[0]!.company];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const own = bind(`${companyTypeOf(at)} ${at.companies[0]!.company}`);
    const text = drafts(at)
      .filter(({ entityId }) => partIds.includes(unpostedPartId(entityId)))
      .map((one) => {
        const stored = dueStorage(at.storage, one.entityId);
        const named = at.storage.entities
          .find(({ entityId }) => entityId === one.entityId)!
          .columns.some((c) => c.canonicalFieldId === one.nameFieldId);
        const type = bind(one.entityId);
        return `SELECT r.${stored.id}::text AS row_id, ${type}::text || ' ' || r.${stored.id}::text AS record,
            ${named && !at.hidden.has(one.nameFieldId) ? `nullif(r.${stored.column(one.nameFieldId)}::text, '')` : 'NULL::text'} AS title,
            ${type}::text AS kind, r.${stored.column(one.dateFieldId)}::date AS dated, ${own}::text AS company
          FROM ${stored.table} r
         WHERE ${stored.live('r')} AND r.${stored.column(one.stateFieldId)}::text ${one.is} ${bind(one.state)}::text`;
      })
      .join('\nUNION ALL\n');
    return Promise.resolve<EngineRelation>(
      text
        ? {
            kind: 'statement',
            text,
            values,
            columns: {
              record: UNPOSTED.record,
              title: UNPOSTED.title,
              kind: UNPOSTED.kind,
              dated: UNPOSTED.day,
              company: UNPOSTED.company,
            },
          }
        : NOTHING,
    );
  },
});

/** Of each list of the bank: the function of the ledger that gives its rows, and
 * the column of the list that each of its columns is. */
const BANK_READS: Readonly<
  Record<
    string,
    readonly [from: string, columns: Readonly<Record<string, string>>]
  >
> = {
  [BANK_LEFT_SOURCE]: [
    'bank_source_not_matched',
    {
      account: BANK_LEFT.account,
      stands: BANK_LEFT.where,
      day: BANK_LEFT.day,
      words: BANK_LEFT.words,
      amount: BANK_LEFT.amount,
      currency: BANK_LEFT.currency,
      company: BANK_LEFT.company,
    },
  ],
  [BANK_LINES_SOURCE]: [
    'bank_source_lines',
    {
      account: BANK_LINES.account,
      account_number: BANK_LINES.accountNumber,
      day: BANK_LINES.day,
      words: BANK_LINES.words,
      amount: BANK_LINES.amount,
      currency: BANK_LINES.currency,
      statement: BANK_LINES.statement,
      stands: BANK_LINES.stands,
      matched: BANK_LINES.matched,
      company: BANK_LINES.company,
      bank_number: BANK_LINES.number,
      fetched: BANK_LINES.fetched,
    },
  ],
  [BANK_FITS_SOURCE]: [
    'bank_source_lines',
    {
      account: BANK_FITS.account,
      day: BANK_FITS.day,
      words: BANK_FITS.words,
      amount: BANK_FITS.amount,
      currency: BANK_FITS.currency,
      stands: BANK_FITS.stands,
      company: BANK_FITS.company,
    },
  ],
  [BANK_MATCHES_SOURCE]: [
    'bank_source_matches',
    {
      account: BANK_MATCHES.account,
      day: BANK_MATCHES.day,
      words: BANK_MATCHES.words,
      amount: BANK_MATCHES.amount,
      entries: BANK_MATCHES.entries,
      difference: BANK_MATCHES.difference,
      currency: BANK_MATCHES.currency,
      stands: BANK_MATCHES.stands,
      matched_on: BANK_MATCHES.made,
      company: BANK_MATCHES.company,
    },
  ],
  [BANK_STATEMENTS_SOURCE]: [
    'bank_source_statements',
    {
      account: BANK_STATEMENTS.account,
      statement: BANK_STATEMENTS.name,
      first_day: BANK_STATEMENTS.first,
      last_day: BANK_STATEMENTS.last,
      lines: BANK_STATEMENTS.lines,
      opening: BANK_STATEMENTS.opening,
      closing: BANK_STATEMENTS.closing,
      checked: BANK_STATEMENTS.checked,
      books: BANK_STATEMENTS.books,
      difference: BANK_STATEMENTS.difference,
      currency: BANK_STATEMENTS.currency,
      came_on: BANK_STATEMENTS.came,
      company: BANK_STATEMENTS.company,
    },
  ],
};
/** CARD-1: the ledger says which lines this person may see. Whoever is not told
 * the bank as a whole (they may not read every journal) gets their own alone,
 * whatever else their roles allow. */
async function papersRead(
  at: EngineReadAt,
  partIds: readonly string[],
): Promise<EngineRelation> {
  const asked = booksGate(at).slice(0, 3);
  const { rows } = await at.client.query(
    'SELECT FROM north_star_internal.bank_source_papers($1, $2, $3, true)',
    asked,
  );
  if (!rows.length) return { kind: 'refused' };
  const values: unknown[] = [
    ...asked,
    `${companyTypeOf(at)} ${at.companies[0]!.company}`,
    at.person.recordId,
    at.storage.accountLinkTarget?.entityId ?? null,
  ];
  const people = at.storage.entities.find(
    ({ entityId }) => entityId === at.storage.accountLinkTarget?.entityId,
  );
  const [name] =
    at.view.engines?.sources
      .find((one) => one.sourceId === BANK_PAPERS_SOURCE)
      ?.columns.find(({ columnId }) => columnId === BANK_PAPERS.holder)
      ?.rests?.names?.flatMap(({ fieldIds }) => fieldIds) ?? [];
  const called = people?.columns.find((one) => one.canonicalFieldId === name);
  return {
    kind: 'statement',
    text: `SELECT b.row_id, b.account, b.day, b.words, b.amount, b.currency, b.paper, b.record, $4::text AS company,
        CASE WHEN b.person IS NOT NULL THEN $6::text || ' ' || b.person END AS person,
        coalesce(b.person = $5::uuid, false) AS mine, CASE WHEN b.named_other THEN 'The record names somebody else now. Say again who holds it.' ELSE ${called ? `p.${quoted(called.physicalName)}::text` : 'NULL::text'} END AS holder
      FROM north_star_internal.bank_source_papers($1, $2, $3, false) b
      ${called ? `LEFT JOIN north_star_module.${quoted(people!.physicalTableName)} p ON (p.tenant_id, p.environment_id, p.${quoted(people!.recordIdentity.column)}) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), b.person)` : ''}
      ${partIds.includes(`${BANK_PROVIDER}:part.bank`) ? '' : 'WHERE b.person = $5::uuid'}`,
    values,
    columns: {
      account: BANK_PAPERS.account,
      day: BANK_PAPERS.day,
      words: BANK_PAPERS.words,
      amount: BANK_PAPERS.amount,
      currency: BANK_PAPERS.currency,
      holder: BANK_PAPERS.holder,
      ...(name && { person: BANK_PAPERS.person }),
      mine: BANK_PAPERS.mine,
      paper: BANK_PAPERS.paper,
      record: BANK_PAPERS.record,
      company: BANK_PAPERS.company,
    },
  };
}
registerEngineSourceReader({
  provider: BANK_PROVIDER,
  source: async (at, sourceId, partIds): Promise<EngineRelation> => {
    if (sourceId === BANK_PAPERS_SOURCE) return papersRead(at, partIds);
    const [from, columns] = BANK_READS[sourceId]!;
    // The bank's own right, or the tick of who prepares the month, is said to be
    // missing in words, and is no error.
    const { rows } = await at.client.query(
      `SELECT FROM north_star_internal.${from}($1, $2, $3, true)`,
      booksGate(at).slice(0, 3),
    );
    if (!rows.length) return { kind: 'refused' };
    return {
      kind: 'statement',
      // The number of an account has no space, and stands before its name.
      text: `SELECT b.*,${sourceId === BANK_STATEMENTS_SOURCE ? " CASE WHEN b.opening IS NULL OR b.closing IS NULL THEN 'no' ELSE 'yes' END AS checked," : ''}${'account_number' in columns ? " split_part(b.account, ' ', 1) AS account_number," : ''} $4::text AS company FROM north_star_internal.${from}($1, $2, $3, false) b${sourceId === BANK_FITS_SOURCE ? " WHERE b.matched = 'no'" : ''}`,
      values: [
        ...booksGate(at).slice(0, 3),
        `${companyTypeOf(at)} ${at.companies[0]!.company}`,
      ],
      columns,
    };
  },
  // What the act of matching would find on each line of the page.
  shown: async ({ view, company, acts }, sourceId, rows) =>
    (sourceId === BANK_FITS_SOURCE &&
      (await acts?.('matchLine')?.tells?.(
        view,
        company,
        rows.map(({ rowId }) => rowId),
      ))) ||
    new Map(),
});

const CURE = {
  receivable:
    'Open accounts of customers on the page of the company: it names each paper and each posting that has none.',
  payable:
    'Open accounts of suppliers on the page of the company: it names each paper and each posting that has none.',
} as const;
registerEngineSourceReader({
  provider: OWED_PROVIDER,
  source: async (at, _sourceId, partIds) => {
    const [company, ...rest] = booksGate(at);
    if (!(await booksAnswer(at))) return { kind: 'refused' };
    const values: unknown[] = [company, ...rest];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const own = bind(`${companyTypeOf(at)} ${String(company)}`);
    const day = bind(at.companies[0]!.day);
    const text = (['receivable', 'payable'] as const)
      .filter((one) => partIds.includes(`${OWED_PROVIDER}:part.${one}`))
      .map((direction) => {
        const papers = issued(at)
          .filter((item) => item.direction === direction)
          .map((item) => {
            const stored = dueStorage(at.storage, item.entityId);
            const balance = `r.${stored.column(item.balanceFieldId)}::numeric`;
            return `SELECT r.${stored.column(item.currencyFieldId)}::text AS currency, ${item.side === 'debit' ? balance : `-${balance}`} AS amount
                FROM ${stored.table} r
               WHERE ${stored.live('r')} AND r.${stored.column(item.stateFieldId)}::text = ANY(${bind([item.states.open, item.states.partiallySettled])}::text[])`;
          })
          .join(' UNION ALL ');
        const net = direction === 'receivable' ? 'b.net' : '-b.net';
        const netHome =
          direction === 'receivable' ? 'b.home_net' : '-b.home_net';
        // CURRENCY-1: at home a paper in the money of the books carries itself.
        const carried = `CASE WHEN l.home IS NULL THEN NULL WHEN l.home = coalesce(p.currency, l.currency) THEN coalesce(p.amount, 0) ELSE coalesce(q.carried, 0) END`;
        return `SELECT '${direction}/' || c.currency AS row_id, '${OWED_WHAT[direction]}' AS what, c.currency, c.own, c.books, c.own - c.books AS difference,
            c.carried, c.books_home, c.on_top, c.carried - c.books_home + c.on_top AS difference_home, c.home,
            ${bind(CURE[direction])}::text AS cure, ${own}::text AS company
          FROM (SELECT coalesce(p.currency, l.currency) AS currency, coalesce(p.amount, 0) AS own, coalesce(l.amount, 0) AS books,
              ${carried} AS carried, l.books_home, CASE WHEN l.home IS NOT NULL THEN coalesce(m.amount, 0) END AS on_top, l.home
            FROM (SELECT x.currency, sum(x.amount) AS amount FROM (${papers}) x GROUP BY 1) p
            FULL JOIN (SELECT b.currency, sum(${net}) AS amount, sum(${netHome}) AS books_home, min(b.home_currency) AS home
              FROM north_star_internal.ledger_source_balances($1, $2, $3, $4, ${day}::date) b WHERE b.kind = '${direction}' GROUP BY 1) l
              ON l.currency = p.currency
            LEFT JOIN (SELECT a.currency, sum(a.carried) AS carried FROM abroad a WHERE a.direction = '${direction}' GROUP BY 1) q
              ON q.currency = coalesce(p.currency, l.currency)
            LEFT JOIN north_star_internal.currency_source_month_ends($1, $2, $3, $4, ${day}::date) m
              ON (m.direction, m.currency) = ('${direction}', coalesce(p.currency, l.currency))) c
          WHERE c.own <> 0 OR c.books <> 0 OR c.books_home <> 0`;
      })
      .join('\nUNION ALL\n');
    return text
      ? {
          kind: 'statement',
          steps:
            'abroad AS MATERIALIZED (SELECT * FROM north_star_internal.currency_source_papers($1, $2, $3, $4, false, NULL))',
          text,
          values,
          columns: {
            carried: OWED_BESIDE.carried,
            books_home: OWED_BESIDE.booksHome,
            on_top: OWED_BESIDE.onTop,
            difference_home: OWED_BESIDE.differenceHome,
            home: OWED_BESIDE.home,
            what: OWED_BESIDE.what,
            own: OWED_BESIDE.own,
            books: OWED_BESIDE.books,
            difference: OWED_BESIDE.difference,
            currency: OWED_BESIDE.currency,
            cure: OWED_BESIDE.cure,
            company: OWED_BESIDE.company,
          },
        }
      : NOTHING;
  },
});

registerEngineSourceReader({
  provider: STOCK_BESIDE_PROVIDER,
  source: async (at): Promise<EngineRelation> => {
    if (!(await booksAnswer(at))) return { kind: 'refused' };
    return {
      kind: 'statement',
      text: `SELECT s.*, 'Stock' AS what, $6::text AS cure, $5::text AS company
          FROM north_star_internal.stock_source_beside_books($1, $2, $3, $4) s`,
      values: [
        ...booksGate(at),
        `${companyTypeOf(at)} ${at.companies[0]!.company}`,
        'Movements that wait to be booked, and journals on the stock account that no movement made.',
      ],
      columns: {
        what: STOCK_BESIDE.what,
        own: STOCK_BESIDE.own,
        books: STOCK_BESIDE.books,
        held: STOCK_BESIDE.held,
        difference: STOCK_BESIDE.difference,
        currency: STOCK_BESIDE.currency,
        cure: STOCK_BESIDE.cure,
        company: STOCK_BESIDE.company,
      },
    };
  },
});

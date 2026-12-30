/**
 * TOGETHER-1: the reading half of `together-sources.ts`. The figures are those
 * of `companies-together.ts`, which asks the database's own gate in every
 * company before and after; the shared lines are the rows of the company's own
 * list, read as this person. It writes nothing and it opens no new way to
 * another company: `companies` are those the block asked every right in.
 *
 * Which companies are in it is said by the rows of that list. One that is in it
 * and may not be read here is told by the one sentence every block has, never
 * by its name, a number or an amount.
 */
import type { Pool } from 'pg';

import { companyNamesAnd, joinedWords } from './together-words.js';
import {
  ACCOUNT_KINDS,
  type ACCOUNT_GROUPS,
} from '../../canonical-model/src/books-sources.js';
import type { SourceRow } from '../../canonical-model/src/source-report-read.js';
import type { STATEMENTS } from '../../canonical-model/src/together-sources.js';
import {
  TOGETHER_COLUMNS as C,
  TOGETHER_DIFFERS_SOURCE,
  TOGETHER_GROUP_OF,
  TOGETHER_LINES_SOURCE,
  TOGETHER_LIST_CHOICE,
  TOGETHER_PROVIDER,
  TOGETHER_SOURCE,
  type SharedLineList,
  type TogetherWhy,
} from '../../canonical-model/src/together-sources.js';
import { wholeListRows } from '../../runtime/src/whole-list-rows.js';
import type {
  CompaniesTogether,
  CompaniesTogetherGateway,
} from './companies-together.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
} from './engine-source-reads.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { activeReportCompanies } from './grouped-report.js';
import { groupOf, type GroupedAccount } from './ledger-groups.js';
import { storageOf } from './release-payload.js';
import { moduleRead } from './stock-numbers-read.js';

/** The figures of the composition that reads through this pool: a reader is
 * registered once, a composition is made many times. */
const figures = new WeakMap<object, CompaniesTogetherGateway>();
export const answerTogetherOf = (
  pool: Pool,
  together: CompaniesTogetherGateway,
): void => {
  figures.set(pool, together);
};

const CLASSES = ['asset', 'liability', 'equity', 'income', 'expense'] as const;
const groupId = (account: GroupedAccount) =>
  TOGETHER_GROUP_OF[groupOf(account) as keyof typeof ACCOUNT_GROUPS];
const GROUP_IDS = JSON.stringify(
  Object.fromEntries(
    CLASSES.flatMap((one: GroupedAccount['class']) =>
      [...Object.keys(ACCOUNT_KINDS), ''].map((kind) => [
        `${one}/${kind}`,
        groupId({ class: one, group: `northstar.ledger:role.${kind}` }),
      ]),
    ),
  ),
);
const statementOf = (kind: GroupedAccount['class']): keyof typeof STATEMENTS =>
  kind === 'income' || kind === 'expense' ? 'income' : 'balance';
/** Costs and what is owed stand below zero, so that a statement adds up. */
const signed = (kind: GroupedAccount['class'], amount: string) =>
  kind === 'income' || kind === 'asset' ? amount : negated(amount);
const negated = (amount: string) =>
  /^-?0(?:\.0*)?$/u.test(amount)
    ? amount.replace('-', '')
    : amount.startsWith('-')
      ? amount.slice(1)
      : `-${amount}`;
/** Two amounts of one currency, added exactly. */
export function sumOf(one: string, other: string): string {
  const places = Math.max(
    ...[one, other].map((text) => (text.split('.')[1] ?? '').length),
  );
  const units = (text: string) => {
    const [whole, part = ''] = text.replace('-', '').split('.');
    const all = BigInt(whole! + part.padEnd(places, '0'));
    return text.startsWith('-') ? -all : all;
  };
  const sum = units(one) + units(other);
  const digits = (sum < 0n ? -sum : sum).toString().padStart(places + 1, '0');
  const at = digits.length - places;
  return `${sum < 0n ? '-' : ''}${digits.slice(0, at)}${places ? `.${digits.slice(at)}` : ''}`;
}

interface Placed {
  /** By account number; an account on two lines stands on none. */
  readonly lines: ReadonlyMap<string, string>;
  readonly twice: readonly string[];
}
interface Members {
  readonly ids: readonly string[];
  readonly names: ReadonlyMap<string, string>;
  readonly placed: ReadonlyMap<string, Placed>;
  /** Of those in it, one or more is not this person's to read. */
  readonly partly: boolean;
  /** Companies with books, readable here, of which no account is placed. */
  readonly outside: readonly string[];
}

/** The rows of the list, sorted by account. */
function placedBy(
  list: SharedLineList,
  rows: readonly (readonly unknown[])[],
): Placed {
  const lines = new Map<string, Set<string>>();
  for (const [account, line] of rows) {
    const code = String(account ?? '').trim();
    const word = String(line ?? '').trim();
    if (!code || !word) continue;
    lines.set(
      code,
      (lines.get(code) ?? new Set()).add(list.lines?.[word] ?? word),
    );
  }
  return {
    lines: new Map(
      [...lines].flatMap(([code, all]) =>
        all.size === 1 ? [[code, [...all][0]!] as const] : [],
      ),
    ),
    twice: [...lines].flatMap(([code, all]) => (all.size > 1 ? [code] : [])),
  };
}

async function membersOf(
  { view, pool, queryGateway, companies = [] }: EnginePrepareAsk,
  list: SharedLineList,
): Promise<Members | 'many'> {
  const storage = await storageOf(pool, view);
  const table = storage.entities.find((e) => e.entityId === list.entityId);
  if (!table?.legalEntity) throw new Error('The shared lines have no company');
  const company = q(table.legalEntity.column);
  const read = await moduleRead(pool, view, async (client) => {
    const open = await activeReportCompanies(client, storage.entities, view);
    const { rows } = await client.query<{ id: string }>(
      `SELECT DISTINCT ${company}::text AS id FROM north_star_module.${q(table.physicalTableName)}
        WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
          AND archived_at IS NULL AND ${company}=ANY($1::uuid[])`,
      [open.map(({ id }) => id)],
    );
    const inIt = new Set(rows.map(({ id }) => id));
    const books = await client.query<{ id: string }>(
      `SELECT c.id::text AS id FROM unnest($1::uuid[]) c(id)
        CROSS JOIN LATERAL north_star_internal.ledger_source_days(c.id,$2,$3,$4) d`,
      [
        companies.filter((id) => !inIt.has(id)),
        view.release.releaseId,
        view.pointer.fence,
        view.entryPolicyVersion,
      ],
    );
    return { open, inIt, outside: books.rows.map(({ id }) => id) };
  });
  const placed = new Map<string, Placed>();
  for (const id of companies.filter((one) => read.inIt.has(one))) {
    const found = await wholeListRows(
      queryGateway,
      view,
      {
        queryId: list.queryId,
        fieldIds: [list.accountFieldId, list.lineFieldId],
      },
      id,
    );
    if (found === 'many') return 'many';
    if (found) placed.set(id, placedBy(list, found));
  }
  // Only of companies that may be read: two of one name would tell of another.
  const names = companyNamesAnd(
    read.open.filter(({ id }) => companies.includes(id)),
  );
  return {
    ids: [...placed.keys()],
    names,
    placed,
    partly: placed.size < read.inIt.size,
    outside: read.outside.map((id) => names.get(id)!).sort(),
  };
}

/** What a person should know of the lines, whatever the report shows. */
const saidOf = ({ names, placed, outside }: Members): string[] => [
  ...(outside.length
    ? [
        `Not in it, because none of its accounts stands on a shared line: ${joinedWords(outside)}.`,
      ]
    : []),
  ...[...placed].flatMap(([id, { twice }]) =>
    twice.length
      ? [
          `${names.get(id)!}: ${joinedWords(twice)} ${twice.length === 1 ? 'stands' : 'stand'} on more than one shared line, so ${twice.length === 1 ? 'it counts' : 'they count'} as on none.`,
        ]
      : [],
  ),
];
const lineOf = (
  { placed }: Members,
  company: string,
  code: string,
  account: string,
) =>
  placed.get(company)!.lines.get(code) ??
  // What is not closed yet is no account that anybody could place.
  (code ? `No shared line: ${account}` : account);

/**
 * CURRENCY-1 fills this in: a company whose books are at home in another
 * currency is translated, and what is left over then stands in a row of its
 * own, never inside another figure. Until then two currencies are refused.
 */
const currencyDifference = (): SourceRow[] => [];

function balanceRows(answer: CompaniesTogether, members: Members): SourceRow[] {
  const name = (id: string) => members.names.get(id)!;
  const { currency } = answer;
  return [
    ...answer.accounts.map((one): SourceRow => {
      const own = signed(one.class, one.amount);
      const out = signed(one.class, one.out);
      const account = one.code ? `${one.code} ${one.label}` : one.label;
      return {
        [C.statement]: statementOf(one.class),
        [C.group]: groupId(one),
        [C.line]: lineOf(members, one.company, one.code, account),
        [C.company]: name(one.company),
        [C.code]: one.code || null,
        [C.account]: account,
        [C.what]: 'own',
        [C.currency]: currency,
        [C.own]: own,
        [C.out]: out,
        [C.together]: sumOf(own, out),
      };
    }),
    ...answer.owed
      .filter(({ difference }) => difference !== null)
      .map((one): SourceRow => ({
        [C.statement]: 'balance',
        [C.group]: 'k_differs',
        [C.line]: `Differs between ${name(one.owed)} and ${name(one.owing)}`,
        [C.what]: 'differs',
        [C.currency]: currency,
        [C.own]: sumOf(one.signed, negated(one.signed)),
        [C.out]: one.signed,
        [C.together]: one.signed,
      })),
    ...currencyDifference(),
  ];
}

const smaller = (one: string, other: string) =>
  sumOf(one, negated(other)).startsWith('-') ? one : other;

function differenceRows(
  answer: CompaniesTogether,
  { names }: Members,
): SourceRow[] {
  const { currency } = answer;
  const row = (
    first: string,
    second: string,
    why: TogetherWhy,
    says?: readonly [string, string],
    more: SourceRow = {},
  ): SourceRow => ({
    [C.first]: names.get(first)!,
    [C.second]: names.get(second)!,
    [C.why]: why,
    [C.currency]: says ? currency : null,
    [C.firstSays]: says?.[0] ?? null,
    [C.secondSays]: says?.[1] ?? null,
    [C.difference]: says ? sumOf(says[0], negated(says[1])) : null,
    ...more,
  });
  return [
    ...answer.owed.flatMap((one) =>
      one.difference === null
        ? []
        : [row(one.owed, one.owing, 'owed', [one.saysOwed, one.saysOwing])],
    ),
    ...answer.linked.flatMap((one): SourceRow[] => {
      const { seller, buyer } = one;
      if (!('owedToSeller' in one)) return [row(seller, buyer, 'unread')];
      const says = [one.owedToSeller, one.owedByBuyer] as const;
      const papers = (one.papers ?? []).map(({ invoice, bill }) =>
        row(
          seller,
          buyer,
          bill.number === null
            ? 'no_bill'
            : invoice.number === null
              ? 'no_invoice'
              : 'papers',
          [invoice.open, bill.open],
          { [C.firstPaper]: invoice.number, [C.secondPaper]: bill.number },
        ),
      );
      return [
        ...papers,
        // A credit of one side lowers what is owed and names no paper.
        ...(one.difference !== null && !papers.length
          ? [row(seller, buyer, 'papers', says)]
          : []),
        ...(one.taken === null
          ? [
              row(seller, buyer, one.why, says, {
                [C.difference]: null,
                [C.twice]: smaller(...says),
              }),
            ]
          : []),
      ];
    }),
    ...answer.unset.map(([one, other]) => row(one, other, 'unset')),
  ];
}

/** Sentences for whoever reads a statement: the first few, and where the rest is. */
const MOST_SAID = 5;
function differenceWords(
  answer: CompaniesTogether,
  { names }: Members,
): string[] {
  const unit = answer.currency === null ? '' : ` ${answer.currency}`;
  const day = answer.through;
  const all = [
    ...answer.owed.flatMap((one) => {
      if (one.difference === null) return [];
      const [first, second] = [names.get(one.owed)!, names.get(one.owing)!];
      return [
        `${first} says ${second} owes it ${one.saysOwed}${unit}, ${second} says ${one.saysOwing}: ${one.difference} differs on ${day}.`,
      ];
    }),
    ...answer.linked.flatMap((one) => {
      const [first, second] = [names.get(one.seller)!, names.get(one.buyer)!];
      if (!('owedToSeller' in one))
        return [
          `What ${second} owes ${first} by invoice could not be read whole, so nothing of it is taken out.`,
        ];
      if (one.taken === null)
        return [
          `${first} has ${one.owedToSeller}${unit} of invoices open at ${second}, ${second} has ${one.owedByBuyer} of them as bills: nothing is taken out, because ${one.why === 'books' ? 'papers and books do not agree' : 'it stands on more than one account'}.`,
        ];
      return one.difference === null
        ? []
        : [
            `${first} has ${one.owedToSeller}${unit} of invoices open at ${second}, ${second} has ${one.owedByBuyer} of them as bills: ${one.difference} differs on ${day}.`,
          ];
    }),
  ];
  return all.length > MOST_SAID
    ? [
        ...all.slice(0, MOST_SAID),
        `${String(all.length - MOST_SAID)} more: a report over “What does not match between the companies” names them.`,
      ]
    : all;
}

const NOTHING_TO_ADD =
  'This adds up two companies or more that you may read. A company is in it once a row of its own list of shared lines places one of its accounts.';

registerEngineSourceReader({
  provider: TOGETHER_PROVIDER,
  async prepare(ask): Promise<EngineRelation> {
    const { view, sourceId, period, chosen, declared } = ask;
    const together = figures.get(ask.pool);
    const list = (
      declared?.detail as
        { readonly lists: Readonly<Record<string, SharedLineList>> } | undefined
    )?.lists[chosen?.[TOGETHER_LIST_CHOICE] ?? ''];
    if (!together || !period || !list) return { kind: 'refused' };
    const members = await membersOf(ask, list);
    if (members === 'many') return { kind: 'tooMany' };
    if (members.ids.length < 2) return { kind: 'refused', why: NOTHING_TO_ADD };
    const said = saidOf(members);
    const partly = members.partly && { partly: true as const };
    if (sourceId === TOGETHER_LINES_SOURCE)
      return {
        kind: 'statement',
        text: `SELECT c.id||'/'||b.row_id AS row_id,b.day,b.entry,c.name AS company,b.code,b.account,b.currency,
            CASE WHEN b.class IN ('income','expense') THEN 'income' ELSE 'balance' END AS statement,
            coalesce($7::jsonb->>(b.class||'/'||b.kind),$7::jsonb->>(b.class||'/')) AS grouped,
            coalesce(c.lines->>b.code,'No shared line: '||b.account) AS line,
            CASE WHEN b.class IN ('income','expense') THEN -b.net ELSE b.net END AS amount
          FROM jsonb_to_recordset($1::jsonb) c(id text,name text,lines jsonb)
          CROSS JOIN LATERAL north_star_internal.ledger_source_lines(c.id::uuid,$2,$3,$4,$5::date,$6::date) b`,
        values: [
          JSON.stringify(
            members.ids.map((id) => ({
              id,
              name: members.names.get(id),
              lines: Object.fromEntries(members.placed.get(id)!.lines),
            })),
          ),
          view.release.releaseId,
          view.pointer.fence,
          view.entryPolicyVersion,
          period.from,
          period.to,
          GROUP_IDS,
        ],
        columns: {
          day: C.day,
          entry: C.entry,
          statement: C.statement,
          grouped: C.group,
          line: C.line,
          company: C.company,
          code: C.code,
          account: C.account,
          currency: C.currency,
          amount: C.amount,
        },
        said,
        ...partly,
      };
    const answer = await together.read(view, {
      companies: members.ids,
      from: period.from,
      through: period.to,
    });
    const named = (ids: readonly string[]) =>
      joinedWords(ids.map((id) => members.names.get(id)!));
    switch (answer.kind) {
      case 'together':
        break;
      case 'narrow':
      case 'tooMany':
        return { kind: 'tooMany' };
      case 'booksNotStarted':
        return {
          kind: 'refused',
          why: `The books of ${named(answer.companies)} have no first day yet, so nothing is added up.`,
        };
      case 'currencies':
        return {
          kind: 'refused',
          why: `These books are not all in one currency, and nothing is converted here: ${answer.companies
            .filter(({ currencies }) => currencies.length)
            .map(
              ({ company, currencies }) =>
                `${named([company])} in ${joinedWords(currencies)}`,
            )
            .join('; ')}.`,
        };
      case 'failed':
        return {
          kind: 'refused',
          why: 'The books could not be read just now. Try again.',
        };
      default:
        return { kind: 'refused' };
    }
    const rows =
      sourceId === TOGETHER_SOURCE
        ? balanceRows(answer, members)
        : sourceId === TOGETHER_DIFFERS_SOURCE
          ? differenceRows(answer, members)
          : null;
    if (!rows) throw new Error(`Nothing lists ${sourceId}`);
    return {
      kind: 'rows',
      rows: rows.map((values, at) => ({ rowId: String(at), values })),
      said: [
        ...said,
        ...(sourceId === TOGETHER_SOURCE
          ? [
              ...differenceWords(answer, members),
              'Income and costs of invoices and bills between these companies are not taken out yet: both still count.',
            ]
          : []),
      ],
      ...partly,
    };
  },
});

/**
 * TOGETHER-1: the reading half of `together-sources.ts`. The figures are those
 * of `companies-together.ts`, which asks the database's own gate in every
 * company before and after; the shared lines are the rows of the company's own
 * list, read as this person. It writes nothing and it opens no new way to
 * another company: `companies` are those the block asked every right in.
 *
 * Which companies are in it is said by the rows of that list, which is read only
 * where the person may read all of it. Of any other company nothing is looked
 * up, not even whether it has rows; that there is one is said by the one
 * sentence every block has, by the rights alone.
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
const isNothing = (amount: string) => /^-?0(?:\.0*)?$/u.test(amount);
const negated = (amount: string) =>
  isNothing(amount)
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
  /** In one of the companies the list is not whole for this person. */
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
  const read = await moduleRead(pool, view, async (client) => {
    const books = await client.query<{ id: string }>(
      `SELECT c.id::text AS id FROM unnest($1::uuid[]) c(id)
        CROSS JOIN LATERAL north_star_internal.ledger_source_days(c.id,$2,$3,$4) d`,
      [
        companies,
        view.release.releaseId,
        view.pointer.fence,
        view.entryPolicyVersion,
      ],
    );
    return {
      open: await activeReportCompanies(client, storage.entities, view),
      books: new Set(books.rows.map(({ id }) => id)),
    };
  });
  // Only of companies that may be read: two of one name would tell of another.
  const names = companyNamesAnd(
    read.open.filter(({ id }) => companies.includes(id)),
  );
  const placed = new Map<string, Placed>();
  const outside: string[] = [];
  let partly = false;
  for (const id of companies) {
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
    if (!found) partly = true;
    else if (found.length) placed.set(id, placedBy(list, found));
    else if (read.books.has(id)) outside.push(names.get(id)!);
  }
  return {
    ids: [...placed.keys()],
    names,
    placed,
    partly,
    outside: outside.sort(),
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
        [C.company]: 'Between them',
        [C.what]: 'differs',
        [C.currency]: currency,
        [C.own]: sumOf(one.signed, negated(one.signed)),
        [C.out]: one.signed,
        [C.together]: one.signed,
      })),
    ...goodsRows(answer),
    ...currencyDifference(),
  ];
}

/** Two lines that no company has: what the goods still hold of a gain is not
 * equity yet, and what could not follow them is said where the result is. */
const goodsRows = ({ goods, currency }: CompaniesTogether): SourceRow[] =>
  (
    [
      ['income', 'd_other_income', GAIN_LOST, goods?.lost],
      ['balance', 'j_equity', GAIN_HELD, goods?.held],
    ] as const
  ).flatMap(([statement, group, line, amount]) =>
    amount === undefined || isNothing(amount)
      ? []
      : [
          {
            [C.statement]: statement,
            [C.group]: group,
            [C.line]: line,
            [C.company]: 'Between them',
            [C.what]: 'goods',
            [C.currency]: currency,
            [C.own]: sumOf(amount, negated(amount)),
            [C.out]: amount,
            [C.together]: amount,
          },
        ],
  );
const GAIN_LOST = 'Gain between own companies that could not be taken out';
const GAIN_HELD = 'Gain between own companies still in the goods';

const BOTH_SAY: ReadonlySet<string> = new Set([
  'halves',
  'untied',
  'cost',
  'credited',
]);
/** A credit that only one of the two has on the paper in this time. */
const oneSided = (one: { readonly sold: string; readonly bought: string }) =>
  isNothing(one.sold) || isNothing(one.bought);
const smaller = (one: string, other: string) =>
  sumOf(one, negated(other)).startsWith('-') ? one : other;

/** Exported for its own test: the rows of what does not match. */
export function differenceRows(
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
        // A credit of one side lowers what is owed and names no paper: the whole
        // difference has a row wherever the papers do not add up to it.
        ...(!isNothing(
          sumOf(
            (one.papers ?? []).reduce(
              (all, { invoice, bill }) =>
                sumOf(all, sumOf(bill.open, negated(invoice.open))),
              '0',
            ),
            sumOf(says[0], negated(says[1])),
          ),
        )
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
    ...(answer.goods?.left ?? []).map((one) => {
      // Only of a sale and of a credit do both sides say something.
      const both = BOTH_SAY.has(one.why);
      if (one.why === 'credited' && oneSided(one))
        // What the other did is not seen on this paper: no amount is said of it.
        return row(one.seller, one.buyer, one.why, undefined, {
          [C.currency]: currency,
          [C.firstPaper]: one.number,
          [C.secondPaper]: one.billNumber,
          [isNothing(one.sold) ? C.secondSays : C.firstSays]: isNothing(
            one.sold,
          )
            ? one.bought
            : one.sold,
        });
      return row(one.seller, one.buyer, one.why, undefined, {
        [C.currency]: currency,
        [C.firstPaper]: one.number,
        [C.secondPaper]: one.billNumber,
        [C.firstSays]: one.sold,
        [C.secondSays]: both ? one.bought : null,
        ...(one.why === 'credited'
          ? { [C.difference]: sumOf(one.sold, negated(one.bought)) }
          : { [C.twice]: both ? smaller(one.sold, one.bought) : null }),
      });
    }),
    ...(answer.goods?.loose ?? []).map((one) =>
      row(one.seller, one.buyer, 'unused', undefined, {
        [C.currency]: currency,
        [one.side === 'seller' ? C.firstSays : C.secondSays]: one.amount,
      }),
    ),
    ...(['stocked', 'twice'] as const).flatMap((why) =>
      (answer.goods?.standing[why] ?? []).map((one) =>
        row(one.seller, one.buyer, why, undefined, {
          [C.currency]: currency,
          [C.firstPaper]: one.number,
          [C.secondPaper]: one.billNumber,
          [why === 'twice' ? C.twice : C.secondSays]: one.amount,
        }),
      ),
    ),
    ...(answer.goods?.standing.lost ?? []).map((one) => ({
      ...row(one.company, one.company, 'lost'),
      [C.second]: 'Between them',
      [C.currency]: currency,
      [C.firstSays]: one.amount,
    })),
    ...answer.unset.map(([one, other]) => row(one, other, 'unset')),
  ];
}

/** Sentences for whoever reads a statement: the first few, and where the rest is. */
const MOST_SAID = 20;
/** Papers, or pairs of companies, named in one sentence. */
const MOST_NAMED = 5;
const someOf = (words: readonly string[]) =>
  joinedWords([
    ...words.slice(0, MOST_NAMED),
    ...(words.length > MOST_NAMED
      ? [`${String(words.length - MOST_NAMED)} more`]
      : []),
  ]);
const NOTHING_OF_KIND =
  'Nothing of them is taken out: if there are any, they still count as sales, as costs and as owed, and so does any gain in the goods.';
/** Exported for its own test. */
export function differenceWords(
  answer: CompaniesTogether,
  { names }: Members,
): string[] {
  const unit = answer.currency === null ? '' : ` ${answer.currency}`;
  const day = answer.through;
  const unread = new Set(answer.unread.map((pair) => pair.join(' ')));
  const all = [
    ...answer.owed.flatMap((one) => {
      if (one.difference === null) return [];
      const [first, second] = [names.get(one.owed)!, names.get(one.owing)!];
      return [
        `${first} says ${second} owes it ${one.saysOwed}${unit}, ${second} says ${one.saysOwing}: ${one.difference} differs on ${day}.`,
      ];
    }),
    ...(answer.unread.length
      ? [
          `What some of these companies billed and credited each other could not be read whole, so nothing of it is taken out: ${someOf(answer.unread.map(([seller, buyer]) => `${names.get(seller)!} to ${names.get(buyer)!}`))}. If there is any, it still counts as sales, as costs and as owed, and so does any gain in the goods.`,
        ]
      : []),
    ...answer.gone.map(
      (kind) =>
        `Papers of the kind “${kind}” that these companies billed each other with can no longer be read, because its design has changed. ${NOTHING_OF_KIND}`,
    ),
    ...answer.linked.flatMap((one) => {
      const [first, second] = [names.get(one.seller)!, names.get(one.buyer)!];
      if (unread.has(`${one.seller} ${one.buyer}`)) return [];
      if (!('owedToSeller' in one))
        return [
          `What ${second} owes ${first} by invoice could not be read whole, so nothing of it is taken out.`,
        ];
      if (one.taken === null)
        return [
          `${first} has ${one.owedToSeller}${unit} of invoices open at ${second}, ${second} has ${one.owedByBuyer} of them as bills: nothing is taken out, because ${one.why === 'books' ? 'papers and books do not agree' : 'it stands on more than one account'}.`,
        ];
      return one.difference === null
        ? one.papers?.length
          ? [
              `${String(one.papers.length)} invoices of ${first} to ${second} and their bills are not open for the same, and it comes to the same in all.`,
            ]
          : []
        : [
            `${first} has ${one.owedToSeller}${unit} of invoices open at ${second}, ${second} has ${one.owedByBuyer} of them as bills: ${one.difference} differs on ${day}.`,
          ];
    }),
    ...goodsWords(answer, names),
    ...answer.unset.map(
      ([one, other]) =>
        `${names.get(one)!} and ${names.get(other)!} have set no accounts for each other: what stands between them outside their invoices cannot be told.`,
    ),
  ];
  return firstOf(
    all,
    'a report over “What does not match between the companies” names them.',
  );
}
const LEFT_BECAUSE = {
  halves: 'the two do not come to the same in this time',
  untied:
    'the goods are not tied to both papers, each item for what it was billed',
  cost: 'what the goods cost may not be read',
} as const;
function goodsWords(
  { goods, noKind, currency, from, through }: CompaniesTogether,
  names: Members['names'],
): string[] {
  if (!goods)
    return [
      'There is too much between these companies to be worked out here: what they billed each other still counts on both sides, and so does any gain in the goods.',
    ];
  const unit = currency === null ? '' : ` ${currency}`;
  const { stocked, twice, lost } = goods.standing;
  const total = (all: readonly { readonly amount: string }[]) =>
    all.reduce((sum, { amount }) => sumOf(sum, amount), '0');
  const papers = (all: readonly { readonly number: string }[]) =>
    someOf(all.map(({ number }) => number));
  return [
    ...(noKind
      ? [
          'No kind of invoice becomes a bill in another company now, and none did between these companies, so an invoice from one of them to another that has no bill there is not named here.',
        ]
      : []),
    // What is too high in the balance sheet comes first: nothing else tells it.
    ...(stocked.length
      ? [
          `On ${through} the goods of ${String(stocked.length)} ${stocked.length === 1 ? 'invoice' : 'invoices'} between own companies (${papers(stocked)}) may still be in stock for the ${total(stocked)}${unit} they were billed for. What of it is a gain is not known, so it is not taken out: stock and equity may be too high by it.`,
        ]
      : []),
    ...(twice.length
      ? [
          `On ${through} goods that went back and had cost ${total(twice)}${unit} stand in the stock of both companies (${papers(twice)}): stock and equity are too high by it.`,
        ]
      : []),
    ...(lost.length && !isNothing(total(lost))
      ? [
          `Up to ${through}, ${total(lost)}${unit} of gain between own companies could not be taken out: as far as it is still in something made of the goods, or in an account that is neither a cost nor goods in stock, the balance sheet is too high by it.`,
        ]
      : []),
    ...goods.left.map((one) => {
      const [first, second] = [names.get(one.seller)!, names.get(one.buyer)!];
      switch (one.why) {
        case 'unbilled':
          return `${first} billed ${second} ${one.sold}${unit} with ${one.number}, and no bill that stands was made from it there${isNothing(one.bought) ? '' : `; ${one.bought} of it was credited since`}.`;
        case 'back':
          return `Of ${one.number}, goods that had cost ${one.sold}${unit} went back from ${second} to ${first}: that is out as well.`;
        case 'returned':
          return `Of ${one.number}, goods went back from ${second} to ${first}, and by ${through} the books of the two do not both say so: ${one.sold}${unit} that they had cost is not taken out, so the costs of ${first} are too low by it.`;
        case 'credited':
          if (isNothing(one.bought))
            return `On ${one.number}, ${first} credited ${second} ${one.sold}${unit} from ${from} through ${through}, and in that time ${second} used no credit on its bill: this credit is not taken out, so sales are too low by ${one.sold}.`;
          if (isNothing(one.sold))
            return `On ${one.number}, ${second} took ${one.bought}${unit} off its bill from ${from} through ${through}, and in that time ${first} credited nothing on it: this credit is not taken out, so costs are too low by ${one.bought}.`;
          return `On ${one.number}, ${first} credited ${second} ${one.sold}${unit} from ${from} through ${through}, and ${second} took ${one.bought} off its bill: these credits are not taken out, so sales are too low by ${one.sold} and costs by ${one.bought}.`;
        default:
          return `${first} billed ${second} with ${one.number}: from ${from} through ${through} ${one.sold}${unit} of it stays an income of ${first} and ${one.bought} a cost of ${second}, credits not counted, because ${LEFT_BECAUSE[one.why]}.`;
      }
    }),
    ...goods.loose.map(({ seller, buyer, side, amount }) => {
      const [first, second] = [names.get(seller)!, names.get(buyer)!];
      const [whose, by, paper, what] =
        side === 'seller'
          ? [first, `to ${second}`, 'invoice', 'sales']
          : [second, `from ${first}`, 'bill', 'costs'];
      const gone = amount.startsWith('-');
      return gone
        ? `From ${from} through ${through}, ${whose} took back ${amount.slice(1)}${unit} of credits ${by} that were used on no ${paper} the two companies share: that is not taken out, and ${what} are too high by it.`
        : `${whose} has ${amount}${unit} of credits ${by}, booked from ${from} through ${through}, that are used on no ${paper} the two companies share: they are not taken out, and ${what} are too low by them.`;
    }),
    ...(isNothing(goods.lost)
      ? []
      : [
          `${GAIN_LOST}: ${goods.lost}${unit}. It stands in something that was made of the goods, or in an account that is neither a cost nor goods in stock, and is too high there by it.`,
        ]),
  ];
}
const firstOf = (all: readonly string[], rest: string): string[] =>
  all.length > MOST_SAID
    ? [
        ...all.slice(0, MOST_SAID),
        `${String(all.length - MOST_SAID)} more: ${rest}`,
      ]
    : [...all];

/** What is true of the figures however a report keeps, sorts or shows them: a
 * filter of its own can drop a row, never one of these sentences. */
function figureWords(answer: CompaniesTogether, members: Members): string[] {
  const unit = answer.currency === null ? '' : ` ${answer.currency}`;
  const name = (id: string) => members.names.get(id)!;
  return [
    `Books closed through: ${answer.companies
      .map(
        (id, at) => `${name(id)} ${answer.closedThrough[at] ?? 'no day yet'}`,
      )
      .join(', ')}.`,
    ...firstOf(
      answer.accounts.flatMap((one) =>
        one.code && !members.placed.get(one.company)!.lines.has(one.code)
          ? [
              `On no shared line: ${one.code} ${one.label} of ${name(one.company)}, ${signed(one.class, one.amount)}${unit} from ${answer.from} through ${answer.through}.`,
            ]
          : [],
      ),
      'their lines begin with “No shared line”.',
    ),
    ...differenceWords(answer, members),
  ];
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
        said: [
          ...said,
          'These are the entries as they stand in the books; nothing is taken out between the companies here.',
        ],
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
      said: [...said, ...figureWords(answer, members)],
      ...partly,
    };
  },
});

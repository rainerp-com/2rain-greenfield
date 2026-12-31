/**
 * BOOKS-EASE-1: what the books know already of an act on a company, so that
 * nobody types it: the day the books are closed through, the statement that is
 * open, the lines that wait, the things in use. For each question it says what
 * it offers, what stands in it, or that it is not asked because the answer is
 * known (`known`). It reads through the functions the reviews of these acts read
 * through, which ask the person's right themselves; it decides nothing, writes
 * nothing, and the ledger judges every value again.
 */
import type { Pool, PoolClient } from 'pg';

import {
  anyAccount,
  askedAccount,
  ACCOUNTS_COLUMNS,
  ACCOUNTS_SOURCE,
  type AccountKind,
} from '../../canonical-model/src/accounts-source.js';
import {
  CHART_STARTER,
  type BooksAct,
} from '../../canonical-model/src/books-acts.js';
import { BANK_CAPABILITY_IDS } from '../../canonical-model/src/ledger-bank.js';
import {
  BANK_LEFT,
  BANK_LEFT_SOURCE,
} from '../../canonical-model/src/standing-open-sources.js';
import { dayText } from '../../canonical-model/src/day-text.js';
import { FIXED_ASSET_CAPABILITY_IDS } from '../../canonical-model/src/fixed-asset-capabilities.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { choicesFrom, MOST_CHOICES, readOnce } from './ask-choices.js';
import { bankDecimal, type MatchReview } from './bank-completion-review.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import {
  withTrustedRequestCheck,
  withTrustedRequestRead,
} from './request-context.js';
import type { StepAnswers, StepChoice, StepHint } from './step-engines.js';

/** What is known of the questions of an act, for the answers given so far. */
export interface BooksAsked {
  readonly starts: StepAnswers;
  /** Offered in place of what the question's own list holds. */
  readonly choices: Readonly<Record<string, readonly StepChoice[]>>;
  /** Not asked: the value the act takes, and what the form says instead. */
  readonly known: Readonly<
    Record<string, { readonly value: string; readonly says: string }>
  >;
  readonly hints: readonly StepHint[];
  /** Questions whose choices are not all there are: another answer is written. */
  readonly partly?: readonly string[];
  /** Without this answer the ledger cannot know what is meant: no review yet. */
  readonly needs?: { readonly ask: string; readonly says: string };
  /** What a person has to read before the yes. */
  readonly notices?: readonly string[];
  /** Papers that are not in the books yet, for an act that goes on without them
   * only by a yes; the yes is to this very list. */
  readonly without?: { readonly digest: string; readonly says: string };
}
type Asked = { -readonly [K in keyof BooksAsked]: BooksAsked[K] };
interface At {
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly answers: StepAnswers;
  /** The company every choice of a company is made from, by its code. */
  readonly companies: () => Promise<readonly StepChoice[]>;
}

const LEDGER = 'northstar.ledger';
const DAY = 86_400_000;
const moved = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
const firstOfMonth = (day: string) => `${day.slice(0, 8)}01`;
/** The last day of the month before the one this day is in. */
const monthBefore = (day: string) => moved(firstOfMonth(day), -1);
const real = (day: string | undefined): day is string =>
  /^\d{4}-\d{2}-\d{2}$/u.test(day ?? '') &&
  !Number.isNaN(Date.parse(`${day!}T00:00:00Z`));
/** So many months after one, or before it: 2026-01 and -1 is 2025-12. */
const monthAfter = (month: string, count: number): string => {
  const [year = 0, of = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, of - 1 + count, 1)).toISOString().slice(0, 7);
};
const monthName = (month: string) =>
  new Intl.DateTimeFormat('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.parse(`${month}-01T00:00:00Z`));
const NONE: BooksAsked = { starts: {}, choices: {}, known: {}, hints: [] };

/** Where the books of a company stand. */
interface Stands {
  readonly booksStart: string;
  readonly closedThrough: string | null;
  readonly today: string;
  readonly findings: {
    readonly from: string;
    readonly exceptionCount: number | null;
    readonly digest: string | null;
  } | null;
}
interface Asset {
  readonly assetNumber: number | null;
  readonly description: string | null;
  readonly currency: string;
  readonly netShown: string;
  readonly status: string;
  readonly inService: string;
  readonly periodsPosted: number;
}
/** What was bought and is not in use yet (`ledger_bought_things`). */
interface Bought {
  readonly more: boolean;
  readonly lines: readonly {
    readonly entry: number | string;
    readonly line: number;
    readonly day: string;
    readonly account: string;
    readonly currency: string;
    readonly amount: string;
  }[];
}

export function booksActAsks(options: {
  readonly pool: Pool;
  /** The one reader of every source. */
  readonly rowsOfRecord: SourceRowsOfRecord;
}): (act: BooksAct, at: At) => Promise<BooksAsked> {
  return (act, at) =>
    booksAsked(
      { pool: options.pool, rowsOfRecord: readOnce(options.rowsOfRecord) },
      act,
      at,
    );
}
async function booksAsked(
  options: { readonly pool: Pool; readonly rowsOfRecord: SourceRowsOfRecord },
  act: BooksAct,
  at: At,
): Promise<BooksAsked> {
  const { pool, rowsOfRecord } = options;
  const L = (name: string) => `${LEDGER}:capability.ledger_${name}`;

  /** One answer of a function that asks the right itself. What it refuses, or
   * keeps from this person, is not known here, and the question is asked. */
  const told = async <T>(
    { view, company }: At,
    sql: string,
    more: readonly unknown[] = [],
    /** It may lock while it looks, so it stands in no read-only snapshot. */
    locks = false,
  ): Promise<T | null> => {
    try {
      return await (locks ? withTrustedRequestCheck : withTrustedRequestRead)(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client: PoolClient) =>
          (
            await client.query<{ told: T | null }>(`SELECT ${sql} AS told`, [
              company,
              view.release.releaseId,
              view.pointer.fence,
              ...more,
            ])
          ).rows[0]?.told ?? null,
      );
    } catch (error) {
      if (uncertainFailure(error)) throw error;
      return null;
    }
  };
  const standsAt = (at: At, through: string) =>
    told<Stands>(
      at,
      'platform.ledger_close_review($1,$2,$3,$4,$5)',
      [at.view.entryPolicyVersion, through],
      true,
    );
  const mayRead = (at: At) =>
    told<boolean>(at, 'platform.ledger_report_access($1,$2,$3,$4)', [
      at.view.entryPolicyVersion,
    ]);
  const accounts = async (at: At, ...kinds: readonly AccountKind[]) => {
    const found = await choicesFrom(
      rowsOfRecord,
      at.view,
      at.company,
      askedAccount(...kinds),
    );
    return found.kind === 'offered' ? found.choices : null;
  };
  /** The rows of the list of accounts, by the bound every list has. */
  const everyAccount = (at: At) =>
    rowsOfRecord(at.view, {
      sourceId: ACCOUNTS_SOURCE,
      company: at.company,
      most: MOST_CHOICES,
    }).catch((error: unknown) => {
      if (uncertainFailure(error)) throw error;
      return null;
    });
  /** The currency most of the books are in; none where nothing is posted. */
  const currency = async (at: At): Promise<string> => {
    const rows = await everyAccount(at);
    const count = new Map<string, number>();
    for (const { values } of rows?.rows ?? []) {
      const one = values[ACCOUNTS_COLUMNS.currency];
      if (one) count.set(one, (count.get(one) ?? 0) + 1);
    }
    return [...count].sort(([, a], [, b]) => b - a)[0]?.[0] ?? '';
  };
  const today = async (at: At) => (await standsAt(at, '1900-01-01'))?.today;

  const closedNow = ({ closedThrough }: Stands) => ({
    expectedPrior: {
      value: closedThrough ?? '',
      says: closedThrough
        ? `Closed up to and with ${dayText(closedThrough)} now.`
        : 'No month is closed yet.',
    },
  });
  const closing =
    (year: boolean) =>
    async (at: At): Promise<BooksAsked> => {
      const stands = await standsAt(at, '1900-01-01');
      if (!stands) return NONE;
      const { closedThrough, today: now, booksStart } = stands;
      let end = monthBefore(now);
      if (year) {
        const page = await told<{ meta?: { fiscal?: string } }>(
          at,
          "platform.ledger_report_page($1,$2,$3,$4,false,NULL,NULL,NULL,NULL,false,'ordinary',NULL,1)",
          [at.view.entryPolicyVersion],
        );
        end = page?.meta?.fiscal ? moved(page.meta.fiscal, -1) : '';
      }
      // What is closed already, or is before the books, is not proposed.
      const proposed =
        end && end > (closedThrough ?? '') && end >= moved(booksStart, -1)
          ? end
          : '';
      const date = at.answers.date || proposed;
      const findings = real(date) ? (await standsAt(at, date))?.findings : null;
      const count = findings?.exceptionCount ?? 0;
      if (!findings?.digest || count === 0)
        return {
          ...NONE,
          starts: { date: proposed },
          known: {
            ...closedNow(stands),
            acknowledged: {
              value: '',
              says: !real(date)
                ? ''
                : findings?.exceptionCount === 0
                  ? 'Every paper up to that day is in the books.'
                  : 'It is not known here whether every paper up to that day is in the books.',
            },
          },
        };
      const listed = await told<{
        rows?: readonly {
          readonly number?: string | null;
          withheld: boolean;
        }[];
      }>(at, 'platform.ledger_posting_coverage($1,$2,$3,$4,$5,$6,NULL,50)', [
        at.view.entryPolicyVersion,
        findings.from,
        date,
      ]);
      const names = (listed?.rows ?? []).flatMap(({ number, withheld }) =>
        withheld || !number ? [] : [number],
      );
      const papers = `${String(count)} ${count === 1 ? 'paper' : 'papers'} up to ${dayText(date)} ${count === 1 ? 'is' : 'are'} not in the books yet${names.length ? `: ${names.slice(0, 10).join(', ')}${count > Math.min(names.length, 10) ? ` and ${String(count - Math.min(names.length, 10))} more` : ''}` : ''}.`;
      return {
        ...NONE,
        starts: { date: proposed },
        known: closedNow(stands),
        hints: [{ ask: 'acknowledged', says: papers }],
        without: { digest: findings.digest, says: papers },
      };
    };

  /** For who prepares the month and may not read the books: the accounts whose
   * lines wait, as the list of those lines names them to this person. Without
   * that list, the account that was typed. */
  const withLines = async (at: At): Promise<readonly StepChoice[] | null> => {
    const left = await choicesFrom(rowsOfRecord, at.view, at.company, {
      sourceId: BANK_LEFT_SOURCE,
      answer: BANK_LEFT.account,
      says: [BANK_LEFT.account],
      only: { [BANK_LEFT.where]: ['statement'] },
    });
    const { bankAccountId: typed } = at.answers;
    return left.kind === 'offered' && left.choices.length
      ? left.choices.map((one) => ({ ...one, id: one.id.split(' ')[0]! }))
      : typed
        ? [{ id: typed, label: typed }]
        : null;
  };

  /** The bank accounts that have a statement open, with what that says. */
  const openStatements = async (at: At) => {
    const all = (await accounts(at, 'cash')) ?? (await withLines(at));
    if (!all) return null;
    const read = (bankAccountId: string, currency?: string) =>
      told<MatchReview>(
        at,
        'platform.bank_match_review($1,$2,$3,$4)',
        [
          JSON.stringify({
            bankAccountId,
            ...(currency && { currency }),
          }),
        ],
        true,
      );
    const open: {
      choice: StepChoice;
      review: MatchReview;
      /** It has more than one open, each in a currency of its own. */
      several: boolean;
    }[] = [];
    const { bankAccountId: chosen, currency } = at.answers;
    for (const choice of all) {
      const review = await read(choice.id);
      if (!review || review.refused === 'bank.reconciliationUnavailable')
        continue;
      const several = review.refused === 'bank.reconciliationAmbiguous';
      const meant =
        several && currency && chosen === choice.id
          ? await read(choice.id, currency)
          : null;
      open.push({ choice, review: meant ?? review, several });
    }
    return open;
  };
  const statement = async (at: At) => {
    const open = await openStatements(at);
    if (!open) return null;
    const chosen =
      open.find(({ choice }) => choice.id === at.answers.bankAccountId) ??
      (open.length === 1 && !at.answers.bankAccountId ? open[0] : undefined);
    const review = chosen?.review.refused ? undefined : chosen?.review;
    return {
      asked: {
        ...NONE,
        starts: { bankAccountId: chosen?.choice.id ?? '' },
        choices: { bankAccountId: open.map(({ choice }) => choice) },
        known: {
          // Known only where one is open; else it stays asked, with its answer.
          ...(review?.currency &&
            !chosen?.several && {
              currency: { value: '', says: `In ${review.currency}.` },
            }),
        },
        ...(chosen?.several &&
          !review && {
            needs: {
              ask: 'currency',
              says: at.answers.currency
                ? `This account has no open statement in ${at.answers.currency}. Choose another currency.`
                : 'This account has open statements in more than one currency. Choose the currency.',
            },
            hints: act.asks.flatMap(({ id, after }) =>
              after === 'bankAccountId'
                ? [{ ask: id, says: 'Choose the currency first.' }]
                : [],
            ),
          }),
        ...(!open.length && {
          hints: [
            'No bank account has a statement that waits. Bring one in first.',
          ],
        }),
      } satisfies BooksAsked as Asked,
      review,
      money: (minor: number | string) =>
        bankDecimal(minor, Number(review?.minorUnit ?? 2)),
    };
  };
  const entryName = (one: {
    entryNumber: number | string;
    lineNumber: number;
  }) =>
    `${String(one.entryNumber)}${one.lineNumber === 1 ? '' : `:${String(one.lineNumber)}`}`;
  type Line = NonNullable<MatchReview['lines']>[number];

  const register = async (at: At): Promise<readonly Asset[] | null> =>
    (
      await told<{ register: readonly Asset[] | null }>(
        at,
        "platform.fixed_asset_review($1,$2,$3,'register','{}')",
        [],
        true,
      )
    )?.register ?? null;
  const assets = (
    all: readonly Asset[] | null,
    those: (one: Asset) => boolean,
  ) =>
    all?.flatMap((one): StepChoice[] =>
      one.assetNumber !== null && those(one)
        ? [
            {
              id: String(one.assetNumber),
              label:
                `${String(one.assetNumber)} ${one.description ?? ''}`.trim(),
              detail: `${one.netShown} ${one.currency}, ${one.status}`,
            },
          ]
        : [],
    ) ?? null;
  const inUse = ({ status }: Asset) =>
    status !== 'withdrawn' && status !== 'disposed';
  const offer = (id: string, choices: readonly StepChoice[] | null) =>
    choices ? { [id]: choices } : {};

  const between = async (at: At) => {
    const all = (await at.companies()).filter(({ id }) => id !== at.company);
    return { counterpartyCode: all };
  };

  const by: Readonly<Record<string, (at: At) => Promise<BooksAsked>>> = {
    [L('books_start')]: async (at) => {
      const stands = await standsAt(at, '1900-01-01');
      // Without a first day there is nothing to read, and that is known too.
      if (!stands && !(await mayRead(at))) return NONE;
      return {
        ...NONE,
        starts: { date: stands?.booksStart ?? '' },
        known: {
          expectedPrior: {
            value: stands?.booksStart ?? '',
            says: stands
              ? `The books start on ${dayText(stands.booksStart)} now.`
              : 'The books have no first day yet.',
          },
        },
      };
    },
    [L('account_put')]: async (at) => {
      const every = await choicesFrom(
        rowsOfRecord,
        at.view,
        at.company,
        anyAccount,
      );
      const all = every.kind === 'offered' ? every.choices : null;
      const { code = '' } = at.answers;
      if (!all) return { ...NONE, starts: { active: 'yes' } };
      const now = all.find(({ id }) => id === code.trim());
      if (!now)
        return {
          ...NONE,
          starts: { active: 'yes' },
          known: {
            expectedLabel: { value: '', says: 'A new account.' },
            expectedActive: { value: '', says: '' },
          },
        };
      const row = (await everyAccount(at))?.rows.find(
        ({ values }) => values[ACCOUNTS_COLUMNS.code] === now.id,
      );
      const name = now.label.slice(now.id.length).trim();
      // Whether it is in use is not known then, and it is asked.
      if (!row)
        return {
          ...NONE,
          starts: { label: name },
          known: {
            expectedLabel: { value: name, says: `${now.label} is there.` },
          },
        };
      const kind = row.values[ACCOUNTS_COLUMNS.kind] ?? '';
      const active =
        row.values[ACCOUNTS_COLUMNS.inUse] === 'true' ? 'yes' : 'no';
      return {
        ...NONE,
        starts: { label: name, active },
        notices: [
          `“${now.label}” is there already. This changes that account and adds no new one.`,
        ],
        known: {
          expectedLabel: { value: name, says: `${now.label} is there.` },
          expectedActive: {
            value: active,
            says: active === 'yes' ? 'It is in use.' : 'It is switched off.',
          },
          ...(kind && {
            kind: { value: kind, says: 'Its kind stays as it is.' },
          }),
        },
      };
    },
    [L('chart_setup')]: () =>
      Promise.resolve({
        ...NONE,
        known: {
          starter: { value: CHART_STARTER.id, says: CHART_STARTER.label },
          version: { value: CHART_STARTER.version, says: 'The newest.' },
        },
      }),
    [L('books_reopen')]: async (at) => {
      const stands = await standsAt(at, '1900-01-01');
      if (!stands) return NONE;
      return {
        ...NONE,
        starts: {
          date: stands.closedThrough ? monthBefore(stands.closedThrough) : '',
        },
        known: closedNow(stands),
      };
    },
    [BANK_CAPABILITY_IDS.deposit]: async (at) => ({
      ...NONE,
      starts: { date: (await today(at)) ?? '' },
    }),
    [BANK_CAPABILITY_IDS.depositVoid]: async (at) => ({
      ...NONE,
      starts: { date: (await today(at)) ?? '' },
    }),
    [BANK_CAPABILITY_IDS.statement]: async (at) => {
      const now = await today(at);
      const end = now && monthBefore(now);
      return {
        ...NONE,
        starts: {
          currency: await currency(at),
          ...(end && { periodStart: firstOfMonth(end), periodEnd: end }),
        },
      };
    },
    [BANK_CAPABILITY_IDS.match]: async (at) => {
      const found = await statement(at);
      if (!found?.review) return found?.asked ?? NONE;
      const { asked, review, money } = found;
      const lines = review.lines ?? [];
      const said = (line: Line) =>
        `${dayText(line.date)} · ${money(line.amount)} ${review.currency ?? ''} · ${line.description}`;
      // The review names five entries for a line at most; of a line that has more
      // the others come from the list of what no statement has yet.
      const bank = asked.choices.bankAccountId?.find(
        ({ id }) => id === asked.starts.bankAccountId,
      );
      const left =
        bank &&
        lines.some(
          (line) => Number(line.candidateCount ?? 0) > line.candidates.length,
        )
          ? await choicesFrom(rowsOfRecord, at.view, at.company, {
              sourceId: BANK_LEFT_SOURCE,
              says: [BANK_LEFT.day],
              amount: BANK_LEFT.amount,
              only: {
                [BANK_LEFT.where]: ['books'],
                [BANK_LEFT.account]: [bank.label],
              },
            })
          : null;
      const candidates = (line: Line) => {
        const named = line.candidates.map((one) => ({
          id: entryName(one),
          books: `Entry ${entryName(one)} of ${dayText(one.date)}${one.reference ? `, ${one.reference}` : ''}${one.returnedWith != null ? `, returned with entry ${String(one.returnedWith)}: tick both` : ''}`,
        }));
        if (
          left?.kind !== 'offered' ||
          Number(line.candidateCount ?? 0) <= named.length
        )
          return named;
        const known = new Set(named.map(({ id }) => id));
        return [
          ...named,
          ...left.choices.flatMap(({ id, label, amount: of }) => {
            const [entryNumber = '', at = '1'] = id.split('/');
            const entry = entryName({ entryNumber, lineNumber: Number(at) });
            return of?.value === money(line.amount) &&
              of.currency === review.currency &&
              !known.has(entry)
              ? [{ id: entry, books: `Entry ${entry} of ${label}` }]
              : [];
          }),
        ];
      };
      const open = lines.filter(({ match }) => !match);
      const meant = open.map((line) => ({ line, entries: candidates(line) }));
      /** Of these lines there are more entries than stand here. */
      const more = meant.filter(
        ({ line, entries }) =>
          Number(line.candidateCount ?? 0) > entries.length,
      );
      /** One line and one entry that fit each other alone. */
      const sure = meant.flatMap(({ line, entries }) =>
        entries.length === 1 &&
        Number(line.candidateCount ?? 1) === 1 &&
        meant.filter((one) =>
          one.entries.some(({ id }) => id === entries[0]!.id),
        ).length === 1
          ? [`${String(line.line)}=${entries[0]!.id}`]
          : [],
      );
      const amount = (line: Line) => ({
        amount: { value: money(line.amount), currency: review.currency ?? '' },
      });
      const cells = (line: Line, books: string) => [
        { label: 'Day', value: dayText(line.date) },
        { label: 'On the statement', value: line.description },
        {
          label: 'Amount',
          value: `${money(line.amount)} ${review.currency ?? ''}`,
          figures: true as const,
        },
        { label: 'In the books', value: books },
      ];
      return {
        ...asked,
        // Where only one entry can be meant it is ticked already; a person
        // reads it and may take the tick away.
        starts: {
          ...asked.starts,
          pairs: sure.join(','),
        },
        choices: {
          ...asked.choices,
          pairs: meant.flatMap(({ line, entries }) =>
            entries.map(({ id, books }) => ({
              id: `${String(line.line)}=${id}`,
              label: `${said(line)} is ${books}`,
              ...amount(line),
              cells: cells(line, books),
            })),
          ),
          unmatch: lines.flatMap((line) => {
            if (!line.match) return [];
            const books = `Entry ${(line.match.parts ?? [line.match]).map(entryName).join(' and ')}`;
            return [
              {
                id: String(line.line),
                label: `${said(line)} is ${books}`,
                ...amount(line),
                cells: cells(line, books),
              },
            ];
          }),
        },
        known: {
          ...asked.known,
          ...(!more.length && { others: { value: '', says: '' } }),
        },
        hints: [
          ...asked.hints,
          ...more.map(({ line, entries }) => ({
            ask: 'others',
            says: `${String(line.line)} is ${said(line)}: ${String(Number(line.candidateCount) - entries.length)} more entries have this amount.`,
          })),
          ...lines.flatMap((line) =>
            line.match || line.candidates.length
              ? []
              : [
                  `Nothing in the books is ${said(line)}. Book it first, or as a bank fee or interest.`,
                ],
          ),
        ].slice(0, 20),
      };
    },
    [BANK_CAPABILITY_IDS.linePost]: async (at) => {
      const found = await statement(at);
      if (!found?.review) return found?.asked ?? NONE;
      const { asked, review, money } = found;
      return {
        ...asked,
        choices: {
          ...asked.choices,
          statementLine: (review.lines ?? []).flatMap((line) =>
            line.match
              ? []
              : [
                  {
                    id: String(line.line),
                    label: `${dayText(line.date)} · ${line.description}`,
                    detail: `${money(line.amount)} ${review.currency ?? ''}`,
                  },
                ],
          ),
        },
      };
    },
    [BANK_CAPABILITY_IDS.complete]: async (at) => {
      const found = await statement(at);
      if (!found) return NONE;
      const { asked } = found;
      const bank = at.answers.bankAccountId || asked.starts.bankAccountId;
      const account = asked.choices.bankAccountId?.find(
        ({ id }) => id === bank,
      )?.label;
      const month =
        bank &&
        (await told<{
          readonly refused?: string;
          readonly currency?: string;
          readonly periodEnd?: string;
          readonly items?: readonly {
            entryNumber: number | string;
            lineNumber: number;
          }[];
        }>(
          at,
          'platform.bank_completion_review($1,$2,$3,$4)',
          [
            JSON.stringify({
              bankAccountId: bank,
              ...(at.answers.currency && { currency: at.answers.currency }),
            }),
          ],
          true,
        ));
      // One can always be named: what an earlier month left out is on no list.
      const always = {
        partly: ['outstanding'],
        hints: [
          ...asked.hints,
          {
            ask: 'outstanding',
            says: 'What counts by itself is not asked; the review shows it. Name another one by its entry only where the month does not come out, such as 12 or 12:3.',
          },
        ],
      };
      if (!month || month.refused || !account) return { ...asked, ...always };
      const counted = new Set((month.items ?? []).map(entryName));
      const left = await rowsOfRecord(at.view, {
        sourceId: BANK_LEFT_SOURCE,
        company: at.company,
        most: MOST_CHOICES,
      }).catch((error: unknown) => {
        if (uncertainFailure(error)) throw error;
        return null;
      });
      const older = (left?.rows ?? []).flatMap(({ rowId, values }) => {
        const [entryNumber = '', line = '1'] = rowId.split('/');
        const id = entryName({ entryNumber, lineNumber: Number(line) });
        const day = values[BANK_LEFT.day] ?? '';
        const value = values[BANK_LEFT.amount];
        return values[BANK_LEFT.where] === 'books' &&
          values[BANK_LEFT.account] === account &&
          values[BANK_LEFT.currency] === month.currency &&
          day <= (month.periodEnd ?? '') &&
          !counted.has(id)
          ? [
              {
                id,
                label: `${dayText(day)} · ${values[BANK_LEFT.words] ?? ''}`,
                ...(value && {
                  amount: { value, currency: month.currency! },
                }),
                cells: [
                  { label: 'Day', value: dayText(day) },
                  {
                    label: 'In the books',
                    value: values[BANK_LEFT.words] ?? '',
                  },
                  {
                    label: 'Amount',
                    value: `${value ?? ''} ${month.currency!}`,
                    figures: true as const,
                  },
                ],
              },
            ]
          : [];
      });
      return {
        ...asked,
        ...always,
        choices: { ...asked.choices, outstanding: older },
      };
    },
    [BANK_CAPABILITY_IDS.discard]: async (at) =>
      (await statement(at))?.asked ?? NONE,
    [FIXED_ASSET_CAPABILITY_IDS.register]: async (at) => {
      const bought = await told<Bought>(
        at,
        'platform.ledger_bought_things($1,$2,$3,$4)',
        [at.view.entryPolicyVersion],
      );
      const lines = bought?.lines ?? [];
      return {
        ...NONE,
        starts: { inService: (await today(at)) ?? '' },
        choices: {
          ...(bought && {
            entryNumber: lines.map((one) => ({
              // The line always goes along: it is that very one.
              id: `${String(one.entry)}:${String(one.line)}`,
              label: `${dayText(one.day)} · ${one.account}`,
              // Two alike of one entry are told apart by their line, which stays
              // when the other one is in use.
              detail: `${one.amount} ${one.currency}, entry ${String(one.entry)}${one.line !== 1 || lines.some((other) => other !== one && other.entry === one.entry) ? `, line ${String(one.line)}` : ''}`,
            })),
          }),
          ...offer('withdrawAssetNumber', assets(await register(at), inUse)),
        },
        partly: bought?.more || !lines.length ? ['entryNumber'] : [],
        hints: bought?.more
          ? [
              {
                ask: 'entryNumber',
                says: `The newest ${String(lines.length)} stand here. An older one is written: its entry and line, such as 12:3.`,
              },
            ]
          : lines.length
            ? []
            : [
                {
                  ask: 'entryNumber',
                  says: 'Nothing that was bought waits to be put in use, or you may not see it. Another one is written: its entry and line, such as 12:3.',
                },
              ],
        known: { lineNumber: { value: '', says: '' } },
      };
    },
    [FIXED_ASSET_CAPABILITY_IDS.run]: async (at) => {
      const [now, all] = [await today(at), await register(at)];
      // The first month of each thing that is not booked yet.
      const due = (all ?? []).flatMap((one) =>
        one.status === 'in service'
          ? [monthAfter(one.inService.slice(0, 7), one.periodsPosted)]
          : [],
      );
      const first = due.sort()[0];
      const things = offer('reverseAssetNumber', assets(all, inUse));
      if (!now)
        return {
          ...NONE,
          starts: { ...(first && { month: first }) },
          choices: things,
          hints: [
            {
              ask: 'month',
              says: 'The months are not listed for you. Write one as year and month, such as 2026-11.',
            },
          ],
        };
      const last = monthBefore(now).slice(0, 7);
      // From the first that is due, and the two years that can be taken back.
      const from = [first ?? last, monthAfter(last, -23)].sort()[0]!;
      const months: string[] = [];
      for (
        let month = now.slice(0, 7);
        month >= from;
        month = monthAfter(month, -1)
      )
        months.push(month);
      return {
        ...NONE,
        // The books take them one after the other.
        starts: { month: first && first < last ? first : last },
        // The last month of a thing that is worn out may be older than all.
        partly: ['month'],
        hints: [
          {
            ask: 'month',
            says: 'An older month is written as year and month, such as 2024-03.',
          },
        ],
        choices: {
          month: months.map((month) => ({
            id: month,
            label: monthName(month),
          })),
          ...things,
        },
      };
    },
    [FIXED_ASSET_CAPABILITY_IDS.dispose]: async (at) => ({
      ...NONE,
      starts: { date: (await today(at)) ?? '' },
      choices: offer('assetNumber', assets(await register(at), inUse)),
    }),
    [L('intercompany_designate')]: async (at) => ({
      ...NONE,
      choices: await between(at),
    }),
    [L('intercompany_post')]: async (at) => ({
      ...NONE,
      starts: {
        date: (await today(at)) ?? '',
        currency: await currency(at),
      },
      choices: await between(at),
    }),
    [L('intercompany_reverse')]: async (at) => {
      const found = await told<{
        more: boolean;
        steps: readonly {
          id: string;
          other: string;
          ours: boolean;
          day: string;
          entry: number | string;
          currency: string;
          amount: string;
        }[];
      }>(at, 'platform.ledger_intercompany_steps($1,$2,$3)');
      const names = new Map(
        (await at.companies()).map(({ id, label }) => [id, label]),
      );
      return {
        ...NONE,
        starts: { date: (await today(at)) ?? '' },
        ...(found && {
          choices: {
            transactionId: found.steps.map((one) => ({
              id: one.id,
              label: `${dayText(one.day)} · ${one.ours ? 'to' : 'from'} ${names.get(one.other) ?? 'another company'}`,
              detail: `${one.amount} ${one.currency}, entry ${String(one.entry)}`,
            })),
          },
        }),
        ...(found?.more && {
          partly: ['transactionId'],
          hints: [
            {
              ask: 'transactionId',
              says: `The last ${String(found.steps.length)} stand here. An older one is written by its ID.`,
            },
          ],
        }),
      };
    },
  };
  const help =
    act.capabilityId === L('books_close')
      ? closing(act.says?.span === 'year')
      : by[act.capabilityId];
  const found = help ? await help(at) : NONE;
  const fixed = Object.fromEntries(
    act.asks.flatMap(({ id, options: of }) =>
      of && !found.choices[id]
        ? [[id, Object.entries(of).map(([one, label]) => ({ id: one, label }))]]
        : [],
    ),
  );
  return { ...found, choices: { ...fixed, ...found.choices } };
}

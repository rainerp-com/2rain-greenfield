/**
 * BOOKS-GAPS-1: money between two own accounts, behind the catalogue. It is an
 * ordinary journal of two lines: this half writes it, marks it ready and posts
 * it, each by the operation a person would press, all in one transaction or
 * nothing. So its page, the statements, the cash flow, the reconciliation of
 * each account and turning it back need to know nothing of it.
 */
import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';
import type { Pool } from 'pg';

import { STORED_CURRENCY_CODES } from '../../canonical-model/src/logical-field.js';

import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  currencySentence,
  worthWords,
  type CurrencyWorth,
} from '../../canonical-model/src/currency-words.js';
import { booksRefused } from './books-refused.js';
import { ledgerOwnerType } from './ledger-owner-type.js';
import {
  journalRecordOf,
  ownMoneyJournal,
  type Journal,
  type OwnMoney,
} from './own-money-journal.js';
import { recordChoices } from './record-choices.js';
import { commitConfirmedSteps } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { WorthChanged } from './worth-before-yes.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepRefused,
} from './step-engines.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const list = (names: readonly string[]) => names.join(' and ');

export function moneyMoveEngine(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility' | 'prepareIssueConfirmation'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { pool, queryGateway } = options;
  const { journalOf, moneyOf, mayIn, worthOf, write } =
    ownMoneyJournal(options);
  /** The companies this person sees by name, where they may do it. */
  const own = async (view: RequestRuntimeView, chosen: readonly string[]) => {
    const type = ledgerOwnerType(view);
    if (type === null) return [];
    const seen = await recordChoices(queryGateway, view, type, [], chosen);
    const may = await Promise.all(seen.map(({ id }) => mayIn(view, id)));
    return seen.filter((_, at) => may[at]);
  };

  const doneAs = (
    journal: Journal,
    company: string,
    key: string,
  ): StepDone => ({
    kind: 'done',
    says: ['The money is booked from the one account to the other.'],
    made: [
      {
        entityId: journal.shape.entityId,
        recordId: journalRecordOf(key),
        company,
        label: 'Its journal',
      },
    ],
  });

  /** Why these answers cannot be booked, or null. */
  const problemOf = (
    money: OwnMoney,
    { from, to, amount = '', day = '' }: StepAnswers,
    currency: string,
  ): StepRefused | null => {
    if (from === to) return refused('same');
    const [a, b] = [from, to].map((code) =>
      money.accounts.find((one) => one.code === code),
    );
    if (!a || !b) return refused('account');
    // An account nothing was booked on yet holds no currency so far.
    const other = [a, b].filter(
      ({ holds }) => holds.length && !holds.includes(currency),
    );
    if (other.length)
      return refused(
        'currency',
        `${list(other.map((one) => `${one.code} ${one.label} holds ${list(one.holds)}`))}, and this amount is in ${currency}. Money that changes its currency on the way has an act of its own, “Change money into another currency”, of the part Other currencies. Nothing was booked.`,
      );
    if (money.places === null)
      return refused('amount', `The books know no currency “${currency}”.`);
    if ((amount.split('.')[1] ?? '').replace(/0+$/u, '').length > money.places)
      return refused(
        'amount',
        `An amount in ${currency} has at most ${String(money.places)} decimals.`,
      );
    if (money.closedThrough !== null && day <= money.closedThrough)
      return refused(
        'closed',
        `The books are closed through ${money.closedThrough}. Name a later day, or ask who may to open that month again.`,
      );
    if (day > money.today)
      return refused(
        'day',
        `Today is ${money.today}. Name that day or an earlier one.`,
      );
    if (day < money.booksStart)
      return refused(
        'day',
        `The books of this company start on ${money.booksStart}.`,
      );
    return null;
  };

  return Object.freeze({
    kind: 'moveMoney',
    may: async (
      view: RequestRuntimeView,
      _thing: unknown,
      { company }: StepAnswers,
    ) => (company ? mayIn(view, company) : (await own(view, [])).length > 0),
    companies: async (view: RequestRuntimeView) =>
      (await own(view, [])).map(({ id }) => id),
    did: async (view, _thing, requestKey) => {
      const journal = await journalOf(view);
      if (
        !journal ||
        !(await options.receipts(
          view,
          [journal.post],
          openedRecordKey(requestKey, 'journal post'),
        ))
      )
        return null;
      const [made] = (
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query<{ company: string | null }>(
              'SELECT platform.ledger_document_company($1,$2,$3)::text AS company',
              [
                view.release.releaseId,
                journal.post,
                journalRecordOf(requestKey),
              ],
            ),
        )
      ).rows;
      return made?.company ? doneAs(journal, made.company, requestKey) : null;
    },
    async read(view, thing, answers, { filled }) {
      const journal = await journalOf(view);
      if (!journal) return refused('unavailable');
      if (!filled) {
        // On the page of a company it is that company.
        const here =
          thing.entityId === ledgerOwnerType(view)
            ? thing.recordId
            : thing.company;
        const companies = await own(view, here ? [here] : []);
        const company =
          answers.company ||
          (companies.length === 1
            ? companies[0]!.id
            : companies.find(({ id }) => id === here)?.id) ||
          '';
        const money = companies.some(({ id }) => id === company)
          ? await moneyOf(view, journal, company, '')
          : null;
        const accounts = (money?.accounts ?? []).map(({ code, label }) => ({
          id: code,
          label: `${code} ${label}`,
        }));
        const held = new Set(money?.accounts.flatMap(({ holds }) => holds));
        return {
          kind: 'ask',
          parts: [],
          starts: {
            ...(company && { company }),
            ...(money && { day: money.today }),
            ...(held.size === 1 && { currency: [...held][0]! }),
          },
          choices: {
            company: companies,
            from: accounts,
            to: accounts,
            currency: STORED_CURRENCY_CODES.map((id) => ({ id, label: id })),
          },
          hints:
            money && accounts.length < 2
              ? [
                  `This company has fewer than two accounts with statements in use. Add one with ${buttonNamed('putAccount')}, or say of another that it has statements. ${whereButton('putAccount')}`,
                ]
              : [],
          problem: null,
        };
      }
      const {
        company = '',
        from = '',
        to = '',
        day = '',
        words = '',
      } = answers;
      const currency = (answers.currency ?? '').trim().toUpperCase();
      const money = await moneyOf(view, journal, company, currency);
      if (!money) return refused('notAllowed');
      const problem = problemOf(money, answers, currency);
      if (problem) return problem;
      const [whole = '0', part = ''] = answers.amount!.split('.');
      const cents = part.replace(/0+$/u, '');
      // As the journal's own line takes it, and as people read it.
      const amount = cents ? `${whole}.${cents}` : whole;
      const shown = money.places
        ? `${whole}.${cents.padEnd(money.places, '0')}`
        : whole;
      // CURRENCY-1: between two own accounts in another currency.
      let worth: CurrencyWorth | null;
      try {
        worth = await worthOf(view, company, currency, day, amount);
      } catch (error) {
        const why = error instanceof Error && currencySentence(error.message);
        if (why) return refused('refused', `${why} Nothing was booked.`);
        throw error;
      }
      const nameOf = (code: string) =>
        `${code} ${money.accounts.find((one) => one.code === code)!.label}`;
      const memo = words.trim() || `From ${nameOf(from)} to ${nameOf(to)}`;
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'Day', value: day },
              { label: 'Words', value: memo },
            ],
          },
          {
            kind: 'table',
            title: 'What is posted',
            columns: [
              { label: 'Account' },
              { label: `Debit ${currency}`, figures: true },
              { label: `Credit ${currency}`, figures: true },
            ],
            rows: [
              [nameOf(to), shown, ''],
              [nameOf(from), '', shown],
            ],
          },
          {
            kind: 'follows',
            sentences: [
              ...(worth ? [worthWords(currency, worth)] : []),
              'It is one journal, posted at once. No bank is told: make the payment at your bank yourself.',
              'Each account finds its own side when it is reconciled. It is no income and no cost.',
              ...money.accounts
                .filter(({ code, owes }) => owes && [from, to].includes(code))
                .map(({ code }) =>
                  code === to
                    ? `${nameOf(code)} then owes that much less. What was bought on it counted as a cost when that was booked, and does not count again.`
                    : `${nameOf(code)} then owes that much more.`,
                ),
              'If it was wrong, turn its journal back.',
            ],
          },
        ],
        agreed: {
          company,
          from: nameOf(from),
          to: nameOf(to),
          amount,
          currency,
          day,
          memo,
          closedThrough: money.closedThrough,
          // The yes covers the rate it was shown.
          ...(worth && { worth: { ...worth } }),
        },
        locks: null,
        run: async ({ requestKey }) => {
          try {
            await commitConfirmedSteps(
              pool,
              trustedContextForRequestRuntimeView(view),
              requestKey,
              () =>
                write(view, journal, requestKey, {
                  company,
                  currency,
                  day,
                  memo,
                  amount,
                  worth,
                  lines: [
                    [to, 'debit'],
                    [from, 'credit'],
                  ],
                }),
            );
          } catch (error) {
            if (error instanceof WorthChanged)
              return refused('changed', error.sentence);
            // What moved since it was read; the ledger said no to all of it.
            const message = error instanceof Error ? error.message : '';
            if (message.startsWith('ledger.closedBooks'))
              return refused('closed');
            if (
              /^ledger\.(?:account|intercompany|previewChanged)/u.test(message)
            )
              return refused('changed');
            if (message === 'ledger.unavailable') return refused('notAllowed');
            const books = booksRefused(error);
            if (books) return refused('refused', books);
            throw error;
          }
          return doneAs(journal, company, requestKey);
        },
      };
    },
  } satisfies StepEngine);
}

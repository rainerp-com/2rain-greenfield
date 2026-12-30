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

import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  currencySentence,
  worthWords,
  type CurrencyWorth,
} from '../../canonical-model/src/currency-words.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import { ledgerOwnerType } from './ledger-file-read.js';
import { postOf } from './journal-turn-back.js';
import { recordChoices } from './record-choices.js';
import {
  commitConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { journalShapeOf, type JournalShape } from './repeating-journals.js';
import { withTrustedRequestRead } from './request-context.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepRefused,
} from './step-engines.js';

interface OwnMoney {
  readonly booksStart: string;
  readonly closedThrough: string | null;
  readonly today: string;
  /** The decimals of the currency; null where there is no such currency. */
  readonly places: number | null;
  readonly accounts: readonly {
    readonly code: string;
    readonly label: string;
    readonly holds: readonly string[];
    readonly owes: boolean;
  }[];
}
interface Journal {
  readonly shape: JournalShape;
  readonly post: string;
  readonly ready: string;
  /** Its Post wants the digest of what it posts. */
  readonly reviewed: boolean;
}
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
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { pool, operationGateway, mediation, queryGateway } = options;
  type View = Parameters<typeof operationGateway.invoke>[0];

  const journalOf = async (
    view: RequestRuntimeView,
  ): Promise<Journal | null> => {
    const shape = journalShapeOf(view, await storageOf(pool, view));
    const post = shape && postOf(view, shape.entityId);
    if (!post) return null;
    const { state } = (
      post as unknown as {
        readonly documentPosting: { readonly state: { readonly from: string } };
      }
    ).documentPosting;
    const ready = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'transitionStateEffect' &&
        effect.toStateId === state.from,
    );
    return ready
      ? {
          shape,
          post: post.operationId,
          ready: ready.operationId,
          reviewed: declaresJournalCostObject(post),
        }
      : null;
  };
  const moneyOf = async (
    view: RequestRuntimeView,
    { post }: Journal,
    company: string,
    currency: string,
  ) =>
    (
      await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: OwnMoney | null }>(
            'SELECT platform.ledger_own_money($1,$2,$3,$4) AS told',
            [view.release.releaseId, post, company, currency],
          ),
      )
    ).rows[0]!.told;
  const worthOf = async (
    view: RequestRuntimeView,
    company: string,
    currency: string,
    day: string,
    amount: string,
  ) =>
    (
      await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: CurrencyWorth | null }>(
            'SELECT platform.currency_worth_read($1,$2,$3,$4) AS told',
            [company, currency, day, amount],
          ),
      )
    ).rows[0]!.told;
  const mayIn = async (view: RequestRuntimeView, company: string) => {
    const journal = await journalOf(view);
    if (!journal) return false;
    for (const operationId of [
      journal.shape.create,
      journal.shape.createLine,
      journal.ready,
      journal.post,
    ])
      if (
        (await operationGateway.previewTaskEligibility(
          view as View,
          [operationId],
          company,
        )) !== 'eligible'
      )
        return false;
    return (await moneyOf(view, journal, company, '')) !== null;
  };
  /** The companies this person sees by name, where they may do it. */
  const own = async (view: RequestRuntimeView, chosen: readonly string[]) => {
    const type = ledgerOwnerType(view);
    if (type === null) return [];
    const seen = await recordChoices(queryGateway, view, type, [], chosen);
    const may = await Promise.all(seen.map(({ id }) => mayIn(view, id)));
    return seen.filter((_, at) => may[at]);
  };

  const recordOf = (key: string) => openedRecordKey(key, 'journal record');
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
        recordId: recordOf(key),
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
              [view.release.releaseId, journal.post, recordOf(requestKey)],
            ),
        )
      ).rows;
      return made?.company ? doneAs(journal, made.company, requestKey) : null;
    },
    async read(view, thing, answers, { filled }) {
      const journal = await journalOf(view);
      if (!journal) return refused('unavailable');
      if (!filled) {
        const companies = await own(view, thing.company ? [thing.company] : []);
        const company =
          answers.company ||
          (companies.length === 1
            ? companies[0]!.id
            : companies.find(({ id }) => id === thing.company)?.id) ||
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
          choices: { company: companies, from: accounts, to: accounts },
          hints:
            money && accounts.length < 2
              ? [
                  `This company has fewer than two accounts with statements in use. Add one with ${buttonNamed('putAccount')} first, or say of another that it has statements. ${whereButton('putAccount')}`,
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
            await book(view, journal, requestKey, {
              company,
              currency,
              day,
              memo,
              amount,
              abroad: worth !== null,
              lines: [
                [to, 'debit'],
                [from, 'credit'],
              ],
            });
          } catch (error) {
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

  /** Writes the journal, marks it ready and posts it, or does nothing. */
  async function book(
    view: RequestRuntimeView,
    { shape, post, ready, reviewed }: Journal,
    key: string,
    wanted: {
      readonly company: string;
      readonly currency: string;
      readonly day: string;
      readonly memo: string;
      readonly amount: string;
      /** CURRENCY-1: not in the currency of the books. */
      readonly abroad: boolean;
      readonly lines: readonly (readonly [string, 'debit' | 'credit'])[];
    },
  ): Promise<void> {
    const { company } = wanted;
    const { roles, options: kinds } = shape;
    const recordId = recordOf(key);
    /** One operation under a request of its own; what it refuses ends all. */
    const step = (
      part: string,
      operationId: string,
      inputOf: (child: RequestRuntimeView) => Promise<ImmutableJsonValue>,
      confirmed = false,
    ) =>
      withConfirmedStepRequest(
        view,
        openedRecordKey(key, `${part} request`),
        async (child) => {
          const input = await inputOf(child);
          const done = await operationGateway.invoke(
            child as View,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: openedRecordKey(key, part),
              // The person's one yes covers every step of it.
              confirmationGrant: confirmed
                ? mediation.issueConfirmationGrant(
                    child as View,
                    operationId,
                    input as never,
                  )
                : null,
            },
            mediation.issueInvocation(child as View, 'UI', company),
          );
          if (done.outcome !== 'succeeded')
            throw Object.assign(new Error('ledger.unavailable'), {
              code: 'SEMANTIC_OPERATION_INPUT_INVALID',
            });
        },
      );
    await commitConfirmedSteps(
      pool,
      trustedContextForRequestRuntimeView(view),
      key,
      async () => {
        await step('journal create', shape.create, () =>
          Promise.resolve({
            recordId,
            legalEntityId: company,
            relations: {},
            values: {
              [roles.kind]: kinds.manual,
              [roles.currency]: wanted.currency,
              [roles.date]: wanted.day,
              [roles.memo]: wanted.memo,
            },
          }),
        );
        for (const [at, [account, side]] of wanted.lines.entries())
          await step(`journal line ${String(at + 1)}`, shape.createLine, () =>
            Promise.resolve({
              recordId: openedRecordKey(key, `line ${String(at + 1)} record`),
              legalEntityId: company,
              relations: { [shape.relationId]: recordId },
              values: {
                [roles.number]: String(at + 1),
                [roles.account]: account,
                [roles.side]: kinds[side],
                [roles.amount]: wanted.amount,
              },
            }),
          );
        await step('journal ready', ready, () =>
          Promise.resolve({ recordId, expectedRevision: 1 }),
        );
        await step(
          'journal post',
          post,
          async (child) => {
            if (!reviewed && !wanted.abroad)
              return { recordId, expectedRevision: 2 };
            const { rows } = await withRecordWrite(
              pool,
              trustedContextForRequestRuntimeView(child),
              (client) =>
                client.query<{
                  plan: { revision: number; postingDigest: string };
                }>(
                  'SELECT platform.ledger_manual_review($1,$2,$3,$4) AS plan',
                  [view.release.releaseId, post, company, recordId],
                ),
            );
            const { revision, postingDigest } = rows[0]!.plan;
            return {
              recordId,
              expectedRevision: revision,
              arguments: { postingDigest },
            };
          },
          true,
        );
      },
    );
  }
}

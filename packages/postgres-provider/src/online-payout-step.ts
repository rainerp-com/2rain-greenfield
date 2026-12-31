/**
 * PAY-ONLINE-1: "Bring to the bank" on a payout of a payment service. It is the deposit of any
 * received money, with exactly the parts the service named: the database reads them, works out
 * what they come to and on which day, and refuses while a part of it does not stand in the
 * books. A person chooses the account and says yes. What the service kept is not booked here,
 * but with the line of the bank (`match-steps.ts`).
 */
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import {
  invoker,
  mayAll,
  plainAmount,
  revisionThere,
} from './paper-payment.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  pressAtWorth,
  wordsAtHome,
  worthAtHome,
  WorthChanged,
} from './worth-before-yes.js';
import type {
  FormReceipts,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
} from './step-engines.js';

interface Payout {
  readonly refused: string | null;
  readonly net: string;
  readonly total: string;
  readonly kept: string;
  readonly currency: string;
  readonly places: number;
  readonly reference: string;
  readonly parts: number;
  readonly sentOn: string;
  readonly day: string;
  readonly accounts: readonly {
    readonly id: string;
    readonly label: string;
    /** So many days an entry may be later than its line of the bank. */
    readonly after: number;
    /** Where the company books a difference. */
    readonly keptOn: string | null;
  }[];
}

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const SAID: Readonly<Record<string, string>> = {
  'pay.payoutNotSent': 'The service has not sent this payout yet.',
  'pay.trial': 'This is a trial: no money came.',
  'pay.broughtAlready': 'This payout was brought to the bank already.',
  'pay.partNotBooked':
    'A payment in it is not booked yet. Book it first, under “Payments online”.',
  'pay.partNotTakenBack':
    'Money that went back is in it and is not taken back in the books yet. Do that first, on its payment under “Payments online”.',
  'pay.payoutOnlyCosts':
    'It holds no payment, only what the service charged. There is nothing to bring: post its line of the bank as a cost.',
  'pay.payoutDiffers':
    'What the service says of this payout and what stands in the books do not agree. Its row says why, and what to do.',
  'pay.payoutBefore':
    'It holds money from before this company connected the account, so it is not brought here. Its row says what to do.',
};
const NAMED = /\b(pay\.[A-Za-z]+)\b/u;
function refusalOf(error: unknown): StepRefused | null {
  if (error instanceof SemanticOperationPolicyDeniedError)
    return refused('notAllowed');
  if (error instanceof WorthChanged) return refused('changed', error.sentence);
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 5;
    at = at.cause, depth += 1
  ) {
    const code = NAMED.exec(at.message)?.[1];
    if (code === 'pay.unavailable') return refused('notAllowed');
    if (code) return refused('refused', SAID[code]);
    // Something of it moved between the review and the yes.
    if (
      /\bbank\.(?:depositTotalChanged|notUndepositedReceipt|receiptAlreadyDeposited)\b|\bledger\.staleRevision\b/u.test(
        at.message,
      )
    )
      return refused('changed');
  }
  const words = booksRefused(error);
  return words ? refused('refused', words) : null;
}
/** Whole minor units as people read them, below zero with a minus. */
const shown = (minor: bigint, places: number): string => {
  const digits = (minor < 0n ? -minor : minor)
    .toString()
    .padStart(places + 1, '0');
  const whole = digits
    .slice(0, digits.length - places)
    .replaceAll(/\B(?=(?:\d{3})+$)/gu, ',');
  return `${minor < 0n ? '-' : ''}${whole}${places ? `.${digits.slice(-places)}` : ''}`;
};
const DAY = 86_400_000;

export function onlinePayoutEngine(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    | 'invoke'
    | 'previewTaskEligibility'
    | 'prepareIssueConfirmation'
    | 'reviewUse'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { pool, operationGateway, queryGateway } = options;
  const invoke = invoker(operationGateway, options.mediation);
  const depositOf = (view: RequestRuntimeView) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId ===
          'northstar.ledger:capability.bank_deposit',
    ) ?? null;
  const payoutOf = async (
    view: RequestRuntimeView,
    company: string,
    payout: string,
  ): Promise<Payout | null> =>
    (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: Payout | null }>(
            'SELECT platform.pay_payout_review($1,$2,$3) AS told',
            [company, view.release.releaseId, payout],
          ),
        'read committed',
      )
    ).rows[0]!.told;
  const may = async (view: RequestRuntimeView, company: string | null) => {
    const deposit = depositOf(view);
    return (
      deposit !== null &&
      company !== null &&
      (await mayAll(operationGateway, view, company, [deposit.operationId]))
    );
  };
  const DONE: StepDone = {
    kind: 'done',
    says: ['The payout is brought to the bank in the books.'],
  };

  return {
    kind: 'bringPayout',
    may: async (view, thing) =>
      thing.rowId === null
        ? depositOf(view) !== null
        : await may(view, thing.company),
    there: async (view, { company, rowId }) => {
      const payout =
        company && rowId ? await payoutOf(view, company, rowId) : null;
      return payout && !payout.refused ? {} : null;
    },
    did: async (view, _thing, requestKey) => {
      const deposit = depositOf(view);
      return deposit &&
        (await options.receipts(view, [deposit.operationId], requestKey))
        ? DONE
        : null;
    },
    read: async (view, { company, rowId }, answers, { filled }) => {
      const deposit = depositOf(view);
      if (!deposit || !company || !rowId) return refused('unavailable');
      if (!(await may(view, company))) return refused('notAllowed');
      const payout = await payoutOf(view, company, rowId);
      if (!payout) return refused('notFound');
      if (payout.refused) return refused('refused', SAID[payout.refused]);
      const money = (minor: bigint) =>
        `${shown(minor, payout.places)} ${payout.currency}`;
      const [net, total, kept] = [payout.net, payout.total, payout.kept].map(
        (one) => BigInt(one),
      ) as [bigint, bigint, bigint];
      const facts: StepPart = {
        kind: 'facts',
        rows: [
          { label: 'Payout', value: payout.reference },
          { label: 'Sent on', value: payout.sentOn },
          { label: 'Payments and returns in it', value: String(payout.parts) },
          { label: 'They come to', value: money(total) },
          {
            label:
              kept < 0n
                ? 'The service gave back of its fees'
                : 'The service kept',
            value: money(kept < 0n ? -kept : kept),
          },
          { label: 'Arrives at the bank', value: money(net) },
        ],
      };
      const account =
        payout.accounts.length === 1
          ? payout.accounts[0]!
          : payout.accounts.find(({ id }) => id === answers.account);
      const asking = {
        kind: 'ask' as const,
        parts: [facts],
        starts: {
          ...(payout.accounts.length === 1 && {
            account: payout.accounts[0]!.id,
          }),
        },
        choices: {
          account: payout.accounts.map(({ id, label }) => ({ id, label })),
        },
        problem: null,
      };
      if (!filled) return asking;
      if (!account) return { ...asking, problem: 'Say into which account.' };
      const revision = await revisionThere(
        queryGateway,
        view,
        deposit.readBackQueryId,
        company,
      );
      if (revision === undefined) return refused('notFound');
      // CURRENCY-1: what goes to the bank is worth this at home, before the yes and bound by it.
      const abroad = {
        company,
        currency: payout.currency,
        day: payout.day,
        amount: plainAmount(total < 0n ? -total : total, payout.places),
        operationId: deposit.operationId,
      };
      let worth: Awaited<ReturnType<typeof worthAtHome>>;
      try {
        worth = total === 0n ? null : await worthAtHome(pool, view, abroad);
      } catch (error) {
        const why = refusalOf(error);
        if (why) return why;
        throw error;
      }
      const whatOfIt =
        kept > 0n
          ? `The ${money(kept)} that the service kept`
          : `The ${money(-kept)} that the service gave back of its fees`;
      const late = Math.round(
        (Date.parse(payout.day) - Date.parse(payout.sentOn)) / DAY,
      );
      return {
        kind: 'review',
        parts: [
          facts,
          {
            kind: 'follows',
            sentences: [
              total === 0n
                ? 'What came and what went back in it are the same amount, so nothing is written into the books. Its payments are done.'
                : total > 0n
                  ? `${money(total)} goes from the money that waits for the bank to ${account.label}, dated ${payout.day}.`
                  : `The service takes ${money(-total)} back: that much leaves ${account.label} in the books, dated ${payout.day}.`,
              ...wordsAtHome(payout.currency, worth),
              ...(kept === 0n
                ? []
                : [
                    total === 0n
                      ? `${whatOfIt} is not booked by this, for there is no entry to match: post its line of the bank as a cost.`
                      : account.keptOn
                        ? `${whatOfIt} is booked on ${account.keptOn} when you match the line of the bank, not now.`
                        : `${whatOfIt} is booked nowhere yet: your company has not said on which account such a difference is booked for ${account.label}. Say it in Customize, or the line of the bank cannot be matched.`,
                  ]),
              ...(late > account.after
                ? [
                    `It is dated ${String(late)} days after the payout, and your company matches a line only with entries up to ${String(account.after)} days later. Allow more days in Customize before you match it.`,
                  ]
                : []),
              'No bank is told: the money moved already.',
            ],
          },
        ],
        agreed: {
          company,
          payout: rowId,
          account: account.id,
          stands: payout,
          ...(worth && { worth }),
        },
        // The ledger locks the company and the payout, itself.
        locks: null,
        run: async ({ requestKey }) => {
          try {
            const bring = (own: RequestRuntimeView) =>
              invoke(
                own,
                company,
                deposit.operationId,
                {
                  recordId: company,
                  expectedRevision: revision,
                  arguments: {
                    date: payout.day,
                    bankAccountId: account.id,
                    receipts: [],
                    expectedTotal: Number(total),
                    payout: rowId,
                  },
                },
                requestKey,
              );
            await (worth
              ? pressAtWorth(pool, view, requestKey, abroad, worth, bring)
              : bring(view));
          } catch (error) {
            const why = refusalOf(error);
            if (why) return why;
            throw error;
          }
          return DONE;
        },
      };
    },
  };
}

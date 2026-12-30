/**
 * BOOKS-IN-1: a journal that was just made with its lines is posted, behind the
 * catalogue (`postJournal`). Whoever makes the record runs it in the transaction
 * that makes it, so a journal and its entry stand together or not at all. It
 * goes through the type's own “ready” move and its own Post, under their rights;
 * nothing here posts by itself, and no record type, page or file is named.
 */
import type { Pool } from 'pg';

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
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { booksRefused } from './books-refused.js';
import { worthAtHome } from './worth-before-yes.js';
import { postOf } from './journal-turn-back.js';
import { insidePress, withRecordRead } from './record-writer-transaction.js';
import type { StepEngine, StepRefused, StepThing } from './step-engines.js';

interface Doubts {
  readonly day: string;
  readonly currency: string;
  readonly places: number | null;
  readonly booksStart: string | null;
  readonly closedThrough: string | null;
  readonly count: number;
  readonly debit: string;
  readonly credit: string;
  readonly lines: readonly {
    readonly line: number;
    readonly account: string;
    readonly amount: string;
    readonly doubt: keyof typeof LINE_DOUBTS;
  }[];
}
export const LINE_DOUBTS = {
  unknown: (code: string) =>
    `there is no account ${code} in this company. Add it first, or correct the code.`,
  inactive: (code: string) =>
    `account ${code} is switched off. Switch it on, or use another one.`,
  papers: (code: string) =>
    `account ${code} is written by invoices, bills and payments only. Bring those in, or use another account.`,
  engine: (code: string) =>
    `account ${code} is written by stock only, so that the books and the goods agree. Use another account.`,
  notPositive: () => 'the amount has to be more than 0.',
  decimals: (_: string, amount: string) =>
    `${amount} has more decimals than its currency.`,
  // The ledger's own names for a line on the account of a sales tax (0317).
  handTaxNoPlace: (code: string) =>
    `account ${code} is the account of a sales tax, and these lines have no place to say which tax. Add “Tax on journal lines” in Customize first, or use another account.`,
  handTaxMissing: (code: string) =>
    `account ${code} is the account of a sales tax. Say on this line which tax, and whether it was claimed back or is a payment.`,
  handTaxUnknown: (code: string) =>
    `account ${code} is not the account of the tax this line names. Write the tax by its name, or use the account of that tax.`,
  handTaxAmbiguous: (code: string) =>
    `two taxes of this name use account ${code}, so the line cannot say which one it means. Give one of them an account of its own first.`,
  handTaxElsewhere: (code: string) =>
    `the line names a sales tax, and account ${code} is no tax account. Leave the tax out, or use the account of that tax.`,
} as const;

export const refusedAs = (reason: string, sentence: string): StepRefused => ({
  kind: 'refused',
  reason,
  sentence,
});
/** Exact, from the ledger's own text: 1010.5 and 990.50. */
const tenThousandths = (text: string): bigint => {
  const [whole = '0', part = ''] = text.replace('-', '').split('.');
  return (
    BigInt(whole + part.padEnd(4, '0').slice(0, 4)) *
    (text.startsWith('-') ? -1n : 1n)
  );
};
const plain = (amount: bigint, places: number): string => {
  const digits = String(amount < 0n ? -amount : amount).padStart(5, '0');
  const part = digits.slice(-4).replace(/0+$/u, '').padEnd(places, '0');
  return digits.slice(0, -4) + (part ? `.${part}` : '');
};

function problemOf(found: Doubts): StepRefused | null {
  const { currency, day, booksStart, closedThrough, count } = found;
  if (booksStart === null)
    return refusedAs(
      'closed',
      'The books of this company have not started yet. Set the day they start first.',
    );
  if (found.places === null)
    return refusedAs(
      'refused',
      `The books do not know the currency “${currency}”. Use its three capital letters, for example CAD.`,
    );
  if (closedThrough !== null && day <= closedThrough)
    return refusedAs(
      'closed',
      `The books are closed through ${closedThrough}, and this is dated ${day}.`,
    );
  if (day < booksStart)
    return refusedAs(
      'closed',
      `The books start on ${booksStart}, and this is dated ${day}.`,
    );
  if (found.lines.length)
    return {
      kind: 'refused',
      reason: 'refused',
      sentence: 'Some of its lines cannot be posted.',
      lines: [...found.lines]
        .sort((a, b) => a.line - b.line)
        .map(({ line, account, amount, doubt }) => ({
          line,
          says: LINE_DOUBTS[doubt](account, amount),
          ...(doubt === 'unknown' && { missing: account }),
        })),
    };
  const [debit, credit] = [found.debit, found.credit].map(tenThousandths) as [
    bigint,
    bigint,
  ];
  if (debit !== credit) {
    const say = (amount: bigint) =>
      `${plain(amount, found.places!)} ${currency}`;
    return refusedAs(
      'refused',
      `Debit is ${say(debit)} and credit is ${say(credit)}: ${say(debit - credit)} ${debit > credit ? 'of credit' : 'of debit'} is missing.`,
    );
  }
  return count < 2 || count > 200
    ? refusedAs(
        'refused',
        count < 2
          ? 'An entry needs at least two lines, one debit and one credit.'
          : `An entry holds at most 200 lines, and this one has ${String(count)}. Split it into several.`,
      )
    : null;
}

type Presses = {
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
};
type View = Parameters<SemanticOperationGateway['invoke']>[0];
/** A type's own “ready” move and its own Post, and how a step presses them: for
 * every step that makes an entry of a journal and its lines. */
export function journalPresses({ operationGateway, mediation }: Presses) {
  const actsOf = (view: RequestRuntimeView, thing: StepThing) => {
    const post = postOf(view, thing.entityId);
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
          post: post.operationId,
          ready: ready.operationId,
          reviewed: declaresJournalCostObject(post),
        }
      : null;
  };
  const invoke = (
    view: RequestRuntimeView,
    thing: StepThing,
    operationId: string,
    input: ImmutableJsonValue,
    idempotencyKey: string,
    /** `true`: the yes of whoever runs this; or the grant of its review. */
    confirmed: boolean | string,
  ) =>
    operationGateway.invoke(
      view as View,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey,
        // The person's one yes covers what `agreed` holds.
        confirmationGrant:
          typeof confirmed === 'string'
            ? confirmed
            : confirmed
              ? mediation.issueConfirmationGrant(
                  view as View,
                  operationId,
                  input as never,
                )
              : null,
      },
      mediation.issueInvocation(view as View, 'UI', thing.company),
    );
  return { actsOf, invoke };
}
/** What the books say no to, in words; a fault stays one. */
export const said = (error: unknown): StepRefused => {
  if (error instanceof Error && error.message === 'ledger.unavailable')
    return { kind: 'refused', reason: 'notAllowed' };
  const books = booksRefused(error);
  if (books) return refusedAs('refused', books);
  throw error;
};

export function postJournalEngine(
  options: Presses & { readonly pool: Pool },
): StepEngine {
  const { pool, operationGateway, mediation } = options;
  const { actsOf, invoke } = journalPresses(options);
  const doubtsOf = async (
    view: RequestRuntimeView,
    thing: StepThing,
    post: string,
  ) =>
    (
      await withRecordRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: Doubts | null }>(
            'SELECT platform.ledger_entry_doubts($1,$2,$3,$4) AS told',
            [view.release.releaseId, post, thing.company, thing.recordId],
          ),
      )
    ).rows[0]!.told;
  return Object.freeze({
    kind: 'postJournal',
    async may(view, thing) {
      const acts = actsOf(view, thing);
      return (
        acts !== null &&
        (await operationGateway.previewTaskEligibility(
          view as View,
          [acts.ready, acts.post],
          thing.company,
        )) === 'eligible'
      );
    },
    async read(view, thing, answers, { filled }) {
      const acts = actsOf(view, thing);
      if (!acts) return { kind: 'refused', reason: 'unavailable' };
      if (!filled || !thing.recordId)
        return {
          kind: 'ask',
          parts: [
            {
              kind: 'follows',
              sentences: [
                'Each is posted to the books with all its lines, or it does not come in.',
                'Taking them back posts the exact opposite of each, on its own day. Both stay in the books.',
              ],
            },
          ],
          starts: {},
          problem: null,
        };
      // Reading it takes the move to “ready”, which stands only with the rest of
      // the transaction that makes the record.
      if (!insidePress(pool, trustedContextForRequestRuntimeView(view)))
        return { kind: 'refused', reason: 'unavailable' };
      const { recordId } = thing;
      try {
        const ready = await invoke(
          view,
          thing,
          acts.ready,
          { recordId, expectedRevision: Number(answers.revision) },
          openedRecordKey(recordId, `${answers.mode ?? ''} journal ready`),
          false,
        );
        const revision = ready.readBack?.revision;
        if (ready.outcome !== 'succeeded' || !revision)
          return { kind: 'refused', reason: 'unavailable' };
        const found = await doubtsOf(view, thing, acts.post);
        if (!found) return { kind: 'refused', reason: 'unavailable' };
        const problem = problemOf(found);
        if (problem) return problem;
        // A journal whose lines carry marks (a job, a shop) is posted only with
        // the grant of its own review. The caller's one yes covers it: looking
        // gives none and stores none, and the press below makes its own.
        const { day, currency, debit, credit, places } = found;
        const amount = (text: string) => plain(tenThousandths(text), places!);
        // CURRENCY-1: in another currency than the books the yes is to its rate:
        // it is said, and the digest of the review holds the ledger to it.
        const worth = await worthAtHome(pool, view, {
          company: thing.company!,
          currency,
          day,
          amount: amount(debit),
          operationId: acts.post,
        });
        const prepared = acts.reviewed
          ? (
              await operationGateway.prepareIssueConfirmation(
                view as View,
                acts.post,
                recordId,
                thing.company!,
                undefined,
                undefined,
                false,
              )
            ).review
          : worth
            ? await operationGateway.reviewWorth(
                view as View,
                acts.post,
                recordId,
                thing.company!,
              )
            : null;
        if (worth && !prepared)
          return { kind: 'refused', reason: 'unavailable' };
        const input = prepared?.input ?? {
          recordId,
          expectedRevision: revision,
        };
        return {
          kind: 'review',
          parts: [
            {
              kind: 'totals',
              rows: [
                { label: 'Debit', amount: amount(debit), currency },
                { label: 'Credit', amount: amount(credit), currency },
              ],
            },
            ...(worth
              ? [
                  {
                    kind: 'follows' as const,
                    rate: true as const,
                    sentences: [
                      `What is in ${currency} is booked in ${worth.currency} at ${worth.rate}, the rate of ${worth.day}.`,
                    ],
                  },
                ]
              : []),
          ],
          moves: { currency, amount: amount(debit) },
          agreed: {
            day,
            currency,
            debit,
            credit,
            input,
            ...(worth && { worth: { ...worth } }),
          },
          locks: null,
          run: async (yes) => {
            try {
              const done = await invoke(
                view,
                thing,
                acts.post,
                input as ImmutableJsonValue,
                yes.requestKey,
                prepared && acts.reviewed
                  ? mediation.issueJournalGrant(
                      view as View,
                      acts.post,
                      input as ImmutableJsonValue,
                    )
                  : true,
              );
              return done.outcome === 'succeeded'
                ? {
                    kind: 'done',
                    says: [],
                    ...(done.readBack && { revision: done.readBack.revision }),
                  }
                : { kind: 'refused', reason: 'unavailable' };
            } catch (error) {
              return said(error);
            }
          },
        };
      } catch (error) {
        return said(error);
      }
    },
  } satisfies StepEngine);
}

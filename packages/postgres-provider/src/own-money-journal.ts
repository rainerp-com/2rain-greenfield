/**
 * The journal of money between two own accounts: an ordinary journal of two lines, written,
 * marked ready and posted by the operations a person would press. Who does it (a button, a
 * match of two lines of the bank) opens the transaction and has the person's yes.
 */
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
import type { CurrencyWorth } from '../../canonical-model/src/currency-words.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { storageOf } from './charge-so-far.js';
import { postOf } from './journal-turn-back.js';
import {
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { journalShapeOf, type JournalShape } from './repeating-journals.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  requireWorthRead,
  wordsAtHome,
  worthAtHome,
} from './worth-before-yes.js';

export interface OwnMoney {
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
export interface Journal {
  readonly shape: JournalShape;
  readonly post: string;
  readonly ready: string;
  /** Its Post wants the digest of what it posts. */
  readonly reviewed: boolean;
}

export const journalRecordOf = (key: string) =>
  openedRecordKey(key, 'journal record');

export function ownMoneyJournal({
  pool,
  operationGateway,
  mediation,
}: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
}) {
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
  /** CURRENCY-1: what an amount in another currency is worth at home that day, with the rate
   * it takes; null in the money of the books. Said, and bound, before any yes. */
  const worthOf = (
    view: RequestRuntimeView,
    company: string,
    currency: string,
    day: string,
    amount: string,
  ) => worthAtHome(pool, view, { company, currency, day, amount });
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
  /** Writes the journal, marks it ready and posts it, in the transaction of its caller. */
  async function write(
    view: RequestRuntimeView,
    { shape, post, ready, reviewed }: Journal,
    key: string,
    wanted: {
      readonly company: string;
      readonly currency: string;
      readonly day: string;
      readonly memo: string;
      readonly amount: string;
      /** CURRENCY-1: what was agreed, null in the money of the books. In another its Post
       * wants the digest too, and nothing is booked at another worth than this one. */
      readonly worth: CurrencyWorth | null;
      readonly lines: readonly (readonly [string, 'debit' | 'credit'])[];
    },
    channel: 'UI' | 'AGENT' = 'UI',
  ): Promise<void> {
    const { company } = wanted;
    const { roles, options: kinds } = shape;
    const recordId = journalRecordOf(key);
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
              // Where its lines name what they cost, the digest of the server's
              // own reading is what the yes is to.
              confirmationGrant: !confirmed
                ? null
                : reviewed
                  ? mediation.issueJournalGrant(
                      child as View,
                      operationId,
                      input,
                    )
                  : mediation.issueConfirmationGrant(
                      child as View,
                      operationId,
                      input as never,
                    ),
            },
            mediation.issueInvocation(child as View, channel, company),
          );
          if (done.outcome !== 'succeeded')
            throw Object.assign(new Error('ledger.unavailable'), {
              code: 'SEMANTIC_OPERATION_INPUT_INVALID',
            });
        },
      );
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
        if (!reviewed && !wanted.worth)
          return { recordId, expectedRevision: 2 };
        const { rows } = await withRecordWrite(
          pool,
          trustedContextForRequestRuntimeView(child),
          (client) =>
            client.query<{
              plan: {
                revision: number;
                postingDigest: string;
                worth?: CurrencyWorth;
              };
            }>('SELECT platform.ledger_manual_review($1,$2,$3,$4) AS plan', [
              view.release.releaseId,
              post,
              company,
              recordId,
            ]),
        );
        const { revision, postingDigest, worth = null } = rows[0]!.plan;
        // The digest binds the entry to this very reading, so it is compared here.
        requireWorthRead(
          wordsAtHome(wanted.currency, wanted.worth),
          wordsAtHome(wanted.currency, worth),
        );
        return {
          recordId,
          expectedRevision: revision,
          arguments: { postingDigest },
        };
      },
      true,
    );
  }
  return { journalOf, moneyOf, mayIn, worthOf, write };
}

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
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { storageOf } from './charge-so-far.js';
import { postOf } from './journal-turn-back.js';
import { withConfirmedStepRequest } from './record-writer-transaction.js';
import { journalShapeOf, type JournalShape } from './repeating-journals.js';
import { withTrustedRequestRead } from './request-context.js';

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
  /** Its Post takes only a yes from the server's own review. */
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
    'invoke' | 'previewTaskEligibility' | 'prepareIssueConfirmation'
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
      /** The record whose own review gives the input and its yes. */
      issued: string | null = null,
    ) =>
      withConfirmedStepRequest(
        view,
        openedRecordKey(key, `${part} request`),
        async (child) => {
          const issue =
            issued === null
              ? null
              : await operationGateway.prepareIssueConfirmation(
                  child as View,
                  operationId,
                  issued,
                  company,
                );
          const input = (issue?.review.input ??
            (await inputOf(child))) as unknown as ImmutableJsonValue;
          const done = await operationGateway.invoke(
            child as View,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: openedRecordKey(key, part),
              // The person's one yes covers every step of it.
              confirmationGrant:
                operationId !== post
                  ? null
                  : issue
                    ? issue.grant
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
      () => Promise.resolve({ recordId, expectedRevision: 2 }),
      // Where its lines name what they cost, only a review of the server gives
      // its Post the yes.
      reviewed ? recordId : null,
    );
  }
  return { journalOf, moneyOf, mayIn, write };
}

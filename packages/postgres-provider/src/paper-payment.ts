/**
 * The one way the program makes a payment on open papers, whoever asks for it: a line of the
 * bank (BANK-MATCH-1), or money that came online (PAY-ONLINE-1). The payment is made, issued
 * and used on its papers by the operations a person has, each under the one yes of the press.
 * The caller holds every lock before and says in which transaction it stands.
 */
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  nameFieldOf,
  type OpenPaper,
  type PayingShape,
} from './match-papers.js';
import { withConfirmedStepRequest } from './record-writer-transaction.js';

export type PressChannel = 'UI' | 'AGENT';
type Gateway = Pick<
  SemanticOperationGateway,
  'invoke' | 'prepareIssueConfirmation' | 'previewTaskEligibility'
>;
type Held = Parameters<Gateway['invoke']>[0];

/** One operation under the yes of the form; what is refused ends all of it. */
export type Invoke = (
  view: RequestRuntimeView,
  company: string,
  operationId: string,
  input: ImmutableJsonValue,
  idempotencyKey: string,
  how?: {
    readonly confirmed?: boolean;
    readonly ticked?: boolean;
    readonly channel?: PressChannel;
  },
) => Promise<void>;
export const invoker =
  (
    operationGateway: Gateway,
    mediation: SemanticOperationMediationAuthority,
  ): Invoke =>
  async (
    view,
    company,
    operationId,
    input,
    idempotencyKey,
    { confirmed = true, ticked = false, channel = 'UI' } = {},
  ) => {
    const own = view as Held;
    const done = await operationGateway.invoke(
      own,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input as never,
        idempotencyKey,
        confirmationGrant: confirmed
          ? mediation.issueConfirmationGrant(own, operationId, input as never)
          : null,
      },
      ticked
        ? mediation.issueTickPress(own, company)
        : mediation.issueInvocation(own, channel, company),
    );
    if (done.outcome !== 'succeeded')
      throw new SemanticOperationPolicyDeniedError(operationId, own);
  };

/** Whether this person may do all of these there; one that is not there is no yes. */
export async function mayAll(
  operationGateway: Gateway,
  view: RequestRuntimeView,
  company: string,
  operationIds: readonly (string | null)[],
): Promise<boolean> {
  for (const operationId of operationIds)
    if (
      operationId === null ||
      (await operationGateway.previewTaskEligibility(
        view as Held,
        [operationId],
        company,
      )) !== 'eligible'
    )
      return false;
  return true;
}

/** Minor units as a document has them. */
export const plainAmount = (units: bigint, places: number): string => {
  const digits = units.toString().padStart(places + 1, '0');
  const cents = places ? digits.slice(-places).replace(/0+$/u, '') : '';
  return `${places ? digits.slice(0, -places) : digits}${cents && `.${cents}`}`;
};

export interface PaymentToBook {
  /** What tells it apart from the others of the press; its keys follow from it. */
  readonly part: string;
  readonly shape: PayingShape;
  readonly partyId: string;
  readonly amount: bigint;
  readonly name: string;
  readonly day: string;
  readonly currency: string;
  readonly minorUnit: number;
  /** The bank account it goes into; none for money that is not banked yet. */
  readonly cashAccount?: string;
  readonly uses: readonly {
    readonly paper: Pick<OpenPaper, 'entityId' | 'recordId'>;
    readonly amount: bigint;
  }[];
}
/** The record a payment of this press gets. */
export const paymentRecordOf = (requestKey: string, part: string) =>
  openedRecordKey(requestKey, `${part} record`);

export async function bookPaperPayments(
  {
    operationGateway,
    invoke,
    view,
    company,
    requestKey,
    channel = 'UI',
  }: {
    readonly operationGateway: Gateway;
    readonly invoke: Invoke;
    readonly view: RequestRuntimeView;
    readonly company: string;
    readonly requestKey: string;
    readonly channel?: PressChannel;
  },
  payments: readonly PaymentToBook[],
  /** Every lock of every entry, taken before the first one is written. */
  plan: () => Promise<void>,
): Promise<void> {
  const step = <T>(
    part: string,
    work: (child: RequestRuntimeView) => Promise<T>,
  ) =>
    withConfirmedStepRequest(
      view,
      openedRecordKey(requestKey, `${part} request`),
      work,
    );
  for (const one of payments) {
    const { part, shape } = one;
    await step(`${part} create`, (child) =>
      invoke(
        child,
        company,
        shape.create,
        {
          recordId: paymentRecordOf(requestKey, part),
          legalEntityId: company,
          values: {
            [nameFieldOf(shape)]: one.name,
            [shape.pays.currencyFieldId]: one.currency,
            [shape.pays.posting!.documentDateFieldId]: one.day,
            [shape.pays.amountFieldId!]: plainAmount(one.amount, one.minorUnit),
          },
          relations: { [shape.pays.counterpartyRelationId]: one.partyId },
        },
        openedRecordKey(requestKey, `${part} create`),
        { confirmed: false, channel },
      ),
    );
  }
  if (payments.length) await plan();
  for (const { part, shape, uses, minorUnit, cashAccount } of payments) {
    const recordId = paymentRecordOf(requestKey, part);
    let revisionNow = await step(`${part} issue`, async (child) => {
      const { review } = await operationGateway.prepareIssueConfirmation(
        child as Held,
        shape.issue,
        recordId,
        company,
        undefined,
        cashAccount,
        // The one yes of this press covers it: no token of its own leaves.
        false,
      );
      await invoke(
        child,
        company,
        shape.issue,
        review.input,
        openedRecordKey(requestKey, `${part} issue`),
        { channel },
      );
      return (
        (review.input as { readonly expectedRevision: number })
          .expectedRevision + 1
      );
    });
    for (const { item, apply } of shape.opens) {
      const used = uses.filter(({ paper }) => paper.entityId === item.entityId);
      if (!used.length) continue;
      const expectedRevision = revisionNow;
      revisionNow += 1;
      await step(`${part} use ${item.entityId}`, (child) =>
        invoke(
          child,
          company,
          apply,
          {
            recordId,
            expectedRevision,
            arguments: {
              lines: used.map(({ paper, amount }) => ({
                applicationId: openedRecordKey(
                  requestKey,
                  `used ${paper.recordId}`,
                ),
                target: paper.recordId,
                amount: plainAmount(amount, minorUnit),
              })),
            },
          },
          openedRecordKey(requestKey, `${part} use ${item.entityId}`),
          { channel },
        ),
      );
    }
  }
}

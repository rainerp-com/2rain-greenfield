/**
 * The one way the program makes a payment on open papers, whoever asks for it: a line of the
 * bank (BANK-MATCH-1), or money that came online (PAY-ONLINE-1). The payment is made, issued
 * and used on its papers by the operations a person has, each under the one yes of the press.
 * The caller holds every lock before and says in which transaction it stands.
 */
import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { Warned } from '../../runtime/src/review-warnings.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { counterpartyLockText } from './issue-locks.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  nameFieldOf,
  type OpenPaper,
  type PayingShape,
} from './match-papers.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withConfirmedStepRequest } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { lockStepRecords } from './step-locks.js';

export type PressChannel = 'UI' | 'AGENT';
type Gateway = Pick<
  SemanticOperationGateway,
  'invoke' | 'prepareIssueConfirmation' | 'previewTaskEligibility' | 'reviewUse'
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

/** The version of the company's record that a step of its books names. */
export async function revisionThere(
  queryGateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  queryId: string,
  company: string,
): Promise<number | undefined> {
  const scope = registeredQueryFromPinnedView(view, queryId)?.legalEntityScope;
  const read = await queryGateway.invoke(
    view as Held,
    {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId: company,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    } as never,
  );
  return read.records[0]?.revision;
}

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
    said,
    looked,
  }: {
    readonly operationGateway: Gateway;
    readonly invoke: Invoke;
    readonly view: RequestRuntimeView;
    readonly company: string;
    readonly requestKey: string;
    readonly channel?: PressChannel;
    /** CURRENCY-1: gets, in the order it is booked, what each payment is worth at home and what
     * each use gains or loses, where the money is not that of the books. */
    readonly said?: string[] | undefined;
    /** AI-WARNS-1: gets each review, for what the company wants a person to read. */
    readonly looked?: Warned[] | undefined;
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
      if (review.worth) said?.push(review.worth);
      looked?.push(review);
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
      await step(`${part} use ${item.entityId}`, async (child) => {
        const input = {
          recordId,
          expectedRevision,
          arguments: {
            lines: used.map(({ paper, amount }) => ({
              applicationId: openedRecordKey(
                requestKey,
                `${part} used ${paper.recordId}`,
              ),
              target: paper.recordId,
              amount: plainAmount(amount, minorUnit),
            })),
          },
        };
        const words =
          said &&
          (await operationGateway.reviewUse(
            child as Held,
            apply,
            input,
            company,
          ));
        if (words) said.push(words);
        await invoke(
          child,
          company,
          apply,
          input,
          openedRecordKey(requestKey, `${part} use ${item.entityId}`),
          { channel },
        );
      });
    }
  }
}

/** A payment of the books as it stands now, with every paper it is used on. */
export interface StandingPayment {
  readonly shape: PayingShape;
  readonly recordId: string;
  readonly revision: number;
  readonly party: string;
  readonly number: string;
  readonly state: string;
  readonly uses: readonly {
    readonly unapply: string | null;
    readonly live: readonly {
      readonly id: string;
      readonly target: string;
      readonly number: string;
      /** Minor units of its currency, where they are asked for. */
      readonly amount: string;
    }[];
  }[];
}

/** Null: one of them is of no kind that this application takes back any more. */
export async function standingPayments(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  payments: readonly { readonly entityId: string; readonly recordId: string }[],
  shapesOf: (target: StorageTargetPayloadV1) => readonly PayingShape[],
  minorUnit = 0,
): Promise<readonly StandingPayment[] | null> {
  const target = await storageOf(pool, view);
  const shapes = shapesOf(target);
  const storage = new LineStockStorage(target);
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      withModuleRuntimeRole(client, async () => {
        const found: StandingPayment[] = [];
        for (const { entityId, recordId } of payments) {
          const shape = shapes.find(({ pays }) => pays.entityId === entityId);
          if (!shape) return null;
          const own = storage.entity(entityId);
          const { rows } = await client.query<
            Pick<StandingPayment, 'revision' | 'party' | 'number' | 'state'>
          >(
            `SELECT ${storage.revision(own)}::int AS revision, ${storage.relation(own, shape.pays.counterpartyRelationId)}::text AS party,
                    ${columnOf(own, shape.pays.numberFieldId)}::text AS number, ${columnOf(own, shape.pays.stateFieldId)}::text AS state
               FROM ${storage.table(own)} WHERE tenant_id=$1 AND environment_id=$2 AND ${storage.company(own)}=$3 AND ${storage.id(own)}=$4`,
            [view.tenantId, view.environmentId, company, recordId],
          );
          if (!rows[0]) return null;
          const uses: StandingPayment['uses'][number][] = [];
          for (const { use, unapply, item } of shape.opens) {
            const type = storage.entity(use.entityId);
            const paper = storage.entity(item.entityId);
            const { rows: live } = await client.query<
              StandingPayment['uses'][number]['live'][number]
            >(
              `SELECT u.${storage.id(type)}::text AS id, u.${storage.relation(type, use.targetRelationId)}::text AS target,
                      coalesce(p.${columnOf(paper, item.numberFieldId)}::text, '') AS number,
                      trunc(u.${columnOf(type, use.amountFieldId)} * 10::numeric ^ $4::int)::text AS amount
                 FROM ${storage.table(type)} u JOIN ${storage.table(paper)} p ON p.tenant_id=u.tenant_id AND p.environment_id=u.environment_id
                  AND p.${storage.id(paper)}=u.${storage.relation(type, use.targetRelationId)}
                WHERE u.tenant_id=$1 AND u.environment_id=$2 AND u.${storage.relation(type, use.sourceRelationId)}=$3 AND u.${storage.archived(type)} IS NULL
                ORDER BY 1`,
              [view.tenantId, view.environmentId, recordId, minorUnit],
            );
            if (live.length) uses.push({ unapply, live });
          }
          found.push({ shape, recordId, ...rows[0], uses });
        }
        return found;
      }),
  );
}
/** Its stored column, or that of its state or figures the engines keep. */
export const columnOf = (
  entity: StorageTargetPayloadV1['entities'][number],
  fieldId: string,
): string =>
  `"${
    entity.derivedStateFields?.find((one) => one.fieldId === fieldId)
      ?.physicalName ??
    entity.columns.find((one) => one.canonicalFieldId === fieldId)!.physicalName
  }"`;

/** The customers of these payments, then the payments and their papers, in the one order. */
export async function holdPayments(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { tenantId, environmentId }: RequestRuntimeView,
  company: string,
  payments: readonly StandingPayment[],
): Promise<void> {
  const scope = { tenantId, environmentId };
  for (const text of [...new Set(payments.map(({ party }) => party))]
    .map((party) => counterpartyLockText(scope, company, party))
    .sort())
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [text],
    );
  await withModuleRuntimeRole(client, () =>
    lockStepRecords(
      client,
      target,
      scope,
      payments.flatMap(({ shape, recordId, uses }) => [
        { entityId: shape.pays.entityId, recordId },
        ...uses.flatMap(({ live, unapply }) => {
          const { item } = shape.opens.find((one) => one.unapply === unapply)!;
          return live.map((one) => ({
            entityId: item.entityId,
            recordId: one.target,
          }));
        }),
      ]),
    ),
  );
}

/** Each payment comes off its papers and is made void, of the day of the press. */
export async function takePaymentsBack(
  {
    invoke,
    view,
    company,
    requestKey,
  }: {
    readonly invoke: Invoke;
    readonly view: RequestRuntimeView;
    readonly company: string;
    readonly requestKey: string;
  },
  payments: readonly StandingPayment[],
  reason: string,
): Promise<void> {
  const step = (part: string, operationId: string, input: ImmutableJsonValue) =>
    withConfirmedStepRequest(
      view,
      openedRecordKey(requestKey, `${part} request`),
      (child) =>
        invoke(
          child,
          company,
          operationId,
          input,
          openedRecordKey(requestKey, part),
        ),
    );
  for (const { shape, recordId, revision, uses } of payments) {
    let now = revision;
    for (const { unapply, live } of uses) {
      await step(`${recordId} off ${unapply!}`, unapply!, {
        recordId,
        expectedRevision: now,
        arguments: { applicationIds: live.map(({ id }) => id) },
      });
      now += 1;
    }
    await step(`${recordId} void`, shape.void!, {
      recordId,
      expectedRevision: now,
      arguments: { reason },
    });
  }
}

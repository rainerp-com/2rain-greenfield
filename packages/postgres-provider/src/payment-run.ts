/**
 * BOOKS-MONTH-1, part 2: several supplier bills paid with one yes. A person
 * ticks open bills; each supplier (and currency) gets ONE payment for the sum of
 * its bills, issued into the books and applied to them. All of it is one
 * transaction: every payment, or none.
 *
 * Every step is the operation its own button runs, with that person's rights, its
 * own review and its own confirmation. The review the person reads is a rehearsal
 * of this very press that is undone at its end (`rehearseConfirmedSteps`), so its
 * figures are the engine's own. The press compares them again before it commits.
 *
 * Order (LEDGER-ENTRIES-1): the suppliers' keys, the bills and suppliers in one
 * order, a second read of the bills, the drafts, then the plan of all entries.
 * After the plan nothing is waited for. Nothing leaves the program: there is no
 * bank file and nothing is sent.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import {
  hasMonthlyBook,
  LEDGER_CASH_ROLE,
  MOST_PAYMENTS,
  payableBillsOf,
} from '../../canonical-model/src/monthly-books.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { fieldsHiddenFromRoles } from '../../runtime/src/role-reads.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type CashAccountChoice,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { planJournalEntries } from './entry-plan.js';
import { counterpartyLockText } from './issue-locks.js';
import { fieldOf, queryOf } from './line-stock-position-read.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { lockStepRecords } from './step-locks.js';
import { moduleRead } from './stock-numbers-read.js';

/** Open bills one page looks at, those due first. */
export const BILLS_LISTED = 200;

interface BillType {
  readonly item: OpenItemTypeBinding;
  readonly applyOperationId: string;
  readonly nameFieldId: string;
  readonly documentDateFieldId: string | undefined;
  readonly dueDateFieldId: string | undefined;
}
interface Shape {
  readonly payment: OpenItemTypeBinding;
  readonly nameFieldId: string;
  readonly dateFieldId: string;
  readonly amountFieldId: string;
  readonly partyEntityId: string;
  readonly create: string;
  readonly issue: string;
  readonly bills: readonly BillType[];
}

/** The payment types of the release that stand beside the part. */
function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  entityId: string,
): Shape | null {
  if (!hasMonthlyBook(view.projections.surface.payload, 'paymentRun', entityId))
    return null;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((op) => op.lifecycle === 'active');
  const issues = catalog.flatMap((op) =>
    'openItem' in op && isOpenItemIssue(op.openItem)
      ? [{ operationId: op.operationId, item: op.openItem.item }]
      : [],
  );
  const own = issues.find(({ item }) => item.entityId === entityId);
  const create = catalog.find(
    (op) =>
      op.effect.kind === 'createRecordEffect' &&
      op.effect.entity.targetId === entityId,
  );
  const party = target.relations.find(
    (r) => r.relationId === own?.item.counterpartyRelationId,
  );
  if (
    !own?.item.posting ||
    own.item.posting.counterRole.defaultRoleId !== LEDGER_CASH_ROLE ||
    !own.item.amountFieldId ||
    !create ||
    !party
  )
    return null;
  const details = payableBillsOf(view.projections.surface.payload);
  const bills = catalog.flatMap((op): BillType[] => {
    const binding = 'openItem' in op ? op.openItem : undefined;
    if (
      binding?.bindingVersion !== 'openItem.apply/v1' ||
      binding.source.entityId !== entityId ||
      binding.target.direction !== 'payable' ||
      binding.target.side !== 'debit'
    )
      return [];
    const dates = details.find((d) => d.entityId === binding.target.entityId);
    return [
      {
        item: binding.target,
        applyOperationId: op.operationId,
        nameFieldId: fieldOf(binding.target.entityId, 'name'),
        documentDateFieldId:
          binding.target.posting?.documentDateFieldId ??
          dates?.documentDateFieldId,
        dueDateFieldId: dates?.dueDateFieldId,
      },
    ];
  });
  return bills.length
    ? {
        payment: own.item,
        nameFieldId: fieldOf(entityId, 'name'),
        dateFieldId: own.item.posting.documentDateFieldId,
        amountFieldId: own.item.amountFieldId,
        partyEntityId: party.targetEntityId,
        create: create.operationId,
        issue: own.operationId,
        bills,
      }
    : null;
}

/** An open bill, as the list shows it and as a press names what was read. */
export interface OpenBill {
  readonly billId: string;
  readonly entityId: string;
  readonly revision: number;
  readonly name: string;
  readonly number: string;
  readonly supplierId: string;
  readonly currency: string;
  /** Null when its type or the bill itself names none. */
  readonly due: string | null;
  readonly date: string | null;
  readonly total: string;
  readonly balance: string;
}
export interface TickedBill {
  readonly billId: string;
  readonly revision: number;
}
export interface RunPayment {
  readonly paymentId: string;
  readonly supplierId: string;
  readonly currency: string;
  readonly amount: string;
  readonly bills: readonly OpenBill[];
  /** What the books take, as the payment's own Issue review says it. */
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
export type PaymentRun =
  | {
      readonly status: 'ready' | 'paid';
      readonly payments: readonly RunPayment[];
      /** Stands for every figure read: the press compares it before it pays. */
      readonly digest: string;
    }
  /** This very form paid before: nothing new was made of it. */
  | { readonly status: 'before'; readonly paymentIds: readonly string[] }
  /** Several accounts could pay: a person picks one. */
  | {
      readonly status: 'account';
      readonly choices: readonly CashAccountChoice[];
    }
  /** Paid, changed or voided since they were read. Nothing was made. */
  | { readonly status: 'left'; readonly billIds: readonly string[] }
  /** The engine's figures are no longer the ones that were read. */
  | { readonly status: 'changed' }
  | { readonly status: 'tooMany'; readonly payments: number }
  | {
      readonly status: 'refused';
      readonly supplierId: string | null;
      readonly error: unknown;
    }
  | { readonly status: 'withheld' };

class BillsLeft extends Error {
  constructor(readonly billIds: readonly string[]) {
    super('a bill is no longer open as it was read');
  }
}
class FiguresChanged extends Error {}
class TooMany extends Error {
  constructor(readonly payments: number) {
    super('too many payments for one press');
  }
}
class PaymentStopped extends Error {
  constructor(
    readonly supplierId: string,
    override readonly cause: unknown,
  ) {
    super('a payment of the run was refused');
  }
}

const units = (amount: string, scale: number): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount);
  const part = (match?.[3] ?? '').replace(/0+$/u, '');
  if (!match || part.length > scale) throw new RangeError('not an amount');
  const value = BigInt(match[2]! + part.padEnd(scale, '0'));
  return match[1] ? -value : value;
};
/** Without zeros at its end, as a stored amount is given to a form. */
const decimal = (value: bigint, scale: number): string => {
  const digits = value.toString().padStart(scale + 1, '0');
  const part = scale ? digits.slice(-scale).replace(/0+$/u, '') : '';
  return `${scale ? digits.slice(0, -scale) : digits}${part && `.${part}`}`;
};

export function paymentRun(
  pool: Pool,
  policy: CurrentPolicyGateway,
  queries: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'prepareIssueConfirmation'
  >,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueConfirmationGrant'
  >,
) {
  type OperationView = Parameters<typeof operations.invoke>[0];
  const shaped = async (
    view: RequestRuntimeView,
    company: string,
    entityId: string,
  ) => {
    const target = await storageOf(pool, view);
    const shape = shapeOf(view, target, entityId);
    if (!shape) return null;
    // Whole bills only: who sees only their own, or not one of these fields,
    // is shown none rather than a part of what is owed.
    const read = await queries.authorizeWholeTypes(
      view as Parameters<typeof queries.authorizeWholeTypes>[0],
      [shape.payment, ...shape.bills.map((b) => b.item)].map((item) => ({
        entityId: item.entityId,
        queryId: queryOf(item.entityId),
      })),
      company,
    );
    const hidden = await fieldsHiddenFromRoles(
      policy,
      view,
      [
        shape.amountFieldId,
        ...[shape.payment, ...shape.bills.map((b) => b.item)].flatMap(
          (item) => [
            item.counterpartyRelationId,
            item.currencyFieldId,
            item.numberFieldId,
            item.totalFieldId,
            item.balanceFieldId,
            item.stateFieldId,
          ],
        ),
        ...shape.bills.flatMap((b) => [
          b.nameFieldId,
          b.documentDateFieldId,
          b.dueDateFieldId,
        ]),
      ].filter((id) => id !== undefined),
      [company],
    );
    return read && !hidden.length ? { shape, target } : null;
  };

  /** Open bills of one company: all of them due first, or exactly these. */
  const openBills = async (
    client: PoolClient,
    target: StorageTargetPayloadV1,
    shape: Shape,
    company: string,
    only: readonly string[] | null,
  ): Promise<{ readonly bills: OpenBill[]; readonly total: number }> => {
    const storage = new LineStockStorage(target);
    const values: unknown[] = [company, only];
    const each = shape.bills.map(
      ({ item, nameFieldId, documentDateFieldId, dueDateFieldId }) => {
        const entity = storage.entity(item.entityId);
        const stored = (fieldId: string) =>
          entity.derivedStateFields?.find((d) => d.fieldId === fieldId)
            ?.physicalName;
        const column = (fieldId: string) =>
          `x.${stored(fieldId) ? `"${stored(fieldId)!}"` : storage.column(entity, fieldId)}`;
        const day = (fieldId: string | undefined) =>
          fieldId ? `${column(fieldId)}::text` : 'NULL::text';
        values.push(item.entityId, [
          item.states.open,
          item.states.partiallySettled,
        ]);
        return `SELECT x.${storage.id(entity)}::text AS "billId", $${String(values.length - 1)}::text AS "entityId",
               x.${storage.revision(entity)}::int AS revision, ${column(nameFieldId)}::text AS name,
               coalesce(${column(item.numberFieldId)}::text, '') AS number,
               x.${storage.relation(entity, item.counterpartyRelationId)}::text AS "supplierId",
               ${column(item.currencyFieldId)}::text AS currency, ${day(dueDateFieldId)} AS due,
               ${day(documentDateFieldId)} AS date, ${column(item.totalFieldId)}::text AS total,
               ${column(item.balanceFieldId)}::text AS balance
          FROM ${storage.table(entity)} x
         WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
           AND x.environment_id = north_star_internal.trusted_environment_id()
           AND x.${storage.company(entity)} = $1::uuid AND x.${storage.archived(entity)} IS NULL
           AND ${column(item.stateFieldId)}::text = ANY($${String(values.length)}::text[])
           AND ${column(item.balanceFieldId)} > 0
           AND ($2::uuid[] IS NULL OR x.${storage.id(entity)} = ANY($2::uuid[]))`;
      },
    );
    const { rows } = await client.query<OpenBill & { all: number }>(
      `SELECT b.*, count(*) OVER ()::int AS all FROM (${each.join(' UNION ALL ')}) b
        ORDER BY coalesce(b.due, b.date), b.number, b."billId" LIMIT ${String(BILLS_LISTED)}`,
      values,
    );
    return {
      total: rows[0]?.all ?? 0,
      bills: rows.map(({ all: _all, ...bill }) => bill),
    };
  };

  const paymentOf = (key: string, at: number) =>
    openedRecordKey(key, `payment ${String(at)} record`);
  /** How many payments this very form made before; 0 when it made none. */
  const madeBefore = async (
    client: PoolClient,
    view: RequestRuntimeView,
    shape: Shape,
    key: string,
  ) =>
    (
      await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id, environment_id, principal_id, action_id) = ($1, $2, $3, $4)
            AND idempotency_key = ANY($5::uuid[])`,
        [
          view.tenantId,
          view.environmentId,
          view.principalId,
          shape.create,
          Array.from({ length: MOST_PAYMENTS }, (_, at) =>
            openedRecordKey(key, `payment ${String(at)} create`),
          ),
        ],
      )
    ).rowCount ?? 0;

  /** The press itself, inside the one transaction of its caller. */
  const pay = async (
    view: RequestRuntimeView,
    company: string,
    { shape, target }: { shape: Shape; target: StorageTargetPayloadV1 },
    key: string,
    wanted: PaymentRunInput,
  ): Promise<{ payments: RunPayment[]; digest: string }> => {
    const context = trustedContextForRequestRuntimeView(view);
    const scope = {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    };
    const bills = await withRecordWrite(pool, context, async (client) => {
      const ids = wanted.bills.map((b) => b.billId);
      const read = async () =>
        (
          await withModuleRuntimeRole(client, () =>
            openBills(client, target, shape, company, ids),
          )
        ).bills;
      // Apply takes the supplier's key before its bills; so does this, for all.
      const suppliers = [
        ...new Set((await read()).map((b) => b.supplierId)),
      ].sort();
      for (const text of suppliers
        .map((id) => counterpartyLockText(scope, company, id))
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
          shape.bills.flatMap(({ item }) =>
            ids.map((recordId) => ({ entityId: item.entityId, recordId })),
          ),
          suppliers.map((recordId) => ({
            entityId: shape.partyEntityId,
            recordId,
          })),
        ),
      );
      const now = await read();
      const left = wanted.bills.filter(
        ({ billId, revision }) =>
          !now.some(
            (b) =>
              b.billId === billId &&
              b.revision === revision &&
              suppliers.includes(b.supplierId),
          ),
      );
      if (left.length) throw new BillsLeft(left.map((b) => b.billId));
      return now;
    });
    const groups = [
      ...Map.groupBy(bills, (b) => `${b.supplierId} ${b.currency}`).entries(),
    ]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, own]) => own);
    if (groups.length > MOST_PAYMENTS) throw new TooMany(groups.length);
    const invoke = async (
      step: RequestRuntimeView,
      operationId: string,
      input: ImmutableJsonValue,
      part: string,
      confirmed: boolean,
    ) => {
      const done = await operations.invoke(
        step as OperationView,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: openedRecordKey(key, part),
          confirmationGrant: confirmed
            ? mediation.issueConfirmationGrant(
                step as OperationView,
                operationId,
                input,
              )
            : null,
        },
        mediation.issueInvocation(step as OperationView, 'UI', company),
      );
      if (done.outcome !== 'succeeded')
        throw Object.assign(new Error('You may not make this payment.'), {
          code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        });
      return done;
    };
    const { scale } = shape.payment;
    const payments = groups.map((own, at) => ({
      at,
      own,
      paymentId: paymentOf(key, at),
      supplierId: own[0]!.supplierId,
      currency: own[0]!.currency,
      amount: decimal(
        own.reduce((sum, b) => sum + units(b.balance, scale), 0n),
        scale,
      ),
    }));
    /** One step of one payment; a refusal names its supplier. */
    const step = async <T>(
      payment: (typeof payments)[number],
      part: string,
      work: (child: RequestRuntimeView) => Promise<T>,
    ): Promise<T> => {
      try {
        return await withConfirmedStepRequest(
          view,
          openedRecordKey(key, `payment ${String(payment.at)} ${part} request`),
          work,
        );
      } catch (error) {
        throw new PaymentStopped(payment.supplierId, error);
      }
    };
    for (const payment of payments)
      await step(payment, 'create', (child) =>
        invoke(
          child,
          shape.create,
          {
            recordId: payment.paymentId,
            legalEntityId: company,
            values: {
              [shape.nameFieldId]: `Payment ${wanted.date}`,
              [shape.payment.currencyFieldId]: payment.currency,
              [shape.dateFieldId]: wanted.date,
              [shape.amountFieldId]: payment.amount,
            },
            relations: {
              [shape.payment.counterpartyRelationId]: payment.supplierId,
            },
          },
          `payment ${String(payment.at)} create`,
          false,
        ),
      );
    // Every lock of every entry, before the first one is written.
    await withRecordWrite(pool, context, (client) =>
      planJournalEntries(client, view.release.releaseId, {
        companyId: company,
        slips: 0,
        items: [],
        series: payments.map(() => shape.payment.number.sequenceId),
      }),
    );
    const said: RunPayment[] = [];
    for (const payment of payments) {
      const review = await step(payment, 'issue', async (child) => {
        const prepared = await operations.prepareIssueConfirmation(
          child as OperationView,
          shape.issue,
          payment.paymentId,
          company,
          undefined,
          wanted.cashAccount ?? undefined,
          // The one yes of this press covers it: no token of its own leaves.
          false,
        );
        const { input } = prepared.review;
        await invoke(
          child,
          shape.issue,
          input,
          `payment ${String(payment.at)} issue`,
          true,
        );
        return prepared.review;
      });
      let revision =
        (review.input as { readonly expectedRevision: number })
          .expectedRevision + 1;
      for (const type of shape.bills) {
        const own = payment.own.filter(
          (b) => b.entityId === type.item.entityId,
        );
        if (!own.length) continue;
        const part = `payment ${String(payment.at)} apply ${type.item.entityId}`;
        await step(payment, part, (child) =>
          invoke(
            child,
            type.applyOperationId,
            {
              recordId: payment.paymentId,
              expectedRevision: revision,
              arguments: {
                lines: own.map((bill) => ({
                  applicationId: openedRecordKey(key, `applied ${bill.billId}`),
                  target: bill.billId,
                  amount: decimal(units(bill.balance, scale), scale),
                })),
              },
            },
            part,
            true,
          ),
        );
        revision += 1;
      }
      said.push({
        paymentId: payment.paymentId,
        supplierId: payment.supplierId,
        currency: payment.currency,
        amount: payment.amount,
        bills: payment.own,
        summary: review.summary,
        columns: review.columns,
        rows: review.rows,
      });
    }
    return {
      payments: said,
      digest: createHash('sha256')
        .update(
          JSON.stringify([
            company,
            wanted.date,
            said.map((p) => [
              p.supplierId,
              p.currency,
              p.amount,
              p.bills.map((b) => [b.billId, b.revision, b.balance]),
              p.columns,
              p.rows,
            ]),
          ]),
        )
        .digest('hex'),
    };
  };

  /** A refusal of the press as a page can say it; anything else is thrown. */
  const answered = (error: unknown): PaymentRun => {
    if (error instanceof BillsLeft)
      return { status: 'left', billIds: error.billIds };
    if (error instanceof FiguresChanged) return { status: 'changed' };
    if (error instanceof TooMany)
      return { status: 'tooMany', payments: error.payments };
    const [supplierId, cause] =
      error instanceof PaymentStopped
        ? [error.supplierId, error.cause]
        : [null, error];
    return { status: 'refused', supplierId, error: cause };
  };

  return {
    /** What the part stands beside in this release, or null. */
    async beside(view: RequestRuntimeView, entityId: string) {
      const shape = shapeOf(view, await storageOf(pool, view), entityId);
      return (
        shape && {
          supplierEntityId: shape.partyEntityId,
          operationIds: [
            shape.create,
            shape.issue,
            ...shape.bills.map((b) => b.applyOperationId),
          ],
        }
      );
    },
    async bills(
      view: RequestRuntimeView,
      company: string,
      entityId: string,
    ): Promise<
      | {
          readonly today: string;
          readonly bills: readonly OpenBill[];
          readonly total: number;
        }
      | 'withheld'
    > {
      const found = await shaped(view, company, entityId);
      if (!found) return 'withheld';
      return moduleRead(pool, view, async (client) => ({
        today: (
          await readCompanyCivilDays(client, company, new Date(), [0])
        ).get(0)!.day,
        ...(await openBills(client, found.target, found.shape, company, null)),
      }));
    },
    /** The press, carried out and undone: what the person reads. */
    async review(
      view: RequestRuntimeView,
      company: string,
      entityId: string,
      wanted: PaymentRunInput,
    ): Promise<PaymentRun> {
      const found = await shaped(view, company, entityId);
      if (!found) return { status: 'withheld' };
      const context = trustedContextForRequestRuntimeView(view);
      try {
        return {
          status: 'ready',
          ...(await rehearseConfirmedSteps(pool, context, randomUUID(), () =>
            pay(view, company, found, randomUUID(), wanted),
          )),
        };
      } catch (error) {
        const answer = answered(error);
        // Several accounts could pay. The rehearsal has ended with that word, so
        // the accounts are asked for apart from it.
        if (
          answer.status !== 'refused' ||
          !(answer.error instanceof Error) ||
          answer.error.message !== `ledger.ambiguousRole: ${LEDGER_CASH_ROLE}`
        )
          return answer;
        const { rows } = await withTrustedRequestRead(pool, context, (client) =>
          client.query<{ choices: CashAccountChoice[] | null }>(
            'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
            [view.release.releaseId, found.shape.issue, company],
          ),
        );
        const choices = rows[0]?.choices ?? [];
        return choices.length ? { status: 'account', choices } : answer;
      }
    },
    /** The person's yes to the review with this digest. */
    async pay(
      view: RequestRuntimeView,
      company: string,
      entityId: string,
      key: string,
      wanted: PaymentRunInput,
      digest: string,
    ): Promise<PaymentRun> {
      const found = await shaped(view, company, entityId);
      if (!found) return { status: 'withheld' };
      const context = trustedContextForRequestRuntimeView(view);
      const before = async (): Promise<PaymentRun | null> => {
        const made = await withTrustedRequestRead(pool, context, (client) =>
          madeBefore(client, view, found.shape, key),
        );
        return made
          ? {
              status: 'before',
              paymentIds: Array.from({ length: made }, (_, at) =>
                paymentOf(key, at),
              ),
            }
          : null;
      };
      const earlier = await before();
      if (earlier) return earlier;
      try {
        return {
          status: 'paid',
          ...(await commitConfirmedSteps(pool, context, key, async () => {
            const paid = await pay(view, company, found, key, wanted);
            if (paid.digest !== digest) throw new FiguresChanged();
            return paid;
          })),
        };
      } catch (error) {
        // The same form sent twice at one moment: the first one stands.
        return (await before()) ?? answered(error);
      }
    },
  };
}
export interface PaymentRunInput {
  readonly bills: readonly TickedBill[];
  /** The day of every payment. */
  readonly date: string;
  /** The account a person picked, where several could pay. */
  readonly cashAccount: string | null;
}

/**
 * LOST-UNIT-1A: "Report lost" and its undo. A booked unit that is out will not
 * come back. One press ends its booking on the loss date, takes the unit out of
 * stock at its cost and issues one invoice with the rent still owed and the
 * replacement price. One later press takes all of it back.
 *
 * Nothing here works out an amount, a cost, an account or a tax. It calls, in a
 * fixed order and in ONE transaction, the operations a person has buttons for,
 * each through the gateway with its own right, checks and receipt:
 *
 *   press  the booking's Return · Generate charges · a line on that invoice ·
 *          its date · a line that takes stock · Take · confirm the slip · Issue
 *   undo   Put back · Void · the booking open again · that line archived
 *
 * What a person reads before the yes is this very run, rehearsed and rolled back
 * (0105), so every figure is the engine's own. The press compares each of them
 * again under its locks; one that moved undoes everything and is read anew.
 */
import { randomUUID } from 'node:crypto';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import { canonicalizeAndHash } from '../../canonical-model/src/canonicalize.js';
import {
  lossReportsIn,
  type BoundLossReport,
  type LossReportBinding,
} from '../../canonical-model/src/loss-report.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type OperationReview,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  attemptIdOf,
  stepRequestId,
  stepRequestKey,
} from '../../runtime/src/step-actions.js';
import { withLossLine } from './loss-report-line.js';
import { creditLinesOn } from './billing-credited.js';
import {
  billingRefusalWords,
  pressedOnList,
  type StoredCoverage,
} from './billing-generate.js';
import { billingPlansIn } from './billing-quote.js';
import { buildBookingCommand } from './booking-capability-executor.js';
import type { chargesSoFar } from './charge-so-far.js';
import {
  lockDrafts,
  mirrorRefusalSentence,
  planJournalEntries,
  planJournalMirrors,
} from './entry-plan.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { itemTrackingMode } from './inventory-write-invariants.js';
import { counterpartyLockText } from './issue-locks.js';
import { uuidV5 } from './linked-step-runner.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels } from './record-labels.js';
import {
  commitConfirmedSteps,
  readsInsideHost,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { lockConflict, lockStepRecords } from './step-locks.js';
import { acquireStockIdentityLocks } from './stock-serializer.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

type Entity = StorageTargetPayloadV1['entities'][number];
type Mode = 'rehearsal' | 'commit';

/** One line of the invoice, as it is issued. */
export interface LossInvoiceLine {
  readonly words: string;
  readonly amount: string;
  readonly kind: 'charge' | 'price' | 'other';
}
export interface LaterBooking {
  readonly bookingId: string;
  readonly entityId: string;
  readonly recordId: string;
  /** Null for a person who may not read that record. */
  readonly label: string | null;
  readonly state: string;
  readonly from: string;
  readonly to: string | null;
  readonly zone: string;
}
/** Every figure a person reads before the yes. */
export interface LossFigures {
  readonly lostOn: string;
  /** The day of the press, which the invoice and the stock entry carry. */
  readonly day: string;
  readonly company: string;
  readonly unit: string;
  readonly unitId: string;
  readonly record: string;
  readonly customer: string;
  readonly currency: string;
  readonly price: string;
  /** Until when the rent runs: said, and no part of what is compared before the
   * commit. On the day of the press it moves with the clock, the amounts not. */
  readonly until: { readonly at: string; readonly zone: string };
  readonly lines: readonly LossInvoiceLine[];
  readonly total: string;
  /** What Issue posts, by account. */
  readonly issue: Pick<OperationReview, 'columns' | 'rows'>;
  /** What leaves stock and what it posts; null with the reason why none does. */
  readonly stock:
    | (Pick<OperationReview, 'columns' | 'rows'> & {
        readonly item: string;
        readonly place: string;
      })
    | null;
  readonly later: readonly LaterBooking[];
  /** What a minimum term or charge of the price would have added; it does not
   * run past the loss date and is not charged. */
  readonly minimumLeft: string | null;
  /** No rent is owed until the loss, and none was billed: it was lost before
   * the time that its price rule charges. */
  readonly noRent: boolean;
  /** Rent invoiced above what is owed until the loss, which a person credits. */
  readonly tooMuch: {
    readonly invoices: readonly string[];
    readonly words: readonly string[];
  } | null;
  /** Other drafts that still carry charges of this record. */
  readonly otherDrafts: number;
  /** What this person may not use of an undo: then somebody else undoes it. */
  readonly undoNeeds: readonly string[];
}
export interface UndoFigures {
  readonly lostOn: string;
  readonly day: string;
  readonly unit: string;
  readonly record: string;
  readonly invoice: string;
  readonly total: string;
  readonly currency: string;
  readonly stock:
    | (Pick<OperationReview, 'columns' | 'rows'> & {
        readonly item: string;
        readonly place: string;
      })
    | null;
}
export interface LossAsk {
  readonly entityId: string;
  readonly recordId: string;
  readonly slotId: string;
  /** A civil date of the company, YYYY-MM-DD. */
  readonly lostOn: string;
}
export interface UndoAsk {
  readonly entityId: string;
  readonly recordId: string;
  readonly lossId: string;
}
export type LossRefused = {
  readonly kind: 'refused';
  /** A sentence of this operation, or null: then `error` is the engine's own. */
  readonly message: string | null;
  readonly error?: unknown;
};
export type Reviewed<Figures> =
  | {
      readonly kind: 'preview';
      readonly figures: Figures;
      readonly confirmation: {
        readonly digest: string;
        readonly token: string;
      };
    }
  | LossRefused;
export type Pressed =
  | {
      readonly kind: 'done';
      readonly lossId: string;
      readonly invoiceId: string;
      readonly invoice: string | null;
    }
  | LossRefused;

/** One report as the database keeps it. */
interface StoredReport {
  readonly loss_id: string;
  readonly company_id: string;
  readonly booking_id: string;
  readonly owner_entity_id: string;
  readonly owner_record_id: string;
  readonly unit_entity_id: string;
  readonly unit_record_id: string;
  readonly slot_id: string;
  readonly lost_on: string;
  readonly pressed_at: string;
  readonly request_key: string;
  readonly invoice_entity_id: string;
  readonly invoice_id: string;
  readonly line_id: string | null;
  readonly slip_id: string | null;
  readonly stock_transaction_id: string | null;
  readonly undo_key: string | null;
  readonly undone_at: string | null;
  readonly zone: string;
}
interface StoredWaiting {
  readonly bookingId: string;
  readonly state: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly companyId: string;
  readonly unitEntityId: string;
  readonly unitId: string;
  readonly lostOn: string;
  readonly from: string;
  readonly to: string | null;
  readonly zone: string;
}
interface Told {
  readonly reports: readonly StoredReport[];
  readonly waiting: readonly StoredWaiting[];
}
/** What a record's own page says. */
export interface LossNotices {
  /** Reports of this record, as the unit or as what booked it, newest first. */
  readonly reports: readonly {
    readonly lossId: string;
    readonly lostOn: string;
    readonly undone: boolean;
    readonly as: 'unit' | 'booking';
    readonly unit: string | null;
    readonly record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly label: string | null;
    };
    readonly invoice: {
      readonly entityId: string;
      readonly recordId: string;
      readonly label: string | null;
    };
  }[];
  readonly waiting: readonly (LaterBooking & {
    readonly unit: string | null;
    readonly own: boolean;
  })[];
  /** The roles whose unit can be reported lost here now. */
  readonly offers: readonly {
    readonly slotId: string;
    readonly missing: readonly string[];
  }[];
}

export interface LossRelease {
  readonly storage: StorageTargetPayloadV1;
}
interface Options {
  readonly pool: Pool;
  readonly approvalPool?: Pool | undefined;
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
  readonly release: (releaseId: string) => Promise<LossRelease>;
  readonly charges: ReturnType<typeof chargesSoFar>;
}

/** Refused in this operation's own words; everything is undone. */
class LossRefusal extends Error {
  override readonly name = 'LossRefusal';
}
/** A step an engine refused: which button of the person's it is, and its error. */
export class LossStepRefusal extends Error {
  override readonly name = 'LossStepRefusal';
  constructor(
    readonly button: string,
    override readonly cause: unknown,
  ) {
    super(`loss step refused: ${button}`);
  }
}
const refuse = (message: string): never => {
  throw new LossRefusal(message);
};
const NOTHING = 'Nothing was done.';
const UNSEEN = 'a record you may not see';
const CHANGED = `${NOTHING} Something changed since you read it. Read it again below and confirm again.`;

/** The database's own refusals of a report, in words. */
const LOSS_WORDS: Readonly<Record<string, (detail: string) => string>> = {
  'loss.future': (day) =>
    `The loss date is in the future; today is ${day}. Enter the day it was lost, today at the latest.`,
  'loss.beforeHandOver': (day) =>
    `This unit was handed over on ${day}, so it cannot have been lost before that. Enter that day or a later one.`,
  'loss.notOut': () =>
    'No unit of this record is out now, so there is none to report lost.',
  'loss.notYours': () =>
    'The owner of this company chose who may press “Report lost”, and you are not in that role.',
  'loss.bookedInSet': () =>
    'This unit is booked as part of a set. Return the set, then report it.',
  'loss.changed': () => CHANGED,
  'loss.undone': () => 'This report was undone already.',
  'loss.roleGone': () =>
    'The booked role of this record is not part of the application any more, so its booking cannot be opened again.',
  'loss.unavailable': () =>
    'This cannot be done here. Open the record again and look at its booking.',
  'loss.stockApart': () =>
    `${NOTHING} The unit and its stock do not agree; it must leave from where its hand-over put it.`,
  'loss.invoiceApart': () => `${NOTHING} The invoice was not posted.`,
  'loss.bookingApart': () => CHANGED,
};
function ownWords(error: unknown): string | null {
  for (let at: unknown = error, depth = 0; at && depth < 6; depth += 1) {
    if (at instanceof LossRefusal) return at.message;
    const text = at instanceof Error ? at.message : '';
    const [, code, detail] = /^(loss\.[A-Za-z]+)(?:: (.+))?$/u.exec(text) ?? [];
    if (code && LOSS_WORDS[code]) return LOSS_WORDS[code](detail ?? '');
    const [, closed] = /^ledger\.closedBooks(?:: (.+))?$/u.exec(text) ?? [];
    if (closed)
      return `${NOTHING} The books are closed through ${closed}, and the invoice and the stock entry are dated today. Ask your bookkeeper to open the period, then try again.`;
    if (
      (at as { code?: unknown }).code ===
      'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE'
    )
      return `${NOTHING} What this unit cost is not fully known in the books, so its cost cannot leave them. Record the price of the arrival it came with, then report the loss again.`;
    at = (at as { cause?: unknown }).cause;
  }
  if (lockConflict(error))
    return `${NOTHING} Somebody else is working on the same records; try again.`;
  return null;
}
const refusedBy = (error: unknown): LossRefused => ({
  kind: 'refused',
  message: ownWords(error),
  error,
});

const decimal = (cents: bigint) => {
  const digits = cents.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
const cents = (value: string) => {
  const [whole = '0', part = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(part.padEnd(2, '0').slice(0, 2));
};

export function createLossReportGateway(options: Options) {
  const { pool, operationGateway, mediation, queryGateway } = options;

  const boundOf = (
    view: RequestRuntimeView,
    entityId: string,
    slotId?: string,
  ): readonly BoundLossReport[] =>
    lossReportsIn(view.projections.surface.payload).filter(
      ({ report }) =>
        report.entityId === entityId &&
        (slotId === undefined || report.slotId === slotId),
    );
  const bindingOf = (
    view: RequestRuntimeView,
    entityId: string,
    slotId: string,
  ): LossReportBinding => {
    const [bound] = boundOf(view, entityId, slotId);
    if (!bound) return refuse('“Report lost” is not part of this record type.');
    return bound.binding !== undefined
      ? bound.binding
      : refuse(
          `“Report lost” cannot work here now. Missing: ${bound.missing.join(' ')}`,
        );
  };
  const read = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      run,
      'read committed',
    );
  const toldOf = async (
    client: PoolClient,
    entityId: string,
    recordId: string,
  ): Promise<Told> =>
    (
      await client.query<{ told: Told }>(
        'SELECT platform.loss_reports_of($1,$2) AS told',
        [entityId, recordId],
      )
    ).rows[0]!.told;
  const labelOf = async (
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
    company: string,
  ): Promise<string | null> => {
    const label = (
      await readRecordLabels(
        queryGateway,
        view as never,
        entityId,
        [recordId],
        company,
        true,
      )
    ).get(recordId);
    return label === undefined || label === 'a record you cannot open'
      ? null
      : label;
  };

  /** The number of a report's invoice, for a person who may read it. */
  const invoiceLabel = async (
    view: RequestRuntimeView,
    report: StoredReport,
  ): Promise<string | null> => {
    const label = await labelOf(
      view,
      report.invoice_entity_id,
      report.invoice_id,
      report.company_id,
    );
    const issue = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    )
      .map((op) => ('openItem' in op ? op.openItem : null))
      .find(
        (part) =>
          part &&
          isOpenItemIssue(part) &&
          part.item.entityId === report.invoice_entity_id,
      );
    if (label === null || !issue || !isOpenItemIssue(issue)) return label;
    const { storage } = await options.release(view.release.releaseId);
    const entity = storage.entities.find(
      (e) => e.entityId === report.invoice_entity_id,
    );
    const column = entity?.columns.find(
      (c) => c.canonicalFieldId === issue.item.numberFieldId,
    );
    if (!entity || !column) return label;
    const { rows } = await read(view, (client) =>
      withModuleRuntimeRole(client, () =>
        client.query<{ number: string | null }>(
          `SELECT ${identifier(column.physicalName)}::text AS number FROM ${fulfillmentTable(entity)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
          [view.tenantId, view.environmentId, report.invoice_id],
        ),
      ),
    );
    return rows[0]?.number ?? label;
  };

  /** One transaction of either press, and what its steps share. */
  function run(
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    mode: Mode,
    key: string,
  ) {
    const context = trustedContextForRequestRuntimeView(view);
    const attemptId = attemptIdOf([key]);
    const scope = {
      tenantId: context.tenantId,
      environmentId: context.environmentId,
    };
    const entity = (id: string): Entity =>
      storage.entities.find((e) => e.entityId === id) ?? refuse(CHANGED);
    const column = (of: string, fieldId: string) =>
      identifier(
        entity(of).columns.find((c) => c.canonicalFieldId === fieldId)
          ?.physicalName ?? refuse(CHANGED),
      );
    const link = (relationId: string) =>
      identifier(
        storage.relations.find((r) => r.relationId === relationId)
          ?.relationColumn.physicalName ?? refuse(CHANGED),
      );
    const onClient = <T>(work: (client: PoolClient) => Promise<T>) =>
      withRecordWrite(pool, context, work);
    const module = <T>(work: (client: PoolClient) => Promise<T>) =>
      onClient((client) => withModuleRuntimeRole(client, () => work(client)));
    /** The cells of one live record. */
    const row = async (of: string, id: string, cells: readonly string[]) =>
      (
        await module((client) =>
          client.query<{ revision: number; cells: (string | null)[] }>(
            `SELECT revision::int AS revision, ARRAY[${cells.map((c) => `${c}::text`).join(',')}]::text[] AS cells
               FROM ${fulfillmentTable(entity(of))}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
            [scope.tenantId, scope.environmentId, id],
          ),
        )
      ).rows[0] ?? refuse(CHANGED);
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    /** One ordinary operation, under a request and a key of its own. */
    const step = async <T>(
      name: string,
      operationId: string,
      work: (own: RequestRuntimeView, stepKey: string) => Promise<T>,
    ): Promise<T> => {
      try {
        return await withConfirmedStepRequest(
          view,
          stepRequestId(key, name),
          (own) => work(own, stepRequestKey(key, name)),
        );
      } catch (error) {
        if (ownWords(error) !== null) throw error;
        throw new LossStepRefusal(buttonOf(operationId), error);
      }
    };
    const buttonOf = (operationId: string) => {
      const operation = catalog.find((op) => op.operationId === operationId);
      const label = (operation as { label?: string } | undefined)?.label;
      return label ?? sentence(operationId.split('.').at(-1)!);
    };
    const invoke = async (
      own: RequestRuntimeView,
      operationId: string,
      input: ImmutableJsonValue,
      idempotencyKey: string,
      grant?: string,
    ): Promise<SemanticOperationResultEnvelope> => {
      const operation = catalog.find((op) => op.operationId === operationId);
      if (!operation) return refuse(CHANGED);
      const done = await operationGateway.invoke(
        own as never,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey,
          confirmationGrant:
            grant ??
            (operation.confirmation === 'humanRequired'
              ? mediation.issueConfirmationGrant(
                  own as never,
                  operationId,
                  input,
                )
              : null),
        },
        mediation.issueInvocation(own as never, 'UI'),
      );
      if (done.outcome !== 'succeeded') return refuse(CHANGED);
      return done;
    };
    /** A button that posts: its own review, and that very review confirmed. */
    const post = (
      name: string,
      operationId: string,
      recordId: string,
      company: string,
    ): Promise<OperationReview> =>
      step(name, operationId, async (own, stepKey) => {
        const { review, grant } =
          await operationGateway.prepareIssueConfirmation(
            own as never,
            operationId,
            recordId,
            company,
          );
        await invoke(own, operationId, review.input, stepKey, grant);
        return review;
      });
    /** What the booking engine asks of who acts, and the person's one yes. */
    const actorFor = async (
      operationId: string,
      requestKey: string,
      command: Readonly<Record<string, ImmutableJsonValue>>,
    ) => {
      const actor = await options.actorIssuer.issue(context);
      const human =
        actor.actor.executionPrincipal.kind === 'HUMAN'
          ? actor.actor.executionPrincipal.principalId
          : null;
      if (!human) return refuse('Only a person can do this.');
      const grantId = uuidV5(requestKey, 'loss-booking');
      if (mode === 'commit') {
        if (!options.approvalPool)
          return refuse(LOSS_WORDS['loss.unavailable']!(''));
        await options.approvalPool.query(
          'SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
          [
            grantId,
            scope.tenantId,
            scope.environmentId,
            context.principalId,
            human,
            view.release.releaseId,
            view.pointer.fence,
            operationId,
            requestKey,
            command,
            'UI',
            mode,
            attemptId,
          ],
        );
      }
      const { rows } = await onClient((client) =>
        client.query<{ version: string }>(
          'SELECT platform.lock_current_policy_epoch($1,$2)::text AS version',
          [scope.tenantId, scope.environmentId],
        ),
      );
      return {
        ...actor.actor,
        ...(mode === 'commit' && { approvalGrantId: grantId }),
        requestId: actor.requestId,
        channel: 'UI',
        policyVersion: `northstar.current-policy/${rows[0]!.version}`,
      };
    };
    const companyDay = async (company: string) =>
      (
        await module((client) =>
          client.query<{ day: string }>(
            'SELECT north_star_internal.module_civil_date($1,now())::text AS day',
            [company],
          ),
        )
      ).rows[0]!.day;
    return {
      context,
      scope,
      catalog,
      buttonOf,
      storage,
      entity,
      column,
      link,
      onClient,
      module,
      row,
      step,
      invoke,
      post,
      actorFor,
      companyDay,
      whole: <T>(work: () => Promise<T>): Promise<T> =>
        (mode === 'rehearsal' ? rehearseConfirmedSteps : commitConfirmedSteps)(
          pool,
          context,
          attemptId,
          work,
        ),
    };
  }
  type Run = ReturnType<typeof run>;

  /** The charges of one record that stand on a document, under every price rule
   * this record's Generate drafts. */
  const chargesOf = async (
    r: Run,
    view: RequestRuntimeView,
    binding: LossReportBinding,
    company: string,
    recordId: string,
  ) => {
    const plans = billingPlansIn(view.projections.surface.payload).filter(
      (plan) =>
        plan.bindings?.drafts?.generateOperationId ===
        binding.generateOperationId,
    );
    const lines: (StoredCoverage['lines'][number] & { planId: string })[] = [];
    for (const plan of plans) {
      const { rows } = await r.onClient((client) =>
        client.query<{ state: StoredCoverage }>(
          'SELECT platform.billing_coverage_state($1,$2,$3,$4) AS state',
          [company, binding.entityId, recordId, plan.id],
        ),
      );
      lines.push(
        ...rows[0]!.state.lines
          .filter((line) => !line.released)
          .map((line) => ({ ...line, planId: plan.id })),
      );
    }
    return lines;
  };

  /** The role and tax code of the rent lines, as the rule's own setting says. */
  const rentCells = async (
    r: Run,
    view: RequestRuntimeView,
    binding: LossReportBinding,
    recordId: string,
  ): Promise<Record<string, string>> => {
    const { roleFieldId, taxCodeFieldId } = binding.invoice;
    const entry = billingPlansIn(view.projections.surface.payload)
      .find((plan) => plan.id === binding.rent.planId && plan.bindings?.drafts)
      ?.bindings?.drafts?.lines?.find(
        ({ componentId }) => componentId === binding.rent.componentId,
      );
    const cells: Record<string, string> = {};
    if (roleFieldId && entry?.roleId) cells[roleFieldId] = entry.roleId;
    const code = entry?.taxCode;
    if (taxCodeFieldId && code) {
      const value =
        'code' in code
          ? code.code
          : (
              await r.row(binding.entityId, recordId, [
                r.column(binding.entityId, code.fieldId),
              ])
            ).cells[0];
      if (!value)
        return refuse(
          'The tax code of the rent is empty on this record. Fill it in, then report the loss again.',
        );
      cells[taxCodeFieldId] = value;
    }
    return cells;
  };

  /** The number of a line added to one record; null where its lines have none,
   * and then the new one gets none either. */
  const nextNumber = async (
    r: Run,
    lineType: string,
    parentRelationId: string,
    numberFieldId: string | null,
    recordId: string,
  ): Promise<number | null> => {
    if (numberFieldId === null) return null;
    const next = (
      await r.module((client) =>
        client.query<{ next: string | null }>(
          `SELECT (CASE WHEN count(*)=0 THEN 1 ELSE max(${r.column(lineType, numberFieldId)})+1 END)::text AS next
                   FROM ${fulfillmentTable(r.entity(lineType))}
                  WHERE tenant_id=$1 AND environment_id=$2 AND ${r.link(parentRelationId)}=$3`,
          [r.scope.tenantId, r.scope.environmentId, recordId],
        ),
      )
    ).rows[0]!.next;
    return next === null ? null : Number(next);
  };

  /** The unit as stock: the piece it is and where it stands now; null when it
   * is in no stock, and then nothing leaves any. */
  const standsAt = async (
    r: Run,
    binding: LossReportBinding,
    company: string,
    bookingId: string,
    unitId: string,
  ) => {
    const { stock } = binding;
    if (!stock) return null;
    const { rows } = await r.onClient((client) =>
      client.query<{
        out: {
          itemId: string;
          toLocationId: string;
          trackingNumber?: string;
        } | null;
      }>('SELECT platform.loss_unit_out($1) AS out', [bookingId]),
    );
    const out = rows[0]!.out;
    if (out)
      return {
        itemId: out.itemId,
        placeId: out.toLocationId,
        number: out.trackingNumber ?? null,
      };
    const numberField = storageNumberField(r.catalog, stock.moveOperationId);
    const unit = await r.row(binding.unitEntityId, unitId, [
      r.link(stock.itemRelationId),
      r.link(stock.placeRelationId),
      numberField ? r.column(binding.unitEntityId, numberField) : 'NULL',
    ]);
    const [itemId, placeId, number] = unit.cells;
    if (!itemId || !placeId) return null;
    return { itemId, placeId, number: number ?? null, company };
  };
  /** How many of that piece the stock has there, by the ledger itself. */
  const onHand = async (
    r: Run,
    storage: StorageTargetPayloadV1,
    company: string,
    at: { readonly itemId: string; readonly placeId: string },
  ): Promise<boolean> => {
    const movement = storage.entities.find((e) => e.factStorage);
    const c = movement?.factStorage?.fieldColumns;
    if (!movement || !c || !movement.legalEntity) return false;
    const col = (name: string | undefined) => identifier(name ?? '');
    const { rows } = await r.module((client) =>
      client.query<{ there: boolean }>(
        `SELECT coalesce(sum(m.${col(c.quantityDelta)}),0)>=1 AS there FROM ${fulfillmentTable(movement)} m
          WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.${identifier(movement.legalEntity!.column)}=$3::uuid
            AND m.${col(c.itemId)}::text=$4 AND m.${col(c.locationId)}::text=$5 AND m.archived_at IS NULL`,
        [
          r.scope.tenantId,
          r.scope.environmentId,
          company,
          at.itemId,
          at.placeId,
        ],
      ),
    );
    return rows[0]!.there;
  };

  /** What the invoice says, line by line, as it is issued. */
  const invoiceLines = async (
    r: Run,
    binding: LossReportBinding,
    invoiceId: string,
    priceLineId: string,
    /** The lines of charges, in the order of what they are for. */
    charged: readonly string[],
  ): Promise<readonly LossInvoiceLine[]> => {
    const { invoice } = binding;
    const { rows } = await r.module((client) =>
      client.query<{ id: string; words: string | null; amount: string | null }>(
        `SELECT record_id::text AS id, ${r.column(invoice.lineEntityId, invoice.wordsFieldId)}::text AS words,
                round(${r.column(invoice.lineEntityId, invoice.amountFieldId)},2)::text AS amount
           FROM ${fulfillmentTable(r.entity(invoice.lineEntityId))}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${r.link(invoice.parentRelationId)}=$3 AND archived_at IS NULL
          ORDER BY ${invoice.lineNumberFieldId ? r.column(invoice.lineEntityId, invoice.lineNumberFieldId) : "''"} NULLS LAST, 2, 3, record_id`,
        [r.scope.tenantId, r.scope.environmentId, invoiceId],
      ),
    );
    const kindOf = (id: string) =>
      id === priceLineId ? 'price' : charged.includes(id) ? 'charge' : 'other';
    // What no number orders is read twice in one order all the same.
    return rows
      .map(({ id, words, amount }) => ({
        at: ['charge', 'other', 'price'].indexOf(kindOf(id)),
        nth: charged.indexOf(id),
        line: { words: words ?? '', amount: amount ?? '', kind: kindOf(id) },
      }))
      .sort((a, b) => a.at - b.at || a.nth - b.nth)
      .map(({ line }) => line) as LossInvoiceLine[];
  };

  const laterOf = async (
    view: RequestRuntimeView,
    waiting: readonly StoredWaiting[],
  ): Promise<readonly LaterBooking[]> => {
    const later: LaterBooking[] = [];
    for (const one of waiting)
      later.push({
        bookingId: one.bookingId,
        entityId: one.entityId,
        recordId: one.recordId,
        label: await labelOf(view, one.entityId, one.recordId, one.companyId),
        state: one.state,
        from: one.from,
        to: one.to,
        zone: one.zone,
      });
    return later;
  };

  /** What this person may not use of `operationIds`, by its button, and who of
   * the company may use all of them. */
  const lackedBy = async (
    r: Run,
    company: string,
    roleKey: string | undefined,
    operationIds: readonly (string | null | undefined)[],
  ) => {
    const used = operationIds.flatMap(
      (id) => r.catalog.find((op) => op.operationId === id) ?? [],
    );
    // A stock entry also reads every record its cost comes from.
    const reads = (r.storage.documentStock?.operations ?? [])
      .filter((one) => used.some((op) => op.operationId === one.operationId))
      .flatMap((one) => one.reads.flatMap((read) => read.permissionId ?? []));
    const { rows } = await r.onClient((client) =>
      client.query<{
        told: {
          readonly names: readonly string[];
          readonly lacking: readonly string[];
        };
      }>('SELECT platform.loss_who_may($1,$2,$3) AS told', [
        company,
        [...new Set([...used.map((op) => op.permissionId), ...reads])],
        roleKey ?? null,
      ]),
    );
    const { names, lacking } = rows[0]!.told;
    return {
      names,
      lacking: [
        ...new Set(
          used
            .filter((op) => lacking.includes(op.permissionId))
            .map((op) => `use “${r.buttonOf(op.operationId)}”`),
        ),
        ...(reads.some((one) => lacking.includes(one))
          ? ['see every record the cost of this stock comes from']
          : []),
      ],
    };
  };
  /** Every figure is read before the yes, so a person who may not use one of
   * the steps, the stock's cost with it, reads none and is told whom to ask. */
  const requireRights = async (
    ...ask: Parameters<typeof lackedBy>
  ): Promise<void> => {
    const { names, lacking } = await lackedBy(...ask);
    if (!lacking.length) return;
    refuse(
      `${NOTHING} This needs every right it uses, and you may not ${lacking.join(', nor ')}. ${
        names.length
          ? `${names.join(', ')} can confirm it.`
          : 'Ask the owner of this company: nobody else who signs in here has all of these rights.'
      }`,
    );
  };
  /** What an undo uses, besides ending what the booking's own right covers. */
  const undoUses = ({
    returnOperationId,
    invoice,
    stock,
  }: LossReportBinding) => [
    returnOperationId,
    invoice.voidOperationId,
    stock?.draftBackOperationId,
    stock?.backOperationId,
    stock?.archiveLineOperationId,
  ];

  /** The whole press. `told`: the digest of what the person read. */
  async function press(
    view: RequestRuntimeView,
    ask: LossAsk,
    mode: Mode,
    key: string,
    told?: string,
  ): Promise<
    { readonly figures: LossFigures; readonly digest: string } & {
      readonly lossId: string;
      readonly invoiceId: string;
    }
  > {
    const binding = bindingOf(view, ask.entityId, ask.slotId);
    const { storage } = await options.release(view.release.releaseId);
    const r = run(view, storage, mode, key);
    const { invoice, stock } = binding;
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(ask.lostOn))
      return refuse('Enter the day the unit was lost.');
    return r.whole(async () => {
      // 1. What is out now, and every lock in the one order of the engines:
      // the stock keys, the drafts, the records.
      const hire = await r.row(ask.entityId, ask.recordId, [
        identifier(r.entity(ask.entityId).legalEntity!.column),
        r.link(binding.customerRelationId),
      ]);
      const [company, customerId] = hire.cells;
      if (!company || !customerId)
        return refuse('This record has no customer to bill. Choose one first.');
      await requireRights(r, company, binding.roleKey, [
        binding.returnOperationId,
        binding.generateOperationId,
        invoice.createOperationId,
        invoice.createLineOperationId,
        invoice.updateOperationId,
        invoice.issueOperationId,
        stock?.createLineOperationId,
        stock?.takeOperationId,
        stock?.issueOperationId,
      ]);
      const live = await liveBooking(r, view, binding, ask.recordId, company);
      const stands = await standsAt(
        r,
        binding,
        company,
        live.bookingId,
        live.unitId,
      );
      if (stands)
        await r.onClient((client) =>
          acquireStockIdentityLocks(client, [
            {
              ...r.scope,
              legalEntityId: company,
              itemId: stands.itemId,
              locationId: stands.placeId,
            },
          ]),
        );
      const before = await chargesOf(r, view, binding, company, ask.recordId);
      const drafts = [
        ...new Set(
          before.filter((l) => !l.issued).map((line) => line.documentId),
        ),
      ];
      await r.onClient(async (client) => {
        const sources = await lockDrafts(
          client,
          storage,
          r.scope,
          invoice.entityId,
          drafts,
        );
        const items = `${binding.entityId.split(':')[0]!}:entity.item`;
        await withModuleRuntimeRole(client, () =>
          lockStepRecords(
            client,
            storage,
            r.scope,
            [
              { entityId: ask.entityId, recordId: ask.recordId },
              { entityId: binding.unitEntityId, recordId: live.unitId },
            ],
            [
              ...sources.filter((one) => one.entityId !== items),
              ...(stands
                ? [
                    {
                      entityId: storage.relations.find(
                        (rel) => rel.relationId === stock!.placeRelationId,
                      )!.targetEntityId,
                      recordId: stands.placeId,
                    },
                  ]
                : []),
              {
                entityId: storage.relations.find(
                  (rel) => rel.relationId === binding.customerRelationId,
                )!.targetEntityId,
                recordId: customerId,
              },
            ],
          ),
        );
      });
      // 2. The report stands before anything ends, so the booking engine takes
      // its instant and the pairing check knows its event.
      const begun = (
        await r.onClient((client) =>
          client.query<{
            begun: {
              lossId: string;
              unitId: string;
              endedAt: string;
              zone: string;
            };
          }>('SELECT platform.loss_begin($1,$2,$3,$4,$5,$6,$7) AS begun', [
            view.release.releaseId,
            key,
            ask.entityId,
            ask.slotId,
            live.bookingId,
            live.revision,
            ask.lostOn,
          ]),
        )
      ).rows[0]!.begun;
      const now = await standsAt(
        r,
        binding,
        company,
        live.bookingId,
        live.unitId,
      );
      if (JSON.stringify(now) !== JSON.stringify(stands))
        return refuse(CHANGED);
      const day = await r.companyDay(company);

      // The price is the unit's own; 0.00 is one, an empty one is not.
      const unit = await r.row(binding.unitEntityId, live.unitId, [
        `round(${r.column(binding.unitEntityId, binding.priceFieldId)},2)`,
        binding.priceCurrencyFieldId
          ? r.column(binding.unitEntityId, binding.priceCurrencyFieldId)
          : 'NULL',
      ]);
      const unitLabel =
        (await labelOf(view, binding.unitEntityId, live.unitId, company)) ??
        binding.roleLabel;
      const priceName = fieldLabel(view, binding.priceFieldId);
      const price =
        unit.cells[0] ??
        refuse(
          `“${priceName}” is empty on ${unitLabel}, so the customer cannot be billed for it. Fill it in on that record, then report the loss again.`,
        );
      if (price.startsWith('-'))
        return refuse(
          `“${priceName}” on ${unitLabel} is below zero. Correct it, then report the loss again.`,
        );
      if (binding.priceCurrencyFieldId && unit.cells[1] !== binding.currency)
        return refuse(
          `“${priceName}” on ${unitLabel} is in ${unit.cells[1] ?? 'no currency'}, and this record is billed in ${binding.currency}.`,
        );

      // 3. The booking ends, by its own Return.
      const returned = stepRequestKey(key, 'return');
      const command = buildBookingCommand(
        {
          bookingId: live.bookingId,
          bookingRevision: live.revision,
          effectiveAt: begun.endedAt,
          reason: `Reported lost on ${ask.lostOn}`,
        },
        ask.recordId,
        hire.revision,
      );
      const actor = await r.actorFor(
        binding.returnOperationId,
        returned,
        command,
      );
      const ended = (
        await r.onClient((client) =>
          client.query<{ result: { refused?: string } }>(
            'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
            [
              view.release.releaseId,
              view.pointer.fence,
              binding.returnOperationId,
              returned,
              command,
              actor,
            ],
          ),
        )
      ).rows[0]!.result;
      if (ended.refused) throw bookingRefused(ended.refused, 'Return');

      // 4. The rent still owed until then, on one draft.
      let failed: unknown;
      const generated = await pressedOnList({ again: true }, () =>
        r
          .step('rent', binding.generateOperationId, (own, stepKey) =>
            r.invoke(
              own,
              binding.generateOperationId,
              { recordId: ask.recordId, expectedRevision: hire.revision },
              stepKey,
            ),
          )
          .catch((error: unknown) => {
            failed = error;
            throw error;
          }),
      );
      if ('refused' in generated) {
        const why = billingRefusalWords(
          failed instanceof LossStepRefusal ? failed.cause : failed,
        );
        if (why) return refuse(`The rent cannot be billed now: ${why}`);
        throw failed;
      }
      const charges = await chargesOf(r, view, binding, company, ask.recordId);
      const onDrafts = [
        ...new Set(charges.filter((l) => !l.issued).map((l) => l.documentId)),
      ];
      let invoiceId = onDrafts[0];
      if (invoiceId === undefined) {
        invoiceId = randomUUID();
        await r.step('invoice', invoice.createOperationId, (own, stepKey) =>
          r.invoke(
            own,
            invoice.createOperationId,
            {
              recordId: invoiceId!,
              legalEntityId: company,
              values: {
                [invoice.currencyFieldId]: binding.currency,
                ...(invoice.nameFieldId && {
                  [invoice.nameFieldId]: `Lost: ${unitLabel}`.slice(0, 200),
                }),
              },
              relations: { [invoice.customerRelationId]: customerId },
            },
            stepKey,
          ),
        );
      }

      // 5. The replacement price on a line of its own, and today's date.
      const priceLineId = randomUUID();
      const cells = await rentCells(r, view, binding, ask.recordId);
      const number = await nextNumber(
        r,
        invoice.lineEntityId,
        invoice.parentRelationId,
        invoice.lineNumberFieldId,
        invoiceId,
      );
      await r.step('price', invoice.createLineOperationId, (own, stepKey) =>
        r.invoke(
          own,
          invoice.createLineOperationId,
          {
            recordId: priceLineId,
            legalEntityId: company,
            values: {
              [invoice.amountFieldId]: price.replace(/\.?0+$/u, '') || '0',
              [invoice.wordsFieldId]:
                `${priceName}: ${unitLabel}, lost on ${ask.lostOn}`.slice(
                  0,
                  200,
                ),
              ...(invoice.lineNumberFieldId &&
                number !== null && {
                  [invoice.lineNumberFieldId]: String(number),
                }),
              ...cells,
            },
            relations: { [invoice.parentRelationId]: invoiceId! },
          },
          stepKey,
        ),
      );
      const header = await r.row(invoice.entityId, invoiceId, [
        r.column(invoice.entityId, invoice.dateFieldId),
      ]);
      if (header.cells[0] !== day)
        await r.step('date', invoice.updateOperationId, (own, stepKey) =>
          r.invoke(
            own,
            invoice.updateOperationId,
            {
              recordId: invoiceId!,
              expectedRevision: header.revision,
              patch: { [invoice.dateFieldId]: day },
            },
            stepKey,
          ),
        );

      // 6. The unit leaves stock from where it stands, on a line of the record.
      const leaves =
        stock && stands && (await onHand(r, storage, company, stands))
          ? { ...stands, stock }
          : null;
      let slip: { lineId: string; slipId: string } | null = null;
      if (leaves)
        slip = await takeOut(
          r,
          view,
          key,
          storage,
          ask,
          company,
          unitLabel,
          leaves,
        );

      // 7. Every lock of both journal entries, then the two entries.
      const issue = r.catalog.find(
        (op) => op.operationId === invoice.issueOperationId,
      );
      const issued =
        issue && 'openItem' in issue && isOpenItemIssue(issue.openItem)
          ? issue.openItem.item
          : refuse(CHANGED);
      if (leaves)
        await r.onClient((client) =>
          planJournalEntries(client, view.release.releaseId, {
            slips: 1,
            series: [issued.number.sequenceId],
            companyId: company,
            items: [leaves.itemId],
          }),
        );
      const taken =
        slip && leaves
          ? await r.post(
              'slip',
              leaves.stock.issueOperationId,
              slip.slipId,
              company,
            )
          : null;
      const review = await r.post(
        'issue',
        invoice.issueOperationId,
        invoiceId,
        company,
      );

      // 8. What it made, compared with what was read.
      await r.onClient(async (client) => {
        await client.query('SELECT platform.loss_made($1,$2,$3,$4,$5)', [
          begun.lossId,
          invoice.entityId,
          invoiceId,
          slip?.lineId ?? null,
          slip?.slipId ?? null,
        ]);
      });
      const standing = await r.onClient((client) =>
        toldOf(client, binding.unitEntityId, live.unitId),
      );
      const total = await r.row(invoice.entityId, invoiceId, [
        `round(${r.column(invoice.entityId, issued.totalFieldId)},2)`,
      ]);
      const { over, under, minimumLeft } = await chargeNow(
        r,
        view,
        ask,
        company,
      );
      // Time after the loss, or a least amount billed whole with an earlier
      // period: whatever stands above the rent until the loss is named.
      const past = charges.filter(
        (l) =>
          l.issued &&
          (under.includes(l.planId) ||
            Date.parse(l.periodEnd) > Date.parse(begun.endedAt)),
      );
      const figures: LossFigures = {
        lostOn: ask.lostOn,
        day,
        company,
        unit: unitLabel,
        unitId: live.unitId,
        record:
          (await labelOf(view, ask.entityId, ask.recordId, company)) ?? UNSEEN,
        customer:
          (await labelOf(
            view,
            storage.relations.find(
              (rel) => rel.relationId === binding.customerRelationId,
            )!.targetEntityId,
            customerId,
            company,
          )) ?? UNSEEN,
        currency: binding.currency,
        price,
        until: { at: begun.endedAt, zone: begun.zone },
        lines: await invoiceLines(
          r,
          binding,
          invoiceId,
          priceLineId,
          [...charges]
            .sort((a, b) =>
              `${a.periodStart} ${a.planId} ${a.componentId} ${a.occurrence} ${a.suppliedAt}` <
              `${b.periodStart} ${b.planId} ${b.componentId} ${b.occurrence} ${b.suppliedAt}`
                ? -1
                : 1,
            )
            .map((l) => l.lineId),
        ),
        total: total.cells[0] ?? '',
        issue: shown(review),
        stock:
          taken && leaves
            ? {
                ...shown(taken),
                item:
                  (await labelOf(
                    view,
                    storage.relations.find(
                      (rel) => rel.relationId === leaves.stock.itemRelationId,
                    )!.targetEntityId,
                    leaves.itemId,
                    company,
                  )) ?? UNSEEN,
                place:
                  (await labelOf(
                    view,
                    storage.relations.find(
                      (rel) => rel.relationId === leaves.stock.placeRelationId,
                    )!.targetEntityId,
                    leaves.placeId,
                    company,
                  )) ?? UNSEEN,
              }
            : null,
        later: await laterOf(view, standing.waiting),
        minimumLeft,
        noRent: !charges.length,
        tooMuch:
          over && past.length ? await billedPast(r, binding, over, past) : null,
        otherDrafts: onDrafts.length > 1 ? onDrafts.length - 1 : 0,
        undoNeeds: (
          await lackedBy(r, company, binding.roleKey, undoUses(binding))
        ).lacking,
      };
      const digest = canonicalizeAndHash({
        ...figures,
        until: null,
        // Its words count the minutes too.
        lines: figures.lines.map((line) =>
          line.kind === 'charge' ? { ...line, words: '' } : line,
        ),
      } as unknown as Parameters<typeof canonicalizeAndHash>[0]).contentHash;
      if (told !== undefined && told !== digest) return refuse(CHANGED);
      return { figures, digest, lossId: begun.lossId, invoiceId };
    });
  }

  /** The unit of the role that is out now, and its booking. */
  async function liveBooking(
    r: Run,
    view: RequestRuntimeView,
    binding: LossReportBinding,
    recordId: string,
    company: string,
  ) {
    const state = (
      await r.onClient((client) =>
        client.query<{
          state: {
            ownerCompany: string | null;
            live: {
              bookingId: string;
              revision: number;
              state: string;
              resourceId: string;
            } | null;
          };
        }>(
          'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
          [view.release.releaseId, binding.returnOperationId, recordId],
        ),
      )
    ).rows[0]!.state;
    if (!state.live || state.live.state !== 'inUse')
      return refuse(LOSS_WORDS['loss.notOut']!(''));
    if (state.ownerCompany !== company) return refuse(CHANGED);
    return {
      bookingId: state.live.bookingId,
      revision: state.live.revision,
      unitId: state.live.resourceId,
    };
  }

  /** A line on the record for the lost unit, and the slip of that line alone. */
  async function takeOut(
    r: Run,
    view: RequestRuntimeView,
    key: string,
    storage: StorageTargetPayloadV1,
    ask: LossAsk,
    company: string,
    unitLabel: string,
    leaves: {
      readonly itemId: string;
      readonly placeId: string;
      readonly number: string | null;
      readonly stock: NonNullable<LossReportBinding['stock']>;
    },
  ): Promise<{ readonly lineId: string; readonly slipId: string }> {
    const { stock } = leaves;
    const lineId = randomUUID();
    const number = await nextNumber(
      r,
      stock.lineEntityId,
      stock.parentRelationId,
      stock.lineNumberFieldId,
      ask.recordId,
    );
    const itemType = storage.relations.find(
      (rel) => rel.relationId === stock.itemRelationId,
    )!.targetEntityId;
    const baseUnit = r
      .entity(itemType)
      .columns.find((c) =>
        c.canonicalFieldId?.endsWith(':field.item_base_unit'),
      );
    const tracking = itemTrackingMode(storage);
    const item = await r.row(itemType, leaves.itemId, [
      baseUnit ? identifier(baseUnit.physicalName) : 'NULL',
      tracking ? tracking.column : 'NULL',
    ]);
    const tracked = tracking ? tracking.modeOf(item.cells[1] ?? null) : 'none';
    if (tracked !== 'none' && !leaves.number)
      return refuse(
        `${unitLabel} is followed by its number in stock, and it has none. Fill in its number, then report the loss again.`,
      );
    await r.step('line', stock.createLineOperationId, (own, stepKey) =>
      withLossLine(
        { relationId: stock.parentRelationId, parentId: ask.recordId },
        () =>
          r.invoke(
            own,
            stock.createLineOperationId,
            {
              recordId: lineId,
              legalEntityId: company,
              values: {
                [stock.quantityFieldId]: '1',
                ...(stock.unitFieldId && {
                  [stock.unitFieldId]: item.cells[0] ?? '',
                }),
                ...(stock.lineNumberFieldId &&
                  number !== null && {
                    [stock.lineNumberFieldId]: String(number),
                  }),
                ...Object.fromEntries(
                  stock.textFieldIds.map((id) => [
                    id,
                    `Lost: ${unitLabel}`.slice(0, 200),
                  ]),
                ),
              },
              relations: {
                [stock.parentRelationId]: ask.recordId,
                [stock.lineItemRelationId]: leaves.itemId,
                [stock.linePlaceRelationId]: leaves.placeId,
              },
            },
            stepKey,
          ),
      ),
    );
    await r.step('take', stock.takeOperationId, async (own, stepKey) => {
      await r.invoke(
        own,
        stock.takeOperationId,
        {
          recordId: ask.recordId,
          quantities: [
            {
              lineId,
              quantity: '1',
              ...(tracked !== 'none' && { trackingNumber: leaves.number! }),
            },
          ],
        },
        stepKey,
      );
    });
    return { lineId, slipId: await madeBy(r, view, key, 'take') };
  }

  /** The record an operation's own receipt names. */
  const madeBy = async (
    r: Run,
    view: RequestRuntimeView,
    key: string,
    name: string,
  ): Promise<string> =>
    (
      await r.onClient((client) =>
        client.query<{ made: string | null }>(
          `SELECT coalesce(mutation_result->>'slipId',mutation_result->>'documentId',mutation_result->>'recordId') AS made
             FROM platform.semantic_operation_receipts WHERE (tenant_id,environment_id,principal_id,idempotency_key)=($1,$2,$3,$4)`,
          [
            view.tenantId,
            view.environmentId,
            view.principalId,
            stepRequestKey(key, name),
          ],
        ),
      )
    ).rows[0]?.made ?? refuse(CHANGED);

  /** What the engine says of this record's charge now: what is billed too much,
   * in its own words, and what a minimum would have added; null where nothing. */
  async function chargeNow(
    r: Run,
    view: RequestRuntimeView,
    ask: LossAsk,
    company: string,
  ): Promise<{
    readonly over: readonly string[] | null;
    /** The price rules that billed more than the rent until the loss. */
    readonly under: readonly string[];
    readonly minimumLeft: string | null;
  }> {
    const none = { over: null, under: [], minimumLeft: null };
    const quoteQueryId = options.charges.quoteFor(view, ask.entityId);
    if (!quoteQueryId) return none;
    const { revision } = await r.row(ask.entityId, ask.recordId, ['NULL']);
    const answer = await readsInsideHost(pool, r.context, () =>
      options.charges.readInside(view, {
        quoteQueryId,
        records: [{ recordId: ask.recordId, revision }],
        company,
      }),
    );
    if (answer.status !== 'read')
      return refuse(
        'You may not see the prices and invoices of this record, and every figure is read before the yes. Ask somebody who may see them to report this loss.',
      );
    const cell = answer.cells[ask.recordId];
    if (cell?.status !== 'charge') return none;
    // Where the amount cannot be worked out, the engine says why instead.
    const over = [...(cell.overBilled ?? []), ...(cell.byHand ?? [])];
    return {
      over: over.length ? over : null,
      under: cell.billedPastLoss ?? [],
      minimumLeft: cell.minimumLeft ?? null,
    };
  }

  /** The invoices that bill time after the loss, beside that amount. */
  async function billedPast(
    r: Run,
    binding: LossReportBinding,
    words: readonly string[],
    past: Awaited<ReturnType<typeof chargesOf>>,
  ): Promise<LossFigures['tooMuch']> {
    const { invoice } = binding;
    const issue = r.catalog.find(
      (op) => op.operationId === invoice.issueOperationId,
    );
    const numberFieldId =
      issue && 'openItem' in issue && isOpenItemIssue(issue.openItem)
        ? issue.openItem.item.numberFieldId
        : refuse(CHANGED);
    const { rows } = await r.module((client) =>
      client.query<{ number: string }>(
        `SELECT ${r.column(invoice.entityId, numberFieldId)}::text AS number FROM ${fulfillmentTable(r.entity(invoice.entityId))}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[]) ORDER BY 1`,
        [
          r.scope.tenantId,
          r.scope.environmentId,
          [...new Set(past.map((l) => l.documentId))],
        ],
      ),
    );
    return { invoices: rows.map(({ number }) => number), words };
  }

  /** The press that takes a report back. */
  async function takeBack(
    view: RequestRuntimeView,
    ask: UndoAsk,
    mode: Mode,
    key: string,
    told?: string,
  ): Promise<
    { readonly figures: UndoFigures; readonly digest: string } & {
      readonly report: StoredReport;
    }
  > {
    const { storage } = await options.release(view.release.releaseId);
    const r = run(view, storage, mode, key);
    return r.whole(async () => {
      const report =
        (
          await r.onClient((client) =>
            toldOf(client, ask.entityId, ask.recordId),
          )
        ).reports.find((one) => one.loss_id === ask.lossId) ??
        refuse(LOSS_WORDS['loss.unavailable']!(''));
      if (report.undone_at) return refuse(LOSS_WORDS['loss.undone']!(''));
      const binding = bindingOf(view, report.owner_entity_id, report.slot_id);
      const { invoice, stock } = binding;
      const company = report.company_id;
      await requireRights(r, company, binding.roleKey, undoUses(binding));
      const header = await r.row(invoice.entityId, report.invoice_id, [
        r.link(invoice.customerRelationId),
        ...(['numberFieldId', 'totalFieldId'] as const).map((name) =>
          r.column(invoice.entityId, issuedItem(r, invoice)[name]),
        ),
      ]);
      const [customerId, invoiceNumber, total] = header.cells;
      if (stock && report.slip_id) {
        const at = await slipPlace(r, storage, stock, report);
        await r.onClient((client) =>
          acquireStockIdentityLocks(client, [
            {
              ...r.scope,
              legalEntityId: company,
              itemId: at.itemId,
              locationId: at.placeId,
            },
          ]),
        );
      }
      await r.onClient((client) =>
        client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
          counterpartyLockText(r.scope, company, customerId!),
        ]),
      );
      await r.onClient((client) =>
        withModuleRuntimeRole(client, () =>
          lockStepRecords(client, storage, r.scope, [
            {
              entityId: report.owner_entity_id,
              recordId: report.owner_record_id,
            },
            {
              entityId: report.unit_entity_id,
              recordId: report.unit_record_id,
            },
            { entityId: invoice.entityId, recordId: report.invoice_id },
            ...(stock && report.slip_id
              ? [{ entityId: stock.slipEntityId, recordId: report.slip_id }]
              : []),
          ]),
        ),
      );
      await refuseCredited(r, view, storage, binding, report, invoiceNumber!);

      // The put-back is drafted before the plan, which covers both undos.
      let backId: string | null = null;
      if (stock && report.slip_id) {
        await r.step(
          'put-back',
          stock.draftBackOperationId,
          async (own, stepKey) => {
            await r.invoke(
              own,
              stock.draftBackOperationId,
              { recordId: report.slip_id! },
              stepKey,
            );
          },
        );
        backId = await madeBy(r, view, key, 'put-back');
      }
      if (report.stock_transaction_id)
        await r.onClient((client) =>
          planJournalMirrors(client, r.scope, view.release.releaseId, {
            companyId: company,
            invoices: [report.invoice_id],
            slips: [report.stock_transaction_id!],
          }),
        );
      // A charge cannot leave its billed stages while its invoice is issued.
      const standing = await r.row(invoice.entityId, report.invoice_id, [
        'NULL',
      ]);
      await r.step('void', invoice.voidOperationId, (own, stepKey) =>
        r.invoke(
          own,
          invoice.voidOperationId,
          {
            recordId: report.invoice_id,
            expectedRevision: standing.revision,
            arguments: {},
          },
          stepKey,
        ),
      );
      const back =
        backId && stock
          ? await r.post('back', stock.backOperationId, backId, company)
          : null;

      const reopened = stepRequestKey(key, 'reopen');
      const command = {
        lossId: report.loss_id,
        bookingId: report.booking_id,
        recordId: report.owner_record_id,
        reason: 'The loss report was undone',
      };
      const actor = await r.actorFor(
        binding.returnOperationId,
        reopened,
        command,
      );
      const opened = (
        await r.onClient((client) =>
          client.query<{ result: { refused?: string } }>(
            'SELECT platform.loss_reopen($1,$2,$3,$4,$5,$6) AS result',
            [
              view.release.releaseId,
              view.pointer.fence,
              report.loss_id,
              reopened,
              command,
              actor,
            ],
          ),
        )
      ).rows[0]!.result;
      if (opened.refused) throw bookingRefused(opened.refused, 'Return');
      // The line of the lost unit owes nothing any more.
      if (stock && report.line_id) {
        const line = await r.row(stock.lineEntityId, report.line_id, ['NULL']);
        await r.step('line-off', stock.archiveLineOperationId, (own, stepKey) =>
          withLossLine(
            {
              relationId: stock.parentRelationId,
              parentId: report.owner_record_id,
            },
            () =>
              r.invoke(
                own,
                stock.archiveLineOperationId,
                {
                  recordId: report.line_id!,
                  expectedRevision: line.revision,
                },
                stepKey,
              ),
          ),
        );
      }
      const at =
        stock && report.slip_id
          ? await slipPlace(r, storage, stock, report)
          : null;
      const figures: UndoFigures = {
        lostOn: report.lost_on,
        day: await r.companyDay(company),
        unit:
          (await labelOf(
            view,
            report.unit_entity_id,
            report.unit_record_id,
            company,
          )) ?? binding.roleLabel,
        record:
          (await labelOf(
            view,
            report.owner_entity_id,
            report.owner_record_id,
            company,
          )) ?? UNSEEN,
        invoice: invoiceNumber ?? '',
        total: decimal(cents(total ?? '0')),
        currency: binding.currency,
        stock:
          back && at && stock
            ? {
                ...shown(back),
                item:
                  (await labelOf(
                    view,
                    storage.relations.find(
                      (rel) => rel.relationId === stock.itemRelationId,
                    )!.targetEntityId,
                    at.itemId,
                    company,
                  )) ?? UNSEEN,
                place:
                  (await labelOf(
                    view,
                    storage.relations.find(
                      (rel) => rel.relationId === stock.placeRelationId,
                    )!.targetEntityId,
                    at.placeId,
                    company,
                  )) ?? UNSEEN,
              }
            : null,
      };
      const digest = canonicalizeAndHash(
        figures as unknown as Parameters<typeof canonicalizeAndHash>[0],
      ).contentHash;
      if (told !== undefined && told !== digest) return refuse(CHANGED);
      return { figures, digest, report };
    });
  }

  const issuedItem = (r: Run, invoice: LossReportBinding['invoice']) => {
    const issue = r.catalog.find(
      (op) => op.operationId === invoice.issueOperationId,
    );
    return issue && 'openItem' in issue && isOpenItemIssue(issue.openItem)
      ? issue.openItem.item
      : refuse(CHANGED);
  };
  /** The item and place on the line the unit left stock by. */
  const slipPlace = async (
    r: Run,
    _storage: StorageTargetPayloadV1,
    stock: NonNullable<LossReportBinding['stock']>,
    report: StoredReport,
  ) => {
    const { rows } = await r.module((client) =>
      client.query<{ item: string; place: string }>(
        `SELECT ${r.link(stock.lineItemRelationId)}::text AS item, ${r.link(stock.linePlaceRelationId)}::text AS place
           FROM ${fulfillmentTable(r.entity(stock.lineEntityId))} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
        [r.scope.tenantId, r.scope.environmentId, report.line_id],
      ),
    );
    const at = rows[0] ?? refuse(CHANGED);
    return { itemId: at.item, placeId: at.place };
  };

  /** A credit given since for this record's charges was given because the unit
   * was lost: undone beside it, that time would be owed and nobody bill it. */
  async function refuseCredited(
    r: Run,
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    binding: LossReportBinding,
    report: StoredReport,
    number: string,
  ): Promise<void> {
    /** Its number, for a person who may read that record. */
    const nameOf = async (
      entityId: string,
      recordId: string,
      own: string | null,
    ): Promise<string> =>
      (await labelOf(view, entityId, recordId, report.company_id)) === null
        ? 'a payment or credit you may not see'
        : (own ?? 'a payment or credit');
    const charges = (
      await chargesOf(
        r,
        view,
        binding,
        report.company_id,
        report.owner_record_id,
      )
    ).filter((line) => line.issued);
    const reads = {
      storage,
      operations: (
        view.projections.operation.payload as { operations: unknown }
      ).operations,
      scope: { ...r.scope, company: report.company_id },
    };
    const own = await r.module((client) =>
      client.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${fulfillmentTable(r.entity(binding.invoice.lineEntityId))}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${r.link(binding.invoice.parentRelationId)}=$3`,
        [r.scope.tenantId, r.scope.environmentId, report.invoice_id],
      ),
    );
    const lines = [
      ...new Set([
        ...charges.map(({ lineId }) => lineId),
        ...own.rows.map(({ id }) => id),
      ]),
    ];
    const credits = await r.onClient((client) =>
      creditLinesOn(client, reads, binding.invoice.entityId, lines),
    );
    const since = credits.length
      ? (
          await r.onClient((client) =>
            client.query<{ id: string }>(
              `SELECT DISTINCT d.record_id AS id FROM platform.trust_business_change_documents d
                WHERE (d.tenant_id,d.environment_id)=($1,$2) AND d.record_id=ANY($3::text[]) AND d.recorded_at>$4::timestamptz
                  AND d.invocation_outcome='SUCCEEDED'`,
              [
                r.scope.tenantId,
                r.scope.environmentId,
                [...new Set(credits.map((one) => one.recordId))],
                report.pressed_at,
              ],
            ),
          )
        ).rows.map(({ id }) => id)
      : [];
    const given = credits.filter((one) => since.includes(one.recordId));
    if (given.length) {
      const named = [
        ...new Set(
          await inOrder(given, (one) =>
            nameOf(one.entityId, one.recordId, one.number),
          ),
        ),
      ].join(', ');
      const ownLines = new Set(own.rows.map(({ id }) => id));
      const sum = decimal(given.reduce((all, one) => all + one.cents, 0n));
      if (given.every((one) => ownLines.has(one.lineId)))
        return refuse(
          `This cannot be undone: ${named} credits ${binding.currency} ${sum} of ${number}. Void ${named} first, then undo the report.`,
        );
      return refuse(
        `This cannot be undone: ${named} credits ${binding.currency} ${sum} of this record since the loss was reported. After an undo that time would be owed again and nobody would bill it. Void ${named} first, then undo the report.`,
      );
    }
    // Every payment, or credit that names no line, that is used on it.
    const used = new Map(
      r.catalog.flatMap((op) => {
        const part = 'openItem' in op ? op.openItem : undefined;
        return part?.bindingVersion === 'openItem.apply/v1' &&
          part.target.entityId === binding.invoice.entityId
          ? [[part.application.entityId, part] as const]
          : [];
      }),
    );
    const names: string[] = [];
    for (const { source, application } of used.values()) {
      const { rows } = await r.module((client) =>
        client.query<{ id: string; number: string | null; amount: string }>(
          `SELECT s.record_id::text AS id, s.${r.column(source.entityId, source.numberFieldId)}::text AS number,
                  round(sum(a.${r.column(application.entityId, application.amountFieldId)}),2)::text AS amount
             FROM ${fulfillmentTable(r.entity(application.entityId))} a JOIN ${fulfillmentTable(r.entity(source.entityId))} s
               ON (s.tenant_id,s.environment_id,s.record_id)=(a.tenant_id,a.environment_id,a.${r.link(application.sourceRelationId)})
            WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.${r.link(application.targetRelationId)}=$3 AND a.archived_at IS NULL
            GROUP BY 1,2 ORDER BY 2,1`,
          [r.scope.tenantId, r.scope.environmentId, report.invoice_id],
        ),
      );
      for (const { id, number: own, amount } of rows)
        names.push(
          `${await nameOf(source.entityId, id, own)} (${binding.currency} ${amount})`,
        );
    }
    if (names.length)
      return refuse(
        `This cannot be undone: ${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} used on ${number}. Take ${names.length === 1 ? 'it' : 'them'} off that invoice first: open it, “Show applied amounts”, Release. Then undo the report.`,
      );
  }

  /** The figures only: the engine's sentence beside them names the moment. */
  const shown = ({ columns, rows }: OperationReview) => ({
    columns,
    rows,
  });
  const fieldLabel = (view: RequestRuntimeView, fieldId: string): string => {
    const { fields } = view.projections.surface.payload as {
      readonly fields?: readonly {
        readonly fieldId: string;
        readonly label?: string;
      }[];
    };
    return (
      fields?.find((field) => field.fieldId === fieldId)?.label ??
      sentence(fieldId.split('.').at(-1)!)
    );
  };

  const askOf = (ask: LossAsk | UndoAsk, digest: string) =>
    ({
      recordId: ask.recordId,
      lossReport: { ...ask, digest },
    }) as unknown as ImmutableJsonValue;
  /** The person's yes covers this very ask and every figure read. */
  const tokenFor = async (
    view: RequestRuntimeView,
    operationId: string,
    ask: LossAsk | UndoAsk,
    digest: string,
  ) =>
    mediation.renderConfirmationGrant(
      view as never,
      mediation.issueConfirmationGrant(
        view as never,
        operationId,
        askOf(ask, digest),
      ),
    );
  const checkToken = async (
    view: RequestRuntimeView,
    operationId: string,
    ask: LossAsk | UndoAsk,
    given: { readonly digest: string; readonly token: string },
  ) => {
    await mediation.resolveConfirmationGrant(view as never, given.token);
    const definition = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((op) => op.operationId === operationId);
    if (!definition) return refuse(CHANGED);
    mediation.assertConfirmationGrant(
      view as never,
      definition,
      askOf(ask, given.digest),
      given.token,
    );
  };
  const returnOf = async (view: RequestRuntimeView, ask: UndoAsk) => {
    const report = (
      await read(view, (client) => toldOf(client, ask.entityId, ask.recordId))
    ).reports.find((one) => one.loss_id === ask.lossId);
    if (!report) return refuse(LOSS_WORDS['loss.unavailable']!(''));
    return bindingOf(view, report.owner_entity_id, report.slot_id)
      .returnOperationId;
  };

  return Object.freeze({
    /** Whether anything here may concern this record type. */
    offered: (view: RequestRuntimeView, entityId: string): boolean =>
      boundOf(view, entityId).length > 0,

    async preview(
      view: RequestRuntimeView,
      ask: LossAsk,
    ): Promise<Reviewed<LossFigures>> {
      try {
        const { figures, digest } = await press(
          view,
          ask,
          'rehearsal',
          randomUUID(),
        );
        return {
          kind: 'preview',
          figures,
          confirmation: {
            digest,
            token: await tokenFor(
              view,
              bindingOf(view, ask.entityId, ask.slotId).returnOperationId,
              ask,
              digest,
            ),
          },
        };
      } catch (error) {
        return refusedBy(error);
      }
    },

    async confirm(
      view: RequestRuntimeView,
      ask: LossAsk,
      given: {
        readonly digest: string;
        readonly token: string;
        readonly requestKey: string;
      },
    ): Promise<Pressed> {
      const done = async () => {
        const report = (
          await read(view, (client) =>
            toldOf(client, ask.entityId, ask.recordId),
          )
        ).reports.find((one) => one.request_key === given.requestKey);
        return report
          ? {
              kind: 'done' as const,
              lossId: report.loss_id,
              invoiceId: report.invoice_id,
              invoice: await invoiceLabel(view, report),
            }
          : null;
      };
      try {
        const before = await done();
        if (before) return before;
        await checkToken(
          view,
          bindingOf(view, ask.entityId, ask.slotId).returnOperationId,
          ask,
          given,
        );
        await press(view, ask, 'commit', given.requestKey, given.digest);
        return (await done())!;
      } catch (error) {
        // The very press may have been done by its twin meanwhile.
        return (await done().catch(() => null)) ?? refusedBy(error);
      }
    },

    async previewUndo(
      view: RequestRuntimeView,
      ask: UndoAsk,
    ): Promise<Reviewed<UndoFigures>> {
      try {
        const { figures, digest } = await takeBack(
          view,
          ask,
          'rehearsal',
          randomUUID(),
        );
        return {
          kind: 'preview',
          figures,
          confirmation: {
            digest,
            token: await tokenFor(view, await returnOf(view, ask), ask, digest),
          },
        };
      } catch (error) {
        return undoRefused(error);
      }
    },

    async confirmUndo(
      view: RequestRuntimeView,
      ask: UndoAsk,
      given: {
        readonly digest: string;
        readonly token: string;
        readonly requestKey: string;
      },
    ): Promise<Pressed> {
      const reopened = stepRequestKey(given.requestKey, 'reopen');
      const done = async () => {
        const report = (
          await read(view, (client) =>
            toldOf(client, ask.entityId, ask.recordId),
          )
        ).reports.find(
          (one) => one.loss_id === ask.lossId && one.undo_key === reopened,
        );
        return report
          ? {
              kind: 'done' as const,
              lossId: report.loss_id,
              invoiceId: report.invoice_id,
              invoice: await invoiceLabel(view, report),
            }
          : null;
      };
      try {
        const before = await done();
        if (before) return before;
        await checkToken(view, await returnOf(view, ask), ask, given);
        await takeBack(view, ask, 'commit', given.requestKey, given.digest);
        return (await done())!;
      } catch (error) {
        return (await done().catch(() => null)) ?? undoRefused(error);
      }
    },

    /** What the page of one record says of losses; null when nothing does. */
    async notices(
      view: RequestRuntimeView,
      entityId: string,
      recordId: string,
    ): Promise<LossNotices | null> {
      const bound = boundOf(view, entityId);
      const { reports, waiting } = await read(view, (client) =>
        toldOf(client, entityId, recordId),
      );
      const offers = [];
      for (const { report, ...rest } of bound)
        if ('missing' in rest && rest.missing)
          offers.push({ slotId: report.slotId, missing: rest.missing });
        else if (await isOut(view, rest.binding!, recordId))
          offers.push({ slotId: report.slotId, missing: [] });
      if (!reports.length && !waiting.length && !offers.length) return null;
      const label = (of: string, id: string, company: string) =>
        labelOf(view, of, id, company);
      return {
        offers,
        reports: await inOrder(reports, async (one) => ({
          lossId: one.loss_id,
          lostOn: one.lost_on,
          undone: one.undone_at !== null,
          as:
            one.unit_entity_id === entityId && one.unit_record_id === recordId
              ? ('unit' as const)
              : ('booking' as const),
          unit: await label(
            one.unit_entity_id,
            one.unit_record_id,
            one.company_id,
          ),
          record: {
            entityId: one.owner_entity_id,
            recordId: one.owner_record_id,
            label: await label(
              one.owner_entity_id,
              one.owner_record_id,
              one.company_id,
            ),
          },
          invoice: {
            entityId: one.invoice_entity_id,
            recordId: one.invoice_id,
            label: await invoiceLabel(view, one),
          },
        })),
        waiting: await inOrder(waiting, async (one) => ({
          ...(await laterOf(view, [one]))[0]!,
          unit: await label(one.unitEntityId, one.unitId, one.companyId),
          own: one.entityId === entityId && one.recordId === recordId,
        })),
      };
    },
  });

  async function isOut(
    view: RequestRuntimeView,
    binding: LossReportBinding,
    recordId: string,
  ): Promise<boolean> {
    const { rows } = await read(view, (client) =>
      client.query<{ state: { live: { state: string } | null } }>(
        'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
        [view.release.releaseId, binding.returnOperationId, recordId],
      ),
    ).catch(() => ({ rows: [] }));
    return rows[0]?.state.live?.state === 'inUse';
  }
}
const bookingRefused = (code: string, button: string) =>
  new LossStepRefusal(
    button,
    Object.assign(new Error(code), {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    }),
  );
export type LossReportGateway = ReturnType<typeof createLossReportGateway>;

const inOrder = async <T, U>(
  rows: readonly T[],
  work: (row: T) => Promise<U>,
): Promise<readonly U[]> => {
  const done: U[] = [];
  for (const row of rows) done.push(await work(row));
  return done;
};
const sentence = (local: string) => {
  const words = local.replace(/^custom_/u, '').replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const undoRefused = (error: unknown): LossRefused => {
  const own = refusedBy(error);
  for (
    let at: unknown = error, depth = 0;
    at && depth < 6;
    at = (at as { cause?: unknown }).cause, depth += 1
  ) {
    const words = mirrorRefusalSentence(at);
    if (words) return { ...own, message: words };
  }
  return own;
};
/** The unit's own number field, where its stock operation names one. */
const storageNumberField = (
  catalog: ReturnType<typeof parsePinnedOperationCatalog>,
  operationId: string | null,
): string | null => {
  const operation = catalog.find((op) => op.operationId === operationId) as
    { documentPosting?: { roles?: { trackingNumber?: string } } } | undefined;
  return operation?.documentPosting?.roles?.trackingNumber ?? null;
};

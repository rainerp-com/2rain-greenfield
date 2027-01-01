/**
 * LOST-UNIT-1B: the steps of a list whose input is worked out when their turn
 * comes, inside the list's own transaction and under its locks: a booking that
 * ends because the booked one is lost, a move of the booked one, a line filled
 * from it, and all that an earlier press did, for the press that takes it back.
 * Nothing is written here. The gateway sends what this returns through the
 * ordinary door of each button, so its right, checks and receipt are its own;
 * `digest` binds what the person read, and `notes` are that, in words.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { canonicalize } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type {
  CompiledLinkedStep,
  StepLine,
  StepLineValue,
} from '../../canonical-model/src/linked-step.js';
import { postsItsRecord } from '../../canonical-model/src/linked-step.js';
import { stepFamily } from '../../canonical-model/src/step-catalog.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from '../../canonical-model/src/line-stock.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type PressCarriedOut,
  type PressStepAnswer,
  type RegisteredOperationDefinition,
  type TakeBackPlan,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  StepNothingToPost,
  stepRequestKey,
} from '../../runtime/src/step-actions.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { centsText } from '../../canonical-model/src/taken-billing-words.js';
import { draftLinesOf } from './bill-rules-read.js';
import { whatStandsOf } from './billed-stands.js';
import { invoiceTypesOf, suppliedBills } from './docgen-open-drafts.js';
import { periodInWords } from './billing-members.js';
import { billingPlansIn } from './billing-quote.js';
import { creditLinesOn } from './billing-credited.js';
import { planJournalMirrors } from './entry-plan.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { fieldLabel } from './supplied-line-words.js';
import { itemTrackingMode } from './inventory-write-invariants.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { counterpartyLockText } from './issue-locks.js';
import { uuidV5 } from './linked-step-runner.js';
import { storedSteps } from './step-notes.js';
import { slipStands } from './step-postings.js';
import { documentStockCompanionId } from './inventory-posting-service.js';
import { lockStepRecords, type Scope } from './step-locks.js';
import { copyDay } from './copy-day.js';
import { holdsStockIdentities } from './stock-serializer.js';

type Under = <T>(run: () => Promise<T>) => Promise<T>;
type Entity = StorageTargetPayloadV1['entities'][number];
export interface PressStepRead {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly view: RequestRuntimeView;
  readonly scope: Scope;
  readonly under: Under;
}

/** What the booking engine says of a role that can be lost (0347). */
export interface LossFacts {
  readonly ownerRevision: number;
  readonly mayHandOver: boolean;
  readonly live: { readonly state: string } | null;
  readonly now: string;
  /** RENT-STOPS-1: absent before 0348. */
  readonly moments?: { readonly collected: string | null } | null;
  readonly loss: {
    readonly bookingId: string;
    /** `BookingLost.othersUntil`. */
    readonly othersUntil: string | null;
    readonly bookingRevision: number;
    readonly lost: boolean;
    readonly unit: { readonly entityId: string; readonly recordId: string };
    readonly since: string | null;
    readonly until: string | null;
    readonly evidenceId: string | null;
    readonly evidenceRevision: number | null;
    readonly zone: string;
    /** It was booked as one of a set, which no single booking takes back. */
    readonly inSet: boolean;
    readonly stands: {
      readonly itemId: string;
      readonly locationId: string;
      /** The lot or serial number it left under. */
      readonly trackingNumber?: string;
    } | null;
    readonly later: readonly {
      readonly start: string;
      readonly end: string;
      readonly by?: { readonly entityId: string; readonly recordId: string };
    }[];
  } | null;
}

export const digestOf = (value: unknown) =>
  createHash('sha256')
    .update(canonicalize(value as never))
    .digest('hex');
/** A refusal in the page's words; nothing of the list stays. */
export const stop = (sentence: string): never => {
  throw new StepNothingToPost(sentence);
};
/** Where the page puts a record's name, for who may read it. */
export const namedRecord = (of: {
  readonly entityId: string;
  readonly recordId: string;
}): string => `\u2039${of.entityId} ${of.recordId}\u203a`;

const entityOf = (storage: StorageTargetPayloadV1, id: string): Entity => {
  const found = storage.entities.find(({ entityId }) => entityId === id);
  if (!found) throw new Error('A step names a record type without storage');
  return found;
};
/** The label of a field, or of a stage by its own ID. */
export const labelOf = (
  view: Pick<RequestRuntimeView, 'projections'>,
  kind: 'fields' | 'states',
  id: string,
): string => {
  if (kind === 'fields')
    return fieldLabel(view.projections.surface.payload, id);
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly fields?: readonly {
        readonly options?: readonly {
          readonly optionId: string;
          readonly label?: unknown;
        }[];
      }[];
    }[];
  };
  const label = surfaces
    ?.flatMap(({ fields }) => fields ?? [])
    .flatMap(({ options }) => options ?? [])
    .find(({ optionId }) => optionId === id)?.label;
  return typeof label === 'string' ? `“${label}”` : 'another stage';
};
/** “Lost”: the label of a stage by its own ID. */
export const stageLabel = (
  view: Pick<RequestRuntimeView, 'projections'>,
  id: string,
): string => labelOf(view, 'states', id);
export const civil = (instant: string, zone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant));
const hour = (instant: string, zone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(instant));

export const catalogOf = (view: RequestRuntimeView) =>
  parsePinnedOperationCatalog(view.projections.operation.payload);
const bookingOf = (operation: RegisteredOperationDefinition | undefined) =>
  operation && 'booking' in operation
    ? (operation.booking as
        | {
            readonly slotId: string;
            readonly operation: string;
            readonly records?: string;
            readonly ownerEntity: string;
            readonly resourceEntity: string;
          }
        | undefined)
    : undefined;

/** The two operations of a role that can be lost. */
function lossOperations(view: RequestRuntimeView, slotId: string) {
  const ofRole = catalogOf(view).filter((op) => {
    const booking = bookingOf(op);
    return (
      op.lifecycle === 'active' &&
      booking?.records === 'losses' &&
      booking.slotId === slotId
    );
  });
  return {
    lose: ofRole.find((op) => bookingOf(op)!.operation === 'return'),
    undo: ofRole.find((op) => bookingOf(op)!.operation === 'correctActuals'),
  };
}

const ownerOf = (view: RequestRuntimeView, slotId: string): string =>
  bookingOf(lossOperations(view, slotId).lose)!.ownerEntity;

export async function lossFacts(
  client: PoolClient,
  view: RequestRuntimeView,
  operationId: string,
  recordId: string,
): Promise<LossFacts> {
  const { rows } = await client.query<{ state: LossFacts }>(
    'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
    [view.release.releaseId, operationId, recordId],
  );
  return rows[0]!.state;
}

/** RENT-STOPS-1: what the booking engine says of a role that is collected. */
interface CollectFacts {
  readonly ownerRevision: number;
  readonly mayHandOver: boolean;
  readonly latestState: string | null;
  readonly live: {
    readonly bookingId: string;
    readonly state: string;
    readonly revision: number;
    readonly resourceId: string | null;
  } | null;
  readonly moments: {
    readonly stopped: string | null;
    readonly collected: string | null;
  } | null;
  /** When the one that is out, or came back last, was collected. */
  readonly collected?: string | null;
}
const collectFacts = async (
  { client, view }: Pick<PressStepRead, 'client' | 'view'>,
  operationId: string,
  recordId: string,
): Promise<CollectFacts> =>
  (
    await client.query<{ state: CollectFacts }>(
      'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
      [view.release.releaseId, operationId, recordId],
    )
  ).rows[0]!.state;

/** What it booked is on its way back, by its own button; where that is known
 * already, or it is back, there is nothing to press and the action goes on. */
async function collect(
  read: PressStepRead,
  step: CompiledLinkedStep,
  recordId: string,
): Promise<PressStepAnswer> {
  const { ownerRevision, live, moments, latestState } = await collectFacts(
    read,
    step.operationId,
    recordId,
  );
  const unitEntity = bookingOf(
    catalogOf(read.view).find(
      ({ operationId }) => operationId === step.operationId,
    ),
  )!.resourceEntity;
  const unit = live?.resourceId
    ? namedRecord({ entityId: unitEntity, recordId: live.resourceId })
    : 'What it booked';
  const known = !live && latestState === 'returned' ? 'back' : null;
  const already = moments?.collected ? 'collected' : known;
  const digest = digestOf({ booking: live?.bookingId ?? null, already });
  if (already)
    return {
      input: null,
      digest,
      notes: [
        already === 'back'
          ? 'It is back already, so nothing more is recorded.'
          : `${unit} is recorded as collected already, so nothing more is recorded.`,
      ],
      done: ['It was recorded before; nothing more was recorded.'],
    };
  if (live?.state !== 'inUse')
    return stop(
      'It is not out: only what was handed over and is not back can be collected.',
    );
  return {
    input: {
      recordId,
      expectedRevision: ownerRevision,
      arguments: {
        bookingId: live.bookingId,
        bookingRevision: live.revision,
        pauseReason: 'collected',
        reason: null,
      },
    },
    digest,
    notes: [
      `${unit} is on its way back when you confirm. ${moments?.stopped && Date.parse(moments.stopped) <= Date.now() ? 'Its charge stopped before.' : 'What is charged by its use stops then.'} It stays out until its return is recorded.`,
    ],
    done: ['It is on its way back.'],
  };
}

/** The last instant of a civil day in a zone, or now while that day goes on. */
async function endOfDay(
  client: PoolClient,
  day: string,
  zone: string,
  now: string,
): Promise<{ readonly at: string; readonly today: string }> {
  const { rows } = await client.query<{ at: Date; today: string }>(
    `SELECT date_trunc('milliseconds',least(($1::date+1)::timestamp AT TIME ZONE $2,$3::timestamptz)) AS at,
            ($3::timestamptz AT TIME ZONE $2)::date::text AS today`,
    [day, zone, now],
  );
  return { at: rows[0]!.at.toISOString(), today: rows[0]!.today };
}

/** The list's own press was carried out before: its steps are said again. */
export async function pressedBefore(
  { client, view }: Pick<PressStepRead, 'client' | 'view'>,
  press: { readonly key: string; readonly operationId: string },
): Promise<boolean> {
  const { rows } = await client.query<{ done: boolean }>(
    `SELECT EXISTS (SELECT FROM platform.semantic_operation_receipts r
              WHERE (r.tenant_id,r.environment_id,r.idempotency_key,r.action_id,r.principal_id)=($1,$2,$3,$4,$5)
                AND r.xmin<>pg_current_xact_id()::xid) AS done`,
    [
      view.tenantId,
      view.environmentId,
      press.key,
      press.operationId,
      view.principalId,
    ],
  );
  return rows[0]!.done;
}

/** LOST-SAYS-1: the actions of the design that take a press of this one back. */
export function undoingOf(
  view: RequestRuntimeView,
  pressedId: string,
): readonly string[] {
  const catalog = catalogOf(view);
  const effect = catalog.find(
    ({ operationId }) => operationId === pressedId,
  )?.effect;
  const transition =
    effect?.kind === 'transitionStateEffect'
      ? effect.transition.targetId
      : undefined;
  const { documentGenerations } = view.projections.surface.payload as {
    readonly documentGenerations?: readonly {
      readonly operationId: string;
      readonly target: {
        readonly kind: string;
        readonly pressOperationId?: string;
      };
    }[];
  };
  return [
    ...catalog.flatMap(({ operationId, effect: own }) =>
      own.kind === 'transitionStateEffect' &&
      own.linkedSteps?.some(({ undoes }) => undoes && undoes === transition)
        ? [operationId]
        : [],
    ),
    ...(documentGenerations ?? []).flatMap(({ operationId, target }) =>
      target.kind === 'takeBack' && target.pressOperationId === pressedId
        ? [operationId]
        : [],
    ),
  ];
}

/** LOST-SAYS-1: a press that was carried out before, as its own receipts and
 * the record's history tell it: which steps it did, in their order, with what
 * each said, and what took it back since. Null: it was not. It decides and
 * writes nothing. */
export async function carriedOut(
  { client, view }: Pick<PressStepRead, 'client' | 'view'>,
  press: { readonly key: string; readonly operationId: string },
  steps: readonly CompiledLinkedStep[],
  record: { readonly entityId: string; readonly recordId: string },
  company: string | null,
): Promise<PressCarriedOut | null> {
  const catalog = catalogOf(view);
  const own = (
    await client.query<{ at: string }>(
      `SELECT d.stored_order::text AS at
         FROM platform.semantic_operation_receipts r
         JOIN platform.trust_business_change_documents d
           ON (d.tenant_id,d.environment_id,d.change_document_id)=(r.tenant_id,r.environment_id,r.change_document_id)
        WHERE (r.tenant_id,r.environment_id,r.idempotency_key,r.action_id,r.principal_id)=($1,$2,$3,$4,$5)
          AND r.xmin<>pg_current_xact_id()::xid`,
      [
        view.tenantId,
        view.environmentId,
        press.key,
        press.operationId,
        view.principalId,
      ],
    )
  ).rows[0];
  if (!own) return null;
  const keys = steps.map(({ stepId }) => stepRequestKey(press.key, stepId));
  const { rows } = await client.query<{
    action: string;
    key: string;
    result: ImmutableJsonValue;
  }>(
    `SELECT action_id AS action,idempotency_key::text AS key,mutation_result AS result
       FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND idempotency_key=ANY($4::uuid[])`,
    [view.tenantId, view.environmentId, view.principalId, keys],
  );
  const done: { stepId: string; result: ImmutableJsonValue }[] = [];
  for (const [at, step] of steps.entries()) {
    // A step that makes a record has the receipt of what made it: the key is
    // the step's own, whatever the action.
    const ofStep = rows.filter(({ key }) => key === keys[at]);
    const receipt =
      ofStep.find(({ action }) => action === step.operationId) ?? ofStep[0];
    if (!receipt) continue;
    const { loss } =
      step.acts === 'endLost'
        ? await lossFacts(client, view, step.operationId, record.recordId)
        : { loss: null };
    done.push({
      stepId: step.stepId,
      result:
        loss?.lost && loss.until
          ? { notes: [...needAnother(bookedAfter(loss, loss.until))] }
          : receipt.result,
    });
  }
  const undoing = undoingOf(view, press.operationId);
  const back = undoing.length
    ? (
        await client.query<{ action: string; at: Date }>(
          // An undo takes back the last press of the action: one that comes
          // after another press belongs to that one, and this one stands.
          `SELECT d.action_id AS action,d.recorded_at AS at FROM platform.trust_business_change_documents d
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=($1,$2,$3,$4)
              AND d.invocation_outcome='SUCCEEDED' AND d.action_id=ANY($5::text[]) AND d.stored_order>$6::bigint
              AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents n
                WHERE (n.tenant_id,n.environment_id,n.record_type,n.record_id)=(d.tenant_id,d.environment_id,d.record_type,d.record_id)
                  AND n.invocation_outcome='SUCCEEDED' AND n.action_id=$7 AND n.stored_order>$6::bigint AND n.stored_order<d.stored_order)
            ORDER BY d.stored_order LIMIT 1`,
          [
            view.tenantId,
            view.environmentId,
            record.entityId,
            record.recordId,
            undoing,
            own.at,
            press.operationId,
          ],
        )
      ).rows[0]
    : undefined;
  if (!back) return { done };
  const label = catalog.find(
    ({ operationId }) => operationId === back.action,
  )?.label;
  const zone = company
    ? (await companyAccountHorizon(client, company)).zone
    : null;
  return {
    done,
    takenBack: `It was taken back since${label ? ` with “${label}”` : ''}, on ${companyMomentWords(back.at.toISOString(), zone)}. This press was sent again and did nothing now.`,
  };
}

/** The later bookings of a lost one that were not over by then. */
const bookedAfter = (
  { later }: Pick<NonNullable<LossFacts['loss']>, 'later'>,
  at: string,
) => later.filter(({ end }) => Date.parse(end) > Date.parse(at));
const needAnother = (later: readonly unknown[]): readonly string[] =>
  later.length
    ? [
        `${String(later.length)} later ${later.length === 1 ? 'booking needs' : 'bookings need'} another one.`,
      ]
    : [];

async function endLost(
  { client, view }: PressStepRead,
  step: CompiledLinkedStep,
  recordId: string,
  given: Readonly<Record<string, ImmutableJsonValue>>,
  /** The moment the person read. */
  moment: string | undefined,
): Promise<PressStepAnswer> {
  const day = given[step.onDay!];
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day))
    return stop(
      `Enter ${labelOf(view, 'fields', step.onDay!)}: the day it was lost.`,
    );
  const state = await lossFacts(client, view, step.operationId, recordId);
  const { loss } = state;
  if (!loss || state.live?.state !== 'inUse' || !loss.since)
    return stop(
      loss?.lost
        ? 'It is reported lost already.'
        : 'It is not out: only one that was handed over and did not come back can be reported lost.',
    );
  const { at: latest, today } = await endOfDay(
    client,
    day,
    loss.zone,
    state.now,
  );
  if (day > today)
    return stop(
      `${day} is still to come. Enter the day it was lost, today at the latest.`,
    );
  const out = civil(loss.since, loss.zone);
  if (day < out)
    return stop(
      `It went out on ${out}, after ${day}. Enter a day from ${out} on.`,
    );
  // The one that was read, while it is a moment of that day the clock reached.
  const read = moment === undefined ? NaN : Date.parse(moment);
  const at =
    read >= Date.parse(loss.since) &&
    read <= Date.parse(latest) &&
    (moment === latest || civil(moment!, loss.zone) === day)
      ? moment!
      : latest;
  // RENT-STOPS-1: what was collected was with nobody who could lose it before.
  const collected = state.moments?.collected;
  if (collected && Date.parse(at) < Date.parse(collected)) {
    const on = civil(collected, loss.zone);
    return stop(
      `It was collected on ${on}, so it was not lost before that. Enter a day from ${on} on, or take the collection back first.`,
    );
  }
  // One that was over by then took nothing from it.
  const bookedLater = bookedAfter(loss, at);
  const later = bookedLater.map(
    ({ by, start, end }) =>
      `${by ? namedRecord(by) : 'A booking that is not shown to you'}, ${civil(start, loss.zone)} to ${civil(end, loss.zone)}`,
  );
  return {
    input: {
      recordId,
      expectedRevision: state.ownerRevision,
      arguments: {
        bookingId: loss.bookingId,
        bookingRevision: loss.bookingRevision,
        effectiveAt: at,
        reason: 'Reported lost',
      },
    },
    digest: digestOf({
      day,
      booking: loss.bookingId,
      unit: loss.unit,
      later: bookedLater,
      othersUntil: loss.othersUntil,
    }),
    moment: at,
    notes: [
      `${namedRecord(loss.unit)} is out since ${out}. The booking ends on ${day}, and time is charged until ${day === today && civil(at, loss.zone) === day ? `${hour(at, loss.zone)} of that day, now` : 'the end of that day, 24:00'}.`,
      ...(loss.inSet
        ? [
            'It was booked as one of a set. Once it is reported lost, that cannot be taken back in one press.',
          ]
        : []),
      ...(loss.othersUntil === 'infinity'
        ? [
            'Something else of this record is out or still to come: a price that counts by the dates of the record goes on with it. If it is less from now on, change the price or the dates.',
          ]
        : loss.othersUntil && Date.parse(loss.othersUntil) > Date.parse(at)
          ? [
              `Something else of this record came back on ${civil(loss.othersUntil, loss.zone)}: a price that counts by the dates of the record is charged until then.`,
            ]
          : []),
      ...(later.length
        ? [
            `It is booked for later: ${later.join('; ')}. ${later.length === 1 ? 'That booking keeps' : 'Those bookings keep'} its hours and stage and ${later.length === 1 ? 'is' : 'are'} marked as needing another one.`,
          ]
        : []),
    ],
    done: needAnother(later),
  };
}

/** The one the record has, or had last, booked in a role that can be lost. */
async function bookedNow(
  read: PressStepRead,
  slotId: string,
  recordId: string,
) {
  const { lose } = lossOperations(read.view, slotId);
  const facts =
    lose &&
    (await lossFacts(read.client, read.view, lose.operationId, recordId));
  return (
    facts?.loss ??
    stop('This record has nothing booked, so there is nothing to do this on.')
  );
}

export const revisionOf = async (
  { client, storage, scope, under }: PressStepRead,
  of: {
    readonly entityId: string;
    readonly recordId: string;
    readonly company?: string;
  },
  /** Read first and locked with the rest, in the one order of locks. */
  lock: 'locked' | 'asItIs' = 'locked',
): Promise<number | null> => {
  const entity = entityOf(storage, of.entityId);
  const { rows } = await under(() =>
    client.query<{ revision: string }>(
      `SELECT ${identifier(entity.optimisticRevision.column)}::text AS revision FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(entity.recordIdentity.column)}=$3
          ${entity.legalEntity && of.company ? 'AND legal_entity_id=$4' : ''}
          AND ${identifier(entity.archive.archivedAtColumn)} IS NULL${lock === 'locked' ? ' FOR UPDATE' : ''}`,
      [
        scope.tenantId,
        scope.environmentId,
        of.recordId,
        ...(entity.legalEntity && of.company ? [of.company] : []),
      ],
    ),
  );
  return rows[0] ? Number(rows[0].revision) : null;
};
/** Some cells of one record, by field or link ID, as text. */
export async function cellsOf(
  { client, storage, scope, under }: PressStepRead,
  of: { readonly entityId: string; readonly recordId: string },
  ids: readonly string[],
): Promise<Readonly<Record<string, string | null>>> {
  const entity = entityOf(storage, of.entityId);
  const column = (id: string) =>
    entity.columns.find(({ canonicalFieldId }) => canonicalFieldId === id)
      ?.physicalName ??
    entity.derivedStateFields.find(({ fieldId }) => fieldId === id)
      ?.physicalName ??
    storage.relations.find(
      ({ relationId, sourceEntityId }) =>
        relationId === id && sourceEntityId === of.entityId,
    )?.relationColumn.physicalName;
  const known = ids.map((id) => {
    const name = column(id);
    if (!name) throw new Error('A step reads a column that is not stored');
    return name;
  });
  if (!known.length) return {};
  const { rows } = await under(() =>
    client.query<{ cells: (string | null)[] }>(
      // A decimal without trailing zeros, as a form gives it.
      `SELECT ARRAY[${known.map((name) => `CASE WHEN pg_typeof(${identifier(name)})='numeric'::regtype THEN trim_scale(${identifier(name)}::text::numeric)::text ELSE ${identifier(name)}::text END`).join(',')}] AS cells FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(entity.recordIdentity.column)}=$3`,
      [scope.tenantId, scope.environmentId, of.recordId],
    ),
  );
  return Object.fromEntries(
    ids.map((id, at) => [id, rows[0]?.cells[at] ?? null]),
  );
}

async function moveBooked(
  read: PressStepRead,
  step: CompiledLinkedStep,
  recordId: string,
): Promise<PressStepAnswer> {
  const { unit } = await bookedNow(read, step.booked!, recordId);
  const revision = await revisionOf(read, unit);
  if (revision === null)
    return stop('The one it has booked cannot be found any more.');
  const operation = catalogOf(read.view).find(
    ({ operationId }) => operationId === step.operationId,
  );
  const effect = operation?.effect as
    | {
        readonly stateFieldId: string;
        readonly fromStateId: string;
        readonly toStateId: string;
      }
    | undefined;
  if (!effect) throw new Error('A step moves by no move');
  const state = (await cellsOf(read, unit, [effect.stateFieldId]))[
    effect.stateFieldId
  ];
  if (state !== effect.fromStateId)
    return stop(
      `${namedRecord(unit)} is ${labelOf(read.view, 'states', String(state))}, and “${operation?.label ?? 'this step'}” moves it only from ${labelOf(read.view, 'states', effect.fromStateId)}. Bring it there first.`,
    );
  return {
    input: { recordId: unit.recordId, expectedRevision: revision },
    digest: digestOf({ unit, state }),
    notes: [
      `${namedRecord(unit)} becomes ${labelOf(read.view, 'states', effect.toStateId)}.`,
    ],
  };
}

/** The stock movements, as the blocks that move stock read them. */
export function movementsOf(storage: StorageTargetPayloadV1) {
  const found = storage.entities.filter(({ factStorage }) => factStorage);
  const movement = found[0];
  if (found.length !== 1 || !movement?.factStorage)
    throw new Error('Stock has no movements to read');
  const { fieldColumns, businessPeriod } = movement.factStorage;
  const number = movement.columns.find(({ canonicalFieldId }) =>
    canonicalFieldId?.endsWith(':field.inventory_movement_tracking_number'),
  );
  return {
    table: fulfillmentTable(movement),
    entityId: movement.entityId,
    number: number ? `m.${identifier(number.physicalName)}::text` : 'NULL',
    column: (field: keyof typeof fieldColumns) => {
      const name = fieldColumns[field];
      if (!name) throw new Error('A stock movement lacks a column');
      return `m.${identifier(name)}`;
    },
    effectiveAt: `m.${identifier(businessPeriod.effectiveAtColumn)}`,
  };
}

/** Whether at least one of an item, or of one number of it, is at a place. */
async function inStock(
  { client, storage, scope, under }: PressStepRead,
  company: string,
  item: string,
  place: string,
  number: string | undefined,
): Promise<boolean> {
  const { table, column, number: numbered } = movementsOf(storage);
  const { rows } = await under(() =>
    client.query<{ on: boolean }>(
      `SELECT coalesce(sum(${column('quantityDelta')}),0)>=1 AS on FROM ${table} m
        WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
          AND ${column('itemId')}::text=$4 AND ${column('locationId')}::text=$5
          AND ($6::text IS NULL OR ${numbered}=$6)`,
      [
        scope.tenantId,
        scope.environmentId,
        company,
        item,
        place,
        number === undefined ? null : canonicalStockTrackingNumber(number),
      ],
    ),
  );
  return rows[0]!.on;
}

/** LOST-UNIT-2: how an item is followed, in the words of a page; null when it
 * is not, or not yet. */
async function followedBy(
  { client, storage, scope, under }: PressStepRead,
  item: string,
): Promise<'serial' | 'lot' | null> {
  const tracking = itemTrackingMode(storage);
  const items = storage.entities.find(({ entityId }) =>
    entityId.endsWith(':entity.item'),
  );
  if (!tracking || !items) return null;
  const { rows } = await under(() =>
    client.query<{ mode: string | null }>(
      `SELECT ${tracking.column}::text AS mode FROM ${fulfillmentTable(items)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(items.recordIdentity.column)}=$3`,
      [scope.tenantId, scope.environmentId, item],
    ),
  );
  const mode = tracking.modeOf(rows[0]?.mode);
  return mode === 'none' ? null : mode === 'unit' ? 'serial' : 'lot';
}
/** The field that is the booked one's own number, where the role's stock names
 * one. Nothing else says which number it has. */
const numberFieldOf = (
  view: RequestRuntimeView,
  slotId: string,
): string | undefined => {
  for (const operation of catalogOf(view)) {
    const block = (operation as { readonly documentPosting?: unknown })
      .documentPosting as
      | {
          readonly custody?: { readonly slotId?: string };
          readonly roles?: { readonly trackingNumber?: string };
        }
      | undefined;
    if (block?.custody?.slotId === slotId && block.roles?.trackingNumber)
      return block.roles.trackingNumber;
  }
  return undefined;
};

/** Where the booked one stands in stock: where its hand-over took it, or, when
 * none moved stock, the place its own link names, while one is there. */
async function whereItStands(
  read: PressStepRead,
  line: StepLine,
  { unit, stands }: Pick<NonNullable<LossFacts['loss']>, 'unit' | 'stands'>,
  company: string,
) {
  const filled = [
    ...Object.values(line.values),
    ...Object.values(line.relations),
  ];
  const itemLink = filled.find(
    (value) =>
      value.kind === 'bookedLink' &&
      read.storage.relations
        .find(({ relationId }) => relationId === value.relationId)
        ?.targetEntityId.endsWith(':entity.item'),
  );
  const placeLink = filled.find((value) => value.kind === 'placeItStands');
  const links = [itemLink, placeLink].flatMap((value) =>
    value && 'relationId' in value ? [value.relationId] : [],
  );
  const cells = await cellsOf(read, unit, links);
  const at = (value: StepLineValue | undefined) =>
    value && 'relationId' in value ? cells[value.relationId] : null;
  const item = stands?.itemId ?? at(itemLink);
  const place = stands?.locationId ?? at(placeLink);
  const followed = item ? await followedBy(read, item) : null;
  // The number that left; else the one its own record has now.
  const numberField = followed && numberFieldOf(read.view, line.slotId);
  const number = !followed
    ? undefined
    : (stands?.trackingNumber ??
      (numberField
        ? (await cellsOf(read, unit, [numberField]))[numberField]?.trim() ||
          undefined
        : undefined));
  const onHand =
    !!item && !!place && (await inStock(read, company, item, place, number));
  return { item, place, onHand, itemLink, followed, numberField, number };
}
/** `serial number S-1`: which one, where its item is followed by number. */
const numberWords = (
  followed: 'serial' | 'lot' | null,
  number: string | undefined,
): string | undefined =>
  followed && number ? `${followed} number ${number}` : undefined;

/** For the list's locks, before anything is written: each booked one its steps
 * act on, with its item and the place it stands at. */
export async function bookedByList(
  read: PressStepRead,
  steps: readonly CompiledLinkedStep[],
  recordId: string,
  company: string,
): Promise<
  readonly {
    readonly unit: { readonly entityId: string; readonly recordId: string };
    readonly itemId?: string;
    readonly locationId?: string;
  }[]
> {
  const found = [];
  for (const step of steps) {
    // RENT-STOPS-1: the unit of the record the step is on, itself or linked.
    if (step.acts === 'collect') {
      const { relationId } = step;
      const target = relationId
        ? (
            await cellsOf(
              read,
              {
                entityId: read.storage.relations.find(
                  (one) => one.relationId === relationId,
                )!.sourceEntityId,
                recordId,
              },
              [relationId],
            )
          )[relationId]
        : recordId;
      const unitId =
        target &&
        (await collectFacts(read, step.operationId, target)).live?.resourceId;
      const unit = bookingOf(
        catalogOf(read.view).find(
          ({ operationId }) => operationId === step.operationId,
        ),
      )?.resourceEntity;
      if (unitId && unit)
        found.push({ unit: { entityId: unit, recordId: unitId } });
      continue;
    }
    const slotId =
      step.addLine?.slotId ??
      step.booked ??
      (step.acts === 'endLost'
        ? bookingOf(
            catalogOf(read.view).find(
              ({ operationId }) => operationId === step.operationId,
            ),
          )?.slotId
        : undefined);
    const lose = slotId && lossOperations(read.view, slotId).lose;
    const loss =
      lose &&
      (await lossFacts(read.client, read.view, lose.operationId, recordId))
        .loss;
    if (!loss) continue;
    const { item, place, onHand } = step.addLine
      ? await whereItStands(read, step.addLine, loss, company)
      : { item: null, place: null, onHand: false };
    found.push({
      unit: loss.unit,
      ...(onHand && item && place ? { itemId: item, locationId: place } : {}),
    });
  }
  return found;
}

async function addLine(
  read: PressStepRead,
  step: CompiledLinkedStep,
  recordId: string,
  company: string,
  requestKey: string,
): Promise<PressStepAnswer> {
  const { client, storage, view, scope } = read;
  const line = step.addLine!;
  const { unit, stands } = await bookedNow(read, line.slotId, recordId);
  // LOST-UNIT-2: the record that has the table: the one that books, or the one
  // that the line which books belongs to.
  const own = entityOf(storage, ownerOf(view, line.slotId));
  const host = step.relationId
    ? {
        entityId: storage.relations.find(
          ({ relationId }) => relationId === step.relationId,
        )!.targetEntityId,
        recordId:
          (
            await cellsOf(read, { entityId: own.entityId, recordId }, [
              step.relationId,
            ])
          )[step.relationId] ?? stop('The record it belongs to is not there.'),
      }
    : { entityId: own.entityId, recordId };
  const filled = [
    ...Object.values(line.values),
    ...Object.values(line.relations),
  ];
  const cells = await cellsOf(read, unit, [
    ...new Set(
      filled.flatMap((value) =>
        value.kind === 'bookedField'
          ? [value.fieldId]
          : value.kind === 'bookedLink' || value.kind === 'placeItStands'
            ? [value.relationId]
            : [],
      ),
    ),
  ]);
  const { item, place, onHand, itemLink, followed, numberField, number } =
    await whereItStands(read, line, { unit, stands }, company);
  if (onHand && followed && !number)
    return stop(
      numberField
        ? `${namedRecord(unit)} has no ${labelOf(view, 'fields', numberField)}, and its item is followed by ${followed} number, so it is not known which one is lost. Fill it in on that record, then try again.`
        : `The item of ${namedRecord(unit)} is followed by ${followed} number, and nothing says which one it is: its hand-over moved no stock. Ask whoever may change the application to let Hand over and Return of this booking move the stock, in Customize, and to choose there which field is its number; then try again.`,
    );
  const numbered = numberWords(followed, number);
  if (line.currency) {
    const { recordFieldId, priceIn } = line.currency;
    const is = (await cellsOf(read, host, [recordFieldId]))[recordFieldId];
    const price =
      'code' in priceIn
        ? priceIn.code
        : (await cellsOf(read, unit, [priceIn.fieldId]))[priceIn.fieldId];
    if (is !== price)
      return stop(
        `The price of ${namedRecord(unit)} is in ${price ?? 'no currency'} and this record is in ${is ?? 'no currency'}, so it cannot be charged here by itself. Nothing is converted: bill it by hand, or give a price in ${is ?? 'the currency of this record'}.`,
      );
  }
  const items =
    itemLink &&
    'relationId' in itemLink &&
    entityOf(
      storage,
      storage.relations.find(
        ({ relationId }) => relationId === itemLink.relationId,
      )!.targetEntityId,
    );
  const unitField =
    items &&
    items.columns.find(({ canonicalFieldId }) =>
      canonicalFieldId?.endsWith(':field.item_base_unit'),
    )?.canonicalFieldId;
  // Without an item none is taken, and the line still says of what: one piece.
  const baseUnit =
    (items &&
      unitField &&
      item &&
      (
        await cellsOf(read, { entityId: items.entityId, recordId: item }, [
          unitField,
        ])
      )[unitField]) ||
    'EA';
  const valueOf = (value: StepLineValue): string | null => {
    switch (value.kind) {
      case 'itemUnit':
        return baseUnit;
      case 'pieceInStock':
        return onHand ? '1' : '0';
      case 'placeItStands':
        return place ?? null;
      case 'bookedLink':
        return value === itemLink
          ? (item ?? null)
          : (cells[value.relationId] ?? null);
      case 'bookedField': {
        const cell = cells[value.fieldId] ?? null;
        return (
          cell ??
          stop(
            `${namedRecord(unit)} has no ${labelOf(view, 'fields', value.fieldId)}. Fill it in on that record, then try again; 0.00 is a value too.`,
          )
        );
      }
    }
  };
  const entries = (from: Readonly<Record<string, StepLineValue>>) =>
    Object.fromEntries(
      Object.entries(from).flatMap(([id, value]) => {
        const is = valueOf(value);
        return is === null ? [] : [[id, is]];
      }),
    );
  const values = entries(line.values);
  const relations = entries(line.relations);
  const lines = entityOf(storage, step.targetEntityId);
  const parent = storage.relations.find(
    ({ relationId }) => relationId === line.parentRelationId,
  )!.relationColumn.physicalName;
  if (line.numberFieldId) {
    const number = identifier(
      lines.columns.find(
        ({ canonicalFieldId }) => canonicalFieldId === line.numberFieldId,
      )!.physicalName,
    );
    const { rows } = await read.under(() =>
      client.query<{ next: string }>(
        `SELECT (coalesce(max(CASE WHEN ${number}::text ~ '^[0-9]{1,9}$' THEN ${number}::text::bigint END),0)+1)::text AS next
           FROM ${fulfillmentTable(lines)} WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(parent)}=$3`,
        [scope.tenantId, scope.environmentId, host.recordId],
      ),
    );
    values[line.numberFieldId] = rows[0]!.next;
  }
  return {
    input: {
      recordId: uuidV5(requestKey, 'line'),
      legalEntityId: company,
      values,
      relations: { ...relations, [line.parentRelationId]: host.recordId },
    } as Record<string, ImmutableJsonValue>,
    digest: digestOf({
      values,
      relations,
      onHand,
      ...(numbered ? { numbered } : {}),
    }),
    ...(onHand && numbered ? { takes: number! } : {}),
    notes: [
      ...(onHand
        ? numbered
          ? [`${namedRecord(unit)}: ${numbered} leaves stock.`]
          : []
        : [
            `${namedRecord(unit)}${numbered ? `, ${numbered},` : ''} is not in stock, so nothing is taken out of stock for it.`,
          ]),
      // LOST-UNIT-2: a price of nothing is a price, and is read before the yes.
      ...(/^0*(?:[.]0*)?$/u.test(
        String(values[billedAt(view, line.parentRelationId) ?? ''] ?? 'none'),
      )
        ? [`${namedRecord(unit)} is charged at 0.00.`]
        : []),
    ],
  };
}

/** What the lines of a table are billed at, by the button that bills them. */
const billedAt = (view: RequestRuntimeView, relationId: string) =>
  (
    view.projections.surface.payload as {
      readonly documentGenerations?: readonly {
        readonly target: {
          readonly kind: string;
          readonly lines?: {
            readonly relationId?: string;
            readonly amountFieldId?: string;
          };
        };
      }[];
    }
  ).documentGenerations?.find(
    ({ target }) =>
      target.kind === 'bill' && target.lines?.relationId === relationId,
  )?.target.lines?.amountFieldId;

export function pressStep(
  read: PressStepRead,
  step: CompiledLinkedStep,
  at: {
    readonly recordId: string;
    readonly company: string;
    readonly requestKey: string;
    /** What the action asked, as the person typed it. */
    readonly given: Readonly<Record<string, ImmutableJsonValue>>;
    readonly moment?: string;
    /** BILL-FIRST-1: the record the action is on. */
    readonly pressed: { readonly entityId: string; readonly recordId: string };
  },
): Promise<PressStepAnswer> {
  switch (step.acts) {
    case 'copyDay':
      return copyDay(read, step, at);
    case 'endLost':
      return endLost(read, step, at.recordId, at.given, at.moment);
    case 'collect':
      return collect(read, step, at.recordId);
    case 'moveBooked':
      return moveBooked(read, step, at.recordId);
    case 'addLine':
      return addLine(read, step, at.recordId, at.company, at.requestKey);
    default:
      throw new Error('This step has a button of its own');
  }
}

interface PressedRecord {
  readonly entityId: string;
  readonly recordId: string;
}
interface EarlierPress {
  readonly key: string;
  readonly principal: string;
  readonly release: string;
  readonly at: Date;
  /** Its own change document, which says how each of its steps ended. */
  readonly document: string;
}

/** The action `undone`, its steps of today and its last press on this record. */
async function lastPress(
  { client, scope, view }: PressStepRead,
  undone: string,
  record: { readonly entityId: string; readonly recordId: string },
) {
  const action = catalogOf(view).find(
    ({ effect }) =>
      effect.kind === 'transitionStateEffect' &&
      effect.transition.targetId === undone,
  );
  const steps =
    (action?.effect.kind === 'transitionStateEffect'
      ? action.effect.linkedSteps
      : undefined) ?? [];
  const press = (
    await client.query<EarlierPress>(
      `SELECT r.idempotency_key::text AS key, r.principal_id::text AS principal, r.release_id::text AS release, d.recorded_at AS at, d.change_document_id::text AS document
         FROM platform.trust_business_change_documents d
         JOIN platform.semantic_operation_receipts r
           ON (r.tenant_id,r.environment_id,r.principal_id,r.release_id,r.release_content_hash,r.action_id,r.change_document_id)
             =(d.tenant_id,d.environment_id,d.execution_principal_id,d.release_id,d.release_content_hash,d.action_id,d.change_document_id)
        WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id,d.action_id)=($1,$2,$3,$4,$5)
        ORDER BY d.revision DESC LIMIT 1`,
      [
        scope.tenantId,
        scope.environmentId,
        record.entityId,
        record.recordId,
        action?.operationId,
      ],
    )
  ).rows[0];
  return { action, steps, press };
}

/** The record a step's own receipt names; null when it names none, and
 * undefined when the step did nothing. */
async function madeBy(
  { client, scope }: PressStepRead,
  press: Pick<EarlierPress, 'key' | 'principal'>,
  step: CompiledLinkedStep,
): Promise<string | null | undefined> {
  const { rows } = await client.query<{ made: string | null }>(
    `SELECT CASE WHEN mutation_result ? 'documentId' THEN mutation_result->>'documentId'
              ELSE coalesce(mutation_result->>'slipId',mutation_result->>'recordId') END AS made
       FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,principal_id,action_id,idempotency_key)=($1,$2,$3,$4,$5)`,
    [
      scope.tenantId,
      scope.environmentId,
      press.principal,
      step.operationId,
      stepRequestKey(press.key, step.stepId),
    ],
  );
  return rows[0]?.made;
}

/** LOST-SAYS-1: a step of the press whose work has no way back here: then
 * nothing is undone, and the page says so before there is a yes. A step that
 * moves another record is one: the record that let go of it would not have it
 * again, so somebody else could free it. Only a loss is taken back all the
 * same, for nobody can do that by hand: which record stays as that press left
 * it is answered, for the person to read before the yes. */
async function whatStays(
  read: PressStepRead,
  press: EarlierPress,
  steps: readonly CompiledLinkedStep[],
  /** The steps the press had, in the release it was pressed in. */
  pressed: readonly PressedStep[],
): Promise<readonly string[]> {
  const { client, scope, view } = read;
  const catalog = catalogOf(view);
  const labelled = (operationId: string | undefined) => {
    const label = catalog.find((op) => op.operationId === operationId)?.label;
    return label ? `“${label}”` : undefined;
  };
  const endsBooking = steps.some(({ acts }) => acts === 'endLost');
  const ended = await storedSteps(
    client,
    scope,
    press.document,
    pressed.map(({ stepId }) => stepId),
  );
  const movesBack = (operationId: string) => {
    const effect = catalog.find((op) => op.operationId === operationId)?.effect;
    if (effect?.kind !== 'transitionStateEffect') return {};
    const back = catalog.find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'transitionStateEffect' &&
        op.effect.entity.targetId === effect.entity.targetId &&
        op.effect.fromStateId === effect.toStateId &&
        op.effect.toStateId === effect.fromStateId,
    );
    return {
      entityId: effect.entity.targetId,
      byPress: labelled(back?.operationId),
    };
  };
  // Told by what the press had and stored, never by the list of today: a step
  // may have been taken off it since, or another one put in its place.
  const stay = endsBooking
    ? pressed.flatMap(({ operationId, stepId }) => {
        const end = ended.get(stepId);
        if (end?.outcome !== 'moved' || !end.recordId) return [];
        const { entityId, byPress } = movesBack(operationId);
        return [
          `${entityId ? namedRecord({ entityId, recordId: end.recordId }) : 'Another record'} stays as it is: ${labelled(operationId) ?? 'a step'} moved it with that press, and this does not move it back.${byPress ? ` If it has to go back, press ${byPress} on it.` : ''}`,
        ];
      })
    : [];
  // BATCH-279: a collection that this press recorded, and that still stands,
  // ends a charge. It is never left behind without a word.
  for (const one of steps.filter(({ acts }) => acts === 'collect')) {
    if ((await madeBy(read, press, one)) === undefined) continue;
    const recordId = ended.get(one.stepId)?.recordId;
    if (
      !recordId ||
      !(await collectFacts(read, one.operationId, recordId)).collected
    )
      continue;
    const on = namedRecord({ entityId: one.targetEntityId, recordId });
    const { slotId } = bookingOf(
      catalog.find(({ operationId }) => operationId === one.operationId),
    )!;
    const right = labelled(
      catalog.find((op) => {
        const booking = bookingOf(op);
        return (
          op.lifecycle === 'active' &&
          booking?.slotId === slotId &&
          booking.records === 'moments' &&
          booking.operation === 'correctActuals'
        );
      })?.operationId,
    );
    const said = `${labelled(one.operationId) ?? 'A step'} was recorded with it on ${on}, and no time is charged from then on`;
    if (endsBooking) {
      stay.push(`${said}. That stays as it is.`);
      continue;
    }
    return stop(
      `${said}. That is not taken back with it, so nothing was undone. If it was not collected, take that back on ${on} first${right ? ` (${right})` : ''}, then press this again.`,
    );
  }
  const [step] = endsBooking
    ? []
    : steps.filter(
        (one) =>
          !one.acts &&
          stepFamily(one) === 'move' &&
          pressed.some(
            ({ operationId, stepId }) =>
              operationId === one.operationId && stepId === one.stepId,
          ),
      );
  if (step) {
    const moved = ended.get(step.stepId)?.outcome === 'moved';
    const name = labelled(step.operationId) ?? 'A step';
    const { byPress } = movesBack(step.operationId);
    // Only what it posted, not what it found nothing for.
    const posted: CompiledLinkedStep[] = [];
    for (const one of steps.filter(postsItsRecord))
      if ((await madeBy(read, press, one)) !== undefined) posted.push(one);
    const issues = (one: CompiledLinkedStep) =>
      issuedItem(
        catalog.find(({ operationId }) => operationId === one.operationId),
      ) !== undefined;
    const byHand = [
      ...(moved
        ? [
            byPress
              ? `press ${byPress} on that record`
              : 'bring that record back',
          ]
        : []),
      ...(posted.some(issues) ? ['make the invoice void'] : []),
      ...(posted.some((one) => !issues(one))
        ? ['put back what was taken out of stock']
        : []),
      'move this record back by another action, if it has one',
    ];
    return stop(
      `${name} ${moved ? 'moved another record with it' : 'was done with it for another record'}, and that is not taken back in one press. Nothing was undone. Do it by hand: ${byHand.join(', then ')}.`,
    );
  }
  // Where a list ends a booking, its other steps are as they were.
  if (endsBooking) return stay;
  const asked = steps.filter(
    (step) =>
      !step.acts &&
      !step.madeBy &&
      !postsItsRecord(step) &&
      !steps.some(({ madeBy: maker }) => maker === step.stepId),
  );
  if (!asked.length) return stay;
  const { rows } = await client.query<{ key: string }>(
    `SELECT idempotency_key::text AS key FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND idempotency_key=ANY($4::uuid[])`,
    [
      scope.tenantId,
      scope.environmentId,
      press.principal,
      asked.map(({ stepId }) => stepRequestKey(press.key, stepId)),
    ],
  );
  const left = asked.filter(
    (step) =>
      stepFamily(step) === 'booking' ||
      rows.some(({ key }) => key === stepRequestKey(press.key, step.stepId)),
  );
  let stays: CompiledLinkedStep | undefined;
  for (const step of left)
    // STAGE-BILLS-1: what it put on a draft bill goes off again (`draftsOf`).
    if (!(await suppliedBy(client, press, step)).length) stays ??= step;
  if (!stays) return stay;
  return stop(
    `${labelled(stays.operationId) ?? 'A step'} was done with it, and that has no way back in one press. Nothing was undone. Undo each part by hand.`,
  );
}

/** The invoice type a step issues, where it issues one. */
const issuedItem = (operation: RegisteredOperationDefinition | undefined) =>
  operation && 'openItem' in operation && operation.openItem
    ? (
        operation.openItem as {
          readonly item?: {
            readonly entityId: string;
            readonly numberFieldId: string;
            readonly stateFieldId: string;
            readonly counterpartyRelationId: string;
            readonly states: { readonly void: string };
          };
        }
      ).item
    : undefined;

/** The stock transaction of a slip and what it moved, with each number. */
async function movedBySlip(
  { client, storage, scope, under }: PressStepRead,
  operationId: string,
  recordId: string,
  company: string,
) {
  const block = storage.documentStock?.operations.find(
    (one) => one.operationId === operationId,
  )?.block;
  const {
    table,
    column,
    entityId: movement,
    number: numbered,
  } = movementsOf(storage);
  const transactionId =
    block &&
    documentStockCompanionId(
      { block, header: { entityId: block.header.entity } },
      movement.replace(/inventory_movement$/u, 'inventory_transaction'),
      recordId,
    );
  const taken = await under(() =>
    client.query<{ item: string; place: string; number: string | null }>(
      `SELECT ${column('itemId')}::text AS item,${column('locationId')}::text AS place,${numbered} AS number FROM ${table} m
        WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
          AND ${column('sourceType')}='documentStock' AND ${column('sourceId')}::text=$4`,
      [scope.tenantId, scope.environmentId, company, transactionId],
    ),
  );
  return { transactionId, rows: taken.rows };
}

/**
 * LOST-UNIT-2: what a list that takes back an earlier press needs before its
 * rows, as that press took it: the stock keys and the customers' turns. Read
 * before any lock; `takeBackPlan` reads it again and waits for none of them.
 * BATCH-277: and the lost one, whose diary is taken with those of its kinds
 * (KIND-COUNT-1) before its item, as a hand-over of another one takes them.
 */
export async function keysOfTakeBack(
  read: PressStepRead,
  steps: readonly CompiledLinkedStep[],
  record: { readonly entityId: string; readonly recordId: string },
  company: string,
): Promise<{
  readonly stock: readonly { itemId: string; locationId: string }[];
  readonly customers: readonly string[];
  /** LOST-SAYS-1: the booked ones, whose diaries come before every row. */
  readonly units: readonly PressedRecord[];
  /** The invoices, slips, added lines and booked ones it touches: they are
   * locked with the list's own rows, in the one order of all. */
  readonly records: readonly PressedRecord[];
  /** The charges that press drafted: their coverage comes before the diaries. */
  readonly charges: readonly {
    readonly compiled: CompiledLinkedStep;
    readonly reviewed: { readonly targetRecordId: string };
  }[];
  /** STAGE-BILLS-1: the draft bills its steps put lines on: Issue holds such a
   * draft before the records it bills, and so does the undo. */
  readonly drafts: readonly PressedRecord[];
}> {
  const stock: { itemId: string; locationId: string }[] = [];
  const customers = new Set<string>();
  const units = new Map<string, PressedRecord>();
  const records: PressedRecord[] = [];
  const charges: {
    compiled: CompiledLinkedStep;
    reviewed: { targetRecordId: string };
  }[] = [];
  const drafts: PressedRecord[] = [];
  for (const { undoes } of steps) {
    if (!undoes) continue;
    const { press, steps: done } = await lastPress(read, undoes, record);
    if (!press) continue;
    const drafted = await draftedBy(read, press, done, company);
    drafts.push(...drafted.bills);
    records.push(...drafted.lines);
    for (const step of done) {
      if (step.acts === 'endLost') {
        const { loss } = await lossFacts(
          read.client,
          read.view,
          step.operationId,
          record.recordId,
        );
        if (loss) units.set(loss.unit.recordId, loss.unit);
      }
      if (step.acts === 'billTime') {
        const above = step.relationId
          ? (await cellsOf(read, record, [step.relationId]))[step.relationId]
          : record.recordId;
        if (above)
          charges.push({ compiled: step, reviewed: { targetRecordId: above } });
      }
      if (step.acts !== 'moveBooked' && step.acts !== 'addLine') continue;
      const recordId = await madeBy(read, press, step);
      if (!recordId) continue;
      const made = { entityId: step.targetEntityId, recordId };
      records.push(made);
      if (step.acts === 'moveBooked') units.set(recordId, made);
    }
    for (const step of done.filter(postsItsRecord)) {
      const maker = done.find(({ stepId }) => stepId === step.madeBy);
      const recordId =
        (maker && (await madeBy(read, press, maker))) ??
        (await madeBy(read, press, step));
      if (!recordId) continue;
      records.push({ entityId: step.targetEntityId, recordId });
      const item = issuedItem(
        catalogOf(read.view).find(
          ({ operationId }) => operationId === step.operationId,
        ),
      );
      if (item) {
        const customer = (
          await cellsOf(read, { entityId: item.entityId, recordId }, [
            item.counterpartyRelationId,
          ])
        )[item.counterpartyRelationId];
        if (customer) customers.add(customer);
        continue;
      }
      const { rows } = await movedBySlip(
        read,
        step.operationId,
        recordId,
        company,
      );
      for (const { item: itemId, place } of rows)
        stock.push({ itemId, locationId: place });
    }
  }
  return {
    stock,
    customers: [...customers].sort(),
    units: [...units.values()].sort((a, b) =>
      a.recordId < b.recordId ? -1 : 1,
    ),
    records: [...records, ...units.values()],
    charges,
    drafts,
  };
}

/**
 * Everything the last press of `undone` did on this record and that still
 * stands, each with the button that undoes it; or a refusal that names what
 * relies on it since. Under the list's locks, taken here in the order the door
 * of LEDGER-ENTRIES-2 names (`planJournalMirrors`).
 */
export async function takeBackPlan(
  read: PressStepRead,
  undone: string,
  record: { readonly entityId: string; readonly recordId: string },
  company: string,
  mayRead: MayRead,
): Promise<TakeBackPlan> {
  const { client, storage, view, scope, under } = read;
  const catalog = catalogOf(view);
  const { action, steps, press } = await lastPress(read, undone, record);
  if (!action || !press)
    return stop(
      'There is nothing to take back: that action was not pressed here.',
    );
  const pressed = await refuseOtherSteps(
    read,
    press,
    action.operationId,
    steps,
  );
  const stays = await whatStays(read, press, steps, pressed);
  const made = (step: CompiledLinkedStep) => madeBy(read, press, step);
  const invoices: TakeBackPlan['invoices'][number][] = [];
  const slips: (TakeBackPlan['slips'][number] & {
    readonly transactionId: string;
    readonly identities: readonly { itemId: string; locationId: string }[];
  })[] = [];
  const customers: string[] = [];
  for (const step of steps.filter(postsItsRecord)) {
    const maker = steps.find(({ stepId }) => stepId === step.madeBy);
    // Where its maker had no line to bill, it posted the invoice of the time.
    const own = await made(step);
    const recordId = (maker && (await made(maker))) ?? own;
    // It did not run: there was nothing to post.
    if (own === undefined && !recordId) continue;
    if (!recordId)
      return stop(
        'What was posted by that action cannot be found, so nothing is taken back here. Undo each part by hand.',
      );
    const item = issuedItem(
      catalog.find(({ operationId }) => operationId === step.operationId),
    );
    if (item) {
      const voids = catalog.find(
        (op) =>
          'openItem' in op &&
          op.lifecycle === 'active' &&
          (
            op.openItem as
              | { bindingVersion?: string; item?: { entityId?: string } }
              | undefined
          )?.bindingVersion === 'openItem.void/v1' &&
          (op.openItem as { item?: { entityId?: string } }).item?.entityId ===
            item.entityId,
      );
      const cells = await cellsOf(read, { entityId: item.entityId, recordId }, [
        item.numberFieldId,
        item.stateFieldId,
        item.counterpartyRelationId,
      ]);
      // Void by hand since: there is nothing left of it to take back.
      if (cells[item.stateFieldId] === item.states.void) continue;
      if (!voids)
        return stop('An issued invoice of this kind cannot be made void here.');
      customers.push(cells[item.counterpartyRelationId]!);
      invoices.push({
        operationId: voids.operationId,
        entityId: item.entityId,
        recordId,
        expectedRevision: (await revisionOf(
          read,
          { entityId: item.entityId, recordId },
          'asItIs',
        ))!,
        number: cells[item.numberFieldId] ?? '',
      });
      continue;
    }
    const take = catalog.find(
      (op) =>
        'lineStock' in op &&
        op.lineStock?.slip.issueOperation === step.operationId,
    );
    // Put back by hand since.
    if (
      !(await under(() =>
        slipStands(client, storage, view, catalog, step, recordId),
      ))
    )
      continue;
    const { transactionId, rows: taken } = await movedBySlip(
      read,
      step.operationId,
      recordId,
      company,
    );
    const drafts = catalog.find(
      (op) =>
        op.lifecycle === 'active' &&
        op.operationId ===
          (take && 'lineStock' in take
            ? putBackOperation(catalog, take)
            : undefined),
    );
    if (
      !take ||
      !('lineStock' in take) ||
      !take.lineStock ||
      !drafts ||
      !transactionId ||
      !taken.length
    )
      return stop('What was taken out of stock cannot be put back here.');
    const numbers: string[] = [];
    for (const { item: of, number } of taken) {
      const words = number && numberWords(await followedBy(read, of), number);
      if (words) numbers.push(words);
    }
    slips.push({
      entityId: step.targetEntityId,
      recordId,
      ...(numbers.length ? { numbers } : {}),
      draftOperationId: drafts.operationId,
      confirmOperationId: take.lineStock.return.returnOperation,
      transactionId,
      identities: taken.map(({ item: itemId, place }) => ({
        itemId,
        locationId: place,
      })),
    });
  }
  const moves: TakeBackPlan['moves'][number][] = [];
  const removes: TakeBackPlan['removes'][number][] = [];
  let loss: TakeBackPlan['loss'];
  for (const step of steps) {
    if (step.acts === 'endLost') {
      const slotId = bookingOf(
        catalog.find(({ operationId }) => operationId === step.operationId),
      )!.slotId;
      const { undo } = lossOperations(view, slotId);
      const facts =
        undo &&
        (await lossFacts(client, view, undo.operationId, record.recordId));
      if (!undo || !facts?.loss?.lost)
        return stop('Its booking does not stand as it was left any more.');
      if (facts.loss.inSet)
        return stop(
          'It was booked as one of a set, so the report cannot be taken back in one press. Nothing was undone.',
        );
      loss = {
        operationId: undo.operationId,
        expectedRevision: facts.ownerRevision,
        unit: facts.loss.unit,
        arguments: {
          bookingId: facts.loss.bookingId,
          bookingRevision: facts.loss.bookingRevision,
          evidenceId: facts.loss.evidenceId!,
          evidenceRevision: facts.loss.evidenceRevision!,
          takeBack: true,
          reason: 'The report of the loss was taken back',
        },
      };
    }
    if (step.acts === 'moveBooked') {
      const recordId = await made(step);
      const done = catalog.find(
        ({ operationId }) => operationId === step.operationId,
      )!.effect as unknown as {
        readonly entity: { readonly targetId: string };
        readonly stateFieldId: string;
        readonly fromStateId: string;
        readonly toStateId: string;
      };
      if (!recordId) continue;
      const unit = { entityId: done.entity.targetId, recordId };
      const back = catalog.find(
        ({ lifecycle, effect }) =>
          lifecycle === 'active' &&
          effect.kind === 'transitionStateEffect' &&
          effect.entity.targetId === unit.entityId &&
          effect.fromStateId === done.toStateId &&
          effect.toStateId === done.fromStateId,
      );
      const state = (await cellsOf(read, unit, [done.stateFieldId]))[
        done.stateFieldId
      ];
      if (state !== done.toStateId || !back)
        return stop(
          `${namedRecord(unit)} was moved since, so this cannot be taken back. Bring it back to ${labelOf(view, 'states', done.toStateId)} first.`,
        );
      moves.push({
        operationId: back.operationId,
        ...unit,
        expectedRevision: (await revisionOf(read, unit, 'asItIs'))!,
        label: labelOf(view, 'states', done.fromStateId),
      });
    }
    if (step.acts === 'addLine') {
      const recordId = await made(step);
      const archive = catalog.find(
        ({ lifecycle, effect }) =>
          lifecycle === 'active' &&
          effect.kind === 'archiveRecordEffect' &&
          effect.entity.targetId === step.targetEntityId,
      );
      const line = { entityId: step.targetEntityId, recordId: recordId ?? '' };
      const expectedRevision =
        recordId && (await revisionOf(read, line, 'asItIs'));
      if (archive && expectedRevision)
        removes.push({
          operationId: archive.operationId,
          ...line,
          expectedRevision,
        });
    }
  }
  // STAGE-BILLS-1: what its steps drafted and nothing issued since.
  const drafted = await draftsOf(
    read,
    press,
    steps,
    invoices,
    record,
    company,
    mayRead,
  );
  removes.push(...drafted.removes);
  const identities = slips.flatMap((slip) =>
    slip.identities.map((one) => ({
      tenantId: scope.tenantId,
      environmentId: scope.environmentId,
      legalEntityId: company,
      ...one,
    })),
  );
  // The list took them before its rows (`keysOfTakeBack`). One that is new
  // since is not waited for with those rows in hand: it is tried again.
  let held =
    !identities.length || (await holdsStockIdentities(client, identities));
  for (const customer of [...new Set(customers)].sort())
    held &&= (
      await client.query<{ held: boolean }>(
        'SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS held',
        [counterpartyLockText(scope, company, customer)],
      )
    ).rows[0]!.held;
  if (!held)
    throw Object.assign(new Error('ledger.planBusy'), { code: '55P03' });
  await under(() =>
    lockStepRecords(
      client,
      storage,
      scope,
      [record, ...invoices, ...slips, ...moves, ...removes],
      slips.flatMap(({ identities }) =>
        identities.map(({ locationId }) => ({
          entityId: storage.entities.find(({ entityId }) =>
            entityId.endsWith(':entity.location'),
          )!.entityId,
          recordId: locationId,
        })),
      ),
      // The list holds them already (`keysOfTakeBack`).
      'never',
    ),
  );
  // Read before the locks: whoever was faster is seen now.
  for (const one of [...invoices, ...moves, ...removes])
    if ((await revisionOf(read, { ...one, company })) !== one.expectedRevision)
      return stop(
        'Somebody changed a part of it at this moment. Nothing was undone. Try again.',
      );
  const charged = await chargedLines(read, record, company);
  await refuseUsed(read, company, invoices, charged, mayRead);
  await refuseCredited(read, company, invoices, press.at, charged, mayRead);
  return {
    digest: digestOf({
      press: press.key,
      invoices,
      slips,
      moves,
      removes,
      // LOST-SAYS-1: a list that ended no booking has none, and says so.
      ...(loss ? { loss } : {}),
      ...(stays.length ? { stays } : {}),
    } as never),
    invoices,
    slips,
    moves,
    removes,
    ...(loss ? { loss } : {}),
    ...(stays.length ? { stays } : {}),
    ...(drafted.says.length ? { says: drafted.says } : {}),
    company,
  };
}

interface PressedStep {
  readonly stepId: string;
  readonly operationId: string;
}
/** How a step ends that is about another record's own stage. */
const MOVES = new Set<string | null>([
  'moved',
  'alreadyMoved',
  'notMoved',
  'stillHeld',
  'letGo',
  'goesOn',
]);

/** STAGE-BILLS-1: the lines of a bill that this step of a press supplied. */
const suppliedBy = async (
  client: PoolClient,
  press: Pick<EarlierPress, 'key' | 'principal'>,
  step: CompiledLinkedStep,
) =>
  (
    await client.query<{
      line_id: string;
      item_id: string;
      issued: boolean;
      released: boolean;
      company: string;
    }>(
      `SELECT s.line_id::text, s.item_id::text, s.issued, s.released, origin.legal_entity_id::text AS company
         FROM platform.open_item_supplied_by_receipt($1,$2,$3) s
         JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.item_id=s.item_id`,
      [
        press.principal,
        step.operationId,
        stepRequestKey(press.key, step.stepId),
      ],
    )
  ).rows;

const CANNOT_REMOVE =
  'What it drafted cannot be taken off its bill here. Remove it from the draft by hand first.';

type ReceiptLine = Awaited<ReturnType<typeof suppliedBy>>[number] & {
  readonly makes: string | undefined;
};

/** Resolve the whole receipt before locking or naming any of its bills.
 * A step may also know the type it makes. It cannot settle a disagreement
 * between that type and the rows still present. */
export async function billsOfReceipt(
  {
    client,
    storage,
    view,
    under,
  }: Pick<PressStepRead, 'client' | 'storage' | 'view' | 'under'>,
  company: string,
  receipts: readonly ReceiptLine[],
) {
  const types = invoiceTypesOf(view.projections.operation.payload, '');
  const made = new Map<string, Set<string>>();
  const owners = new Map<string, string>();
  if (!receipts.length) return { made, owners };
  if (receipts.some((row) => row.company !== company))
    return stop(CANNOT_REMOVE);
  const active = receipts.filter(({ released }) => !released);
  const matches = await under(() =>
    suppliedBills(
      client,
      storage,
      types,
      company,
      active.map(({ line_id }) => line_id),
    ),
  );
  for (const { line_id, item_id, makes } of active) {
    const match = matches.get(line_id);
    if (!match || match.itemId !== item_id) return stop(CANNOT_REMOVE);
    const type = match.binding.item.entityId;
    if (
      (makes && makes !== type) ||
      (owners.has(item_id) && owners.get(item_id) !== type)
    )
      return stop(CANNOT_REMOVE);
    if (!match.live) continue;
    owners.set(item_id, type);
    const of = made.get(item_id) ?? new Set<string>();
    of.add(line_id);
    made.set(item_id, of);
  }
  return { made, owners };
}

async function linesOfPress(
  client: PoolClient,
  press: Pick<EarlierPress, 'key' | 'principal'>,
  steps: readonly CompiledLinkedStep[],
) {
  const rows: ReceiptLine[] = [];
  for (const step of steps)
    if (step.operationKind === 'action' && !step.madeBy)
      for (const row of await suppliedBy(client, press, step))
        rows.push({ ...row, makes: step.makes });
  return rows;
}

/** The bills of a press that are drafts still, and its lines on them, to be
 * locked. `draftsOf` reads them again under the locks. */
async function draftedBy(
  read: PressStepRead,
  press: Pick<EarlierPress, 'key' | 'principal'>,
  steps: readonly CompiledLinkedStep[],
  company: string,
): Promise<{
  readonly bills: readonly PressedRecord[];
  readonly lines: readonly PressedRecord[];
}> {
  const receipts = await linesOfPress(read.client, press, steps);
  const { made, owners } = await billsOfReceipt(
    read,
    company,
    receipts.filter(({ issued }) => !issued),
  );
  const bills: PressedRecord[] = [];
  const lines: PressedRecord[] = [];
  for (const { item } of invoiceTypesOf(
    read.view.projections.operation.payload,
    '',
  ))
    for (const [id, ids] of made) {
      if (owners.get(id) !== item.entityId) continue;
      bills.push({ entityId: item.entityId, recordId: id });
      for (const recordId of ids)
        lines.push({ entityId: item.lines!.entityId, recordId });
    }
  return { bills, lines };
}

/**
 * STAGE-BILLS-1: the draft lines the steps of a press put on a bill, each with
 * the ordinary Remove of its type, and the draft itself where nothing else
 * stands on it. What was issued since is never touched: it is said by number.
 */
async function draftsOf(
  read: PressStepRead,
  press: Pick<EarlierPress, 'key' | 'principal'>,
  steps: readonly CompiledLinkedStep[],
  voided: readonly PressedRecord[],
  record: { readonly entityId: string; readonly recordId: string },
  company: string,
  mayRead: MayRead,
): Promise<{
  readonly removes: readonly TakeBackPlan['removes'][number][];
  readonly says: readonly string[];
}> {
  const { client, storage, view, under } = read;
  const catalog = catalogOf(view);
  const types = invoiceTypesOf(view.projections.operation.payload, '');
  const receipts = await linesOfPress(client, press, steps);
  const { made, owners } = await billsOfReceipt(read, company, receipts);
  const removes: TakeBackPlan['removes'][number][] = [];
  const says: string[] = [];
  const remove = async (entityId: string, recordId: string) => {
    const archive = catalog.find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'archiveRecordEffect' &&
        effect.entity.targetId === entityId,
    );
    const expectedRevision = await revisionOf(
      read,
      { entityId, recordId, company },
      'asItIs',
    );
    if (!archive || !expectedRevision) return stop(CANNOT_REMOVE);
    removes.push({
      operationId: archive.operationId,
      entityId,
      recordId,
      expectedRevision,
    });
  };
  for (const [recordId, lines] of [...made].sort(([a], [b]) =>
    a < b ? -1 : 1,
  ))
    for (const { item } of types) {
      if (!item.lines || owners.get(recordId) !== item.entityId) continue;
      if (
        voided.some(
          (one) => one.entityId === item.entityId && one.recordId === recordId,
        )
      )
        continue;
      const entity = (id: string) =>
        storage.entities.find(({ entityId }) => entityId === id)!;
      const column = (of: string, id: string) =>
        identifier(
          entity(of).columns.find((c) => c.canonicalFieldId === id)
            ?.physicalName ??
            entity(of).derivedStateFields.find((d) => d.fieldId === id)
              ?.physicalName ??
            storage.relations.find((r) => r.relationId === id)!.relationColumn
              .physicalName,
        );
      const { rows } = await under(() =>
        client.query<{ id: string; draft: boolean; number: string | null }>(
          `SELECT l.record_id::text AS id, h.${column(item.entityId, item.stateFieldId)}::text = $2 AS draft,
                  h.${column(item.entityId, item.numberFieldId)}::text AS number
             FROM ${fulfillmentTable(entity(item.entityId))} h
             JOIN ${fulfillmentTable(entity(item.lines!.entityId))} l
               ON (l.tenant_id, l.environment_id, l.${column(item.lines!.entityId, item.lines!.relationId)})
                = (h.tenant_id, h.environment_id, h.record_id)
            WHERE h.tenant_id=$3 AND h.environment_id=$4 AND h.record_id=$1
              AND h.legal_entity_id=$5 AND l.legal_entity_id=$5
              AND h.archived_at IS NULL AND l.archived_at IS NULL
            ORDER BY l.record_id`,
          [
            recordId,
            item.states.draft,
            read.scope.tenantId,
            read.scope.environmentId,
            company,
          ],
        ),
      );
      const mine = rows.filter(({ id }) => lines.has(id));
      if (mine.length !== lines.size) return stop(CANNOT_REMOVE);
      if (!rows[0]!.draft) {
        // Void since, or credited in full: nothing of it stands, whether or
        // not it may be billed again, so nothing is in the way.
        // Asked of the lines themselves: a step may bill a linked record.
        const { stands } = await under(() =>
          whatStandsOf({ client, storage, view, company }, [...lines]),
        );
        if ([...lines].some(stands))
          await stopNamed(
            `What it billed was issued since, on ${rows[0]!.number ?? 'a bill'}. Void that bill first, or credit it, then take this back.`,
            new Set([item.entityId]),
            company,
            mayRead,
          );
        continue;
      }
      for (const { id } of mine) await remove(item.lines.entityId, id);
      const whole = mine.length === rows.length;
      if (whole) await remove(item.entityId, recordId);
      says.push(
        whole
          ? 'The draft bill it made is removed. Nothing was issued, and all of it can be billed again.'
          : `${mine.length === 1 ? 'The line it put' : `The ${String(mine.length)} lines it put`} on a draft bill ${mine.length === 1 ? 'is' : 'are'} taken off. The other lines of that draft stay, and it can be issued once its button is pressed again.`,
      );
    }
  // Drafted anew by a button, corrected or moved since: never left in silence.
  if (receipts.length) {
    const gone = new Set([...made.values()].flatMap((lines) => [...lines]));
    if (
      (await draftLinesOf({ ...read, company }, record)).some(
        ({ line }) => !gone.has(line),
      )
    )
      says.push(
        'Something of this record stays on a draft bill: it was put there by another press. Look at that draft, and remove it there if it is not to be billed.',
      );
  }
  return { removes, says };
}

/** The steps of today are those of the press: whatever else it did, by a step
 * the owner took out or changed since, would stay and nobody would be told. */
async function refuseOtherSteps(
  { client, scope, view }: PressStepRead,
  press: {
    readonly key: string;
    readonly principal: string;
    readonly release: string;
    readonly document: string;
  },
  operationId: string,
  steps: readonly CompiledLinkedStep[],
): Promise<readonly PressedStep[]> {
  if (press.release === view.release.releaseId) return steps;
  // The list as it was, from the release the action was pressed in, and which
  // of its steps left a receipt.
  const { rows } = await client.query<{
    steps: readonly PressedStep[] | null;
  }>('SELECT north_star_internal.pressed_steps($1,$2) AS steps', [
    press.release,
    operationId,
  ]);
  const pressed = rows[0]?.steps;
  const endsBooking = steps.some(({ acts }) => acts === 'endLost');
  const known = new Set(
    steps.map((step) => `${step.operationId} ${step.stepId}`),
  );
  const others = (pressed ?? []).filter(
    (step) => !known.has(`${step.operationId} ${step.stepId}`),
  );
  const { rows: ran } = await client.query(
    `SELECT 1 FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)
        AND (action_id,idempotency_key::text) IN (SELECT * FROM unnest($4::text[],$5::text[])) LIMIT 1`,
    [
      scope.tenantId,
      scope.environmentId,
      press.principal,
      others.map((step) => step.operationId),
      others.map((step) => stepRequestKey(press.key, step.stepId)),
    ],
  );
  // LOST-SAYS-1: a hand-over or a move of another record leaves no receipt of
  // its own: the press's own change document says that it was done.
  const ended = await storedSteps(
    client,
    scope,
    press.document,
    others.map(({ stepId }) => stepId),
  );
  if (
    !pressed ||
    ran.length ||
    [...ended.values()].some(
      ({ outcome }) =>
        outcome !== 'started' &&
        // A loss cannot be taken back by hand: `whatStays` names the record.
        !(endsBooking && MOVES.has(outcome)),
    )
  )
    return stop(
      'The steps of that action were changed in Customize since it was pressed, so it cannot be taken back in one press. Undo each part by hand.',
    );
  return pressed;
}

/** The button that drafts the return of a slip that `take` made. */
function putBackOperation(
  catalog: readonly RegisteredOperationDefinition[],
  take: RegisteredOperationDefinition,
): string | undefined {
  const back =
    'lineStock' in take ? take.lineStock?.return.returnOperation : undefined;
  const entity = (
    catalog.find(({ operationId }) => operationId === back) as
      | { readonly documentPosting?: { readonly header: { entity: string } } }
      | undefined
  )?.documentPosting?.header.entity;
  return catalog.find(
    (op) =>
      op.lifecycle === 'active' &&
      op.effect.kind === 'registeredCapabilityEffect' &&
      op.effect.capability.targetId === LINE_STOCK_DRAFT_CAPABILITY &&
      op.effect.moves?.some(({ entityId }) => entityId === entity) &&
      op.operationId !== take.operationId,
  )?.operationId;
}

/** LOST-UNIT-2: a line a price rule charged this record on an issued invoice,
 * with its days in words. */
interface ChargedLine {
  readonly documentId: string;
  readonly documentType: string;
  readonly currency: string;
  readonly days: string;
}
/** Every one that stands, also of a rule that is gone since. */
async function chargedLines(
  { client, view }: PressStepRead,
  record: { readonly entityId: string; readonly recordId: string },
  company: string,
): Promise<ReadonlyMap<string, ChargedLine>> {
  const found = new Map<string, ChargedLine>();
  const plans = billingPlansIn(view.projections.surface.payload).filter(
    ({ bindings }) => bindings?.drafts,
  );
  const [first] = plans;
  if (!first) return found;
  const asked = new Set(plans.map(({ id }) => id));
  for (const plan of asked) {
    const { rows } = await client.query<{
      state: {
        readonly livePlans: readonly string[];
        readonly lines: readonly {
          readonly lineId: string;
          readonly documentId: string;
          readonly issued: boolean;
          readonly released: boolean;
          readonly periodStart: string;
          readonly periodEnd: string;
          readonly currency: string;
        }[];
      };
    }>('SELECT platform.billing_coverage_state($1,$2,$3,$4) AS state', [
      company,
      record.entityId,
      record.recordId,
      plan,
    ]);
    const { livePlans, lines } = rows[0]!.state;
    for (const one of livePlans) asked.add(one);
    const own = plans.find(({ id }) => id === plan) ?? first;
    const zone = own.bindings!.agreedInterval?.zone ?? 'UTC';
    for (const line of lines)
      if (line.issued && !line.released)
        found.set(line.lineId, {
          documentId: line.documentId,
          documentType: own.bindings!.drafts!.documentEntityId,
          currency: line.currency,
          days: periodInWords(zone, {
            periodStart: new Date(line.periodStart).toISOString(),
            periodEnd: new Date(line.periodEnd).toISOString(),
          }),
        });
  }
  return found;
}
/** Whether the person who presses may read records of a type here. */
type MayRead = (entityId: string, company: string) => Promise<boolean>;
/** What stands in the way of an undo, for who may read all of it by its
 * numbers, amounts and days; for anybody else that there is something. */
async function stopNamed(
  sentence: string,
  about: ReadonlySet<string>,
  company: string,
  mayRead: MayRead,
): Promise<never> {
  for (const entityId of about)
    if (!(await mayRead(entityId, company)))
      return stop(
        'What this action billed was used or credited since, so it cannot be taken back. Nothing was undone. Ask somebody who may read the invoices and what is used on them.',
      );
  return stop(sentence);
}

/** Rule 6: an invoice of the press that money was used on, or that a credit
 * takes lines of, is not made void: what relies on it is named, with the way
 * out. The void asks once more under its own locks. */
async function refuseUsed(
  read: PressStepRead,
  company: string,
  invoices: TakeBackPlan['invoices'],
  charged: ReadonlyMap<string, ChargedLine>,
  mayRead: MayRead,
): Promise<void> {
  const { client, storage, view, scope, under } = read;
  const items = catalogOf(view).flatMap((op) =>
    'openItem' in op && op.openItem ? [op.openItem] : [],
  );
  const link = (entity: Entity, relationId: string) =>
    identifier(
      storage.relations.find(
        (one) =>
          one.relationId === relationId &&
          one.sourceEntityId === entity.entityId,
      )!.relationColumn.physicalName,
    );
  /** The live rows that name a record by a link. */
  const naming = async (
    entityId: string,
    relationId: string,
    recordId: string,
    of?: string,
  ) => {
    const entity = entityOf(storage, entityId);
    const { rows } = await under(() =>
      client.query<{ id: string }>(
        `SELECT DISTINCT ${of ? link(entity, of) : identifier(entity.recordIdentity.column)}::text AS id FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${link(entity, relationId)}=$3 AND ${identifier(entity.archive.archivedAtColumn)} IS NULL ORDER BY 1`,
        [scope.tenantId, scope.environmentId, recordId],
      ),
    );
    return rows.map(({ id }) => id);
  };
  for (const invoice of invoices) {
    const found: string[] = [];
    const about = new Set([invoice.entityId]);
    const uses = new Set<string>();
    for (const binding of items) {
      if (
        binding.bindingVersion !== 'openItem.apply/v1' ||
        binding.target.entityId !== invoice.entityId ||
        uses.has(binding.application.entityId)
      )
        continue;
      const { application, source } = binding;
      uses.add(application.entityId);
      for (const recordId of await naming(
        application.entityId,
        application.targetRelationId,
        invoice.recordId,
        application.sourceRelationId,
      )) {
        const cells = await cellsOf(
          read,
          { entityId: source.entityId, recordId },
          [source.numberFieldId],
        );
        about.add(source.entityId);
        found.push(
          `${cells[source.numberFieldId] ?? 'a payment'} is used on it`,
        );
      }
    }
    const lines = items.flatMap((binding) =>
      'item' in binding &&
      binding.item.entityId === invoice.entityId &&
      binding.item.lines
        ? [binding.item.lines]
        : [],
    )[0];
    const credits = lines
      ? await creditLinesOn(
          client,
          {
            storage,
            operations: (
              view.projections.operation.payload as { operations: unknown }
            ).operations,
            scope: { ...scope, company },
          },
          invoice.entityId,
          await naming(lines.entityId, lines.relationId, invoice.recordId),
        )
      : [];
    for (const { entityId, number, lineId, cents } of credits) {
      const line = charged.get(lineId);
      about.add(entityId);
      found.push(
        `credit ${number} takes back ${line ? `${line.currency} ${centsText(cents)} of ${line.days}` : `${centsText(cents)} of a line of it`}`,
      );
    }
    if (found.length)
      await stopNamed(
        `Invoice ${invoice.number} cannot be made void: ${[...new Set(found)].join('; ')}. Release what is used on it and void its credits first. Nothing was undone.`,
        about,
        company,
        mayRead,
      );
  }
}

/** Rule 15: rent of this record on another invoice that was credited since the
 * press. After the undo that time would be owed again and nobody would bill it. */
async function refuseCredited(
  read: PressStepRead,
  company: string,
  invoices: readonly { readonly recordId: string }[],
  since: Date,
  charged: ReadonlyMap<string, ChargedLine>,
  mayRead: MayRead,
): Promise<void> {
  const { client, storage, view, scope } = read;
  const own = new Set(invoices.map(({ recordId }) => recordId));
  const others = [...charged].filter(
    ([, { documentId }]) => !own.has(documentId),
  );
  const said: string[] = [];
  const about = new Set<string>();
  const numbers = new Set<string>();
  for (const type of new Set(others.map(([, one]) => one.documentType))) {
    const numberField = catalogOf(view).flatMap((op) =>
      'openItem' in op &&
      op.openItem &&
      'item' in op.openItem &&
      op.openItem.item.entityId === type
        ? [op.openItem.item.numberFieldId]
        : [],
    )[0];
    const credits = await creditLinesOn(
      client,
      {
        storage,
        operations: (
          view.projections.operation.payload as { operations: unknown }
        ).operations,
        scope: { ...scope, company },
      },
      type,
      others.flatMap(([lineId, one]) =>
        one.documentType === type ? [lineId] : [],
      ),
    );
    for (const { entityId, recordId, number, lineId, cents } of credits) {
      // It took the line back when it was issued; that it was used later, or
      // changed otherwise, gives nothing back a second time.
      const after = await client.query(
        `SELECT FROM platform.trust_business_change_documents
          WHERE (tenant_id,environment_id,record_type,record_id)=($1,$2,$3,$4) AND recorded_at>$5
            AND action_id=ANY($6::text[]) LIMIT 1`,
        [
          scope.tenantId,
          scope.environmentId,
          entityId,
          recordId,
          since,
          issuesOf(view, entityId),
        ],
      );
      if (!after.rowCount) continue;
      about.add(entityId);
      about.add(type);
      const line = charged.get(lineId)!;
      const invoice =
        numberField &&
        (
          await cellsOf(read, { entityId: type, recordId: line.documentId }, [
            numberField,
          ])
        )[numberField];
      numbers.add(number);
      said.push(
        `credit ${number} gave back ${line.currency} ${centsText(cents)} of invoice ${invoice ?? 'without a number'}, ${line.days}`,
      );
    }
  }
  if (said.length)
    await stopNamed(
      `This cannot be taken back: since then ${said.join('; ')}. After taking it back that time would be owed again and nobody would bill it. Void ${[...numbers].map((number) => `credit ${number}`).join(' and ')} first.`,
      about,
      company,
      mayRead,
    );
}
/** The actions that issue records of a type. */
const issuesOf = (view: RequestRuntimeView, entityId: string) =>
  catalogOf(view).flatMap((op) =>
    'openItem' in op &&
    isOpenItemIssue(op.openItem) &&
    op.openItem.item.entityId === entityId
      ? [op.operationId]
      : [],
  );

/** The one plan of both entries, before the first of them. */
export const planTakeBack = (
  { client, scope, view }: PressStepRead,
  company: string,
  plan: {
    readonly invoices: readonly { readonly recordId: string }[];
    readonly slips: readonly { readonly transactionId?: string }[];
  },
): Promise<void> =>
  plan.invoices.length && plan.slips.length
    ? planJournalMirrors(client, scope, view.release.releaseId, {
        companyId: company,
        invoices: plan.invoices.map(({ recordId }) => recordId),
        slips: plan.slips.map(({ transactionId }) => transactionId!),
      })
    : Promise.resolve();

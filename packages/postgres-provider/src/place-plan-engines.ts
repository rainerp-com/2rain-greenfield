/**
 * ROUTES-3B: a place in a trip for one more stop, and new times for what a trip
 * has booked, behind buttons of a company's own (`fitIn`, `bookNewTimes`).
 * Every write is the ordinary one of its record or booking, with its own right
 * and history; here is only what they are asked, and that all or none is done.
 *
 * One transaction, in this order, for the review (which undoes it) and for the
 * yes alike: 1. the booking through its own door, whose order of locks everybody
 * follows; 2. the trip, its stops and the new one, held for writing, and what
 * they link to, held still; 3. everything is read anew and has to be what was
 * read; 4. the edits; 5. what stands then has to hold. Nobody waits.
 */
import { setImmediate as others, setTimeout } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';

import { canonicalize } from '@north-star/canonical-model';
import { bookingStateLimit } from '../../canonical-model/src/booking.js';
import { dateTimeWriteAt } from '../../canonical-model/src/date-time-field.js';
import type { EngineRests } from '../../canonical-model/src/engine-sources.js';
import { changeableLinks } from '../../canonical-model/src/link-set.js';
import {
  boundPlacePlans,
  planRests,
  type BoundPlacePlan,
} from '../../canonical-model/src/place-plan.js';
import {
  leastDetour,
  placedAt,
  placing,
  workGaps,
  type PlanOrderEdit,
} from '../../canonical-model/src/place-plan-fit.js';
import {
  minutesWords,
  planTrip,
  tripHolds,
  type PlannedTrip,
  type PlanStopRow,
} from '../../canonical-model/src/place-plan-route.js';
import { routeExplains } from '../../canonical-model/src/route-source.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { ownerDatesOf } from '../../runtime/src/booking-dates.js';
import { datesFollow } from '../../runtime/src/booking-dates-follow.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../runtime/src/record-follows.js';
import {
  personFacingRefusal,
  refusalCode,
} from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  ownerDatesUpdate,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type RegisteredOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { companyDays, type CompanyDay } from './condition-sql.js';
import type { LinkChangeGateway } from './link-change-gateway.js';
import { dueStorage } from './meter-readings.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { fieldLabel } from './page-labels.js';
import {
  momentWords,
  readStops,
  readTripRows,
  TooManyStops,
  type TripBooking,
  type TripRow,
} from './place-plan-read.js';
import { holdPlanLinks } from './plan-holds-fact.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { storageOf } from './release-payload.js';
import {
  withoutReadSnapshot,
  withTrustedRequestRead,
} from './request-context.js';
import type {
  FormReceipts,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

/** The places a person is offered. */
const OFFERED = 5;
/** Of the best places, how many are tried with what is booked. */
const TRIED = 8;
/** How often a press is tried that meets a row somebody holds. */
const TRIES = 4;
/** The trips told of that it does not fit into. */
const TOLD = 10;
/** Stops looked at, over all trips and places, in one look: some six seconds
 * (the record measured 0.6 for a tenth of it). Then it says how many trips it looked at. */
export const FIT_BUDGET = 400_000;

export interface PlacePlanEngineOptions {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly links: Pick<LinkChangeGateway, 'preview' | 'confirm'>;
  readonly receipts: FormReceipts;
  /** Whether the person may be told all that rests on this. */
  readonly mayRead: (
    view: RequestRuntimeView,
    rests: EngineRests,
    company: string,
  ) => Promise<boolean>;
}
type View = Parameters<SemanticOperationGateway['invoke']>[0];
type Clock = (second: number) => string;

/** A refusal of this act, thrown out of its transaction. */
class PlaceRefused extends Error {
  constructor(
    readonly reason: string,
    readonly sentence?: string,
  ) {
    super(reason);
  }
}
/** A row was not free at that moment, and the whole transaction went back. */
const heldBySomebody = (error: unknown): boolean => {
  for (let e = error, depth = 0; e && depth < 5; depth += 1) {
    if ((e as { code?: unknown }).code === '55P03') return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
};
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

/** New times for one booking of the trip. */
interface Move {
  readonly booking: TripBooking;
  readonly from: number;
  readonly until: number;
}
/** All that is done at once. */
interface Doing {
  readonly plan: BoundPlacePlan;
  readonly company: string;
  readonly tripId: string;
  readonly moves: readonly Move[];
  readonly work: {
    readonly id: string;
    readonly at: number;
    readonly orders: readonly PlanOrderEdit[];
  } | null;
}
/** What the change of the link was read as; the yes does exactly that again. */
type LinkRead = Extract<
  Awaited<ReturnType<LinkChangeGateway['preview']>>,
  { kind: 'preview' }
>['confirmation'];
/** A date of the trip itself that follows what is booked. */
interface OwnDate {
  readonly fieldId: string;
  /** Null: empty; undefined: this person may not see it. */
  readonly now: number | null | undefined;
  readonly becomes: number | null | undefined;
}
interface Done {
  /** Everything that was read under the locks, canonical. */
  readonly facts: string;
  /** Its own dates, now and then; none: they stay as they are. */
  readonly dates: readonly OwnDate[];
  readonly link: LinkRead | null;
  readonly after: PlannedTrip;
}
const minute = (second: number, up: boolean) =>
  Math[up ? 'ceil' : 'floor'](second / 60) * 60;
const iso = (second: number) => new Date(second * 1_000).toISOString();

export function placePlanEngines(
  options: PlacePlanEngineOptions,
): readonly StepEngine[] {
  const { pool, operationGateway, mediation, queryGateway } = options;

  const catalogOf = (view: RequestRuntimeView) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).filter(
      ({ lifecycle }) => lifecycle === 'active',
    );
  const planOf = (
    view: RequestRuntimeView,
    fits: (plan: BoundPlacePlan) => boolean,
  ) => boundPlacePlans(view.projections.surface.payload).find(fits) ?? null;
  const ofWork = (view: RequestRuntimeView, thing: StepThing) =>
    planOf(view, (plan) => plan.entityId === thing.entityId);
  const ofTrip = (view: RequestRuntimeView, thing: StepThing) =>
    planOf(
      view,
      (plan) =>
        plan.tripEntityId === thing.entityId && (plan.books?.length ?? 0) > 0,
    );

  /** Read as the tables stand, for one company; the rights are asked before. */
  const looking = async <T>(
    view: RequestRuntimeView,
    company: string,
    work: (
      client: PoolClient,
      storage: StorageTargetPayloadV1,
      day: CompanyDay,
    ) => Promise<T>,
  ): Promise<T> => {
    const storage = await storageOf(pool, view);
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () =>
          work(client, storage, (await companyDays(client, [company]))[0]!),
        ),
    );
  };

  const updateOf = (view: RequestRuntimeView, plan: BoundPlacePlan) =>
    ownerDatesUpdate(
      parsePinnedOperationCatalog(view.projections.operation.payload),
      plan.entityId,
      [plan.orderFieldId],
    );
  const linkOf = (view: RequestRuntimeView, plan: BoundPlacePlan) =>
    changeableLinks(view.projections.operation.payload).find(
      ({ entityId, relationId, place }) =>
        entityId === plan.entityId &&
        relationId === plan.tripRelationId &&
        !place,
    );
  /** What changes the times of these bookings: one act for each set, one for
   * each that was booked alone. */
  const actsOf = (view: RequestRuntimeView, moves: readonly Move[]) => {
    const all = catalogOf(view).flatMap((op) =>
      'booking' in op && op.booking?.operation === 'changeInterval'
        ? [{ op, booking: op.booking }]
        : [],
    );
    const sets = new Map<string, Move[]>();
    for (const move of moves)
      sets.set(move.booking.groupId ?? move.booking.bookingId, [
        ...(sets.get(move.booking.groupId ?? move.booking.bookingId) ?? []),
        move,
      ]);
    return [...sets.values()].map((members) => {
      const [{ booking }] = members as [Move];
      const act = all.find(({ booking: b }) =>
        booking.groupId === null
          ? b.bindingVersion === 'booking.commitment/v1' &&
            b.kind === 'unit' &&
            b.slotId === booking.slotId
          : b.bindingVersion === 'booking.exactSet/v1' &&
            b.setId === booking.setId &&
            members.every((one) => b.slots.includes(one.booking.slotId)),
      );
      if (!act)
        throw new PlaceRefused(
          'noTimes',
          booking.groupId === null
            ? undefined
            : 'What goes along was booked together, and the times of what is booked together cannot be changed here. Say so of the set in Customize first.',
        );
      return { ...act, members };
    });
  };
  const named = (plan: BoundPlacePlan, { slotId }: TripBooking) =>
    !!plan.books?.some((one) => one.slotId === slotId);
  /** What the plan names of the bookings, and what was booked with it. */
  const alongOf = (plan: BoundPlacePlan, { bookings }: TripRow) => {
    const own = bookings.filter((one) => named(plan, one));
    const groups = new Set(own.flatMap(({ groupId }) => groupId ?? []));
    return bookings.filter(
      (one) => own.includes(one) || groups.has(one.groupId ?? ''),
    );
  };
  /** Of the two dates of a role that is not named, the ones that a named role
   * of this trip writes as well: the record has one of each, so what is booked
   * by it moves along. The same hours alone are no such thing. */
  const sharedDates = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    row: TripRow,
    booking: TripBooking,
  ): { readonly start: boolean; readonly end: boolean } => {
    const own = named(plan, booking)
      ? null
      : ownerDatesOf(view, booking.slotId);
    const others = own
      ? row.bookings.flatMap(
          (one) => (named(plan, one) && ownerDatesOf(view, one.slotId)) || [],
        )
      : [];
    return {
      start: others.some((one) => one.start === own?.start),
      end: others.some((one) => one.end === own?.end),
    };
  };
  /** The booking moves with these times. `grows`: all that goes along, and
   * never shorter than it is. Else what the plan names, and who stands by the
   * same dates of the record: whoever else was booked with it for a whole
   * shift keeps that, and a start that has passed stays. */
  const movesFor = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    row: TripRow,
    begins: number,
    ends: number,
    grows: boolean,
  ): Move[] => {
    const [from, until] = [minute(begins, false), minute(ends, true)];
    const past = row.trip.booked?.now ?? 0;
    const starts = ({ from: at }: TripBooking) => (at <= past ? at : from);
    const along = alongOf(plan, row);
    // Nobody follows a named role that stays as it is.
    const goes = along.some(
      (one) =>
        named(plan, one) && (starts(one) !== one.from || until !== one.until),
    );
    const all = along.map((booking): Move => {
      if (grows)
        return {
          booking,
          from: Math.min(from, booking.from),
          until: Math.max(until, booking.until),
        };
      if (named(plan, booking))
        return { booking, from: starts(booking), until };
      const shared = sharedDates(view, plan, row, booking);
      return {
        booking,
        from: goes && shared.start ? starts(booking) : booking.from,
        until: goes && shared.end ? until : booking.until,
      };
    });
    const moved = ({ booking, from: a, until: b }: Move) =>
      a !== booking.from || b !== booking.until;
    // A set moves as one: all its members are named, also one that stays.
    return all.filter(
      (one) =>
        moved(one) ||
        (one.booking.groupId !== null &&
          all.some(
            (other) =>
              other.booking.groupId === one.booking.groupId && moved(other),
          )),
    );
  };

  /** Why one more stop may not go into these trips, by trip: it has left, by
   * the clock of the database, or it stands in a stage in which what it booked
   * may not be moved, also where no booking would change. Asked for the list,
   * for the place that was chosen, and once the trip is held. */
  const closedTo = async (
    view: RequestRuntimeView,
    client: PoolClient,
    storage: StorageTargetPayloadV1,
    plan: BoundPlacePlan,
    company: string,
    trips: readonly TripRow[],
  ): Promise<ReadonlyMap<string, 'left' | 'out'>> => {
    const limits = new Map(
      catalogOf(view).flatMap((op) =>
        'booking' in op &&
        op.booking?.bindingVersion === 'booking.commitment/v1' &&
        op.booking.operation === 'changeInterval'
          ? [[op.booking.slotId, bookingStateLimit(op.precondition)] as const]
          : [],
      ),
    );
    const at = dueStorage(storage, plan.tripEntityId);
    const fields = [
      ...new Set([...limits.values()].flatMap((one) => one?.fieldId ?? [])),
    ].filter((id) =>
      storage.entities.some(
        ({ entityId, columns, derivedStateFields }) =>
          entityId === plan.tripEntityId &&
          (columns.some(({ canonicalFieldId }) => canonicalFieldId === id) ||
            derivedStateFields.some(({ fieldId }) => fieldId === id)),
      ),
    );
    const { rows } = await client.query<{
      id: string;
      now: string;
      stages: (string | null)[];
    }>(
      `SELECT r.${at.id}::text AS id, floor(extract(epoch FROM clock_timestamp()))::bigint::text AS now,
              ARRAY[${fields.map((id) => `r.${at.column(id)}::text`).join(', ')}]::text[] AS stages
         FROM ${at.table} r WHERE ${at.live('r')} AND r.${at.id} = ANY($2::uuid[])`,
      [company, trips.map(({ trip }) => trip.id)],
    );
    const stands = new Map(rows.map((one) => [one.id, one]));
    return new Map(
      trips.flatMap((row): (readonly [string, 'left' | 'out'])[] => {
        const { id, leaves } = row.trip;
        const now = stands.get(id);
        if (!now || (leaves !== null && leaves <= Number(now.now)))
          return [[id, 'left']];
        const held = alongOf(plan, row).some(({ slotId }) => {
          const limit = limits.get(slotId);
          // None is no limit; one that cannot be read is no yes.
          if (limit === undefined) return limits.has(slotId);
          return (
            limit !== null &&
            !limit.states.includes(
              now.stages[fields.indexOf(limit.fieldId)] ?? '',
            )
          );
        });
        return held ? [[id, 'out']] : [];
      }),
    );
  };
  const closedWords = (
    plan: BoundPlacePlan,
    row: TripRow,
    why: 'left' | 'out',
  ) =>
    `“${titleOf(plan, row)}” ${
      why === 'left'
        ? 'has left already.'
        : 'stands in a stage in which what it booked may not be moved.'
    }`;

  /** The trip as this person's own read answers it. */
  const recordOf = async (
    view: RequestRuntimeView,
    { readBackQueryId }: RegisteredOperationDefinition,
    recordId: string,
    company: string,
  ) => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      readBackQueryId,
    )?.legalEntityScope;
    const { records } = await queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: readBackQueryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    } as never);
    const record = records.find((one) => one.recordId === recordId);
    if (!record) throw new PlaceRefused('notFound');
    return record;
  };

  /** All of it. Nobody waits for a row that somebody holds: then nothing of it
   * was done, and it is tried again from the start, a few times. */
  const doAll = async (...of: Parameters<typeof doOnce>): Promise<Done> => {
    for (let tries = 1; ; tries += 1)
      try {
        return await doOnce(...of);
      } catch (error) {
        if (tries === TRIES || !heldBySomebody(error)) throw error;
        await setTimeout(100 * tries + Math.random() * 150);
      }
  };
  const doOnce = (
    view: RequestRuntimeView,
    doing: Doing,
    key: string,
    /** What the review of it did; without one, this is that review. */
    read: Done | null,
  ): Promise<Done> =>
    withoutReadSnapshot(async () => {
      const { plan, company, tripId, moves, work } = doing;
      const storage = await storageOf(pool, view);
      const step = <T>(
        part: string,
        run: (child: RequestRuntimeView) => Promise<T>,
      ) => withConfirmedStepRequest(view, openedRecordKey(key, part), run);
      const within = <T>(
        child: RequestRuntimeView,
        run: (client: PoolClient, day: CompanyDay) => Promise<T>,
      ) =>
        withRecordWrite(
          pool,
          trustedContextForRequestRuntimeView(child),
          (client) =>
            withModuleRuntimeRole(client, async () =>
              run(client, (await companyDays(client, [company]))[0]!),
            ),
        );
      const revisionOf = (
        child: RequestRuntimeView,
        entityId: string,
        recordId: string,
      ) =>
        within(child, async (client) => {
          const at = dueStorage(storage, entityId);
          const { rows } = await client.query<{ revision: string }>(
            `SELECT r.revision::text AS revision FROM ${at.table} r
              WHERE ${at.live('r')} AND r.${at.id} = $2`,
            [company, recordId],
          );
          if (!rows[0]) throw new PlaceRefused('notFound');
          return Number(rows[0].revision);
        });
      const press = async (
        part: string,
        op: RegisteredOperationDefinition,
        entityId: string,
        recordId: string,
        inputOf: (revision: number) => ImmutableJsonValue,
      ) =>
        step(`${part} request`, async (child) => {
          const input = inputOf(await revisionOf(child, entityId, recordId));
          const done = await operationGateway.invoke(
            child as View,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: op.operationId,
              input,
              idempotencyKey: openedRecordKey(key, part),
              // The person's one yes covers every part of it.
              confirmationGrant:
                op.confirmation === 'humanRequired'
                  ? mediation.issueConfirmationGrant(
                      child as View,
                      op.operationId,
                      input as never,
                    )
                  : null,
            },
            mediation.issueInvocation(child as View, 'UI', company),
          );
          if (done.outcome !== 'succeeded') throw new PlaceRefused('changed');
        });

      const acts = actsOf(view, moves);
      const zone = (
        await looking(view, company, (_client, _storage, day) =>
          Promise.resolve(day),
        )
      ).zone;
      const through = read ? commitConfirmedSteps : rehearseConfirmedSteps;
      const tripNow = async (client: PoolClient, day: CompanyDay) => {
        const [row] = await readTripRows(client, storage, plan, {
          company: day,
          since: null,
          tripIds: [tripId],
        });
        if (!row) throw new PlaceRefused('notFound');
        return row;
      };
      return through(
        pool,
        trustedContextForRequestRuntimeView(view),
        key,
        async () => {
          // 1. What is booked, each act through its own door.
          const own = new Map<string, OwnDate>();
          for (const [n, { op, booking, members }] of acts.entries()) {
            const record = await recordOf(view, op, tripId, company);
            const follows = datesFollow(
              view,
              plan.tripEntityId,
              record.values,
              members.map((one) => ({
                slotId: one.booking.slotId,
                now: {
                  start: iso(one.booking.from),
                  end: iso(one.booking.until),
                },
                next: { start: iso(one.from), end: iso(one.until) },
              })),
            );
            // The rule of the writer: only an end that changes is written.
            for (const { booking: was, from, until } of follows
              ? members
              : []) {
              const declared = ownerDatesOf(view, was.slotId);
              for (const [fieldId, before, then] of declared
                ? ([
                    [declared.start, was.from, from],
                    [declared.end, was.until, until],
                  ] as const)
                : []) {
                const known = own.get(fieldId);
                const now = known ? known.now : ownDate(record, fieldId);
                own.set(fieldId, {
                  fieldId,
                  now,
                  becomes: before !== then ? then : known ? known.becomes : now,
                });
              }
            }
            const times = ({ from, until }: Move) => {
              const [a, b] = [from, until].map((at) =>
                dateTimeWriteAt(iso(at), zone),
              ) as [
                ReturnType<typeof dateTimeWriteAt>,
                ReturnType<typeof dateTimeWriteAt>,
              ];
              return {
                kind: 'time' as const,
                start: a.civil.slice(0, 19),
                end: b.civil.slice(0, 19),
                startOffsetSeconds: a.offsetSeconds!,
                endOffsetSeconds: b.offsetSeconds!,
              };
            };
            await press(
              `booking ${String(n + 1)}`,
              op,
              plan.tripEntityId,
              tripId,
              (revision) => ({
                recordId: tripId,
                expectedRevision: revision,
                arguments: {
                  ...(booking.bindingVersion === 'booking.exactSet/v1'
                    ? {
                        companyId: company,
                        groupId: members[0]!.booking.groupId!,
                        members: members.map((one) => ({
                          operationId:
                            booking.memberOperations[
                              booking.slots.indexOf(one.booking.slotId)
                            ]!,
                          recordId: tripId,
                          expectedOwnerRevision: revision,
                          bookingId: one.booking.bookingId,
                          bookingRevision: one.booking.revision,
                          interval: times(one),
                          reviewed: {
                            start: iso(one.from),
                            end: iso(one.until),
                          },
                        })),
                      }
                    : {
                        bookingId: members[0]!.booking.bookingId,
                        bookingRevision: members[0]!.booking.revision,
                        interval: times(members[0]!),
                      }),
                  ...(follows === undefined ? {} : { ownerDates: follows }),
                },
              }),
            );
          }
          const dates = [...own.values()];
          if (read && !isDeepStrictEqual(read.dates, dates))
            throw new PlaceRefused('changed');
          // 2. and 3. Held, read anew, compared.
          const facts = await step('locks', (child) =>
            within(child, async (client, day) => {
              const trips = dueStorage(storage, plan.tripEntityId);
              const stops = dueStorage(storage, plan.entityId);
              await client.query(
                `SELECT 1 FROM ${trips.table} r WHERE ${trips.live('r')} AND r.${trips.id} = $2 FOR UPDATE NOWAIT`,
                [company, tripId],
              );
              const { rows } = await client.query<{ id: string }>(
                `SELECT r.${stops.id}::text AS id FROM ${stops.table} r
                  WHERE ${stops.live('r')} AND (r.${stops.column(plan.tripRelationId)} = $2 OR r.${stops.id} = $3)
                  ORDER BY r.${stops.id} FOR UPDATE NOWAIT`,
                [company, tripId, work?.id ?? null],
              );
              await holdPlanLinks(
                { client, storage, company, tripId },
                plan,
                rows.map(({ id }) => id),
              );
              const row = await tripNow(client, day);
              const why =
                work &&
                (
                  await closedTo(view, client, storage, plan, company, [row])
                ).get(tripId);
              if (why)
                throw new PlaceRefused(
                  'refused',
                  `${closedWords(plan, row, why)} Nothing was changed.`,
                );
              const added = work
                ? await readStops(client, storage, plan, {
                    company,
                    by: { ids: [work.id] },
                  })
                : new Map<string, readonly PlanStopRow[]>();
              // Somebody put it into a trip meanwhile: this one or another.
              if (work && !added.get('')?.length)
                throw new PlaceRefused('inTrip');
              return canonicalize(factsOf(row, added.get('')?.[0]));
            }),
          );
          if (read && read.facts !== facts) throw new PlaceRefused('changed');
          // 4. The link to the trip, then the order: its own and of those that
          // move up.
          const link = work
            ? await step('link request', (child) =>
                changeLink(child, work.id, read?.link ?? null),
              )
            : null;
          if (work) {
            const update = updateOf(view, plan);
            if (!update) throw new PlaceRefused('unavailable');
            for (const { id, order } of work.orders)
              await press(
                `order ${id}`,
                update,
                plan.entityId,
                id,
                (revision) => ({
                  recordId: id,
                  expectedRevision: revision,
                  patch: { [plan.orderFieldId]: String(order) },
                }),
              );
          }
          // 5. What stands now, by the same check as the list.
          const after = await step('last look', (child) =>
            within(child, async (client, day) => {
              const { trip, stops } = await tripNow(client, day);
              return planTrip(
                plan,
                trip,
                stops,
                momentWords(day.zone, trip.leaves),
              );
            }),
          );
          if (work && tripHolds(after) !== 'yes')
            throw new PlaceRefused(
              'doesNotHold',
              `It would not hold: ${saidOf(after).join(' ')} Nothing was changed.`,
            );
          return { facts, dates, link, after };

          async function changeLink(
            child: RequestRuntimeView,
            recordId: string,
            confirmed: LinkRead | null,
          ): Promise<LinkRead | null> {
            const ask = {
              entityId: plan.entityId,
              recordId,
              relationId: plan.tripRelationId,
              company,
              to: tripId,
              leave: true as const,
            };
            const answer = confirmed
              ? await options.links.confirm(child as never, {
                  ...ask,
                  ...confirmed,
                  requestKey: openedRecordKey(key, 'link'),
                })
              : await options.links.preview(child as never, ask);
            if (answer.kind === 'preview') return answer.confirmation;
            if (answer.kind === 'changed') return null;
            throw answer.kind === 'refused' && answer.reason === 'already'
              ? new PlaceRefused('inTrip')
              : new PlaceRefused(
                  'refused',
                  answer.kind === 'refused' ? answer.sentence : undefined,
                );
          }
        },
      );
    });

  /** What an act may say of its own fault; anything else is not swallowed. */
  const refusalOf = (error: unknown): StepRefused => {
    if (heldBySomebody(error)) return refused('held');
    if (uncertainFailure(error)) throw error;
    for (let e = error, depth = 0; e && depth < 5; depth += 1) {
      if (e instanceof PlaceRefused) return refused(e.reason, e.sentence);
      if (e instanceof TooManyStops) return refused('tooMany');
      if (e instanceof SemanticOperationPolicyDeniedError)
        return refused('notAllowed');
      if (e instanceof RecordFollowsRefusal)
        return refused('refused', e.sentence);
      if (e instanceof RecordFollowsReview)
        return refused(
          'refused',
          'Another record follows this one, and what is done to it has to be read first. Nothing was changed. Change the link on the record itself.',
        );
      const code = refusalCode(e);
      // Who has it, and until when, is told to who may read that booking: by
      // the calendar, not by this refusal.
      if (
        code &&
        /^booking\.(?:noLongerAvailable|capacityTaken|classCapacityTaken|resourceBlocked)$/u.test(
          code,
        )
      )
        return refused('notFree');
      const said = personFacingRefusal(e, { operation: 'changeInterval' });
      if (said) return refused('refused', said.sentence);
      if (e instanceof ModuleRuntimeInterpreterError && e.message.includes(' '))
        return refused('refused', e.message.replace(`${e.code}: `, ''));
      e = (e as { cause?: unknown }).cause;
    }
    throw error;
  };

  const saidRow = (label: string, now: string, becomes: string) => ({
    label,
    now,
    becomes,
  });
  /** The name of a role: the plan's, else the one its own Hold bears. */
  const roleOf = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    { slotId }: TripBooking,
  ) =>
    plan.books?.find((one) => one.slotId === slotId)?.label ??
    catalogOf(view)
      .find(
        (op) =>
          'booking' in op &&
          op.booking?.bindingVersion === 'booking.commitment/v1' &&
          op.booking.operation === 'hold' &&
          op.booking.slotId === slotId,
      )
      ?.label?.replace(/^Hold\s+/u, '') ??
    'what goes along';
  /** Old and new, stop by stop. */
  const planParts = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    before: PlannedTrip,
    { after, dates }: Done,
    titles: ReadonlyMap<string, string>,
    clock: Clock,
    moves: readonly Move[],
  ): StepPart[] => {
    const own = (second: number | null | undefined) =>
      second === undefined
        ? 'not shown to you'
        : second === null
          ? 'empty'
          : clock(second);
    const at = (second: number | null) =>
      second === null ? 'not known' : clock(second);
    const was = new Map(before.stops.map((one) => [one.id, one]));
    const loads = after.stops.some(({ onBoard }) => onBoard !== null);
    return [
      {
        kind: 'changes',
        rows: [
          saidRow('Leaves', at(before.leaves), at(after.leaves)),
          saidRow('Is back', at(before.back), at(after.back)),
          ...moves.map(({ booking, from, until }) =>
            saidRow(
              `Booked: ${roleOf(view, plan, booking)}`,
              `${clock(booking.from)} to ${clock(booking.until)}`,
              `${clock(from)} to ${clock(until)}`,
            ),
          ),
          ...dates.map(({ fieldId, now, becomes }) =>
            saidRow(
              `${plan.tripLabel}: ${fieldLabel(view, fieldId) ?? 'its own date'}`,
              own(now),
              own(becomes),
            ),
          ),
        ],
      },
      {
        kind: 'table',
        title: `${plan.label}, in the new order`,
        columns: [
          { label: 'Turn', figures: true },
          { label: plan.label },
          { label: 'Arrives now' },
          { label: 'Arrives then' },
          ...(loads ? [{ label: 'On board after it' }] : []),
        ],
        rows: after.stops.map((one) => [
          String(one.at),
          titles.get(one.id) ?? '',
          was.has(one.id) ? at(was.get(one.id)!.arrives) : 'new',
          at(one.arrives),
          ...(loads ? [one.onBoard ?? ''] : []),
        ]),
      },
      {
        kind: 'follows',
        sentences: [
          routeExplains(plan),
          ...[after, ...after.stops].flatMap(({ times, load }) =>
            [...times.notes, ...load.notes].filter((one) => one !== ''),
          ),
          ...(moves.length
            ? [
                'What is booked changes with it, all of it or nothing. An invoice that was issued does not change.',
              ]
            : []),
          dates.length
            ? `The own dates of this ${plan.tripLabel} change with it.`
            : `The own dates of this ${plan.tripLabel} stay as they are.`,
          'Nobody is told of this by itself: tell whoever goes along.',
        ],
      },
    ];
  };

  /** Said before the yes: what brings back what stands now, and whom that does
   * not set back, with the time they have now. */
  const wayBack = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    row: TripRow,
    moves: readonly Move[],
    clock: Clock,
  ): StepPart => ({
    kind: 'follows',
    title: 'To undo it later',
    sentences: [
      `Take it out again by changing its link to “${plan.tripLabel}”.`,
      ...(moves.length
        ? [
            'Then “Book the new times” sets back what the plan names, and who is booked by the same dates.',
          ]
        : []),
      ...moves.flatMap(({ booking, from, until }) => {
        if (named(plan, booking)) return [];
        const shared = sharedDates(view, plan, row, booking);
        return (from === booking.from || shared.start) &&
          (until === booking.until || shared.end)
          ? []
          : [
              `It does not set back “${roleOf(view, plan, booking)}”: change that by itself to ${clock(booking.from)} to ${clock(booking.until)}.`,
            ];
      }),
    ],
  });

  /** Whether the end of the trip is a date that moves with what is booked. */
  const backMoves = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    { bookings }: TripRow,
  ) =>
    plan.backFieldId !== undefined &&
    bookings.some(
      ({ slotId }) => ownerDatesOf(view, slotId)?.end === plan.backFieldId,
    );
  /** The trip as a new stop may find it: its end is no limit where it moves. */
  const openTrip = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    row: TripRow,
  ) => (backMoves(view, plan, row) ? { ...row.trip, back: null } : row.trip);

  const planned = (plan: BoundPlacePlan, row: TripRow, clock: Clock) =>
    planTrip(plan, row.trip, row.stops, clock);

  const mayAll = async (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    company: string,
    operationIds: readonly string[],
  ) =>
    (await options.mayRead(view, planRests(plan), company)) &&
    (!operationIds.length ||
      (await operationGateway.previewTaskEligibility(
        view as never,
        [...operationIds],
        company,
      )) === 'eligible');

  /** The stop itself, or null where it is in a trip or no longer gone to. */
  const workNow = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    company: string,
    recordId: string,
  ) =>
    looking(
      view,
      company,
      async (client, storage) =>
        (
          await readStops(client, storage, plan, {
            company,
            by: { ids: [recordId] },
          })
        ).get('')?.[0] ?? null,
    );

  interface Found {
    readonly row: TripRow;
    readonly at: number;
    readonly orders: readonly PlanOrderEdit[];
    readonly added: number;
    readonly planned: PlannedTrip;
    readonly moves: readonly Move[];
    readonly clock: Clock;
  }
  const foundAt = (
    view: RequestRuntimeView,
    plan: BoundPlacePlan,
    row: TripRow,
    place: Pick<Found, 'at' | 'orders' | 'planned' | 'added'>,
    clock: Clock,
  ): Found => {
    const { leaves, back } = place.planned;
    return {
      ...place,
      row,
      clock,
      moves:
        plan.books?.length && leaves !== null && back !== null
          ? movesFor(view, plan, row, leaves, back, true)
          : [],
    };
  };
  const doingOf = (
    plan: BoundPlacePlan,
    company: string,
    workId: string,
    found: Found,
  ): Doing => ({
    plan,
    company,
    tripId: found.row.trip.id,
    moves: found.moves,
    work: { id: workId, at: found.at, orders: found.orders },
  });
  const titleOf = (plan: BoundPlacePlan, row: TripRow) =>
    row.title ?? plan.tripLabel;

  const fitIn = {
    kind: 'fitIn',
    may: async (view, thing) => {
      const plan = ofWork(view, thing);
      const update = plan && updateOf(view, plan);
      const link = plan && linkOf(view, plan);
      return (
        !!plan &&
        !!update &&
        !!link &&
        thing.company !== null &&
        (await mayAll(view, plan, thing.company, [
          update.operationId,
          link.operationId,
        ]))
      );
    },
    there: async (view, thing) => {
      const plan = ofWork(view, thing);
      return plan &&
        thing.company !== null &&
        thing.recordId !== null &&
        (await workNow(view, plan, thing.company, thing.recordId))
        ? {}
        : null;
    },
    did: async (view, thing, requestKey) => {
      const plan = ofWork(view, thing);
      const link = plan && linkOf(view, plan);
      return link &&
        (await options.receipts(
          view,
          [link.operationId],
          openedRecordKey(requestKey, 'link'),
        ))
        ? {
            kind: 'done',
            says: [`It is in its ${plan.tripLabel} already: this yes did it.`],
          }
        : null;
    },
    read: async (view, thing, answers, { filled }) => {
      const plan = ofWork(view, thing);
      const { company, recordId } = thing;
      if (!plan || company === null || recordId === null)
        return refused('unavailable');
      const work = await workNow(view, plan, company, recordId);
      if (!work) return refused('inTrip');
      const gaps = workGaps(plan, work);
      if (gaps.length)
        return refused(
          'missing',
          `It cannot be fitted in yet: ${gaps.join(' ')}`,
        );
      try {
        const [chosen, position] = (answers.place ?? '').split(' ');
        if (!filled || !chosen) return await places(plan, company, work);
        const [row, zone, closed] = await looking(
          view,
          company,
          async (client, storage, day) => {
            const found = await readTripRows(client, storage, plan, {
              company: day,
              since: null,
              tripIds: [chosen],
            });
            return [
              found[0],
              day.zone,
              await closedTo(view, client, storage, plan, company, found),
            ] as const;
          },
        );
        const at = Number(position);
        if (!row || !Number.isInteger(at) || at < 0 || at > row.stops.length)
          return refused('changed');
        const why = closed.get(row.trip.id);
        if (why)
          return refused(
            'refused',
            `${closedWords(plan, row, why)} Nothing was changed.`,
          );
        const clock = momentWords(zone, row.trip.leaves);
        const before = planned(plan, row, clock);
        if (tripHolds(before) !== 'yes')
          return refused(
            'doesNotHold',
            `“${titleOf(plan, row)}” does not hold as it stands: ${saidOf(before).join(' ')}`,
          );
        const place = placedAt(
          plan,
          openTrip(view, plan, row),
          row.stops,
          work,
          at,
          clock,
        );
        if (tripHolds(place.planned) !== 'yes')
          return refused(
            'doesNotHold',
            `It does not fit there: ${saidOf(place.planned).join(' ')}`,
          );
        const found = foundAt(view, plan, row, { ...place, added: 0 }, clock);
        const doing = doingOf(plan, company, recordId, found);
        // The review does all of it and undoes it: what it answers is so.
        const tried = await doAll(view, doing, crypto.randomUUID(), null);
        const titles = new Map(
          [...row.stops, work].map((one) => [one.id, one.title]),
        );
        return {
          kind: 'review',
          parts: [
            {
              kind: 'facts',
              rows: [
                {
                  label: plan.tripLabel,
                  value: {
                    entityId: plan.tripEntityId,
                    recordId: row.trip.id,
                    label: titleOf(plan, row),
                  },
                },
              ],
            },
            ...planParts(view, plan, before, tried, titles, clock, found.moves),
            wayBack(view, plan, row, found.moves, clock),
          ],
          agreed: {
            facts: tried.facts,
            dates: tried.dates.map(shownDate),
            at,
            orders: found.orders.map((one) => ({ ...one })),
            moves: found.moves.map(({ booking, from, until }) => ({
              bookingId: booking.bookingId,
              from,
              until,
            })),
            after: summary(tried.after),
          },
          locks: null,
          run: async ({ requestKey }) => {
            try {
              await doAll(view, doing, requestKey, tried);
            } catch (error) {
              return refusalOf(error);
            }
            return {
              kind: 'done',
              says: [
                `It is in “${titleOf(plan, row)}” now, as number ${String(at + 1)}.`,
                ...(found.moves.length
                  ? ['What goes along is booked for the new times.']
                  : []),
              ],
              made: [
                {
                  entityId: plan.tripEntityId,
                  recordId: row.trip.id,
                  label: titleOf(plan, row),
                },
              ],
            };
          },
        };
      } catch (error) {
        return refusalOf(error);
      }

      /** Up to five places, the least minutes more first. */
      async function places(
        own: BoundPlacePlan,
        at: string,
        stop: PlanStopRow,
      ): ReturnType<StepEngine['read']> {
        const [rows, day, closed] = await looking(
          view,
          at,
          async (client, storage, today) => {
            const found = await readTripRows(client, storage, own, {
              company: today,
              since: today.day,
            });
            return [
              found,
              today,
              await closedTo(view, client, storage, own, at, found),
            ] as const;
          },
        );
        const ahead = rows
          .filter(({ trip }) => !closed.has(trip.id))
          .map((row) => ({
            row,
            way: leastDetour(own, row.trip, row.stops, stop),
          }))
          .sort(
            (a, b) => a.way - b.way || (a.row.trip.id < b.row.trip.id ? -1 : 1),
          );
        const fits: Found[] = [];
        const not = rows
          .filter(({ trip }) => closed.get(trip.id) === 'out')
          .map((row) => closedWords(own, row, 'out'));
        let [looked, spent] = [0, 0];
        for (const { row } of ahead) {
          spent += (row.stops.length + 1) * (row.stops.length + 2);
          if (looked && spent > FIT_BUDGET) break;
          looked += 1;
          const clock = momentWords(day.zone, row.trip.leaves);
          const stands = planned(own, row, clock);
          const name = titleOf(own, row);
          if (tripHolds(stands) !== 'yes')
            not.push(
              `“${name}” does not hold as it stands: ${saidOf(stands).join(' ')}`,
            );
          else {
            const steps = placing(
              own,
              openTrip(view, own, row),
              row.stops,
              stop,
              clock,
            );
            let next = steps.next();
            // Whoever else waits for this process gets their turn.
            for (; !next.done; next = steps.next()) await others();
            const found = next.value;
            if (found.kind === 'fits')
              fits.push(foundAt(view, own, row, found.place, clock));
            else not.push(`“${name}”: ${found.why.join(' ')}`);
          }
        }
        fits.sort(
          (a, b) =>
            a.added - b.added || (a.row.trip.id < b.row.trip.id ? -1 : 1),
        );
        const offered: Found[] = [];
        let tried = 0;
        for (const found of fits) {
          if (offered.length === OFFERED) break;
          if (found.moves.length) {
            // Nothing is offered that the booking would refuse.
            if (tried === TRIED) break;
            tried += 1;
            try {
              await doAll(
                view,
                doingOf(own, at, stop.id, found),
                crypto.randomUUID(),
                null,
              );
            } catch (error) {
              const { reason, sentence } = refusalOf(error);
              not.unshift(
                `“${titleOf(own, found.row)}”: ${sentence ?? (reason === 'notFree' ? 'what goes along is not free for the longer time.' : 'it cannot be changed now.')}`,
              );
              continue;
            }
          }
          offered.push(found);
        }
        const why: StepPart[] = not.length
          ? [
              {
                kind: 'follows',
                title: 'Where it does not fit',
                sentences: [
                  ...not.slice(0, TOLD),
                  ...(not.length > TOLD
                    ? [`And ${String(not.length - TOLD)} more.`]
                    : []),
                ],
              },
            ]
          : [];
        const seen =
          looked < ahead.length
            ? [
                `Looked at ${String(looked)} of ${String(ahead.length)}, the shortest way more first.`,
              ]
            : [];
        if (!offered.length)
          return {
            ...refused(
              'noPlace',
              [`It fits into no ${own.tripLabel} that is there.`, ...seen].join(
                ' ',
              ),
            ),
            ...(why.length && { parts: why }),
          };
        const label = (found: Found, id: string | undefined) =>
          found.row.stops.find((one) => one.id === id)?.title ?? '';
        const id = (found: Found) => `${found.row.trip.id} ${String(found.at)}`;
        return {
          kind: 'ask',
          parts: why,
          starts: { place: id(offered[0]!) },
          choices: {
            place: offered.map((found) => {
              const { planned: then, at: turn, clock } = found;
              const before = then.stops[turn - 1]?.id;
              const next = then.stops[turn + 1]?.id;
              return {
                id: id(found),
                label: `${titleOf(own, found.row)}: ${minutesWords(Math.max(0, found.added))} more`,
                detail: `${before ? `after ${label(found, before)}` : 'first'}${next ? `, before ${label(found, next)}` : ', last'}; leaves ${clock(then.leaves!)}, back ${clock(then.back!)}`,
              };
            }),
          },
          hints: [routeExplains(own), ...seen],
          problem: null,
        };
      }
    },
  } satisfies StepEngine;

  /** The trip, what it needs, and what of its bookings is not that. */
  const needs = async (view: RequestRuntimeView, thing: StepThing) => {
    const plan = ofTrip(view, thing);
    const { company, recordId } = thing;
    if (!plan || company === null || recordId === null) return null;
    return looking(view, company, async (client, storage, day) => {
      const [row] = await readTripRows(client, storage, plan, {
        company: day,
        since: null,
        tripIds: [recordId],
      });
      if (!row) return null;
      const clock = momentWords(day.zone, row.trip.leaves);
      const trip = openTrip(view, plan, row);
      const now = planTrip(plan, trip, row.stops, clock);
      return {
        plan,
        company,
        row,
        clock,
        now,
        moves:
          now.leaves !== null && now.back !== null
            ? movesFor(view, plan, row, now.leaves, now.back, false)
            : [],
      };
    });
  };
  const bookNewTimes = {
    kind: 'bookNewTimes',
    may: async (view, thing) => {
      const plan = ofTrip(view, thing);
      return (
        !!plan &&
        thing.company !== null &&
        (await mayAll(view, plan, thing.company, []))
      );
    },
    there: async (view, thing) => {
      const found = await needs(view, thing);
      return found?.moves.length ? {} : null;
    },
    did: async (view, thing, requestKey) =>
      ofTrip(view, thing) &&
      (await options.receipts(
        view,
        catalogOf(view).flatMap((op) =>
          'booking' in op && op.booking?.operation === 'changeInterval'
            ? [op.operationId]
            : [],
        ),
        openedRecordKey(requestKey, 'booking 1'),
      ))
        ? {
            kind: 'done',
            says: ['It is booked for its new times: this yes did it.'],
          }
        : null,
    read: async (view, thing) => {
      try {
        const found = await needs(view, thing);
        if (!found) return refused('unavailable');
        const { plan, company, row, clock, now, moves } = found;
        if (now.leaves === null || now.back === null)
          return refused(
            'missing',
            `When it is back is not known: ${saidOf(now).join(' ')}`,
          );
        if (!row.bookings.some((one) => named(plan, one)))
          return refused('notBooked');
        const stands = planTrip(plan, row.trip, row.stops, clock);
        if (!moves.length)
          return {
            kind: 'nothing',
            says:
              tripHolds(stands) === 'yes'
                ? 'It is booked for the time it needs. Nothing is to be done.'
                : `No booked time is to be changed. ${saidOf(stands).join(' ')}`,
          };
        const doing: Doing = {
          plan,
          company,
          tripId: row.trip.id,
          moves,
          work: null,
        };
        const tried = await doAll(view, doing, crypto.randomUUID(), null);
        const { leaves, back } = now;
        const left = [
          ...saidOf(tried.after),
          // Nothing else says so: the plan does not look at that role.
          ...moves
            .filter(
              ({ booking, from, until }) =>
                !named(plan, booking) && (from > leaves || until < back),
            )
            .map(
              ({ booking, from, until }) =>
                `“${roleOf(view, plan, booking)}” is not named by the plan and stays booked from ${clock(from)} to ${clock(until)}: change that by itself.`,
            ),
        ];
        /** Whoever is booked for longer than it goes out: no fault, but said. */
        const longer = moves
          .filter(
            ({ booking, from, until }) =>
              !named(plan, booking) &&
              from <= leaves &&
              until >= back &&
              (from < minute(leaves, false) || until > minute(back, true)),
          )
          .map(
            ({ booking, from, until }) =>
              `“${roleOf(view, plan, booking)}” is not named by the plan and stays booked from ${clock(from)} to ${clock(until)}, longer than it goes out. If that is too long, change it by itself.`,
          );
        return {
          kind: 'review',
          parts: [
            ...planParts(
              view,
              plan,
              stands,
              tried,
              new Map(row.stops.map((one) => [one.id, one.title])),
              clock,
              moves,
            ),
            ...(left.length
              ? [
                  {
                    kind: 'follows' as const,
                    title: 'What does not hold even so',
                    sentences: left,
                  },
                ]
              : []),
            ...(longer.length
              ? [
                  {
                    kind: 'follows' as const,
                    title: 'Who stays booked for longer',
                    sentences: longer,
                  },
                ]
              : []),
          ],
          agreed: {
            facts: tried.facts,
            dates: tried.dates.map(shownDate),
            moves: moves.map(({ booking, from, until }) => ({
              bookingId: booking.bookingId,
              from,
              until,
            })),
            after: summary(tried.after),
          },
          locks: null,
          run: async ({ requestKey }) => {
            try {
              await doAll(view, doing, requestKey, tried);
            } catch (error) {
              return refusalOf(error);
            }
            return {
              kind: 'done',
              says: ['What goes along is booked for the new times.'],
            };
          },
        };
      } catch (error) {
        return refusalOf(error);
      }
    },
  } satisfies StepEngine;
  return [fitIn, bookNewTimes];
}

/** A date-time of a record, as the person's own read answers it. */
function ownDate(
  {
    values,
    withheldFieldIds,
  }: Awaited<ReturnType<SemanticQueryGateway['invoke']>>['records'][number],
  fieldId: string,
): number | null | undefined {
  if (withheldFieldIds?.includes(fieldId) || !(fieldId in values))
    return undefined;
  const { instant } = (values[fieldId] ?? {}) as { readonly instant?: string };
  return instant === undefined ? null : Date.parse(instant) / 1_000;
}
const shownDate = ({ fieldId, now, becomes }: OwnDate) => ({
  fieldId,
  now: now ?? null,
  becomes: becomes ?? null,
});
/** Everything that stands against a trip, in words. */
const saidOf = (one: PlannedTrip): string[] =>
  [one, ...one.stops].flatMap(({ times, load }) => [
    ...times.fails,
    ...load.fails,
    ...times.gaps,
    ...load.gaps,
  ]);
/** What the new plan says, as far as a yes rests on it. */
const summary = (one: PlannedTrip) => ({
  leaves: one.leaves,
  back: one.back,
  stops: one.stops.map(({ id, arrives, leaves, onBoard }) => ({
    id,
    arrives,
    leaves,
    onBoard,
  })),
});

/** Everything a yes is given to, in plain values. */
function factsOf(row: TripRow, work: PlanStopRow | undefined) {
  const map = (one: ReadonlyMap<string, unknown>) =>
    [...one].sort(([a], [b]) => (a < b ? -1 : 1));
  const stop = ({ says, numbers, title: _title, ...rest }: PlanStopRow) => {
    void _title;
    return { ...rest, says: map(says), numbers: map(numbers) };
  };
  const { booked, carriers, numbers, ...trip } = row.trip;
  return {
    trip: { ...trip, carriers: [...carriers].sort(), numbers: map(numbers) },
    named: booked
      ? map(booked.roles).map(([slotId, one]) => [
          slotId,
          (one as { named: string | null }).named,
        ])
      : [],
    bookings: row.bookings.map((one) => ({ ...one })),
    stops: [...row.stops]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((one) => stop(one)),
    work: work ? stop(work) : null,
  };
}

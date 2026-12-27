import { z } from 'zod';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * The service-use evidence protocol: what any engine or module that records
 * when something was actually used (a reservation's possession legs, a time
 * clock, telematics engine hours, gate events) hands to a consumer that
 * charges, reports or schedules on that use. A consumer names the protocol,
 * never the provider; a provider implements it for the read-model binding it
 * owns and registers here. A binding with no registered provider does not
 * implement the protocol, so a consumer refuses it (fail closed).
 */
export const SERVICE_USE_PROTOCOL =
  'northstar.evidence:protocol.service_use_v1';
export const SERVICE_USE_SNAPSHOT_VERSION = 'northstar.service-use/v1';

const id = z.string().min(1).max(180);
const instant = z.iso.datetime({ precision: 3 });
/** Why use stopped for a while: it did not work, somebody asked for it, or it
 * was collected and is on its way back (RENT-STOPS-1). */
export const PauseReason = z.enum([
  'serviceInterrupted',
  'operatorRequested',
  'collected',
]);
export type PauseReason = z.infer<typeof PauseReason>;
const span = { id, revision: id, start: instant, end: instant.nullable() };

/** One owner's use, complete through `asOf` at `cursor`. Each engagement is
 * one commitment of a provider subject (Booking: a slot) to the owner. Legs
 * are half-open use intervals with an exact quantity and unit; an open leg is
 * still in use. Voided facts are never included. An engagement with no use
 * legs (a booking cancelled or expired before its hand-over) is reported as
 * the provider holds it; a consumer that charges for use ignores it. */
export const ServiceUseSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(SERVICE_USE_SNAPSHOT_VERSION),
  owner: z.strictObject({ entityId: id, recordId: id, companyId: id }),
  asOf: instant,
  cursor: z.string().regex(/^(0|[1-9]\d{0,18})$/u),
  complete: z.boolean(),
  engagements: z.array(
    z.strictObject({
      id,
      subjectId: id,
      mode: z.enum(['actual', 'planned']),
      unit: id,
      /** The end the subject was committed to the owner until (Booking: the
       * booking's agreed end; null when open-ended), when the provider has
       * one. A consumer that bills to an agreed end compares it with its own. */
      agreedEnd: instant.nullable().optional(),
      legs: z.array(
        z.strictObject({
          ...span,
          quantity: z.string().max(64).nullable(),
          unit: id.nullable(),
        }),
      ),
      /** Time inside the legs that is not use. `recordedAt` and `reason` say
       * when it was entered and why, for words; they take no part in a rate. */
      pauses: z.array(
        z.strictObject({
          ...span,
          recordedAt: instant.optional(),
          reason: PauseReason.optional(),
        }),
      ),
      /** PAUSE-RENT-1: pauses that were taken back, for words only. Never use,
       * never a pause. Absent when there are none. */
      pausesTakenBack: z
        .array(z.strictObject({ ...span, recordedAt: instant }))
        .optional(),
    }),
  ),
});
export type ServiceUseSnapshot = z.infer<typeof ServiceUseSnapshotSchema>;

/** The engagements of `subjectId` that carry use. An engagement with no use
 * legs (a booking cancelled or expired before its hand-over) bills nothing.
 * The one test of "has use": Billing's review filters by it, and Booking
 * refuses a second hold on a possession-billed role by it (fix round 2 R1). */
export function engagementsWithUse(
  snapshot: ServiceUseSnapshot,
  subjectId: string,
) {
  return snapshot.engagements.filter(
    (e) => e.subjectId === subjectId && e.legs.length > 0,
  );
}

/** The start of a use read with no lower bound (fix round 2 R2): every use
 * of the owner and subject up to the review instant, so possession wholly
 * before the record's start is seen and refused by name, never dropped. */
export const SERVICE_USE_EARLIEST = '0001-01-01T00:00:00.000Z';
/** The end of a use read over a record's whole history (every booking ever
 * made on it, whatever the clock): Booking's second-hold refusal (R1). */
export const SERVICE_USE_LATEST = '9999-12-31T00:00:00.000Z';

type Query = VersionedNormalizedApplicationPackage['queries'][number];
type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };

export interface ServiceUseProvider {
  /** The read-model binding whose results this provider attests. */
  readonly binding: string;
  /** The read model's result field that carries the provider's raw answer. */
  readonly resultKey: string;
  /** Compile time: why `subjectId` is not a subject this query can attest in
   * `unit` (undefined when it is). The provider checks its own declarations. */
  subjectProblem(
    pkg: VersionedNormalizedApplicationPackage,
    query: Query,
    subjectId: string,
    unit: string,
  ): string | undefined;
  /** The query arguments that ask for use inside the half-open window. */
  window(from: string, until: string): Readonly<Record<string, Json>>;
  /** The provider's raw answer as a protocol snapshot. */
  decode(value: unknown): ServiceUseSnapshot;
}

/** Per-owner revision fence a writer runs on its own transaction (the
 * PostgreSQL half lives with the provider; this is its declaration). */
export interface ServiceUseOwnerCursor {
  readonly queryId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly cursor: string;
}

const providers = new Map<string, ServiceUseProvider>();

export function registerServiceUseProvider(provider: ServiceUseProvider) {
  const prior = providers.get(provider.binding);
  if (prior && prior !== provider)
    throw new Error(
      `Service-use binding ${provider.binding} has two providers`,
    );
  providers.set(provider.binding, provider);
}

/** The provider for a read-model binding, or undefined when the binding does
 * not implement the service-use protocol. */
export function serviceUseProvider(
  binding: string | undefined,
): ServiceUseProvider | undefined {
  return binding === undefined ? undefined : providers.get(binding);
}

/**
 * HAS-NOW-1: the one stored answer (`who-has.ts`) for a record's page, under
 * the signed-in person's own rights. A holder is named, with its times, only
 * to somebody who may read that record and, for a booking or a clock, that
 * record's bookings or time list. Anybody else learns that it is held.
 */
import type { Pool } from 'pg';

import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import type {
  HasNowLine,
  HasNowPanel,
} from '../../canonical-model/src/has-now-words.js';
import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { bookingPlacesRead, placedRoles } from './booking-places.js';
import { anythingHeld } from './record-finish.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import { hasNow, type Has } from './who-has.js';

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? (value as Row[]) : [];

/** The read that shows a record's bookings or clocked time, if it has one. */
function blockRead(view: RequestRuntimeView, one: Has): string | null {
  const binding =
    one.source === 'booking'
      ? BOOKING_USAGE_BINDING
      : one.source === 'clock'
        ? TIME_ENTRIES_READ_BINDING
        : null;
  const { queries } = view.projections.query.payload as {
    readonly queries?: unknown;
  };
  const found = rows(queries).find(
    (query) =>
      query.lifecycle === 'active' &&
      (query.sourceEntityId as string | undefined) === one.holder.entityId &&
      (query.readModel as Row | undefined)?.binding === binding,
  );
  return binding && found ? String(found.queryId) : null;
}

export function whoHasRead(pool: Pool, queries: SemanticQueryGateway) {
  const places = bookingPlacesRead(pool, queries);
  return async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<HasNowPanel | null> => {
    if (
      !anythingHeld(
        parsePinnedOperationCatalog(view.projections.operation.payload),
      )
    )
      return null;
    // RENT-STOPS-1: only what is booked in a role that is collected has one.
    const place = placedRoles(view).some(
      ({ resourceEntity }) => resourceEntity === record.entityId,
    )
      ? (
          await places(view, company, record.entityId, [record.recordId], true)
        )?.get(record.recordId)
      : undefined;
    const now = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) => hasNow(client, view.release.releaseId, record),
    );
    const line = async (
      one: Has,
      other: Has['holder'],
    ): Promise<HasNowLine> => {
      const list = blockRead(view, one);
      const allowed =
        one.source !== 'booking' && one.source !== 'clock'
          ? true
          : list !== null &&
            (await queries.previewEligibility(view, list, company)) ===
              'eligible';
      const name = allowed
        ? (
            await readRecordLabels(
              queries,
              view,
              other.entityId,
              [other.recordId],
              company,
            )
          ).get(other.recordId)!
        : UNOPENABLE_RECORD;
      const shown = name !== UNOPENABLE_RECORD;
      return {
        other: shown ? { ...other, name } : null,
        clock: one.source === 'clock',
        forgotten: shown && one.forgotten,
        since: shown && now.zone ? zoned(one.since, now.zone) : null,
        until:
          shown && now.zone && one.until ? zoned(one.until, now.zone) : null,
        ...(one.line !== undefined && one.holder.recordId !== record.recordId
          ? { line: one.line }
          : {}),
      };
    };
    /** One line for each other record: a booking and a step may say the same of
     * one. A clock is another thing: a person booked here is also at work. */
    const lines = async (all: readonly Has[], side: 'holder' | 'held') => {
      const seen = new Map<string, Has>();
      for (const one of all) {
        if (one.part && side === 'held') continue;
        const key = `${one[side].recordId} ${String(one.source === 'clock')}`;
        const known = seen.get(key);
        // The booking knows what was agreed; it speaks for both.
        if (!known || (one.source === 'booking' && known.source !== 'booking'))
          seen.set(key, one);
      }
      return Promise.all([...seen.values()].map((one) => line(one, one[side])));
    };
    const [who, has] = await Promise.all([
      lines(now.who, 'holder'),
      lines(now.has, 'held'),
    ]);
    return who.length || has.length || place
      ? {
          who,
          has,
          waiting: who.length ? now.waiting : 0,
          ...(place ? { place } : {}),
        }
      : null;
  };
}

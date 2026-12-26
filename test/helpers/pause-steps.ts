/**
 * PAUSE-RENT-1: the booking steps around down time, made on a hire of
 * `rate-hires.ts` as its page makes them, by its own booking and revision.
 */
import assert from 'node:assert/strict';

import type { Hires } from './rate-hires.js';

type On = Pick<Awaited<ReturnType<Hires['hire']>>, 'recordId'>;
const OF_RECORD = `platform.booking_commitments f
  JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)`;

export function pauseSteps(
  { pool, world }: Pick<Hires, 'pool' | 'world'>,
  type: { readonly local: string; readonly tools: string },
) {
  const step = async (
    on: On,
    verb:
      | 'down'
      | 'works_again'
      | 'down_undo'
      | 'charge_stop'
      | 'charge_go_on'
      | 'collected'
      | 'correct_moment'
      | 'exchange'
      | 'correct'
      | 'return',
    args: Record<string, unknown> = {},
  ) => {
    const {
      rows: [booking],
    } = await pool.query<{ id: string; revision: number }>(
      `SELECT f.booking_id AS id, f.revision FROM ${OF_RECORD} WHERE o.record_id=$1`,
      [on.recordId],
    );
    const result = await world.invoke(
      `${type.local}_${type.tools.toLowerCase()}_${verb}`,
      {
        recordId: on.recordId,
        expectedRevision: (await world.read(type.local, on.recordId)).revision,
        arguments: {
          bookingId: booking!.id,
          bookingRevision: booking!.revision,
          reason: 'It stopped',
          ...args,
        } as never,
      },
    );
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  /** RENT-STOPS-1: the stop or the collection that stands. */
  const moment = async (on: On, reason: 'operatorRequested' | 'collected') => {
    const {
      rows: [last],
    } = await pool.query<{ id: string; revision: number; start: Date }>(
      `SELECT * FROM (SELECT DISTINCT ON (u.evidence_id) u.evidence_id AS id, u.revision, u.effective_start AS start, u.voided
          FROM platform.booking_use_revisions u
          JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
          JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
         WHERE o.record_id=$1 AND u.evidence_kind='pause' AND u.reason=$2
         ORDER BY u.evidence_id, u.revision DESC) one WHERE NOT voided ORDER BY start DESC LIMIT 1`,
      [on.recordId, reason],
    );
    return last;
  };
  /** Put right to another time, or taken back without one. */
  const correctMoment = async (
    on: On,
    reason: 'operatorRequested' | 'collected',
    start?: string,
  ) => {
    const last = await moment(on, reason);
    assert.ok(last, reason);
    await step(on, 'correct_moment', {
      evidenceId: last.id,
      evidenceRevision: last.revision,
      ...(start === undefined ? { void: true } : { start }),
    });
  };
  /** Heard of only after the return. */
  const lateMoment = (on: On, which: 'stop' | 'collected', start: string) =>
    step(on, 'correct_moment', { moment: which, start });
  /** RENT-STOPS-1: another time of the return, or none: it is still out. */
  const returnedAt = async (on: On, end?: string) => {
    const {
      rows: [use],
    } = await pool.query<{ id: string; revision: number }>(
      `SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
         JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`,
      [on.recordId],
    );
    await step(on, 'correct', {
      evidenceId: use!.id,
      evidenceRevision: use!.revision,
      ...(end === undefined ? { takeBack: true } : { end }),
    });
  };
  return {
    step,
    returnedAt,
    notBack: (on: On) => returnedAt(on),
    lateMoment,
    moment,
    correctMoment,
    /** It is on its way back since then, or since now. */
    collect: (on: On, effectiveAt?: string) =>
      step(on, 'collected', {
        pauseReason: 'collected',
        ...(effectiveAt !== undefined && { effectiveAt }),
      }),
    down: (on: On, effectiveAt: string, until?: string) =>
      step(on, 'down', {
        pauseReason: 'serviceInterrupted',
        effectiveAt,
        ...(until !== undefined && { until }),
      }),
    /** Nothing is charged from then on, or from now. */
    stop: (on: On, effectiveAt?: string) =>
      step(on, 'charge_stop', {
        pauseReason: 'operatorRequested',
        ...(effectiveAt !== undefined && { effectiveAt }),
      }),
    /** The entry made last, taken off again. */
    undo: async (on: On) => {
      const {
        rows: [last],
      } = await pool.query<{ id: string; revision: number }>(
        `SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
           JOIN ${OF_RECORD.replace(
             ' f\n',
             ' f USING (tenant_id,environment_id,booking_id)\n',
           )}
          WHERE o.record_id=$1 AND u.evidence_kind='pause' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`,
        [on.recordId],
      );
      await step(on, 'down_undo', {
        evidenceId: last!.id,
        evidenceRevision: last!.revision,
        void: true,
      });
    },
  };
}

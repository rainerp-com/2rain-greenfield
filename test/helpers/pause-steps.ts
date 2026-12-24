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
  return {
    step,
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

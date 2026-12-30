"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pauseSteps = pauseSteps;
/**
 * PAUSE-RENT-1: the booking steps around down time, made on a hire of
 * `rate-hires.ts` as its page makes them, by its own booking and revision.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const OF_RECORD = `platform.booking_commitments f
  JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)`;
function pauseSteps({ pool, world }, type) {
    const step = async (on, verb, args = {}) => {
        const { rows: [booking], } = await pool.query(`SELECT f.booking_id AS id, f.revision FROM ${OF_RECORD} WHERE o.record_id=$1`, [on.recordId]);
        const result = await world.invoke(`${type.local}_${type.tools.toLowerCase()}_${verb}`, {
            recordId: on.recordId,
            expectedRevision: (await world.read(type.local, on.recordId)).revision,
            arguments: {
                bookingId: booking.id,
                bookingRevision: booking.revision,
                reason: 'It stopped',
                ...args,
            },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    /** RENT-STOPS-1: the stop or the collection that stands. */
    const moment = async (on, reason) => {
        const { rows: [last], } = await pool.query(`SELECT * FROM (SELECT DISTINCT ON (u.evidence_id) u.evidence_id AS id, u.revision, u.effective_start AS start, u.voided
          FROM platform.booking_use_revisions u
          JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
          JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
         WHERE o.record_id=$1 AND u.evidence_kind='pause' AND u.reason=$2
         ORDER BY u.evidence_id, u.revision DESC) one WHERE NOT voided ORDER BY start DESC LIMIT 1`, [on.recordId, reason]);
        return last;
    };
    /** Put right to another time, or taken back without one. */
    const correctMoment = async (on, reason, start) => {
        const last = await moment(on, reason);
        strict_1.default.ok(last, reason);
        await step(on, 'correct_moment', {
            evidenceId: last.id,
            evidenceRevision: last.revision,
            ...(start === undefined ? { void: true } : { start }),
        });
    };
    /** Heard of only after the return. */
    const lateMoment = (on, which, start) => step(on, 'correct_moment', { moment: which, start });
    /** RENT-STOPS-1: another time of the return, or none: it is still out. */
    const returnedAt = async (on, end) => {
        const { rows: [use], } = await pool.query(`SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
         JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`, [on.recordId]);
        await step(on, 'correct', {
            evidenceId: use.id,
            evidenceRevision: use.revision,
            ...(end === undefined ? { takeBack: true } : { end }),
        });
    };
    return {
        step,
        returnedAt,
        notBack: (on) => returnedAt(on),
        lateMoment,
        moment,
        correctMoment,
        /** It is on its way back since then, or since now. */
        collect: (on, effectiveAt) => step(on, 'collected', {
            pauseReason: 'collected',
            ...(effectiveAt !== undefined && { effectiveAt }),
        }),
        down: (on, effectiveAt, until) => step(on, 'down', {
            pauseReason: 'serviceInterrupted',
            effectiveAt,
            ...(until !== undefined && { until }),
        }),
        /** Nothing is charged from then on, or from now. */
        stop: (on, effectiveAt) => step(on, 'charge_stop', {
            pauseReason: 'operatorRequested',
            ...(effectiveAt !== undefined && { effectiveAt }),
        }),
        /** The entry made last, taken off again. */
        undo: async (on) => {
            const { rows: [last], } = await pool.query(`SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
           JOIN ${OF_RECORD.replace(' f\n', ' f USING (tenant_id,environment_id,booking_id)\n')}
          WHERE o.record_id=$1 AND u.evidence_kind='pause' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`, [on.recordId]);
            await step(on, 'down_undo', {
                evidenceId: last.id,
                evidenceRevision: last.revision,
                void: true,
            });
        },
    };
}

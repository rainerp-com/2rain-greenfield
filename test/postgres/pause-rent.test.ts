// postgres-suite: postgres-302 (estimate 75 s)
/**
 * PAUSE-RENT-1: time in which the booked one did not work is not charged, on
 * PostgreSQL. 30.00 a day, billed every seven days, worked out by hand.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  civil,
  withBillingDraftsWorld,
  type BookingStep,
} from '../helpers/billing-drafts-world.js';

const HOUR = 3_600_000;

test(
  'a pause recorded on a booking takes its time off the charge',
  { timeout: 600_000 },
  async () => {
    await withBillingDraftsWorld(
      'pause-rent',
      { possession: { maxBackdateDays: 14, pause: true } },
      { daily: '30' },
      async (w) => {
        await w.pool.query(
          'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
        );
        await w.pool.query(
          'INSERT INTO public.booking_test_clock VALUES (now())',
        );
        await w.pool.query(
          'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
        );
        const midnight = (days: number) =>
          civil(days, true) as { civil: string; zone: string };
        const clock = async (days: number, offset = 0) => {
          const value = midnight(days);
          const { rows } = await w.pool.query<{ at: Date }>(
            "UPDATE public.booking_test_clock SET instant = ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond' RETURNING instant AS at",
            [value.civil, value.zone, offset],
          );
          return rows[0]!.at.toISOString();
        };
        const step = (b: BookingStep) => ({
          bookingId: b.bookingId,
          bookingRevision: b.revision,
          reason: null,
        });
        const out = async (name: string, starts: number, ends: number) => {
          const hire = await w.service(name, undefined, {
            starts,
            ends,
            midnight: true,
          });
          const unit = await hire.equipment();
          await clock(starts, -HOUR);
          const held = await hire.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: {
              kind: 'time',
              start: midnight(starts).civil,
              end: midnight(ends).civil,
            },
          });
          const agreed = await hire.book('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
          });
          await clock(starts);
          return { ...hire, booking: await hire.book('start', step(agreed)) };
        };
        const amounts = async (hire: Awaited<ReturnType<typeof out>>) => {
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          return (await hire.lines()).map((line) => line.amount);
        };

        const HOURS = (n: number) => n * HOUR;
        const NOTE = 'It would not start';
        type Hire = Awaited<ReturnType<typeof out>>;
        const instant = async (days: number, offset = 0) => {
          const value = midnight(days);
          const { rows } = await w.pool.query<{ at: Date }>(
            "SELECT ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond' AS at",
            [value.civil, value.zone, offset],
          );
          return rows[0]!.at.toISOString();
        };
        const down = (
          hire: Hire,
          booking: BookingStep,
          more: Record<string, string> = {},
        ) =>
          hire.book('down', {
            ...step(booking),
            reason: NOTE,
            pauseReason: 'serviceInterrupted',
            ...more,
          });
        const explained = async (hire: Hire) =>
          (await w.readQuote(hire.hire.recordId)).quote;
        const bill = async (hire: Hire, total: string) => {
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          const line = (await hire.lines()).find((l) => l.amount === total)!;
          assert.ok(line, `no line of ${total}`);
          await w.dateNote(line.note);
          assert.equal(await w.issue(line.note, total), 'succeeded');
        };

        // Seven days out, two whole days of them down (09:00 to 09:00), entered
        // as it happened: 5 x 30.00 = 150.00.
        const whole = await out('Whole days', -10, -3);
        await clock(-8, HOURS(9));
        const stopped = await down(whole, whole.booking);
        // One open at a time.
        await assert.rejects(down(whole, stopped), /booking\.invalidPause/u);
        await clock(-6, HOURS(9));
        const works = await whole.book('works_again', step(stopped));
        await clock(-3);
        await whole.book('return', step(works));
        assert.deepEqual(await amounts(whole), ['150.00']);

        // Entered in one go, two days later, with its end. An overlapping one,
        // one before the hand-over and one still to come are refused.
        const late = await out('Entered late', -10, -3);
        await clock(-4);
        const entered = await down(late, late.booking, {
          effectiveAt: await instant(-8, HOURS(9)),
          until: await instant(-6, HOURS(9)),
        });
        for (const [from, until, why] of [
          [
            await instant(-7),
            await instant(-5),
            /booking\.inconsistentTimeline/u,
          ],
          [
            await instant(-11),
            await instant(-9),
            /booking\.inconsistentTimeline/u,
          ],
          [
            await instant(-5),
            await instant(-3),
            /booking\.effectiveTimeOutsideBound/u,
          ],
          [await instant(-5), await instant(-5), /booking\.invalidPause/u],
        ] as const)
          await assert.rejects(
            down(late, entered, { effectiveAt: from, until }),
            why,
          );
        await clock(-3);
        const back = await late.book('return', step(entered));
        assert.deepEqual(await amounts(late), ['150.00']);

        // After the return: one more day, entered with its end only. Then
        // 4 x 30.00 = 120.00, and taken off again 150.00.
        await assert.rejects(
          down(late, back, { effectiveAt: await instant(-5) }),
          /booking\.(closed|invalidState)/u,
        );
        const more = await down(late, back, {
          effectiveAt: await instant(-5),
          until: await instant(-4),
        });
        assert.equal(more.state, 'returned');
        assert.deepEqual(await amounts(late), ['120.00']);
        const pauses = async (hire: Hire) =>
          (
            await w.pool.query<{ id: string; revision: number }>(
              `SELECT DISTINCT ON (u.evidence_id) u.evidence_id AS id, u.revision, u.voided, u.effective_start
                 FROM platform.booking_use_revisions u WHERE u.booking_id=$1 AND u.evidence_kind='pause'
                ORDER BY u.evidence_id, u.revision DESC`,
              [hire.booking.bookingId],
            )
          ).rows.sort((a, b) =>
            String(
              (
                a as never as { effective_start: Date }
              ).effective_start.toISOString(),
            ).localeCompare(
              (
                b as never as { effective_start: Date }
              ).effective_start.toISOString(),
            ),
          );
        const undo = async (hire: Hire, at: BookingStep) => {
          const last = (await pauses(hire)).at(-1)!;
          return hire.book('down_undo', {
            ...step(at),
            reason: 'Entered by mistake',
            evidenceId: last.id,
            evidenceRevision: last.revision,
            void: true,
          });
        };
        const undone = await undo(late, more);
        assert.deepEqual(await amounts(late), ['150.00']);
        // The undo takes back a pause and nothing else: not the use itself.
        const { rows: use } = await w.pool.query<{
          id: string;
          revision: number;
        }>(
          "SELECT evidence_id AS id, max(revision)::int AS revision FROM platform.booking_use_revisions WHERE booking_id=$1 AND evidence_kind='use' GROUP BY 1",
          [late.booking.bookingId],
        );
        await assert.rejects(
          late.book('down_undo', {
            ...step(undone),
            reason: 'Shorter',
            evidenceId: use[0]!.id,
            evidenceRevision: use[0]!.revision,
            end: await instant(-6),
          }),
          /booking\.invalidCorrection/u,
        );
        assert.deepEqual(await amounts(late), ['150.00']);

        // The whole hire down: nothing to bill.
        const none = await out('All of it', -10, -3);
        const never = await down(none, none.booking);
        await clock(-3);
        await none.book('return', step(never));
        assert.deepEqual(await amounts(none), []);

        // Two weeks. Week 1 is issued at 210.00; then two days of it are
        // entered. The issued invoice stays; the next is 12 x 30 - 210 = 150.
        const billed = await out('Billed first', -16, -2);
        await clock(-9);
        await bill(billed, '210.00');
        const after = await down(billed, billed.booking, {
          effectiveAt: await instant(-14),
          until: await instant(-12),
        });
        await clock(-2);
        await billed.book('return', step(after));
        assert.deepEqual(await amounts(billed), ['150.00', '210.00']);
        assert.equal(
          (await explained(billed)).inputs.evidence.pauses instanceof Array,
          true,
        );

        // Over after its one week: 5 x 30 = 150 against 210 issued. Nothing is
        // drafted, and the person is told that a credit is owed.
        const over = await out('Over', -10, -3);
        await clock(-3);
        const closed = await over.book('return', step(over.booking));
        await bill(over, '210.00');
        await down(over, closed, {
          effectiveAt: await instant(-8),
          until: await instant(-6),
        });
        assert.match(
          await w.generate(over.hire.recordId),
          /negativeDifference/u,
        );
        assert.deepEqual(
          (await over.lines()).map((l) => l.amount),
          ['210.00'],
        );
      },
    );
  },
);

// postgres-suite: postgres-57 (estimate 300 s)
/**
 * RENTAL-INVOICE-JOURNEY-1: one rental, end to end, through the real writers.
 * A hire (tenant-built agreement) is a tracked Booking slot and is billed by a
 * plan whose arrears source is the service-use evidence query over
 * booking.ownerUsage/v1: Hold, Confirm, Start and Return on Booking's own
 * production clock, Generate charges drafting fee note lines, Issue posting one
 * balanced ledger entry by role, Void and Generate again. Each assertion
 * message names the silent harm its removal would let through.
 *
 * Possession is stamped by Booking's decision clock (a start cannot precede its
 * hold), so a test can only possess for a moment: the rent is a fixed daily fee,
 * which the plan bills over the agreed interval and, beyond it, for the time
 * actually possessed (quote.ts advanceCoverage). The late subtest backdates
 * possession through the steward's correctActuals so the unit is held days past
 * the agreed end and those days bill at the daily rate.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { truncateBookingInstant } from '../../packages/canonical-model/src/booking.js';
import {
  withBillingDraftsWorld,
  type BillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import { NOTE } from '../helpers/open-item-fixture.js';
import { ZONE } from '../helpers/role-binding-fixture.js';

const role = (name: string) => `northstar.ledger:role.${name}`;
const DAY = 86_400_000;
const AGREEMENT = 'northstar.app:entity.custom_agreement';

interface Period {
  readonly start: string;
  readonly end: string;
  readonly cents: string;
}

test(
  'RENTAL-INVOICE-JOURNEY-1: a rental is held, picked up, returned, drafted, issued, posted, voided and drafted again',
  { timeout: 1_800_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'rental-invoice-journey',
      {
        posting: true,
        booking: { shape: 'daily', earlyReturn: { bill: 'actualEnd' } },
        lines: [{ componentId: 'rent', roleId: role('revenue') }],
      },
      { daily: '30' },
      async (w: BillingDraftsWorld) => {
        const scope = [w.tenant, w.environment];
        await w.pool.query(
          "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start,home_currency,home_currency_source) VALUES ($1,$2,$3,$4,'CAD','default')",
          [...scope, COMPANY, '2000-01-01'],
        );
        await w.pool.query(
          'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
          [...scope, COMPANY],
        );
        for (const [code, kind] of [
          ['1100', 'receivable'],
          ['1050', 'undeposited_funds'],
          ['4000', 'revenue'],
        ] as const)
          await w.pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
            [...scope, COMPANY, code, role(kind)],
          );
        const journal = async (noteId: string) =>
          (
            await w.pool.query<{ role: string; side: string; amount: string }>(
              `SELECT l.role_id AS role, l.side, l.amount::text AS amount
                 FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                  AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                ORDER BY l.role_id, l.side`,
              [...scope, noteId],
            )
          ).rows.map((r) => [r.role, r.side, r.amount]);
        const entryCount = async (noteId: string) =>
          Number(
            (
              await w.pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.ledger_entries
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                    AND reason_code='openItem.issue' AND entry_kind='posting'`,
                [...scope, noteId],
              )
            ).rows[0]!.n,
          );
        /** The hire's stored agreed start and end, as written, never read back from Billing. */
        const agreed = async (recordId: string) => {
          const row = (
            await w.pool.query<{ j: Record<string, unknown> }>(
              `SELECT to_jsonb(a) AS j FROM ${w.physical(AGREEMENT).table} a WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
              [...scope, recordId],
            )
          ).rows[0]!.j;
          const instants = Object.values(row)
            .filter(
              (v): v is string =>
                typeof v === 'string' &&
                /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+00:00$/u.test(v),
            )
            .map((v) => new Date(v).getTime())
            .sort((a, b) => a - b);
          assert.equal(instants.length, 2, 'the hire stores its two instants');
          return { start: instants[0]!, end: instants[1]! };
        };
        const step = (b: { bookingId: string; revision: number }) => ({
          bookingId: b.bookingId,
          bookingRevision: b.revision,
        });
        /** Hold, Confirm and Start; the production clock stamps possession. */
        const pickUp = async (
          s: Awaited<ReturnType<typeof w.service>>,
          until = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 16),
        ) => {
          const unit = await s.equipment();
          const held = await s.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'now', end: until },
          });
          const confirmed = await s.book('confirm', step(held));
          const started = await s.book('start', step(confirmed));
          assert.equal(started.state, 'inUse');
          return started;
        };
        const giveBack = async (
          s: Awaited<ReturnType<typeof w.service>>,
          started: Awaited<ReturnType<typeof pickUp>>,
        ) => {
          const returned = await s.book('return', step(started));
          assert.equal(returned.state, 'returned');
          const legs = await s.possession(started.bookingId);
          assert.equal(legs.length, 1, 'one possession leg');
          return {
            start: Date.parse(truncateBookingInstant(legs[0]!.start)),
            end: Date.parse(truncateBookingInstant(legs[0]!.end!)),
          };
        };
        /** The latest use leg of a booking, as the steward's correction names it. */
        const useLeg = async (bookingId: string) =>
          (
            await w.pool.query<{
              id: string;
              revision: number;
              start: string;
            }>(
              `SELECT evidence_id::text AS id, revision, to_jsonb(effective_start)#>>'{}' AS start
                 FROM platform.booking_use_revisions
                WHERE (tenant_id, environment_id, booking_id) = ($1,$2,$3) AND evidence_kind = 'use'
                ORDER BY revision DESC LIMIT 1`,
              [...scope, bookingId],
            )
          ).rows[0]!;
        const periods = async (recordId: string): Promise<Period[]> =>
          (await w.readQuote(recordId)).quote.lines.map((l) => ({
            start: String(l.servicePeriodStart),
            end: String(l.servicePeriodEnd),
            cents: String(l.differenceCents),
          }));
        /**
         * The company's business day now, from the database clock and the
         * company calendar (America/Edmonton). Posting refuses a line earned
         * after the document day (openItemPost.unearnedSuppliedLine), and the
         * last quoted day of a hire returned today is earned today in the
         * company's zone; a UTC-derived date is the company's yesterday from
         * 07:00 UTC onwards.
         */
        const businessToday = async () =>
          (
            await w.pool.query<{ day: string }>(
              'SELECT north_star_internal.business_day($1,$2,$3,now())::text AS day',
              [...scope, COMPANY],
            )
          ).rows[0]!.day;
        const issueNote = async (noteId: string, total: string) => {
          await w.dateNote(noteId, await businessToday());
          return w.issue(noteId, total);
        };
        const noteRevision = async (noteId: string) =>
          Number(
            (
              await w.pool.query<{ revision: string }>(
                `SELECT revision::text FROM ${w.physical(NOTE).table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [...scope, noteId],
              )
            ).rows[0]!.revision,
          );

        await t.test(
          'a late return drafts the agreed days, issues, posts, voids and drafts the same lines again',
          async () => {
            // Agreed seven days, ten days ago to three days ago; returned today.
            const s = await w.service('Late Hire', undefined, {
              starts: -10,
              ends: -3,
              midnight: true,
            });
            const started = await pickUp(s);
            const returned = await s.book('return', step(started));
            const window = await agreed(s.hire.recordId);
            assert.equal(window.end - window.start, 7 * DAY);
            // The steward backdates possession to the agreed start: the unit
            // was held from then until today, three days past the agreed end.
            const held = await useLeg(started.bookingId);
            await s.book('correctActuals', {
              bookingId: started.bookingId,
              bookingRevision: returned.revision,
              evidenceId: held.id,
              evidenceRevision: held.revision,
              start: new Date(window.start).toISOString(),
              reason: 'unit was collected on the agreed start',
            });
            const legs = await s.possession(started.bookingId);
            assert.equal(legs.length, 1, 'one possession leg');
            const leg = {
              start: Date.parse(truncateBookingInstant(legs[0]!.start)),
              end: Date.parse(truncateBookingInstant(legs[0]!.end!)),
            };
            assert.equal(leg.start, window.start, 'possession is backdated');
            assert.ok(leg.end > window.end + 3 * DAY, 'the return is late');

            // The quote: one daily period from the agreed start through the
            // day of the return, no gaps, the service ending at the return.
            const quoted = await periods(s.hire.recordId);
            const review = await w.readQuote(s.hire.recordId);
            assert.equal(review.status, 'due');
            assert.equal(review.quote.inputs.evidence.basis, 'actual');
            assert.equal(
              Date.parse(String(review.quote.inputs.evidence.serviceEnd)),
              leg.end,
              'the service must end at the stored return (billing the wrong end)',
            );
            assert.equal(Date.parse(quoted[0]!.start), window.start);
            quoted.forEach((p, i) => {
              assert.equal(Date.parse(p.end) - Date.parse(p.start), DAY);
              if (i > 0) assert.equal(p.start, quoted[i - 1]!.end);
            });
            assert.ok(Date.parse(quoted.at(-1)!.end) >= leg.end);
            assert.ok(Date.parse(quoted.at(-1)!.start) <= leg.end);
            assert.equal(
              quoted.length,
              Math.ceil((leg.end - window.start) / DAY),
              'a day of the hire is missing or invented',
            );
            // Rate and amount: CAD 30 for each agreed day, and CAD 30 for each
            // day held past the agreed end; the last day, part possessed, is
            // prorated by the milliseconds held.
            const agreedDays = quoted.filter(
              (p) => Date.parse(p.start) < window.end,
            );
            const lateDays = quoted.filter(
              (p) => Date.parse(p.start) >= window.end,
            );
            assert.deepEqual(
              agreedDays.map((p) => p.cents),
              Array(7).fill('3000'),
            );
            assert.ok(
              lateDays.length >= 3,
              'three days held past the agreed end',
            );
            const fullLate = lateDays.filter(
              (p) => Date.parse(p.end) <= leg.end,
            );
            assert.deepEqual(
              fullLate.map((p) => p.cents),
              Array(fullLate.length).fill('3000'),
              'a day held past the agreed end must be billed at the daily rate (late return billed free)',
            );
            assert.equal(fullLate.length, 3);
            for (const p of lateDays.slice(fullLate.length)) {
              const part = (3000 * (leg.end - Date.parse(p.start))) / DAY;
              assert.ok(
                Math.abs(Number(p.cents) - part) <= 1,
                'the last part-day is prorated by the time held',
              );
            }
            const cents = quoted.reduce((n, p) => n + Number(p.cents), 0);
            const total = (cents / 100).toFixed(2);

            // Generate drafts each quoted day with money on one fee note.
            const byAmount = (
              a: readonly (string | null)[],
              b: readonly (string | null)[],
            ) => Number(a[0]) - Number(b[0]);
            const amounts = quoted
              .filter((p) => Number(p.cents) > 0)
              .map((p) => (Number(p.cents) / 100).toFixed(2))
              .sort();
            assert.ok(amounts.length >= 10);
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const drafted = await s.lines();
            assert.deepEqual(
              drafted.map((l) => [l.amount, l.role]).sort(byAmount),
              amounts.map((amount) => [amount, role('revenue')]).sort(byAmount),
              'each agreed or late day is one line under the revenue role',
            );
            const noteId = drafted[0]!.note;
            assert.equal(new Set(drafted.map((l) => l.note)).size, 1);

            // Issue posts one balanced entry by role.
            assert.equal(await issueNote(noteId, total), 'succeeded');
            assert.equal(await entryCount(noteId), 1, 'one entry per issue');
            assert.deepEqual(await journal(noteId), [
              [role('receivable'), 'D', String(cents)],
              [role('revenue'), 'C', String(cents)],
            ]);
            // A second Generate over the issued draft adds nothing.
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            assert.equal(
              (await s.lines()).length,
              amounts.length,
              'issued days billed twice',
            );

            // Void releases the lines; Generate drafts the same lines again.
            const voided = await w.world.invoke('custom_fee_note_action_void', {
              recordId: noteId,
              expectedRevision: await noteRevision(noteId),
              arguments: {},
            });
            assert.equal(voided.outcome, 'succeeded', JSON.stringify(voided));
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const again = (await s.lines()).filter((l) => l.note !== noteId);
            assert.deepEqual(
              again.map((l) => [l.amount, l.role]).sort(byAmount),
              amounts.map((amount) => [amount, role('revenue')]).sort(byAmount),
              'a voided rental must be drafted again, line for line (lost period)',
            );
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            assert.equal(
              (await s.lines()).filter((l) => l.note !== noteId).length,
              amounts.length,
              'a re-run after the re-draft added lines (double billing)',
            );
          },
        );

        await t.test(
          'an early return bills the days kept, not the agreed days',
          async () => {
            // Seven agreed days, three days ago to four days ahead; returned today.
            const s = await w.service('Early Hire', undefined, {
              starts: -3,
              ends: 4,
              midnight: true,
            });
            const leg = await giveBack(s, await pickUp(s));
            const window = await agreed(s.hire.recordId);
            assert.equal(window.end - window.start, 7 * DAY);
            assert.ok(leg.end < window.end, 'the return is early');
            const quoted = await periods(s.hire.recordId);
            assert.equal(
              quoted.length,
              Math.ceil((leg.end - window.start) / DAY),
              'actualEnd must stop rent at the return day',
            );
            assert.ok(quoted.length < 7);
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            assert.deepEqual(
              (await s.lines()).map((l) => l.amount),
              Array(quoted.length).fill('30.00'),
              'days after an early return must not be drafted (overbilling)',
            );
          },
        );

        await t.test(
          'a booking change the record never saw fences the draft until Generate refreshes it',
          async () => {
            const s = await w.service('Fenced Hire', undefined, {
              starts: -3,
              ends: 4,
              midnight: true,
            });
            const started = await pickUp(s);
            const returned = await s.book('return', step(started));
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const before = await s.lines();
            const noteId = before[0]!.note;
            // The steward corrects the return time; the cursor moves, the
            // hire record does not.
            const leg = (
              await w.pool.query<{
                id: string;
                revision: number;
                start: string;
              }>(
                `SELECT evidence_id::text AS id, revision, to_jsonb(effective_start)#>>'{}' AS start
                   FROM platform.booking_use_revisions
                  WHERE (tenant_id, environment_id, booking_id) = ($1,$2,$3) AND evidence_kind = 'use'
                  ORDER BY revision DESC LIMIT 1`,
                [...scope, started.bookingId],
              )
            ).rows[0]!;
            await s.book('correctActuals', {
              bookingId: started.bookingId,
              bookingRevision: returned.revision,
              evidenceId: leg.id,
              evidenceRevision: leg.revision,
              end: new Date(Date.parse(leg.start) + 10).toISOString(),
              reason: 'return time corrected',
            });
            assert.match(
              await issueNote(noteId, String(before.length * 30)),
              /openItem\.lineSourceChanged/u,
              'a draft whose booking evidence moved must never be issued (fence bypass)',
            );
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const after = await s.lines();
            assert.deepEqual(
              after.map((l) => l.amount),
              before.map((l) => l.amount),
            );
            assert.ok(
              after.every((l) => !before.some((b) => b.lineId === l.lineId)),
              'the stale lines must be withdrawn and re-drafted, never kept',
            );
            assert.equal(
              await w.issue(after[0]!.note, String(after.length * 30)),
              'succeeded',
            );
          },
        );

        await t.test(
          'the early-return rule holds the service end at the agreed end or the minimum term, and bills only the days that have opened',
          async () => {
            const cases = [
              {
                rule: { bill: 'agreedEnd' },
                end: (window: { start: number; end: number }) => window.end,
              },
              {
                rule: {
                  bill: 'actualEnd',
                  minimumTerm: { period: 'day', count: 6 },
                },
                end: (window: { start: number; end: number }) =>
                  window.start + 6 * DAY,
              },
            ] as const;
            for (const { rule, end } of cases) {
              // A new plan digest has its own rate publication.
              await w.activateOptions({
                booking: { shape: 'daily', earlyReturn: rule },
              });
              await w.publishRates();
              const s = await w.service(`Held ${rule.bill}`, undefined, {
                starts: -3,
                ends: 4,
                midnight: true,
              });
              // Under agreedEnd the booking runs to the hire's own end: an
              // early return with the two ends apart bills differently by
              // either end, so it is refused by name (BILLING-BINDINGS-1B2;
              // fix round 2 narrowed it to exactly that case, and after the
              // return only the hire's Ends at can change). The wall time is
              // PostgreSQL's, as Booking reads it; the pinned Node agrees.
              const until =
                rule.bill === 'agreedEnd'
                  ? (
                      await w.pool.query<{ civil: string }>(
                        `SELECT to_char($1::timestamptz AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI') AS civil`,
                        [
                          new Date(
                            (await agreed(s.hire.recordId)).end,
                          ).toISOString(),
                          ZONE,
                        ],
                      )
                    ).rows[0]!.civil
                  : undefined;
              const leg = await giveBack(s, await pickUp(s, until));
              const window = await agreed(s.hire.recordId);
              const review = await w.readQuote(s.hire.recordId);
              assert.equal(review.status, 'due');
              assert.equal(
                Date.parse(String(review.quote.inputs.evidence.serviceEnd)),
                end(window),
                `${JSON.stringify(rule)} must hold the service end past the return`,
              );
              assert.ok(end(window) > leg.end);
              // Committed time after the return is owed only once it elapses:
              // the days that have opened are drafted, the later ones are not.
              const opened = Math.ceil((leg.end - window.start) / DAY);
              assert.equal(await w.generate(s.hire.recordId), 'succeeded');
              assert.deepEqual(
                (await s.lines()).map((l) => l.amount),
                Array(opened).fill('30.00'),
                'a day not yet opened must not be drafted (billing the future)',
              );
            }
          },
        );
      },
    );
  },
);

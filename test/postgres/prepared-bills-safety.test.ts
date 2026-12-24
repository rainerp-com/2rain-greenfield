// postgres-suite: postgres-325 (estimate 170 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, what must never happen: a period prepared twice
 * (two workers, a lost answer, a person pressing at the same moment), a person's
 * draft changed, a run that does more than draft, or that goes on after its owner
 * left. Hires, tools and units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { generateOf, preparing } from '../helpers/prepared-bills.js';
import {
  controls,
  DAY,
  HOUR,
  UNITS,
  withHires,
} from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['hour', 'day', 'week', 'fourWeek'],
  prices: PRICES,
} as const;
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;

test(
  'REPEAT-BILL-1: never twice, never over a person’s work, never more than the owner may',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'prepared-bills-safety',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        for (const [on, amounts] of [
          [await hire(HIRES, '2026-05-04T10:00', 2), PRICES],
          [await hire(UNITS, '2026-01-01T00:00', 2), ['250']],
        ] as const) {
          const shown = await review(on, amounts);
          assert.equal(
            (await on.post(controls(shown.html, 'confirmationGrant'))).status,
            303,
          );
        }
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const p = await preparing({ app, pool });
        try {
          // Ann holds the same rights in every company; her run is in one.
          const ann = await p.owner(null);
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const cents = async (record: string) =>
            (await p.standing(record)).map((l) => [l.from, l.to, l.cents]);
          const JAN = ['2026-01-01', '2026-02-01', '25000'];
          const FEB = ['2026-02-01', '2026-03-01', '25000'];
          const agreement = () => hire(UNITS, '2026-01-01T00:00', 181 - 1 / 24);
          const lastOf = async (record: string, schedule = scheduleId) =>
            (await p.itemsOf(schedule, record)).at(-1);

          await t.test('two workers at once draft a period once', async () => {
            const all = [];
            for (let k = 0; k < 4; k += 1) all.push(await agreement());
            await all[0]!.elapsed(since('2026-02-01'));
            await p.list(scheduleId, '2026-12-01');
            await Promise.all([p.drain(), p.drain(), p.drain()]);
            for (const on of all)
              assert.deepEqual(
                await cents(on.recordId),
                [JAN],
                'a period is prepared twice',
              );
          });

          await t.test(
            'the answer is lost after the commit: the next worker finds it and drafts nothing more',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-02-01'));
              await p.list(scheduleId, '2026-12-02');
              await assert.rejects(
                p.drain(async (view, request) => {
                  await p.act(view, request);
                  throw Object.assign(new Error('read ECONNRESET'), {
                    code: 'ECONNRESET',
                  });
                }),
                AggregateError,
              );
              await pool.query(
                "UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'",
              );
              await p.drain();
              assert.equal((await lastOf(on.recordId))?.state, 'done');
              assert.deepEqual(await cents(on.recordId), [JAN]);
            },
          );

          await t.test(
            'a person who billed it by hand, before or at the same moment, is not doubled',
            async () => {
              const [before, beside] = [await agreement(), await agreement()];
              await before.elapsed(since('2026-02-01'));
              await before.generate();
              await p.list(scheduleId, '2026-12-03');
              const { press } = await beside.prepare();
              await Promise.all([press(), p.drain()]);
              for (const on of [before, beside])
                assert.deepEqual(
                  await cents(on.recordId),
                  [JAN],
                  'a period is billed twice',
                );
              assert.equal((await p.standing(before.recordId))[0]!.run, false);
            },
          );

          await t.test(
            'a person and the run on the same record at once: the second waits, finds the draft of the first and is told no error',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              await on.elapsed(since('2026-03-01'));
              await p.list(scheduleId, '2026-12-04');
              const { press } = await on.prepare();
              // Neither writes before both have come to the record's charges.
              const gate = await pool.connect();
              try {
                await gate.query('BEGIN');
                await gate.query(
                  'SELECT FROM platform.billing_service_coverage WHERE service_record=$1 FOR UPDATE',
                  [on.recordId],
                );
                const both = Promise.all([press(), p.drain()]);
                for (let waiting = 0, tries = 0; waiting < 2; tries += 1) {
                  assert.ok(tries < 600, 'both must come to wait');
                  await new Promise((later) => setTimeout(later, 100));
                  waiting = Number(
                    (
                      await pool.query(
                        "SELECT count(*) AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()",
                      )
                    ).rows[0].n,
                  );
                }
                await gate.query('COMMIT');
                const [said] = await both;
                assert.match(
                  said,
                  /Generate charges: done/u,
                  'the second press looked before the first had written',
                );
              } finally {
                await gate.query('ROLLBACK');
                gate.release();
              }
              assert.equal(
                (await p.itemsOf(scheduleId, on.recordId)).find(
                  (item) => item.day === '2026-12-04',
                )?.state,
                'done',
                'the second press looked before the first had written',
              );
              assert.deepEqual(await cents(on.recordId), [JAN, FEB]);
            },
          );

          await t.test(
            'the end moved between two drafts: the run renews its own drafts and leaves no second one',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-03-01'));
              await p.run(scheduleId);
              const first = await p.standing(on.recordId);
              assert.deepEqual(await cents(on.recordId), [JAN, FEB]);
              await books.issue(first[0]!, '2026-03-01', '250');
              // It ends on 10 March instead of 30 June.
              await on.extend(68);
              await on.elapsed(since('2026-07-01'));
              await p.run(scheduleId);
              const after = await p.standing(on.recordId);
              assert.deepEqual(
                after.map((l) => l.cents),
                ['25000', '25000', '25000'],
                'January, February and the March that had begun',
              );
              assert.equal(after[0]!.line, first[0]!.line, 'the issued stays');
              assert.equal(
                after[1]!.invoice,
                first[1]!.invoice,
                'the draft of February is renewed on a second invoice',
              );
              await p.run(scheduleId);
              assert.equal((await p.standing(on.recordId)).length, 3);
            },
          );

          await t.test(
            'a draft a person changed, or made, is never touched; the reason is said',
            async () => {
              const [changed, own] = [await agreement(), await agreement()];
              await changed.elapsed(since('2026-02-01'));
              await own.generate();
              await p.run(scheduleId);
              const [line] = await p.standing(changed.recordId);
              await books.date(line!.invoice, '2026-02-02');
              for (const on of [changed, own]) await on.extend(150);
              await changed.elapsed(since('2026-03-01'));
              const before = [
                await p.standing(changed.recordId),
                await p.standing(own.recordId),
              ];
              await p.run(scheduleId);
              assert.deepEqual(
                [
                  await p.standing(changed.recordId),
                  await p.standing(own.recordId),
                ],
                before,
                'a run changes a draft that is a person’s',
              );
              const said = await lastOf(own.recordId);
              assert.equal(said?.state, 'failed');
              assert.match(
                said.reason!,
                /A person made the draft invoice that stands/u,
              );
            },
          );

          await t.test(
            'an invoice that was voided is not billed again by itself',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              const [line] = await p.standing(on.recordId);
              await books.issue(line!, '2026-02-01', '250');
              await books.voidInvoice(line!.invoice);
              await p.run(scheduleId);
              assert.deepEqual(
                await p.standing(on.recordId),
                [],
                'a voided invoice is billed again by itself',
              );
              const said = await lastOf(on.recordId);
              assert.match(
                `${String(said?.state)}: ${String(said?.reason)}`,
                /^failed: Invoice .* was voided on .*, and it was not billed again since\.$/u,
                'the receipt of the voided invoice answers for the record',
              );
            },
          );

          await t.test(
            'a run may do nothing else that a person confirms: no issue, no price',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              const [line] = await p.standing(on.recordId);
              const other = await agreement();
              await p.list(scheduleId, '2026-12-20');
              const tried: string[] = [];
              const refusals: string[] = [];
              const facts: string[] = [];
              await p.drain(async (view, request) => {
                if (tried.length) return p.act(view, request);
                for (const operationId of [
                  `${NS}operation.${HIRE_INVOICE}_action_issue`,
                  `${NS}operation.${HIRE_INVOICE}_action_void`,
                  `${NS}operation.${UNITS.local}_unit_rates_billing_publish`,
                ])
                  tried.push(
                    await p
                      .act(view, {
                        operationId,
                        input: {
                          recordId: line!.invoice,
                          expectedRevision: 1,
                          ...(operationId.includes('action') && {
                            arguments: {},
                          }),
                        },
                        idempotencyKey: randomUUID(),
                      })
                      .then(
                        () => 'done',
                        (error: Error) => error.name,
                      ),
                  );
                // The database by itself, whatever the application let through.
                for (const action of [
                  `${NS}operation.${HIRE_INVOICE}_action_issue`,
                  `${NS}operation.stock_move_post`,
                  `${NS}operation.custom_hires_tools_approve`,
                ])
                  refusals.push(await p.recordAs(view, action, line!.invoice));
                refusals.push(await p.publishAs(view));
                facts.push(
                  await p.factsAs(view, p.company),
                  await p.factsAs(view, randomUUID()),
                );
                return p.act(view, request);
              });
              assert.deepEqual(
                refusals,
                [
                  'standing.notListed',
                  'standing.notListed',
                  'standing.notListed',
                  'standing.needsAPerson',
                ],
                'the database lets a run do more than draft',
              );
              assert.deepEqual(
                facts,
                ['done', 'insufficient_privilege'],
                'a run reads the charges of another company',
              );
              assert.equal(tried.length, 3);
              assert.ok(
                tried.every(
                  (name) =>
                    name === 'SemanticOperationConfirmationRequiredError',
                ),
                tried.join(),
              );
              assert.deepEqual(await cents(other.recordId), [JAN]);
            },
          );

          await t.test(
            'the owner who set it up loses a right: nothing more is prepared, and it says why',
            async () => {
              const bob = await p.owner();
              const his = await p.setUp(bob, HIRES.local);
              const on = await hire(HIRES, '2026-05-04T10:00', 90);
              await on.out(null);
              await on.elapsed(15 * DAY + 4 * HOUR);
              await p.list(his.scheduleId, '2026-12-05');
              await pool.query(
                `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                  WHERE principal_id=$1 AND legal_entity_id IS NOT NULL`,
                [bob.principalId],
              );
              await p.drain();
              assert.deepEqual(
                await p.standing(on.recordId),
                [],
                'a run drafts after its owner lost the right',
              );
              const said = await lastOf(on.recordId, his.scheduleId);
              assert.equal(said?.state, 'stopped');
              const page = await p.view((view) =>
                app.runtime.preparedBills.read(
                  view,
                  generateOf(HIRES.local),
                  p.company,
                  1,
                ),
              );
              assert.match(
                page!.runs[0]!.stopped!,
                /lost (?:their rights in this company|a right it needs)\. An owner has to switch it on again/u,
              );
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: { unit: 'eachMonth', also: [], schedule: 'month' },
        prepared: [HIRES.local, UNITS.local],
      },
    );
  },
);

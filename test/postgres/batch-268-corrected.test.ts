// postgres-suite: postgres-342 (estimate 260 s)
/**
 * BATCH-268 on PostgreSQL: what HIRE-CORRECT-1 puts right beside a changed
 * quantity (REPEAT-BILL-1), a price agreed on the record (PRICE-KIND-1), a late
 * hand-over (HIRE-RIGHT-1) and the daily run. 30.00 for each started day, or 90,
 * 330 and 840 for a day, a week and 28 days. Every figure is worked out by hand.
 *
 * Hires, tools and mixers are a test case only (rule 17). A booked unit is
 * always one, so what an invoice for two of them leaves behind is written as
 * its own rows hold it (`asTwo`); no page can be asked.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { done, put, says } from '../helpers/hire-corrections.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import { generateOf, preparing } from '../helpers/prepared-bills.js';
import {
  confirm,
  MIXERS,
  named,
  percentOff,
  publish,
  SMALL,
} from '../helpers/price-kind.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  type HireRule,
  type Hires,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const NS = 'northstar.app:';
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days7',
  rule: 'Day rate',
  units: ['day'],
  prices: ['30'],
  corrections: true,
  hours: true,
} as const satisfies HireRule;
const KINDS = { ...MIXERS, corrections: true } as const satisfies HireRule;
const AGREED = '2026-05-04T10:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T16:00:00.000Z') + days * DAY).toISOString();
type Hire = Awaited<ReturnType<Hires['hire']>>;

test(
  'BATCH-268: a hand-over or return put right, beside what the other pieces changed',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'batch-268-corrected',
      [HIRES, KINDS],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const priced = await first.post({
          ...controls(await first.get(true), 'name="priceAmount0"'),
          priceAmount0: '30',
          priceFrom: '2026-01-01',
        });
        await confirm(first, priced);
        const small = await named(hires, 'sizes', 'Small');
        const mixer = async () => {
          const on = await hire(KINDS as typeof MIXERS, AGREED, 70);
          on.next.kind = small;
          on.next.booking = await on.book();
          return on;
        };
        await publish(await mixer(), 'group', SMALL);
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, HIRES.local);
        /** Prices are published at the server's clock; the hires run on the
         * test's, before it. */
        const agreed = async (said: Promise<string>) => {
          await said;
          await pool.query(
            `DO $$ BEGIN SET LOCAL session_replication_role=replica;
               UPDATE platform.billing_rate_tables t SET published_at=c.instant-interval '1 minute'
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant; END $$`,
          );
        };
        const step = async (
          on: Hire,
          role: string,
          verb: 'start' | 'return',
          effectiveAt: string,
        ) => {
          const { rows } = await pool.query<{ id: string; revision: number }>(
            `SELECT f.booking_id::text AS id,f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
            [on.recordId],
          );
          const result = await world.invoke(`${role}_${verb}`, {
            recordId: on.recordId,
            expectedRevision: (
              await world.read(
                role.replace(/_(?:tools|mixers)$/u, ''),
                on.recordId,
              )
            ).revision,
            arguments: {
              bookingId: rows[0]!.id,
              bookingRevision: rows[0]!.revision,
              reason: 'Entered late',
              effectiveAt,
            } as never,
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const TOOLS = 'custom_hires_tools';
        const cents = async (on: Hire) =>
          (await ready.standing(on)).map((line) => line.cents);
        /** Seven days invoiced: 210.00. */
        const week = async (name: string, back: boolean) => {
          const party = await customer(name);
          const on = await hire(HIRES, AGREED, 90, party);
          await on.out(back ? 7 * DAY : null);
          await on.elapsed(7 * DAY + HOUR);
          await on.generate();
          const [line] = await ready.standing(on);
          assert.equal(line!.cents, '21000');
          await books.issue(line!, '2026-05-12', '210');
          return { party, on, line: line! };
        };
        /** A record's amount as it is stored, made twice as much. */
        const twice = async (record: string) => {
          const { rows } = await pool.query<{ tab: string; col: string }>(
            `SELECT table_name AS tab, column_name AS col FROM information_schema.columns
              WHERE table_schema='north_star_module' AND data_type='numeric'`,
          );
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            let changed = 0;
            for (const { tab, col } of rows)
              changed +=
                (
                  await client.query(
                    `UPDATE north_star_module.${client.escapeIdentifier(tab)} SET ${client.escapeIdentifier(col)}=420
                      WHERE record_id=$1 AND ${client.escapeIdentifier(col)}=210`,
                    [record],
                  )
                ).rowCount ?? 0;
            assert.ok(changed > 0, 'no stored amount was found');
            await client.query(
              `UPDATE platform.billing_charge_lines SET cents=42000, fence=jsonb_set(fence,'{quantity}','"2"') WHERE line_id=$1`,
              [record],
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };

        await t.test(
          'an invoice for two, credited, its hand-over taken back: one unit out for 5 of the same days is 150.00',
          async () => {
            const { party, on, line } = await week('Never two', true);
            const note = await books.credit(party, line, '210', '2026-05-12');
            await note.issue();
            await twice(line.line);
            const { rows } = await pool.query<{ line: string }>(
              `SELECT record_id::text AS line FROM platform.trust_business_change_documents
                WHERE record_type LIKE '%custom_hire_credit_lines' ORDER BY recorded_at DESC LIMIT 1`,
            );
            await twice(rows[0]!.line);
            await done((await put(on, 'never')).press());
            await done((await put(on, 'never')).press());
            // Two of its days were invoiced for two.
            await step(on, TOOLS, 'start', at(5));
            await on.elapsed(10 * DAY);
            await step(on, TOOLS, 'return', at(10));
            await on.elapsed(10 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(
              (await cents(on)).sort(),
              ['15000', '42000'],
              'days are charged for the units of a hand-over that never was',
            );
          },
        );

        await t.test(
          'an invoice for two, one from day 8, the return corrected from day 10 to day 9: Generate and the plan both say 480.00',
          async () => {
            const { on, line } = await week('One of two', false);
            await twice(line.line);
            await step(on, TOOLS, 'return', at(10)).catch(async () => {
              await on.elapsed(10 * DAY);
              await step(on, TOOLS, 'return', at(10));
            });
            await on.elapsed(10 * DAY + HOUR);
            const correction = await put(on, 'back', '2026-05-13T10:00');
            assert.doesNotMatch(
              correction.shown,
              /too much|give a credit/u,
              'the plan charges the invoiced days for the units of now',
            );
            await done(correction.press());
            assert.doesNotMatch(
              words(await on.get()),
              /too much|give a credit/u,
              'the record calls a right invoice too much',
            );
            assert.doesNotMatch(await on.generate(), /too much|by hand/u);
            assert.deepEqual(await cents(on), ['42000', '6000']);
          },
        );

        const AGAIN =
          'CAD 30.00 of the CAD 210.00 billed for the hand-over that was taken back was credited, so that time is charged again. If any of it was goodwill, change the amount on the draft.';
        await t.test(
          'a goodwill credit before the take-back: 30.00 is charged again, and the amount is said before the yes, once',
          async () => {
            const { party, on, line } = await week('Goodwill', true);
            const note = await books.credit(party, line, '30', '2026-05-12');
            await note.issue();
            await done((await put(on, 'never')).press());
            await done((await put(on, 'never')).press());
            await step(on, TOOLS, 'start', at(5));
            await on.elapsed(14 * DAY + HOUR);
            // Nine days are 270.00, and 180.00 of the invoice still stands.
            says(await on.generate(), AGAIN);
            assert.deepEqual((await cents(on)).sort(), ['21000', '9000']);
            const [, bill] = await ready.standing(on);
            await books.issue(bill!, '2026-05-19', '90');
            await on.elapsed(21 * DAY + HOUR);
            assert.doesNotMatch(
              await on.generate(),
              /was credited, so that time is charged again/u,
              'a credit that is charged again already is said on a later bill',
            );
            assert.deepEqual((await cents(on)).sort(), [
              '21000',
              '21000',
              '9000',
            ]);
          },
        );

        await t.test(
          'taken back after its hours are over it is "no show" again: open to a late hand-over, and its dates stay',
          async () => {
            const on = await hire(HIRES, AGREED, 2);
            await on.out(null);
            await on.elapsed(3 * DAY);
            await done((await put(on, 'never')).press());
            const state = async () =>
              (
                await pool.query<{ state: string }>(
                  `SELECT f.state FROM platform.booking_commitments f
                     JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
                  [on.recordId],
                )
              ).rows[0]!.state;
            assert.equal(await state(), 'confirmed');
            assert.match(
              words(await on.get()),
              /Hand over Tools/u,
              'the late hand-over is not offered',
            );
            // The unit is asked for by somebody else, which settles the clock.
            const other = await hire(HIRES, '2026-05-10T10:00', 2);
            other.next.unit = on.booked[0]!;
            await on.elapsed(3 * DAY + HOUR);
            await other.step('hold', {
              resourceId: on.booked[0]!,
              quantity: '1',
              interval: {
                kind: 'time',
                start: '2026-05-10T10:00',
                end: '2026-05-12T10:00',
              },
            });
            assert.equal(await state(), 'noShow');
            const later = await world
              .invoke(`${HIRES.local}_update`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(HIRES.local, on.recordId))
                  .revision,
                patch: {
                  [`${NS}field.${HIRES.local}_ends_at`]: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: '2026-05-13T10:00',
                    zone: 'America/Edmonton',
                  },
                },
              })
              .then(
                (r) => r.outcome,
                (error: Error) => error.message,
              );
            assert.match(
              later,
              /is also the end of this record's booking/u,
              'the dates left the booking that may still go out',
            );
            await step(on, TOOLS, 'start', at(1));
            await step(on, TOOLS, 'return', at(2));
            await on.elapsed(4 * DAY);
            await on.generate();
            assert.deepEqual(await cents(on), ['3000']);
          },
        );

        await t.test(
          'ten per cent off from day 8, then the return corrected by two days: 54.00 is the next bill, and nothing is too much or by hand',
          async () => {
            const role = 'custom_long_hires_mixers';
            const on = await mixer();
            await on.out(null);
            await on.elapsed(7 * DAY + HOUR);
            await on.generate();
            await on.issue();
            await agreed(confirm(on, await percentOff(on, '10')));
            await on.elapsed(10 * DAY);
            await step(on, role, 'return', at(10));
            await on.elapsed(10 * DAY + HOUR);
            await on.generate();
            // A week and 3 days at the new prices are 540.00, less 297.00.
            assert.deepEqual(await cents(on), ['33000', '24300']);
            await on.issue();
            await on.elapsed(13 * DAY);
            const correction = await put(on, 'back', '2026-05-16T10:00', role);
            assert.doesNotMatch(correction.shown, /too much|by hand/u);
            says(correction.shown, 'CAD 54.00');
            await done(correction.press());
            assert.doesNotMatch(
              words(await on.get()),
              /too much|by hand|give a credit/u,
              'the one sum does not follow the price agreed half way',
            );
            await on.generate();
            assert.deepEqual(await cents(on), ['33000', '24300', '5400']);
          },
        );

        await t.test(
          'handed over again after the prices went up: the invoice and the prices it was made at stay',
          async () => {
            const role = 'custom_long_hires_mixers';
            const on = await mixer();
            await on.out(null);
            await on.elapsed(7 * DAY + HOUR);
            await on.generate();
            await on.issue();
            await on.elapsed(8 * DAY);
            const other = await mixer();
            await on.elapsed(8 * DAY);
            await agreed(
              publish(other, 'group', ['95.00', '400.00', '900.00']),
            );
            await done((await put(on, 'never', undefined, role)).press());
            await step(on, role, 'start', at(6));
            await on.elapsed(14 * DAY + HOUR);
            await on.generate();
            const [week1, ...more] = await cents(on);
            assert.equal(week1, '33000', 'an issued invoice changed');
            // Eight days since day 6 are a week and a day. They began at the
            // prices of the invoice and go on by them: 420.00 less 330.00.
            assert.deepEqual(more, ['9000']);
          },
        );

        /** "Ready to check", as anybody reads it, and its row of one record. */
        const list = new URL('/', app.baseUrl);
        list.searchParams.set(
          'surface',
          `${NS}surface.custom_hire_invoice_list`,
        );
        list.searchParams.set(
          `${NS}parameter.custom_hire_invoice_list_legal_entity_scope`,
          COMPANY,
        );
        list.searchParams.set('check', '1');
        const row = async (id: string) => {
          const answer = await fetch(list, {
            headers: { cookie: 'northstar-demo-actor=manager' },
          });
          const html = await answer.text();
          assert.equal(answer.status, 200, words(html).slice(-900));
          const found = [...html.matchAll(/<tr>[\s\S]*?<\/tr>/gu)]
            .map((m) => m[0])
            .filter((one) => one.includes(id));
          return found.map(words).join(' | ');
        };
        const p = await preparing({ app, pool });
        try {
          const { scheduleId } = await p.setUp(await p.owner(), HIRES.local);

          await t.test(
            'back earlier than was billed: the daily run bills nothing and names what a person has to credit, until it is given',
            async () => {
              const { party, on, line } = await week('Not settled', true);
              await done((await put(on, 'back', '2026-05-09T10:00')).press());
              await p.run(scheduleId);
              const [item] = await p.itemsOf(scheduleId, on.recordId);
              assert.equal(
                item?.state,
                'failed',
                `a hire with something left to do is passed over as settled: ${JSON.stringify(item)}`,
              );
              says(item!.reason ?? '', 'CAD 60.00');
              assert.match(item!.reason!, /give a credit/u);
              assert.deepEqual(await cents(on), ['21000']);
              says(await row(on.recordId), 'give a credit for CAD 60.00');
              // Ann gives two thirds of it, then the rest.
              const credit = async (amount: string) =>
                (await books.credit(party, line, amount, '2026-05-12')).issue();
              await credit('40');
              const part = await row(on.recordId);
              says(part, 'give a credit for CAD 20.00');
              assert.doesNotMatch(part, /60\.00/u);
              await credit('20');
              assert.equal(
                await row(on.recordId),
                '',
                'a credit that was given is asked for again',
              );
              const due = await p.view((view) =>
                p.work.due.read({
                  view,
                  companyId: COMPANY,
                  day: '',
                  payload: { generateOperationId: generateOf(HIRES.local) },
                  after: null,
                  limit: 25,
                }),
              );
              assert.ok(
                !due.due.some((one) => one.recordId === on.recordId),
                'whoever presses next is offered it again',
              );
            },
          );

          await t.test(
            'a draft made by itself says beside its amount what was credited and is charged again',
            async () => {
              const { party, on, line } = await week('By itself', true);
              await (
                await books.credit(party, line, '30', '2026-05-12')
              ).issue();
              await done((await put(on, 'never')).press());
              await done((await put(on, 'never')).press());
              await step(on, TOOLS, 'start', at(5));
              await on.elapsed(14 * DAY + HOUR);
              await p.run(scheduleId);
              assert.deepEqual((await cents(on)).sort(), ['21000', '9000']);
              const [, draft] = await ready.standing(on);
              says(await row(draft!.invoice), AGAIN);
            },
          );
        } finally {
          await p.close();
        }

        t.diagnostic(await databaseSize(pool));
      },
      {
        onTestClock: true,
        credits: true,
        prepared: [HIRES.local],
      },
    );
  },
);

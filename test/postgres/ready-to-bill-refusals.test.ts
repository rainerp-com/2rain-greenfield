// postgres-suite: postgres-282 (estimate 150 s)
/**
 * BILL-AT-CAP-1, review B2, on PostgreSQL: what a press on "Ready to bill"
 * refuses. Generate itself asks under the record's lock whether the record is
 * held, its draft changed by a person or its amount another; a record of
 * another company, one that fails half way, a month closed between draft and
 * issue; and the rows a page had no time left for.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { chargesSoFar } from '../../packages/postgres-provider/src/charge-so-far.js';
import { pressedOnList } from '../../packages/postgres-provider/src/billing-generate.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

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
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * DAY + 4 * HOUR;

test(
  'BILL-AT-CAP-1: what a press on Ready to bill refuses',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'ready-to-bill-refusals',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        const done = await priced.post(
          controls(shown.html, 'confirmationGrant'),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const { readyUrl, read, rowOf, press, standing } = readyPages(
          { app, pool },
          HIRES.local,
        );
        type Hire = Awaited<ReturnType<typeof hire>>;
        const cents = async (on: Hire) =>
          (await standing(on)).map((l) => l.cents);
        const due = async () => {
          const on = await hire(HIRES, AGREED, 90);
          await on.out(null);
          await on.elapsed(REACHED);
          return on;
        };
        /** The press as Generate gets it, without the page's own look first. */
        const straight = async (on: Hire, amount: string, again = false) => {
          const answer = await pressedOnList({ again, amount }, async () =>
            world.invoke('custom_hires_billing_generate', {
              recordId: on.recordId,
              expectedRevision: (await world.read(HIRES.local, on.recordId))
                .revision,
            }),
          );
          return 'refused' in answer ? answer.refused : answer.done.outcome;
        };

        await t.test(
          'under the lock: another amount than the one seen bills nothing',
          async () => {
            const on = await due();
            const said = await straight(on, '900.00');
            assert.deepEqual(await cents(on), [], 'another amount is billed');
            assert.match(
              said,
              /The amount is CAD 1000\.00 now, not CAD 900\.00/u,
            );
            assert.equal(await straight(on, '1000.00'), 'succeeded');
            assert.deepEqual(await cents(on), ['100000']);
          },
        );

        await t.test(
          'under the lock: a voided invoice holds the record',
          async () => {
            const on = await due();
            await straight(on, '1000.00');
            const [line] = await standing(on);
            await books.issue(line!, '2026-05-19', '1000');
            await books.voidInvoice(line!.invoice);
            const said = await straight(on, '1000.00');
            assert.deepEqual(await cents(on), [], 'a held record is billed');
            assert.match(said, /Invoice HI-\d+ was voided/u);
            assert.equal(await straight(on, '1000.00', true), 'succeeded');
            assert.deepEqual(await cents(on), ['100000']);
          },
        );

        await t.test(
          'under the lock: a draft a person changed is left alone',
          async () => {
            const on = await due();
            await straight(on, '1000.00');
            const before = await standing(on);
            await books.date(before[0]!.invoice, '2026-05-19');
            await on.elapsed(44 * DAY);
            const said = await straight(on, '1000.00');
            assert.deepEqual(
              await standing(on),
              before,
              'a draft a person changed is written over',
            );
            assert.match(said, /A person changed its draft invoice/u);
          },
        );

        await t.test(
          'a press that names a record of another company bills nothing',
          async () => {
            const on = await due();
            // As if the record were another company's: its stored company.
            const { rows } = await pool.query<{ name: string }>(
              `SELECT c.table_name AS name FROM information_schema.columns c
                WHERE c.table_schema='north_star_module' AND c.column_name='record_id'`,
            );
            const client = await pool.connect();
            let moved = 0;
            try {
              await client.query('SET session_replication_role = replica');
              for (const { name } of rows) {
                const row = (
                  await client.query<{ row: Record<string, unknown> }>(
                    `SELECT to_jsonb(x) AS row FROM north_star_module."${name}" x WHERE record_id=$1`,
                    [on.recordId],
                  )
                ).rows[0]?.row;
                for (const [column, value] of Object.entries(row ?? {}))
                  if (value === COMPANY) {
                    await client.query(
                      `UPDATE north_star_module."${name}" SET "${column}"=$2 WHERE record_id=$1`,
                      [on.recordId, crypto.randomUUID()],
                    );
                    moved++;
                  }
              }
              await client.query('RESET session_replication_role');
            } finally {
              client.release();
            }
            assert.ok(moved > 0, 'the record has a stored company');
            assert.equal(await rowOf(on), null, 'the list shows it');
            const other = await due();
            const said = await press({
              [on.recordId]: '1000.00',
              [other.recordId]: '1000.00',
            });
            assert.match(
              said,
              /A record : not billed\. It cannot be read in this company now\./u,
            );
            assert.match(said, /Hire : draft invoice of CAD 1,000\.00 made/u);
            assert.deepEqual(
              await on.lines(),
              [],
              'a record of another company is billed',
            );
            assert.deepEqual(await cents(other), ['100000']);
          },
        );

        await t.test(
          'one record fails half way: nothing of it stays, the others are billed',
          async () => {
            const [first, broken, last] = [
              await due(),
              await due(),
              await due(),
            ];
            // The database refuses its charges after its draft was written.
            await pool.query(
              `CREATE FUNCTION public.break_one() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 IF NEW.service_record='${broken.recordId}' THEN RAISE EXCEPTION 'no space left on device'; END IF; RETURN NEW; END $$`,
            );
            await pool.query(
              'CREATE TRIGGER break_one BEFORE INSERT ON platform.billing_charge_sets FOR EACH ROW EXECUTE FUNCTION public.break_one()',
            );
            const invoices = async () =>
              Number(
                (
                  await pool.query<{ n: string }>(
                    'SELECT count(*) AS n FROM platform.open_item_supplied_lines',
                  )
                ).rows[0]!.n,
              );
            const before = await invoices();
            const said = await press({
              [first.recordId]: '1000.00',
              [broken.recordId]: '1000.00',
              [last.recordId]: '1000.00',
            });
            assert.equal(
              said.match(/draft invoice of CAD 1,000\.00 made/gu)?.length,
              2,
            );
            assert.match(
              said,
              /not billed\. This could not be finished\. Open the record/u,
            );
            assert.doesNotMatch(said, /no space left/u);
            assert.deepEqual(await cents(first), ['100000']);
            assert.deepEqual(await cents(last), ['100000']);
            assert.deepEqual(await broken.lines(), []);
            assert.equal(await invoices(), before + 2);
            await pool.query(
              'DROP TRIGGER break_one ON platform.billing_charge_sets',
            );
            // Pressed again once it works: billed, once.
            await press({ [broken.recordId]: '1000.00' });
            assert.deepEqual(await cents(broken), ['100000']);
          },
        );

        await t.test(
          'rows a page had no time for are said so, and the next look begins with them',
          async () => {
            const three = [await due(), await due(), await due()];
            const { host, port, database } = pool.options;
            const runtime = new pg.Pool({
              ...pool.options,
              host,
              port,
              database,
              user: 'north_star_runtime',
            });
            /** A clock that jumps past the page's time after some looks. */
            const after = async (looks: number) => {
              let asked = 0;
              const reader = chargesSoFar(
                runtime,
                app.runtime.queryGateway,
                () => (++asked > looks ? 60_000 : 0),
              );
              return app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  const answer = await reader.read(view, {
                    quoteQueryId: reader.quoteFor(
                      view,
                      'northstar.app:entity.custom_hires',
                    )!,
                    records: await Promise.all(
                      three.map(async ({ recordId }) => ({
                        recordId,
                        revision: (await world.read(HIRES.local, recordId))
                          .revision,
                      })),
                    ),
                    company: COMPANY,
                    due: true,
                  });
                  assert.ok(answer.status === 'read');
                  return answer.cells;
                },
              );
            };
            const leftOf = (cells: Awaited<ReturnType<typeof after>>) =>
              three.filter(({ recordId }) => {
                const cell = cells[recordId]!;
                return cell.status === 'refused' && cell.kind === 'later';
              });
            const cells = await after(2);
            const later = leftOf(cells);
            assert.equal(later.length, 2, JSON.stringify(cells));
            // The time is used up before the first row: one is done all the
            // same, so that asking again always gets further.
            assert.equal(leftOf(await after(1)).length, 2);
            await runtime.end();
            const url = readyUrl();
            url.searchParams.set(
              'rest',
              later.map(({ recordId }) => recordId).join(','),
            );
            const html = await read(url);
            assert.match(
              words(html),
              /only at the 2 left over before\. Something is due now on 2 of them/u,
            );
            for (const { recordId } of three)
              assert.equal(
                html.includes(`name="bill_${recordId}"`),
                later.some((on) => on.recordId === recordId),
              );
          },
        );

        await t.test(
          'the month is closed between the early draft and its issue: refused, then issued on an open day',
          async () => {
            const on = await due();
            await straight(on, '1000.00');
            const [line] = await standing(on);
            const client = await pool.connect();
            try {
              await client.query('SET session_replication_role = replica');
              await client.query(
                "UPDATE platform.ledger_companies SET closed_through='2026-05-31' WHERE company_id=$1",
                [COMPANY],
              );
              await client.query('RESET session_replication_role');
            } finally {
              client.release();
            }
            await assert.rejects(
              books.issue(line!, '2026-05-19', '1000'),
              /closed/iu,
            );
            assert.deepEqual(await cents(on), ['100000']);
            await books.issue(line!, '2026-06-01', '1000');
            assert.match(await on.generate(), /Nothing new to charge\./u);
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);

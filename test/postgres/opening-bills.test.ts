// postgres-suite: postgres-491 (estimate 210 s)
/**
 * MOVE-IN-1 on PostgreSQL, through the pages: what customers still owe and what
 * is still owed to suppliers comes over from the old system, once. The figures
 * are the brief's: 1,200.00 and 300.00 owed by customers, 450.00 to a supplier.
 * IMPORT-BOOKS-1: the page is a saved design of “Records from a file”; what it
 * promised before is asked of the block here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  BILL,
  formOf,
  INVOICE,
  LEFT,
  moveInWorld,
  NS,
} from '../helpers/move-in-world.js';
import { correctRate, useOtherCurrencies } from '../helpers/other-currency.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'open bills of customers and suppliers come over at the start day, once',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'opening-bills',
      async ({ connection, pool }) => {
        const w = await moveInWorld(connection as never, pool, 'opening-bills');
        try {
          const aspen = await w.party('C-01', 'Aspen');
          const birch = await w.party('C-02', 'Birch & Co');
          await w.party('S-01', 'Cedar Supply');
          await w.party('S-02', 'Dogwood');
          const HEAD = [
            'Customer',
            'Number',
            'Date',
            'Due date',
            'Amount left',
          ];
          const TWO = [
            HEAD,
            ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1,200.00'],
            ['birch  & co', 'INV-82', '2026-01-10', '', '300'],
          ];

          await t.test(
            'ADOPT-4: without books they come in too, and nothing is said of books',
            async () => {
              const list = await w.list(INVOICE);
              assert.match(list.text, /Open bills at the start day/u);
              const page = await w.open(INVOICE);
              assert.equal(page.status, 200, page.text.slice(-600));
              const review = await w.read(INVOICE, TWO, '1,500.00');
              assert.match(
                review.text,
                /Comes onto what customers owe: CAD 1,500\.00/u,
              );
              assert.match(review.text, /with its old number/u);
              const done = await w.confirm(INVOICE, review);
              assert.equal(done.status, 200, done.text.slice(0, 900));
              const after = await w.open(INVOICE);
              assert.match(
                after.text,
                /Brought in so far: CAD 1,500\.00 on 2 documents/u,
              );
              for (const { text } of [page, review, done, after])
                assert.doesNotMatch(
                  // The name of the act is the design's (step-catalog.ts).
                  text.replaceAll('Bring in as open when the books start', ''),
                  /\b(?:books?|accounts?|journal|ledger|entry)\b/iu,
                );
              const again = await w.read(INVOICE, TWO);
              assert.match(again.text, /Nothing to add/u);
              assert.deepEqual(await w.net(), {});
              const back = await w.takeBack(INVOICE, done);
              assert.equal(back.status, 200, back.text.slice(0, 900));
              assert.doesNotMatch(
                (await w.open(INVOICE)).text,
                /Brought in so far/u,
              );
              assert.deepEqual(await w.net(), {});
            },
          );
          await w.books();

          await t.test('every row that cannot be read is named', async () => {
            const said = async (row: string[], words: RegExp) => {
              const page = await w.read(INVOICE, [HEAD, row]);
              assert.match(page.text, words);
              assert.match(page.text, /Nothing to add/u);
              assert.doesNotMatch(page.html, /confirmToken/u);
            };
            const good = ['Aspen', 'X-1', '2025-11-20', '', '5.00'];
            const but = (at: number, value: string) =>
              good.map((v, i) => (i === at ? value : v));
            await said(but(0, 'Asp'), /No Customer called "Asp" was found/u);
            await said(but(1, ''), /Number Without it nobody can tell/u);
            await said(but(2, '03/04/2025'), /not clear whether the day/u);
            await said(but(2, '2025-02-30'), /“?"?2025-02-30"? is not a date/u);
            await said(
              but(2, '2026-01-15'),
              /on or after the day the books start/u,
            );
            await said(
              but(3, '2025-11-01'),
              /due on 2025-11-01, before its own/u,
            );
            await said(but(4, '1.200'), /comma or the point/u);
            await said(but(4, '0.00'), /has to be more than nothing/u);
            await said(but(4, '-5.00'), /has to be more than nothing/u);
            await said(but(4, 'USD 5'), /The file says USD here/u);
            // CURRENCY-1: home money is no question of a rate, so its own fault is said.
            await said(but(4, '10.123'), /decimals/u);
            const twice = await w.read(INVOICE, [HEAD, good, good]);
            assert.match(twice.text, /3 .*The same Number as row 2/u);
            const four = await w.read(INVOICE, [good.slice(0, 4)]);
            assert.match(four.text, /Pasted line 1 has 4 columns, not 5/u);
            assert.deepEqual(await w.net(), {});
          });

          await t.test(
            'a sum that is not the old total enters nothing',
            async () => {
              const page = await w.read(INVOICE, TWO, '1,600.00');
              assert.doesNotMatch(
                page.html,
                /confirmToken/u,
                'a sum that is not the old total passed',
              );
              assert.match(
                page.text,
                /add up to 1,500\.00 CAD, and the total you typed is 1,600\.00 CAD: 100\.00 CAD is missing\. Nothing is saved/u,
              );
              assert.deepEqual(await w.net(), {});
            },
          );

          const review = await w.read(INVOICE, TWO, '1,500.00');
          let first: Awaited<ReturnType<typeof w.confirm>>;
          await t.test('read, then confirmed: two open invoices', async () => {
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(
              review.text,
              /rows add up to 1,500\.00 CAD, the total of Amount left you typed/u,
            );
            assert.match(
              review.text,
              /onto what customers owe, against opening balances: CAD 1,500\.00/u,
            );
            assert.match(review.text, /one entry on 2026-01-14/u);
            assert.match(
              review.text,
              /Tax inside an open one is not worked out/u,
            );
            assert.deepEqual(
              await w.net(),
              {},
              'reading alone booked something',
            );
            const done = await w.confirm(INVOICE, review);
            first = done;
            assert.equal(done.status, 200, done.text.slice(0, 1200));
            assert.match(done.text, /Added 2 records/u);
            assert.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
            const { rows } = await pool.query<{ e: string }>(
              `SELECT entry_kind||' '||reason_code||' '||accounting_date AS e FROM platform.ledger_entries WHERE company_id=$1`,
              [COMPANY],
            );
            assert.deepEqual(
              rows.map((r) => r.e),
              Array(2).fill('opening openItem.carryIn 2026-01-14'),
            );
            assert.match(
              done.text,
              /On 2026-01-14, CAD 1,500\.00 is owed by customers in all, and the receivable account holds the same/u,
            );
          });

          await t.test('sent again, and typed again: nothing new', async () => {
            const again = await w.confirm(INVOICE, review);
            assert.equal(again.status, 409, again.text.slice(0, 1200));
            assert.match(again.text, /Already added.*: 2 records/u);
            // The whole list again, under its headings and without them: every
            // row is there, and the total still ties.
            for (const rows of [TWO, TWO.slice(1)]) {
              const same = await w.read(INVOICE, rows, '1,500.00');
              assert.match(same.text, /Nothing to add/u);
              assert.match(same.text, /not added again 2 \(rows 2, 3\)/u);
              assert.doesNotMatch(same.html, /confirmToken/u);
            }
            const other = await w.read(INVOICE, [
              ['Birch & Co', 'inv-71 ', '2025-11-20', '', '1200'],
            ]);
            assert.match(
              other.text,
              /this Number is there, and its Customer is another one/u,
            );
            assert.doesNotMatch(
              other.html,
              /confirmToken/u,
              'a number that is there passed',
            );
            assert.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
          });

          await t.test(
            'the same amounts in another currency are said, not dropped',
            async () => {
              const page = await w.read(INVOICE, TWO, '1,500.00', undefined, {
                [`currency:${LEFT}`]: 'USD',
              });
              assert.match(
                page.text,
                /A record with this Number is there, and its currency is CAD, not USD/u,
              );
              assert.match(page.text, /not added again 0/u);
              assert.doesNotMatch(page.html, /confirmToken/u);
              assert.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
            },
          );

          await t.test(
            'two people at one moment: one of them is told',
            async () => {
              const row = [['Aspen', 'INV-90', '2026-01-02', '', '40.00']];
              const [one, two] = [
                await w.read(INVOICE, row),
                await w.read(INVOICE, row),
              ];
              const answers = await Promise.all([
                w.confirm(INVOICE, one),
                w.confirm(INVOICE, two),
              ]);
              assert.equal(
                answers.filter((a) => /Added 1 record/u.test(a.text)).length,
                1,
                answers.map((a) => a.text.slice(0, 400)).join('\n'),
              );
              assert.equal((await w.net())['1100'], 154000);
            },
          );

          await t.test('one form pressed twice at one moment', async () => {
            const form = await w.read(INVOICE, [
              ['Aspen', 'INV-93', '2026-01-02', '', '25.00'],
              ['Aspen', 'INV-94', '2026-01-02', '', '35.00'],
            ]);
            const before = (await w.net())['1100']!;
            const answers = await Promise.all([
              w.confirm(INVOICE, form),
              w.confirm(INVOICE, form),
            ]);
            const said = answers.map((a) => a.text.slice(0, 500)).join('\n');
            assert.equal((await w.net())['1100'], before + 6000, said);
            // Whoever comes second is never told that nothing went in.
            for (const { text } of answers) {
              assert.match(text, /Added 2 records|Already added|in already/u);
              assert.doesNotMatch(
                text,
                /nothing was added|Nothing has been/u,
                said,
              );
            }
            for (const number of ['INV-93', 'INV-94']) {
              const { rows } = await pool.query<{ recordId: string }>(
                'SELECT record_id AS "recordId" FROM platform.open_item_carry_ins WHERE legacy_number=$1',
                [number],
              );
              assert.equal(rows.length, 1, number);
              await w.world.invoke(`${INVOICE}_action_void`, {
                recordId: rows[0]!.recordId,
                expectedRevision: (
                  await w.world.read(INVOICE, rows[0]!.recordId)
                ).revision,
                arguments: {},
              } as never);
            }
            assert.equal((await w.net())['1100'], before);
          });

          await t.test('nothing is booked that nobody read', async () => {
            const page = await w.read(INVOICE, [
              ['Aspen', 'INV-91', '2026-01-02', '', '10.00'],
            ]);
            const changed = await w.confirm(INVOICE, page, {
              artifact: Buffer.from(
                Buffer.from(formOf(page.html).artifact!, 'base64')
                  .toString()
                  .replace('10.00', '10000.00'),
              ).toString('base64'),
            });
            assert.equal(changed.status, 409, 'booked without a yes to it');
            const without = await w.confirm(INVOICE, page, {
              confirmToken: '',
            });
            assert.equal(without.status, 404, 'booked without a yes to it');
            assert.equal((await w.net())['1100'], 154000);
          });

          await t.test(
            'a wrong one is voided and its number is free',
            async () => {
              const { rows } = await pool.query<{ id: string }>(
                "SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number='INV-90'",
              );
              const recordId = rows[0]!.id;
              const { revision } = await w.world.read(INVOICE, recordId);
              const before = (await w.net())['1100']!;
              const voided = await w.world.invoke(`${INVOICE}_action_void`, {
                recordId,
                expectedRevision: revision,
                arguments: {},
              });
              assert.equal(voided.outcome, 'succeeded');
              assert.deepEqual(await w.net(), {
                1100: before - 4000,
                3900: 4000 - before,
              });
              const page = await w.read(INVOICE, [
                ['Aspen', 'INV-90', '2026-01-02', '', '45.00'],
              ]);
              assert.equal(page.status, 200, page.text.slice(0, 900));
              const { status, text } = await w.confirm(INVOICE, page);
              assert.equal(status, 200);
              assert.equal((await w.net())['1100'], before + 500);
              // The voided one ends on the day the books drop it, not today.
              assert.match(
                text,
                /is owed by customers in all, and the receivable account holds the same/u,
                'the page and the books differ after a void',
              );
            },
          );

          await t.test('no workflow is told it became Open', async () => {
            const { rows } = await pool.query<{ to: string }>(
              `SELECT DISTINCT to_state AS to FROM platform.record_creation_occurrences
                WHERE kind='transitioned' AND record_type=$1`,
              [`${NS}entity.${INVOICE}`],
            );
            assert.deepEqual(
              rows.map((r) => r.to.split('_').at(-1)),
              ['void'],
              'an old bill started what waits for Open',
            );
          });

          await t.test('one number, whatever its spaces', async () => {
            const row = (number: string) => [
              'Aspen',
              number,
              '2025-11-01',
              '',
              '5',
            ];
            const both = await w.read(INVOICE, [
              row('SP 71'),
              row('sp\u00a0 71'),
            ]);
            assert.match(both.text, /3 .*The same Number as row 2/u);
            const before = (await w.net())['1100']!;
            const first = await w.read(INVOICE, [row('SP\u00a0\u00a071')]);
            assert.equal((await w.confirm(INVOICE, first)).status, 200);
            for (const again of ['SP 71', 'SP  71', 'sp\u00a071']) {
              const page = await w.read(INVOICE, [row(again)]);
              assert.doesNotMatch(
                page.html,
                /confirmToken/u,
                'one bill came in twice',
              );
            }
            // The action itself cleans it too, whoever calls it.
            const carry = async (number: string) => {
              const recordId = randomUUID();
              await w.world.invoke(`${INVOICE}_create`, {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [`${NS}field.${INVOICE}_currency`]: 'CAD',
                  [`${NS}field.${INVOICE}_document_date`]: '2025-11-01',
                },
                relations: { [`${NS}relation.${INVOICE}_customer`]: aspen },
              });
              return w.world.invoke(`${INVOICE}_action_carry_in`, {
                recordId,
                expectedRevision: 1,
                arguments: { mode: 'create', number, outstanding: '5.00' },
              });
            };
            await assert.rejects(carry('SP\u00a0 71'), /legacyNumberTaken/u);
            const { rows } = await pool.query(
              "SELECT FROM platform.open_item_carry_ins WHERE legacy_number='SP 71'",
            );
            assert.equal(rows.length, 1);
            assert.equal((await w.net())['1100'], before + 500);
          });

          await t.test('stopped halfway: what is in, what is not', async () => {
            const rows = ['T-1', 'T-2', 'T-3'].map((number) => [
              'Birch & Co',
              number,
              '2025-11-01',
              '',
              '10',
            ]);
            const before = (await w.net())['1100']!;
            // Somebody uses the second number between the check and the press:
            // all rows are tried again first, so not even the first goes in.
            const early = await w.read(INVOICE, rows, '30');
            const taken = await w.read(INVOICE, [
              ['Aspen', 'T-2', '2025-10-01', '', '7'],
            ]);
            const other = await w.confirm(INVOICE, taken);
            assert.equal(other.status, 200, other.text.slice(0, 600));
            const late = await w.confirm(INVOICE, early);
            assert.equal(late.status, 409, late.text.slice(0, 600));
            assert.equal(
              (await w.net())['1100'],
              before + 700,
              'a part of the list went in',
            );
            assert.match(
              (await w.takeBack(INVOICE, other)).text,
              /Taken back: 1 record undone/u,
            );
            assert.equal((await w.net())['1100'], before);
            // Refused after that, at the very write of the second.
            await pool.query(
              `CREATE FUNCTION public.no_second() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 IF NEW.legacy_number='T-2' AND EXISTS (SELECT FROM platform.record_writer_attempts
                     WHERE transaction_id=pg_current_xact_id() AND mode='commit')
                   THEN RAISE EXCEPTION 'openItemCarryIn.legacyNumberTaken'; END IF;
                 RETURN NEW; END $$`,
            );
            await pool.query(
              'CREATE TRIGGER no_second BEFORE INSERT ON platform.open_item_carry_ins FOR EACH ROW EXECUTE FUNCTION public.no_second()',
            );
            const partly = await w.confirm(
              INVOICE,
              await w.read(INVOICE, rows, '30'),
            );
            await pool.query(
              'DROP TRIGGER no_second ON platform.open_item_carry_ins',
            );
            assert.match(partly.text, /It stopped at row 3/u, partly.text);
            assert.match(partly.text, /1 record is in\. Not in: row 3, 4/u);
            assert.match(partly.text, /10\.00 CAD is in, 20\.00 CAD is not/u);
            assert.doesNotMatch(partly.text, /you typed/u);
            assert.equal((await w.net())['1100'], before + 1000);
            // A fault is no refusal: whether that row went in is not known, and
            // the same list says it afterwards.
            await pool.query(
              `CREATE FUNCTION public.lost() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 IF NEW.legacy_number='T-2' AND EXISTS (SELECT FROM platform.record_writer_attempts
                     WHERE transaction_id=pg_current_xact_id() AND mode='commit')
                   THEN RAISE EXCEPTION 'terminating' USING ERRCODE='57P01'; END IF;
                 RETURN NEW; END $$`,
            );
            await pool.query(
              'CREATE TRIGGER lost BEFORE INSERT ON platform.open_item_carry_ins FOR EACH ROW EXECUTE FUNCTION public.lost()',
            );
            const unknown = await w.confirm(
              INVOICE,
              await w.read(INVOICE, rows, '30'),
            );
            await pool.query(
              'DROP TRIGGER lost ON platform.open_item_carry_ins',
            );
            assert.match(
              unknown.text,
              /It stopped at row 3: Whether it was brought in is not known.*Not in: row 4\./u,
              unknown.text,
            );
            assert.equal((await w.net())['1100'], before + 1000);
            // The same list again brings the rest, under the same total.
            const rest = await w.read(INVOICE, rows, '30');
            assert.match(rest.text, /not added again 1 \(rows 2\)/u);
            const done = await w.confirm(INVOICE, rest);
            assert.match(done.text, /Added 2 records/u);
            assert.equal((await w.net())['1100'], before + 3000);
          });

          await t.test('two of one name, a hundred between', async () => {
            const low = '00000000-0000-4000-8000-000000000001';
            const high = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
            await w.party('E-0', 'Elm Yard', low);
            for (let at = 0; at < 120; at += 1)
              await w.party(
                `E-${String(at + 1)}`,
                `Elm Yard ${String(at + 1)}`,
              );
            await w.party('E-Z', 'Elm Yard', high);
            // Two spaces: only the walk of the whole list finds the name.
            const page = await w.read(INVOICE, [
              ['Elm  Yard', 'E-1', '2025-11-01', '', '1'],
            ]);
            assert.doesNotMatch(
              page.html,
              /confirmToken/u,
              'the second of the name was missed',
            );
            assert.match(
              page.text,
              /More than one Customer is called "Elm {1,2}Yard"/u,
            );
          });

          await t.test('fifty at one press, and no other door', async () => {
            const long = 'Long & Winding Name of a Customer, Ltd. '.repeat(2);
            await w.party('L-01', long.trim());
            const page = await w.read(
              INVOICE,
              Array.from({ length: 50 }, (_, at) => [
                long.trim(),
                `OLD ${'0123 5678 '.repeat(4)}${String(at)}`,
                '2025-10-01',
                '2025-10-31',
                '0.01',
              ]),
              '0.50',
            );
            assert.equal(page.status, 200, page.text.slice(0, 900));
            const before = (await w.net())['1100']!;
            const began = performance.now();
            const done = await w.confirm(INVOICE, page);
            t.diagnostic(
              `50 rows tried again and written in ${String(Math.round(performance.now() - began))} ms`,
            );
            assert.match(done.text, /Added 50 records/u);
            const more = await w.read(
              INVOICE,
              Array.from({ length: 51 }, (_, at) => [
                'Aspen',
                `M-${String(at)}`,
                '2025-10-01',
                '',
                '1.00',
              ]),
            );
            // BOOKS-IN-1: more of them are not refused any more, they are a job;
            // and looking at it adds none.
            assert.match(more.text, /“Pasted rows”: \d+ of 51/u);
            assert.doesNotMatch(more.text, /Added/u);
            assert.equal((await w.net())['1100'], before + 50);
            // A draft has its Issue; the way in for old bills is the page only.
            const recordId = randomUUID();
            await w.world.invoke(`${INVOICE}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [`${NS}field.${INVOICE}_currency`]: 'CAD' },
              relations: { [`${NS}relation.${INVOICE}_customer`]: aspen },
            });
            const draft = await w.record(INVOICE, recordId);
            assert.equal(draft.status, 200, draft.text.slice(0, 400));
            assert.match(draft.text, /Issue/u);
            assert.doesNotMatch(draft.text, /Carry in/u);
          });

          await t.test(
            'suppliers: the other way round, a number for each',
            async () => {
              const page = await w.read(
                BILL,
                [
                  [
                    'Cedar Supply',
                    '1001',
                    '2025-12-01',
                    '2026-01-30',
                    '450.00',
                  ],
                  ['Dogwood', '1001', '2025-12-05', '', '20'],
                ],
                '470',
              );
              assert.equal(page.status, 200, page.text.slice(0, 900));
              const owed = (await w.net())['1100']!;
              const done = await w.confirm(BILL, page);
              assert.equal(done.status, 200, done.text.slice(0, 1200));
              assert.match(
                done.text,
                /CAD 470\.00 is owed to suppliers in all, and the payable account holds the same/u,
              );
              assert.deepEqual(await w.net(), {
                1100: owed,
                2000: -47000,
                3900: 47000 - owed,
              });
            },
          );

          await t.test('paid, the payment taken off, then voided', async () => {
            const books = async () => (await w.net())['1100']!;
            const before = await books();
            const page = await w.read(INVOICE, [
              ['Birch & Co', 'P-1', '2025-11-01', '', '20'],
            ]);
            assert.match(page.text, /a workflow that starts when/u);
            assert.equal((await w.confirm(INVOICE, page)).status, 200);
            const bill = (
              await pool.query<{ id: string; party: string }>(
                "SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number='P-1'",
              )
            ).rows[0]!.id;
            const PAID = 'custom_customer_payments';
            const { recordId: payment } = await w.world.create(
              PAID,
              {
                name: 'Paid',
                currency: 'CAD',
                document_date: '2026-02-01',
                amount: '8',
              },
              { customer: birch },
            );
            const revision = async (local: string, id: string) =>
              (await w.world.read(local, id)).revision;
            const { postingDigest } = await previewPosting(
              pool,
              w.world,
              `${PAID}_action_issue`,
              payment,
            );
            await w.world.invoke(`${PAID}_action_issue`, {
              recordId: payment,
              expectedRevision: await revision(PAID, payment),
              arguments: { total: '8.00', postingDigest },
            });
            const applicationId = randomUUID();
            await w.world.invoke('custom_customer_payment_uses_create', {
              recordId: payment,
              expectedRevision: await revision(PAID, payment),
              arguments: {
                lines: [{ applicationId, target: bill, amount: '8.00' }],
              },
            });
            const voided = async () =>
              w.world.invoke(`${INVOICE}_action_void`, {
                recordId: bill,
                expectedRevision: await revision(INVOICE, bill),
                arguments: {},
              });
            await assert.rejects(voided());
            await w.world.invoke('custom_customer_payment_uses_archive', {
              recordId: payment,
              expectedRevision: await revision(PAID, payment),
              arguments: { applicationIds: [applicationId] },
            });
            assert.equal((await voided()).outcome, 'succeeded');
            // Only the payment is left, in the books and on the pages.
            assert.equal(await books(), before - 800);
            const agrees =
              /is owed by customers in all, and the receivable account holds the same/u;
            assert.match((await w.open(INVOICE)).text, agrees);
            assert.match(
              (await w.owed()).text,
              /this total equals the ledger’s receivable account/u,
            );
          });

          await t.test('who may not issue it sees nothing of it', async () => {
            await w.withoutIssue(INVOICE, async () => {
              const list = await w.list(INVOICE);
              assert.doesNotMatch(list.text, /Open bills at the start day/u);
              const page = await w.open(INVOICE);
              assert.equal(page.status, 404);
              assert.doesNotMatch(page.text, /INV-71/u);
            });
            await w.without(`${NS}permission.party_read`, async () => {
              const page = await w.read(INVOICE, [
                ['Aspen', 'N-1', '2025-11-01', '', '5'],
              ]);
              assert.match(page.text, /was found that you may open/u);
            });
          });

          await t.test(
            'a list taken back is voided, not archived',
            async () => {
              const before = await w.net();
              // It takes the right to void one, asked of the step that ran.
              await w.withoutIssue(
                INVOICE,
                async () => {
                  const refused = await w.takeBack(INVOICE, first);
                  assert.equal(refused.status, 404, 'undone without the right');
                },
                'void',
              );
              assert.deepEqual(await w.net(), before);
              const back = await w.takeBack(INVOICE, first);
              assert.match(back.text, /Taken back: 2 records undone/u);
              assert.equal(
                (await w.net())['1100'],
                before['1100']! - 150000,
                'the books keep what was taken back',
              );
              const again = await w.takeBack(INVOICE, first);
              assert.match(again.text, /2 records had been undone before/u);
              const anew = await w.read(INVOICE, TWO, '1,500.00');
              assert.match(anew.text, /Bring in: 2 rows/u, anew.text);
            },
          );

          await t.test(
            'one in another currency says what it is worth at home, and comes in at that alone',
            async () => {
              await useOtherCurrencies(pool, COMPANY, {
                USD: [['2026-01-14', '1.35']],
              });
              const read = () =>
                w.read(
                  INVOICE,
                  [['Aspen', 'USD-1', '2025-11-20', '', '10.00']],
                  undefined,
                  undefined,
                  { [`currency:${LEFT}`]: 'USD' },
                );
              const booked = async () =>
                (
                  await pool.query<{ one: string }>(
                    `SELECT l.side||l.amount||'='||l.home_amount AS one FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                      WHERE x.company_id=$1 AND x.currency_code='USD' ORDER BY l.line_number`,
                    [COMPANY],
                  )
                ).rows.map(({ one }) => one);
              const seen = await read();
              assert.match(
                seen.text,
                /USD 10\.00 at 1\.35 of 2026-01-14: CAD 13\.50\./u,
                seen.text.slice(0, 1500),
              );
              await correctRate(pool, COMPANY, 'USD', '2026-01-14', '1.4');
              await w.confirm(INVOICE, seen);
              assert.deepEqual(
                await booked(),
                [],
                'an old invoice came in at a rate that nobody read',
              );
              const again = await read();
              assert.match(again.text, /at 1\.4 of 2026-01-14: CAD 14\.00\./u);
              const done = await w.confirm(INVOICE, again);
              assert.match(
                done.text,
                /Added 1 record/u,
                done.text.slice(0, 900),
              );
              assert.deepEqual((await booked()).sort(), [
                'C1000=1400',
                'D1000=1400',
              ]);
            },
          );

          await t.test('another company has none of it', async () => {
            const second = randomUUID();
            await w.world.invoke('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'MI2',
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              },
            });
            await w.books(second);
            const page = await w.open(INVOICE, undefined, second);
            assert.equal(page.status, 200, page.text.slice(0, 600));
            assert.doesNotMatch(page.text, /Brought in|INV-71/u);
            assert.deepEqual(await w.net(second), {});
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

// postgres-suite: postgres-491 (estimate 210 s)
/**
 * MOVE-IN-1 on PostgreSQL, through the pages: what customers still owe and what
 * is still owed to suppliers comes over from the old system, once. The figures
 * are the brief's: 1,200.00 and 300.00 owed by customers, 450.00 to a supplier.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { BILL, INVOICE, moveInWorld, NS } from '../helpers/move-in-world.js';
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
          const HEAD = ['Customer', 'Number', 'Date', 'Due', 'Open'];
          const TWO = [
            HEAD,
            ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1,200.00'],
            ['birch  & co', 'INV-82', '2026-01-10', '', '300'],
          ];

          await t.test('before the books start the page says so', async () => {
            const list = await w.list(INVOICE);
            assert.match(list.text, /Open bills at the start day/u);
            const page = await w.open(INVOICE);
            assert.equal(page.status, 200, page.text.slice(-600));
            assert.match(page.text, /books of this company have not started/u);
            const pressed = await w.read(INVOICE, TWO);
            assert.match(pressed.text, /have not started/u);
          });
          await w.books();

          await t.test('every row that cannot be read is named', async () => {
            const said = async (row: string[], words: RegExp) => {
              const page = await w.read(INVOICE, [HEAD, row]);
              assert.equal(page.status, 422, page.text.slice(0, 900));
              assert.match(page.text, words);
              assert.match(page.text, /Nothing was entered/u);
            };
            const good = ['Aspen', 'X-1', '2025-11-20', '', '5.00'];
            const but = (at: number, value: string) =>
              good.map((v, i) => (i === at ? value : v));
            await said(but(0, 'Asp'), /no customer is called “Asp”/u);
            await said(but(1, ''), /its number is missing/u);
            await said(but(2, '03/04/2025'), /“03\/04\/2025” is not a day/u);
            await said(but(2, '2026-01-15'), /your books start on 2026-01-15/u);
            await said(but(3, '2025-11-01'), /due date is before its date/u);
            await said(but(4, '1.200'), /“1\.200” cannot be read/u);
            await said(but(4, '0.00'), /nothing is left to pay on it/u);
            await said(but(4, 'USD 5'), /“USD 5” cannot be read/u);
            const twice = await w.read(INVOICE, [HEAD, good, good]);
            assert.match(
              twice.text,
              /Row 2, X-1: this number is there already/u,
            );
            const four = await w.read(INVOICE, [good.slice(0, 4)]);
            assert.match(four.text, /Pasted line 1 has 4 columns, not five/u);
            assert.deepEqual(await w.net(), {});
          });

          await t.test(
            'a sum that is not the old total enters nothing',
            async () => {
              const page = await w.read(INVOICE, TWO, {
                billsTotal: '1510.00',
              });
              assert.equal(
                page.status,
                422,
                'a sum that is not the old total passed',
              );
              assert.match(
                page.text,
                /add up to 1,500\.00, and the total of the old system is 1,510\.00: 10\.00 is missing/u,
              );
            },
          );

          const review = await w.read(INVOICE, TWO, { billsTotal: '1,500.00' });
          await t.test('read, then confirmed: two open invoices', async () => {
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(
              review.text,
              /CAD 1,500\.00 on 2 bills, the total of the old system/u,
            );
            assert.match(
              review.text,
              /CAD 1,500\.00 comes onto what customers owe, against opening balances, on 2026-01-14/u,
            );
            assert.match(
              review.text,
              /Tax inside an open bill is not worked out/u,
            );
            assert.deepEqual(
              await w.net(),
              {},
              'reading alone booked something',
            );
            const done = await w.confirm(INVOICE, review);
            assert.equal(done.status, 200, done.text.slice(0, 1200));
            assert.match(done.text, /Brought in: 2 bills/u);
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
            assert.equal(again.status, 200, again.text.slice(0, 1200));
            const typed = await w.read(INVOICE, [
              ['Birch & Co', 'inv-71 ', '2025-11-20', '', '1200'],
            ]);
            assert.equal(typed.status, 422, 'a number that is there passed');
            assert.match(typed.text, /number is there already/u);
            assert.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
          });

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
              assert.deepEqual(answers.map((a) => a.status).sort(), [200, 422]);
              assert.match(
                answers.find((a) => a.status === 422)!.text,
                /number is there already/u,
              );
              assert.equal((await w.net())['1100'], 154000);
            },
          );

          await t.test('nothing is booked that nobody read', async () => {
            const page = await w.read(INVOICE, [
              ['Aspen', 'INV-91', '2026-01-02', '', '10.00'],
            ]);
            const changed = await w.confirm(INVOICE, page, {
              bill_0_amount: '10000.00',
            });
            assert.equal(changed.status, 422, 'booked without a yes to it');
            const without = await w.confirm(INVOICE, page, { grant_0: '' });
            assert.equal(without.status, 422, 'booked without a yes to it');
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
            assert.match(both.text, /Row 2, sp 71: this number is there/u);
            const before = (await w.net())['1100']!;
            const first = await w.read(INVOICE, [row('SP\u00a0\u00a071')]);
            assert.equal((await w.confirm(INVOICE, first)).status, 200);
            for (const again of ['SP 71', 'SP  71', 'sp\u00a071']) {
              const page = await w.read(INVOICE, [row(again)]);
              assert.equal(page.status, 422, 'one bill came in twice');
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

          await t.test('one of three refused, the rest again', async () => {
            const rows = ['T-1', 'T-2', 'T-3'].map((number) => [
              'Birch & Co',
              number,
              '2025-11-01',
              '',
              '10',
            ]);
            const before = (await w.net())['1100']!;
            const page = await w.read(INVOICE, rows, { billsTotal: '30' });
            const partly = await w.confirm(INVOICE, page, { grant_1: '' });
            assert.equal(partly.status, 422);
            assert.match(partly.text, /Brought in: 2 of 3/u);
            assert.match(partly.text, /T-2: not brought in/u);
            assert.match(partly.text, /type the total of the rest/u);
            assert.equal((await w.net())['1100'], before + 2000);
            const all = await w.read(INVOICE, rows);
            assert.match(all.text, /Row 1, T-1: this number is there/u);
            assert.doesNotMatch(all.text, /Row 2/u);
            const rest = await w.read(INVOICE, [rows[1]!]);
            assert.equal((await w.confirm(INVOICE, rest)).status, 200);
            assert.equal((await w.net())['1100'], before + 3000);
          });

          await t.test('two of one name, a hundred between', async () => {
            await w.party('E-0', 'Elm', '00000000-0000-4000-8000-000000000001');
            for (let at = 0; at < 120; at += 1)
              await w.party(`E-${String(at + 1)}`, `Elm ${String(at + 1)}`);
            await w.party('E-Z', 'Elm', 'ffffffff-ffff-4fff-bfff-ffffffffffff');
            const page = await w.read(INVOICE, [
              ['Elm', 'E-1', '2025-11-01', '', '1'],
            ]);
            assert.equal(page.status, 422, 'the second of the name was missed');
            assert.match(page.text, /more than one customer is called “Elm”/u);
          });

          await t.test('fifty at one press, and no other door', async () => {
            const long = 'Long & Winding Name of a Customer, Ltd. '.repeat(2);
            await w.party('L-01', long.trim());
            const page = await w.read(
              INVOICE,
              Array.from({ length: 50 }, (_, at) => [
                long.trim(),
                `OLD-${'0123456789'.repeat(4)}-${String(at)}`,
                '2025-10-01',
                '2025-10-31',
                '0.01',
              ]),
              { billsTotal: '0.50' },
            );
            assert.equal(page.status, 200, page.text.slice(0, 900));
            const before = (await w.net())['1100']!;
            const began = performance.now();
            const done = await w.confirm(INVOICE, page);
            t.diagnostic(
              `50 bills, ${String(w.bytes(page))} bytes, in ${String(Math.round(performance.now() - began))} ms`,
            );
            assert.match(done.text, /Brought in: 50 bills/u);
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
                { billsTotal: '470' },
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
              assert.equal(page.status, 403);
              assert.doesNotMatch(page.text, /INV-71/u);
            });
            await w.without(`${NS}permission.party_read`, async () => {
              const page = await w.read(INVOICE, [
                ['Aspen', 'N-1', '2025-11-01', '', '5'],
              ]);
              assert.match(page.text, /may not see the names of customers/u);
            });
          });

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
            assert.match(page.text, /Brought in so far Nothing yet/u);
            assert.deepEqual(await w.net(second), {});
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

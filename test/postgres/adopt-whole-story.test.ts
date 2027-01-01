// postgres-suite: postgres-895 (estimate 60 s)
/**
 * ADOPT-JOIN-1: the whole story through the pages, in two own companies beside another
 * customer of the program. Old bills come in without books, are paid and credited, one
 * is made void. The one company begins its books with a day that has passed, for the
 * other the first day comes by its own clock. The button brings all in, and what is owed
 * is equal to the account on the day before, on the day and today.
 * By hand: 100.00 + 60.00 + 25.00 (void) + 40.50; 70.00 paid, 45.00 of it on the first;
 * 10.00 credited on the second: 55.00 + 50.00 + 40.50 - 25.00 = 120.50.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { formsOf } from '../helpers/money-asks-world.js';
import { formOf, pastedBills } from '../helpers/move-in-world.js';
import { asDrafted } from '../helpers/as-drafted.js';
import { booksAuthored } from '../helpers/monthly-books-designs.js';
import { withHarbour } from '../helpers/older-papers-harbour.js';
import {
  CREDIT,
  EVE,
  INVOICE,
  NS,
  OLD,
  olderPapersChain,
  PAYMENT,
  START,
} from '../helpers/older-papers-world.js';

const DAY = 86_400_000;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
/** The day in the place where it is latest; where it is earliest, and the business
 * day begins a minute before midnight, it is at least two days before that. */
const FIRST = dayOf(Date.now() + 14 * 3_600_000);

test(
  'old bills without books, a first day that comes, the button, and what is owed',
  { timeout: 900_000 },
  async (t) => {
    await withHarbour(
      'adopt-whole-story',
      async (w) => {
        const clock = (timeZone: string, boundary: string) =>
          seedBusinessCalendar(w.pool, {
            tenantId: w.tenantId,
            timeZone,
            boundary,
          });
        await clock('Etc/GMT+12', '23:59');
        const ash = await w.supplier('Ash');
        const f = (local: string) => `${NS}:field.${INVOICE}_${local}`;

        /** Another customer of the program, with a bill of the same number. */
        const slug = 'adopt-neighbour';
        const beside = await startComposedApplication({
          compiledApplication: w.compiledApplication,
          databaseUrl: w.databaseUrl,
          port: 0,
          tenantSlug: slug,
        });
        try {
          const other = worldOver(beside.runtime, slug, w.databaseUrl, slug);
          const made = async (operation: string, input: object) => {
            const done = await other.invoke(operation, input as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          const theirs = randomUUID();
          const cove = randomUUID();
          await made('party_create', {
            recordId: cove,
            relations: {},
            values: {
              [`${NS}:field.party_number`]: 'C-1',
              [`${NS}:field.party_name`]: 'Cove',
            },
          });
          await made(`${INVOICE}_create`, {
            recordId: theirs,
            legalEntityId: COMPANY,
            values: {
              [f('name')]: 'Old',
              [f('currency')]: 'CAD',
              [f('document_date')]: OLD,
            },
            relations: { [`${NS}:relation.${INVOICE}_customer`]: cove },
          });
          await made(`${INVOICE}_action_carry_in`, {
            recordId: theirs,
            expectedRevision: 1,
            arguments: { mode: 'create', number: 'OLD-1', outstanding: '33' },
          });
          const neighbour = async () => ({
            notes: (
              await w.pool.query<{ note: string }>(
                "SELECT reason_code||' '||coalesce(not_posted,'entry') AS note FROM platform.open_item_post_dispositions WHERE tenant_id=$1 ORDER BY 1",
                [beside.runtime.identity.tenantId],
              )
            ).rows.map(({ note }) => note),
            entries: (
              await w.pool.query(
                'SELECT 1 FROM platform.ledger_entries WHERE tenant_id=$1',
                [beside.runtime.identity.tenantId],
              )
            ).rowCount,
          });
          const before = await neighbour();
          assert.deepEqual(before, {
            notes: ['openItem.issue booksNotStarted'],
            entries: 0,
          });

          /** One act on the page of a record, pressed to its end. */
          const press = async (
            at: string,
            type: string,
            id: string,
            act: string,
            said: Readonly<Record<string, string>> = {},
          ) => {
            const url = w.recordUrl(type, id, {}, at);
            let page = await w.visit(url);
            for (let turn = 0; turn < 3; turn += 1) {
              const form = formsOf(page.html).find((one) =>
                one.operationId?.endsWith(`:operation.${type}_${act}`),
              );
              if (
                !form ||
                (turn > 0 && !/data-confirmation-step/u.test(page.html))
              )
                break;
              page = await w.visit(url, { ...form, ...said });
            }
            return (await w.visit(url)).text;
          };
          /** Money or a credit put on a bill, from its own page. */
          const put = async (
            at: string,
            type: string,
            id: string,
            bill: string,
            amount: string,
          ) => {
            const url = w.recordUrl(type, id, { openBalances: '1' }, at);
            const form = formsOf((await w.visit(url)).html).find(
              (one) => one.paymentAction === 'review',
            );
            assert.ok(form, 'nothing can be used here');
            const review = await w.visit(url, {
              ...form,
              balanceTarget: bill,
              balanceAmount: amount,
            });
            const yes = formsOf(review.html).find(
              (one) => one.paymentAction === 'apply',
            );
            assert.ok(yes, review.text.slice(0, 900));
            await w.visit(url, yes);
          };
          /** What is owed on a day, and that the account holds the same. */
          const owed = async (
            at: string,
            day: string | null,
            compared = true,
          ) => {
            const { text } = await w.visit(
              `${w.app.baseUrl}/?openAccounts=receivable&company=${at}${day ? `&day=${day}` : ''}`,
            );
            const said = text.replace(/\s+/gu, ' ');
            assert.match(
              said,
              /120\.50/u,
              `${String(day)}: ${said.slice(0, 600)}`,
            );
            if (compared)
              assert.match(
                said,
                /Compared with the ledger CAD: this total equals the ledger’s receivable account, 120\.50\./u,
                `${String(day)}: ${said.slice(0, 1_200)}`,
              );
            else assert.doesNotMatch(said, /Compared with the ledger/u);
          };

          const passed = await w.company('PASSED');
          const comes = await w.company('COMES');
          await w.begin(comes, FIRST);
          for (const at of [passed, comes])
            await t.test(
              `old bills, paid, credited and one void: ${at === comes ? 'the first day is still to come' : 'no first day'}`,
              async () => {
                const url = `${w.app.baseUrl}/?${new URLSearchParams({ importFile: `${NS}:surface.${INVOICE}_list`, importCompany: at }).toString()}`;
                const page = await w.visit(url);
                assert.match(page.text, /for bills of another program only/u);
                const rows = [
                  ['OLD-1', '100.00'],
                  ['OLD-2', '60.00'],
                  ['OLD-3', '25.00'],
                  ['OLD-4', '40.50'],
                ].map(([number, left]) => ['Ash', number!, OLD, left!]);
                const review = await w.visit(
                  url,
                  pastedBills(
                    [['Customer', 'Number', 'Date', 'Amount left'], ...rows],
                    '225.50',
                  ),
                );
                assert.match(
                  review.html,
                  /confirmToken/u,
                  review.text.slice(0, 1_500),
                );
                const done = await w.visit(url, formOf(review.html));
                t.diagnostic(done.text.replace(/\s+/gu, ' ').slice(0, 400));
                const k = w.table(`${NS}:entity.${INVOICE}`);
                const { rows: bills } = await w.pool.query<{
                  id: string;
                  n: string;
                }>(
                  `SELECT record_id AS id, ${k.column(f('number'))} AS n FROM ${k.name} WHERE legal_entity_id=$1 ORDER BY 2`,
                  [at],
                );
                assert.deepEqual(
                  bills.map(({ n }) => n),
                  ['OLD-1', 'OLD-2', 'OLD-3', 'OLD-4'],
                );
                const [one, two, three] = bills.map(({ id }) => id);
                const paid = await w.paper(at, PAYMENT, ash, '70');
                await put(at, PAYMENT, paid, one!, '45');
                const credit = await w.paper(at, CREDIT, ash, '10');
                await put(at, CREDIT, credit, two!, '10');
                const gone = await press(at, INVOICE, three!, 'action_void', {
                  voidReason: 'Typed twice',
                });
                assert.match(gone, /Current Void/u, gone.slice(0, 1_500));
                await owed(at, null, false);
                assert.equal(await w.entriesOf(at), 0, 'something is booked');
                assert.equal((await w.list(at)).rows.length, 5);
              },
            );

          await t.test(
            'the books begin, and the button brings all in',
            async () => {
              await clock('Etc/GMT-14', '00:00');
              await w.begin(passed, START);
              for (const [at, days] of [
                [passed, [EVE, START, FIRST]],
                [comes, [dayOf(Date.parse(FIRST) - DAY), FIRST]],
              ] as const) {
                const { said } = await w.throughPages(at);
                t.diagnostic(said.at(-1)!.replace(/\s+/gu, ' '));
                assert.deepEqual(await w.all(at, 'receivable'), {
                  papers: 12_050,
                  account: 12_050,
                });
                assert.equal(await w.entriesOf(at), 5);
                for (const day of days) await owed(at, day);
                // Money of today goes on an old bill now: 120.50 less 15.50.
                await w.paper(at, PAYMENT, ash, '15.50', { day: FIRST });
                assert.deepEqual(await w.all(at, 'receivable'), {
                  papers: 10_500,
                  account: 10_500,
                });
              }
            },
          );

          await t.test('the other customer has what it had', async () => {
            assert.deepEqual(await neighbour(), before);
          });
        } finally {
          await beside.close();
        }
      },
      // As the owner adds it in Customize, with the page for a list of them.
      [
        asDrafted(booksAuthored(olderPapersChain()) as never, {
          kind: 'declareOpenItemCarryIn',
          entity: `${NS}:entity.${INVOICE}`,
        }) as never,
      ],
    );
  },
);

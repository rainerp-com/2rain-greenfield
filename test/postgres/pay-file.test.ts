// postgres-suite: postgres-743 (estimate 110 s)
/**
 * PAY-FILE-1, point 1, through the pages: twelve bills, one yes, one file in a
 * layout the company made; count and sum of its last row equal the payments to
 * the cent. A record stands in one file at a time, whatever view it is made
 * from; a file is taken back in the open; the same on a made-up record type.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { PARTY_ACCOUNT, PAYMENT_TYPE } from '../helpers/bank-file-designs.js';
import { field, role } from '../helpers/bill-control-designs.js';
import { formWith, withBillControl } from '../helpers/bill-control-world.js';
import { today } from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  COPIED_VIEW,
  fileControl,
  KEPT_VIEW,
  LOOSE_VIEW,
  OPEN_VIEW,
  REED,
  REED_VIEW,
} from '../helpers/pay-file-designs.js';

/** May draft a payment and change it, and issues none. */
const drafter = role('drafter', 'Drafter', [
  'legal_entity_read',
  'party_read',
  'custom_office_payment_read',
  'custom_office_payment_create',
  'custom_office_payment_update',
]);

test(
  'PAY-FILE-1: twelve bills are one file, and no record stands in two',
  { timeout: 900_000 },
  async (t) => {
    await withBillControl(
      'pay-file',
      async (w) => {
        const day = today().replaceAll('-', '');
        const accountOf = new Map<string, string>();
        for (const [at, name] of [
          'Alder',
          'Birch',
          'Cedar',
          'Dogwood',
        ].entries()) {
          const recordId = await w.supplier(name);
          const account = `77-${String(at + 1).repeat(7)}`;
          const done = await w.world.invoke('party_update', {
            recordId,
            expectedRevision: 1,
            patch: { [PARTY_ACCOUNT]: account },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          accountOf.set(recordId, account);
        }
        const suppliers = [...accountOf.keys()];
        const bills = w.listUrl('custom_office_bill');
        const listOf = (view: string, only?: readonly string[]) =>
          w.listUrl('custom_office_payment', {
            view,
            ...(only && { only: only.join(',') }),
          });
        const pay = async (ids: readonly string[]) => {
          const open = await w.visit(bills);
          const read = await w.visit(bills, {
            ...Object.fromEntries(
              ids.map((id) => [
                `tick_${id}`,
                new RegExp(
                  `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                  'u',
                ).exec(open.html)![1]!,
              ]),
            ),
            tickButton: 'Pay the ticked bills',
            ask_date: today(),
            ask_account: w.accounts.get(`${COMPANY} 1010`)!,
            tickStep: 'review',
          });
          return w.visit(bills, { ...read.fields, tickStep: 'press' });
        };
        const download = async (at: string) => {
          const answer = await fetch(new URL(at, w.app.baseUrl), {
            headers: { cookie: 'northstar-demo-actor=manager' },
          });
          return {
            type: answer.headers.get('content-type') ?? '',
            text: await answer.text(),
          };
        };
        const hrefIn = (html: string) =>
          /href="([^"]*madeFile[^"]*)"/u
            .exec(html)![1]!
            .replaceAll('&amp;', '&');
        const make = async (at: string) => {
          const open = await w.visit(at);
          return w.visit(at, formWith(open.html, 'fileKey'));
        };
        const takeBack = async (at: string, reason: string) => {
          const open = await w.visit(at);
          return w.visit(at, {
            ...formWith(open.html, 'fileReason'),
            fileReason: reason,
          });
        };
        const cents = (value: string) => Math.round(Number(value) * 100);

        const amounts = [
          '100.1',
          '20.05',
          '3.33',
          '904.99',
          '0.01',
          '75',
          '18.4',
          '9.99',
          '250.25',
          '61.07',
          '42.42',
          '7.77',
        ];
        const billIds: string[] = [];
        for (const [at, amount] of amounts.entries()) {
          const id = await w.draft({
            name: `Bill ${String(at + 1)}`,
            supplier: suppliers[at % suppliers.length]!,
            lines: [{ amount }],
          });
          await w.confirm(id, await w.pressIssue(id));
          billIds.push(id);
        }
        let payments: string[] = [];
        let firstFile = '';
        let firstText = '';
        const total = amounts.reduce((sum, one) => sum + cents(one), 0);
        /** Whether an account number stands anywhere outside the records. */
        const writtenDown = async () =>
          (
            await w.asOwner<{ n: string }>(
              `SELECT count(*)::text AS n FROM platform.list_files f, platform.list_file_rows r
                WHERE strpos(f::text||r::text, '77-1111111') + strpos(f::text||r::text, '77-2222222') > 0`,
            )
          )[0]!.n;

        await t.test(
          'one yes pays twelve bills, one press makes the file, and its last row equals the payments to the cent',
          async () => {
            const done = await pay(billIds);
            assert.match(done.text, /Done: 12 rows, CAD 1,493\.38/u);
            assert.equal(total, 149_338);
            payments = (await w.documents(PAYMENT_TYPE)).map(({ id }) => id);
            assert.equal(payments.length, 4);
            // The page of the press leads to each file of the list.
            assert.match(done.html, /data-made-file>[^<]*Kept file/u);
            const made = await make(listOf(KEPT_VIEW, payments));
            assert.equal(made.status, 200, made.text);
            assert.match(
              made.text,
              /File 1 is made 4 records, Amount CAD 1,493\.38\./u,
            );
            firstFile = hrefIn(made.html);
            const { type, text } = await download(firstFile);
            assert.match(type, /text\/plain/u);
            firstText = text;
            const rows = text.split('\r\n');
            assert.equal(rows.pop(), '');
            assert.equal(rows.length, 6);
            for (const row of rows) assert.equal(row.length, 36);
            assert.equal(rows[0]!.trimEnd(), `H00001${day}`);
            const each = rows.slice(1, -1);
            assert.deepEqual(
              each.map((row) => row.slice(6, 24).trim()).sort(),
              [...accountOf.values()].sort(),
            );
            const sum = each.reduce(
              (all, row) => all + Number(row.slice(24)),
              0,
            );
            assert.equal(
              sum,
              total,
              'PAY-FILE-1 sum: the rows are not the bills',
            );
            assert.equal(
              rows.at(-1),
              `T00004${' '.repeat(18)}${String(total).padStart(12, '0')}`,
              'PAY-FILE-1 sum: the last row is not the sum of the rows',
            );
            assert.equal(
              await writtenDown(),
              '0',
              'PAY-FILE-1 stored: an account number was written down',
            );
            // The same bytes as often as it is asked for.
            assert.equal((await download(firstFile)).text, text);
          },
        );

        await t.test(
          'a second file with one of them is refused, also from a copied view; another program’s file is free',
          async () => {
            for (const view of [KEPT_VIEW, COPIED_VIEW]) {
              const again = await make(listOf(view, payments.slice(0, 1)));
              assert.equal(
                again.status,
                422,
                'PAY-FILE-1 once: a record stands in two files',
              );
              assert.match(
                again.text,
                /A record stands in one file at a time\..*stands in file 1 of “Kept file”, made/u,
              );
              assert.match(again.html, /Take file 1 back/u);
            }
            const loose = await download(
              `${listOf(LOOSE_VIEW, payments)}&export=csv`,
            );
            assert.match(loose.text, /\nSUM;4;1493,38\n$/u);
            // Without the press no file of a kept view leaves.
            const bare = await download(
              `${listOf(KEPT_VIEW, payments)}&export=csv`,
            );
            assert.match(bare.text, /press “Make the file” first/u);
          },
        );

        await t.test(
          'the database is the wall: two at once make one file, and the same press sent twice makes one',
          async () => {
            const bill = await w.draft({
              name: 'Late',
              supplier: suppliers[0]!,
              lines: [{ amount: '11.11' }],
            });
            await w.confirm(bill, await w.pressIssue(bill));
            await pay([bill]);
            const late = (await w.documents(PAYMENT_TYPE))
              .map(({ id }) => id)
              .find((id) => !payments.includes(id))!;
            const at = listOf(KEPT_VIEW, [late]);
            const [one, two] = [await w.visit(at), await w.visit(at)];
            const both = await Promise.all(
              [one, two].map(({ html }) =>
                w.visit(at, formWith(html, 'fileKey')),
              ),
            );
            assert.deepEqual(
              both.map(({ status }) => status).sort(),
              [200, 422],
              'PAY-FILE-1 once: two at once made two files',
            );
            const won = both.findIndex(({ status }) => status === 200);
            const same = await w.visit(
              at,
              formWith([one, two][won]!.html, 'fileKey'),
            );
            assert.match(same.text, /File 2 is made/u);
            const count = await w.asOwner<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.list_files',
            );
            assert.equal(count[0]!.n, '2');
            await assert.rejects(
              w.asOwner(
                `INSERT INTO platform.list_file_rows(tenant_id,environment_id,file_id,entity_id,record_id,place,revision)
                   SELECT tenant_id,environment_id,(SELECT file_id FROM platform.list_files WHERE file_number=1),entity_id,record_id,99,1
                     FROM platform.list_file_rows WHERE record_id='${late}'`,
              ),
              /list_file_rows_once/u,
            );
          },
        );

        await t.test(
          'taken back with a reason, in the open: the records are free, the next file has the next number, and the first stays on the list',
          async () => {
            const at = listOf(KEPT_VIEW, payments);
            const back = await takeBack(at, '');
            assert.equal(back.status, 422);
            // The newest is file 2; the first one is named by a refused try.
            const refused = await make(at);
            const done = await w.visit(at, {
              ...formWith(refused.html, 'fileReason'),
              fileReason: 'The bank refused it: wrong day',
            });
            assert.match(done.text, /File 1 no longer counts/u);
            const twice = await w.visit(at, {
              ...formWith(refused.html, 'fileReason'),
              fileReason: 'Again',
            });
            assert.match(twice.text, /File 1 was taken back before/u);
            assert.match(
              (await download(firstFile)).text,
              /File 1 was taken back on/u,
            );
            const made = await make(at);
            assert.match(made.text, /File 3 is made/u);
            const { text } = await download(hrefIn(made.html));
            assert.equal(
              text,
              firstText.replace(`H00001${day}`, `H00003${day}`),
            );
            const list = await w.visit(at);
            assert.match(
              list.text,
              /File 1 , 4 records, Amount CAD 1,493\.38, made.*Taken back.*The bank refused it: wrong day/u,
            );
            await assert.rejects(
              w.asOwner('DELETE FROM platform.list_files'),
              /listFile\.kept|violates foreign key/u,
            );
          },
        );

        await t.test(
          'who voids a payment that stands in a file is told so; the files are a list like any other',
          async () => {
            const at = w.recordUrl('custom_office_payment', payments[0]!);
            const open = await w.visit(at);
            const asked = await w.visit(
              at,
              formWith(open.html, 'custom_office_payment_action_void'),
            );
            const read = await w.visit(at, {
              ...formWith(asked.html, 'voidReason'),
              voidReason: 'Paid twice',
            });
            assert.match(
              read.text,
              /It stands in file 3 of “Kept file”, made.* does not stop the program that has the file/u,
            );
            const files = await w.visit(w.listUrl('custom_files_made'));
            assert.equal(files.status, 200, files.text);
            assert.match(
              files.text,
              /Kept file 3.*Amount CAD 1493\.38.*Kept file 1.*The bank refused it: wrong day/u,
            );
            // Rows an engine works out are written in a layout as well.
            const bill = await w.draft({
              name: 'Open bill',
              supplier: suppliers[1]!,
              lines: [{ amount: '12.5' }],
            });
            await w.confirm(bill, await w.pressIssue(bill));
            const owed = await download(
              `${w.listUrl('custom_still_open', { view: OPEN_VIEW })}&export=csv`,
            );
            assert.match(owed.type, /text\/plain/u, owed.text);
            assert.match(owed.text, /\t1250\r\n/u);
            const rows = owed.text.trimEnd().split('\r\n');
            assert.equal(
              rows
                .slice(0, -1)
                .reduce((sum, row) => sum + Number(row.split('\t')[1]), 0),
              Number(rows.at(-1)!.split('\t')[1]),
            );
          },
        );

        await t.test(
          'without one list, each in turn, no other value',
          async () => {
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.runtime.queryGateway,
              run: (work) =>
                w.app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => work(view as never),
                ),
              company: COMPANY,
            });
            assert.ok(asked.includes('northstar.files:source.made'));
          },
        );

        await t.test(
          'who may only draft a payment makes no file and takes none back, on the page and in the database',
          async () => {
            const who = w.people.also!;
            const at = listOf(KEPT_VIEW, payments);
            const page = await w.visitAs(who, at);
            assert.equal(page.status, 200);
            assert.doesNotMatch(page.html, /fileKey|fileReason|madeFile=/u);
            const sent = await w.visitAs(who, at, {
              fileStep: 'make',
              fileKey: randomUUID(),
            });
            assert.equal(sent.status, 403);
            const files = w.app.runtime.listFiles;
            const of = { entityId: PAYMENT_TYPE, company: COMPANY };
            const id = (
              await w.asOwner<{ id: string }>(
                'SELECT file_id::text AS id FROM platform.list_files WHERE file_number=3',
              )
            )[0]!.id;
            await assert.rejects(
              who((view) => files.takeBack(view, of, id, 'Let me')),
              /listFile\.right/u,
              'PAY-FILE-1 right: a drafter took a file back',
            );
            await assert.rejects(
              who((view) =>
                files.make(view, of, {
                  fileId: randomUUID(),
                  viewId: KEPT_VIEW,
                  viewLabel: 'x',
                  records: [{ recordId: randomUUID(), revision: 1 }],
                  label: () => 'x',
                  write: () => ({ text: 'x', records: 1, sums: new Map() }),
                }),
              ),
              /listFile\.right/u,
              'PAY-FILE-1 right: a drafter made a file',
            );
          },
        );

        await t.test(
          'a made-up record type has files of its own by the right to change it, and another company sees none',
          async () => {
            const ids: string[] = [];
            for (const [name, owed] of [
              ['East', '10.1'],
              ['West', '0.95'],
            ] as const) {
              const recordId = randomUUID();
              const done = await w.world.invoke('custom_reed_dues_create', {
                recordId,
                legalEntityId: COMPANY,
                relations: {},
                values: {
                  [field('custom_reed_dues_name')]: name,
                  [field('custom_reed_dues_currency')]: 'CAD',
                  [field('custom_reed_dues_owed')]: owed,
                },
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              ids.push(recordId);
            }
            const at = w.listUrl('custom_reed_dues', { view: REED_VIEW });
            const made = await make(at);
            assert.match(
              made.text,
              /File 1 is made 2 records, Owed CAD 11\.05/u,
            );
            assert.deepEqual(
              (await download(hrefIn(made.html))).text.split('\r\n').sort(),
              ['', '1|11.05', 'East|10.10', 'West|0.95'],
            );
            // A record that changed since makes it another file: it is not given
            // out under the old number.
            const href = hrefIn(made.html);
            const changed = await w.world.invoke('custom_reed_dues_update', {
              recordId: ids[0],
              expectedRevision: 1,
              patch: { [field('custom_reed_dues_owed')]: '99' },
            } as never);
            assert.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
            assert.match(
              (await download(href)).text,
              /cannot be written again as it was/u,
              'PAY-FILE-1 same: another file is given out under the old number',
            );
            const [[other]] = [
              await w.asOwner<{ id: string }>(
                `SELECT DISTINCT legal_entity_id::text AS id FROM platform.current_policy_memberships
                  WHERE legal_entity_id IS NOT NULL AND legal_entity_id <> '${COMPANY}' LIMIT 1`,
              ),
            ];
            const none = await w.people.owner((view) =>
              w.app.runtime.listFiles.read(
                view,
                { entityId: REED, company: other?.id ?? randomUUID() },
                { viewId: REED_VIEW },
              ),
            );
            assert.deepEqual(
              none,
              [],
              'PAY-FILE-1 company: the files of another company are told',
            );
          },
        );
      },
      [...fileControl(), drafter],
      { name: 'Dee Drafter', role: 'Drafter' },
    );
  },
);

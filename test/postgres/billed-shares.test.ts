// postgres-suite: postgres-267 (estimate 325 s)
/**
 * EVERY-LINKED-1 on PostgreSQL, through the Customize service and the presses
 * a person makes: a phase agreed at 10,000.00 with a deposit of 2,000.00 is
 * billed at 40 % and then at 100 %. Each bill keeps its own figures, a void
 * gives its share back, nothing is billed twice by two people, and the
 * database refuses what a press would never ask for.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  NS,
  PHASES,
  PROJECT,
  SHARE,
  shares,
  types,
} from '../helpers/billed-shares-fixture.js';
import { sharesWorld } from '../helpers/billed-shares-world.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const b = DOCGEN_BILL;
const f = b.field;

test(
  'a phase is billed 4,000.00 and then 6,000.00 of 10,000.00, and never a cent more',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billed-shares',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'billed-shares',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(
              activated.status,
              'activated',
              JSON.stringify(activated),
            );
          };
          await ship(types());
          await ship(shares());
          const {
            world,
            customer,
            inTheWay,
            finish,
            reheaded,
            pretendMerged,
            revision,
            project,
            edit,
            press,
            said,
            left,
            bill,
            billed,
            issue,
            cancel,
            kept,
            page,
          } = await sharesWorld(app.runtime, pool, String(connection.database));

          await t.test(
            'the first press bills 40 %, the second the rest, and each bill keeps its figures',
            async () => {
              const p = await project('Hall', [['Frame', '10000', '2000']]);
              const line = p.lines[0]!;
              assert.match(
                await page(p.id),
                /Frame\s*Billed so far 0 %, CAD 0\.00 of CAD 10,000\.00\. At most 100 % more, CAD 10,000\.00, is still to bill\./u,
              );
              assert.match(
                await said(press(p)),
                /Say up to which percent each line is billed; nothing was billed\./u,
                'a press without a percent billed something',
              );
              const first = (await press(p, ['40'])).documentId!;
              const says =
                'Frame: 40 % of 10,000.00; deposit to take off this bill 800.00';
              assert.deepEqual(await billed(first), [[says, '4000.00']]);
              assert.deepEqual(await kept(line), [
                ['0', '40', '1000000', '400000', '80000'],
              ]);
              assert.match(
                await said(press(p, ['40'])),
                /Nothing new to bill on Hall\./u,
                'the same press twice billed the share twice',
              );
              assert.equal(await issue(first, '4000'), 'succeeded');
              assert.match(
                await said(press(p, ['40'])),
                /Nothing new to bill on Hall\./u,
                'an issued share was billed again',
              );
              const shown = await page(p.id);
              assert.match(
                shown,
                /Billed so far 40 %, CAD 4,000\.00 of CAD 10,000\.00\. At most 60 % more, CAD 6,000\.00, is still to bill\./u,
              );
              assert.match(
                shown,
                /Deposit agreed CAD 2,000\.00: CAD 800\.00 of it belongs to these bills\.\s*FN-000001: deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 0\.00\./u,
              );
              // What is left stays visible where a person closes or issues.
              assert.deepEqual(
                await left(p.id),
                { status: 'open', amount: 'CAD 6000.00' },
                'what is not billed yet went out of sight',
              );
              assert.match(
                await said(press(p, ['100.5'])),
                /cannot be billed above 100 %\. Billed so far: 40 % \(4,000\.00\), so at most 60 % more\./u,
              );
              assert.match(
                await said(press(p, ['30'])),
                /is billed up to 40 % \(4,000\.00\) already, which is more than you typed\./u,
              );
              // The line an issued bill stands on stays as it was agreed.
              for (const [patch, name] of [
                [{ [f('project_lines_agreed')]: '5000' }, 'Agreed'],
                [{ [SHARE.deposit]: '0' }, 'Deposit'],
              ] as const)
                assert.equal(
                  await said(edit(line, patch)),
                  `“${name}” cannot change: it is on issued invoice FN-000001. Void that invoice first, or leave the record as it is and credit the invoice.`,
                );
              assert.match(
                await said(
                  world.invoke('custom_project_lines_archive', {
                    recordId: line,
                    expectedRevision: await revision(PHASES, line),
                  }),
                ),
                /^This record cannot be archived: it is on issued invoice FN-000001\./u,
                'a billed line was archived, to be typed and billed again',
              );
              // What the bill was not made from stays free.
              await edit(line, { [f('project_lines_phase')]: 'Frame, east' });
              await edit(line, { [f('project_lines_phase')]: 'Frame' });
              const last = (await press(p, ['100'])).documentId!;
              assert.notEqual(last, first);
              assert.deepEqual(await billed(last), [
                [
                  'Frame: 60 % of 10,000.00; deposit to take off this bill 1,200.00',
                  '6000.00',
                ],
              ]);
              assert.match(
                await page(p.id),
                /Billed so far 100 %, CAD 10,000\.00 of CAD 10,000\.00, CAD 6,000\.00 of it on a draft\. Nothing is left to bill\./u,
              );
              assert.equal(await issue(last, '6000'), 'succeeded');
              assert.deepEqual(await left(p.id), { status: 'none' });
              // Every bill it stands on is named, so none is voided in vain.
              assert.match(
                await said(edit(line, { [f('project_lines_agreed')]: '1' })),
                /it is on issued invoice FN-000001 and issued invoice FN-000002\. Void all of them first/u,
              );
              assert.deepEqual(await kept(line), [
                ['0', '40', '1000000', '400000', '80000'],
                ['40', '60', '1000000', '600000', '120000'],
              ]);
              assert.deepEqual(await billed(first), [[says, '4000.00']]);
            },
          );

          await t.test(
            'a void gives its percent, amount and deposit back, and only those, in any order',
            async () => {
              const p = await project('Shed', [['Walls', '10000', '2000']]);
              const line = p.lines[0]!;
              const bills: string[] = [];
              for (const [upTo, total] of [
                ['40', '4000'],
                ['70', '3000'],
                ['100', '3000'],
              ] as const) {
                const { documentId } = await press(p, [upTo]);
                assert.equal(await issue(documentId!, total), 'succeeded');
                bills.push(documentId!);
              }
              // BILLED-STANDS-1: the last one first; an earlier one waits for it.
              await assert.rejects(cancel(bills[1]!), /openItem\.notOpen/u);
              await cancel(bills[2]!);
              assert.match(
                await page(p.id),
                /Billed so far 70 %, CAD 7,000\.00 of CAD 10,000\.00\. At most 30 % more, CAD 3,000\.00/u,
              );
              await cancel(bills[1]!);
              const again = (await press(p, ['100'])).documentId!;
              assert.deepEqual(
                (await bill(again)).map((l) => l.amount),
                ['6000.00'],
                'a void freed too much or nothing',
              );
              assert.deepEqual(await kept(line), [
                ['0', '40', '1000000', '400000', '80000'],
                ['40', '60', '1000000', '600000', '120000'],
              ]);
            },
          );

          await t.test(
            'between the press and Issue: another percent, another agreed amount, an amount typed over by hand',
            async () => {
              const p = await project('Barn', [['Roof', '10000', '2000']]);
              const line = p.lines[0]!;
              const draft = (await press(p, ['40'])).documentId!;
              const more = await press(p, ['55.5']);
              assert.equal(more.documentId, draft);
              assert.deepEqual(
                (await bill(draft)).map((l) => l.amount),
                ['5550.00'],
              );
              await edit(line, { [f('project_lines_agreed')]: '8000' });
              assert.match(
                await issue(draft, '5550'),
                /lineSourceChanged/u,
                'a share of an amount that is no longer agreed was issued',
              );
              // The bare press keeps the percent the draft was made with.
              await press(p);
              assert.deepEqual(await kept(line), [
                ['0', '55.5', '800000', '444000', '111000'],
              ]);
              const [one] = await bill(draft);
              const typedOver = await world.invoke(
                'custom_invoice_lines_update',
                {
                  recordId: one!.id,
                  expectedRevision: one!.revision,
                  patch: { [f('invoice_lines_amount')]: '100' },
                },
              );
              assert.equal(typedOver.outcome, 'succeeded');
              assert.notEqual(
                await issue(draft, '100'),
                'succeeded',
                'a bill of 100.00 was issued with a claim of 4,440.00',
              );
            },
          );

          await t.test(
            'cents: thirds of 100.00 and of a deposit of 10.00 come out whole',
            async () => {
              const p = await project('Fence', [['Posts', '100', '10']]);
              const amounts: string[] = [];
              for (const percent of ['33.3333', '66.6667', '100']) {
                const { documentId } = await press(p, [percent]);
                const [one] = await bill(documentId!);
                amounts.push(one!.amount);
                assert.equal(
                  await issue(documentId!, one!.amount.replace(/\.?0+$/u, '')),
                  'succeeded',
                );
              }
              assert.deepEqual(amounts, ['33.33', '33.34', '33.33']);
              assert.deepEqual(
                (await kept(p.lines[0]!)).map((row) => row.at(-1)),
                ['333', '334', '333'],
              );
            },
          );

          await t.test(
            'one line now, the other later; a deposit above its amount is refused',
            async () => {
              const p = await project('Dock', [
                ['Piles', '1000', '100'],
                ['Deck', '500'],
                ['Lights', '50', '60'],
              ]);
              const { documentId } = await press(p, ['50', null, null]);
              assert.deepEqual(
                (await bill(documentId!)).map((l) => l.amount),
                ['500.00'],
              );
              const both = await press(p, [null, '20', null]);
              assert.equal(both.documentId, documentId);
              assert.deepEqual(
                (await bill(documentId!)).map((l) => l.amount).sort(),
                ['100.00', '500.00'],
              );
              assert.match(
                await said(press(p, [null, null, '10'])),
                /Lights on Dock has a deposit that is not an amount from 0\.00 to its agreed amount/u,
              );
              assert.deepEqual(
                await left(p.id),
                { status: 'open', amount: 'CAD 950.00' },
                'what is left of two lines is wrong',
              );
            },
          );

          await t.test('two people bill the same share at once', async () => {
            const p = await project('Pier', [['Rails', '10000', '2000']]);
            const both = await Promise.all([
              said(press(p, ['40'])),
              said(press(p, ['40'])),
            ]);
            assert.equal(
              both.filter((one) => one === 'done').length,
              1,
              both.join(' | '),
            );
            assert.deepEqual(await kept(p.lines[0]!), [
              ['0', '40', '1000000', '400000', '80000'],
            ]);
          });

          await t.test(
            'the rest of a line stays in its currency and with its customer',
            async () => {
              const p = await project('Dam', [['Wall', '10000', '2000']]);
              const line = p.lines[0]!;
              const first = (await press(p, ['40'])).documentId!;
              assert.equal(await issue(first, '4000'), 'succeeded');
              await reheaded(p.id, { currency: 'USD' });
              assert.match(
                await said(press(p, ['100'])),
                /^Wall on Dam is billed in CAD already, on FN-\d+\. The rest of a line is billed in the same currency: set the currency back, or void FN-\d+ first\./u,
                'one line was billed in two currencies',
              );
              assert.match(
                await page(p.id),
                /FN-\d+ bills 40 %, CAD 4,000\.00\.\s*This record is in USD now\./u,
              );
              assert.deepEqual(
                await left(p.id),
                { status: 'open', amount: 'CAD 6000.00' },
                'the rest is told in another currency or not at all',
              );
              await reheaded(p.id, { currency: 'CAD' });
              const other = await customer('Another');
              await reheaded(p.id, { client: other });
              assert.match(
                await said(press(p, ['100'])),
                /^Wall on Dam is billed to another customer already, on FN-\d+\. The rest of a line goes to the same customer: set the customer back, or void FN-\d+ first\./u,
                'one line was billed to two customers',
              );
              assert.equal((await kept(line)).length, 1);
              // A void frees it: the new customer is billed for all of it.
              await cancel(first);
              const all = (await press(p, ['100'])).documentId!;
              assert.equal(await issue(all, '10000'), 'succeeded');
            },
          );

          await t.test(
            'a customer who is merged into another one is the same customer',
            async () => {
              const [old, one] = [
                await customer('Old name'),
                await customer('New name'),
              ];
              const p = await project('Locks', [['Gate', '1000']], old);
              const still = await project('Old locks', [['Gate', '1000']], old);
              for (const each of [p, still]) {
                const first = (await press(each, ['40'])).documentId!;
                assert.equal(await issue(first, '400'), 'succeeded');
              }
              await reheaded(p.id, { client: one });
              assert.match(
                await said(press(p, ['100'])),
                /is billed to another customer already/u,
              );
              await pretendMerged(old, one);
              assert.equal((await press(p, ['100'])).drafted, 1);
              assert.deepEqual(
                (await kept(p.lines[0]!)).map((row) => row[3]),
                ['40000', '60000'],
                'a merge of two customers left the rest unbilled',
              );
              // A record that still names the old one is told whom to set.
              assert.match(
                await said(press(still, ['100'])),
                /^Gate on Old locks is billed already, on FN-\d+, to the customer that the customer of this record was merged into\. Set that customer on this record, then press again\./u,
              );
              await reheaded(still.id, { client: one });
              assert.equal((await press(still, ['100'])).drafted, 1);
            },
          );

          await t.test('a step that comes to 0.00 is said', async () => {
            const p = await project('Peg', [['Pin', '0.01']]);
            assert.match(
              await said(press(p, ['33'])),
              /Pin on Peg comes to 0\.00 more up to 33 %, so nothing of it is billed\. Type a higher percent\./u,
            );
          });

          await t.test(
            'two customers are not merged while 6,000.00 of a line is still to bill',
            async () => {
              const [old, one] = [
                await customer('Twice'),
                await customer('Once'),
              ];
              const p = await project('Mill', [['Wheel', '10000']], old);
              await finish(p.id);
              const first = (await press(p, ['40'])).documentId!;
              assert.equal(await issue(first, '4000'), 'succeeded');
              assert.deepEqual(
                await inTheWay(old, one),
                [b.invoice, PROJECT].sort(),
                'a line billed to 40 % was taken for finished',
              );
              const last = (await press(p, ['100'])).documentId!;
              assert.equal(await issue(last, '6000'), 'succeeded');
              assert.deepEqual(await inTheWay(old, one), [b.invoice]);
            },
          );

          await t.test(
            'by clicking: a box says what is billed and what is left, and the page the same after it',
            async () => {
              const p = await project('Clicked hall', [
                ['Frame', '10000', '2000'],
              ]);
              const { o, page: tab, close } = await clicksOn(app.baseUrl);
              const fill = async (starts: string, percent: string) => {
                const label = tab
                  .locator('label')
                  .filter({ hasText: 'Frame · bill up to how many percent' });
                assert.match(await label.innerText(), new RegExp(starts, 'u'));
                await label.locator('input').fill(percent);
              };
              try {
                await o.home();
                await o.sidebar('Project');
                await o.open('Clicked hall');
                const address = o.address();
                await o.press('Bill phases');
                await fill(
                  '0 % billed, CAD 0\\.00 · at most 100 % more, CAD 10,000\\.00',
                  '140',
                );
                await o.press('Review Bill phases');
                assert.match(
                  await o.text(),
                  /It cannot be billed above 100 %\. Billed so far: 0 % \(0\.00\), so at most 100 % more\./u,
                );
                await fill('0 % billed', '40');
                await o.press('Review Bill phases');
                await o.press('Confirm Bill phases');
                assert.match(await o.text(), /Bill phases: done/u);
                await o.visit(address);
                assert.match(
                  await o.text(),
                  /Billed so far 40 %, CAD 4,000\.00 of CAD 10,000\.00, CAD 4,000\.00 of it on a draft\. At most 60 % more, CAD 6,000\.00, is still to bill\./u,
                );
                assert.deepEqual(await kept(p.lines[0]!), [
                  ['0', '40', '1000000', '400000', '80000'],
                ]);
              } finally {
                await close();
              }
            },
          );

          await t.test(
            'who may not read the bills is told no figure',
            async () => {
              const p = await project('Ramp', [['Slab', '900']]);
              await press(p, ['10']);
              const set = (value: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
                  [`${NS}permission.custom_invoice_lines_read`],
                );
              await set('now()');
              try {
                assert.match(
                  await page(p.id),
                  /^Billed so far\s*Not shown to you\.$/u,
                );
                assert.deepEqual(
                  await left(p.id),
                  { status: 'withheld' },
                  'a figure was told to somebody who may not read the bills',
                );
              } finally {
                await set('NULL');
              }
            },
          );

          await t.test(
            'back to the design that bills whole lines, and forward again: never above 10,000.00',
            async () => {
              const p = await project('Weir', [['Sill', '10000', '2000']]);
              const line = p.lines[0]!;
              const issued = (await press(p, ['40'])).documentId!;
              assert.equal(await issue(issued, '4000'), 'succeeded');
              await press(p, ['70']);
              assert.equal(
                (await opened.service.rollback()).status,
                'rolledBack',
              );
              // The design before has no such button at all.
              assert.notEqual(await said(press(p)), 'done');
              assert.deepEqual(
                (await kept(line)).map((row) => row[3]),
                ['400000', '300000'],
              );
              await ship(shares());
              const rest = (await press(p, ['100'])).documentId!;
              assert.equal(await issue(rest, '6000'), 'succeeded');
              assert.deepEqual(
                (await kept(line)).map((row) => row[3]),
                ['400000', '600000'],
              );
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

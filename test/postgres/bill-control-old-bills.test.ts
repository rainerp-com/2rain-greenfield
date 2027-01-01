// postgres-suite: postgres-132 (estimate 140 s)
/**
 * BILL-CONTROL-1, through the pages: bills that were open when the books start
 * come in without the yes a new one needs; a price in another unit is not
 * compared and asks; and a yes does not travel when two bills are merged.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { asDrafted } from '../helpers/as-drafted.js';
import {
  agreements,
  BILL,
  checks,
  COUNTED_IN,
  limits,
  plainApproval,
  roles,
  units,
} from '../helpers/bill-control-designs.js';
import { withBillControl } from '../helpers/bill-control-world.js';
import {
  booksAuthored,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import { firstOf, today, type Page } from '../helpers/monthly-books-world.js';
import { formOf, pastedBills } from '../helpers/move-in-world.js';

const NEEDS =
  /Lines above their limit|needs an approval|These lines are above/u;
const lines = limits().lines as Json;
const carried = asDrafted(booksAuthored([supplierTypes()]), {
  kind: 'declareOpenItemCarryIn',
  entity: BILL,
});
const chain: Json[] = [
  supplierTypes(),
  ...agreements(),
  ...units(),
  carried,
  plainApproval(),
  ...roles(),
  limits({
    lines: {
      ...lines,
      checks: checks().map((check) => ({ ...check, ...COUNTED_IN })),
    },
  }),
];

test(
  'BILL-CONTROL-1: old bills, other units and merged bills beside a rule of the lines',
  { timeout: 900_000 },
  async (t) => {
    await withBillControl(
      'bill-control-old-bills',
      async (w) => {
        const { cho } = w.people;
        await w.asOwner(
          "SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance','Opening balances',true)",
          [COMPANY],
        );
        const supplier = await w.supplier('Supplier A');
        const file = `${w.app.baseUrl}/?${new URLSearchParams({
          importFile: 'northstar.app:surface.custom_office_bill_list',
          importCompany: COMPANY,
        }).toString()}`;
        const bring = (...rows: string[][]): Promise<Page> =>
          w.visit(
            file,
            pastedBills([
              ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
              ...rows,
            ]),
          );
        const old = firstOf(-9);

        await t.test(
          'an old bill far below the limit and one above it come in; a new one of that size waits',
          async () => {
            const read = await bring(
              ['Supplier A', 'OLD-1', old, '', '80.00'],
              ['Supplier A', 'OLD-2', old, '', '2000.00'],
            );
            assert.match(read.html, /confirmToken/u, read.text);
            assert.match(
              read.text,
              /without the approval that Issue asks for, as long as \S+ is open/u,
            );
            const done = await w.visit(file, formOf(read.html));
            assert.match(done.text, /Added 2 records/u, done.text);
            assert.deepEqual(
              (await w.documents(BILL))
                .map(({ balance, state }) => `${balance ?? ''} ${state}`)
                .sort(),
              ['2000 open', '80 open'],
            );
            assert.deepEqual(await w.books(), {
              '2000': '-208000',
              '3900': '208000',
            });
            const fresh = await w.draft({
              name: 'New',
              supplier,
              lines: [{ amount: '2000' }],
            });
            assert.match((await w.pressIssue(fresh)).text, NEEDS);
            assert.equal(await w.stateOf(fresh), 'none draft');
          },
        );

        await t.test(
          'a bill dated on or after the start day does not come in this way',
          async () => {
            for (const day of [firstOf(-8), today()])
              assert.match(
                (await bring(['Supplier A', 'NEW-1', day, '', '2000.00'])).text,
                /on or after the day the books start/u,
                'BILL-CONTROL-1 old: a bill of today came in without a yes',
              );
            // Nor where the page is passed by and the act itself is asked.
            const draft = await w.draft({ name: 'Today', supplier, lines: [] });
            const said = await w.world
              .invoke(carryIn(), {
                recordId: draft,
                expectedRevision: 1,
                arguments: {
                  mode: 'create',
                  number: 'NEW-2',
                  outstanding: '2000.00',
                },
              } as never)
              .then((done) => JSON.stringify(done))
              .catch((error: unknown) => String(error));
            assert.match(
              said,
              /dateNotBeforeStart/u,
              'BILL-CONTROL-1 old: a bill of today came in without a yes',
            );
            assert.equal(await w.stateOf(draft), 'none draft');
          },
        );

        await t.test(
          'ADOPT-4: without books nothing tells an old bill from a new one, so none comes in past the approval',
          async () => {
            const firstDay = (day: string) =>
              w.pool.query(
                'UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1',
                [COMPANY, day],
              );
            const [{ start }] = (await w.asOwner<{ start: string }>(
              'SELECT books_start::text AS start FROM platform.ledger_companies WHERE company_id=$1',
              [COMPANY],
            )) as [{ start: string }];
            await firstDay('2999-01-01');
            try {
              const page = await bring([
                'Supplier A',
                'NEW-3',
                old,
                '',
                '9.00',
              ]);
              assert.doesNotMatch(page.html, /confirmToken/u);
              assert.match(page.text, /waits for an approval in this company/u);
              const draft = await w.draft({
                name: 'Past it',
                supplier,
                lines: [],
              });
              const said = await w.world
                .invoke(carryIn(), {
                  recordId: draft,
                  expectedRevision: 1,
                  arguments: {
                    mode: 'create',
                    number: 'NEW-4',
                    outstanding: '2000.00',
                  },
                } as never)
                .then((done) => JSON.stringify(done))
                .catch((error: unknown) => String(error));
              assert.match(
                said,
                /openItemCarryIn\.approvalAsked/u,
                'a bill came in past the approval of its type',
              );
              assert.equal(await w.stateOf(draft), 'none draft');
            } finally {
              await firstDay(start);
            }
          },
        );

        await t.test(
          'ten boxes at 12.00 billed as 120 pieces at 1.50 are not compared and ask, with both units',
          async () => {
            const boxes = await w.agreement(
              'Boxes',
              '12',
              '10',
              COMPANY,
              'CAD',
              'box',
            );
            const bill = (name: string, more: Json) =>
              w.draft({
                name,
                supplier,
                lines: [
                  {
                    amount: '180',
                    price: '1.5',
                    quantity: '120',
                    agreement: boxes,
                    ...more,
                  } as never,
                ],
              });
            const other = await bill('Pieces', { unit: 'each' });
            const press = await w.pressIssue(other);
            assert.match(press.text, NEEDS);
            assert.match(
              press.text,
              /CAD 1\.50 each .*Different units, so they are not compared\. CAD 12\.00 box/u,
              'BILL-CONTROL-1 unit: another unit was compared or not told',
            );
            assert.match(
              press.text,
              /120 each .*Different units, so they are not compared\. 10 box/u,
            );
            assert.equal(await w.stateOf(other), 'none draft');
            assert.match(
              (await w.pressIssue(await bill('No unit', { unit: '' }))).text,
              /A unit is missing on one side/u,
            );
            const same = await bill('Boxes', {
              unit: ' Box ',
              price: '12',
              quantity: '10',
              amount: '120',
            });
            assert.match((await w.pressIssue(same)).text, /Confirm Issue/u);
            await w.confirm(same, await w.pressIssue(same));
            assert.equal(await w.stateOf(same), '120 open');
          },
        );

        await t.test(
          'a bill with lines is not merged away, with its yes or without; the other one needs a yes of its own',
          async () => {
            const wool = await w.agreement(
              'Wool',
              '10',
              '50',
              COMPANY,
              'CAD',
              'kg',
            );
            const over = (name: string) =>
              w.draft({
                name,
                supplier,
                lines: [
                  {
                    amount: '60',
                    price: '12',
                    quantity: '5',
                    agreement: wool,
                    unit: 'kg',
                  },
                ],
              });
            const [gone, stays] = [await over('Wool A'), await over('Wool B')];
            await w.askFor(gone);
            assert.equal(await w.decide(cho, gone), 'decided');
            const merged = await w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const both = {
                  entityId: BILL,
                  duplicateId: gone,
                  keepId: stays,
                };
                const shown = await w.app.runtime.recordMerges.preview(
                  view,
                  both,
                );
                if (shown.kind !== 'preview' || !shown.confirmation)
                  return { kind: 'stopped', by: shown };
                return w.app.runtime.recordMerges.confirm(view, {
                  ...both,
                  ...shown.confirmation,
                  requestKey: randomUUID(),
                });
              },
            );
            assert.equal(merged.kind, 'stopped');
            assert.match(JSON.stringify(merged), /"blockers":\[\{/u);
            const press = await w.pressIssue(stays);
            const pressed = press.html.includes('confirmationGrant')
              ? await w.confirm(stays, press)
              : press;
            assert.equal(
              await w.stateOf(stays),
              'none draft',
              'BILL-CONTROL-1 merged: issued on the yes of another bill',
            );
            assert.match(pressed.text, /approval/u);
          },
        );
      },
      chain,
    );
  },
);

/** The act that brings an old bill in, as the design names it. */
function carryIn(): string {
  const item = (booksAuthored(chain).openItems as Json[]).find(
    (one) => one.entityId === BILL,
  );
  return String((item!.carryIn as Json).operationId).split(':operation.')[1]!;
}

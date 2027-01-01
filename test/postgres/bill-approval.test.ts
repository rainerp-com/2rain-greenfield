// postgres-suite: postgres-695 (estimate 150 s)
/**
 * BILL-CONTROL-1, point 2, through the pages: a supplier bill is approved before
 * it is owed. Up to 1,000.00 nobody, above it the head, above 5,000.00 the owner
 * too. A bill nobody approved is a draft: it is not owed, not in the books and
 * not among the bills that are paid, one by one or many with one yes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  agreements,
  BILL,
  billControl,
  limits,
  plainApproval,
  role,
  roles,
} from '../helpers/bill-control-designs.js';
import { withBillControl } from '../helpers/bill-control-world.js';
import {
  PAYMENT_TYPE,
  supplierTypes,
  ticksToPay,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';

const NEEDS = /Issue needs an approval/u;

test(
  'BILL-CONTROL-1: a supplier bill is approved by its amount before it is owed or paid',
  { timeout: 900_000 },
  async (t) => {
    await withBillControl('bill-approval', async (w) => {
      const { cho, hana, owner } = w.people;
      const supplier = await w.supplier('Supplier A');
      const bank = w.accounts.get(`${COMPANY} 1010`)!;
      const bill = (name: string, ...amounts: string[]) =>
        w.draft({
          name,
          supplier,
          lines: amounts.map((amount) => ({ amount })),
        });
      const listed = w.listUrl('custom_office_bill');
      const ticked = async (...bills: string[]) => {
        const open = await w.visit(listed);
        return w.visit(listed, {
          ...Object.fromEntries(
            bills.map((id) => [
              `tick_${id}`,
              new RegExp(
                `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                'u',
              ).exec(open.html)?.[1] ?? '1',
            ]),
          ),
          tickButton: 'Pay the ticked bills',
          ask_date: today(),
          ask_account: bank,
          tickStep: 'review',
        });
      };

      await t.test(
        'exactly 1,000.00 needs nobody; a cent more needs the head, and it is not among those to pay until then',
        async () => {
          const small = await bill('Small', '600', '400');
          await w.confirm(small, await w.pressIssue(small));
          assert.equal(await w.stateOf(small), '1000 open');

          const more = await bill('More', '600', '400.01');
          const press = await w.pressIssue(more);
          assert.match(press.text, NEEDS);
          await w.askFor(more);
          const books = await w.books();
          // Not owed, not in the books, not among those to pay.
          assert.equal(await w.stateOf(more), 'none draft');
          const both = await ticked(small, more);
          assert.doesNotMatch(
            both.text,
            /2,000\.01/u,
            'BILL-CONTROL-1 pay: a bill nobody approved is among those to pay',
          );
          assert.equal((await w.documents(PAYMENT_TYPE)).length, 0);
          assert.deepEqual(await w.books(), books);
          const [asked] = await w.waiting(hana, more);
          assert.deepEqual(
            [asked?.amountStep?.amount, asked?.amountStep?.currency],
            ['1000.01', 'CAD'],
          );
          assert.equal(await w.decide(hana, more, 'In the plan'), 'decided');
          await w.confirm(more, await w.pressIssue(more));
          assert.equal(await w.stateOf(more), '1000.01 open');
          // Now both are paid with one yes.
          const read = await ticked(small, more);
          assert.match(read.text, /2 rows, CAD 2,000\.01/u);
          const paid = await w.visit(listed, {
            ...read.fields,
            tickStep: 'press',
          });
          assert.match(paid.text, /Done: 2 rows, CAD 2,000\.01/u);
          assert.equal(await w.stateOf(more), '0 settled');
          assert.equal((await w.books())['1010'], '-200001');
        },
      );

      await t.test(
        'above 5,000.00 the owner too, after the head; whoever asks gives neither yes',
        async () => {
          const large = await bill('Large', '5000.01');
          await w.askFor(large);
          assert.equal((await w.waiting(owner, large)).length, 0);
          assert.equal(await w.decide(hana, large), 'nextStep');
          assert.match(
            (await w.pressIssue(large)).text,
            /waiting for approval/u,
          );
          assert.equal(
            await w.stateOf(large),
            'none draft',
            'BILL-CONTROL-1 steps: the head alone let 5,000.01 through',
          );
          assert.equal(await w.decide(owner, large), 'decided');
          await w.confirm(large, await w.pressIssue(large));
          assert.equal(await w.stateOf(large), '5000.01 open');
        },
      );

      await t.test(
        'a bill changed after the yes needs a new one; a no leaves it a draft',
        async () => {
          const later = await bill('Later', '2000');
          await w.askFor(later);
          assert.equal(await w.decide(hana, later), 'decided');
          await w.addLine(later, 2, { amount: '900' });
          const done = await w.confirm(later, await w.pressIssue(later));
          assert.match(
            done.text,
            /no approval that can be used/u,
            'BILL-CONTROL-1 changed: 2,900.00 went through on a yes for 2,000.00',
          );
          await w.go(later, done, 'askApproval');
          assert.equal(
            await w.decide(hana, later, 'Not ours', 'DECLINED'),
            'decided',
          );
          assert.match((await w.pressIssue(later)).text, /Not ours/u);
          assert.equal(await w.stateOf(later), 'none draft');
        },
      );

      await t.test(
        'over a line and over an amount: the checker first, then the head, each once',
        async () => {
          const loom = await w.agreement('Loom', '100', '50');
          const both = await w.draft({
            name: 'Both',
            supplier,
            lines: [
              { price: '120', quantity: '10', amount: '1200', agreement: loom },
            ],
          });
          await w.askFor(both);
          assert.equal((await w.waiting(hana, both)).length, 0);
          assert.equal(await w.decide(cho, both), 'nextStep');
          assert.equal(await w.decide(hana, both), 'decided');
          await w.confirm(both, await w.pressIssue(both));
          assert.equal(await w.stateOf(both), '1200 open');
        },
      );

      await t.test('two people issue one approved bill: once', async () => {
        const once = await bill('Once', '1500');
        await w.askFor(once);
        assert.equal(await w.decide(hana, once), 'decided');
        const [one, two] = [await w.pressIssue(once), await w.pressIssue(once)];
        const entries = await w.entries();
        await Promise.all([w.confirm(once, one), w.confirm(once, two)]);
        assert.equal(await w.stateOf(once), '1500 open');
        assert.equal(await w.entries(), entries + 1);
      });
    });
  },
);

test(
  'BILL-CONTROL-1: what was issued before the approval is counted for its reviewer, and is paid as before',
  { timeout: 900_000 },
  async () => {
    await withMonthlyBooks(
      'bill-before',
      [supplierTypes(), ticksToPay()],
      async (w) => {
        const supplier = await w.supplier('Supplier A');
        const old = await w.bill(supplier, 'Before', '7000');
        await w.bill(supplier, 'Before too', '10');
        const opened = await openCustomizeService({
          compiledApplication: w.compiledApplication,
          databaseUrl: w.world.databaseUrl,
          tenantSlug: 'bill-before',
        });
        try {
          const { service } = opened;
          const publish = async (patches: unknown[]) => {
            const drafted = await service.draft(
              (patches.length === 1
                ? patches[0]
                : { kind: 'changeSet', patches }) as Parameters<
                typeof service.draft
              >[0],
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            const review = await service.reviewChange(drafted.patchId);
            await service.approve(drafted.patchId);
            const live = await service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
            assert.ok(review && 'issuedBefore' in review);
            return `${review.renderedDiff}\n${review.issuedBefore ?? ''}`;
          };
          const told = await publish([plainApproval()]);
          assert.match(told, /Office bill "Issue": now needs an approval/u);
          assert.match(
            told,
            /“Office bill” issued already: 2, and 2 of them still open\. They stay as they are/u,
          );
        } finally {
          await opened.close();
        }
        const listed = w.listUrl('custom_office_bill');
        const read = await w.visit(listed, {
          [`tick_${old}`]: '2',
          tickButton: 'Pay the ticked bills',
          ask_date: today(),
          ask_account: w.accounts.get(`${COMPANY} 1010`)!,
          tickStep: 'review',
        });
        assert.match(read.text, /1 row, CAD 7,000\.00/u);
        const paid = await w.visit(listed, {
          ...read.fields,
          tickStep: 'press',
        });
        assert.match(paid.text, /Done: 1 row, CAD 7,000\.00/u);
      },
    );
  },
);
void [agreements, BILL, billControl, limits, role, roles, NS];

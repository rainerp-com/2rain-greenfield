// postgres-suite: postgres-185 (estimate 290 s)
/**
 * BILLING-MANY-1 fix round 2 (B1), on PostgreSQL, through the Customize
 * service a person uses: one release adds a rate plan, the next binds it, a
 * service order's agreed week is billed at 210.00, and the owner presses
 * "Roll back the latest change". The plan stays declared but bills nothing.
 * Another time plan, bound instead, must never bill the same week again:
 * coverage is kept per plan, so only this refusal stops it.
 *
 * BATCH-251L (review B1), the second test: the plan ID itself is used again,
 * WITH the invoice, for a fee that is not due yet. Its old days must not be
 * hidden by a review that finds nothing due.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FIRST,
  OTHER_WEEK,
  SECOND,
  THIRD,
  WEEK,
  bindFirst,
  changeSet,
  cleaning,
  example,
  field,
  openRollbackWorld,
  second,
  third,
  weekly,
} from '../helpers/billing-rollback-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'BILLING-MANY-1 B1: a binding rolled back, another time plan bound: the days already billed are never drafted again',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-binding-rollback',
      async (postgres) => {
        const {
          opened,
          close,
          ship,
          order,
          linesOf,
          generate,
          publish,
          issue,
          voidAndBillAgain,
        } = await openRollbackWorld(postgres);
        try {
          await publish(example.patches, FIRST);

          // Billed and issued under the first plan, and one only drafted.
          const issued = await order('Harbour Clinic');
          assert.equal(await generate(issued.recordId), 'succeeded');
          const billed = await linesOf(issued.client);
          assert.deepEqual(
            billed.map((l) => l.amount),
            ['210.00'],
          );
          const invoice = await issue(issued.client);
          const drafted = await order('Quay Clinic');
          assert.equal(await generate(drafted.recordId), 'succeeded');
          // Never billed before the rollback.
          const fresh = await order('Mole Clinic');

          await t.test(
            'the product rolls the binding back: the first plan stays listed and bills nothing',
            async () => {
              const status = await opened.service.status();
              assert.equal(status.rollbackAvailable, true);
              assert.equal(
                (await opened.service.rollback()).status,
                'rolledBack',
              );
              const listed = (await opened.service.targets()).ratePlanBindings!;
              assert.deepEqual(
                listed.plans.map((p) => p.id),
                [FIRST],
                'the plan must still be declared, unbound',
              );
            },
          );

          // The owner binds other terms instead; no other bound plan drafts.
          await ship(changeSet(second));
          await publish([...example.patches.slice(0, -1), ...second], SECOND);

          await t.test(
            'an issued week under the plan rolled back: Generate refuses in words, names that plan and drafts nothing',
            async () => {
              const pressed = await generate(issued.recordId);
              assert.deepEqual(
                (await linesOf(issued.client)).map((l) => l.amount),
                ['210.00'],
                'the same seven days must never be drafted again under another plan (a second invoice of 210.00)',
              );
              assert.match(
                pressed,
                /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-day”/u,
              );
            },
          );

          await t.test(
            'a week only drafted under the plan rolled back refuses too',
            async () => {
              const pressed = await generate(drafted.recordId);
              assert.deepEqual(
                (await linesOf(drafted.client)).map((l) => l.amount),
                ['210.00'],
                'a week already on a draft must never be drafted again under another plan',
              );
              assert.match(pressed, /rate plan “service-day”/u);
            },
          );

          await t.test(
            'a record the old plan never billed bills under the new one',
            async () => {
              assert.equal(await generate(fresh.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(fresh.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );

          await t.test(
            'the way out the refusal names, for the issued week and the drafted one: voided, each bills once under the new plan',
            async () => {
              assert.deepEqual(await voidAndBillAgain(issued, invoice), [
                '210.00',
              ]);
              assert.deepEqual(
                await voidAndBillAgain(drafted, await issue(drafted.client)),
                ['210.00'],
              );
            },
          );

          // BATCH-251 (review r3, N4): the ID of a plan that billed days and
          // was rolled back is used again for work without time, bound for
          // quotes only. It is bound, yet no Generate compares its old days.
          const reused = await order('Pier Clinic');
          assert.equal(await generate(reused.recordId), 'succeeded');
          await issue(reused.client);
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          await ship(changeSet([...third, ...cleaning(SECOND, '2')]));
          await publish([...example.patches.slice(0, -1), ...third], THIRD);

          await t.test(
            'a plan ID billed for time, rolled back and bound again without time and without an invoice: another time plan never drafts those days again',
            async () => {
              const pressed = await generate(reused.recordId);
              assert.deepEqual(
                (await linesOf(reused.client)).map((l) => l.amount),
                ['210.00'],
                'days billed under a plan ID now bound without time must never be drafted again under another plan',
              );
              assert.match(
                pressed,
                /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-day-2”/u,
              );
              // The third plan does bill: a record nobody billed.
              const unbilled = await order('Lock Clinic');
              assert.equal(await generate(unbilled.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(unbilled.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );
        } finally {
          await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'BATCH-251L B1: a plan ID billed for time is used again for another charge: the days already billed are never drafted again',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-plan-id-reused',
      async (postgres) => {
        const {
          opened,
          close,
          ship,
          order,
          linesOf,
          generate,
          publish,
          issue,
          voidAndBillAgain,
        } = await openRollbackWorld(postgres);
        try {
          // BATCH-251L (review B1): the re-used plan ID DOES draft, for a
          // one-off fee that is not due while the order runs. Its review ends
          // at "not due" before it compares the old days with anything.
          const running = { [field('service_order_ends_at')]: null };
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const week = [
            ...weekly(WEEK, '1'),
            ...cleaning('service-cleaning', '1'),
          ];
          await ship(changeSet(week));
          await publish([...example.patches.slice(0, -1), ...week], WEEK);
          const open = await order('Tide Clinic', running);
          const kept = await order('Reef Clinic', running);
          for (const { client, recordId } of [open, kept]) {
            assert.equal(await generate(recordId), 'succeeded');
            assert.deepEqual(
              (await linesOf(client)).map((l) => l.amount),
              ['210.00'],
              'one finished week of a running order',
            );
          }
          const openInvoice = await issue(open.client);
          await issue(kept.client);
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const fee = [
            ...weekly(OTHER_WEEK, '1'),
            ...cleaning(WEEK, '2', bindFirst),
          ];
          await ship(changeSet(fee));
          const withFee = [...example.patches.slice(0, -1), ...fee];
          await publish(withFee, OTHER_WEEK);
          await publish(withFee, WEEK, '_cleaning', { cleaning: '25' });

          await t.test(
            'a plan ID billed for time, rolled back and bound again WITH the invoice for a fee not due yet: another time plan never drafts those days again',
            async () => {
              const pressed = await generate(open.recordId);
              assert.deepEqual(
                (await linesOf(open.client)).map((l) => l.amount),
                ['210.00'],
                'days billed under a component the plan no longer has must never be drafted again under another plan',
              );
              assert.match(
                pressed,
                /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under an earlier version of rate plan “service-week”/u,
              );
              // The way out the refusal names, and a record nobody billed.
              assert.deepEqual(await voidAndBillAgain(open, openInvoice), [
                '210.00',
              ]);
              const unbilled = await order('Weir Clinic', running);
              assert.equal(await generate(unbilled.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(unbilled.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );

          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const newer = [
            ...weekly(WEEK, '3', { kind: 'onServiceEnd' }),
            ...cleaning('service-cleaning', '1'),
          ];
          await ship(changeSet(newer));
          await publish([...example.patches.slice(0, -1), ...newer], WEEK);

          await t.test(
            'an ordinary newer version of a plan that keeps its components accounts for the days its earlier version billed',
            async () => {
              assert.equal(await generate(kept.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(kept.client)).map((l) => l.amount),
                ['210.00'],
                'the newer version bills no day twice and refuses nothing',
              );
              const unbilled = await order('Ford Clinic');
              assert.equal(await generate(unbilled.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(unbilled.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );
        } finally {
          await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

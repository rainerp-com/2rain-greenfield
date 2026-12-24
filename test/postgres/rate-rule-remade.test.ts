// postgres-suite: postgres-120 (estimate 448 s)
/**
 * RATE-START-1 (review B3), on PostgreSQL, through the Customize service a
 * person uses: a rule rolled back and made again under its own name, its time
 * priced as one stretch instead of month by month or the other way round,
 * never prices billed time anew. A draft holds nothing; a voided bill is
 * billed once at the new prices.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  type Json,
  WEEK,
  changeSet,
  cleaning,
  example,
  openRollbackWorld,
  weekly,
} from '../helpers/rate-remade-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** A rule with a day and a week price: one stretch, or month by month. */
const dayAndWeek = (version: string, stretch: boolean): Json[] => {
  const [add, bind] = weekly(WEEK, version, { kind: 'onServiceEnd' });
  const plan = add!.ratePlan as Json & { components: Json[] };
  return [
    {
      ...add,
      ratePlan: {
        ...plan,
        ...(stretch && { pricingWindow: 'serviceTerm' }),
        slots: ['daily', 'weekly'].map((id) => ({
          kind: 'money',
          id,
          currency: 'CAD',
          scale: 2,
        })),
        components: [
          { ...plan.components[0], rates: { day: 'daily', week: 'weekly' } },
        ],
      },
    },
    bind!,
    ...cleaning('service-cleaning', '1'),
  ];
};

test(
  'RATE-START-1 B3: a rule rolled back and made again under its own name, its time priced another way: billed time is never priced anew',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-rule-remade',
      async (postgres) => {
        const world = await openRollbackWorld(postgres);
        const { opened, order, linesOf, generate, issue } = world;
        /** The rule goes live again in the other form, at these prices. */
        const remake = async (
          version: string,
          stretch: boolean,
          values: Json,
          table?: string,
        ) => {
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const rule = dayAndWeek(version, stretch);
          await world.ship(changeSet(rule));
          await world.publish(
            [...example.patches.slice(0, -1), ...rule],
            WEEK,
            '',
            values,
            table,
          );
        };
        const billed = async (name: string, total: string) => {
          const on = await order(name);
          assert.equal(await generate(on.recordId), 'succeeded');
          const amounts = (await linesOf(on.client)).map((l) => l.amount);
          assert.deepEqual(amounts, [total]);
          return on;
        };
        try {
          // The week costs 210.00, then 420.00, then 630.00.
          await remake('1', false, { daily: '40', weekly: '210' });
          for (const [step, form, was, now] of [
            [1, 'one stretch', '210.00', '420.00'],
            [2, 'month by month', '420.00', '630.00'],
          ] as const) {
            const same = await billed(`Same start ${String(step)}`, was);
            const later = await billed(`Later start ${String(step)}`, was);
            const unpressed = await billed(`Unpressed ${String(step)}`, was);
            const drafted = await billed(`Draft only ${String(step)}`, was);
            const invoices = [
              await issue(same.client, was),
              await issue(unpressed.client, was),
            ];
            await issue(later.client, was);
            await (step === 1
              ? remake('2', true, { daily: '80', weekly: '420' })
              : remake('3', false, { daily: '120', weekly: '630' }, 'b'));
            await world.startLater(later.recordId);
            await world.startLater(unpressed.recordId);

            for (const [k, on] of [same, later].entries())
              await t.test(
                `made again as ${form}, ${k ? 'the start an hour later' : 'the same start'}: refused in words, nothing drafted`,
                async () => {
                  const pressed = await generate(on.recordId);
                  assert.deepEqual(
                    (await linesOf(on.client)).map((l) => l.amount),
                    [was],
                    'time billed under an earlier form of the rule was priced anew',
                  );
                  assert.match(
                    pressed,
                    /billing\.coverageUnknown: Nothing was drafted\. .*billed under an earlier form of this rule .*which priced it another way, .*Void the invoice that carries that charge \(take any payment or credit off it first\), then generate the charges again at the prices of the rule as it is now\. Or put the earlier billing rules back, or bill the rest by hand\./u,
                  );
                },
              );
            await t.test(
              `made again as ${form}: a draft never issued is made again at the new prices`,
              async () => {
                assert.equal(await generate(drafted.recordId), 'succeeded');
                assert.equal(await generate(drafted.recordId), 'succeeded');
                assert.deepEqual(
                  (await linesOf(drafted.client)).map((l) => l.amount),
                  [now],
                );
              },
            );
            await t.test(
              `made again as ${form}: voided, the time bills once at the new prices`,
              async () => {
                for (const [k, on] of [same, unpressed].entries())
                  assert.deepEqual(
                    await world.voidAndBillAgain(on, invoices[k]!),
                    [now],
                  );
              },
            );
          }
        } finally {
          await world.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-580 (estimate 172 s)
/**
 * RULE-ACCOUNT-CURE on PostgreSQL: a booking rule that stood in a live design before a rule
 * could find its account stays still. It books from the day somebody who may change it says
 * so on its page in Customize, never what is dated earlier, and no step back, other change
 * or copy of the design switches it on. One made afterwards books at once. Invented types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  FEE,
  FEES,
  ruleAccountWorld,
  TOLL,
  TOLLS,
} from '../helpers/rule-account-world.js';

/** The rule as it was stored before: its change says nothing of being switched on. This
 * design is put into a fresh application here, which is what a copy of it is too. */
const OF_BEFORE = TOLLS.map(({ switchedOn, ...patch }: Json) => {
  void switchedOn;
  return patch;
});
const STILL =
  /rule that has never booked, and nobody has switched it on yet\. Whoever may change that rule can do it in Customize, .*Nothing was booked\./u;
const ENTITY = `${NS}:entity.${TOLL}`;

test(
  'a rule of before stays still until somebody switches it on',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'rule-account-still',
      [...OF_BEFORE, ...FEES],
      async (w) => {
        const r = ruleAccountWorld(w);
        const c = await r.company('STILL');
        await c.begins();
        for (const [code, kind] of [
          ['6000', 'expense'],
          ['2300', 'other_current_liability'],
          ['1000', 'cash'],
        ] as const)
          await c.account(code, kind);
        const { service, close } = await openCustomizeService({
          compiledApplication: w.compiledApplication,
          ...w.connection,
        });
        const publish = async (patchId: string) => {
          await service.approve(patchId);
          assert.equal((await service.activate(patchId)).status, 'activated');
        };
        const page = async (body: Record<string, string> | null = null) =>
          (await renderCustomizeScreen(service, '/?customize', body)).html;
        /** The form that asks the question, as the page shows it. */
        const question = async () =>
          Array.from(
            (await page()).matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
            (m) => m[1]!,
          ).find((form) =>
            form.includes(`data-posting-rule-still="${ENTITY}"`),
          );
        /** Somebody presses it, reads the change and publishes it. */
        const switchedOn = async () => {
          const form = await question();
          assert.ok(form, 'the page does not ask whether to switch it on');
          const drafted = await page(
            Object.fromEntries(
              Array.from(
                form.matchAll(
                  /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                ),
                (m) => [m[1]!, m[2]!] as const,
              ),
            ),
          );
          assert.match(drafted, /data-customize-result="drafted"/u, drafted);
          await publish(/data-patch-id="([^"]+)"/u.exec(drafted)![1]!);
          return drafted;
        };
        const switches = async () =>
          (
            await w.asOwner<{ open: boolean }>(
              'SELECT off_at IS NULL AS open FROM platform.posting_rule_switches WHERE tenant_id=$1 ORDER BY on_at',
              [w.tenantId],
            )
          ).map(({ open }) => open);
        try {
          const old = await c.toll('40');
          const now = await c.toll('7', 'CAD', TOLL, today());

          await t.test(
            'it is refused in words that say who can switch it on, and nothing wakes it',
            async () => {
              for (const id of [old, now]) {
                assert.match(
                  await c.step(id),
                  STILL,
                  'a rule of before booked, and nobody had switched it on',
                );
                assert.match(String(await c.reads(id)), STILL);
                assert.equal(await c.stage(id), 'open');
              }
              // An account that somebody names for its kinds is no yes to it.
              for (const [code, kind] of [
                ['6000', 'expense'],
                ['2300', 'other_current_liability'],
              ] as const)
                await w.asOwner(
                  `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)`,
                  [
                    w.tenantId,
                    w.environmentId,
                    c.companyId,
                    `northstar.ledger:role.${kind}`,
                    await c.accountId(code),
                  ],
                );
              assert.match(
                await c.step(now),
                STILL,
                'a rule of before booked, and nobody had switched it on',
              );
              // Another change is published over it, and it is as it was.
              const other = await service.draft(
                {
                  kind: 'addRecordType',
                  label: 'Lock keeper',
                  fields: [{ label: 'Name', type: 'text', required: true }],
                },
                'visualBuilder',
              );
              assert.ok(other.status === 'drafted', JSON.stringify(other));
              await publish(other.patchId);
              assert.match(
                await c.step(now),
                STILL,
                'a rule of before booked, and nobody had switched it on',
              );
              assert.equal(await c.entries(), 0);
              assert.deepEqual(await switches(), []);
            },
          );

          await t.test(
            'a rule that was made afterwards books at once, also an earlier day',
            async () => {
              const fee = await c.toll('9', 'CAD', FEE);
              assert.equal(await c.step(fee, 'book', FEE), 'succeeded');
              assert.deepEqual(await c.lines(fee), [
                '6000 D 900 CAD',
                '1000 C 900 CAD',
              ]);
              assert.doesNotMatch(
                await page(),
                new RegExp(
                  `data-posting-rule-still="${NS}:entity.${FEE}"`,
                  'u',
                ),
              );
            },
          );

          await t.test(
            'switched on from its page: it books from that day on and never backwards',
            async () => {
              assert.match(
                (await question())!,
                /This rule has never booked\. Switch it on\?/u,
              );
              const read = await switchedOn();
              assert.match(
                read,
                /It starts on the day this change goes live: it books records dated that day or later\. It never books a record with an earlier date/u,
              );
              assert.equal(await question(), undefined);
              assert.deepEqual(await switches(), [true]);
              const before = await c.entries();
              assert.match(
                await c.step(old),
                /This record is dated 10 June 2026, and the rule of this step was switched on on \d+ \w+ \d{4}\. It never books an earlier day\. Nothing was booked\./u,
                'a record from before the yes was booked',
              );
              assert.match(
                String(await c.reads(old)),
                /It never books an earlier day/u,
              );
              assert.equal(await c.stage(old), 'open');
              assert.equal(await c.entries(), before);
              assert.equal(await c.step(now), 'succeeded');
              assert.deepEqual(await c.lines(now), [
                '6000 D 700 CAD',
                '2300 C 700 CAD',
              ]);
            },
          );

          await t.test(
            'a step back: still again, what it booked can be taken back, and the next yes starts anew',
            async () => {
              assert.equal((await service.rollback()).status, 'rolledBack');
              assert.deepEqual(await switches(), [false]);
              assert.equal(await c.step(now, 'turn_back'), 'succeeded');
              assert.deepEqual((await c.lines(now)).slice(2), [
                '6000 C 700 CAD',
                '2300 D 700 CAD',
              ]);
              assert.match(
                await c.step(now),
                STILL,
                'a step back left the rule switched on',
              );
              await switchedOn();
              assert.deepEqual(await switches(), [false, true]);
              assert.match(
                await c.step(old),
                /It never books an earlier day/u,
                'a record from before the yes was booked',
              );
              assert.equal(await c.step(now), 'succeeded');
              // The rule is changed again: the day it was switched on stays.
              const [since] = await w.asOwner<{ on: string }>(
                'SELECT on_at::text AS on FROM platform.posting_rule_switches WHERE tenant_id=$1 AND off_at IS NULL',
                [w.tenantId],
              );
              const again = await service.draft(
                { ...OF_BEFORE.at(-1)!, replace: true },
                'visualBuilder',
              );
              assert.ok(again.status === 'drafted', JSON.stringify(again));
              await publish(again.patchId);
              assert.deepEqual(
                await w.asOwner(
                  'SELECT on_at::text AS on FROM platform.posting_rule_switches WHERE tenant_id=$1 AND off_at IS NULL',
                  [w.tenantId],
                ),
                [since],
              );
              assert.match(await c.step(old), /It never books an earlier day/u);
            },
          );
        } finally {
          await close();
        }
      },
    );
  },
);

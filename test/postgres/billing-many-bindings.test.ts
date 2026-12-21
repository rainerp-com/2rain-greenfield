// postgres-suite: postgres-130 (estimate 60 s)
/**
 * BILLING-MANY-1 on PostgreSQL: one owner-built record type carries two
 * named billing bindings made by the Customize member bindRatePlan (the
 * agreement's time, rated per day from the agreed start to end, and its
 * fees, a one-off cleaning fee at the start, bound as "fees"). Each binding
 * has its own plan, prices and Generate action, and both draft onto ONE fee
 * note through the document core, which Issue posts by each line's role
 * through the posting kernel. Each assertion message names the silent harm
 * its removal would let through.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { ENDS } from '../helpers/role-binding-fixture.js';
import {
  civil,
  withBillingDraftsWorld,
  type BillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';

const role = (name: string) => `northstar.ledger:role.${name}`;

test(
  'BILLING-MANY-1: two named bindings on one record draft onto one invoice, post to their own accounts and never bill twice',
  { timeout: 1_800_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'billing-many-bindings',
      {
        posting: true,
        lines: [{ componentId: 'time', roleId: role('revenue') }],
        fees: {
          lines: [{ componentId: 'cleaning', roleId: role('other_income') }],
          rates: { cleaning: '25' },
        },
      },
      { daily: '30' },
      async (w: BillingDraftsWorld) => {
        const scope = [w.tenant, w.environment];
        await w.pool.query(
          'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
          [...scope, COMPANY, '2000-01-01'],
        );
        await w.pool.query(
          'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
          [...scope, COMPANY],
        );
        for (const [code, kind] of [
          ['1100', 'receivable'],
          ['1050', 'undeposited_funds'],
          ['4000', 'revenue'],
          ['4900', 'other_income'],
        ] as const)
          await w.pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
            [...scope, COMPANY, code, role(kind)],
          );
        /** The issue entry's lines: account code, side (D or C), cents. */
        const journal = async (noteId: string) =>
          (
            await w.pool.query<{ code: string; side: string; amount: string }>(
              `SELECT a.account_code AS code, l.side, l.amount::text AS amount
                 FROM platform.ledger_entries x
                 JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                 JOIN platform.ledger_accounts a
                   ON (a.tenant_id, a.environment_id, a.account_id) = (l.tenant_id, l.environment_id, l.account_id)
                WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                  AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                ORDER BY a.account_code, l.side`,
              [...scope, noteId],
            )
          ).rows.map((r) => [r.code, r.side, r.amount]);
        const businessToday = async () =>
          (
            await w.pool.query<{ day: string }>(
              'SELECT north_star_internal.business_day($1,$2,$3,now())::text AS day',
              [...scope, COMPANY],
            )
          ).rows[0]!.day;
        const summary = (
          lines: readonly {
            note: string;
            amount: string;
            role: string | null;
          }[],
        ) =>
          lines
            .map((l) => [l.amount, l.role])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

        await t.test(
          'both bindings draft onto one fee note; Issue posts each charge to its own account',
          async () => {
            // Agreed: ten days ago to three days ago, midnight to midnight.
            const hire = await w.service('Aspen');
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            const lines = await hire.lines();
            assert.deepEqual(
              lines.map((l) => l.amount).sort(),
              ['210.00', '25.00'],
              'the second binding’s charges must be drafted beside the first (a second binding silently dropped)',
            );
            assert.deepEqual(
              summary(lines),
              [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
              ],
              'each binding’s line must carry its own binding’s posting role (an invoice line posted to the wrong account)',
            );
            assert.equal(
              new Set(lines.map((l) => l.note)).size,
              1,
              'both bindings’ charges must share one fee note, never two invoices for one agreement',
            );
            // Re-run each binding: nothing new is drafted.
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            assert.deepEqual(
              summary(await hire.lines()),
              summary(lines),
              'Generate run again must not bill a period or fee twice',
            );
            const noteId = lines[0]!.note;
            await w.dateNote(noteId, await businessToday());
            assert.equal(await w.issue(noteId, '235.00'), 'succeeded');
            assert.deepEqual(
              await journal(noteId),
              [
                ['1100', 'D', '23500'],
                ['4000', 'C', '21000'],
                ['4900', 'C', '2500'],
              ],
              'each binding’s charge must post to the account its role names (an invoice line posted to the wrong account)',
            );
            // After the issue, both bindings again: still nothing new.
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            assert.deepEqual(
              summary(await hire.lines()),
              summary(lines),
              'an issued period or fee must never be drafted again',
            );
          },
        );

        await t.test(
          'the second binding first: the first binding’s charges join its draft',
          async () => {
            const hire = await w.service('Birch');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const lines = await hire.lines();
            assert.deepEqual(summary(lines), [
              ['210.00', role('revenue')],
              ['25.00', role('other_income')],
            ]);
            assert.equal(
              new Set(lines.map((l) => l.note)).size,
              1,
              'either binding first, the charges must share one fee note',
            );
          },
        );

        await t.test(
          'the agreement changed after drafting: both bindings re-draft onto the same note, never twice',
          async () => {
            const hire = await w.service('Elm');
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            const before = await hire.lines();
            // One agreed day less: six days, not seven.
            await w.updateAgreement(hire.hire.recordId, {
              [ENDS]: civil(-4, true),
            });
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            const after = await hire.lines();
            assert.deepEqual(
              summary(after),
              [
                ['180.00', role('revenue')],
                ['25.00', role('other_income')],
              ],
              'a re-drafted period or fee must replace its stale line, never bill twice',
            );
            assert.deepEqual(
              [...new Set(after.map((l) => l.note))],
              [before[0]!.note],
              'the re-drafted charges must still share one fee note',
            );
          },
        );

        await t.test(
          'a started day bills whole, as the plan states (never rounded down)',
          async () => {
            // Two days and eighteen hours, ending two and a quarter days on.
            const hire = await w.service('Cedar', undefined, {
              starts: -10,
              ends: -7.25,
            });
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const time = (await hire.lines()).filter(
              (l) => l.role === role('revenue'),
            );
            assert.deepEqual(
              time.map((l) => l.amount),
              ['90.00'],
              'a part-used third day bills whole under wholeStarted (a time quantity rounded the wrong way)',
            );
          },
        );

        await t.test(
          'a period not yet agreed bills nothing on either binding and says so; agreed, both bill once',
          async () => {
            const hire = await w.service('Dogwood', undefined, {
              starts: -3,
              ends: null,
              midnight: true,
            });
            const quote = await w.readQuote(hire.hire.recordId);
            t.diagnostic(
              `unagreed quote: ${JSON.stringify(quote).slice(0, 300)}`,
            );
            assert.equal(
              quote.status,
              'notDue',
              'a period with no agreed end must say it is not due',
            );
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            assert.deepEqual(
              await hire.lines(),
              [],
              'a period not yet agreed must bill nothing',
            );
            // Agreed: two days, start to end.
            await w.updateAgreement(hire.hire.recordId, {
              [ENDS]: civil(-1, true),
            });
            assert.equal(await w.generateFees(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const lines = await hire.lines();
            assert.deepEqual(
              summary(lines),
              [
                ['25.00', role('other_income')],
                ['60.00', role('revenue')],
              ],
              'an agreed period and its fee must bill once each, never twice',
            );
            assert.equal(
              new Set(lines.map((l) => l.note)).size,
              1,
              'agreed later, the charges must still share one fee note',
            );
          },
        );
      },
    );
  },
);

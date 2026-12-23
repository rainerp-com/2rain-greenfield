// postgres-suite: postgres-216 (estimate 230 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
} from '../helpers/owner-clicks-journey.js';
import {
  COMPILE_WAIT,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  clickRecordDesign,
  openBuilder,
  openDecisionsFromCustomize,
  pendingRow,
  waitUntilLive,
  type ClickedRecordDesign,
} from '../helpers/owner-clicks-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

const QUOTES: ClickedRecordDesign = {
  name: 'Quotes',
  title: 'Quotes: new record type and 6 more changes',
  header: { type: 'Party', name: 'Customer' },
  lines: 'Quoted lines',
  value: 'Quantity',
  valueType: 'Decimal (up to 20 whole digits and 9 decimal places)',
  columns: [['Price', 'Money in the record’s currency']],
  line: { type: 'Item', name: 'Product' },
  stock: 'Plan outgoing stock · Committed',
};

// APPROVAL-FORM-1 and -2. From a blank company, through the deployed staff
// ERP, identity and worker processes, the owner clicks a quote-like record
// live, then opens the approval form in Customize: a plain approval of "Open"
// is previewed, saved and sent for review, the staff worker prepares it, and
// the page opens again with that draft filled in. A role that may not approve
// is refused beside the approver. Going live and deciding a record is
// owner-clicks-approval-people's.
test('an owner clicks an approval of a move into a saved draft and sends it for review', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        const title = await clickRecordDesign(o, QUOTES);
        await openDecisionsFromCustomize(o, title);
        await approveOnDecisions(page, title, true);
        await waitUntilLive(o, title, 'Quotes');
        clock.mark('the record is live');

        const drafts = async () =>
          (
            await pool.query<{ channel: string; change: unknown }>(
              `SELECT channel, convert_from(payload,'UTF8')::jsonb AS change
                 FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2 AND patch_kind='requireApproval'`,
              [realm.tenantId, realm.environmentId],
            )
          ).rows;
        await openBuilder(o);
        await o.reveal('Approval of a move');
        const form = () => o.form('Preview approval');
        await o.fill('Move', 'Quotes: Open', form());
        await o.fill('Who approves', 'Anyone who may approve it', form());
        await o.press('Preview approval');
        assert.match(
          await o.text(),
          /Quotes "Open": now needs an approval, decided by anyone who may "Approve Open"/u,
        );
        assert.deepEqual(await drafts(), [], 'a preview saved a draft');
        await o.press('Save draft', COMPILE_WAIT);
        const saved = await o.text();
        assert.match(saved, /Draft saved for review/u);
        assert.match(
          saved,
          /Ask another person to review this change\. Quotes "Open": now needs an approval/u,
        );
        assert.deepEqual(
          await drafts(),
          [
            {
              channel: 'visualBuilder',
              change: {
                kind: 'requireApproval',
                entity: 'northstar.app:entity.custom_quotes',
                action: 'Open',
              },
            },
          ],
          'the saved draft is not the approval the page showed',
        );
        await o.press('Send for review');
        assert.match(await o.text(), /Sent for review/u);
        const APPROVAL_TITLE = 'Approval of Open: now needed';
        let line: string | undefined;
        for (const deadline = Date.now() + 180_000; ;) {
          line = await o.requestLine(APPROVAL_TITLE);
          if (/: Ready on Decisions/u.test(line ?? '')) break;
          assert.doesNotMatch(line ?? '', /Refused: /u);
          assert.ok(Date.now() < deadline, 'not prepared: ' + line);
          await page.waitForTimeout(1000);
        }
        await openDecisionsFromCustomize(o, APPROVAL_TITLE);
        await pendingRow(page, APPROVAL_TITLE);
        // Opened again, the form holds the saved draft.
        await openBuilder(o);
        assert.match(await o.text(), /Your saved approval draft is filled in/u);
        assert.equal(
          await form()
            .locator('select[name=previewApprovalMove] option:checked')
            .innerText(),
          'Quotes: Open',
        );
        o.assertClean('for the owner');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
        clock.mark('approval sent');

        // Unwatched: a refusal answers 422, which the browser reports.
        requests.splice(0);
        await o.fill('Who approves', 'Mechanic/Driver', form());
        await o.press('Preview approval');
        const refused = page.locator('[data-approval-refusal=approver]');
        assert.match(
          await refused.innerText(),
          /“Mechanic\/Driver” is named as the approver of “Quotes” but may not “Approve Open”/u,
        );
        assert.equal((await drafts()).length, 1);
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).slice(-12).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});

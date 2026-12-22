// postgres-suite: postgres-183 (estimate 230 s)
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

// APPROVAL-FORM-1. From a blank company, through the deployed staff ERP,
// identity and worker processes, the owner clicks a quote-like record live,
// then opens the approval form in Customize: a role that may not approve is
// refused beside the approver, a plain approval of "Open" is previewed and
// saved, and the page opens again with that draft filled in. It STOPS at the
// saved draft: staff review does not admit a change without storage other
// than a staff role, and the page says so in place of "Send for review" (the
// packet record). The approval never goes live here, and nobody decides one.
test('an owner clicks an approval of a move into a saved draft, and the page says it cannot be sent yet', async (t) => {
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
        assert.match(saved, /Draft saved/u);
        assert.match(
          saved,
          /an approval of a move cannot be sent for review from this page yet/u,
        );
        assert.ok(
          !(await page
            .getByRole('button', { name: 'Send for review' })
            .isVisible()),
          'the page offers a review the service refuses',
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
        clock.mark('approval saved');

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

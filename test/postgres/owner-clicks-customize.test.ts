// postgres-suite: postgres-303 (estimate 200 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DebtLedger } from '../helpers/from-blank-debts.js';
import { clickFirstLocation } from '../helpers/owner-clicks-journey.js';
import { COMPILE_WAIT, ownerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  openBuilder,
  openDecisionsFromCustomize,
  waitUntilLive,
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

// SIGNIN-PAGE-1. A blank company on the deployed processes, the ERP with
// STAFF_ERP_CUSTOMIZE=on. The owner reaches the page from Customize, saves a
// field and sends it for review by clicking; it is approved on Decisions and
// the staff worker makes it live. The page itself approves nothing.
test('an owner adds a field on the signed-in Customize page and it goes live only through Decisions', async () => {
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = ownerClicks(page, realm.erpOrigin, realm.identityOrigin);
        await o.watch();
        await clickFirstLocation(o);
        await openBuilder(o);
        await page.getByRole('link', { name: 'All your changes' }).click();
        await page
          .getByRole('heading', { name: 'Customize this application' })
          .waitFor();
        const names = async () =>
          (await page.getByRole('button').allInnerTexts()).join('|');
        assert.doesNotMatch(await names(), /Approve|Activate|Roll back/u);

        const form = page.locator('form[data-customize-form=addField]');
        await form
          .locator('select[name=entity]')
          .selectOption({ label: 'Location' });
        await form.locator('[name=field_1_label]').fill('Dock code');
        page.setDefaultTimeout(COMPILE_WAIT);
        await page.getByRole('button', { name: 'Draft fields' }).click();
        await page
          .getByRole('heading', { name: 'Review the change' })
          .waitFor();
        page.setDefaultTimeout(15_000);
        assert.doesNotMatch(await names(), /Approve|Activate|Roll back/u);
        const { rows } = await pool.query<{ author: string }>(
          `SELECT a.display_name AS author
             FROM platform.customization_patches p
             JOIN platform.staff_accounts a
               ON (a.tenant_id,a.environment_id,a.principal_id)
                 =(p.tenant_id,p.environment_id,p.authored_by)
            WHERE p.tenant_id=$1`,
          [realm.tenantId],
        );
        assert.deepEqual(rows, [{ author: 'Pilot owner' }]);
        await page.getByRole('button', { name: 'Send for review' }).click();
        await page.getByRole('heading', { name: 'Sent for review' }).waitFor();
        const line = page.locator('[data-review-request] strong').first();
        const title = (await line.innerText()).trim();

        await openBuilder(o);
        for (const deadline = Date.now() + 180_000; ;) {
          const state = (await o.requestLine(title)) ?? '';
          if (/: Ready on Decisions/u.test(state)) break;
          assert.doesNotMatch(state, /Refused: /u);
          assert.ok(Date.now() < deadline, 'not prepared: ' + state);
          await page.waitForTimeout(1000);
        }
        await openDecisionsFromCustomize(o, title);
        await approveOnDecisions(page, title, true);
        await waitUntilLive(o, title);
        await page.getByRole('link', { name: 'All your changes' }).click();
        await page.locator('[data-patch-state="live"]').waitFor();
      },
      {
        blank: true,
        drafts: true,
        deployed: true,
        debts: new DebtLedger(),
        customize: {},
      },
    );
  } finally {
    await worker?.stop();
  }
});

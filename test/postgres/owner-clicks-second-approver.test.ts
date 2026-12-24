// postgres-suite: postgres-261 (estimate 194 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  clickRecordDesign,
  openDecisionsFromAccount,
  openDecisionsFromCustomize,
  pendingRow,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

/** The owner presses Find receipt until the decision reads as recorded. */
async function untilRecorded(page: Page) {
  for (const deadline = Date.now() + 90_000; ;) {
    await page.getByRole('button', { name: 'Find receipt' }).click();
    const status = page.getByRole('status').filter({ hasText: /\S/u });
    const shown = (await status.first().textContent()) ?? '';
    if (shown.startsWith('Decision recorded')) return;
    assert.doesNotMatch(shown, /^Not applied/u, shown);
    assert.ok(Date.now() < deadline, 'the decision was not applied: ' + shown);
    await page.waitForTimeout(2000);
  }
}

// OWNER-JOURNEYS-5, the second-person path. A company where the owner is
// not alone: through the deployed staff ERP, identity and worker processes
// the owner clicks the first warehouse, invites a second person on Staff
// (who enrols and signs in on their own passkey in their own browser), and
// names them second approver on Decisions by picking the row that shows
// their name. The owner then clicks a design and sends it; Decisions no
// longer offers the owner their own change, and the second person finds it
// by the words its row shows, reviews it and confirms with their passkey;
// the owner sees it live in the sidebar. Both pages' request logs together
// match the ERP listener's one for one.
test('with a second approver chosen by name, the owner’s design is approved by that person', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = true;
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        const identity = realm.identityOrigin;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(page, realm.erpOrigin, identity));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);

        // The owner invites a second person on Staff; that person enrols
        // with the link the owner hands over and signs in, in their browser.
        await page.goto(identity + '/staff');
        await page.getByLabel('Staff name', { exact: true }).fill('Sam Second');
        await page
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await page.getByRole('button', { name: 'Invite staff member' }).click();
        const link = await page.getByLabel('Enrollment link').inputValue();
        const token = link.split('#invite=')[1];
        assert.ok(token, 'the Staff page handed over no enrolment link');
        // The owner's stretch so far; the second person's sign-in is not
        // watched (as the owner's is not), their page from then on is.
        o.assertClean('for the owner before the invitation was used');
        assertBrowserOnly(requests.splice(0), o.takeRequests());
        recording = false;
        const context = await browser.newContext();
        const second = await context.newPage();
        second.setDefaultTimeout(15000);
        const theirs = ownerClicks(second, realm.erpOrigin, identity);
        await passkeyDevice(context, second);
        await enroll(second, f, token);
        await signIn(second, f);
        requests.splice(0);
        recording = true;
        await theirs.watch();
        clock.mark('sign-in, warehouse and invitation');

        // The owner names them second approver, picked by their name.
        await page.goto(identity + '/decisions');
        await page
          .getByRole('button', { name: 'Find pending decisions' })
          .click();
        const people = page
          .getByRole('button')
          .filter({ hasText: /^approver · / });
        await people.first().waitFor();
        const named = people.filter({ hasText: 'Sam Second' });
        assert.equal(
          await named.count(),
          1,
          'expected one row naming Sam Second: ' +
            JSON.stringify(await people.allInnerTexts()),
        );
        await named.click();
        await page.getByRole('button', { name: 'Review terms' }).click();
        await page
          .getByRole('button', { name: 'Confirm with passkey', exact: true })
          .click();
        await page.getByText(/Confirmed\. Decision reference /u).waitFor();
        await untilRecorded(page);
        clock.mark('second approver named');

        // The owner's design now waits for the second approver.
        const [design] = SUPPLY_DESIGNS;
        assert.ok(design?.kind === 'record');
        const title = await clickRecordDesign(o, design);
        // Once the second approver sees it pending (from their account menu,
        // no address typed), by the same words as the owner's request line,
        // the owner does not: they follow their line's link to Decisions.
        await openDecisionsFromAccount(second);
        await pendingRow(second, title);
        await openDecisionsFromCustomize(
          o,
          title,
          'Ready for a reviewer on Decisions',
        );
        await page
          .getByRole('button', { name: 'Find pending decisions' })
          .click();
        // The list has loaded: some row, or the sentence that there is none.
        await page
          .getByRole('button')
          .filter({ hasText: /^[a-z]+ · / })
          .or(page.getByText('No decisions available.'))
          .first()
          .waitFor();
        assert.equal(
          await page
            .getByRole('button')
            .filter({ hasText: /^customize · / })
            .count(),
          0,
          'the owner was offered their own change beside a second approver',
        );
        await approveOnDecisions(second, title, false);
        await waitUntilLive(o, title, design.entry, false);
        clock.mark('design approved by the second person and live');

        // Read only: the approval is the second person's, not an own one.
        const { rows } = await pool.query<{ name: string; own: unknown }>(
          `SELECT u.display_name AS name, a.staff_own_approval AS own
             FROM platform.release_approvals a
             JOIN platform.staff_accounts u
               ON (u.tenant_id,u.environment_id,u.principal_id)
                = (a.tenant_id,a.environment_id,a.approving_human_id::uuid)
            WHERE a.tenant_id=$1 AND a.environment_id=$2`,
          [realm.tenantId, realm.environmentId],
        );
        assert.deepEqual(rows, [{ name: 'Sam Second', own: null }]);
        o.assertClean('for the owner');
        theirs.assertClean('for the second approver');
        assertBrowserOnly(
          requests,
          [...o.takeRequests(), ...theirs.takeRequests()],
          [...o.aborted(), ...theirs.aborted()],
        );
        o.stop();
        theirs.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  // BATCH-250B (review R5): the slowest page loads, for the record.
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});

// postgres-suite: postgres-179 (estimate 300 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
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
  openBuilder,
  openDecisionsFromCustomize,
  saveAndSend,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

/** The queues drawn at the top of the sidebar, by the words a person reads. */
const queues = async (page: Page) =>
  (
    await page
      .getByRole('navigation', { name: 'Work queues' })
      .locator('a > span:nth-child(2)')
      .allInnerTexts()
  ).map((words) => words.trim());

// MENU-VISIBILITY-1. From a blank company, by clicks only through the
// deployed staff ERP, identity and worker processes: the owner opens Menu on
// Customize, ticks Sales orders, reads what leaves the menu, sends it, reads
// it on Decisions and approves. The list and its Today queue are gone from
// the sidebar; its address still opens it for the owner and still refuses a
// person with no role, with the same answers as before. The owner shows it
// again the same way and both return. The storage the company holds is
// untouched by all of it.
test('the owner hides a list from the menu by clicks, still opens it by its address, and shows it again', async (t) => {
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
        clock.mark('sign-in and warehouse');
        const generations = async () =>
          (
            await pool.query<{ n: number }>(
              'SELECT count(*)::int AS n FROM north_star_internal.module_storage_generations',
            )
          ).rows[0]!.n;
        const generationsBefore = await generations();

        // Before: the list is in the menu, its queue on Today; the owner
        // keeps its address. A person with no role is refused it.
        await o.home();
        assert.equal(await o.heading(), 'Today');
        const before = await queues(page);
        assert.ok(before.includes('To ship'), before.join());
        await o.sidebar('Sales orders');
        assert.equal(await o.heading(), 'Sales orders');
        const kept = new URL(page.url());
        const address = kept.pathname + kept.search;
        const outsider = async () => {
          recording = false;
          const principal = randomUUID();
          await pool.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
               VALUES ($1,$2,$3,$4,'No role yet','attended handoff','active')`,
            [realm.tenantId, realm.environmentId, principal, randomBytes(32)],
          );
          const answer = await transport(
            f,
            await sessionFor(f, principal),
          )(address);
          await pool.query(
            `UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1`,
            [principal],
          );
          recording = true;
          return {
            status: answer.status,
            list: answer.html.includes('sales_order_list"'),
          };
        };
        const refusedBefore = await outsider();
        assert.notEqual(refusedBefore.status, 200);

        /** One menu change, from the form to live. */
        const publish = async (label: string, title: string, says: RegExp) => {
          await openBuilder(o);
          await o.reveal('Menu');
          assert.match(await o.text(), /It does not restrict access/u);
          await o.tick(label, o.form('Preview menu'));
          await o.press('Preview menu');
          const shown = await o.text();
          await saveAndSend(o, 'Menu', title, new RegExp(`^${title}$`, 'u'));
          await openDecisionsFromCustomize(o, title);
          await page
            .getByRole('button', { name: 'Find pending decisions' })
            .click();
          await page
            .getByRole('button')
            .filter({ hasText: 'customize · ' + title })
            .click();
          await page.getByRole('button', { name: 'Review terms' }).click();
          await page.locator('#terms').getByText(says).first().waitFor();
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, null);
          return shown;
        };

        const hidden = await publish(
          'Sales orders (Sales)',
          'Menu: 1 list hidden',
          /Hides “Sales orders” from the menu for everyone, in every company/u,
        );
        assert.match(
          hidden,
          /Leaves the menu: Sales orders: 0 records\. Queues that go with it: To ship \(Today\), Pick and ship \(Warehouse\)/u,
        );
        assert.match(hidden, /other companies are not counted/u);
        assert.equal(await o.heading(), 'Today');
        assert.equal(
          await o.hasSidebarEntry('Sales orders'),
          false,
          'the hidden list is still in the menu',
        );
        assert.deepEqual(
          await queues(page),
          before.filter((name) => name !== 'To ship'),
          'a queue on the hidden list is drawn',
        );
        assert.ok(await o.hasSidebarEntry('Invoices'));
        // Placement only: the kept address opens it, for whom it did before.
        await o.bookmark(address);
        assert.equal(
          await o.heading(),
          'Sales orders',
          'a hidden list no longer opens by its address',
        );
        assert.deepEqual(
          await outsider(),
          refusedBefore,
          'hiding a list changed who may open it',
        );
        clock.mark('hidden and live');

        await publish(
          'Sales orders (Sales)',
          'Menu: 1 list shown again',
          /Shows “Sales orders” in the menu again for everyone, in every company/u,
        );
        assert.ok(
          await o.hasSidebarEntry('Sales orders'),
          'the list shown again is not in the menu',
        );
        assert.deepEqual(await queues(page), before);
        clock.mark('shown again and live');

        // Nothing but the two approved menu changes was published.
        const { rows } = await pool.query<{ patch_kind: string }>(
          `SELECT patch_kind FROM platform.customization_patches
            WHERE tenant_id=$1 AND environment_id=$2`,
          [realm.tenantId, realm.environmentId],
        );
        assert.deepEqual(
          rows.map((row) => row.patch_kind),
          ['saveMenuVisibility', 'saveMenuVisibility'],
        );
        assert.equal(
          await generations(),
          generationsBefore,
          'a menu change staged storage',
        );
        const approvals = await pool.query<{ own: string | null }>(
          `SELECT staff_own_approval->>'reason' AS own FROM platform.release_approvals
            WHERE tenant_id=$1 AND environment_id=$2`,
          [realm.tenantId, realm.environmentId],
        );
        assert.deepEqual(approvals.rows, [
          { own: 'sole-owner' },
          { own: 'sole-owner' },
        ]);

        // Known limit (record): once any change has been published, showing a
        // list again right after hiding it gives exactly the application of
        // the version before, which cannot be published a second time yet
        // (`ensurePersistedRelease`). The page says so and what works, and
        // nothing is saved. When that is lifted, this ends in a live change.
        await publish(
          'Invoices (Sales)',
          'Menu: 1 list hidden',
          /Hides “Invoices” from the menu for everyone/u,
        );
        clock.mark('second list hidden and live');
        await openBuilder(o);
        await o.reveal('Menu');
        await o.tick('Invoices (Sales)', o.form('Preview menu'));
        await o.press('Preview menu');
        o.assertClean('for the owner');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
        await page.getByRole('button', { name: 'Save draft' }).click();
        await page.getByRole('heading', { name: 'Not saved' }).waitFor({
          timeout: 60_000,
        });
        assert.match(
          await page.locator('main').innerText(),
          /an earlier version cannot be published again yet/u,
        );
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
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});

// postgres-suite: postgres-70 (estimate 614 s)
/**
 * ROLE-CHOICES-1, by clicking, from a blank company in the deployed processes:
 * the boxes on a role are closed and say so; opened by the installer, the owner
 * ticks one, reads what it opens, approves it and is told whom to give it to.
 * Nothing changes until then. The person then reads a customer whole and never
 * the cost of an item. The box taken off is gone at the person's next click.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import {
  clickFirstLocation,
  clickProductAndParties,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  clickRecordDesign,
  clickRoleDesign,
  openBuilder,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import {
  giveRole,
  inviteStaff,
  JOB_PLAIN,
} from '../helpers/owner-clicks-repair.js';
import {
  boxesOpenedByName,
  everythingSent,
} from '../helpers/role-choices-journey.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

const LIMIT = '4321';
const COST = '87.65';
const ROLE = {
  name: 'Counter clerk',
  permissions: ['Jobs read', 'Work lines read', 'legal_entity read'],
};
const NOT_SHOWN = /not shown to you/u;

test('a clerk sees customers whole only while the owner’s box is ticked and given', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  let clicks: OwnerClicks | undefined;
  let theirs: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        await o.watch();
        await clickFirstLocation(o);
        const goLive = async (title: string, entry?: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
        };
        // Goods come in at a cost first; only then can a job take them at one.
        for (const design of SUPPLY_DESIGNS) {
          assert.ok(design.kind === 'record');
          await goLive(await clickRecordDesign(o, design), design.entry);
        }
        await goLive(await clickRecordDesign(o, JOB_PLAIN), 'Jobs');
        await goLive(await clickRoleDesign(o, ROLE));
        clock.mark('job and role');

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const company = o.record();
        await clickProductAndParties(o, [['C-01', 'Customer A']]);
        await o.fill('Credit limit', LIMIT);
        await o.press('Save');
        await o.sidebar('Items');
        await o.open('PART-AX19');
        const item = o.address();
        await o.press('Edit');
        await o.fill('Standard cost (CAD)', COST);
        await o.press('Save');
        await o.sidebar('Customers and suppliers');
        await o.open('Customer A');
        const customer = o.address();
        assert.match(await o.text(), /4,?321/u, 'the owner set no limit');

        const { token, staffId } = await inviteStaff(page, f, 'Terry Tech');
        const context = await (await secondComputer(f)).newContext();
        const second = await context.newPage();
        second.setDefaultTimeout(15000);
        await passkeyDevice(context, second);
        await enroll(second, f, token);
        await signIn(second, f);
        const assign = () =>
          giveRole(page, f, {
            staffId,
            person: 'Terry Tech',
            company,
            role: ROLE.name,
          });
        await assign();
        const w = (theirs = ownerClicks(
          second,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        clock.mark('clerk at work');

        const sent = everythingSent(second);
        const closed = async (when: string) => {
          for (const address of [customer, item]) {
            await w.visit(address);
            const text = await w.text();
            assert.doesNotMatch(text, /Customer A|Seal kit/u, when);
          }
        };
        await closed('without a box');

        await boxesOpenedByName({ f, o });
        const boxes = {
          ...ROLE,
          ticks: ['customers', 'items'] as const,
          says: [
            /Sees every customer and supplier \(contact\) of the business.*credit limit and credit hold/u,
            /Sees every item, which all companies share.*Never the standard cost/u,
          ],
          changes:
            /Added to the current role: Sees customers and suppliers \(contacts\), the whole record\..*Nobody gains an added permission until an owner assigns this version\./u,
        };
        await goLive(await clickRoleDesign(o, boxes));
        await closed('the version is live but not given');
        // The page names who is waiting, and leads to the press.
        await o.home();
        await openBuilder(o);
        assert.match(
          await o.text(),
          /The role Counter clerk has a newer version that allows more\..*Terry Tech\. Give the role on Decisions/u,
        );
        await o.press('Give the role on Decisions');
        await o.home();
        await assign();
        clock.mark('boxes given');

        // The page that lies open keeps its menu; the next one has the lists.
        await w.home();
        await w.sidebar('Customers and suppliers');
        await w.open('Customer A');
        assert.match(await w.text(), /4,?321/u, 'the customer is not whole');
        await w.sidebar('Items');
        await w.open('PART-AX19');
        assert.match(await w.text(), /Seal kit/u);
        assert.match(await w.text(), NOT_SHOWN);
        for (const html of sent)
          assert.doesNotMatch(html, /87\.65/u, 'a cost was sent');
        o.assertClean('for the owner');
        w.assertClean('for the clerk');
        clock.mark('read whole');

        await o.home();
        await goLive(
          await clickRoleDesign(o, {
            ...ROLE,
            ticks: ['items'],
            changes:
              /Removed from the current role: Sees customers and suppliers \(contacts\), the whole record\..*1 person who holds this role loses:/u,
          }),
        );
        await w.visit(customer);
        assert.doesNotMatch(await w.text(), /Customer A|4,?321/u);
        await w.visit(item);
        assert.match(await w.text(), /Seal kit/u, 'the other box is gone too');
        clock.mark('box taken off');
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        clientAddresses: true,
        debts,
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nlast steps, owner:\n' +
        (clicks?.trace() ?? []).slice(-12).join('\n') +
        '\nlast steps, clerk:\n' +
        (theirs?.trace() ?? []).slice(-12).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});

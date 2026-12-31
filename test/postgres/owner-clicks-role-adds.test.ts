// postgres-suite: postgres-904 (estimate 560 s)
/**
 * ROLE-SHARED-2, by clicking, in the deployed processes and the real sign-in:
 * the owner lets a counter clerk add customers, on the form as the company
 * arranged it, once that box is opened by its own name. The clerk adds Ruben
 * Oak, makes them a customer, gives them an address and chooses them on a job;
 * sees nothing of the owner's Tasks, and reads first that a name is there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ROLE_CHOICE_LABELS } from '../../packages/customization/src/index.js';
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
import {
  giveRole,
  inviteStaff,
  JOB_PLAIN,
} from '../helpers/owner-clicks-repair.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import { boxesOpenedByName } from '../helpers/role-choices-journey.js';
import { setStaffPart } from '../helpers/staff-parts.js';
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

const ROLE = {
  name: 'Counter clerk',
  permissions: [
    'Jobs read',
    'Jobs create',
    'Work lines read',
    'Work lines create',
    'legal_entity read',
  ],
};

test('a clerk adds a customer with the company’s own form, once the owner ticked it', async (t) => {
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
        clock.mark('job and role');

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const company = o.record();
        await clickProductAndParties(o, [['C-01', 'Customer A']]);

        // Every box but this one is opened by the ticks' own name.
        await boxesOpenedByName({ f, o });
        await openBuilder(o);
        await o.reveal('Staff role');
        assert.ok(!(await o.text()).includes(ROLE_CHOICE_LABELS.addParties));
        await setStaffPart(f, 'open-kinds', 'rolePartiesAdd');
        await o.home();
        await goLive(
          await clickRoleDesign(o, {
            ...ROLE,
            ticks: ['customers', 'items', 'locations', 'addParties'],
            says: [
              /Adds a customer or supplier \(contact\) for the company where the person holds the role/u,
              /Never the credit limit, the hold/u,
            ],
          }),
        );
        clock.mark('role');

        const { token, staffId } = await inviteStaff(page, f, 'Casey Counter');
        const context = await (await secondComputer(f)).newContext();
        const second = await context.newPage();
        second.setDefaultTimeout(15000);
        await passkeyDevice(context, second);
        await enroll(second, f, token);
        await signIn(second, f);
        await giveRole(page, f, {
          staffId,
          person: 'Casey Counter',
          company,
          role: ROLE.name,
        });
        const w = (theirs = ownerClicks(
          second,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        await w.watch();
        clock.mark('clerk at work');

        await w.home();
        await w.sidebar('Customers and suppliers');
        await w.press('New');
        const form = await w.text();
        assert.match(form, /For /u);
        assert.doesNotMatch(form, /Credit limit|Payment terms|Tax code/iu);
        await w.fill('Number', 'C-77');
        await w.fill('Name', 'Ruben Oak');
        await w.press('Save');
        const added = await w.text();
        assert.match(added, /Ruben Oak/u);
        for (const task of [
          'Set credit limit',
          'Put on credit hold',
          'Release credit hold',
          'Set default salesperson',
          'Set default tax code',
        ])
          assert.ok(!added.includes(task), task);
        await w.taskWindow('Add role', { Role: 'Customer' });
        await w.taskWindow('Add ship-to address', {
          'Address label': 'Yard',
          'Street address': '4 Mill Road',
          City: 'Calder',
          'Postal code': 'A1A 1A1',
          Country: 'Canada',
        });
        assert.match(await w.text(), /4 Mill Road/u);
        clock.mark('added');

        await w.sidebar('Jobs');
        await w.press('New');
        await w.fill('Name', 'Job 1');
        await w.fill('Currency', 'CAD');
        await w.choose('Location', 'North', 'North depot');
        await w.choose('Customer', 'Ruben', 'Ruben Oak');
        await w.fill('Line 1 description', 'Seals');
        await w.fill('Line 1 quantity', '1');
        await w.fill('Line 1 charge', '10');
        await w.choose('Line 1 product', 'Seal', 'Seal kit');
        await w.press('Save draft');
        assert.equal(await w.heading(), 'Job 1');
        assert.match(await w.text(), /Ruben Oak/u);

        // The same name once more: read first, then saved all the same.
        await w.sidebar('Customers and suppliers');
        await w.press('New');
        await w.fill('Number', 'C-78');
        await w.fill('Name', 'RUBEN  OAK Inc.');
        await w.refused(() => w.press('Save'));
        assert.match(await w.text(), /Ruben Oak \(C-77\)/u);
        await w.press('Save');
        assert.match(await w.text(), /RUBEN {1,2}OAK Inc\./u);
        w.assertClean('for the clerk');
        clock.mark('used');

        // Hers alone is corrected; the box taken off is gone at the next click.
        await w.sidebar('Customers and suppliers');
        await w.open('Ruben Oak');
        await w.press('Edit');
        await w.fill('Name', 'Ruben Oakes');
        await w.press('Save');
        assert.match(await w.text(), /Ruben Oakes/u);
        await o.home();
        await goLive(
          await clickRoleDesign(o, {
            ...ROLE,
            ticks: ['customers', 'items', 'locations'],
            changes: /May add customers and suppliers/u,
          }),
        );
        await w.sidebar('Customers and suppliers');
        assert.ok(!(await w.buttons()).includes('New'));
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

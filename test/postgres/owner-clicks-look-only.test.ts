// postgres-suite: postgres-904 (estimate 260 s)
/**
 * LOOK-ONLY-1, by clicking, in the deployed processes: the owner of a new company
 * finds the role "Looks at the books" ready on Customize, reads what it opens,
 * takes one box off, has it approved and gives it. Until the owner's yes to them
 * its new boxes are left out, and the form says which. The person then opens the
 * page of the company with its statements and finds nothing to press.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ROLE_CHOICE_LABELS } from '../../packages/customization/src/index.js';
import { sends } from '../helpers/look-only-walk.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import { clickFirstLocation } from '../helpers/owner-clicks-journey.js';
import {
  approveOnDecisions,
  openBuilder,
  openDecisionsFromCustomize,
  saveAndSend,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { giveRole, inviteStaff } from '../helpers/owner-clicks-repair.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

const ROLE = 'Looks at the books';
const FILL = `Fill in “${ROLE}”`;

test('the owner gives a login that looks at the books', async (t) => {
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
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const company = o.record();
        const companyPage = o.address();
        const ready = async () => {
          await openBuilder(o);
          await o.reveal('Staff role');
          return o.text();
        };
        const closed = await ready();
        assert.match(closed, /Reads every entry, paper, list and statement/u);
        assert.match(
          closed,
          /These boxes are not open here yet, so it comes without them: [^.]*“Reads the bank lists, and matches nothing”/u,
        );
        for (const part of [
          'roleChoices',
          'roleBankRead',
          'roleCompanyPage',
          'roleMonthClose',
        ] as const)
          await setStaffPart(f, 'open-kinds', part);
        assert.match(closed, /Fill in “Keeps the books”/u);
        const open = await ready();
        assert.doesNotMatch(open, /so it comes without them/u);
        assert.match(open, /Named by it, so it can be opened too/u);
        clock.mark('found');

        await o.press(FILL);
        const filled = await o.text();
        assert.match(filled, /Read posted books/u);
        assert.match(
          filled,
          /It matches, books, completes, reopens and discards nothing/u,
        );
        assert.match(filled, /Nobody holds it until an owner assigns it\./u);
        // It is the company's from here on: one box comes off.
        await o
          .form('Preview role')
          .locator('label')
          .filter({ hasText: ROLE_CHOICE_LABELS.reportFigures })
          .locator('input')
          .uncheck();
        await o.press('Preview role');
        assert.doesNotMatch(
          await o.text(),
          /Access change: Reads figures in reports/u,
        );
        const title = 'Staff role ' + ROLE;
        await saveAndSend(o, ROLE, title, new RegExp(`^${title}$`, 'u'));
        await openDecisionsFromCustomize(o, title);
        await approveOnDecisions(page, title, true);
        await waitUntilLive(o, title);
        // Offered again, because it would bring that box back.
        assert.match(await ready(), new RegExp(FILL, 'u'));
        clock.mark('live');

        const { token, staffId } = await inviteStaff(page, f, 'Bea Books');
        const context = await (await secondComputer(f)).newContext();
        const second = await context.newPage();
        second.setDefaultTimeout(15000);
        await passkeyDevice(context, second);
        await enroll(second, f, token);
        await signIn(second, f);
        await giveRole(page, f, {
          staffId,
          person: 'Bea Books',
          company,
          role: ROLE,
        });
        const w = (theirs = ownerClicks(
          second,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        await w.home();
        await w.visit(companyPage);
        const text = await w.text();
        assert.match(text, /DEFAULT/u);
        assert.match(text, /Trial balance/u);
        assert.doesNotMatch(text, /Put account|Close books|Match statement/u);
        assert.deepEqual(sends(await second.content()), []);
        await w.sidebar('Books');
        assert.doesNotMatch(await w.text(), /Access denied/u);
        assert.deepEqual(sends(await second.content()), []);
        o.assertClean('for the owner');
        w.assertClean('for the reader');
        clock.mark('read');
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
        '\nlast steps, reader:\n' +
        (theirs?.trace() ?? []).slice(-12).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});

// postgres-suite: postgres-300 (estimate 362 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CALENDAR_MONTH_WORDS,
  CALENDAR_PRICE_WORDS,
  PRICING_WINDOW_WORDS,
} from '../../packages/customization/src/pricing-window-words.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import { clickFirstLocation } from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  BOOKED_RECORD_DESIGN,
  DAILY_RULE_DESIGN,
} from '../helpers/owner-clicks-rental-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// FORM-GAPS-1, clicked by the owner alone through the deployed staff ERP: a
// price per month, billed by calendar month, picked by its visible words on the
// price form, read in the preview, approved and live. What it then bills is in
// calendar-month-bills.test.ts. Machines and orders are a test case only
// (rule 17). PRICE-DAYS-1: such a price goes by the days of the calendar month;
// the preview and the approver say both amounts of the example.
const READ = [
  CALENDAR_MONTH_WORDS.cut,
  PRICING_WINDOW_WORDS.calendarMonth,
  CALENDAR_PRICE_WORDS.example,
  CALENDAR_PRICE_WORDS.remade,
];
const MONTHLY = {
  ...DAILY_RULE_DESIGN,
  fields: [
    ...DAILY_RULE_DESIGN.fields.map(([label, value]): [string, string] =>
      label === 'Price rule name'
        ? [label, 'Rent']
        : label === 'The price is'
          ? [label, 'per month']
          : [label, value],
    ),
    ['When it is billed', 'Every calendar month, on its first day'],
  ] as const,
  says: [
    'Rent charges one CAD price per month on each of the Rental orders.',
    'When it is billed: every calendar month, on its first day.',
    ...READ,
  ],
};

test('FORM-GAPS-1: an owner makes a rule billed by calendar month by clicking', async (t) => {
  const clock = phaseClock();
  let clicks: OwnerClicks | undefined;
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
        const designs = [BOOKED_RECORD_DESIGN, MONTHLY];
        for (const design of designs) {
          const title = await clickFormDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          // Whoever approves reads how a calendar month is billed.
          await approveOnDecisions(
            page,
            title,
            true,
            design === MONTHLY
              ? READ.map(
                  (sentence) =>
                    new RegExp(
                      sentence.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'),
                      'u',
                    ),
                )
              : [],
          );
          await waitUntilLive(o, title, design.entry);
          clock.mark(design.name);
        }
        await assertOwnApprovals(f.pool, realm, designs.length);
        const { rows } = await f.pool.query<{ found: number }>(
          `SELECT count(*)::int AS found FROM platform.customization_patches
            WHERE convert_from(payload, 'UTF8') LIKE '%"pricingWindow":"calendarMonth"%'`,
        );
        assert.equal(rows[0]!.found, 1);
        o.assertClean('during the design');
        o.stop();
      },
      { drafts: true, blank: true, deployed: true },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
    t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
});

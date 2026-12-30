// postgres-suite: postgres-544 (estimate 248 s)
/**
 * NARROW-SCREENS-1: a person standing up does their work on a phone and on a
 * small tablet -- Today, the menu, lists, a new record with lines, receiving,
 * clocking in and out, taking parts, handing over, returning -- and at every
 * step nothing is cut off or covered, the page does not scroll sideways, every
 * target is 44px, and every field has a name, 16px text and its keyboard.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  NARROW_DEVICES,
  narrowObserver,
} from '../../apps/web/test/browser/measure-narrow.js';
import { walkNarrowScreens } from '../helpers/narrow-screens-walk.js';
import { withNarrowScreensWorld } from '../helpers/narrow-screens-world.js';

test(
  'the pages people use standing up work on a phone and a small tablet',
  { timeout: 400_000 },
  async () => {
    await withNarrowScreensWorld(NARROW_DEVICES.length, async (w) => {
      const browser = await chromium.launch({ channel: 'chrome' });
      const findings: string[] = [];
      let steps = 0;
      try {
        for (const [walk, device] of NARROW_DEVICES.entries()) {
          const context = await browser.newContext(device);
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(30_000);
          const observe = narrowObserver(page, findings);
          await walkNarrowScreens(page, w, walk, async (name) => {
            steps += 1;
            await observe(name);
          });
          await context.close();
        }
      } finally {
        await browser.close();
      }
      assert.deepEqual(findings, []);
      // The walk went to its end at both widths, not past an early return.
      assert.ok(steps >= 33 * NARROW_DEVICES.length, `only ${String(steps)}`);
    });
  },
);

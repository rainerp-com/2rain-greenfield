import assert from 'node:assert/strict';
import type { Locator, Page } from '@playwright/test';

import {
  openBuilder,
  saveAndSend,
  type ClickedRecordDesign,
} from './owner-clicks-designs.js';
import { AGREEMENT, VISIT_DESIGN } from './owner-clicks-contract.js';
import {
  RENTAL_DESIGNS,
  TIME_RATES_DESIGN,
  type RentalDesign,
} from './owner-clicks-rental-designs.js';
import { SUPPLY_DESIGNS } from './owner-clicks-purchase-designs.js';
import { JOB_DESIGN } from './owner-clicks-repair.js';
import { COMPILE_WAIT, type OwnerClicks } from './owner-clicks.js';

/**
 * WHOLE-SHOPS-1. Two whole businesses, each set up by its owner on Customize
 * from a blank company: a hire business that repairs its own machines, and an
 * appliance repair shop, for which nothing was ever built. Every value is a
 * word the owner types or an option picked by its visible text. The names are
 * test cases only (rule 17).
 */
type FormDesign = Extract<RentalDesign, { kind: 'form' }>;

/** What a person's hands did, counted at the browser and not in the helpers. */
export interface HandCount {
  clicks: number;
  /** Fields typed into and options picked from a list. */
  entries: number;
}

/**
 * Counts every click, tick, typed field and picked option the test's browser
 * pages are given, whichever helper gives them. Passkey prompts are answered
 * by a virtual device and are not counted.
 */
export function countHands(page: Page) {
  const total: HandCount = { clicks: 0, entries: 0 };
  const proto = Object.getPrototypeOf(page.locator('html')) as Record<
    string,
    (...given: unknown[]) => Promise<unknown>
  >;
  const kept: [string, (...given: unknown[]) => Promise<unknown>][] = [];
  for (const [name, what] of [
    ['click', 'clicks'],
    ['check', 'clicks'],
    ['fill', 'entries'],
    ['selectOption', 'entries'],
  ] as const) {
    const real = proto[name]!;
    kept.push([name, real]);
    proto[name] = function (this: Locator, ...given) {
      total[what]++;
      return real.apply(this, given);
    };
  }
  return {
    total,
    stop() {
      for (const [name, real] of kept) proto[name] = real;
    },
  };
}

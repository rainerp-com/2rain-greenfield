import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import type { OwnerClicks } from './owner-clicks.js';
import {
  approveOnDecisions,
  openBuilder,
  openDecisionsFromCustomize,
  saveAndSend,
  waitUntilLive,
} from './owner-clicks-designs.js';

/** STARTER-INSTALL-1: the starter's steps as the owner reads and clicks them. */
export interface ClickedStarterStep {
  readonly name: string;
  /** Its request line's and Decisions row's words. */
  readonly title: string;
  /** What the owner types over the names the starter offers. */
  readonly rename?: Readonly<Record<string, string>>;
}

export const STARTER_STEPS: readonly ClickedStarterStep[] = [
  {
    name: 'Purchase orders',
    title: 'Purchase orders: new record type and 6 more changes',
  },
  {
    name: 'Goods receipts',
    title: 'Goods receipts: new record type and 9 more changes',
  },
  {
    name: 'Supplier bills',
    title: 'Supplier bills: new record type and 8 more changes',
  },
  {
    name: 'Supplier payments',
    title:
      'Supplier payments and Supplier payment uses: new record types and 7 more changes',
  },
  {
    name: 'Sales orders',
    title:
      'Sales orders and Customer invoices: new record types and 13 more changes',
  },
  {
    // The last step under the owner's own names.
    name: 'Money received',
    title:
      'Money received and Customer payment uses: new record types and 7 more changes',
    rename: { 'Record type name': 'Money received', 'Number prefix': 'MR' },
  },
];

/** The panel's steps as shown: each name with its state. */
export async function starterStates(page: Page) {
  const steps = await page
    .locator('main [data-starter-step]')
    .evaluateAll((lines) =>
      lines.map((line) => [
        line.querySelector('strong')?.textContent ?? '',
        line.getAttribute('data-starter-state') ?? '',
      ]),
    );
  return steps;
}

/** One step: previewed as offered (or renamed), saved, sent, approved, live. */
export async function installStarterStep(
  o: OwnerClicks,
  page: Page,
  step: ClickedStarterStep,
  onSent?: () => Promise<void>,
) {
  await openBuilder(o);
  const form = () => o.form('Preview step');
  for (const [label, value] of Object.entries(step.rename ?? {}))
    await o.fill(label, value, form());
  await o.press('Preview step');
  await saveAndSend(o, step.name, step.title);
  await onSent?.();
  await openDecisionsFromCustomize(o, step.title);
  await approveOnDecisions(page, step.title, true);
  await waitUntilLive(o, step.title, step.name);
}

/** The step's own list in the menu, beside a built-in one of that name. */
export const ownList = (o: OwnerClicks, name: string) =>
  o.sidebar(name, 'custom_' + name.toLowerCase().replaceAll(' ', '_'));

export function assertStates(
  shown: readonly (readonly string[])[],
  live: number,
  next: string,
) {
  assert.deepEqual(
    shown.map(([, state]) => state).slice(0, live + 1),
    [...Array.from({ length: live }, () => 'live'), next],
    'the panel shows ' + JSON.stringify(shown),
  );
}

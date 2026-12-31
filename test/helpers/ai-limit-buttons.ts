/**
 * AI-BASE-1: the two buttons for the limits of the AI, put on the page of a
 * company as Customize does it.
 */
import assert from 'node:assert/strict';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { NO_OTHER_CURRENCIES } from './books-design.js';
import { ADD_LIMIT, COMPANY_PAGE, LIFT_LIMIT } from './not-an-owner.js';
import { rentalApplication } from './line-totals-fixture.js';
import { booksAuthored, type Json } from './monthly-books-designs.js';
import { barrelOrders } from './barrel-orders.js';

export function aiLimitButtons(authored: unknown) {
  const offered = allPopupOptions(authored as LayoutDefinition).filter(
    // Two other acts are an owner's alone: BULK-1's (`bulk-stop-button.ts`) and
    // CALENDAR-SET-1's (`calendar-set-button`).
    ({ engine }) =>
      engine?.button.ownerOnly &&
      !['stopBulkJob', 'setCalendar'].includes(engine.kind),
  );
  assert.deepEqual(
    offered.map(({ surface, engine }) => [surface, engine!.kind]),
    [
      [COMPANY_PAGE, 'addAiLimit'],
      [COMPANY_PAGE, 'liftAiLimit'],
    ],
    'they are offered on the page of a company and nowhere else',
  );
  return offered.map((option) =>
    popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      label: option.engine!.kind === 'addAiLimit' ? ADD_LIMIT : LIFT_LIMIT,
    }),
  );
}

/** The shipped application with those two buttons and an order that the company
 * made itself, for a demo to start with. */
export function applicationWithAiLimits() {
  const authored = booksAuthored([
    NO_OTHER_CURRENCIES,
    ...aiLimitButtons(booksAuthored([])),
    ...(barrelOrders as unknown as readonly Json[]),
  ]);
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

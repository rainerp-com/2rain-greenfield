/**
 * ROLE-CHOICES-1: what its clicked journeys share: the boxes opened by name,
 * and everything a person's browser was sent.
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';
import {
  ROLE_CHOICES_BESIDE,
  ROLE_CHOICES_CLOSED,
} from '../../packages/customization/src/index.js';
import { openBuilder } from './owner-clicks-designs.js';
import { setStaffPart } from './staff-parts.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import type { OwnerClicks } from './owner-clicks.js';

/** Before anybody opened them, the form says why the boxes are not there. */
export async function boxesOpenedByName({
  f,
  o,
}: {
  readonly f: BrowserStaffFixture;
  readonly o: OwnerClicks;
}) {
  await openBuilder(o);
  await o.reveal('Staff role');
  // Nothing about the boxes in a company that never had one.
  assert.ok(!(await o.text()).includes(ROLE_CHOICES_CLOSED));
  // A ready role names the boxes it comes without; the boxes themselves, and
  // the words that always stand under them, are not there.
  assert.ok(!(await o.text()).includes(ROLE_CHOICES_BESIDE));
  await setStaffPart(f, 'open-kinds', 'roleChoices');
  await o.home();
}

/** Every page a person was sent, whole: text, forms and hidden input. */
export function everythingSent(page: Page) {
  const pages: string[] = [];
  page.on('response', (response) => {
    if (response.headers()['content-type']?.includes('text/html'))
      void response.text().then(
        (html) => pages.push(html),
        () => undefined,
      );
  });
  return pages;
}

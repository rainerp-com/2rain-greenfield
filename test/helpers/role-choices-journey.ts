/**
 * ROLE-CHOICES-1: the owner ticks what a role may see and do, by clicking: the
 * role form in Customize, its preview, the approval on Decisions, the role
 * live, and given to the person again.
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';
import type { RoleChoice } from '../../packages/canonical-model/src/index.js';
import {
  ROLE_CHOICES_CLOSED,
  ROLE_CHOICE_LABELS,
} from '../../packages/customization/src/index.js';
import {
  approveOnDecisions,
  clickRoleDesign,
  openBuilder,
  openDecisionsFromCustomize,
  waitUntilLive,
} from './owner-clicks-designs.js';
import { setStaffPart } from './staff-parts.js';
import type { Shop } from './three-in-one.js';

/** Before anybody opened them, the form says why the boxes are not there. */
export async function boxesOpenedByName({ f, o, unwatched }: Shop) {
  await unwatched(async () => {
    await openBuilder(o);
    await o.reveal('Staff role');
    assert.ok((await o.text()).includes(ROLE_CHOICES_CLOSED));
    assert.ok(!(await o.text()).includes(ROLE_CHOICE_LABELS.customers));
    await setStaffPart(f, 'open-kinds', 'roleChoices');
    await o.home();
  });
}

/** One new version of a role, live; nobody holds what it adds yet. */
export async function tickRole(
  { o, page, unwatched }: Shop,
  role: {
    readonly name: string;
    readonly permissions: readonly string[];
    readonly ticks: readonly RoleChoice[];
    /** What the preview and the approver must read. */
    readonly says: readonly RegExp[];
  },
) {
  await unwatched(async () => {
    const title = await clickRoleDesign(o, {
      ...role,
      changes: /This changes the existing role/u,
    });
    await openDecisionsFromCustomize(o, title);
    const decided = await o.text();
    for (const sentence of role.says) assert.match(decided, sentence);
    await approveOnDecisions(page, title, true);
    await waitUntilLive(o, title);
    await o.home();
  });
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

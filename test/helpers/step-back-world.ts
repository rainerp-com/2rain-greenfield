import { randomUUID } from 'node:crypto';

import type { Browser, Page } from '@playwright/test';
import type pg from 'pg';

import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { answeringStore } from './answers-signed-world.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { enroll, passkeyDevice, signIn } from './staff-browser-sign-in.js';
import { provisionDecisionMembership } from './staff-decision-checks.js';

/** ROAD-SIGNED-1: the button on Customize, pressed by whoever is signed in. */
export async function askStepBack(page: Page) {
  await page.getByRole('button', { name: 'Ask to go one step back' }).click();
  await page
    .getByRole('heading', { name: 'Asked for one step back' })
    .waitFor();
}

/** The last request for a step back, as it is stored. */
export async function stepBackRequest(pool: pg.Pool) {
  const { rows } = await pool.query<{
    request: string;
    status: string;
    refusal: string | null;
    detail: string | null;
    preparation: MintedUuid | null;
  }>(
    `SELECT request_id AS request, status, refusal_code AS refusal, refusal_detail AS detail, preparation_id AS preparation
       FROM platform.staff_customize_review_requests WHERE kind='stepBack' ORDER BY requested_at DESC LIMIT 1`,
  );
  if (!rows[0]) throw new Error('nobody asked for a step back');
  return rows[0];
}

/** Somebody the owner invites, who may approve everything, at a browser of their own. */
export async function secondApprover(
  browser: Browser,
  f: BrowserStaffFixture,
  ownerPage: Page,
): Promise<Page> {
  const { pool, realm } = f;
  await ownerPage.goto(realm.identityOrigin + '/staff');
  await ownerPage
    .getByLabel('Staff name', { exact: true })
    .fill('Second person');
  await ownerPage
    .getByLabel('Verified recovery contact')
    .fill('attended handoff');
  await ownerPage.getByRole('button', { name: 'Invite staff member' }).click();
  const link = await ownerPage.getByLabel('Enrollment link').inputValue();
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await passkeyDevice(context, page);
  await enroll(page, f, link.split('#invite=')[1]!);
  await signIn(page, f);
  const { principalId } = await answeringStore(f).person(page);
  await provisionDecisionMembership(pool, {
    tenantId: realm.tenantId,
    environmentId: realm.environmentId,
    principal: principalId,
    company: null,
  });
  await pool.query(
    'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
    [realm.tenantId, principalId, randomUUID(), randomUUID()],
  );
  return page;
}

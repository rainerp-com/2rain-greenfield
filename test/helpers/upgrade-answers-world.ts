import type { Page } from '@playwright/test';
import type pg from 'pg';

import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import type { answeringStore } from './answers-signed-world.js';
import type { bakeryVersions } from './bakery.js';

type Store = ReturnType<typeof answeringStore>;
type Version = ReturnType<typeof bakeryVersions>['next'];

/** ROAD-SIGNED-2: the last answers that were sent, as they are stored. */
export async function answersRequest(pool: pg.Pool) {
  const { rows } = await pool.query<{
    request: string;
    person: string;
    status: string;
    refusal: string | null;
    detail: string | null;
    findings: { code: string }[] | null;
    preparation: MintedUuid | null;
    upgrade: MintedUuid | null;
  }>(
    `SELECT request_id AS request, principal_id AS person, status, refusal_code AS refusal, refusal_detail AS detail,
            refusal_findings AS findings, preparation_id AS preparation, upgrade_id AS upgrade
       FROM platform.staff_customize_review_requests WHERE kind='answers' ORDER BY requested_at DESC LIMIT 1`,
  );
  if (!rows[0]) throw new Error('nobody answered');
  return rows[0];
}

/** One staff worker of this version that goes on running, pass after pass. */
export const worker = (store: Store, version: Version) => () =>
  store.pass(version, 'the worker of the later version');

/** Until the worker has worked out what the company is asked, behind its pass. */
export async function untilAsked(pool: pg.Pool) {
  for (const end = Date.now() + 120_000; Date.now() < end;) {
    const { rowCount } = await pool.query(
      "SELECT FROM platform.customization_upgrade_refusals WHERE NOT resolved AND jsonb_array_length(diagnostic->'asks')>0",
    );
    if (rowCount) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('the questions were not worked out');
}

/** The question on the page about the change with these words. */
export const questionAbout = (page: Page, words: string) =>
  page
    .locator('[data-upgrade-question]')
    .filter({ has: page.locator('legend', { hasText: words }) });

export async function pressAnswers(page: Page) {
  await page
    .getByRole('button', {
      name: 'Prepare the new version with these answers',
    })
    .click();
  await page.getByRole('heading', { name: 'Answers sent' }).waitFor();
}

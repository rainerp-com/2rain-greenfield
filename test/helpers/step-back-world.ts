import type { Page } from '@playwright/test';
import type pg from 'pg';

import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';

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

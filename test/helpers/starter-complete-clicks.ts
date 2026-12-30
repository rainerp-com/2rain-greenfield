/**
 * STARTER-2: the starter app on the Customize page of a company nothing is
 * entered in, clicked: what is ticked is read in words, approved once and
 * activated, until no step is left.
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';
import type { Pool } from 'pg';

/**
 * A page load that compiles, records or switches a release. Not a promise of
 * speed: "Approve" of the third round took 221 s on GitHub's machine and of
 * the fourth more than 240 s, against 48 to 126 s elsewhere.
 */
const RELEASE_WAIT = 480_000;

export const said = async (page: Page) =>
  (await page.locator('main').innerText()).replace(/\s+/gu, ' ').trim();

/** Every step with where it is, as the page shows it; without the other ways of
 * working, which nobody took here (BILL-FIRST-1). */
export async function shownSteps(
  page: Page,
  starter = 'distribution',
): Promise<Record<string, string>> {
  return Object.fromEntries(
    await page
      .locator(
        `[data-starter-id="${starter}"] [data-starter-step]:not([data-starter-choice])`,
      )
      .evaluateAll((lines) =>
        lines.map((line) => [
          line.getAttribute('data-starter-step') ?? '',
          line.getAttribute('data-starter-state') ?? '',
        ]),
      ),
  );
}

export const starterForm = (page: Page, starter = 'distribution') =>
  page.locator(
    `[data-starter-id="${starter}"] form[data-customize-form="starter"]`,
  );

/** The steps ticked as the page offers them. */
export const tickedSteps = (page: Page) =>
  starterForm(page)
    .locator('input[type="checkbox"]:checked')
    .evaluateAll((boxes) =>
      boxes.map((box) => (box.getAttribute('name') ?? '').slice(5)),
    );

async function pressAndRead(page: Page, name: string): Promise<string> {
  const button = page.getByRole('button', { name, exact: true }).first();
  if (!(await button.count()))
    assert.fail(`no ${name}: ${(await said(page)).slice(0, 2500)}`);
  await Promise.all([
    page.waitForNavigation({ timeout: RELEASE_WAIT }),
    button.click({ timeout: RELEASE_WAIT, noWaitAfter: true }),
  ]);
  return said(page);
}

export interface StarterRound {
  readonly steps: readonly string[];
  readonly draft: number;
  readonly approve: number;
  readonly activate: number;
}

/** One round: what is ticked, in one change with one approval. */
export async function takeRound(
  page: Page,
  baseUrl: string,
  read?: (review: string, steps: readonly string[]) => void,
): Promise<StarterRound | null> {
  await page.goto(`${baseUrl}/?customize`);
  if (!(await starterForm(page).count())) return null;
  const steps = await tickedSteps(page);
  // What is left is another way of working, which nobody takes for a company.
  if (!steps.length) return null;
  const seconds = async (name: string) => {
    const from = Date.now();
    const text = await pressAndRead(page, name);
    return { text, seconds: Math.round((Date.now() - from) / 100) / 10 };
  };
  const draft = await seconds('Review these steps');
  assert.match(
    draft.text,
    steps.length === 1
      ? /This change is one step of the starter app/u
      : new RegExp(`This change carries ${String(steps.length)} steps`, 'u'),
    draft.text.slice(0, 2500),
  );
  read?.(draft.text, steps);
  const approve = await seconds('Approve');
  const activate = await seconds('Activate now');
  assert.match(activate.text, /The change is live/u, activate.text);
  return {
    steps,
    draft: draft.seconds,
    approve: approve.seconds,
    activate: activate.seconds,
  };
}

/** The changes the company has, live or not. */
export const patchCount = async (pool: Pool) =>
  (
    await pool.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM platform.customization_patches',
    )
  ).rows[0]!.n;

/** Rounds until `most` are taken or no step is left; each is one change. */
export async function roundsByClicking(
  page: Page,
  baseUrl: string,
  pool: Pool,
  most = Infinity,
) {
  const rounds: StarterRound[] = [];
  const words: string[] = [];
  const before = Number(await patchCount(pool));
  while (rounds.length < most) {
    const round = await takeRound(page, baseUrl, (review, steps) => {
      words.push(review);
      if (steps.length > 1)
        assert.match(review, /One approval is for all of them\./u);
    });
    if (!round) break;
    rounds.push(round);
    assert.equal(await patchCount(pool), String(before + rounds.length));
  }
  await page.goto(`${baseUrl}/?customize`);
  return { rounds, words };
}

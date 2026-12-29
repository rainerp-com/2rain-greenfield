/**
 * PROVE-1: what the proofs share. A company of its own record types, a second
 * company beside it on the same database, its records made by the operation
 * its form presses, and the owner's clicks through a Customize review.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

import { chromium, type Locator, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';

export const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.${local}`;
export const field = (local: string) => `${N}field.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;

export async function openCompany(
  compiledApplication: unknown,
  databaseUrl: string,
  database: string,
  tenantSlug: string,
) {
  const app = await startComposedApplication({
    compiledApplication,
    databaseUrl,
    port: 0,
    tenantSlug,
  });
  const world = worldOver(app.runtime, database, databaseUrl);
  const made = async (
    type: string,
    values: Record<string, unknown>,
    links: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    const done = await world.invoke(`${type}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
      ) as never,
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [relation(`${type}_${k}`), v]),
      ),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  return { app, world, made };
}

export const databaseUrlOf = (c: {
  user?: unknown;
  host?: unknown;
  port?: unknown;
  database?: unknown;
}) =>
  `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;

export async function ownerAt(baseUrl: string) {
  const browser = await chromium.launch(
    existsSync('/opt/pw-browsers/chromium')
      ? { executablePath: '/opt/pw-browsers/chromium' }
      : existsSync('/usr/bin/google-chrome')
        ? { channel: 'chrome' }
        : {},
  );
  const context = await browser.newContext();
  await context.addCookies([
    { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  return { browser, page };
}

export const said = async (page: Page) =>
  (await page.locator('main').innerText()).replace(/\s+/gu, ' ');

export const recordAddress = (baseUrl: string, type: string, id: string) =>
  `${baseUrl}/?surface=${N}surface.${type}_detail&record=${id}&${N}parameter.${type}_get_legal_entity_scope=${COMPANY}`;

export const listAddress = (baseUrl: string, type: string) =>
  `${baseUrl}/?surface=${N}surface.${type}_list&${N}parameter.${type}_list_legal_entity_scope=${COMPANY}`;

/** "Draft …", then "Approve" and "Activate now"; returns what was reviewed. */
export async function publish(page: Page, press: Locator) {
  await press.click({ timeout: 180_000 });
  await page.waitForLoadState('load', { timeout: 180_000 });
  const review = await said(page);
  for (const step of ['Approve', 'Activate now'] as const) {
    const button = page
      .getByRole('button', { name: step, exact: true })
      .first();
    await button.waitFor().catch(async () => {
      assert.fail(`no ${step}: ${(await said(page)).slice(0, 1500)}`);
    });
    await button.click({ timeout: 180_000 });
    await page.waitForLoadState('load', { timeout: 180_000 });
  }
  return review;
}

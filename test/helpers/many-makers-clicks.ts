/** MANY-MAKERS-1: what an owner does by clicking, on Customize and on a record. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

import { chromium, type Locator } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  bill,
  designed,
  linkedTypes,
  manyMakersDesign,
  raiseRequest,
} from './many-makers-fixture.js';
import { arranged, type ManyMakersWorld } from './many-makers-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

const NS = 'northstar.app:';

/** The signed-in owner's browser on the design of `many-makers-fixture.ts`. */
export async function withManyMakersClicks(
  slug: string,
  run: (at: {
    readonly w: ManyMakersWorld;
    readonly change: (
      title: string,
      button: string,
      fill: (form: Locator) => Promise<void>,
    ) => Promise<string>;
    readonly press: (
      local: string,
      id: string,
      action: string,
    ) => Promise<{ readonly review: string; readonly result: string }>;
    /** A record's own page, as a person reads it. */
    readonly read: (local: string, id: string) => Promise<string>;
    readonly rollback: () => Promise<{ readonly status: string }>;
  }) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    slug,
    async ({ connection: c, pool }) => {
      const authored = designed([
        ...manyMakersDesign().slice(0, 3),
        bill('Bill hours', 'hours', 'work'),
        raiseRequest('Request help', 'hours', 'work'),
        { kind: 'changeSet', patches: linkedTypes() },
      ]);
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: slug,
      };
      const app = await startComposedApplication({
        ...options,
        compiledApplication: rentalApplication(
          authored as never,
          customPermissionBindings(authored),
        ),
        port: 0,
      });
      const opened = await openCustomizeService(options);
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const w = await arranged(app.runtime, pool, String(c.database));
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');

        /** Fills one form of the Customize page and puts it live. */
        const change = async (
          title: string,
          button: string,
          fill: (form: Locator) => Promise<void>,
        ) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page
            .locator('form', {
              has: page.getByText(title, { exact: true }),
            })
            .last();
          await form.evaluate((node) => {
            for (let at = node.parentElement; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          await fill(form);
          await form
            .getByRole('button', { name: button })
            .click({ timeout: 120_000 });
          await page.waitForLoadState('load');
          const review = await said();
          for (const step of ['Approve', 'Activate now'] as const) {
            const next = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await next.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await next.click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
          return review;
        };
        /** Presses a button on a record's own page; what its review said. */
        const open = (local: string, id: string) =>
          page.goto(
            `${app.baseUrl}/?surface=${encodeURIComponent(`${NS}surface.custom_${local}_detail`)}&record=${id}&${encodeURIComponent(`${NS}parameter.custom_${local}_get_legal_entity_scope`)}=${COMPANY}`,
          );
        const press = async (local: string, id: string, action: string) => {
          await open(local, id);
          const start = page
            .locator(`button[data-action-id$="action.${action}"]`)
            .first();
          await start.waitFor({ state: 'attached' });
          if (!(await start.isVisible()))
            await page
              .locator('details.composition-record-actions > summary')
              .click();
          await start.click();
          await page.waitForLoadState('load');
          const stage = (value: string) =>
            page.locator(`button[name="taskStage"][value="${value}"]`).last();
          await stage('prepare').click();
          await stage('confirm').waitFor();
          const review = await said();
          await stage('confirm').click();
          await stage('confirm').waitFor({ state: 'detached' });
          return { review, result: await said() };
        };

        await run({
          w,
          change,
          press,
          read: async (local, id) => {
            await open(local, id);
            return said();
          },
          rollback: () => opened.service.rollback(),
        });
      } finally {
        await browser.close();
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/**
 * STARTER-2: the ordinary local server with a company nothing is entered in,
 * its database, and browsers for the people who work there.
 */
import { existsSync } from 'node:fs';

import type { Pool } from 'pg';
import { chromium, type Browser, type Page } from '@playwright/test';

import {
  startComposedApplication,
  type RunningComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { StarterDefinition } from '../../packages/customization/src/index.js';
import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export interface StarterWorld {
  readonly app: RunningComposedApplication;
  readonly pool: Pool;
  /** What the server itself was started with. */
  readonly server: {
    readonly databaseUrl: string;
    readonly tenantSlug: string;
  };
  readonly person: (
    actor: 'manager' | 'buyer',
  ) => Promise<{ readonly o: OwnerClicks; readonly page: Page }>;
  /** The person the local server calls the manager. */
  readonly principal: string;
}

export async function withStarterWorld(
  name: string,
  run: (world: StarterWorld) => Promise<void>,
  /** A release that is installed already; else the shipped application. */
  compiledApplication?: unknown,
  /** The ready-made companies; else the ones shipped with the release. */
  starters?: readonly StarterDefinition[],
) {
  await withEphemeralPostgres(
    name,
    async ({ connection: c, pool }) => {
      const server = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: name,
      };
      const app = await startComposedApplication({
        ...(compiledApplication ? { compiledApplication } : {}),
        ...(starters ? { starters } : {}),
        ...server,
        port: 0,
        seedProfile: 'blank',
      });
      let browser: Browser | undefined;
      try {
        // GitHub's database jobs have the system's Chrome, not Playwright's own.
        const opened = (browser = await chromium.launch(
          existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
        ));
        const person = async (actor: 'manager' | 'buyer') => {
          const context = await opened.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(30_000);
          await page.goto(app.baseUrl);
          const o = ownerClicks(page, app.baseUrl, 'http://identity.invalid');
          await o.watch();
          return { o, page };
        };
        const principal = await app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => view.principalId as string,
        );
        await run({ app, pool, server, person, principal });
      } finally {
        await browser?.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

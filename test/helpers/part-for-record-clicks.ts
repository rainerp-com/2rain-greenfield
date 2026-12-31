import { existsSync } from 'node:fs';
import {
  chromium,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';

import { ownerClicks } from './owner-clicks.js';
import { ns, type Json } from './part-for-record-designs.js';
import { partForRecordService } from './part-for-record-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

/** A business whose owner published `change`, and a manager's own page in
 * Chromium, of the size of `screen`. */
export async function managerClicks(
  slug: string,
  base: Json,
  change: unknown,
  work: (at: {
    readonly w: Awaited<ReturnType<typeof partForRecordService>>;
    readonly tab: Page;
    readonly o: ReturnType<typeof ownerClicks>;
    readonly page: (type: string, recordId: string) => string;
  }) => Promise<void>,
  screen: BrowserContextOptions = {},
) {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const w = await partForRecordService(
        base,
        change,
        slug,
        connection,
        pool,
      );
      let browser: Browser | undefined;
      try {
        const installed = [
          chromium.executablePath(),
          '/opt/pw-browsers/chromium',
          '/usr/bin/google-chrome',
        ].find((path) => existsSync(path));
        browser = await chromium.launch({
          ...(installed ? { executablePath: installed } : {}),
        });
        const context = await browser.newContext(screen);
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
        ]);
        const tab = await context.newPage();
        const o = ownerClicks(tab, w.origin, w.origin);
        const page = (type: string, recordId: string) =>
          `${w.origin}/?${new URLSearchParams({
            surface: `${ns}surface.${type}_detail`,
            record: recordId,
            [`${ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2]!,
          }).toString()}`;
        await work({ w, tab, o, page });
      } finally {
        await browser?.close();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

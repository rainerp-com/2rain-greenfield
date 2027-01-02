// postgres-suite: postgres-1 (estimate 60 s)
/**
 * APP-QUALITY-1: the drawn designs in docs, pictured and measured the way the
 * shop's own pages are, so that the two can be laid side by side.
 */
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

import { pageQuality } from '../helpers/app-quality-page.js';

const MOCKUPS = [
  [
    'December',
    'docs/design-notes/visual/mockup.html',
    ['list', 'record', 'form'],
  ],
  [
    'November',
    'docs/design/ledger-final.html',
    ['home', 'po', 'stock', 'so', 'record', 'new-po'],
  ],
] as const;

const say = (kind: string, name: string, body: string) => {
  const parts = body.match(/[\s\S]{1,6000}/gu) ?? [];
  for (const [index, part] of parts.entries())
    process.stdout.write(
      `APPQ ${kind} ${name.replaceAll(/[^a-zA-Z0-9]+/gu, '_')} ${String(index + 1)}/${String(parts.length)} ${part}\n`,
    );
};

test('the drawn designs, pictured and measured', async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 390])
      for (const [month, file, screens] of MOCKUPS)
        for (const screen of screens) {
          const page = await browser.newPage({
            viewport: { width, height: width === 390 ? 844 : 900 },
            colorScheme: 'light',
          });
          await page.goto(`${pathToFileURL(file).href}#${screen}`, {
            waitUntil: 'load',
          });
          await page.waitForTimeout(800);
          const name = `${month} ${screen} ${String(width)}`;
          say(
            'picture',
            name,
            (
              await page.screenshot({
                fullPage: true,
                type: 'jpeg',
                quality: 78,
              })
            ).toString('base64'),
          );
          say(
            'page',
            name,
            Buffer.from(
              JSON.stringify({
                step: name,
                width,
                ...(await pageQuality(page)),
              }),
            ).toString('base64'),
          );
          await page.close();
        }
  } finally {
    await browser.close();
  }
});

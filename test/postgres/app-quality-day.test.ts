// postgres-suite: postgres-916 (estimate 600 s)
/**
 * APP-QUALITY-1: what a day's work costs in clicks, boxes and reading, in a
 * company configured from the blocks of this commit. Every page is measured
 * and drawn; the lines that start with APPQ hold both (see
 * docs/execution/packets/APP-QUALITY-1.md).
 */
import test from 'node:test';

import {
  appQualityClientProbe,
  appQualityFallbackProbe,
} from '../helpers/app-quality-client.js';
import { dayInTheShop } from '../helpers/app-quality-day.js';
import { SHOP_STEPS } from '../helpers/app-quality-shop.js';
import { withThreeInOne } from '../helpers/three-in-one.js';

const say = (kind: string, name: string, body: string) => {
  const parts = body.match(/[\s\S]{1,6000}/gu) ?? [];
  for (const [index, part] of parts.entries())
    process.stdout.write(
      `APPQ ${kind} ${name.replaceAll(/[^a-zA-Z0-9]+/gu, '_')} ${String(index + 1)}/${String(parts.length)} ${part}\n`,
    );
};

test(
  'the shared client keeps pending lookup, menu budget and editable payment suggestion truthful',
  appQualityClientProbe,
);

test(
  'a header choice that rereads lines finishes the fallback fetch before native navigation',
  appQualityFallbackProbe,
);

test('a day in a trailer shop: clicks, boxes and how each page reads', async (t) => {
  await withThreeInOne(
    t,
    (shop) =>
      dayInTheShop(shop, {
        draw: (name, picture) =>
          say('picture', name, picture.toString('base64')),
        page: (one) =>
          say(
            'page',
            one.step,
            Buffer.from(JSON.stringify(one)).toString('base64'),
          ),
        job: (one) => t.diagnostic('DAY ' + JSON.stringify(one)),
      }),
    { steps: SHOP_STEPS },
  );
});

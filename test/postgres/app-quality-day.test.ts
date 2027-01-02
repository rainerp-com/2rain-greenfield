// postgres-suite: postgres-1 (estimate 600 s)
/**
 * APP-QUALITY-1: what a day's work costs in clicks, boxes and reading, in a
 * company configured from the blocks of this commit. Every page is measured
 * and drawn; the lines that start with APPQ hold both (see
 * docs/execution/packets/APP-QUALITY-1.md).
 */
import test from 'node:test';

import { dayInTheShop } from '../helpers/app-quality-day.js';
import { withThreeInOne } from '../helpers/three-in-one.js';
import { set, STEPS } from '../helpers/three-in-one-setup.js';

const SHOP_STEPS = STEPS.filter(
  ({ name }) =>
    ![
      'The named role approves a rental quote',
      'Staff role Rental approver',
      'Staff role Rental clerk',
      'Staff role Technician',
    ].includes(name),
).map((step) =>
  // One person runs the shop: nobody else is asked to agree to a quote.
  step.name === 'Rental orders'
    ? {
        name: step.name,
        draft: (authored: Record<string, unknown>) =>
          set(
            (
              step.draft(authored) as { patches: { kind: string }[] }
            ).patches.filter(({ kind }) => kind !== 'requireApproval'),
          ),
      }
    : step,
);

const say = (kind: string, name: string, body: string) => {
  const parts = body.match(/[\s\S]{1,6000}/gu) ?? [];
  for (const [index, part] of parts.entries())
    process.stdout.write(
      `APPQ ${kind} ${name.replaceAll(/[^a-zA-Z0-9]+/gu, '_')} ${String(index + 1)}/${String(parts.length)} ${part}\n`,
    );
};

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

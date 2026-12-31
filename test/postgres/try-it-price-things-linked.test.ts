// postgres-suite: postgres-881 (estimate 130 s)
/**
 * OUTSIDE-1-B3, the money: “Try it” beside the bills of the same thing where a set
 * leaves a price out and the list fills it, where a thing is linked and changes
 * its kind, and where the kind alone is what is priced. Record types are made up
 * here and named by no code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { publishedEarlier } from '../helpers/hire-invoices.js';
import { moveKind, named, publish } from '../helpers/price-kind.js';
import { DAY, HOUR, VISITS, withHires } from '../helpers/rate-hires.js';
import {
  amountText,
  billOf,
  linesOf,
  saidOf,
} from '../helpers/try-price-world.js';
import {
  CRATE_OF,
  DORSALS,
  LOANS,
  THING_OPTIONS,
  THING_TYPES,
  WORK_OF,
} from '../helpers/try-things-design.js';
import {
  cad,
  FROM,
  openThings,
  thingLine,
} from '../helpers/try-things-world.js';

test(
  'OUTSIDE-1-B3: filled gaps, a linked thing and a kind alone are billed as told',
  { timeout: 1_200_000 },
  (t) =>
    withHires(
      'try-things-linked',
      THING_TYPES,
      false,
      async (w) => {
        const things = await openThings(w);
        const { ask, thing, told, asOwner } = things;
        await t.test(
          'a price a set leaves out comes from the list, billed week by week',
          async () => {
            const kind = await named(w, 'dorsorts', 'Weekly alone');
            const one = await thing('dorsaltools', 'Dorsal', kind);
            const first = await w.hire(DORSALS, '2026-05-04T09:00', 3);
            first.next.unit = one;
            await first.book();
            await publish(first, null, ['50', '210']);
            await publish(first, 'group', ['', '140']);
            await publishedEarlier(w, '2026-01-01');
            assert.equal(await told(DORSALS, one, 2 * DAY), cad('100.00'));
            const said = await told(DORSALS, one, 17 * DAY);
            assert.equal(
              said,
              amountText(
                await billOf(w, DORSALS, {
                  starts: FROM,
                  length: 17 * DAY,
                  unit: one,
                }),
              ),
            );
          },
        );

        await t.test(
          'a linked one goes by the kind it was of when the time begins; a kind alone is asked for itself',
          async () => {
            const oak = await named(w, 'cratesorts', 'Oak');
            const pine = await named(w, 'cratesorts', 'Pine');
            const crate = await thing('crates', 'Crate', oak);
            const other = await thing('crates', 'Other crate', pine);
            for (const [one, amount] of [
              [crate, '12'],
              [other, '7'],
            ] as const)
              await publish(
                await w.hire(LOANS, '2026-05-04T09:00', 3, undefined, {
                  [CRATE_OF]: one,
                }),
                'group',
                [amount],
              );
            await publishedEarlier(w, '2026-01-01');
            // Made long before it moved, so its history begins there.
            await asOwner(
              "UPDATE platform.trust_business_change_documents SET recorded_at='2026-01-01' WHERE record_id=$1",
              crate,
            );
            await moveKind(
              w,
              'crates',
              crate,
              { from: oak, to: pine },
              Date.parse('2026-06-10T15:00:00.000Z'),
            );
            const lines = ['2026-06-02T09:00', '2026-06-20T09:00'].map((from) =>
              thingLine(from, 3 * DAY, crate),
            );
            // Both at once: each line by its own start.
            const shown = await ask(LOANS, lines);
            assert.deepEqual(linesOf(shown), [cad('36.00'), cad('21.00')]);
            assert.equal(saidOf(shown).total, `Total: ${cad('57.00')}`);
            for (const [k, cents] of [3600, 2100].entries())
              assert.equal(
                await billOf(w, LOANS, {
                  starts: lines[k]![0],
                  length: 3 * DAY,
                  links: { [CRATE_OF]: crate },
                }),
                cents,
              );
            const work = await named(w, 'work', 'Wiring');
            await publish(
              await w.hire(VISITS, FROM, 1, undefined, { [WORK_OF]: work }),
              'group',
              ['85'],
            );
            await publishedEarlier(w, '2026-01-01');
            assert.equal(await told(VISITS, work, 3 * HOUR), cad('255.00'));
            assert.equal(
              await billOf(w, VISITS, {
                starts: FROM,
                length: 3 * HOUR,
                links: { [WORK_OF]: work },
              }),
              25500,
            );
          },
        );
      },
      { installed: true, ...THING_OPTIONS },
    ),
);

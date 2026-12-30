// postgres-suite: postgres-582 (estimate 200 s)
/**
 * WAITING-STOCK-1 in Chromium: a person confirms an arrival that names no
 * record. Its page says for whom what came is held, with a link; the record's
 * page says the same; what is let go there goes to the next record in line.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARRIVAL,
  JOB,
  orderingChange,
  waitsChange,
  withoutOrderingFor,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { managerClicks } from '../helpers/part-for-record-clicks.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: an arrival says for whom it is held, and the next in line gets what is let go',
  { timeout: 900_000 },
  () =>
    managerClicks(
      'waiting-stock-clicks',
      withOrderingFor(),
      waitsChange('Draft'),
      async ({ w, tab, o, page }) => {
        const { truck, held } = waitingSteps(w);
        const pump = await w.item('PUMP');
        const k = await w.job('Job K', [[pump, '4']]);
        const l = await w.job('Job L', [[pump, '4']]);
        const arrival = await truck(pump, '6');
        await o.visit(page(ARRIVAL, arrival));
        assert.doesNotMatch(await o.text(), /Held from what came here/u);
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.deepEqual(await held(k, l), [4, 2]);
        await o.visit(page(ARRIVAL, arrival));
        assert.match(
          await o.text(),
          /Held from what came here It was ordered for no record, so it is held for the lines that waited longest\. 4 EA Sample PUMP for Job K, line 1\. Nobody else can take it\. 2 EA Sample PUMP for Job L, line 1\. Nobody else can take it\./u,
          'the page of the arrival does not say what was held and for whom',
        );
        await tab
          .locator('[data-known="northstar.supply:source.given"] a', {
            hasText: 'Job K',
          })
          .click();
        assert.equal(await o.heading(), 'Job K');
        assert.match(
          await o.text(),
          /Line 1 · Sample PUMP: 4 EA here and held for this record\. Nobody else can take it\./u,
        );
        await o.press('Let go: line 1, 4 EA');
        await o.press('Release');
        await o.press('Confirm Release');
        assert.match(await o.text(), /Release complete\./u);
        assert.match(
          await o.text(),
          /Held for the next in line What was let go is held for the lines that waited longest\. 2 EA Sample PUMP for Job L, line 1\./u,
          'after letting go nobody is told who has it now',
        );
        assert.deepEqual(
          await held(k, l),
          [0, 4],
          'what a person let go came back, or did not go to the next line',
        );
        await o.visit(page(JOB, l.recordId));
        assert.match(await o.text(), /4 EA here and held for this record\./u);
        await o.visit(page(ARRIVAL, arrival));
        assert.match(
          await o.text(),
          /4 EA Sample PUMP for Job K, line 1\. Since then: Let go before it was taken\./u,
        );
      },
    ),
);

test(
  'WAITING-STOCK-1: where Open holds, a hold of free stock is let go at Open, and a count says who gives way',
  { timeout: 1_500_000 },
  () => {
    const base = withoutOrderingFor(true);
    return managerClicks(
      'waiting-stock-clicks-open',
      base,
      orderingChange(base),
      async ({ w, o, page }) => {
        await w.publish(waitsChange('Draft'));
        const { bring, held, counted } = waitingSteps(w);
        const seal = await w.item('SEAL');
        const [k, l] = [
          await w.job('Job K', [[seal, '4']], true),
          await w.job('Job L', [[seal, '4']], true),
        ];
        await bring(seal, '6');
        assert.deepEqual(await held(k, l), [4, 2]);
        await w.move(JOB, k.recordId, 'open');
        await o.visit(page(JOB, k.recordId));
        await o.press('Let go: line 1, 4 EA');
        await o.press('Release');
        await o.press('Confirm Release');
        assert.match(await o.text(), /Release complete\./u);
        assert.deepEqual(
          await held(k, l),
          [0, 4],
          'at Open nobody could let go on the page',
        );
        // 6 are here, L has 4 of them: a count that finds 3 needs 1 of L's,
        // which holds them in two parts, as they came to it.
        const count = await counted(seal, '3');
        await o.visit(page('stock_count', count.recordId));
        assert.match(
          await o.inDialog('Post', 'Confirm Post'),
          /the youngest line first: Job L, line 1: 1 of the 2 EA held\./u,
          'the page of a count does not say whose hold gives way',
        );
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        assert.deepEqual(await held(k, l), [0, 3]);
      },
    );
  },
);

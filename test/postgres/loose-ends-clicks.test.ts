// postgres-suite: postgres-481 (estimate 200 s)
/**
 * LOOSE-ENDS-271 by clicking, in a real browser: a job is closed, its page
 * offers no clock and says why; the person named for it corrects its time and
 * reads, before the yes, that nobody can approve the job again and that the
 * 32.00 is settled by hand; the button then says the same.
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  BEFORE_BUTTONS,
  JOB,
  releaseOf,
  timeBillingAuthored,
  timeButton,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { SCOPE } from '../helpers/time-clock-world.js';
import { nameFor } from '../helpers/time-correctors.js';

const release = () =>
  releaseOf(
    timeBillingAuthored(BEFORE_BUTTONS, [
      (app) =>
        timeButton(app, JOB, { approvedStates: [`${NS}:state.${JOB}_closed`] }),
      () => ({ kind: 'declareTimeCorrections', entity: `${NS}:entity.${JOB}` }),
    ]).authored,
  );

test('time corrected on a closed job: told before the yes, and by the button after it', async () => {
  const s = await timeBillingWorld(
    'loose-ends-clicks',
    release(),
    undefined,
    false,
  );
  const { w } = s;
  const { runtime } = w.world;
  await s.rateRow(w.ben, '64');
  const drop = await nameFor(w, w.ana, [JOB]);
  const job = await s.job('Repair the gate');
  await s.clocked(w.ben, JOB, job, '2025-01-06T16:00:00Z', 120);
  const server = createSurfaceRuntimeServer(runtime.entry, {
    queryGateway: runtime.queryGateway,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    timeClock: runtime.timeClock,
    stepButtons: runtime.stepButtons,
  } as never);
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const { o, page, close } = await clicksOn(base);
  try {
    const where = `${base}/?${new URLSearchParams({ surface: `${NS}:surface.${JOB}_detail`, record: job, [SCOPE(JOB)]: COMPANY }).toString()}`;
    const text = async () =>
      (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
    await o.visit(where);
    assert.equal(await o.offers('Clock in as Ana Ruiz'), true);
    await s.move(JOB, job, 'approve_time');
    await s.move(JOB, job, 'close_approved');
    const first = (await s.press(JOB, job)).documentId!;
    assert.equal((await s.issue(first, '128')).outcome, 'succeeded');

    await o.visit(where);
    assert.equal(await o.offers('Clock in as Ana Ruiz'), false);
    assert.match(
      await text(),
      /is Closed: the work on it is over, so no clock can start here\./u,
    );

    await w.clock('2031-01-06T16:00:00Z');
    await page
      .getByRole('button', { name: /^Correct time: .*Ben Okafor/u })
      .click();
    const to = page.getByLabel('To', { exact: true });
    const typed = await to.inputValue();
    await to.fill(typed.replace(/T(\d\d):00/u, 'T$1:30'));
    await page.getByLabel('Reason').fill('Left at half past');
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    const review = await text();
    assert.match(review, /\(2 h 0 min\).*\(2 h 30 min\)/u);
    assert.match(
      review,
      /is Closed, so it is finished now\..*cannot be approved again, so no button bills the corrected time, and nothing will remind you of it\. Settle it by hand\./u,
      'the yes is asked without a word about the 32.00',
    );
    assert.doesNotMatch(review, /only once it is approved again/u);
    await page
      .getByRole('button', { name: 'Correct time', exact: true })
      .click();
    assert.match(await text(), /The time of Ben Okafor is .* now\./u);
    await o.visit(where);
    assert.match(await text(), /Corrected/u);
    assert.match(
      await s.refusedPress(JOB, job),
      /Repair the gate cannot be approved again: bill that time by hand\./u,
    );
  } catch (error) {
    // What the person saw, for whoever reads a red run.
    console.error('\n' + (await o.text().catch(() => 'no page')));
    throw error;
  } finally {
    await close();
    await new Promise((resolve) => server.close(resolve));
    await drop();
  }
});

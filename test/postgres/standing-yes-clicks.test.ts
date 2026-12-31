// postgres-suite: postgres-980 (estimate 240 s)
/**
 * STANDING-YES-1, slice 2, clicked in a real browser: an owner lets an app of
 * theirs settle a late fee by itself, up to 200.00 each. 85.00 is done and history
 * says how; 340.00 waits for a person and says why; one press stops everything.
 * Only the passkey itself is a fixture: Decisions belongs to the sign-in service.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { list, withYard, YESES } from '../helpers/standing-yes-yard.js';

test('the late fee of an app: signed for, done by itself, told in history, and stopped', async () => {
  await withYard(['action_settle', 'read'], async (yard) => {
    const {
      at,
      company,
      desk,
      late,
      owner,
      page,
      pass,
      pool,
      press,
      record,
      said,
    } = yard;
    await at(YESES);
    await press('Let a program do something by itself');
    const form = page.locator('form[data-step-ask]');
    // The only program there is stands there already.
    assert.match(
      await form
        .getByLabel(/Which program, and what it may do/u)
        .locator('option:checked')
        .innerText(),
      /^Yard Planner: Settle, on Zibbet$/u,
    );
    await form.getByLabel('How many a day').fill('20');
    await form
      .getByLabel(/Counted by which amount/u)
      .selectOption({ label: 'Late fee' });
    await form.getByLabel(/In which currency/u).selectOption({ label: 'CAD' });
    await form.getByLabel(/The most for one/u).fill('200');
    await form.getByLabel(/The most for a day in all/u).fill('1500');
    const review = await press('Review');
    assert.match(
      review,
      /CAD 200\.00 each, CAD 1,500\.00 and 20 a day/u,
      review,
    );
    assert.match(review, /does not stop many small ones/u);
    assert.match(await press(/^\s*(?:Yes|Confirm|Let a)/u), /written down/u);

    // Nothing is allowed by that: only the passkey counts.
    const first = await late('Alder late', '85');
    assert.equal(await pass(), 0);
    const {
      rows: [written],
    } = await pool.query<{ id: string }>(
      "SELECT authority_id::text AS id FROM platform.standing_authorities WHERE state='prepared' AND asker IS NOT NULL",
    );
    const { terms } = await desk.review(owner, company, written!.id);
    assert.match(
      JSON.stringify(terms),
      /CAD 200\.00 each, CAD 1,500\.00 and 20 a day/u,
    );
    await desk.sign(owner, company, written!.id);

    // What waited already stays a person's; what comes now is done.
    const second = await late('Birch late', '85');
    const third = await late('Cedar late', '340');
    assert.equal(await pass(), 2);
    assert.ok(first);
    const told = await record(second);
    assert.match(
      told,
      /Done by the program “Yard Planner” by itself, under the standing yes that .+ signed on \d{4}-\d\d-\d\d: up to CAD 200\.00 each, and CAD 1,500\.00 and 20 a day\. This one: CAD 85\.00\. That day so far: CAD 85\.00, 1 in all\. Nobody read this one before it was done\./u,
      told,
    );
    assert.doesNotMatch(told, /confirmed by/iu);
    const waits = await at(list('asked_by_a_workflow_or_an_app'));
    assert.match(waits, /Cedar late/u);
    const row = page.locator('tr', { hasText: 'Cedar late' });
    await row.getByRole('button', { name: /Say yes/u }).click();
    await page.waitForLoadState('load');
    assert.match(
      await said(),
      /yet a person is asked: CAD 340\.00 is above 200\.00, the most for one\./u,
    );
    assert.ok(third);
    assert.match(
      await at(list('what_apps_did')),
      /Yard Planner, under a standing yes/u,
    );
    assert.match(await press(/Undo/u), /moved the record to another stage/u);

    const now = await at(YESES);
    assert.match(now, /CAD 85\.00/u);
    await press('Stop all of them');
    assert.match(
      await press(/^\s*(?:Yes|Confirm|Stop all)/u),
      /All programs of this company are stopped/u,
    );
    await late('Dogwood late', '5');
    assert.equal(await pass(), 0);
    assert.match(await at(YESES), /Stopped with all programs/u);
  });
});

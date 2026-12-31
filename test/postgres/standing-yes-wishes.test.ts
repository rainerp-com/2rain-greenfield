// postgres-suite: postgres-870 (estimate 200 s)
/**
 * STANDING-YES-1, slice 5, clicked in a real browser: an app says what it would
 * like to do by itself. It allows nothing; the owner finds it filled in, changes a
 * number, reads it and signs. The app then learns which of its asks were done at
 * once and which wait, never whose yes that was nor why one waits.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { field } from '../helpers/signed-app-world.js';
import { act, withYard, YESES } from '../helpers/standing-yes-yard.js';

test('what an app would like: read, changed and signed by the owner on one page', async () => {
  await withYard(['action_settle', 'read', 'update'], async (yard) => {
    const { at, company, desk, late, owner, page, pass, pool, press, signed } =
      yard;
    const says = async (path: 'asks' | 'wishes', body: object) => {
      await signed.forgetCalls();
      return signed.call(signed.connection, signed.key, body, { path });
    };
    const wish = {
      act: act('action_settle'),
      because: 'Late fees below 300 are the same every time.',
      aDay: 12,
      amountFieldId: field('late_fee'),
      currency: 'CAD',
      mostOne: '300.00',
      mostDay: '900.00',
    };
    const told = async () =>
      (
        await pool.query<{ wishes: unknown }>(
          'SELECT wishes FROM platform.program_wishes WHERE connection_id=$1',
          [signed.connection],
        )
      ).rows[0]?.wishes;

    // Only of an act that it may ask for, and nothing that is no wish.
    for (const [wrong, status] of [
      [{ wishes: [wish, { ...wish, act: act('archive') }] }, 404],
      [{ wishes: [wish, wish] }, 400],
      [{ wishes: [{ ...wish, signedBy: 'me' }] }, 400],
      [{ wishes: [{ ...wish, because: 'One\nand two' }] }, 400],
      [{ wishes: [{ ...wish, aDay: 0 }] }, 400],
    ] as const)
      assert.equal(
        (await says('wishes', wrong)).status,
        status,
        JSON.stringify(wrong),
      );
    assert.equal(await told(), undefined);
    const taken = await says('wishes', { wishes: [wish] });
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.deepEqual(taken.body, { wishes: [wish.act] });
    assert.deepEqual(await told(), [wish]);

    // It allows nothing.
    await late('Alder late', '85');
    assert.equal(await pass(), 0);

    await at(YESES);
    const before = await press('Let a program do something by itself');
    assert.match(before, /What your programs say they would like/u);
    assert.match(before, /“Late fees below 300 are the same every time\.”/u);
    const form = page.locator('form[data-step-ask]');
    const choice = form.getByLabel(/Which program, and what it may do/u);
    const label = (await choice.locator('option').allInnerTexts()).find((one) =>
      /Settle, on Zibbet$/u.test(one),
    );
    await choice.selectOption({ label: label! });
    assert.match(
      await press('Show what goes with it'),
      /as the maker of the program would like it, not as we advise/u,
    );
    const value = (name: RegExp) => form.getByLabel(name).inputValue();
    assert.equal(await value(/^How many a day/u), '12');
    assert.equal(await value(/The most for one/u), '300.00');
    assert.equal(await value(/The most for a day in all/u), '900.00');
    assert.equal(
      await form
        .getByLabel(/Counted by which amount/u)
        .locator('option:checked')
        .innerText(),
      'Late fee',
    );
    // The owner chooses: less than the app would like.
    await form.getByLabel(/The most for one/u).fill('200');
    assert.match(
      await press('Review'),
      /CAD 200\.00 each, CAD 900\.00 and 12 a day/u,
    );
    assert.match(await press(/^\s*(?:Yes|Confirm|Let a)/u), /written down/u);
    const {
      rows: [written],
    } = await pool.query<{ id: string }>(
      "SELECT authority_id::text AS id FROM platform.standing_authorities WHERE state='prepared' AND asker IS NOT NULL",
    );
    await desk.review(owner, company, written!.id);
    await desk.sign(owner, company, written!.id);

    // Another wish later neither widens nor ends what was signed.
    assert.equal(
      (
        await says('wishes', {
          wishes: [{ ...wish, mostOne: '5000.00', mostDay: '9000.00' }],
        })
      ).status,
      200,
    );
    const birch = await late('Birch late', '85');
    const cedar = await late('Cedar late', '250');
    assert.equal(await pass(), 2);
    const { asks } = (await says('asks', {})).body as {
      asks: { stands: string; atOnce?: boolean; record?: string }[];
    };
    const [third, second, first] = asks;
    assert.deepEqual(
      asks.map(({ atOnce, stands }) => ({ stands, atOnce })),
      [
        { stands: 'waits', atOnce: undefined },
        { stands: 'done', atOnce: true },
        { stands: 'waits', atOnce: undefined },
      ],
    );
    assert.equal(second!.record, birch);
    assert.equal(third!.record, undefined);
    assert.ok(first && cedar);
    assert.doesNotMatch(JSON.stringify(asks), /200|above|owner/iu);

    // None takes back what it said; the signed one goes on.
    assert.equal((await says('wishes', { wishes: [] })).status, 200);
    assert.deepEqual(await told(), []);
    await at(YESES);
    assert.doesNotMatch(
      await press('Let a program do something by itself'),
      /What your programs say/u,
    );
    await late('Dogwood late', '20');
    assert.equal(await pass(), 1);
  });
});

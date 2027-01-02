// postgres-suite: postgres-102 (estimate 454 s)
/**
 * STANDING-YES-1, slice 5, clicked in a real browser: an app says what it would
 * like to do by itself. It allows nothing; the owner finds it filled in, changes a
 * number, reads it and signs. The app then learns which of its asks were done at
 * once and which wait, never whose yes that was nor why one waits.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { OWNER } from '../helpers/app-lists.js';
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
      [{ wishes: [{ ...wish, because: 'So.” We checked it. “Good.' }] }, 400],
      [{ wishes: [{ ...wish, unit: 'EA). Checked “' }] }, 400],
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
      asks: {
        ask: string;
        stands: string;
        atOnce?: boolean;
        record?: string;
      }[];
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
    assert.doesNotMatch(JSON.stringify(asks), /above|owner/iu);
    // The public ask rows carry opaque identifiers and their recorded dates.
    // Random digits there are not amounts; every other returned value still
    // has to omit the private amount.
    const amountWords = JSON.stringify(asks, (key, value) => {
      if (
        (key === 'ask' || key === 'record') &&
        typeof value === 'string' &&
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value)
      )
        return '[record identifier]';
      if (
        (key === 'asked' || key === 'until') &&
        typeof value === 'string' &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u.test(value)
      )
        return '[recorded time]';
      return value;
    });
    assert.doesNotMatch(amountWords, /200/u);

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

    // What a person said yes to, and what waited and went with a later yes, was not
    // done at once.
    const atOnce = async () =>
      new Map(
        (
          (await says('asks', {})).body as unknown as { asks: typeof asks }
        ).asks.map((one) => [one.ask, [one.stands, one.atOnce]]),
      );
    await signed.app.runtime.entry.run({ headers: OWNER }, async (view) => {
      const { workflowAnswers } = signed.app.runtime;
      const read = await workflowAnswers.read(view, first.ask);
      assert.ok(read?.status === 'review', JSON.stringify(read));
      const yes = await workflowAnswers.yes(view, first.ask, read.digest);
      assert.equal(yes?.status, 'answered', JSON.stringify(yes));
    });
    assert.deepEqual((await atOnce()).get(first.ask), ['done', undefined]);
    await yard.signs(
      /Yard Planner: Settle, on Zibbet$/u,
      async (own) => {
        await own
          .getByLabel(/Counted by which amount/u)
          .selectOption({ label: 'Late fee' });
        await own.getByLabel(/In which currency/u).selectOption('CAD');
        await own.getByLabel(/The most for one/u).fill('400');
        await own.getByLabel(/The most for a day in all/u).fill('900');
        await own
          .getByLabel(/What waits already goes as well/u)
          .selectOption('yes');
      },
      /CAD 400\.00 each/u,
    );
    assert.equal(await pass(), 1);
    assert.deepEqual((await atOnce()).get(third!.ask), ['done', undefined]);

    // A second program, whose maker forgot which amount it is, and names a field and a
    // unit that this act does not have.
    const gate = randomUUID();
    await signed.byOwner('SELECT platform.program_app_put($1,$2,$3,$4,$5)', [
      company,
      gate,
      'Birch Planner',
      'Tess Birch',
      'A screen at the gate',
    ]);
    const { key } = await signed.newKey({ company, connection: gate });
    await signed.byOwner('SELECT platform.program_app_role_put($1,$2,$3,$4)', [
      company,
      gate,
      new Map(await signed.roles()).get('Yard app'),
      null,
    ]);
    await signed.activate(company, gate);
    assert.equal((await says('wishes', { wishes: [wish] })).status, 200);
    await signed.forgetCalls();
    const other = await signed.call(
      gate,
      key,
      {
        wishes: [
          {
            act: wish.act,
            because: 'The same each week.',
            aDay: 3,
            mostOne: '50.00',
            mostDay: '100.00',
            unit: 'EA',
            fills: [field('nothing')],
          },
        ],
      },
      { path: 'wishes' },
    );
    assert.equal(other.status, 200, JSON.stringify(other.body));
    const opens = async () => {
      await at(YESES);
      return press('Let a program do something by itself');
    };
    const both = await opens();
    // What is signed now stands beside what its maker would like.
    assert.match(both, /Signed now/u);
    assert.match(
      both,
      /300\.00 each, 900\.00 a day in all \(CAD\)\s+CAD 400\.00/u,
    );
    assert.match(both, /in a unit that no goods here are counted in/u);
    const choose = async (name: string) => {
      const option = (await choice.locator('option').allInnerTexts()).find(
        (one) => one.startsWith(name) && /Settle, on Zibbet$/u.test(one),
      );
      await choice.selectOption({ label: option! });
      return press('Show what goes with it');
    };
    const numbers = () =>
      Promise.all(
        [
          /^How many a day/u,
          /The most for one/u,
          /The most for a day in all/u,
        ].map(value),
      );
    await choose('Yard Planner');
    assert.deepEqual(await numbers(), ['12', '300.00', '900.00']);
    // Another program is another form, and what did not fit is named.
    const birches = await choose('Birch Planner');
    assert.deepEqual(await numbers(), ['3', '', '']);
    assert.match(
      birches,
      /Its maker would also like 50\.00 each and 100\.00 a day in all; this act is not counted by that amount, so no amount is filled in\./u,
    );
    assert.match(birches, /It names 1 field to fill in that nobody can let/u);
    assert.doesNotMatch(birches, /This is filled in as the maker/u);
    // What an owner emptied stays empty, and the page does not say otherwise.
    assert.match(
      await choose('Yard Planner'),
      /This is filled in as the maker/u,
    );
    await form.getByLabel(/The most for one/u).fill('');
    assert.match(
      await press('Show what goes with it'),
      /Not all in the boxes is what the maker of the program would like/u,
    );
    assert.deepEqual(await numbers(), ['12', '', '900.00']);

    // A list that somebody wrote past the door shuts nobody's form: it is left out.
    await pool.query(
      'UPDATE platform.program_wishes SET wishes=$2::jsonb WHERE connection_id=$1',
      [
        gate,
        JSON.stringify([
          { act: wish.act, because: 'x', aDay: { toString: 1 }, fills: 'x' },
        ]),
      ],
    );
    const left = await opens();
    assert.match(
      left,
      /Something that “Birch Planner” says it would like is no wish that can be read/u,
    );
    await choose('Birch Planner');
    assert.deepEqual(await numbers(), ['', '', '']);
    // In another company nothing of either is said.
    assert.deepEqual(
      await signed.byOwner('SELECT * FROM platform.standing_yes_askers($1)', [
        signed.secondCompany,
      ]),
      [],
    );
  });
});

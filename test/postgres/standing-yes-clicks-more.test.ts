// postgres-suite: postgres-981 (estimate 260 s)
/**
 * STANDING-YES-1, slice 2, clicked in a real browser: an owner lets an app of
 * theirs fill in one field and press one button by itself. A paused app does
 * nothing and calls nobody; one press stops everything, and a passkey lets it go
 * on, with what waited meanwhile.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { field } from '../helpers/signed-app-world.js';
import { act, LEVY, withYard, YESES } from '../helpers/standing-yes-yard.js';

test('a change of one field and a button, a paused app, and going on after a stop', async () => {
  await withYard(
    ['action_settle', 'levy_generate', 'read', 'update'],
    async (yard) => {
      const {
        asks,
        at,
        company,
        going,
        owner,
        pass,
        pool,
        press,
        record,
        said,
        signed,
        signs,
        zibbet,
      } = yard;
      await signs(
        /Change a Zibbet, on Zibbet$/u,
        (form) => form.getByRole('checkbox', { name: /^Weight/u }).check(),
        /Weight/u,
      );
      await signs(
        /Raise levy, on Zibbet$/u,
        () => Promise.resolve(),
        /Raise levy, on Zibbet/u,
      );
      const elm = await zibbet('Elm', '5');
      await asks({
        act: act('update'),
        record: elm,
        values: { [field('weight')]: '12.5' },
      });
      assert.equal(await pass(), 1);
      assert.match(
        await record(elm),
        /Weight.+12\.50?.+Done by the program “Yard Planner” by itself.+up to 5 a day\. This was number 1 of that day\./u,
      );
      const fir = await zibbet('Fir', '5');
      await asks({ act: act('levy_generate'), record: fir });
      assert.equal(await pass(), 1);
      const { rows: made } = await pool.query<{ id: string }>(
        "SELECT made_id::text AS id FROM platform.workflow_proposals WHERE record_id=$1 AND status='done' AND made_type=$2",
        [fir, LEVY],
      );
      assert.equal(made.length, 1);

      // A paused app is no changed one: what it asked for is over, nobody is called to
      // sign again, and the yes goes on when the app is on.
      const stands = (status: string) =>
        pool.query(
          'UPDATE platform.connections SET status=$1 WHERE connection_id=$2',
          [status, signed.connection],
        );
      const heavier = async (name: string, weight: string) => {
        const recordId = await zibbet(name, '5');
        await asks({
          act: act('update'),
          record: recordId,
          values: { [field('weight')]: weight },
        });
        return recordId;
      };
      await heavier('Gum', '3');
      await stands('paused');
      assert.equal(await pass(), 0);
      const paused = await at(YESES);
      assert.match(paused, /The app is paused/u);
      assert.doesNotMatch(paused, /Sign it again/u);
      await stands('active');
      await heavier('Hazel', '3');
      assert.equal(await pass(), 1);

      await at(YESES);
      await press('Stop all of them');
      assert.match(
        await press(/^\s*(?:Yes|Confirm|Stop all)/u),
        /All programs of this company are stopped/u,
      );
      const holly = await heavier('Holly', '4');
      assert.equal(await pass(), 0);
      assert.match(await at(YESES), /Stopped with all programs/u);
      await press('Stop all of them');
      assert.match(await said(), /To let them go on, open Decisions/u);
      const { terms } = await going.review(owner, company, company);
      assert.match(
        JSON.stringify(terms),
        /Yard Planner: Change a Zibbet, on Zibbet, 5 a day/u,
      );
      await going.sign(owner, company, company);
      assert.equal(await pass(), 1);
      assert.match(await record(holly), /by itself, under the standing yes/u);
      assert.doesNotMatch(await at(YESES), /Stopped with all programs/u);
    },
  );
});

// postgres-suite: postgres-622 (estimate 70 s)
/**
 * PARTS-2 PRESS: many presses at once against one ending, beside another customer
 * in the same database who has the part. Whatever was saved, was saved before the
 * ending; nobody waits in a circle and nobody is told of a fault.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY as A } from '../agent/agent-world.js';
import { LENDING, lendingPart } from '../helpers/part-press-world.js';
import {
  act,
  followsRelease,
  id,
  life,
  type,
} from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';

const CREATE = id('operation', 'kite_loan_create');
const BACK = act('kite_loan', 'take_back');
const chain = [
  type('Kite loan', []),
  life(
    'kite_loan',
    [{ label: 'Out' }, { label: 'Back' }],
    [{ label: 'Take back', from: 'Out', to: 'Back' }],
  ),
];

test('many people press while one of them ends it', () =>
  followsWorld(
    async (w) => {
      const { admin } = w;
      const scope = w.app.runtime.identity;
      const parts = await lendingPart(admin, scope, {
        acts: [CREATE, BACK],
        finishes: [BACK],
      });
      // Another customer has a company of the same ID and the same part.
      const [tenant, environment] = [randomUUID(), randomUUID()];
      await admin.query(
        "INSERT INTO platform.tenants(id,slug) VALUES($1,'other-kites')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'theirs')",
        [tenant, environment],
      );
      const other = () =>
        admin.query(
          `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
           VALUES($1,$2,$3,$4,'begun','-infinity','thing',$5,clock_timestamp())`,
          [tenant, environment, A, LENDING, randomUUID()],
        );
      await other();
      const lend = () => {
        const recordId = randomUUID();
        return w
          .press(CREATE, {
            recordId,
            legalEntityId: A,
            relations: {},
            values: { [id('field', 'kite_loan_name')]: 'Kite' },
          })
          .then(
            () => 'saved',
            (error: Error) => error.message,
          );
      };
      assert.match(
        await lend(),
        /does not have/u,
        'the row of another customer',
      );

      const stored = async () =>
        Number(
          (
            await admin.query<{ n: string }>(
              `SELECT count(*) AS n FROM north_star_module."${w.tableOf('kite_loan')}"`,
            )
          ).rows[0]!.n,
        );
      // With a moment between two presses, and without one: a row that is shared all
      // the time is never had alone, so the ending is told "busy" and tried again.
      for (const pause of [500, 200, 50]) {
        await parts.row(A, 'begun');
        const before = await stored();
        let ended = false;
        let tired = false;
        const took: number[] = [];
        const answers: string[] = [];
        /** What was stored by the time the ending counted. */
        let then = 0;
        const people = Array.from({ length: 16 }, async () => {
          for (let after = 0; after < 2;) {
            if (ended) after += 1;
            const from = performance.now();
            answers.push(await lend());
            took.push(performance.now() - from);
            if (!ended)
              await new Promise((resolve) =>
                setTimeout(resolve, pause * (0.5 + Math.random())),
              );
            // They leave off, or a slow machine would keep the row shared for ever.
            while (tired && !ended)
              await new Promise((resolve) => setTimeout(resolve, 50));
          }
        });
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        const from = performance.now();
        let tries = 0;
        for (;;)
          try {
            tries += 1;
            tired = tries > 3;
            await parts.alone(async (client) => {
              await parts.add(client, { company: A, becomes: 'ending' });
              // Behind the lock nobody saves; whoever did is counted here.
              then = await stored();
            });
            break;
          } catch (error) {
            ended = tries > 20;
            assert.ok(!ended, 'it is never had alone');
            assert.match(String(error), /part\.busy|statement timeout/u);
          }
        const waited = performance.now() - from;
        ended = true;
        await Promise.all(people);
        const saved = answers.filter((one) => one === 'saved').length;
        for (const one of answers)
          assert.match(one, /^saved$|“Lending” is ending/u);
        assert.equal(await stored(), then, 'one was saved after the ending');
        assert.equal(then - before, saved);
        assert.ok(answers.length > saved, 'nobody came too late');
        took.sort((a, b) => a - b);
        console.log(
          `# 16 people, ${String(pause)} ms between two presses: ${String(saved)} saved, ${String(answers.length - saved)} told; the ending had it at try ${String(tries)}${tired ? ' (the people left off after the third)' : ''}, after ${waited.toFixed(0)} ms; a press took ${took[took.length >> 1]!.toFixed(0)} ms, the slowest ${took.at(-1)!.toFixed(0)} ms`,
        );
      }
      await other();
      assert.match(await lend(), /is ending/u);
    },
    'part-press-crowd',
    followsRelease(chain as never),
  ));

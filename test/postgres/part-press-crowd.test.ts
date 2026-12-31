// postgres-suite: postgres-990 (estimate 90 s)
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
        `INSERT INTO platform.tenants SELECT (jsonb_populate_record(t,jsonb_build_object('tenant_id',$2::uuid,'slug','other-kites'))).* FROM platform.tenants t WHERE tenant_id=$1`,
        [scope.tenantId, tenant],
      );
      await admin.query(
        `INSERT INTO platform.environments SELECT (jsonb_populate_record(e,jsonb_build_object('tenant_id',$2::uuid,'id',$3::uuid,'environment_id',$3::uuid))).* FROM platform.environments e WHERE tenant_id=$1`,
        [scope.tenantId, tenant, environment],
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
      for (let round = 0; round < 3; round += 1) {
        await parts.row(A, 'begun');
        const before = await stored();
        let ended = false;
        let slowest = 0;
        const answers: string[] = [];
        /** What was stored by the time the ending counted. */
        let then = 0;
        const people = Array.from({ length: 16 }, async () => {
          for (let after = 0; after < 2;) {
            if (ended) after += 1;
            const from = performance.now();
            answers.push(await lend());
            slowest = Math.max(slowest, performance.now() - from);
          }
        });
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        const from = performance.now();
        let tries = 0;
        for (;;)
          try {
            tries += 1;
            await parts.alone(async (client) => {
              await parts.add(client, { company: A, becomes: 'ending' });
              // Behind the lock nobody saves; whoever did is counted here.
              then = await stored();
            });
            break;
          } catch (error) {
            assert.match(String(error), /part\.busy/u);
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
        console.log(
          `# 16 people: ${String(saved)} saved, ${String(answers.length - saved)} told; the ending waited ${waited.toFixed(0)} ms (${String(tries)} tries), the slowest press ${slowest.toFixed(0)} ms`,
        );
      }
      await other();
      assert.match(await lend(), /is ending/u);
    },
    'part-press-crowd',
    followsRelease(chain as never),
  ));

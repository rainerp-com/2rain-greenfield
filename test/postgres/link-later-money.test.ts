// postgres-suite: postgres-675 (estimate 200 s)
/**
 * LINK-SET-LATER S3: what names a record by a link of its own and stands
 * nowhere on the record's (B1): money held for it, and any other record that
 * also names its customer. A job of 102.00 with 50.00 held for it keeps its
 * customer until the money is given back.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages, reasonOf } from '../helpers/link-later-world.js';
import {
  BILL,
  EXTRA,
  HELD,
  JOB,
  MONEY_STEPS,
} from '../helpers/money-asks-design.js';
import { withMoneyWorld } from '../helpers/money-asks-world.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const STEPS: readonly Step[] = [
  ...MONEY_STEPS,
  { name: 'Whom a job is for', draft: () => mayChange(JOB, ['customer']) },
];

test(
  'money held for a job, and what else names it',
  { timeout: 600_000 },
  (t) =>
    withMoneyWorld(
      'link-later-money',
      async (w) => {
        const pages = linkLaterPages({
          run: (actor, body) =>
            w.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              body,
            ),
          gateway: w.runtime.linkChanges,
        });
        const oak = await w.create('party', {
          number: 'C-2',
          name: 'Oak Hill',
        });
        const job = async () => {
          const { id } = await w.priced(
            JOB,
            `Pump ${randomUUID().slice(0, 4)}`,
            [['Repair', '102.00']],
          );
          return { id, at: pages.ask(JOB, 'customer', id, oak) };
        };
        const standing = async (at: Awaited<ReturnType<typeof job>>['at']) => {
          const seen = await pages.look(at);
          return [
            reasonOf(seen),
            seen.kind === 'refused'
              ? (seen.rests?.map(({ record }) => record?.recordId) ?? [])
              : [],
          ];
        };

        await t.test('50.00 held for it, in draft and issued', async () => {
          const { id, at } = await job();
          const draft = await w.draftHold(HELD, id, '50');
          assert.deepEqual(await standing(at), ['paying', [draft]]);
          await w.press(`${HELD}_archive`, await w.onRecord(HELD, draft));
          assert.equal(reasonOf(await pages.look(at)), 'preview');

          const money = await w.receive('50');
          const held = await w.hold(money, id, '50');
          assert.deepEqual(await standing(at), ['paid', [held.id]]);
          // Given back and voided: nothing of him is left on it.
          await w.freeHeld(money, held.id);
          assert.equal(reasonOf(await pages.change(at)), 'changed');
        });

        await t.test(
          'another record of it that names the same one',
          async () => {
            const { id, at } = await job();
            const extra = await w.priced(EXTRA, 'Hose', [['Hose', '5']], {
              job: id,
            });
            assert.deepEqual(await standing(at), ['named', [extra.id]]);
            for (const [type, one] of [
              [`${EXTRA}_lines`, extra.lines[0]!],
              [EXTRA, extra.id],
            ] as const)
              await w.press(`${type}_archive`, await w.onRecord(type, one));
            assert.equal(reasonOf(await pages.look(at)), 'preview');
            // One for somebody else says nothing about whom the job is for.
            await w.priced(EXTRA, 'Lamp', [['Lamp', '5']], {
              job: id,
              customer: await w.create('party', { number: 'C-3', name: 'Elm' }),
            });
            assert.equal(reasonOf(await pages.look(at)), 'preview');
          },
        );

        await t.test('a bill: in draft, issued, void', async () => {
          const { id, at } = await job();
          const bill = (await w.bill(JOB, id))!;
          assert.deepEqual(await standing(at), ['drafted', [bill]]);
          await w.issue(bill);
          assert.deepEqual(await standing(at), ['billed', [bill]]);
          await w.press(
            `${BILL}_action_void`,
            await w.onRecord(BILL, bill, { reason: 'Wrong one' }),
          );
          assert.equal(reasonOf(await pages.change(at)), 'changed');
          assert.deepEqual(await w.amounts((await w.bill(JOB, id))!), [
            '102.00',
          ]);
        });

        await t.test(
          'B3: the issue of held money holds the job first',
          async () => {
            const { id } = await job();
            const money = await w.receive('50');
            const hold = await w.draftHold(HELD, id, '50');
            const reviewed = await w.review(`${HELD}_action_issue`, hold, {
              source: money,
              applicationId: randomUUID(),
            });
            const client = await w.pool.connect();
            let done = false;
            let issued: Promise<unknown>;
            try {
              await client.query('BEGIN');
              await client.query(
                `SELECT FROM north_star_module.${await w.tableOf(JOB)} WHERE record_id=$1 FOR NO KEY UPDATE`,
                [id],
              );
              issued = w.confirm(`${HELD}_action_issue`, reviewed).then(() => {
                done = true;
              });
              await new Promise((later) => setTimeout(later, 1500));
              assert.equal(
                done,
                false,
                'it was issued beside a change of the job',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            await issued;
            assert.equal(done, true);
          },
        );
      },
      STEPS,
    ),
);

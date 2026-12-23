// postgres-suite: postgres-297 (estimate 260 s)
/**
 * STEPS-1 (c): an action also makes a draft or runs the person's own clock.
 * What it would draft is read before the yes, from a run that is undone; the
 * confirmation does exactly that or nothing; the same request sent twice
 * drafts once; without the right to one step nothing happens; nothing is ever
 * taken from stock or issued.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { pressNotes } from '../../apps/web/src/press-notes.js';
import { clicksOn } from '../helpers/happened-world.js';
import { STATE } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  DONE,
  END,
  FINISH,
  PARTS_USED,
  START,
  stepActionsWorld,
} from '../helpers/step-actions-world.js';

const lines = [{ description: 'Filter', qty: '2' }] as const;

test('an action also makes drafts and runs the person’s own clock', async (t) => {
  await withEphemeralPostgres(
    'step-actions',
    async ({ connection, pool }) => {
      const s = await stepActionsWorld(connection, pool, 'step-actions');
      const { w } = s;
      const job = async (name: string, qty = '2') =>
        (await w.order(name, [{ ...lines[0], qty, item: w.item }])).recordId;
      const visit = async (name: string, recordId: string) =>
        (await w.world.create('custom_visit', { name }, { job: recordId }))
          .recordId;
      try {
        await t.test(
          'S1: the review shows both drafts and leaves nothing; one yes makes the slip and the follow-up, and the same request again makes none',
          async () => {
            const id = await job('S1');
            const before = await w.onHand();
            const shown = await s.page('custom_repair_order', PARTS_USED, id);
            assert.equal(shown.statusCode, 200, shown.html);
            assert.match(
              shown.html,
              /2\. This will also prepare a slip for everything still to be taken for this repair order/u,
            );
            assert.match(
              shown.html,
              /1\. This will also make a Follow up from this repair order/u,
            );
            assert.match(shown.html, /data-step-draft="[^"]*stock_slip"/u);
            assert.match(shown.html, />2(?:\.0+)?</u);
            assert.deepEqual(await w.slips(id), [], 'the review made a slip');
            assert.deepEqual(await s.followUps(id), []);
            assert.equal(await s.stateOf('custom_repair_order', id), 'open');

            const prepared = await s.review(PARTS_USED, id);
            const key = randomUUID();
            const done = await s.confirm(PARTS_USED, prepared, key);
            assert.equal(done.outcome, 'done', JSON.stringify(done));
            assert.equal(
              await s.stateOf('custom_repair_order', id),
              'parts_used',
            );
            const slips = await w.slips(id);
            assert.deepEqual(
              slips.map(({ state }) => state),
              [STATE.ready],
              'the slip waits for a person',
            );
            assert.deepEqual(
              (await w.slipLines(slips[0]!.id)).map(({ quantity }) => quantity),
              ['2'],
            );
            assert.equal((await s.followUps(id)).length, 1);
            assert.equal(await w.onHand(), before, 'a step took stock');
            const notes = pressNotes(done.result!.capabilityResult).notes;
            assert.equal(notes.length, 2, JSON.stringify(notes));

            const again = await s.confirm(PARTS_USED, prepared, key);
            assert.equal(again.outcome, 'done', JSON.stringify(again));
            assert.deepEqual(
              pressNotes(again.result!.capabilityResult).notes,
              notes,
            );
            assert.equal((await w.slips(id)).length, 1, 'a second slip');
            assert.equal((await s.followUps(id)).length, 1, 'a second record');
          },
        );

        await t.test(
          'S2: the last step refuses, so there is no slip and the job has not moved; the review says it before the yes',
          async () => {
            const id = await job('S2');
            const prepared = await s.review(PARTS_USED, id);
            assert.ok(prepared.grant, JSON.stringify(prepared.review));
            // Somebody presses Take in the meantime: its slip waits.
            await w.take(id);
            const refused = await s.confirm(PARTS_USED, prepared);
            assert.deepEqual(
              [
                await s.stateOf('custom_repair_order', id),
                (await s.followUps(id)).length,
                (await w.slips(id)).length,
              ],
              ['open', 0, 1],
              'the action went on without its last step',
            );
            assert.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
            assert.match(String(refused.why), /waiting/u);
            const told = await s.page('custom_repair_order', PARTS_USED, id);
            assert.equal(told.statusCode, 422);
            assert.match(told.html, /waiting/u);
          },
        );

        await t.test(
          'S3: a draft that would come out another way than the person read is not made',
          async () => {
            const { recordId: id, lineIds } = await w.order('S3', [
              { ...lines[0], item: w.item },
            ]);
            const prepared = await s.review(PARTS_USED, id);
            const line = await w.world.read(
              'custom_repair_order_lines',
              lineIds[0]!,
            );
            await w.world.invoke('custom_repair_order_lines_update', {
              recordId: line.recordId,
              expectedRevision: line.revision,
              patch: {
                'northstar.app:field.custom_repair_order_lines_qty': '5',
              },
            });
            const answer = await s.confirm(PARTS_USED, prepared);
            assert.deepEqual(
              await w.slips(id),
              [],
              'the slip took what nobody was shown',
            );
            assert.match(answer.outcome, /:stale$|REVISION_CONFLICT/u);
          },
        );

        await t.test(
          'S4: two people confirm the same list at once: one slip, one follow-up',
          async () => {
            const id = await job('S4');
            const [a, b] = await Promise.all([
              s.review(PARTS_USED, id),
              s.review(PARTS_USED, id),
            ]);
            const answers = await Promise.all([
              s.confirm(PARTS_USED, a),
              s.confirm(PARTS_USED, b),
            ]);
            assert.equal(
              answers.filter(({ outcome }) => outcome === 'done').length,
              1,
              JSON.stringify(answers.map(({ outcome }) => outcome)),
            );
            assert.equal((await w.slips(id)).length, 1);
            assert.equal((await s.followUps(id)).length, 1);
          },
        );

        await t.test(
          'S5: starting the visit clocks the person in on its job, ending it clocks them out; clocked in elsewhere stops the visit in words',
          async () => {
            const [first, second] = [await job('S5a'), await job('S5b')];
            const one = await visit('V1', first);
            const two = await visit('V2', second);
            const start = await s.page('custom_visit', START, one);
            assert.equal(start.statusCode, 200, start.html);
            assert.match(
              start.html,
              /This will also clock you in on Repair order S5a when you confirm\./u,
            );
            assert.ok((await start.confirm()).statusCode < 400);
            assert.deepEqual(await s.openClocks(), [first]);
            const elsewhere = await s.page('custom_visit', START, two);
            assert.equal(elsewhere.statusCode, 422, elsewhere.html);
            assert.match(elsewhere.html, /clocked in to/u);
            assert.equal(await s.stateOf('custom_visit', two), 'planned');
            const end = await s.page('custom_visit', END, one);
            assert.match(
              end.html,
              /This will also clock you out of Repair order S5a, where you are clocked in since .* without a note\./u,
            );
            assert.deepEqual(await s.openClocks(), [first]);
            const ended = await end.confirm();
            assert.ok(ended.statusCode < 400, ended.html);
            assert.deepEqual(await s.openClocks(), []);
            assert.equal(await s.stateOf('custom_visit', one), 'ended');
          },
        );

        await t.test(
          'S6: finishing the order bills its lines onto one draft; the amounts are read first, and nothing is issued',
          async () => {
            const id = await s.workOrder('S6', ['120', '30.5']);
            const shown = await s.page('custom_work_order', FINISH, id);
            assert.equal(shown.statusCode, 200, shown.html);
            assert.match(
              shown.html,
              /This will also bill the lines of this work order onto a draft Invoice \(Bill work order\)\. The draft is not issued\./u,
            );
            assert.match(shown.html, /120\.00/u);
            assert.match(shown.html, /30\.50/u);
            assert.deepEqual(
              await s.billed('S6'),
              [],
              'the review drafted a bill',
            );
            const prepared = await s.review(FINISH, id);
            const key = randomUUID();
            for (const time of ['first', 'second'])
              assert.equal(
                (await s.confirm(FINISH, prepared, key)).outcome,
                'done',
                time,
              );
            assert.deepEqual(await s.billed('S6'), [
              {
                amount: '120',
                part: 'S6 1',
                state: 'northstar.app:state.custom_invoice_draft',
              },
              {
                amount: '30.5',
                part: 'S6 2',
                state: 'northstar.app:state.custom_invoice_draft',
              },
            ]);
          },
        );

        await t.test(
          'S8: the same request sent twice makes one record, where the button would make one at each press',
          async () => {
            const id = await job('S8');
            const used = await s.confirm(
              PARTS_USED,
              await s.review(PARTS_USED, id),
            );
            assert.equal(used.outcome, 'done', JSON.stringify(used));
            const [slip] = await w.slips(id);
            await w.post(await w.review(slip!.id));
            const prepared = await s.review(DONE, id);
            const key = randomUUID();
            const answers = [
              await s.confirm(DONE, prepared, key),
              await s.confirm(DONE, prepared, key),
            ];
            assert.equal(
              (await s.followUps(id)).length,
              2,
              'one request made two records',
            );
            assert.deepEqual(
              answers.map(({ outcome }) => outcome),
              ['done', 'done'],
            );
          },
        );

        await t.test(
          'S10: the same buttons pressed by themselves work on a record that shows its hours, and read them back',
          async () => {
            const press = async (type: string, id: string, action: string) => {
              const done = await w.world.invoke(`${type}_${action}`, {
                recordId: id,
                expectedRevision: (await w.world.read(type, id)).revision,
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              const back = done.readBack as {
                values: Record<string, unknown>;
                withheldFieldIds?: readonly string[];
              };
              assert.deepEqual(
                [
                  back.values[`northstar.app:field.${type}_own_hours`],
                  back.withheldFieldIds,
                ],
                ['0.00', undefined],
                'a button pressed by itself hides the hours of its record',
              );
            };
            const id = await job('S10');
            await press('custom_repair_order', id, 'follow_up_generate');
            assert.equal((await s.followUps(id)).length, 1);
            const order = await s.workOrder('S10', ['10']);
            await press('custom_work_order', order, 'invoice_generate');
            assert.equal((await s.billed('S10')).length, 1);
          },
        );

        await t.test(
          'S9: by clicking: the person presses Parts used, reads both drafts and confirms once',
          async () => {
            const id = await job('S9');
            const { o, close: shut } = await clicksOn(w.app.baseUrl);
            try {
              await o.home();
              await o.sidebar('Repair order');
              await o.open('S9');
              await o.press('Parts used');
              const read = await o.text();
              assert.match(read, /1\. This will also make a Follow up/u);
              assert.match(read, /2\. This will also prepare a slip/u);
              assert.match(
                read,
                /All of it is done together, or none of it\./u,
              );
              assert.deepEqual(await w.slips(id), []);
              await o.press('Confirm Parts used');
              const done = await o.text();
              assert.match(done, /Parts used complete\./u);
              assert.match(done, /“Make follow up” was done with it\./u);
              assert.equal((await w.slips(id)).length, 1);
              assert.equal((await s.followUps(id)).length, 1);
              o.assertClean('while the list runs');
            } catch (error) {
              (error as Error).message +=
                '\n' + o.trace().slice(-8).join('\n') + '\n' + (await o.text());
              throw error;
            } finally {
              await shut();
            }
          },
        );

        await t.test(
          'S7: without the right to one step nothing happens, and the review says so',
          async () => {
            const id = await job('S7');
            const prepared = await s.review(PARTS_USED, id);
            assert.ok(prepared.grant);
            await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                WHERE permission_id LIKE '%repair_order_follow_up_generate' AND revoked_at IS NULL`,
            );
            const answer = await s.confirm(PARTS_USED, prepared);
            assert.deepEqual(
              [
                await s.stateOf('custom_repair_order', id),
                (await w.slips(id)).length,
              ],
              ['open', 0],
              'the action went on without the right to one step',
            );
            assert.equal(
              answer.outcome,
              'MODULE_LINKED_STEP_REFUSED:permission',
            );
            const again = await s.review(PARTS_USED, id);
            assert.equal(again.grant, undefined);
            assert.equal(again.review.actionLines?.[0]?.outcome, 'permission');
          },
        );
        const { rows } = await pool.query<{ size: string }>(
          'SELECT pg_database_size(current_database())::text AS size',
        );
        t.diagnostic('database bytes at the end: ' + rows[0]!.size);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});

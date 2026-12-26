// postgres-suite: postgres-661 (estimate 200 s)
/**
 * LINK-SET-LATER S3: what stands on an order when its customer changes. One
 * company of every engine (PAIRS-1): each action pressed on an order keeps the
 * customer in place and is named; taken back, it no longer does. A link that
 * nothing goes by changes beside all of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { NS } from '../agent/agent-world.js';
import { JOB, ORDER } from '../helpers/part-pairs-company.js';
import {
  linkLaterPages,
  mayChange,
  reasonOf,
} from '../helpers/link-later-world.js';
import { pairsReleaseWith, worldOn } from '../helpers/part-pairs-world.js';
import { timeWorld } from '../helpers/time-clock-world.js';

/** What refuses the change while the action stands, and once it is undone. */
const STANDS: Readonly<Record<string, readonly [string, string]>> = {
  bill: ['billed', 'preview'],
  take: ['taken', 'preview'],
  // Used by the one it was booked for, and billed to him.
  handOver: ['out', 'returned'],
  makeJob: ['made', 'preview'],
  fee: ['billed', 'preview'],
};

test('what stands on an order keeps its customer', async (t) => {
  const { authored, release } = pairsReleaseWith([
    mayChange(ORDER, ['customer']) as CustomizationPatch,
    mayChange(JOB, ['worker']) as CustomizationPatch,
  ]);
  const w = await worldOn(authored, await timeWorld('link-later', release));
  const pages = linkLaterPages({
    run: w.time.run,
    gateway: w.world.runtime.linkChanges,
  });
  const party = async (name: string) => {
    const recordId = randomUUID();
    const made = await w.world.invoke('party_create', {
      recordId,
      values: {
        [`${NS}:field.party_name`]: name,
        [`${NS}:field.party_number`]: name,
      },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const oak = await party('Oak Hill');
  const customerOf = async (order: string) =>
    (
      await w.admin.query<{ id: string }>(
        `SELECT ${w.relation(`${ORDER}_customer`)}::text AS id FROM ${w.table(ORDER)} WHERE record_id=$1`,
        [order],
      )
    ).rows[0]!.id;

  await t.test('nothing stands: it changes, and once only', async () => {
    const on = await w.start();
    const at = pages.ask(ORDER, 'customer', on.order, oak);
    const seen = await pages.look(at);
    assert.equal(seen.kind, 'preview', JSON.stringify(seen));
    assert.equal(await customerOf(on.order), on.customer, 'a look wrote it');
    assert.equal(reasonOf(await pages.change(at)), 'changed');
    assert.equal(await customerOf(on.order), oak);
    assert.equal(reasonOf(await pages.change(at)), 'already');
    const { rows } = await w.admin.query<{ changes: unknown }>(
      `SELECT changes FROM platform.trust_business_change_documents
        WHERE record_id=$1 AND action_id=$2`,
      [on.order, `${NS}:operation.${ORDER}_set_customer`],
    );
    assert.equal(rows.length, 1, 'one line in the history');
    assert.match(JSON.stringify(rows[0]!.changes), new RegExp(oak, 'u'));
  });

  for (const action of w.actions) {
    const said = STANDS[action.id];
    if (!said) continue;
    await t.test(`${action.id} stands, then is taken back`, async () => {
      const on = await w.start();
      const at = pages.ask(ORDER, 'customer', on.order, oak);
      await action.press(on);
      assert.equal(reasonOf(await pages.look(at)), said[0]);
      assert.equal(await customerOf(on.order), on.customer);
      await action.undo(on);
      assert.equal(reasonOf(await pages.look(at)), said[1]);
    });
  }
});

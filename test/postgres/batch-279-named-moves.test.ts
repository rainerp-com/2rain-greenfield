// postgres-suite: postgres-775 (estimate 150 s)
/**
 * BATCH-279: LINES-MOVE-1 with CLOCKS-1. Work that a person named while
 * clocking in is a line like any other: while the clock runs it stays, and who
 * is clocked in is told; afterwards it goes to another job with its hours. A
 * repair shop is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { movingButton, movingDraft } from '../helpers/batch-279-lines.js';
import { releaseOf, repairAuthored } from '../helpers/clocks-fixture.js';
import { at, clocksWorld, field } from '../helpers/clocks-world.js';
import {
  applied,
  JOB,
  JOB_ID,
  patch,
  TASK,
  TASK_PARENT,
} from '../helpers/line-host-fixture.js';
import { linesMover } from '../helpers/lines-mover.js';

const before = repairAuthored();
const authored = applied(before, [
  patch(movingDraft(before, JOB_ID, TASK_PARENT) as never),
]);
authored.package = before.package;

test('named work stays while its clock runs, and goes with its hours afterwards', async () => {
  const c = await clocksWorld('batch-279-named-moves', releaseOf(authored));
  const { w } = c;
  const { review, move } = linesMover(
    w.world.runtime,
    movingButton(authored, JOB),
    async (id) => (await w.world.read(JOB, id)).revision,
  );
  const [from, to] = [
    await w.record(JOB, 'Pump'),
    await w.record(JOB, 'Motor'),
  ];
  await w.clock(at('2031-05-06', '08:00'));
  const named = await c.name(w.ana, TASK, from, 'Hunt the rattle');
  assert.equal(named.outcome, 'succeeded', JSON.stringify(named));
  const offer = async () => {
    const shown = await review(from);
    assert.ok(
      shown?.kind === 'refused' && shown.lineMove,
      JSON.stringify(shown),
    );
    return shown.lineMove.lines;
  };
  const [line] = await offer();
  assert.equal(line!.stop, 'somebody is clocked in on it');
  const choice = { lines: [line!.id], into: to };
  assert.match(await move(from, choice), /Ana Ruiz is clocked in on it/u);

  await w.clock(at('2031-05-06', '10:15'));
  await c.stop(w.ana, false);
  assert.equal((await offer())[0]!.stop, null);
  assert.equal(await move(from, choice), 'Moved: 1 line to Motor.');
  const { record, ended } = await c.read('manager', TASK, line!.id);
  assert.equal(ended[field(TASK, 'description')], 'Hunt the rattle');
  assert.ok(JSON.stringify(record).includes(to), 'it stands on the other job');
  assert.equal(
    (
      await w.admin.query(
        `SELECT 1 FROM platform.time_entry_heads WHERE record_id=$1 AND state<>'void' AND ended_at-started_at='2 hours 15 minutes'::interval`,
        [line!.id],
      )
    ).rowCount,
    1,
  );
  assert.deepEqual(
    (await review(from))?.kind === 'refused' ? await offer() : [],
    [],
  );
});

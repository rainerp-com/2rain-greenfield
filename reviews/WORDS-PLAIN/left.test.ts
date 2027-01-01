// READ-WORDS-PLAIN, must 1. Copy to test/postgres/, with "../helpers/...". Red on 8f7ef28ede.
/** A person left with a clock running, on a type that has no "Correct time":
 * the refusal sends the reader to a press that is refused, and the way that
 * does work is not said. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { saidOf } from '../helpers/page-says.js';
import { timeClockRelease } from '../helpers/time-clock-fixture.js';
import { named } from '../helpers/time-correctors.js';
import { DELIVERY, memberships, timeWorld } from '../helpers/time-clock-world.js';

test('a clock of somebody who left: the refusal says a way that works', async (t) => {
  const compiledApplication = timeClockRelease();
  const w = await timeWorld('reader-left', compiledApplication);
  const { ana, ben } = w;
  await w.link(ana);
  await w.link(ben);
  const id = await w.record(DELIVERY, 'Van 9');
  const { entryId } = await w.clockIn(ben, DELIVERY, id);
  await w.admin.query(
    "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
    [ben.principal],
  );
  await memberships(w, ben, []);
  const archive = () =>
    saidOf(
      w.invoke('manager', `${DELIVERY}_archive`, {
        recordId: id,
        expectedRevision: 1,
      }),
    );
  const said = await archive();
  t.diagnostic(said);
  // What the sentence asks of its reader, pressed.
  const told = await saidOf(
    w.clockOut(ana, DELIVERY, id, String(entryId), 1),
  );
  t.diagnostic(told);
  assert.match(told, /Only they can clock out/u);
  const { service, close } = await openCustomizeService({
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
    compiledApplication,
  });
  try {
    // The way that works: "Correct time" is added, and a named person ends it.
    const draft = await service.draft(
      { kind: 'declareTimeCorrections', entity: `${NS}:entity.${DELIVERY}` },
      'visualBuilder',
    );
    assert.ok(draft.status === 'drafted');
    await service.approve(draft.patchId);
    await service.activate(draft.patchId);
    const right = `${NS}:permission.${DELIVERY}_correct_time`;
    await named(w, ana, [[right, DELIVERY]], COMPANY);
    const [row] = await w.entries('manager', DELIVERY, id);
    const from = Date.parse(String(row!.startedAt));
    await w.clock(new Date(from + 3 * 3_600_000).toISOString());
    const wall = (ms: number) =>
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: String(row!.zone),
        dateStyle: 'short',
        timeStyle: 'short',
      })
        .format(new Date(ms))
        .replace(' ', 'T');
    await w.invoke(
      'manager',
      `${DELIVERY}_correct_time`,
      {
        recordId: id,
        arguments: {
          act: 'correct',
          reason: 'Has left',
          entryId,
          entryRevision: 1,
          startedAt: wall(from),
          endedAt: wall(from + 3_600_000),
        },
      },
      randomUUID(),
    );
    assert.equal(await archive(), 'It went.');
  } finally {
    await close();
    await w.close();
  }
  assert.doesNotMatch(said, /Clock out there first/u, 'told to do what only Ben can');
  assert.match(said, /correct/iu, 'the way that works is not said');
});

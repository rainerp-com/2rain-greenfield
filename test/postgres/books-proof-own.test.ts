// postgres-suite: postgres-547 (estimate 114 s)
/**
 * BOOKS-PROOF-1: a row stands only where whoever looks may open that very
 * record today, value by value. The assistant of Ana reads all jobs and a
 * machine with its price, and changes a job of hers and one of Ben's. Ben is
 * kept to his own jobs and from the price: he sees what was done on his job
 * alone, and of what was read for it only what he may read himself.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { TRAIL_ACTS_SOURCE } from '../../packages/canonical-model/src/ai-trail-source.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { person } from '../helpers/books-ask-world.js';
import {
  DID,
  does,
  READ,
  TRAIL_LISTS,
  trailReaders,
} from '../helpers/books-proof-world.js';
import {
  hide,
  JOB,
  MACHINE,
  ownJobs,
  PRICE,
  roleReadsRelease,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

test('who is kept to their own records sees the proof of those alone', async () => {
  const release = roleReadsRelease(
    hide(MACHINE, PRICE),
    ownJobs,
    TRAIL_LISTS.acts as never,
    TRAIL_LISTS.reads as never,
  );
  const w = await roleReadsWorldOf('books-proof-own', release);
  await w.made(
    MACHINE,
    { name: 'Loader', purchase_price: '731.25', sell_price: '900' },
    {},
    w.ana,
    COMPANY,
  );
  const alpha = await w.made(
    JOB,
    { name: 'Alpha', value: '200' },
    { technician: w.ben.worker },
  );
  const bravo = await w.made(
    JOB,
    { name: 'Bravo', value: '3000' },
    { technician: w.ana.worker },
  );
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  // The start gave the demo roles their own names again.
  await w.roleKey(w.ben, 'technician');
  try {
    const { runtime } = app;
    const { list, ofRecord } = trailReaders(runtime);
    const { session, query } = person({ app: runtime } as never, COMPANY, {
      personHeaders: { cookie: `northstar-demo-actor=${w.ana.actor}` },
      approve: () => Promise.resolve(true),
    });
    session.noteRequest('Look at the yard, then name both jobs anew.');
    await query(`${NS}:query.${MACHINE}_list`);
    await query(`${NS}:query.${JOB}_list`);
    for (const [target, name] of [
      [bravo, 'Bravo two'],
      [alpha, 'Alpha two'],
    ])
      await does(session, [
        {
          operationId: `${NS}:operation.${JOB}_update`,
          target,
          patch: { [`${NS}:field.${JOB}_name`]: name },
        },
      ]);
    const ana = await list(DID, COMPANY, w.ana.actor);
    assert.deepEqual(
      ana.map(({ record_name }) => record_name),
      ['Alpha two', 'Bravo two', null],
    );
    const ben = await list(DID, COMPANY, w.ben.actor);
    assert.deepEqual(
      ben.map(({ record_name }) => record_name),
      ['Alpha two'],
      'an act on somebody else’s record was told',
    );
    assert.deepEqual(
      await ofRecord(
        TRAIL_ACTS_SOURCE,
        COMPANY,
        `${NS}:entity.${JOB}`,
        bravo,
        w.ben.actor,
      ),
      [],
    );
    const read = await list(READ, COMPANY, w.ben.actor);
    const text = JSON.stringify(read);
    // His own job as it was read, with its value.
    assert.match(text, /Name: Alpha[^"]*200/u);
    assert.match(text, /Loader/u);
    assert.doesNotMatch(
      text,
      /Bravo|3000|731/u,
      'a value was told that this person may not read',
    );
    assert.match(text, /Not shown to you/u);
    assert.match(
      JSON.stringify(await list(READ, COMPANY, w.ana.actor)),
      /731\.25/u,
    );
  } finally {
    await app.close();
    await w.close();
  }
});

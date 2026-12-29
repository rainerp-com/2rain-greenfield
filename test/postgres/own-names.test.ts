// postgres-suite: postgres-704 (estimate 150 s)
/**
 * OWN-NAMES-1 on PostgreSQL: no sentence names a record to somebody who sees
 * only their own. Ana sees every job, Ben only the ones that name him; both are
 * stopped by the same rules, and only who may open the other job is told which
 * one it is. "Who has it" and "already opened" cannot tell Ben anything: a type
 * with such a step cannot be kept to a role's own records.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  HAS_IT,
  LINKED_JOBS,
  MAIN,
  OPENS,
  sharedJobsRelease,
} from '../helpers/own-names-fixture.js';
import {
  field,
  JOB,
  ownJobs,
  relation,
  shop,
} from '../helpers/role-reads-fixture.js';
import {
  COMPANY,
  roleReadsWorld,
  roleReadsWorldOf,
} from '../helpers/role-reads-world.js';

test('OWN-NAMES-1: a step that takes a record, or opens one, and "only their own" are refused together', () => {
  for (const part of [HAS_IT, OPENS]) {
    assert.equal(shop(...part).said, null, 'the part alone is fine');
    for (const both of [
      [...part, ownJobs],
      [ownJobs, ...part],
    ])
      assert.match(
        String(shop(...both).said),
        /cannot be kept to its own records of Jobs/u,
      );
  }
});

test('OWN-NAMES-1: linked records are named only to who may open them', async (t) => {
  const w = await roleReadsWorld('own-names', ...LINKED_JOBS, ownJobs);
  let made = 0;
  const job = (
    name: string,
    worker?: string,
    main?: string,
    customer?: string,
  ) =>
    w.made(
      JOB,
      { name, value: String(4000 + (made += 1)) },
      {
        ...(worker && { technician: worker }),
        ...(main && { [MAIN]: main }),
        ...(customer && { customer }),
      },
    );
  const press = async (who: typeof w.ben, verb: string, id: string) =>
    assert.equal(
      (await w.act(who, JOB, `action_${verb}`, id)).outcome,
      'succeeded',
    );
  /** All that a refused press tells, as text; the job stays as it was. */
  const refused = async (who: typeof w.ben, verb: string, id: string) => {
    const before = await w.get(w.ana, JOB, id);
    let told = '';
    await assert.rejects(w.act(who, JOB, verb, id), (error: Error) => {
      told = JSON.stringify([error.message, error]);
      return true;
    });
    assert.deepEqual(await w.get(w.ana, JOB, id), before);
    return told;
  };
  const tellsNothing = (told: string, ...hers: readonly string[]) => {
    for (const one of hers)
      assert.ok(!told.includes(one), `another person's job was told: ${told}`);
  };

  await t.test('the jobs that belong to this one', async () => {
    const mine = await job('Alpha', w.ben.worker);
    const hers = await job('Secret part', w.ana.worker, mine);
    const nobodys = await job('Hidden part', undefined, mine);
    const told = await refused(w.ben, 'action_finish', mine);
    assert.match(told, /Alpha waits for something you cannot see\./u);
    tellsNothing(told, 'Secret part', 'Hidden part', hers, nobodys, 'is Open');
    const all = await refused(w.ana, 'action_finish', mine);
    assert.match(all, /Jobs Secret part is Open/u);
    assert.match(all, /Jobs Hidden part is Open/u);

    // One of them is his: that one is named, and that there is more, uncounted.
    await job('Own part', w.ben.worker, mine);
    const some = await refused(w.ben, 'action_finish', mine);
    assert.match(
      some,
      /Jobs Own part is Open, and there is more that you cannot see\./u,
    );
    tellsNothing(some, 'Secret part', 'Hidden part', hers, nobodys);
  });

  await t.test('the job this one belongs to: its stage', async () => {
    const hers = await job('Secret main', w.ana.worker);
    const own = await job('Own main', w.ben.worker);
    const mine = await job('Beta', w.ben.worker, hers);
    const told = await refused(w.ben, 'action_start', mine);
    assert.match(told, /Beta cannot start yet/u);
    tellsNothing(told, 'Secret main', hers, 'is Open');
    assert.match(
      await refused(w.ana, 'action_start', mine),
      /Jobs Secret main is Open, not Done/u,
    );
    assert.match(
      await refused(
        w.ben,
        'action_start',
        await job('Gamma', w.ben.worker, own),
      ),
      /Jobs Own main is Open, not Done/u,
    );
  });

  await t.test('the job this one belongs to: for whom it is', async () => {
    const under = async (name: string, worker: string) => {
      const main = await job(name, worker, undefined, w.ana.worker);
      return {
        main,
        mine: await job('Epsilon', w.ben.worker, main, w.ben.worker),
      };
    };
    const hers = await under('Secret client', w.ana.worker);
    const told = await refused(w.ben, 'action_pause', hers.mine);
    assert.match(told, /Pause is not possible now/u);
    tellsNothing(told, 'Secret client', hers.main);
    assert.match(
      await refused(w.ana, 'action_pause', hers.mine),
      /Secret client/u,
    );
    const own = await under('Own client', w.ben.worker);
    assert.match(await refused(w.ben, 'action_pause', own.mine), /Own client/u);
  });

  await t.test(
    'what was agreed stays: where the other one stands',
    async () => {
      const under = async (worker: string) => {
        const main = await job('Main in work', worker);
        const mine = await job('Delta', w.ben.worker, main);
        await press(w.ana, 'finish', mine);
        await press(w.ana, 'pause', main);
        return mine;
      };
      const mine = await under(w.ana.worker);
      assert.match(
        await refused(w.ben, 'action_reopen', mine),
        /Ask somebody who may open the /u,
      );
      const seen = /No action of the |first use /u;
      assert.match(await refused(w.ana, 'action_reopen', mine), seen);
      assert.match(
        await refused(w.ben, 'action_reopen', await under(w.ben.worker)),
        seen,
      );
    },
  );
});

test('BATCH-287: a record of a type all companies share is named only to who may open its page', async () => {
  const w = await roleReadsWorldOf(
    'own-names-shared',
    sharedJobsRelease(
      (
        JSON.parse(
          readFileSync('apps/web/release/app.authored.json', 'utf8'),
        ) as { package: unknown }
      ).package,
    ),
  );
  // In this company Ben sees every job, in every other only his own.
  await w.alsoHolds(w.ben, 'office', COMPANY);
  const job = async (name: string, links: Record<string, string>) => {
    const recordId = randomUUID();
    const made = await w.invokeAs(w.ana, `${JOB}_create`, {
      recordId,
      values: { [field(`${JOB}_name`)]: name },
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [relation(`${JOB}_${k}`), v]),
      ),
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const opens = async (who: typeof w.ben, recordId: string) =>
    (await w.ask(who, `${JOB}_get`, { recordId })).records.length === 1;
  const warned = async (who: typeof w.ben, recordId: string) =>
    (
      await w.run(who.actor, (view) =>
        w.world.runtime.operationGateway.previewMoveWarnings(
          view,
          `northstar.app:operation.${JOB}_action_pause`,
          recordId,
          COMPANY,
        ),
      )
    ).join(' ');
  const under = async (name: string, worker: string) => {
    const main = await job(name, {
      technician: worker,
      customer: w.ana.worker,
    });
    const mine = await job('Zeta', {
      technician: w.ben.worker,
      customer: w.ben.worker,
      [MAIN]: main,
    });
    return { main, mine };
  };
  const hers = await under('Secret client', w.ana.worker);
  const own = await under('Own client', w.ben.worker);
  assert.equal(await opens(w.ben, hers.main), false);
  assert.equal(await opens(w.ben, own.main), true);

  assert.match(await warned(w.ana, hers.mine), /Secret client/u);
  const told = await warned(w.ben, hers.mine);
  assert.notEqual(told, '');
  assert.ok(
    !told.includes('Secret client'),
    `another person's job was named: ${told}`,
  );
  assert.match(await warned(w.ben, own.mine), /Own client/u);
});

// postgres-suite: postgres-895 (estimate 90 s)
/**
 * SOURCES-MORE-1 on PostgreSQL, the core: a technician who sees only their own
 * jobs. A list over an engine gives them neither the time nor the request on
 * somebody else's job, and no sum, count or tab that tells it. Who asked never
 * decides, and another company's job stands in no list of this one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  APPROVAL_SOURCES,
  APPROVALS,
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import {
  clockOnJobs,
  JOB,
  jobApprovals,
  ownJobs,
  releaseWithGiving,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const ENTRIES = `${N}surface.custom_time_list`;
const DAYS = `${N}surface.custom_time_by_day_list`;
const WAITING = `${N}surface.custom_approvals_list`;

test('a list over an engine keeps a person to their own jobs', async (t) => {
  const w = await roleReadsWorldOf(
    'source-own-records',
    releaseWithGiving(
      ...jobApprovals,
      ownJobs,
      clockOnJobs,
      readyList(TIME_SOURCES.entries),
      readyList(TIME_SOURCES.days),
      readyList(APPROVAL_SOURCES.waiting),
    ),
  );
  const job = (name: string, technician: string, company: string = COMPANY) =>
    w.made(JOB, { name, value: '10' }, { technician }, w.ana, company);
  const [alpha, bravo, elsewhere] = [
    await job('Alpha', w.ben.worker),
    await job('Bravo', w.ana.worker),
    await job('Elsewhere', w.ana.worker, w.companyB),
  ];
  const at = (time: string) => w.clock(`2031-03-04T${time}:00Z`);
  const clocked = async (who: Person, on: string, from: string, to: string) => {
    await at(from);
    await w.clockIn(who, JOB, on);
    await at(to);
    await w.settle();
  };
  // Ana: 2 h on Ben's job, 3 h on her own, 1 h in the other company. Ben: 1 h.
  await clocked(w.ana, alpha, '08:00', '10:00');
  await clocked(w.ana, bravo, '10:00', '13:00');
  await clocked(w.ana, elsewhere, '13:00', '14:00');
  await clocked(w.ben, alpha, '14:00', '15:00');
  const read = (
    who: Person,
    list: string,
    label: string,
    company: string = COMPANY,
  ) =>
    w.run(who.actor, (view) =>
      readSourceView(w.world.runtime.queryGateway, view, list, label, company),
    );
  const hours = ({ totals }: Awaited<ReturnType<typeof read>>) =>
    totals[0]!.sums.map(({ value }) => value);

  await t.test(
    'the time on somebody else’s job is in no row and no sum',
    async () => {
      const all = await read(w.ana, ENTRIES, 'Everybody');
      assert.deepEqual([all.total, hours(all)], [3, ['6']]);
      const his = await read(w.ben, ENTRIES, 'Everybody');
      assert.deepEqual(
        his.rows.map(({ text }) => text[TIME.title]),
        ['Alpha', 'Alpha'],
        'the time on a job that is not his is listed',
      );
      assert.deepEqual([his.total, hours(his)], [2, ['3']]);
    },
  );

  await t.test(
    'nor in the sum of a day, which says that it is not all',
    async () => {
      const days = async (who: Person) =>
        (await read(who, DAYS, 'Everybody')).rows
          .map(({ text }) => [
            text[TIME.person],
            text[TIME.hours],
            text[TIME.leftOut] ? 'not all' : 'all',
          ])
          .sort();
      assert.deepEqual(
        await days(w.ben),
        [
          ['Ana Ruiz', '2 h', 'not all'],
          ['Ben Okafor', '1 h', 'all'],
        ],
        'a day holds the time on a job that is not his',
      );
      // Hers is not whole either: an hour of it was in the other company.
      assert.deepEqual(await days(w.ana), [
        ['Ana Ruiz', '5 h', 'not all'],
        ['Ben Okafor', '1 h', 'all'],
      ]);
    },
  );

  await t.test('another company has its own', async () => {
    const there = await read(w.ana, ENTRIES, 'Everybody', w.companyB);
    assert.deepEqual(
      there.rows.map(({ text }) => text[TIME.title]),
      ['Elsewhere'],
      'a job of another company is listed',
    );
  });

  const ask = (who: Person, recordId: string) =>
    w.run(who.actor, (view) =>
      w.world.runtime.recordApprovals.submit(
        view,
        `${N}operation.${JOB}_action_finish`,
        { recordId, expectedRevision: 1 } as never,
        COMPANY,
      ),
    );
  await ask(w.ana, alpha);
  await ask(w.ana, bravo);

  await t.test('a request on somebody else’s job is not told', async () => {
    const his = await read(w.ben, WAITING, 'All that wait');
    assert.deepEqual(
      his.rows.map(({ text }) => text[APPROVALS.title]),
      ['Alpha'],
      'a request on a job that is not his is listed',
    );
    assert.equal(his.total, 1);
    assert.equal((await read(w.ben, WAITING, 'Mine to decide')).total, 1);
  });

  await t.test('who asked never decides', async () => {
    const hers = await read(w.ana, WAITING, 'All that wait');
    assert.deepEqual(
      hers.rows.map(({ text }) => [
        text[APPROVALS.title],
        text[APPROVALS.mine],
      ]),
      [
        ['Alpha', 'No'],
        ['Bravo', 'No'],
      ],
      'who asked is offered the decision',
    );
  });
});

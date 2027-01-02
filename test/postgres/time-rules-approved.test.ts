// postgres-suite: postgres-799 (estimate 200 s)
/**
 * TIME-RULES-1 on PostgreSQL, through the pages: a reason that never stops the
 * work, and hours that are approved for a week. The clocks are Denver's; weeks
 * begin on Monday. "Glaze firings" is a record type no code names.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { TIME } from '../../packages/canonical-model/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { VISIT } from '../helpers/time-billing-fixture.js';
import {
  CORRECT,
  CORRECT_PERMISSION,
} from '../helpers/time-corrections-fixture.js';
import { readSourceView } from '../helpers/source-lists.js';
import { named } from '../helpers/time-correctors.js';
import {
  DONE,
  POTTER,
  FIRING,
  LOAD,
  RESULT,
  RESULT_OF,
} from '../helpers/time-rules-fixture.js';
import { rulesWorld, type RulesWorld } from '../helpers/time-rules-world.js';
import { outcome } from '../helpers/time-clock-world.js';

let shared: Promise<RulesWorld> | undefined;
const shop = () => (shared ??= rulesWorld('time-rules-approved'));
after(async () => (await shared)?.stop());
const right = (local: string) => [CORRECT_PERMISSION(local), local] as const;
const HOUR = 3600;
const answers = { asks_1: 'Bowls', asks_2: RESULT_OF('even') };

test('a late start and hours over the plan ask for a reason, stop nothing, and are asked once', async () => {
  const s = await shop();
  const { w } = s;
  await w.settle();
  const firing = await s.made(
    FIRING,
    { name: 'Late and long', planned_hours: '3' },
    {},
  );
  await w.clock('2025-04-07T13:40:00Z'); // 07:40
  await s.task(w.ben, FIRING, firing, 'clock_in');
  const late = await s.one(FIRING, firing);
  assert.deepEqual([late.state, late.owed], ['open', ['$late']]);
  // Asked at the clock, on whatever page that person is.
  assert.match(
    (await s.page(w.ben, FIRING, firing)).whole,
    /To be filled in: What kept you\?/u,
  );
  await s.picture(w.ben, firing);
  await w.clock('2025-04-07T15:40:00Z');
  await s.task(w.ben, FIRING, firing, 'clock_out', {
    ...answers,
    asks_late: 'The road was closed',
  });
  const first = await s.one(FIRING, firing);
  assert.equal(first.state, 'closed');
  assert.equal(first.owed, undefined);
  assert.equal(
    (first.said as Record<string, string>).$late,
    'The road was closed',
  );
  assert.match(
    (await s.page(w.ana, FIRING, firing)).text,
    /What kept you\?: The road was closed/u,
  );
  // Back at 10:00: not the first clock of the day, so nobody is late.
  await w.clock('2025-04-07T16:00:00Z');
  await s.task(w.ben, FIRING, firing, 'clock_in');
  // 2:00 and 1:30 are more than the 3:00 planned; without a word it ends too.
  await w.clock('2025-04-07T17:30:00Z');
  await s.picture(w.ben, firing);
  await s.task(w.ben, FIRING, firing, 'clock_out', answers);
  // The plan was passed once; the next one is not asked.
  await w.clock('2025-04-07T18:00:00Z');
  await s.task(w.ben, FIRING, firing, 'clock_in');
  await w.clock('2025-04-07T19:00:00Z');
  await s.picture(w.ben, firing);
  await s.task(w.ben, FIRING, firing, 'clock_out', answers);
  const rows = await w.entries('manager', FIRING, firing);
  assert.deepEqual(
    rows.map((one) => [one.state, one.seconds, one.owed ?? []]),
    [
      ['closed', 2 * HOUR, []],
      ['closed', 1.5 * HOUR, ['$over']],
      ['closed', HOUR, []],
    ],
  );
  // On time exactly at the minute is not late.
  const early = await w.record(FIRING, 'On time');
  await w.clock('2025-04-08T13:00:30Z');
  await s.task(w.ana, FIRING, early, 'clock_in');
  assert.equal((await s.one(FIRING, early)).owed, undefined);
  await s.picture(w.ana, early);
  await s.task(w.ana, FIRING, early, 'clock_out', answers);
});

test('a week is approved: nothing of it is added, changed or taken off, the refusal says who and when, and taking it back needs a reason', async () => {
  const s = await shop();
  const { w } = s;
  await w.settle();
  const visit = await s.visit('Approved week', '64');
  // Monday 6:00 less a break of 0:30, Sunday 23:00 to Monday 01:00 of the next.
  await s.clocked(w.ben, VISIT, visit, '2025-05-05T14:00:00Z', 360);
  await s.clocked(w.ana, VISIT, visit, '2025-05-06T14:00:00Z', 60);
  await s.clocked(w.ben, VISIT, visit, '2025-05-12T05:00:00Z', 120);
  const typed = { period: '2025-05-05' };
  // Without the right there is no such button, whatever is sent.
  assert.equal(
    (await s.button(w.ana, 'approveHours', VISIT, 'list', typed)).asked.status,
    403,
  );
  const drop = await named(w, w.ana, [right(VISIT)]);
  // The week is not over on its Sunday.
  await w.clock('2025-05-11T20:00:00Z');
  const early = await s.button(w.ana, 'approveHours', VISIT, 'list', typed);
  assert.doesNotMatch(early.asked.html, /value="2025-05-05"/u);
  await w.clock('2025-05-13T15:00:00Z');
  const approve = await s.button(w.ana, 'approveHours', VISIT, 'list', {
    ...typed,
    'people.0.person': w.ben.principal,
  });
  // 5.50 h and 2.00 h of Ben; Ana was not chosen.
  assert.match(approve.review.text, /Ben Okafor 2 7\.50 h/u);
  assert.doesNotMatch(approve.review.text, /Ana Ruiz 1/u);
  assert.doesNotMatch(approve.review.text, /CAD|64\.00/u);
  const done = await approve.yes();
  assert.match(done.text, /Ben Okafor 7\.50 h/u);
  // The same yes again approves nothing twice.
  await approve.yes();
  const { rows: kept } = await w.admin.query(
    'SELECT from_day::text AS from, to_day::text AS to, entries, seconds::int FROM platform.time_approvals WHERE tenant_id=$1',
    [w.tenant],
  );
  assert.deepEqual(kept, [
    { from: '2025-05-05', to: '2025-05-11', entries: 2, seconds: 7.5 * HOUR },
  ]);
  const mine = (await w.entries('manager', VISIT, visit)).find(
    (one) => one.principalId === w.ben.principal,
  )!;
  const on = { record: visit, entry: String(mine.entryId) };
  const who =
    /Ana Ruiz approved the hours of that period on 2025-05-13 at 09:00/u;
  for (const [act, more] of [
    [
      'correctTime',
      {
        startedAt: '2025-05-05T08:00',
        endedAt: '2025-05-05T09:00',
        reason: 'No',
      },
    ],
    ['removeTime', { reason: 'No' }],
    ['putBreakBack', { reason: 'No' }],
  ] as const)
    assert.match(
      (await s.button(w.ana, act, VISIT, on, more)).review.text,
      who,
      act,
    );
  // The writer refuses by itself: added, changed, moved into the week, taken off.
  const writes = (args: Record<string, unknown>) =>
    outcome(
      w.invoke(w.ana.actor, CORRECT(VISIT), {
        recordId: visit,
        arguments: { reason: 'No', ...args },
      }),
    );
  const entry = { entryId: mine.entryId, entryRevision: mine.revision };
  const day = (time: string) => `2025-05-07T${time}`;
  for (const args of [
    {
      act: 'add',
      workerRecordId: w.ben.worker,
      startedAt: day('08:00'),
      endedAt: day('09:00'),
    },
    {
      act: 'correct',
      ...entry,
      startedAt: '2025-05-05T08:00',
      endedAt: '2025-05-05T10:00',
    },
    { act: 'remove', ...entry },
    { act: 'breakBack', ...entry },
  ])
    assert.equal(
      await writes(args),
      'timeClock.hoursApproved',
      `an approved hour was changed: ${args.act}`,
    );
  // Added on its own page, the refusal says who and when as well.
  const added = await s.task(w.ana, VISIT, visit, 'add_time', {
    person: w.ben.worker,
    from: day('08:00'),
    to: day('09:00'),
    reason: 'Forgot',
  });
  assert.match(added.text, /Ana Ruiz approved the hours of that period/u);
  // Ana's own hours of that week, and Ben's of the next, are open.
  await s.clocked(w.ben, VISIT, visit, '2025-05-13T16:00:00Z', 60);
  await w.clock('2025-05-14T15:00:00Z');
  const next = (await w.entries('manager', VISIT, visit)).at(-1)!;
  assert.equal(
    await writes({
      act: 'correct',
      entryId: next.entryId,
      entryRevision: next.revision,
      startedAt: day('10:00'),
      endedAt: day('11:00'),
    }),
    'timeClock.hoursApproved',
    'an hour was moved into an approved week',
  );
  // Billed as today: approved hours go on a bill.
  assert.ok((await s.press(VISIT, visit)).documentId);
  // Taken back with a reason, and both stay readable.
  const { rows: ids } = await w.admin.query<{ approval_id: string }>(
    'SELECT approval_id FROM platform.time_approvals WHERE tenant_id=$1',
    [w.tenant],
  );
  const approval = ids[0]!.approval_id;
  const period = '2025-05-05/2025-05-11';
  const bare = await s.button(w.ana, 'takeHoursBack', VISIT, 'list', {
    period,
    approval,
  });
  assert.match(bare.review.text, /Reason/u);
  assert.doesNotMatch(bare.review.html, /data-step-review/u);
  const back = await s.button(w.ana, 'takeHoursBack', VISIT, 'list', {
    period,
    approval,
    reason: 'A day was missing',
  });
  assert.equal((await back.yes()).status, 200);
  assert.equal(await writes({ act: 'breakBack', ...entry }), 'succeeded');
  const again = await s.button(w.ana, 'approveHours', VISIT, 'list', {
    ...typed,
    'people.0.person': 'everybody',
  });
  assert.match(again.review.text, /Ben Okafor 2 8\.00 h/u);
  assert.match(
    again.review.text,
    /Ana Ruiz, 2025-05-14 09:00: A day was missing/u,
  );
  await drop();
});

test('a clock that runs since that week is left out and named; hours that change before the yes are read again', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [right(VISIT)]);
  await w.settle();
  const visit = await s.visit('Still running', '64');
  await s.clocked(w.ana, VISIT, visit, '2025-06-03T14:00:00Z', 60);
  await w.clock('2025-06-08T15:00:00Z'); // Sunday
  await w.clockIn(w.ben, VISIT, visit);
  await w.clock('2025-06-09T15:00:00Z');
  const typed = { period: '2025-06-02', 'people.0.person': 'everybody' };
  const seen = await s.button(w.ana, 'approveHours', VISIT, 'list', typed);
  assert.match(seen.review.text, /still running: Ben Okafor/u);
  // By hand, past the page: the writer looks at the clocks itself.
  const approve = (people: readonly object[]) =>
    outcome(
      w.invoke(w.ana.actor, CORRECT(VISIT), {
        recordId: visit,
        arguments: {
          act: 'approve',
          from: '2025-06-02',
          to: '2025-06-08',
          people,
        },
      }),
    );
  assert.equal(
    await approve([{ principalId: w.ben.principal, entries: 0, seconds: 0 }]),
    'timeClock.clockRuns',
  );
  const [mine] = await w.entries('manager', VISIT, visit);
  assert.equal(
    await outcome(
      w.invoke(w.ana.actor, CORRECT(VISIT), {
        recordId: visit,
        arguments: {
          act: 'correct',
          reason: 'Longer',
          entryId: mine!.entryId,
          entryRevision: mine!.revision,
          startedAt: '2025-06-03T08:00',
          endedAt: '2025-06-03T10:00',
        },
      }),
    ),
    'succeeded',
  );
  assert.doesNotMatch((await seen.yes()).text, /Approved from/u);
  assert.equal(
    await approve([
      { principalId: w.ana.principal, entries: 1, seconds: HOUR },
    ]),
    'timeClock.hoursChanged',
    'other hours were approved than were read',
  );
  // Other days than the company's week are no period.
  assert.equal(
    await outcome(
      w.invoke(w.ana.actor, CORRECT(VISIT), {
        recordId: visit,
        arguments: {
          act: 'approve',
          from: '2025-06-03',
          to: '2025-06-03',
          people: [
            { principalId: w.ana.principal, entries: 1, seconds: 2 * HOUR },
          ],
        },
      }),
    ),
    'timeClock.inputRefused',
  );
  // An approval and a correction at one moment: one comes after the other.
  const [entry] = await w.entries('manager', VISIT, visit);
  const both = await Promise.all([
    approve([{ principalId: w.ana.principal, entries: 1, seconds: 2 * HOUR }]),
    outcome(
      w.invoke(w.ana.actor, CORRECT(VISIT), {
        recordId: visit,
        arguments: {
          act: 'remove',
          reason: 'Not hers',
          entryId: entry!.entryId,
          entryRevision: entry!.revision,
        },
      }),
    ),
  ]);
  assert.equal(
    both.filter((one) => one === 'succeeded').length,
    1,
    JSON.stringify(both),
  );
  await w.settle();
  await drop();
});

test('two companies: hours are approved in one and stay open in the other, and nobody approves where they may not correct', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [right(FIRING)]);
  await w.settle();
  const here = await w.record(FIRING, 'Here');
  const there = await w.record(FIRING, 'There', w.companyB);
  for (const [record, start] of [
    [here, '2025-07-01T12:00:00Z'],
    [there, '2025-07-02T12:00:00Z'],
  ] as const) {
    await w.clock(start);
    const { entryId } = await w.clockIn(w.ben, FIRING, record);
    await w.clock(start.replace('T12', 'T14'));
    // Ben answers nothing here: the clock is ended by his archived record's way.
    const { revision } = await w.world.read(FIRING, record).catch(() => ({
      revision: null,
    }));
    void revision;
    await w.admin.query(
      `INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes)
         VALUES($1,$2,$3,encode(sha256($4::bytea),'hex'),'image/png',$4) ON CONFLICT DO NOTHING`,
      [
        w.tenant,
        w.environment,
        record === here ? COMPANY : w.companyB,
        Buffer.from(record),
      ],
    );
    await w.admin.query(
      `INSERT INTO platform.document_versions(tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,record_id,
           record_revision,field_id,file_name,actor_id,release_id,scan_policy_version)
         SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$3,encode(sha256($4::bytea),'hex'),$5,$6,1,$7,'k.png',$8,p.release_id,'test'
           FROM platform.active_release_pointers p WHERE p.tenant_id=$1`,
      [
        w.tenant,
        w.environment,
        record === here ? COMPANY : w.companyB,
        Buffer.from(record),
        `northstar.app:entity.${FIRING}`,
        record,
        `northstar.app:field.${FIRING}_kiln_picture`,
        w.ben.principal,
      ],
    );
    const ended = await w.invoke(w.ben.actor, `${FIRING}_clock_out`, {
      recordId: record,
      arguments: {
        entryId,
        entryRevision: 1,
        answers: { [DONE]: 'Tiles', [RESULT]: RESULT_OF('cracked') },
      },
    });
    assert.equal(ended.outcome, 'succeeded');
  }
  await w.clock('2025-07-08T15:00:00Z');
  const typed = { period: '2025-06-30', 'people.0.person': 'everybody' };
  const seen = await s.button(w.ana, 'approveHours', FIRING, 'list', typed);
  assert.match(
    seen.review.text,
    /Ben Okafor 1 2\.00 h/u,
    'hours of the other company were approved too',
  );
  assert.equal((await seen.yes()).status, 200);
  const [mine] = await w.entries('manager', FIRING, here);
  const [other] = await w.entries('manager', FIRING, there, w.companyB);
  assert.ok(mine!.approved);
  assert.equal(
    other!.approved,
    undefined,
    'the other company was approved too',
  );
  // Named in the first company only: in the second the button is not there.
  const denied = await s.button(
    w.ana,
    'approveHours',
    FIRING,
    'list',
    typed,
    w.companyB,
  );
  assert.equal(denied.asked.status, 403);
  assert.equal(
    (await outcome(
      w.invoke(w.ana.actor, CORRECT(FIRING), {
        recordId: there,
        arguments: {
          act: 'approve',
          from: '2025-06-30',
          to: '2025-07-06',
          people: [
            { principalId: w.ben.principal, entries: 1, seconds: 2 * HOUR },
          ],
        },
      }),
    )) === 'succeeded',
    false,
    'hours were approved in a company without the right to correct there',
  );
  await drop();
});

test('who sees only their own records approves nobody’s hours and reads none of them', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ben, [right(LOAD)]);
  await w.settle();
  const load = await w.record(LOAD, 'Of somebody else');
  await s.clocked(w.ana, LOAD, load, '2025-07-01T14:00:00Z', 120);
  await w.clock('2025-07-08T15:00:00Z');
  const typed = { period: '2025-06-30', 'people.0.person': 'everybody' };
  const press = () => s.button(w.ben, 'approveHours', LOAD, 'list', typed);
  // With the right alone the form is there.
  assert.match((await press()).review.text, /Ana Ruiz 1 2\.00 h/u);
  await s.role(w.ben, POTTER);
  try {
    const kept = await press();
    assert.equal(
      kept.asked.status,
      403,
      'the hours of everybody were read by who sees only their own records',
    );
    assert.doesNotMatch(
      kept.asked.text + kept.review.text,
      / h\b.*Entries|2\.00 h/u,
    );
  } finally {
    await s.role(w.ben, null);
    await drop();
  }
});

test('a list over clocked time tells the break, the answers and who approved, and takes the break off its days', async () => {
  const s = await shop();
  const { w } = s;
  await w.settle();
  const firing = await w.record(FIRING, 'Told in a list');
  // A list goes back some months from today, so this week is one to come.
  await w.clock('2031-06-02T12:30:00Z'); // 06:30
  await s.task(w.ben, FIRING, firing, 'clock_in');
  // Taken while that clock runs, or it does not end the time.
  await s.picture(w.ben, firing, '2031-06-02T13:00:00Z');
  await w.clock('2031-06-02T18:30:00Z');
  await s.task(w.ben, FIRING, firing, 'clock_out', answers);
  const read = (list: string, who = w.ana, label = 'Everybody') =>
    w.run(who.actor, async (view) => {
      const { rows, totals } = await readSourceView(
        w.world.runtime.queryGateway,
        view,
        `${NS}:surface.custom_${list}_list`,
        label,
        COMPANY,
      );
      const of = rows.filter(({ values }) => values[TIME.day] === '2031-06-02');
      return {
        totals,
        rows: of.map(({ text }) =>
          [TIME.hours, TIME.break, TIME.answers, TIME.owed, TIME.approved].map(
            (column) => text[column] ?? '',
          ),
        ),
      };
    });
  const said = 'Glaze: Even · Kiln picture: added · What came out: Bowls';
  // Six hours less the half one the rule takes off after five.
  assert.deepEqual((await read('time')).rows, [
    ['5.5 h', '0.5 h', said, '', ''],
  ]);
  const drop = await named(w, w.ana, [right(FIRING)]);
  await w.clock('2031-06-09T15:00:00Z');
  const approve = await s.button(w.ana, 'approveHours', FIRING, 'list', {
    period: '2031-06-02',
    'people.0.person': w.ben.principal,
  });
  assert.equal((await approve.yes()).status, 200);
  const told = ['5.5 h', '0.5 h', said, '', 'Ana Ruiz, 2031-06-09 09:00'];
  assert.deepEqual((await read('time')).rows, [told]);
  assert.deepEqual((await read('time', w.ben, 'Mine')).rows, [told]);
  // The record's own Time list says it in the same words, its hours to the cent.
  const page = (await s.page(w.ana, FIRING, firing)).text;
  for (const one of ['5.50 h', '0.50 h', said, told[4]!])
    assert.ok(page.includes(one), `${one} is not in ${page.slice(0, 3000)}`);
  assert.deepEqual((await read('time_by_day')).rows, [
    ['5.5 h', '0.5 h', '', '', ''],
  ]);
  await drop();
});

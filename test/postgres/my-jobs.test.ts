// postgres-suite: postgres-52 (estimate 200 s)
// X17 slice 2 ("Find my work on a phone"): a linked worker's My jobs lists
// only the jobs they are booked on, with their own hours, in the company day.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { id } from '../helpers/dispatch-definition.js';
import {
  bea,
  ivo,
  withMyJobs,
  type MyJobsFixture,
  type Viewer,
} from '../helpers/my-jobs-journey.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';

const day = '2030-11-03'; // US daylight time ends: a 25-hour company day.
const spring = '2031-03-09'; // US daylight time starts: a 23-hour company day.
const at = (instant: string) => new Date(instant).toISOString();

async function serve(f: MyJobsFixture, who: Viewer, target: URL) {
  const response = await fetch(target, { headers: who });
  const html = await response.text();
  return { response, html };
}
const servedRows = (html: string) =>
  [...html.matchAll(/data-record-id="([^"]+)"/gu)].map((m) => m[1]!);

async function createCompany(f: MyJobsFixture, code: string) {
  const companyId = randomUUID();
  const company = await f.world.invoke('legal_entity_create', {
    recordId: companyId,
    relations: {},
    values: {
      [id('field', 'legal_entity_code')]: code,
      [id('field', 'legal_entity_name')]: code,
      [id('field', 'legal_entity_status')]: id(
        'option',
        'legal_entity_status_active',
      ),
      [id('field', 'legal_entity_is_default')]: false,
    },
  });
  assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
  return companyId;
}

async function revoke(f: MyJobsFixture, permission: string) {
  const { rows } = await f.admin.query<{ role_id: string }>(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id',
    [permission],
  );
  assert.ok(rows.length > 0, permission);
  return async () => {
    await f.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])',
      [permission, rows.map((row) => row.role_id)],
    );
  };
}

test('Bea and Ivo open the same My jobs URL and each sees only the jobs they are booked on', async () => {
  await withMyJobs(async (f) => {
    const { job } = f.definition;
    // Bea's diary sorts after twenty other technicians: on the dispatch
    // desk her row is beyond the first resource page.
    for (let i = 0; i < 20; i += 1) await f.worker('Tech ' + String(i));
    const shared = await f.job('Shared visit');
    await f.book(shared, 3, f.workers.bea, day + 'T08:30', day + 'T10:30');
    await f.book(shared, 4, f.workers.ivo, day + 'T08:30', day + 'T10:30');
    const beaOnly = await f.job('Bea only');
    await f.book(beaOnly, 3, f.workers.bea, day + 'T11:00', day + 'T12:00');
    // Two non-overlapping roles on one job, both at 01:30 New York time:
    // once in daylight time (GMT-4) and once after the repeated hour (GMT-5).
    const twoRoles = await f.job('Two roles');
    await f.book(twoRoles, 3, f.workers.bea, day + 'T05:30', day + 'T05:50');
    await f.book(twoRoles, 4, f.workers.bea, day + 'T06:30', day + 'T06:50');
    const heldOnly = await f.job('Held only');
    await f.book(
      heldOnly,
      3,
      f.workers.bea,
      day + 'T13:00',
      day + 'T14:00',
      true,
    );
    // 22:00 to 02:00 New York time: on both company days.
    const overnight = await f.job('Overnight');
    await f.book(
      overnight,
      3,
      f.workers.bea,
      '2030-11-04T03:00',
      '2030-11-04T07:00',
    );
    // A job ID is unique only inside its company: after Bea is booked on a
    // job in company B, company A creates a job (Bea is not booked on it)
    // with the same ID. (A hold on an ID that already repeats is refused,
    // 0050 booking_endpoint; a create after the booking is not.)
    const southId = await createCompany(f, 'SOUTH');
    const inB = await f.job('South visit', southId);
    await f.book(inB, 3, f.workers.bea, day + 'T15:00', day + 'T16:00');
    const twinInA = await f.job('Not hers', COMPANY, inB.recordId);
    assert.equal(twinInA.recordId, inB.recordId);
    const springJob = await f.job('Spring');
    await f.book(
      springJob,
      3,
      f.workers.bea,
      spring + 'T06:30',
      spring + 'T07:30',
    );

    const forIvo = await f.myJobs(ivo, { date: day });
    assert.deepEqual(
      f.rows(forIvo),
      [shared.recordId],
      "Ivo's My jobs listed a job he is not booked on",
    );
    const forBea = await f.myJobs(bea, { date: day });
    const beaRows = f.rows(forBea);
    assert.ok(
      !beaRows.includes(twinInA.recordId),
      "a job Bea is not booked on was listed under another company's booking",
    );
    assert.ok(
      !beaRows.includes(heldOnly.recordId),
      'a held booking was listed as work',
    );
    assert.deepEqual(
      beaRows,
      [
        twoRoles.recordId,
        shared.recordId,
        beaOnly.recordId,
        overnight.recordId,
      ],
      "Bea's jobs were not each listed once, by first start then job",
    );
    const membership = forBea.listCoverage!.membership!;
    assert.equal(membership.zone, 'America/New_York');
    assert.equal(
      Date.parse(membership.end) - Date.parse(membership.start),
      25 * 3_600_000,
    );
    assert.deepEqual(
      membership.hours[shared.recordId],
      [
        {
          slotId: f.definition.personSlots[0],
          state: 'confirmed',
          start: at(day + 'T08:30Z'),
          end: at(day + 'T10:30Z'),
        },
      ],
      "Bea's card showed hours that are not hers",
    );
    assert.deepEqual(
      membership.hours[twoRoles.recordId]?.map((h) => [h.slotId, h.start]),
      [
        [f.definition.personSlots[0], at(day + 'T05:30Z')],
        [f.definition.personSlots[1], at(day + 'T06:30Z')],
      ],
    );
    assert.deepEqual(
      forIvo.listCoverage!.membership!.hours[shared.recordId]?.map(
        (h) => h.slotId,
      ),
      [f.definition.personSlots[1]],
    );
    // Nothing in the answer names the person or the worker record.
    for (const secret of [f.workers.bea, f.principals.bea])
      assert.ok(!JSON.stringify(forBea.listCoverage).includes(secret));
    // A caller cannot name a worker; the membership takes no person.
    await assert.rejects(
      f.myJobs(ivo, { date: day, extra: { recordId: f.workers.bea } }),
      /./,
      'a caller-supplied worker was accepted',
    );

    // Overnight appears on the next company day too; company B reads its own
    // (tenant UTC) calendar and lists Bea's job there.
    assert.deepEqual(f.rows(await f.myJobs(bea, { date: '2030-11-04' })), [
      overnight.recordId,
    ]);
    const south = await f.myJobs(bea, { date: day, company: southId });
    assert.deepEqual(f.rows(south), [inB.recordId]);
    assert.equal(south.listCoverage!.membership!.zone, 'UTC');
    const springDay = await f.myJobs(bea, { date: spring });
    assert.deepEqual(f.rows(springDay), [springJob.recordId]);
    assert.equal(
      Date.parse(springDay.listCoverage!.membership!.end) -
        Date.parse(springDay.listCoverage!.membership!.start),
      23 * 3_600_000,
    );

    // The dispatch desk shows the overnight job on both days, and Bea's row
    // is not on its first resource page; My jobs found her jobs anyway.
    const desk = (date: string, ids?: string[]) =>
      f.app.runtime.entry.run({ headers: bea }, async (view) => {
        const res = await f.app.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: id('query', f.definition.types[2] + '_diary'),
          arguments: {
            resourceWindow: {
              company: COMPANY,
              date,
              slots: f.definition.personSlots,
              ownerFields: [id('field', job + '_name')],
              resourceLabel: id('field', f.definition.types[2] + '_name'),
              filters: {},
              ...(ids ? { ids } : {}),
            },
          },
        });
        return res.resourceWindow!;
      });
    const firstPage = await desk(day);
    assert.ok(firstPage.cursor, 'the desk had one resource page');
    assert.ok(!firstPage.resources.some((r) => r.recordId === f.workers.bea));
    for (const date of [day, '2030-11-04'])
      assert.ok(
        (await desk(date, [f.workers.bea])).segments.some(
          (s) => s.kind === 'booking' && s.ownerId === overnight.recordId,
        ),
        'the overnight job was missing from the desk on ' + date,
      );

    // The same served URL at phone width: compact cards, each viewer's own.
    const target = f.url(day);
    const beaPage = await serve(f, bea, target);
    await serve(f, bea, target);
    const beaAgain = await serve(f, bea, target);
    const ivoPage = await serve(f, ivo, target);
    for (const page of [beaPage, beaAgain, ivoPage])
      assert.equal(page.response.status, 200, page.html.slice(-1500));
    assert.deepEqual(servedRows(beaPage.html), beaRows);
    assert.deepEqual(servedRows(ivoPage.html), [shared.recordId]);
    assert.match(beaPage.html, /data-compact-card="true"/u);
    assert.match(beaPage.html, /data-viewer-filter/u);
    assert.match(
      beaPage.html,
      /data-booked-day="2030-11-03" data-booked-zone="America\/New_York"/u,
    );
    assert.match(beaPage.html, /<input type="date" name="day"/u);
    // The repeated hour reads twice, told apart by its offset.
    assert.match(beaPage.html, />01:30 GMT-4<\/time>/u);
    assert.match(beaPage.html, />01:30 GMT-5<\/time>/u);
    // The overnight job ends on the next date, shown with it.
    assert.match(beaPage.html, />2030-11-04 02:00 GMT-5<\/time>/u);
    const springPage = await serve(f, bea, f.url(spring));
    assert.match(
      springPage.html,
      />01:30 GMT-5<\/time> – <time[^>]*>03:30 GMT-4</u,
    );
    const work = parseServerTiming(
      beaAgain.response.headers.get('server-timing'),
    );
    assert.ok(work);
    assert.ok(
      work.transactions <= 2 &&
        work.statements <= 40 &&
        work.authorization <= 3,
      JSON.stringify(work),
    );

    // Direct links: the card opens the job; the filter is a convenience
    // within existing grants, so Ivo may open Bea's job as before.
    const link = [
      ...beaPage.html.matchAll(/<a class="record-link" href="([^"]+)"/gu),
    ]
      .map((m) => m[1]!.replaceAll('&amp;', '&'))
      .find((href) => href.includes(beaOnly.recordId));
    assert.ok(link, 'the card did not link to its job');
    for (const who of [bea, ivo]) {
      const opened = await serve(f, who, new URL(link, target));
      assert.equal(opened.response.status, 200);
      assert.ok(opened.html.includes('Bea only'));
    }

    // A readable job whose booking detail is denied keeps its row, never its
    // hours, and orders by job alone.
    const restoreDetail = await revoke(
      f,
      id('permission', job + '_booking_detail'),
    );
    const denied = await f.myJobs(bea, { date: day });
    assert.deepEqual(
      [...f.rows(denied)].sort(),
      [...beaRows].sort(),
      'a denied booking detail changed which jobs are listed',
    );
    assert.ok(
      Object.values(denied.listCoverage!.membership!.hours).every(
        (hours) => hours.length === 0,
      ),
      'a denied-detail job showed its hours',
    );
    assert.equal(denied.listCoverage!.membership!.detail, false);
    assert.deepEqual(f.rows(denied), [...beaRows].sort());
    const deniedPage = await serve(f, bea, target);
    assert.match(deniedPage.html, /data-booked-hours="withheld"/u);
    assert.doesNotMatch(deniedPage.html, /data-booked-start/u);
    await restoreDetail();

    // Without the ordinary job read, neither My jobs nor the direct link opens.
    const restoreRead = await revoke(f, id('permission', job + '_read'));
    await assert.rejects(f.myJobs(bea, { date: day }));
    const refused = await serve(f, bea, new URL(link, target));
    assert.ok(!refused.html.includes('Bea only'));
    await restoreRead();
  });
});

test('a My jobs continuation is bound to the live link assignment', async () => {
  await withMyJobs(
    async (f) => {
      const jobs = [];
      for (const [name, start] of [
        ['First', '08:00'],
        ['Second', '09:00'],
        ['Third', '10:00'],
      ] as const) {
        const owner = await f.job(name);
        await f.book(
          owner,
          3,
          f.workers.bea,
          day + 'T' + start,
          day + 'T' + start.replace(':00', ':30'),
        );
        jobs.push(owner.recordId);
      }
      const first = await f.myJobs(bea, { date: day, pageSize: 2 });
      assert.deepEqual(f.rows(first), jobs.slice(0, 2));
      const cursor = first.listCoverage!.nextCursor!;
      assert.ok(cursor);
      assert.deepEqual(
        f.rows(await f.myJobs(bea, { date: day, pageSize: 2, cursor })),
        jobs.slice(2),
      );
      // Unlink and relink the same worker: a new assignment.
      await f.unlink(f.principals.bea);
      await f.link(f.principals.bea, f.workers.bea);
      await assert.rejects(
        f.myJobs(bea, { date: day, pageSize: 2, cursor }),
        /LIST_CURSOR_INVALID|cursor/u,
        'an old cursor continued after the link changed',
      );
      // A served page holding the old continuation starts again, and says so.
      const stale = new URL(f.url(day));
      stale.searchParams.set('after', cursor);
      const restarted = await serve(f, bea, stale);
      assert.equal(restarted.response.status, 200, restarted.html.slice(-1500));
      assert.match(restarted.html, /data-booked-restart/u);
      assert.deepEqual(servedRows(restarted.html), jobs.slice(0, 2));
      const next = /data-booked-next href="([^"]+)"/u.exec(restarted.html);
      assert.ok(next, 'the restarted page offered no continuation');
      const continued = await serve(
        f,
        bea,
        new URL(next[1]!.replaceAll('&amp;', '&'), stale),
      );
      assert.deepEqual(servedRows(continued.html), jobs.slice(2));
      assert.doesNotMatch(continued.html, /data-booked-restart/u);

      // A continuation is bound to its company: carried into company B (same
      // date, same link) it is refused, and the page there starts again.
      const southId = await createCompany(f, 'SOUTH');
      const south = [];
      for (const [name, start] of [
        ['South first', '12:00'],
        ['South second', '13:00'],
        ['South third', '14:00'],
      ] as const) {
        const owner = await f.job(name, southId);
        await f.book(
          owner,
          3,
          f.workers.bea,
          day + 'T' + start,
          day + 'T' + start.replace(':00', ':30'),
        );
        south.push(owner.recordId);
      }
      const inA = await f.myJobs(bea, { date: day, pageSize: 2 });
      const aCursor = inA.listCoverage!.nextCursor!;
      assert.ok(aCursor);
      await assert.rejects(
        f.myJobs(bea, {
          date: day,
          pageSize: 2,
          cursor: aCursor,
          company: southId,
        }),
        /LIST_CURSOR_INVALID|cursor/u,
        "a continuation from one company continued in another company's list",
      );
      const carried = new URL(f.url(day, southId));
      carried.searchParams.set('after', aCursor);
      const southPage = await serve(f, bea, carried);
      assert.equal(southPage.response.status, 200, southPage.html.slice(-1500));
      assert.match(southPage.html, /The list changed, so it starts again\./u);
      assert.deepEqual(servedRows(southPage.html), south.slice(0, 2));

      // A continuation is bound to the day it read. With no date the list
      // reads the company's today; when today moves under an unchanged
      // cursor (here: company B's calendar moves to a zone on another date,
      // as midnight would) the old cursor is refused and the page restarts.
      // Company B gets its own calendar: UTC-12 with the day boundary at the
      // current UTC hour, so today runs ~24 hours ahead of now. Moving it to
      // UTC+12 (same boundary) covers the same instants on the next date.
      const now = Date.now();
      const boundary =
        String(new Date(now).getUTCHours()).padStart(2, '0') + ':00';
      const calendar = randomUUID();
      await f.admin.query(
        'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
        [calendar, f.tenantId, f.environmentId, southId],
      );
      const version = (n: number, zone: string) =>
        f.admin.query(
          'INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,$3,clock_timestamp(),$4,$5)',
          [f.tenantId, calendar, n, zone, boundary],
        );
      await version(1, 'Etc/GMT+12');
      // Three one-hour visits later today (bookings cannot start in the past).
      const today = [];
      for (const lead of [2, 4, 6]) {
        const owner = await f.job('Today +' + String(lead), southId);
        const at = (hours: number) =>
          new Date(now + hours * 3_600_000).toISOString().slice(0, 16);
        await f.book(owner, 4, f.workers.bea, at(lead), at(lead + 1));
        today.push(owner.recordId);
      }
      const before = await f.myJobs(bea, { pageSize: 2, company: southId });
      assert.deepEqual(f.rows(before), today.slice(0, 2));
      const todayCursor = before.listCoverage!.nextCursor!;
      assert.ok(todayCursor);
      await version(2, 'Etc/GMT-12');
      const after = await f.myJobs(bea, { pageSize: 2, company: southId });
      assert.notEqual(
        after.listCoverage!.membership!.date,
        before.listCoverage!.membership!.date,
        'the company day did not move',
      );
      assert.deepEqual(f.rows(after), today.slice(0, 2));
      await assert.rejects(
        f.myJobs(bea, { pageSize: 2, cursor: todayCursor, company: southId }),
        /LIST_CURSOR_INVALID|cursor/u,
        'a continuation from one day continued over the next day',
      );
      const moved = new URL(f.url(day, southId));
      moved.searchParams.delete('day');
      moved.searchParams.set('after', todayCursor);
      const movedPage = await serve(f, bea, moved);
      assert.equal(movedPage.response.status, 200, movedPage.html.slice(-1500));
      assert.match(movedPage.html, /The list changed, so it starts again\./u);
      assert.deepEqual(servedRows(movedPage.html), today.slice(0, 2));

      // An unlinked viewer: no rows, the link-setup explanation, and an old
      // continuation never reaches someone else's diary.
      const fresh = await f.myJobs(bea, { date: day, pageSize: 2 });
      await f.unlink(f.principals.bea);
      const unlinked = await f.myJobs(bea, { date: day });
      assert.deepEqual(f.rows(unlinked), []);
      assert.equal(unlinked.listCoverage!.viewer?.linked, false);
      await assert.rejects(
        f.myJobs(bea, {
          date: day,
          pageSize: 2,
          cursor: fresh.listCoverage!.nextCursor!,
        }),
      );
      const page = await serve(f, bea, f.url(day));
      assert.match(page.html, /data-viewer-unlinked/u);
      assert.deepEqual(servedRows(page.html), []);
      // Linked to another worker, Bea sees that worker's (empty) day.
      await f.link(f.principals.bea, await f.worker('Kai'));
      assert.deepEqual(f.rows(await f.myJobs(bea, { date: day })), []);
    },
    undefined,
    2,
  );
});

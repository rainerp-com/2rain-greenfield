/**
 * FIRST-PAGE-1 on PostgreSQL: the shop with both choices made, and a day that
 * the test sets: what is late on 10 December 2026 is late on every day the
 * test runs.
 */
import assert from 'node:assert/strict';

import type { LateAnswer } from '../../packages/canonical-model/src/step-deadline.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  OFFICE,
  PART,
  ROUND,
  TRADES,
  byPromise,
  helperReads,
  helperRole,
  officePageWithReport,
  officeRole,
  roundsInTwo,
  roundsOut,
  roundsReport,
  technicianPage,
} from './first-page-fixture.js';
import {
  entity,
  JOB,
  MACHINE,
  ownJobs,
  roleReadsRelease,
  TECHNICIAN,
} from './role-reads-fixture.js';
import { roleReadsWorldOf } from './role-reads-world.js';
import type { Person } from './time-clock-world.js';

export type LateList = Extract<LateAnswer, { kind: 'late' }>;
let made: unknown;
/** Once: a report gets an ID of its own each time it is drafted. */
export const firstPageRelease = () =>
  (made ??= roleReadsRelease(
    ...TRADES,
    roundsReport,
    officeRole,
    helperRole,
    ownJobs,
    helperReads,
    byPromise,
    roundsInTwo,
    roundsOut,
    technicianPage,
    officePageWithReport,
  ));
/** What the role of the design may do, by the permissions' own names. */
export const technicianMay = (id: string) =>
  /:permission\.custom_(?:jobs|machines|visits)/u.test(id) ||
  id.includes('northstar.runtime:') ||
  id.includes('legal_entity');

export async function firstPageWorld(
  name: string,
  release = firstPageRelease(),
) {
  const w = await roleReadsWorldOf(name, release);
  // The company's day is the test's; everything else of the calendar stays.
  await w.admin.query(
    `CREATE TABLE public.first_page_day (day date NOT NULL);
     GRANT SELECT ON public.first_page_day TO PUBLIC;
     INSERT INTO public.first_page_day VALUES (DATE '2026-12-10');
     ALTER FUNCTION platform.business_calendar_read(uuid) RENAME TO business_calendar_read_stored;
     CREATE FUNCTION platform.business_calendar_read(company uuid)
     RETURNS TABLE (calendar_id uuid, version integer, effective_from timestamptz, time_zone text,
       business_day_boundary time without time zone, week_start smallint, fiscal_year_start_month smallint,
       business_day date)
     LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
       SELECT c.calendar_id, c.version, c.effective_from, c.time_zone, c.business_day_boundary, c.week_start,
              c.fiscal_year_start_month, (SELECT day FROM public.first_page_day)
         FROM platform.business_calendar_read_stored(company) c $$;
     GRANT EXECUTE ON FUNCTION platform.business_calendar_read(uuid) TO PUBLIC;`,
  );
  const today = (day: string) =>
    w.admin.query('UPDATE public.first_page_day SET day = $1', [day]);
  /** When every change of a record was made, at noon of that day; its last
   * one alone when `last` is said. */
  const changedOn = async (
    local: string,
    recordId: string,
    day: string,
    last = false,
  ) => {
    const client = await w.admin.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      const { rowCount } = await client.query(
        `UPDATE platform.trust_business_change_documents d
            SET recorded_at = (SELECT ($3::date + time '12:00') AT TIME ZONE c.time_zone
                                 FROM platform.business_calendar_versions c WHERE c.tenant_id = d.tenant_id LIMIT 1)
          WHERE d.record_type = $1 AND d.record_id = $2
            AND (NOT $4 OR d.revision = (SELECT max(o.revision) FROM platform.trust_business_change_documents o
                  WHERE o.record_type = $1 AND o.record_id = $2))`,
        [entity(local), recordId, day, last],
      );
      assert.ok(rowCount, 'no change of the record is stored');
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  const late = (who: Person, company: string = COMPANY): Promise<LateAnswer> =>
    w.run(who.actor, (view) =>
      w.world.runtime.stepLate.read(view, { company }),
    );
  const lateList = async (who: Person, company?: string): Promise<LateList> => {
    const answer = await late(who, company);
    assert.ok(answer.kind === 'late', JSON.stringify(answer));
    return answer;
  };
  /** A round that began on this day. */
  const round = async (label: string, began: string, more = {}) => {
    const id = await w.made(ROUND, { name: label, ...more });
    await changedOn(ROUND, id, began);
    return id;
  };
  return { ...w, today, changedOn, late, lateList, round };
}
export type FirstPageWorld = Awaited<ReturnType<typeof firstPageWorld>>;
/** The rows of one part, as “title: due, days late”. */
export const told = (rows: LateList['late']) =>
  rows.map(
    ({ title, dueOn, daysLate }) =>
      `${title}: ${dueOn ?? '-'}, ${String(daysLate)}`,
  );
export { COMPANY, JOB, MACHINE, OFFICE, PART, ROUND, TECHNICIAN };

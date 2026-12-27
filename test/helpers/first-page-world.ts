/**
 * FIRST-PAGE-1 on PostgreSQL: the shop with both choices made, and a day that
 * the test sets: what is late on 10 December 2026 is late on every day the
 * test runs.
 */
import assert from 'node:assert/strict';

import { firstPageChoices } from '../../packages/canonical-model/src/first-page.js';
import {
  STEP_DUE,
  STEP_GAPS,
} from '../../packages/canonical-model/src/step-deadline-source.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  CALL,
  callsHelper,
  HELPER,
  helperKeeps,
  MORE,
  MORE_DAYS,
  OFFICE,
  PRICES,
  urgentPart,
  PART,
  ROUND,
  TRADES,
  LATE_LIST,
  lateList,
  byPromise,
  helperReads,
  helperRole,
  officePageWithReport,
  officeRole,
  roundsInTwo,
  roundsOut,
  roundsReport,
  surface,
  technicianPage,
} from './first-page-fixture.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  ownJobs,
  relation,
  roleReadsRelease,
  TECHNICIAN,
} from './role-reads-fixture.js';
import { roleReadsWorldOf } from './role-reads-world.js';
import { readSourceView, type ReadRow } from './source-lists.js';
import type { Person } from './time-clock-world.js';

const listColumns = (authored: Record<string, unknown>, list: string) =>
  (
    authored.surfaces as {
      readonly surfaceId: string;
      readonly list?: { readonly columns: readonly { columnId: string }[] };
    }[]
  )
    .find((one) => one.surfaceId === surface(list))!
    .list!.columns.map(({ columnId }) => columnId);
/** BATCH-271: a view of the calls cut by a field of the machine each links to,
 * which the helper does not see. */
const CONDITION = field(`${MACHINE}_condition`);
export const WORN = `northstar.app:option.${MACHINE}_condition_worn`;
const callsOfWornMachines: readonly unknown[] = [
  {
    kind: 'addField',
    entity: entity(MACHINE),
    field: { label: 'Condition', type: 'choice', options: ['Good', 'Worn'] },
  },
  {
    kind: 'addLink',
    entity: entity(CALL),
    label: 'Machine',
    target: entity(MACHINE),
    required: false,
  },
  (authored: Record<string, unknown>) => ({
    kind: 'saveListView',
    surface: surface(`${CALL}_list`),
    label: 'About worn machines',
    // Every column the list has.
    columns: listColumns(authored, `${CALL}_list`),
    sort: [],
    filters: [
      { link: relation(`${CALL}_machine`), field: CONDITION, values: ['Worn'] },
    ],
  }),
];
const conditionHidden = {
  kind: 'declareRoleReads',
  roleKey: HELPER,
  entity: entity(MACHINE),
  hiddenFields: [CONDITION],
};
const callsPart = (authored: Record<string, unknown>): string =>
  firstPageChoices(authored).find(
    ({ label }) => label === 'Number of records: Calls, About worn machines',
  )!.value;

/** A role the shipped application has. */
export const DRIVER = 'mechanic-driver';
/** The list “Late” as one answer: its three views, as this person reads them. */
interface LateRow {
  readonly entityId: string | undefined;
  readonly recordId: string | undefined;
  readonly title: string;
  readonly stage: string | null;
  readonly dueOn: string | null;
  readonly daysLate: number | null;
  readonly began: string | null;
  readonly gap: 'noDate' | 'noBegin' | 'noDay' | null;
  /** The date a row lacks, as the page calls it. */
  readonly fieldLabel?: string;
  readonly place?: string;
}
type LateAnswer =
  | {
      readonly kind: 'late';
      readonly counts: Readonly<Record<'late' | 'today' | 'unknown', number>>;
      readonly late: readonly LateRow[];
      readonly dueToday: readonly LateRow[];
      readonly unknown: readonly LateRow[];
      /** The page says that something is left out. */
      readonly withheld: boolean;
    }
  | { readonly kind: 'unavailable' | 'narrow' };
export type LateList = Extract<LateAnswer, { kind: 'late' }>;
const lateRow = ({ entityId, recordId, values, text }: ReadRow): LateRow => {
  const said = (columnId: string) =>
    (values[columnId] as string | null | undefined) ?? null;
  const gap = said(STEP_DUE.gap);
  const fieldLabel = /^“(.+?)” is empty/u.exec(text[STEP_DUE.gap] ?? '')?.[1];
  const place = said(STEP_DUE.place);
  const late = said(STEP_DUE.late);
  return {
    entityId,
    recordId,
    title: said(STEP_DUE.title) ?? '',
    stage: text[STEP_DUE.stage] ?? null,
    dueOn: said(STEP_DUE.due),
    daysLate: late === null ? null : Number(late),
    began: said(STEP_DUE.since),
    gap:
      gap === null
        ? null
        : gap === STEP_GAPS.noBegin
          ? 'noBegin'
          : gap === STEP_GAPS.noDay
            ? 'noDay'
            : 'noDate',
    ...(fieldLabel && { fieldLabel }),
    ...(place && { place }),
  };
};
/** What is late in a company, read from the list by whoever holds the view. */
export async function readLate(
  gateway: Parameters<typeof readSourceView>[0],
  view: Parameters<typeof readSourceView>[1],
  company: string,
): Promise<LateAnswer> {
  const read = (label: string) =>
    readSourceView(gateway, view, LATE_LIST, label, company);
  try {
    const late = await read('Late');
    const today = await read('Due today');
    const unknown = await read('Not known');
    return {
      kind: 'late',
      counts: {
        late: late.total,
        today: today.total,
        unknown: unknown.total,
      },
      late: late.rows.map(lateRow),
      dueToday: today.rows.map(lateRow),
      unknown: unknown.rows.map(lateRow),
      withheld: late.partly,
    };
  } catch (error) {
    const { name, code } = error as { name?: string; code?: string };
    if (code === 'SOURCE_LIST_TOO_MANY') return { kind: 'narrow' };
    if (
      name === 'SemanticQueryPolicyDeniedError' ||
      name === 'MalformedLegalEntityScopeArgumentError'
    )
      return { kind: 'unavailable' };
    throw error;
  }
}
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
    lateList,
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
      readLate(w.world.runtime.queryGateway, view, company),
    );
  /** The first page of what is late, as one request reads it. */
  const latePage = (who: Person, company: string = COMPANY) =>
    w.run(who.actor, (view) =>
      readSourceView(
        w.world.runtime.queryGateway,
        view,
        LATE_LIST,
        'Late',
        company,
      ),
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
  /** Where a record is stored: its table, that table's columns, its row. */
  const storedAt = async (pattern: string) => {
    const { rows: tables } = await w.admin.query<{
      name: string;
      id: string;
      columns: string[];
    }>(
      `SELECT t.tablename AS name, max(k.attname) AS id,
              (SELECT array_agg(a.attname::text ORDER BY a.attnum) FROM pg_attribute a
                WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '') AS columns
         FROM pg_tables t
         JOIN pg_class c ON c.oid = ('north_star_module.' || quote_ident(t.tablename))::regclass
         JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
         JOIN pg_attribute k ON k.attrelid = c.oid AND k.attnum = ANY(i.indkey)
          AND k.attname NOT IN ('tenant_id', 'environment_id', 'legal_entity_id')
        WHERE t.schemaname = 'north_star_module' GROUP BY t.tablename, c.oid HAVING count(*) = 1`,
    );
    let at: (typeof tables)[number] | undefined;
    let row: Record<string, unknown> = {};
    for (const one of tables) {
      const found = await w.admin
        .query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${one.name} WHERE ${one.id}::text = $1`,
          [pattern],
        )
        .catch(() => ({ rows: [] }));
      if (found.rows[0]) [at, row] = [one, found.rows[0]];
    }
    assert.ok(at, 'the record is stored nowhere');
    return { ...at, row };
  };
  /** So many more records as this one, each with the change that made it, in
   * this stage or in the one it stands in. */
  const copies = async (
    local: string,
    pattern: string,
    n: number,
    stage?: string,
  ) => {
    const { name, id, columns, row } = await storedAt(pattern);
    const stageColumn = columns.find((one) =>
      String(row[one]).startsWith(`northstar.app:state.${local}_`),
    );
    const { rows: named } = await w.admin.query<{ column: string }>(
      `SELECT a.attname::text AS column FROM pg_attribute a
        WHERE a.attrelid = 'platform.trust_business_change_documents'::regclass AND a.attnum > 0
          AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity = ''`,
    );
    const documents = named.map(({ column }) => column);
    const own: Record<string, string> = {
      change_document_id: 'gen_random_uuid()',
      invocation_id: 'gen_random_uuid()',
      domain_event_id: 'gen_random_uuid()',
      outbox_id: 'gen_random_uuid()',
      record_id: 'm.id::text',
    };
    const client = await w.admin.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      await client.query('DROP TABLE IF EXISTS made_records');
      await client.query(
        `CREATE TEMP TABLE made_records AS SELECT gen_random_uuid() AS id FROM generate_series(1, ${String(n)})`,
      );
      await client.query(
        `INSERT INTO north_star_module.${name} (${columns.map((c) => `"${c}"`).join(',')})
         SELECT ${columns.map((c) => (c === id ? 'm.id' : c === stageColumn && stage ? `'${stage}'` : `r."${c}"`)).join(',')}
           FROM made_records m CROSS JOIN north_star_module.${name} r WHERE r.${id} = $1`,
        [pattern],
      );
      await client.query(
        `INSERT INTO platform.trust_business_change_documents (${documents.join(',')})
         SELECT ${documents.map((c) => own[c] ?? `d.${c}`).join(',')}
           FROM made_records m CROSS JOIN platform.trust_business_change_documents d
          WHERE d.record_type = $1 AND d.record_id = $2`,
        [entity(local), pattern],
      );
      await client.query('ANALYZE platform.trust_business_change_documents');
      await client.query(`ANALYZE north_star_module.${name}`);
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  /** Every record of a type is put away. */
  const clear = async (local: string) => {
    const { records } = await w.list(w.ana, local);
    for (const { recordId } of records)
      await w.act(w.ana, local, 'archive', recordId);
  };
  return {
    ...w,
    today,
    changedOn,
    late,
    lateList,
    latePage,
    round,
    storedAt,
    copies,
    clear,
  };
}
/** The shop with a type whose name is kept from a role, twelve stages, and a
 * page of a view and a sum for the helper and the office. */
let more: unknown;
export const widerRelease = () => {
  const page = (roleKey: string) => (authored: Record<string, unknown>) => ({
    kind: 'declareFirstPage',
    roleKey,
    parts: [
      urgentPart(authored),
      callsPart(authored),
      PRICES,
      PART.machines,
      PART.jobs,
      PART.jobsList,
      PART.late,
    ],
  });
  return (more ??= roleReadsRelease(
    ...TRADES,
    ...MORE,
    ...callsOfWornMachines,
    officeRole,
    callsHelper,
    ownJobs,
    ...helperKeeps,
    conditionHidden,
    byPromise,
    roundsInTwo,
    roundsOut,
    ...MORE_DAYS,
    lateList,
    technicianPage,
    page(OFFICE),
    page(HELPER),
    // A third one, of a list the technician may not open.
    { kind: 'declareFirstPage', roleKey: DRIVER, parts: [PART.roundsList] },
  ));
};

export type FirstPageWorld = Awaited<ReturnType<typeof firstPageWorld>>;
/** The rows of one part, as “title: due, days late”. */
export const told = (rows: LateList['late']) =>
  rows.map(
    ({ title, dueOn, daysLate }) =>
      `${title}: ${dueOn ?? '-'}, ${String(daysLate)}`,
  );
export { COMPANY, JOB, MACHINE, OFFICE, PART, ROUND, TECHNICIAN };

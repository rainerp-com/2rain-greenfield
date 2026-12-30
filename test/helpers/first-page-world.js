"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TECHNICIAN = exports.ROUND = exports.PART = exports.OFFICE = exports.MACHINE = exports.JOB = exports.COMPANY = exports.told = exports.widerRelease = exports.technicianMay = exports.firstPageRelease = exports.DRIVER = exports.WORN = void 0;
exports.readLate = readLate;
exports.firstPageWorld = firstPageWorld;
/**
 * FIRST-PAGE-1 on PostgreSQL: the shop with both choices made, and a day that
 * the test sets: what is late on 10 December 2026 is late on every day the
 * test runs.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const first_page_js_1 = require("../../packages/canonical-model/src/first-page.js");
const step_deadline_source_js_1 = require("../../packages/canonical-model/src/step-deadline-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
Object.defineProperty(exports, "COMPANY", { enumerable: true, get: function () { return agent_world_js_1.COMPANY; } });
const first_page_fixture_js_1 = require("./first-page-fixture.js");
Object.defineProperty(exports, "OFFICE", { enumerable: true, get: function () { return first_page_fixture_js_1.OFFICE; } });
Object.defineProperty(exports, "PART", { enumerable: true, get: function () { return first_page_fixture_js_1.PART; } });
Object.defineProperty(exports, "ROUND", { enumerable: true, get: function () { return first_page_fixture_js_1.ROUND; } });
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
Object.defineProperty(exports, "JOB", { enumerable: true, get: function () { return role_reads_fixture_js_1.JOB; } });
Object.defineProperty(exports, "MACHINE", { enumerable: true, get: function () { return role_reads_fixture_js_1.MACHINE; } });
Object.defineProperty(exports, "TECHNICIAN", { enumerable: true, get: function () { return role_reads_fixture_js_1.TECHNICIAN; } });
const role_reads_world_js_1 = require("./role-reads-world.js");
const source_lists_js_1 = require("./source-lists.js");
const listColumns = (authored, list) => authored.surfaces
    .find((one) => one.surfaceId === (0, first_page_fixture_js_1.surface)(list))
    .list.columns.map(({ columnId }) => columnId);
/** BATCH-271: a view of the calls cut by a field of the machine each links to,
 * which the helper does not see. */
const CONDITION = (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_condition`);
exports.WORN = `northstar.app:option.${role_reads_fixture_js_1.MACHINE}_condition_worn`;
const callsOfWornMachines = [
    {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
        field: { label: 'Condition', type: 'choice', options: ['Good', 'Worn'] },
    },
    {
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(first_page_fixture_js_1.CALL),
        label: 'Machine',
        target: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
        required: false,
    },
    (authored) => ({
        kind: 'saveListView',
        surface: (0, first_page_fixture_js_1.surface)(`${first_page_fixture_js_1.CALL}_list`),
        label: 'About worn machines',
        // Every column the list has.
        columns: listColumns(authored, `${first_page_fixture_js_1.CALL}_list`),
        sort: [],
        filters: [
            { link: (0, role_reads_fixture_js_1.relation)(`${first_page_fixture_js_1.CALL}_machine`), field: CONDITION, values: ['Worn'] },
        ],
    }),
];
const conditionHidden = {
    kind: 'declareRoleReads',
    roleKey: first_page_fixture_js_1.HELPER,
    entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
    hiddenFields: [CONDITION],
};
const callsPart = (authored) => (0, first_page_js_1.firstPageChoices)(authored).find(({ label }) => label === 'Number of records: Calls, About worn machines').value;
/** A role the shipped application has. */
exports.DRIVER = 'mechanic-driver';
const lateRow = ({ entityId, recordId, values, text }) => {
    const said = (columnId) => values[columnId] ?? null;
    const gap = said(step_deadline_source_js_1.STEP_DUE.gap);
    const fieldLabel = /^“(.+?)” is empty/u.exec(text[step_deadline_source_js_1.STEP_DUE.gap] ?? '')?.[1];
    const place = said(step_deadline_source_js_1.STEP_DUE.place);
    const late = said(step_deadline_source_js_1.STEP_DUE.late);
    return {
        entityId,
        recordId,
        title: said(step_deadline_source_js_1.STEP_DUE.title) ?? '',
        stage: text[step_deadline_source_js_1.STEP_DUE.stage] ?? null,
        dueOn: said(step_deadline_source_js_1.STEP_DUE.due),
        daysLate: late === null ? null : Number(late),
        began: said(step_deadline_source_js_1.STEP_DUE.since),
        gap: gap === null
            ? null
            : gap === step_deadline_source_js_1.STEP_GAPS.noBegin
                ? 'noBegin'
                : gap === step_deadline_source_js_1.STEP_GAPS.noDay
                    ? 'noDay'
                    : 'noDate',
        ...(fieldLabel && { fieldLabel }),
        ...(place && { place }),
    };
};
/** What is late in a company, read from the list by whoever holds the view. */
async function readLate(gateway, view, company) {
    const read = (label) => (0, source_lists_js_1.readSourceView)(gateway, view, first_page_fixture_js_1.LATE_LIST, label, company);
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
    }
    catch (error) {
        const { name, code } = error;
        if (code === 'SOURCE_LIST_TOO_MANY')
            return { kind: 'narrow' };
        if (name === 'SemanticQueryPolicyDeniedError' ||
            name === 'MalformedLegalEntityScopeArgumentError')
            return { kind: 'unavailable' };
        throw error;
    }
}
let made;
/** Once: a report gets an ID of its own each time it is drafted. */
const firstPageRelease = () => (made ??= (0, role_reads_fixture_js_1.roleReadsRelease)(...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.roundsReport, first_page_fixture_js_1.officeRole, first_page_fixture_js_1.helperRole, role_reads_fixture_js_1.ownJobs, first_page_fixture_js_1.helperReads, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.roundsInTwo, first_page_fixture_js_1.roundsOut, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage, first_page_fixture_js_1.officePageWithReport));
exports.firstPageRelease = firstPageRelease;
/** What the role of the design may do, by the permissions' own names. */
const technicianMay = (id) => /:permission\.custom_(?:jobs|machines|visits)/u.test(id) ||
    id.includes('northstar.runtime:') ||
    id.includes('legal_entity');
exports.technicianMay = technicianMay;
async function firstPageWorld(name, release = (0, exports.firstPageRelease)()) {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)(name, release);
    // The company's day is the test's; everything else of the calendar stays.
    await w.admin.query(`CREATE TABLE public.first_page_day (day date NOT NULL);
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
     GRANT EXECUTE ON FUNCTION platform.business_calendar_read(uuid) TO PUBLIC;`);
    const today = (day) => w.admin.query('UPDATE public.first_page_day SET day = $1', [day]);
    /** When every change of a record was made, at noon of that day; its last
     * one alone when `last` is said. */
    const changedOn = async (local, recordId, day, last = false) => {
        const client = await w.admin.connect();
        try {
            await client.query("SET session_replication_role = 'replica'");
            const { rowCount } = await client.query(`UPDATE platform.trust_business_change_documents d
            SET recorded_at = (SELECT ($3::date + time '12:00') AT TIME ZONE c.time_zone
                                 FROM platform.business_calendar_versions c WHERE c.tenant_id = d.tenant_id LIMIT 1)
          WHERE d.record_type = $1 AND d.record_id = $2
            AND (NOT $4 OR d.revision = (SELECT max(o.revision) FROM platform.trust_business_change_documents o
                  WHERE o.record_type = $1 AND o.record_id = $2))`, [(0, role_reads_fixture_js_1.entity)(local), recordId, day, last]);
            strict_1.default.ok(rowCount, 'no change of the record is stored');
        }
        finally {
            await client.query("SET session_replication_role = 'origin'");
            client.release();
        }
    };
    const late = (who, company = agent_world_js_1.COMPANY) => w.run(who.actor, (view) => readLate(w.world.runtime.queryGateway, view, company));
    /** The first page of what is late, as one request reads it. */
    const latePage = (who, company = agent_world_js_1.COMPANY) => w.run(who.actor, (view) => (0, source_lists_js_1.readSourceView)(w.world.runtime.queryGateway, view, first_page_fixture_js_1.LATE_LIST, 'Late', company));
    const lateList = async (who, company) => {
        const answer = await late(who, company);
        strict_1.default.ok(answer.kind === 'late', JSON.stringify(answer));
        return answer;
    };
    /** A round that began on this day. */
    const round = async (label, began, more = {}) => {
        const id = await w.made(first_page_fixture_js_1.ROUND, { name: label, ...more });
        await changedOn(first_page_fixture_js_1.ROUND, id, began);
        return id;
    };
    /** Where a record is stored: its table, that table's columns, its row. */
    const storedAt = async (pattern) => {
        const { rows: tables } = await w.admin.query(`SELECT t.tablename AS name, max(k.attname) AS id,
              (SELECT array_agg(a.attname::text ORDER BY a.attnum) FROM pg_attribute a
                WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '') AS columns
         FROM pg_tables t
         JOIN pg_class c ON c.oid = ('north_star_module.' || quote_ident(t.tablename))::regclass
         JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
         JOIN pg_attribute k ON k.attrelid = c.oid AND k.attnum = ANY(i.indkey)
          AND k.attname NOT IN ('tenant_id', 'environment_id', 'legal_entity_id')
        WHERE t.schemaname = 'north_star_module' GROUP BY t.tablename, c.oid HAVING count(*) = 1`);
        let at;
        let row = {};
        for (const one of tables) {
            const found = await w.admin
                .query(`SELECT * FROM north_star_module.${one.name} WHERE ${one.id}::text = $1`, [pattern])
                .catch(() => ({ rows: [] }));
            if (found.rows[0])
                [at, row] = [one, found.rows[0]];
        }
        strict_1.default.ok(at, 'the record is stored nowhere');
        return { ...at, row };
    };
    /** So many more records as this one, each with the change that made it, in
     * this stage or in the one it stands in. */
    const copies = async (local, pattern, n, stage) => {
        const { name, id, columns, row } = await storedAt(pattern);
        const stageColumn = columns.find((one) => String(row[one]).startsWith(`northstar.app:state.${local}_`));
        const { rows: named } = await w.admin.query(`SELECT a.attname::text AS column FROM pg_attribute a
        WHERE a.attrelid = 'platform.trust_business_change_documents'::regclass AND a.attnum > 0
          AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity = ''`);
        const documents = named.map(({ column }) => column);
        const own = {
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
            await client.query(`CREATE TEMP TABLE made_records AS SELECT gen_random_uuid() AS id FROM generate_series(1, ${String(n)})`);
            await client.query(`INSERT INTO north_star_module.${name} (${columns.map((c) => `"${c}"`).join(',')})
         SELECT ${columns.map((c) => (c === id ? 'm.id' : c === stageColumn && stage ? `'${stage}'` : `r."${c}"`)).join(',')}
           FROM made_records m CROSS JOIN north_star_module.${name} r WHERE r.${id} = $1`, [pattern]);
            await client.query(`INSERT INTO platform.trust_business_change_documents (${documents.join(',')})
         SELECT ${documents.map((c) => own[c] ?? `d.${c}`).join(',')}
           FROM made_records m CROSS JOIN platform.trust_business_change_documents d
          WHERE d.record_type = $1 AND d.record_id = $2`, [(0, role_reads_fixture_js_1.entity)(local), pattern]);
            await client.query('ANALYZE platform.trust_business_change_documents');
            await client.query(`ANALYZE north_star_module.${name}`);
        }
        finally {
            await client.query("SET session_replication_role = 'origin'");
            client.release();
        }
    };
    /** Every record of a type is put away. */
    const clear = async (local) => {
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
let more;
const widerRelease = () => {
    const page = (roleKey) => (authored) => ({
        kind: 'declareFirstPage',
        roleKey,
        parts: [
            (0, first_page_fixture_js_1.urgentPart)(authored),
            callsPart(authored),
            first_page_fixture_js_1.PRICES,
            first_page_fixture_js_1.PART.machines,
            first_page_fixture_js_1.PART.jobs,
            first_page_fixture_js_1.PART.jobsList,
            first_page_fixture_js_1.PART.late,
        ],
    });
    return (more ??= (0, role_reads_fixture_js_1.roleReadsRelease)(...first_page_fixture_js_1.TRADES, ...first_page_fixture_js_1.MORE, ...callsOfWornMachines, first_page_fixture_js_1.officeRole, first_page_fixture_js_1.callsHelper, role_reads_fixture_js_1.ownJobs, ...first_page_fixture_js_1.helperKeeps, conditionHidden, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.roundsInTwo, first_page_fixture_js_1.roundsOut, ...first_page_fixture_js_1.MORE_DAYS, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage, page(first_page_fixture_js_1.OFFICE), page(first_page_fixture_js_1.HELPER), 
    // A third one, of a list the technician may not open.
    { kind: 'declareFirstPage', roleKey: exports.DRIVER, parts: [first_page_fixture_js_1.PART.roundsList] }));
};
exports.widerRelease = widerRelease;
/** The rows of one part, as “title: due, days late”. */
const told = (rows) => rows.map(({ title, dueOn, daysLate }) => `${title}: ${dueOn ?? '-'}, ${String(daysLate)}`);
exports.told = told;

import { keptWithTheirUnits, NOT_ALL_COUNTED, } from '../../canonical-model/src/engine-sources.js';
import { hasPeriod, unsaidChoice, } from '../../canonical-model/src/source-report.js';
import { addSourceDays, comparedPeriod, composeSourceReport, } from '../../canonical-model/src/source-report-read.js';
import { usedSourceColumns } from '../../canonical-model/src/source-report-body.js';
import { conditionColumns, withDays, } from '../../canonical-model/src/source-condition.js';
import { sourceReportAsk, } from '../../runtime/src/source-report.js';
import { bookYearStart, firstDayMoved, } from '../../runtime/src/report-period.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { companyBookYear } from './company-book-year.js';
import { companyDays } from './condition-sql.js';
import { activeReportCompany } from './grouped-report.js';
import { engineSourceReader, } from './engine-source-reads.js';
import './books-source-read.js';
import './record-source-read.js';
import './stock-source-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { personOf } from './engine-read-common.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withoutReadSnapshot, withTrustedRequestRead, } from './request-context.js';
import { sortLevelStatement, sortSourceStatement, } from './source-report-sql.js';
/** What this person may see of a source: the parts, and the columns kept. */
async function seen({ ask }, source) {
    const partIds = [];
    const own = new Map();
    const names = new Set();
    for (const { partId, rests } of source.parts) {
        const may = await ask(rests);
        if (!may)
            continue;
        partIds.push(partId);
        may.own.forEach((plans, queryId) => own.set(queryId, plans));
        may.hidden.forEach((fieldId) => names.add(fieldId));
    }
    const kept = new Set();
    for (const { columnId, rests } of source.columns)
        if (rests && !(await ask(rests)))
            kept.add(columnId);
    return {
        partIds,
        own,
        names,
        kept: keptWithTheirUnits(source.columns, kept),
        partly: partIds.length < source.parts.length,
    };
}
/** Whether there is anything of the source for this person here. */
export async function sourceReadable(run, { source, stood }) {
    for (const one of [source, ...(stood ? [stood] : [])])
        if (!(await seen(run, one)).partIds.length)
            return false;
    return true;
}
const figureIds = (choices) => new Set(choices.figures.map((f) => f.columnId));
/** Columns a kept answer would tell by which rows stand, or where. */
const sortedBy = ({ keep, rows, day }) => [
    ...conditionColumns(keep),
    ...(day === undefined ? [] : [day]),
    ...(rows.kind === 'lines'
        ? rows.lines.flatMap((line) => line.kind === 'sorted' ? conditionColumns(line.when) : [])
        : []),
];
const NARROW = { kind: 'narrow' };
const none = (relation) => relation.kind === 'tooMany'
    ? NARROW
    : relation.why === undefined
        ? { kind: 'hidden' }
        : { kind: 'refused', why: relation.why };
/** The furthest day a source of now goes back, when its rows grow for good; a
 * list over it goes back no further either. */
const reachedDay = ({ reaches }, today) => reaches && addSourceDays(today, 1 - reaches.most);
const timeOf = (source, time, today) => {
    const since = reachedDay(source, today);
    const { speaksOf } = source;
    // Its reader needs a first day; which rows count in a period the block asks.
    return since === undefined
        ? atTime(speaksOf, time)
        : { period: { from: since, to: today } };
};
const atTime = (speaksOf, time) => ({
    ...(time &&
        speaksOf === 'period' && {
        period: { from: time.from, to: time.through },
    }),
    ...(time && speaksOf === 'day' && { day: time.through }),
});
export async function runSourceReport(run, report, parameters) {
    const { source, stood } = report;
    const asked = sourceReportAsk(report, parameters);
    if (!asked)
        return { kind: 'days' };
    const unsaid = unsaidChoice(source, report.choices);
    if (unsaid !== null)
        return {
            kind: 'refused',
            why: `This report shows nothing yet. ${unsaid} It is said in Customize, on the form of this report.`,
        };
    // The reader may look within other days than the company wrote down.
    const choices = asked.days === null || !report.choices.keep
        ? report.choices
        : {
            ...report.choices,
            keep: withDays(report.choices.keep, asked.days),
        };
    const mine = await seen(run, source);
    const theirs = stood && (await seen(run, stood));
    const used = usedSourceColumns(source, choices);
    const kept = new Set([...mine.kept].filter((id) => used.has(id)));
    if (!mine.partIds.length ||
        (theirs && !theirs.partIds.length) ||
        sortedBy(choices).some((id) => kept.has(id)))
        return { kind: 'hidden' };
    const hidden = new Set([...figureIds(choices)].filter((id) => kept.has(id)));
    const { pool, view, company, remaining, queries } = run;
    const context = trustedContextForRequestRuntimeView(view);
    const budget = async (client) => {
        await client.query("SELECT pg_catalog.set_config('statement_timeout',$1,true)", [String(Math.max(1, Math.floor(remaining())))]);
    };
    const { storage, now, yearFrom } = await withTrustedRequestRead(pool, context, async (client) => {
        const target = await run.storage(client);
        // A company that was closed has no reports, as it has no lists.
        const open = await withModuleRuntimeRole(client, () => activeReportCompany(client, target.entities, view.tenantId, view.environmentId, company));
        return {
            storage: target,
            now: open ? (await companyDays(client, [company]))[0] : undefined,
            // Only a first day somebody gave can lie after the last one.
            yearFrom: open && asked.from !== undefined
                ? await companyBookYear(client, company)
                : 1,
        };
    });
    if (!now)
        return { kind: 'hidden' };
    const times = [];
    const moved = [];
    if (hasPeriod(source, choices)) {
        const through = asked.through ?? now.day;
        const given = asked.from ??
            (choices.opens === 'today'
                ? through
                : `${choices.opens === 'thisYear' ? `${through.slice(0, 4)}-01` : through.slice(0, 7)}-01`);
        const from = given > through ? bookYearStart(through, yearFrom) : given;
        const first = { from, through };
        if (from !== given)
            moved.push(firstDayMoved('From', given, first));
        times.push(first);
        if (choices.compare)
            times.push(
            // What stands at a day is set beside the day before the period.
            source.speaksOf === 'day' && choices.compare === 'before'
                ? { from, through: addSourceDays(from, -1) }
                : comparedPeriod(first, choices.compare));
    }
    // Nothing stands before the year 1: no day to compare with or to start from.
    if (times.some(({ from }) => from < '0001-01-01') ||
        (stood && times.some(({ from }) => from === '0001-01-01')))
        return { kind: 'days' };
    const since = reachedDay(source, now.day);
    if (since !== undefined)
        moved.push(`“${source.label}” goes back to ${since}: nothing before that day is counted here.`);
    // A part is never shown as the whole.
    let partly = mine.partly || theirs?.partly === true;
    const answers = Object.fromEntries([...asked.also].map((id) => [id, 'yes']));
    const chosen = Object.fromEntries((choices.chosen ?? []).map(({ choiceId, optionId }) => [
        choiceId,
        optionId,
    ]));
    /** What every reader is told, whichever step it is asked in. */
    const told = (of, may, time) => ({
        view,
        answers,
        chosen,
        own: may.own,
        hidden: may.names,
        // A figure that is kept from this person is not worked out at all.
        declared: {
            ...of,
            columns: of.columns.filter((c) => !hidden.has(c.columnId)),
        },
        remaining,
        ...time,
    });
    // An engine's own step first, while nobody holds a connection.
    const { prepare } = engineSourceReader(source.provider);
    const ready = [];
    for (const time of times.length ? times : [undefined])
        ready.push(prepare
            ? await withoutReadSnapshot(async () => prepare({
                ...told(source, mine, timeOf(source, time, now.day)),
                company,
                pool,
                queryGateway: queries,
                sourceId: source.sourceId,
                partIds: mine.partIds,
            }))
            : null);
    // An engine's own refusal in the database, in its own words.
    const refusals = new Map();
    const answer = await withReportReadSnapshot(pool, context, async (client) => {
        await budget(client);
        const person = await personOf(client);
        return withModuleRuntimeRole(client, async () => {
            const relationOf = (of, may, time) => {
                const reader = engineSourceReader(of.provider);
                if (!reader.source)
                    throw new Error(`${of.sourceId} has no reader`);
                return reader.source({ client, storage, companies: [now], person, ...told(of, may, time) }, of.sourceId, may.partIds);
            };
            const on = (of, relation, may) => ({
                source: of,
                choices,
                now,
                relation,
                kept: may.kept,
                hidden,
                most: run.groups * 10,
            });
            const said = [];
            let workedOut;
            const sorted = async (time, before) => {
                const relation = before ??
                    (await relationOf(source, mine, timeOf(source, time, now.day)));
                if (relation.kind !== 'statement' && relation.kind !== 'rows')
                    return none(relation);
                said.push(...(relation.said ?? []));
                if (relation.kind === 'statement')
                    for (const [code, why] of Object.entries(relation.refusals ?? {}))
                        refusals.set(code, why);
                if (relation.kind === 'rows' && (relation.partly || relation.unread))
                    partly = true;
                if (relation.kind === 'rows')
                    workedOut ??= relation.workedOut;
                await budget(client);
                return ((await sortSourceStatement(client, {
                    ...on(source, relation, mine),
                    ...(choices.day !== undefined && {
                        day: choices.day,
                        period: time,
                    }),
                })) ?? NARROW);
            };
            const level = async (day) => {
                const relation = await relationOf(stood, theirs, { day });
                if (relation.kind !== 'statement' && relation.kind !== 'rows')
                    return none(relation);
                await budget(client);
                return ((await sortLevelStatement(client, on(stood, relation, theirs))) ??
                    NARROW);
            };
            const { rows: clock } = await client.query(`SELECT to_char(clock_timestamp() AT TIME ZONE $1,'YYYY-MM-DD HH24:MI') AS made`, [now.zone]);
            const readings = [];
            for (const [at, before] of ready.entries()) {
                const time = times[at];
                const lines = await sorted(time, before);
                if ('kind' in lines)
                    return lines;
                if (!stood || !time || hidden.size) {
                    readings.push({ sorted: lines });
                    continue;
                }
                const opening = await level(addSourceDays(time.from, -1));
                const closing = await level(time.through);
                if ('kind' in opening)
                    return opening;
                if ('kind' in closing)
                    return closing;
                readings.push({ sorted: lines, opening, closing });
            }
            return {
                kind: 'read',
                readings,
                times,
                today: now.day,
                made: `${clock[0].made} (${now.zone})`,
                // The same is said once, whichever time it was said of.
                said: [
                    ...new Set([...moved, ...said, ...(partly ? [NOT_ALL_COUNTED] : [])]),
                ],
                workedOut,
            };
        });
    }).catch((error) => {
        const why = error instanceof Error ? refusals.get(error.message) : undefined;
        if (why === undefined)
            throw error;
        return { kind: 'refused', why };
    });
    remaining();
    if (answer.kind !== 'read')
        return answer;
    const parts = composeSourceReport({
        source,
        choices,
        readings: answer.readings,
        hidden,
        only: asked.only,
    });
    const rows = parts.reduce((all, part) => all + part.rows.length + (part.balances?.[0]?.length ?? 0), 0);
    // A list of an engine's rows is read line by line, sums between them.
    if (rows > run.groups * 4)
        return { kind: 'narrow' };
    return {
        kind: 'source',
        parts,
        times: answer.times,
        at: source.speaksOf === 'day' ? 'day' : 'period',
        days: asked.days,
        today: answer.today,
        made: answer.made,
        chosen: asked.only.size > 0,
        said: answer.said,
        ...(answer.workedOut && { workedOut: answer.workedOut }),
    };
}

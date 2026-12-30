import { companyQueries, engineRestsOf, figureColumns, plannedCompanyQuery, } from '../../canonical-model/src/company-query.js';
import { everyRight, readEngineFigure, readEngineSource, } from './company-query-engines.js';
import { MODULE_RUNTIME_READ_ROLE } from './module-runtime-interpreter.js';
import { NOT_VISIBLE_TO_YOU } from '../../canonical-model/src/role-reads.js';
import { active, rows, target, } from '../../canonical-model/src/record-fact.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { agentDelegationOf, standingAuthorityOf, } from '../../runtime/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { registeredQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { companyQuestions, } from './company-query-run.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { isStaffRequest, ReadSnapshotPolicyChangedError, withReadSnapshot, withTrustedRequestRead, } from './request-context.js';
/** One walk of a release's design for all its queries; kept with the release. */
export function companyQueryDesign(definition) {
    let fields;
    const walk = () => {
        const amounts = new Map(rows(definition, 'entities').flatMap(({ reportSource }) => (reportSource?.amounts ??
            []).map(({ fieldId, currency }) => [fieldId, currency])));
        return new Map(rows(definition, 'fields')
            .filter(active)
            .map((field) => {
            const type = field.fieldType;
            const currency = amounts.get(field.fieldId);
            const unit = target(type.baseUnit);
            return [
                String(field.fieldId),
                {
                    kind: String(type.kind),
                    labels: new Map((type.options ?? []).map(({ optionId, label }) => [String(optionId), String(label)])),
                    unit: unit
                        ? (unit.split('.').at(-1)?.toUpperCase() ?? null)
                        : null,
                    instant: type.timezoneSemantics === 'utcInstant',
                    currency: currency === undefined
                        ? null
                        : currency.kind === 'fixed'
                            ? { code: String(currency.currencyCode) }
                            : { fieldId: String(currency.fieldId) },
                },
            ];
        }));
    };
    const stages = new Map(rows(definition, 'stateMachines')
        .filter(active)
        .flatMap((machine) => (machine.states ?? []).map(({ stateId, label }) => [String(stateId), String(label)])));
    return {
        queries: companyQueries(definition),
        planned: (block) => plannedCompanyQuery(definition, block),
        words: (fieldId) => (fields ??= walk()).get(fieldId) ?? {
            // A type's stage, which no field declares.
            kind: 'enumFieldType',
            labels: stages,
            unit: null,
            instant: false,
            currency: null,
        },
    };
}
const two = (value) => String(value).padStart(2, '0');
/** A moment with the offset the company's clock had then. */
function companyMoment(instant, zone) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    })
        .formatToParts(instant)
        .map(({ type, value }) => [type, value]));
    const local = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
    const minutes = Math.round((Date.parse(`${local}Z`) - Math.floor(instant.getTime() / 1000) * 1000) /
        60_000);
    const away = Math.abs(minutes);
    return `${local}${minutes < 0 ? '-' : '+'}${two(Math.floor(away / 60))}:${two(away % 60)}`;
}
/** The company's own day of a moment: it begins at `boundary`, not midnight. */
function companyDay(instant, zone, boundary) {
    const [hours = 0, minutes = 0] = boundary.split(':').map(Number);
    const local = Date.parse(`${companyMoment(instant, zone).slice(0, 19)}Z`);
    return new Date(local - (hours * 60 + minutes) * 60_000)
        .toISOString()
        .slice(0, 10);
}
class NotShown extends Error {
}
class TooMany extends Error {
}
class TimedOut extends Error {
}
/** A value an engine declares, as the column says it. */
function engineSaid({ said, of }, columns, row, calendar) {
    const declared = columns.find(({ columnId }) => columnId === of.valueId);
    const value = declared?.value;
    const text = row?.[of.valueId] ?? null;
    if (!value)
        throw new NotShown();
    if (said === 'currency' || said === 'unit') {
        const beside = value.kind === 'money'
            ? value.currency
            : value.kind === 'quantity'
                ? value.unit
                : null;
        return typeof beside === 'object' && beside
            ? (row?.[beside.columnId] ?? null)
            : beside;
    }
    if (text === null || text === '')
        return null;
    if (said === 'label')
        return value.kind === 'choice'
            ? (value.options.find(({ optionId }) => optionId === text)?.label ?? null)
            : null;
    if (said === 'moment')
        return companyMoment(new Date(text), calendar.zone);
    return value.kind === 'yesNo' ? text === 'true' : text;
}
/** One row of an engine's source, as the program is handed it. */
function sourceRow(read, source, rowId, row, calendar) {
    const values = {};
    const links = {};
    for (const column of read.columns) {
        const { key, of } = column;
        if (of.kind === 'link') {
            const stands = row[of.relationId] ?? null;
            const recordId = stands?.split(' ').at(-1);
            // Another kind of record than the design was told of.
            if (stands && stands !== `${of.typeId} ${recordId}`)
                throw new NotShown();
            links[key] = recordId
                ? { recordId, title: row[of.titleFieldId] ?? null }
                : null;
        }
        else if (of.kind === 'engine')
            values[key] = engineSaid({ ...column, of }, source.columns, row, calendar);
    }
    return { itself: { recordId: rowId, title: null }, values, links };
}
function rowOf(read, record, words, calendar, figures) {
    // A single record can keep a field that the list as a whole shows.
    const kept = new Set(record.withheldFieldIds ?? []);
    const stored = (fieldId) => {
        if (kept.has(fieldId) || !Object.hasOwn(record.values, fieldId))
            throw new NotShown();
        return record.values[fieldId] ?? null;
    };
    if (record.namesOnly)
        throw new NotShown();
    // Every link the read names, one that only narrows it too.
    for (const { relationId } of read.links) {
        const linked = record.relationLabels?.[relationId];
        if (!linked || linked.label === NOT_VISIBLE_TO_YOU)
            throw new NotShown();
    }
    const values = {};
    const links = {};
    for (const { key, said, of } of read.columns) {
        if (of.kind === 'itself')
            continue;
        if (of.kind === 'link') {
            const linked = record.relationLabels[of.relationId];
            links[key] =
                linked.recordId === null
                    ? null
                    : { recordId: linked.recordId, title: linked.label };
            continue;
        }
        if (of.kind === 'engine') {
            const figure = read.figures.find(({ figureId }) => figureId === of.valueId);
            values[key] = engineSaid({ key, said, of }, figureColumns(figure), figures.get(of.valueId)?.get(record.recordId), calendar);
            continue;
        }
        const field = words(of.fieldId);
        const value = stored(of.fieldId);
        if (value === null || value === '') {
            values[key] = null;
            continue;
        }
        if (typeof value === 'boolean') {
            values[key] = value;
            continue;
        }
        const text = typeof value === 'object'
            ? String(value.instant ?? '')
            : String(value);
        switch (said) {
            case 'label':
                values[key] = field?.labels.get(text) ?? null;
                break;
            case 'unit':
                values[key] = field?.unit ?? null;
                break;
            case 'currency': {
                const currency = field?.currency;
                const code = currency && 'fieldId' in currency ? stored(currency.fieldId) : null;
                values[key] =
                    currency && 'code' in currency
                        ? currency.code
                        : typeof code === 'string' && code
                            ? (words(currency.fieldId)?.labels.get(code) ?? code)
                            : null;
                break;
            }
            case 'moment':
                values[key] = companyMoment(new Date(text), calendar.zone);
                break;
            default:
                values[key] =
                    field?.kind === 'dateTimeFieldType'
                        ? field.instant
                            ? companyDay(new Date(text), calendar.zone, calendar.boundary)
                            : text.slice(0, 10)
                        : text;
        }
    }
    const title = read.titleFieldId === undefined ? null : stored(read.titleFieldId);
    return {
        itself: {
            recordId: record.recordId,
            title: typeof title === 'string' && title ? title : null,
        },
        values,
        links,
    };
}
/**
 * Whether whoever this context stands for may ask at all: null, or why not. It
 * is decided from the trusted context alone, and before anything is read.
 */
export async function whoMayAsk(context, isAutomation, 
/** Whether a company's code may run here: the composition says so, and
 * silence is no. */
here, 
/** A run of a workflow: the one automation that is answered. */
run = false) {
    if (agentDelegationOf(context) || standingAuthorityOf(context))
        return 'notAPerson';
    if (!here)
        return 'notHere';
    // Until the process that holds no login runs a company's code.
    if (isStaffRequest(context))
        return 'notHere';
    // Nor may anybody else pass as a run.
    return (await isAutomation()) === run ? null : 'notAPerson';
}
export function companyReadingDoor({ pool, view, gateway, words, ask, storage, here = false, run = false, }) {
    const context = trustedContextForRequestRuntimeView(view);
    /** Everything a read names is shown to this person, or nothing is read. */
    const shown = async (company, read) => {
        const queries = [
            { queryId: read.queryId, named: namedFields(read) },
            ...read.links.map(({ queryId, titleFieldId }) => ({
                queryId,
                named: [titleFieldId],
            })),
        ];
        let own = false;
        for (const { queryId, named } of queries) {
            // Asked as the list itself is: a type all companies share is asked
            // without a company, so a role held in one company alone does not open it.
            const scoped = registeredQueryFromPinnedView(view, queryId);
            if (!scoped ||
                (await gateway.previewEligibility(view, queryId, scoped.legalEntityScope ? company : null)) !== 'eligible')
                throw new NotShown();
            const kept = await gateway.previewWithheldFields(view, queryId, [
                company,
            ]);
            if (named.some((fieldId) => kept.has(fieldId)))
                throw new NotShown();
            if (await gateway.previewOwnRecordsOnly(view, queryId, [company])) {
                // Worked out from a part, it would say something false.
                if (!read.onlyOwn || run)
                    throw new NotShown();
                own = true;
            }
        }
        return { own };
    };
    const onSnapshot = (work) => withTrustedRequestRead(pool, context, (client) => work(client), MODULE_RUNTIME_READ_ROLE);
    /** Every right an engine's rows rest on, whole; what keeps the person to
     * their own is taken only by a read that says so. */
    const engineRights = async (company, read, rests) => {
        const own = await everyRight(ask(company), rests);
        if (!own || (own.size > 0 && (!read.onlyOwn || run)))
            throw new NotShown();
        return own;
    };
    const engineRows = async (company, { read }, source, calendar, remaining) => {
        if (remaining() <= 0)
            throw new TimedOut();
        const own = await engineRights(company, read, engineRestsOf(read));
        const rows = await onSnapshot((client) => readEngineSource({ client, view, storage: storage(), company, own, remaining }, source, 
        // Only what is known for every row can be read here at all.
        source.columns.filter(({ known }) => known !== 'shown'), read.most));
        if (rows === 'refused')
            throw new NotShown();
        if (rows === 'tooMany')
            throw new TooMany();
        return [...rows].map(([rowId, row]) => sourceRow(read, source, rowId, row, calendar));
    };
    const list = async (company, { read, only }, calendar, remaining) => {
        const definition = registeredQueryFromPinnedView(view, read.queryId);
        if (!definition)
            throw new NotShown();
        const scope = definition.legalEntityScope;
        const links = new Set(read.links.map(({ relationId }) => relationId));
        const byLink = only.filter(({ of }) => links.has(of));
        const byChoice = only.filter(({ of }) => !links.has(of));
        const whole = definition.exportMaximumResultCount !== undefined;
        const request = (cursor) => ({
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: read.queryId,
            arguments: {
                includeArchived: false,
                ...(scope && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? company : [company],
                }),
                list: {
                    cursor,
                    ...(byChoice.length && {
                        fieldFilters: byChoice.map(({ of, value }) => ({
                            fieldId: of,
                            value,
                        })),
                    }),
                    ...(byLink[0] && {
                        referenceScope: {
                            relationId: byLink[0].of,
                            recordId: byLink[0].value,
                        },
                    }),
                    matchMode: 'substring',
                    ...(whole && { outputMode: 'export' }),
                    pageSize: read.most,
                    relationLabels: read.links.map(({ relationId, queryId, titleFieldId }) => ({
                        fieldId: titleFieldId,
                        queryId,
                        relationId,
                    })),
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    search: '',
                    sort: [],
                },
            },
        });
        const found = [];
        let cursor = null;
        do {
            if (remaining() <= 0)
                throw new TimedOut();
            const answer = await gateway.invoke(view, request(cursor));
            if (answer.outcome !== 'exact' || !answer.listCoverage)
                throw new NotShown();
            found.push(...answer.records);
            cursor = answer.listCoverage.hasMore
                ? answer.listCoverage.nextCursor
                : null;
            // An export never pages: what is over its limit is over ours.
            if (found.length > read.most ||
                (answer.listCoverage.hasMore && (whole || found.length >= read.most)))
                throw new TooMany();
        } while (cursor !== null);
        const figures = new Map();
        for (const figure of read.figures) {
            const own = await engineRights(company, read, [figure.rests]);
            const rows = await onSnapshot((client) => readEngineFigure({ client, view, storage: storage(), company, own, remaining }, figure, found.map(({ recordId }) => recordId)));
            if (rows === 'refused')
                throw new NotShown();
            if (rows === 'tooMany')
                throw new TooMany();
            figures.set(figure.figureId, rows);
        }
        return found
            .map((record) => rowOf(read, record, words, calendar, figures))
            .sort((a, b) => (a.itself.recordId < b.itself.recordId ? -1 : 1));
    };
    return {
        tenant: context.tenantId,
        person: context.principalId,
        mayAsk: () => whoMayAsk(context, () => withTrustedRequestRead(pool, context, async (client) => (await client.query(`SELECT EXISTS (SELECT FROM platform.workflow_definitions
                   WHERE tenant_id=$1 AND environment_id=$2 AND automation_principal_id=$3) AS found`, [
            context.tenantId,
            context.environmentId,
            context.principalId,
        ])).rows[0]?.found !== false), here, run),
        reader: run ? 'run' : 'person',
        async read(company, asked, remaining) {
            try {
                return await withReadSnapshot(pool, async () => {
                    let onlyOwn = false;
                    for (const { read } of asked) {
                        onlyOwn =
                            (await engineRights(company, read, engineRestsOf(read))).size >
                                0 || onlyOwn;
                        if (!read.source)
                            onlyOwn = (await shown(company, read)).own || onlyOwn;
                    }
                    const calendar = await withTrustedRequestRead(pool, context, (client) => companyAccountHorizon(client, company));
                    const reads = [];
                    for (const one of asked)
                        reads.push(one.read.source
                            ? await engineRows(company, one, one.read.source, calendar, remaining)
                            : await list(company, one, calendar, remaining));
                    return {
                        kind: 'read',
                        asAt: calendar.readInstant,
                        day: calendar.businessDate,
                        onlyOwn,
                        reads,
                    };
                });
            }
            catch (error) {
                if (error instanceof ReadSnapshotPolicyChangedError)
                    return { kind: 'refused', reason: 'changed' };
                if (error instanceof TooMany)
                    return { kind: 'refused', reason: 'tooManyRows' };
                if (error instanceof TimedOut)
                    return { kind: 'refused', reason: 'tooLong' };
                if (error instanceof NotShown ||
                    error instanceof SemanticQueryPolicyDeniedError)
                    return { kind: 'refused', reason: 'notShown' };
                throw error;
            }
        },
    };
}
/** Every field and link the read itself names, and what its records are
 * called. */
const namedFields = (read) => [
    ...read.named,
    ...read.links.map(({ relationId }) => relationId),
];
/** The queries of one request: the design's, and one page's questions. */
export function companyQueriesOf(request) {
    const door = companyReadingDoor({ ...request, words: request.design.words });
    const page = companyQuestions({
        door,
        ...(request.execute && { execute: request.execute }),
    });
    return {
        of: request.design.queries.of,
        ids: request.design.queries.ids,
        planned: request.design.planned,
        ...page,
    };
}

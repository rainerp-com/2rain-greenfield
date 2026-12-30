import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import { JOURNAL_INQUIRY_BINDING, JOURNAL_INQUIRY_CAPABILITY, } from '../../canonical-model/src/ledger-report.js';
import { REPORT_READER_POLICY, reportHash, sealReportCursor, unsealReportCursor, } from '../../runtime/src/declared-report.js';
import { recordInquiries, } from '../../runtime/src/record-inquiry.js';
import { firstDayMoved, forAskedDays, isReportDay, NO_REPORT_FOR_DAY, NO_SUCH_DAY, } from '../../runtime/src/report-period.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, registeredQueryFromPinnedView, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestTransaction, withTrustedRequestRead, withReadSnapshot, setTransactionDeadline, } from './request-context.js';
import { LEDGER_JOURNAL_READ_GRANT } from './ledger-capability-executor.js';
import { statementGroups, statementPage, statementTables, } from './ledger-statement-read.js';
import { columnRecords, resultColumns, resultEntries, resultEntryTables, resultGroups, resultPage, resultTables, withKinds, } from './ledger-result-read.js';
import { mayReadWholeList, readRecordLabels, typeReadQuery, } from './record-labels.js';
import { namedResultKinds } from './result-marks.js';
import { boundCompanyBudget } from '../../canonical-model/src/company-budget.js';
import { BUDGET_NOT_READ, BUDGET_READ_MS, budgetBeside, } from './ledger-budget-read.js';
const inquiryArgs = z.strictObject({
    asOf: z.iso.date().optional(),
    from: z.iso.date().optional(),
    account: z.uuid().optional(),
    currency: z
        .string()
        .regex(/^[A-Z]{3}$/u)
        .optional(),
    showZero: z.literal('yes').optional(),
    basis: z.enum(['ordinary', 'fiscal', 'earnings']).optional(),
    // JOB-PROFITABILITY-2: the income statement's record filter.
    record: z.uuid().optional(),
    // SHOP-RESULT-1B: the kind to keep apart, and one column of it.
    by: z.string().max(64).optional(),
    mark: z.union([z.uuid(), z.enum(['others', 'hidden', 'none'])]).optional(),
    cursor: z.string().max(32768).optional(),
    pageSize: z.int().min(1).max(50).optional(),
});
/** The days an answer of the books was read for. */
const datedMeta = z.object({
    meta: z.object({
        from: z.iso.date().nullish(),
        through: z.iso.date().optional(),
        asOf: z.iso.date().optional(),
    }),
});
const amount = z.string().regex(/^-?\d+$/u);
const unit = z.object({
    currency_code: z.string(),
    minor_unit: z.int().min(0).max(4),
});
const account = unit.extend({
    account_id: z.uuid().nullable(),
    code: z.string(),
    label: z.string(),
});
const balance = account.extend({ class: z.string(), dr: amount, cr: amount });
const line = account.extend({
    account_id: z.uuid(),
    entry_id: z.uuid(),
    entry_number: amount,
    line_number: z.int(),
    day: z.iso.date(),
    role_id: z.string(),
    qualifier: z.string().nullable(),
    has_source: z.boolean(),
    entry_kind: z.string(),
    source_type_id: z.string().nullable(),
    record_id: z.uuid().nullable(),
    source_header_revision: amount.nullable(),
    dr: amount,
    cr: amount,
    running: amount,
});
const period = account.extend({
    class: z.string(),
    opening: amount,
    debits: amount,
    credits: amount,
    closing: amount,
});
const tie = unit.extend({ dr: amount, cr: amount });
const page = z.object({
    kind: z.literal('page'),
    meta: z.object({
        company: z.uuid(),
        asOf: z.iso.date(),
        from: z.iso.date().nullable(),
        fiscal: z.iso.date(),
        openingFiscal: z.iso.date().nullable(),
        booksStart: z.iso.date(),
        closedThrough: z.iso.date().nullable(),
        calendar: z.uuid(),
        calendarVersion: z.int(),
        zone: z.string(),
        boundary: z.string(),
        entryCounter: amount,
        readInstant: z.string(),
    }),
    rows: z.array(z.unknown()).max(51),
    summary: z.array(z.unknown()).max(500),
    chartVersion: z.string().nullable(),
});
export function trialBalanceFigures(rows, summary) {
    const accounts = balance.array().safeParse(rows), totals = tie.array().safeParse(summary);
    return accounts.success && totals.success
        ? { accounts: accounts.data, totals: totals.data }
        : null;
}
export function formatJournalAmount(value, exponent) {
    const n = BigInt(amount.parse(value));
    const digits = (n < 0n ? -n : n).toString().padStart(exponent + 1, '0');
    return ((n < 0n ? '-' : '') +
        (exponent
            ? digits.slice(0, -exponent) + '.' + digits.slice(-exponent)
            : digits));
}
/** One row of "Journal lines", on the page and in its file (LEDGER-FILE-1). */
export function journalLineCells(r, source) {
    const money = (v) => formatJournalAmount(v, r.minor_unit);
    return [
        r.currency_code,
        r.day,
        r.entry_number,
        String(r.line_number),
        r.code,
        r.label,
        r.role_id,
        r.qualifier ?? '—',
        OLD_BOOKS[r.entry_kind] ?? r.entry_kind,
        source,
        money(r.dr),
        money(r.cr),
        money(r.running),
        r.entry_id,
        r.account_id,
    ];
}
/** Months of old books: the second entry of a pair takes the first out again. */
const OLD_BOOKS = {
    oldBooks: 'Old books',
    oldBooksOut: 'Old books, taken out again',
};
function periodBoundaryLabel(manifest, queryId, fieldId) {
    if (queryId &&
        fieldId &&
        manifest &&
        typeof manifest === 'object' &&
        'surfaces' in manifest &&
        Array.isArray(manifest.surfaces)) {
        const record = manifest.surfaces.find((s) => s?.dataSourceQueryId === queryId &&
            s.archetype === 'record' &&
            s.lifecycle === 'active');
        const fields = record?.composition?.fields;
        const field = Array.isArray(fields) && fields.find((f) => f?.field === fieldId);
        if (typeof record?.label === 'string' && typeof field?.label === 'string')
            return record.label + ' · ' + field.label;
    }
    return 'Related period closed through';
}
async function sourceReference(req, company, row) {
    if (!row.source_type_id ||
        !row.record_id ||
        row.source_header_revision === null)
        return row.has_source ? 'Withheld' : '—';
    const payload = req.view.projections.query.payload;
    if (!payload ||
        typeof payload !== 'object' ||
        !('queries' in payload) ||
        !Array.isArray(payload.queries))
        return 'Withheld';
    const candidates = payload.queries.filter((q) => q.sourceEntityId === row.source_type_id &&
        q.queryType === 'get' &&
        q.tier === 'q0' &&
        !q.readModel &&
        q.legalEntityScope?.cardinality === 'exactlyOne' &&
        q.lifecycle === 'active');
    if (candidates.length !== 1)
        return 'Withheld';
    const query = registeredQueryFromPinnedView(req.view, candidates[0].queryId);
    if (!query?.legalEntityScope)
        return 'Withheld';
    try {
        const answer = await req.gateway.invoke(req.view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: row.record_id,
                [query.legalEntityScope.operand.parameterId]: company,
                legalEntityId: company,
            },
        });
        return answer.outcome === 'exact' &&
            answer.records[0]?.recordId === row.record_id
            ? [
                row.source_type_id,
                row.record_id,
                'revision ' + row.source_header_revision,
            ].join(' · ')
            : 'Withheld';
    }
    catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError)
            return 'Withheld';
        throw error;
    }
}
function reportReadModel(pool) {
    return async (req) => {
        const { view, definition, arguments: args, result } = req;
        const model = definition.readModel;
        const scope = definition.legalEntityScope;
        const hidden = {
            ...result,
            outcome: 'not-found',
            records: [],
            unsupportedReason: null,
        };
        if (model?.binding !== JOURNAL_INQUIRY_BINDING ||
            !scope ||
            scope.cardinality !== 'exactlyOne' ||
            !args ||
            typeof args !== 'object' ||
            Array.isArray(args) ||
            !('recordId' in args))
            return hidden;
        const company = args.recordId;
        if (typeof company !== 'string' ||
            args[scope.operand.parameterId] !== company ||
            result.outcome !== 'exact' ||
            result.records.length !== 1 ||
            result.records[0]?.recordId !== company ||
            result.records[0].archived)
            return hidden;
        const owner = model.queries.inquiryOwner?.targetId;
        const detail = !!model.resultFields.generalLedger;
        // JOB-PROFITABILITY-2: two more outputs of the same read model.
        const statement = model.resultFields.incomeStatement
            ? 'income'
            : model.resultFields.balanceSheet
                ? 'balance'
                : null;
        const field = detail
            ? model.resultFields.generalLedger
            : statement === 'income'
                ? model.resultFields.incomeStatement
                : statement === 'balance'
                    ? model.resultFields.balanceSheet
                    : model.resultFields.trialBalance;
        if (!field || !owner || Object.keys(model.resultFields).length !== 1)
            return hidden;
        // NEW-YEAR-1: a day that is none is refused in its box, not the report.
        const typed = Object.entries((args.inquiry ?? {}));
        const noDays = typed.filter((entry) => ['asOf', 'from'].includes(entry[0]) &&
            typeof entry[1] === 'string' &&
            !isReportDay(entry[1]));
        const parsedAsk = inquiryArgs.safeParse(Object.fromEntries(typed.filter(([name]) => !noDays.some(([bad]) => bad === name))));
        if (!parsedAsk.success)
            return hidden;
        const ask = parsedAsk.data;
        const kinds = statement === 'income' ? namedResultKinds(view) : [];
        const by = kinds.find(({ id }) => id === ask.by);
        if ((ask.by !== undefined && (!by || ask.record)) ||
            (ask.mark !== undefined) !== (by !== undefined && !!ask.account) ||
            (ask.mark && !(ask.asOf && ask.from && ask.currency)))
            return hidden;
        if ((ask.mark && ask.from > ask.asOf) ||
            (statement
                ? (ask.account && !ask.mark) ||
                    ask.showZero ||
                    ask.basis ||
                    (ask.cursor && !ask.mark) ||
                    (ask.record && statement !== 'income')
                : ask.record ||
                    (detail ? ask.showZero : ask.account || ask.from || ask.basis)) ||
            (ask.showZero && !ask.currency))
            return hidden;
        const token = ask.cursor ? unsealReportCursor(ask.cursor) : null;
        const seek = token ? JSON.parse(token.last) : null;
        const input = { ...ask };
        delete input.cursor;
        const ctx = trustedContextForRequestRuntimeView(view);
        const access = [
            company,
            view.release.releaseId,
            view.pointer.fence,
            view.entryPolicyVersion,
        ];
        const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
        const ingress = requestDeadline.getStore();
        const remaining = () => {
            const ms = Math.ceil(Math.min(end - performance.now(), ingress?.() ?? Infinity));
            if (ms <= 0)
                throw new Error('Report deadline exceeded');
            return Math.min(REPORT_READER_POLICY.statementMs, ms);
        };
        const output = {
            title: detail
                ? 'General ledger detail'
                : statement === 'income'
                    ? 'Income statement'
                    : statement === 'balance'
                        ? 'Balance sheet'
                        : 'Trial balance',
            inputs: [],
            tables: [],
            notes: [],
            next: null,
        };
        let facts;
        /** NEW-YEAR-1: that the first day was moved, said before all else. */
        let moved = [];
        const emit = () => ({
            ...result,
            records: [
                {
                    ...result.records[0],
                    values: {
                        [field]: {
                            ...output,
                            notes: [...moved, ...output.notes],
                            ...(facts === undefined ? {} : { facts }),
                        },
                    },
                },
            ],
        });
        const form = (name, label, type, value) => output.inputs.push({ name, label, type, value });
        const narrow = () => {
            facts = undefined;
            output.notes = ['Narrow the filter'];
            output.tables = [];
            output.next = null;
            return emit();
        };
        form('asOf', detail || statement === 'income'
            ? 'Through'
            : statement === 'balance'
                ? 'As at'
                : 'As of', 'date', ask.asOf ?? '');
        if (detail || statement === 'income')
            form('from', 'From', 'date', ask.from ?? '');
        if (statement === 'balance')
            form('from', 'Compare with the day before', 'date', ask.from ?? '');
        const box = (name) => output.inputs.find((one) => one.name === name);
        /** The form as it was typed, and what is wrong beside its box. */
        const refuse = (name, words) => {
            const at = box(name);
            if (!at)
                return hidden;
            at.refused = words;
            return emit();
        };
        let refused = null;
        const dated = async (read) => {
            const found = await forAskedDays({ from: ask.from, through: ask.asOf }, (days) => read(days.through ?? null, days.from ?? null), (answer) => {
                const days = datedMeta.safeParse(answer).data?.meta;
                const through = days?.through ?? days?.asOf;
                return days?.from && through ? { from: days.from, through } : null;
            });
            if (!found)
                return null;
            if ('refused' in found) {
                refused = found.refused === 'from' ? 'from' : 'asOf';
                return null;
            }
            if (found.moved)
                moved = [firstDayMoved(box('from').label, ask.from, found.moved)];
            return found.answer;
        };
        form('currency', 'Currency', 'text', ask.currency ?? '');
        if (detail)
            form('account', 'Account ID', 'text', ask.account ?? '');
        else if (statement === 'income' && !by)
            form('record', 'Only postings naming record ID', 'text', ask.record ?? '');
        else if (!statement)
            form('showZero', 'Show zero balances in selected currency', 'checkbox', ask.showZero ?? '');
        // A nested reader may release its transaction to record a denial. Verify the
        // identity of the snapshot before disclosing any composed result.
        const heldSnapshot = () => withTrustedRequestRead(pool, ctx, async (_client, held) => held);
        /** SHOP-RESULT-1B: why the statement has no columns, beside its notes. */
        const asides = [];
        /** BUDGET-GROUPS-1: the kind of each account, or null when not to be told. */
        const kindsOf = async (left) => {
            const answer = await withTrustedRequestRead(pool, ctx, async (client) => {
                await setTransactionDeadline(client, left);
                return (await client.query('SELECT platform.ledger_account_kinds($1,$2,$3,$4) AS answer', access)).rows[0]?.answer;
            });
            const parsed = z.record(z.uuid(), z.string()).safeParse(answer);
            return parsed.success ? new Map(Object.entries(parsed.data)) : null;
        };
        /** The same period, whole or by each kind the company named. */
        const offerViews = (from, asOf) => {
            const period = {
                from,
                asOf,
                ...(ask.currency && { currency: ask.currency }),
            };
            const links = [
                ...(by ? [{ label: 'Without columns', parameters: period }] : []),
                ...kinds
                    .filter(({ id }) => id !== by?.id || ask.mark)
                    .map(({ id, label }) => ({
                    label: `By ${label}`,
                    parameters: { by: id, ...period },
                })),
            ];
            if (links.length)
                output.links = links;
        };
        /**
         * SHOP-RESULT-1B: the statement with a column for each record of the kind,
         * or the lines behind one of its amounts. `noList`: this person may not
         * read the list, so they get the statement without columns.
         */
        const byKind = async (kind) => {
            if (!(await mayReadWholeList(req.gateway, view, typeReadQuery(view, kind.entityId), company)))
                return 'noList';
            const read = (sql, values, asOf = ask.asOf ?? null, from = ask.from ?? null) => withTrustedRequestRead(pool, ctx, async (client) => {
                await setTransactionDeadline(client, remaining);
                return (await client.query(sql, [
                    ...access,
                    kind.id,
                    asOf,
                    from,
                    ask.currency ?? null,
                    ...values,
                ])).rows[0]?.answer;
            });
            const namesOf = (ids) => readRecordLabels(req.gateway, view, kind.entityId, ids, company, true);
            const pageOf = async () => {
                const answer = await dated((asOf, from) => read('SELECT platform.ledger_result_page($1,$2,$3,$4,$5,$6,$7,$8) AS answer', [], asOf, from));
                const said = z
                    .object({ kind: z.enum(['narrow', 'listHidden']) })
                    .safeParse(answer);
                if (said.success)
                    return said.data.kind;
                const parsed = resultPage.safeParse(answer);
                if (!parsed.success || parsed.data.meta.company !== company)
                    return null;
                const names = await namesOf(parsed.data.marks);
                const accountKinds = await kindsOf(remaining);
                const known = accountKinds && withKinds(parsed.data, accountKinds);
                if (!known)
                    return null;
                remaining();
                return {
                    page: known,
                    columns: resultColumns(parsed.data, names, kind.label),
                };
            };
            output.keep = { by: kind.id };
            if (!ask.mark) {
                const found = await pageOf();
                if (found === 'listHidden')
                    return 'noList';
                if (found === 'narrow')
                    return narrow();
                if (refused)
                    return refuse(refused, NO_REPORT_FOR_DAY);
                const target = recordInquiries(view, owner).find((q) => q.readModel?.binding === model.binding &&
                    q.readModel.resultFields.generalLedger);
                const laid = found &&
                    resultTables(found.page, found.columns, kind, definition.queryId, target?.queryId);
                if (!laid)
                    return hidden;
                const { meta, rows, undivided } = found.page;
                output.inputs[0].value = meta.through;
                output.inputs[1].value = meta.from;
                output.notes.push(...laid.notes);
                output.tables.push(...laid.tables);
                offerViews(meta.from, meta.through);
                facts = {
                    ...meta,
                    by: kind.label,
                    undivided,
                    groups: [...new Set(rows.map((row) => row.currency_code))].map((currency) => ({
                        currency,
                        columns: [
                            ...found.columns.map(({ label }) => label),
                            'Whole company',
                        ],
                        lines: resultGroups(rows.filter((row) => row.currency_code === currency), found.columns).map(({ label, minus, amounts }) => ({
                            label,
                            // As on the page: only the whole company has a result.
                            amounts: minus.length ? amounts.slice(-1) : amounts,
                        })),
                    })),
                    // Only the columns: which records stand in one of the three that
                    // gather is not told.
                    rows: rows.map(({ parts, ...row }) => ({
                        ...row,
                        columns: found.columns.map((column) => ({
                            label: column.label,
                            amount: column.parts
                                .reduce((sum, part) => sum + BigInt(parts[part] ?? '0'), 0n)
                                .toString(),
                        })),
                    })),
                };
            }
            else {
                const [from, through] = [ask.from, ask.asOf];
                const single = z.uuid().safeParse(ask.mark).success;
                let columns;
                if (single)
                    columns = resultColumns({ marks: [ask.mark], rest: 0 }, await namesOf([ask.mark]), kind.label);
                else if (ask.mark === 'none')
                    columns = resultColumns({ marks: [], rest: 0 }, new Map(), kind.label);
                else {
                    const found = await pageOf();
                    if (!found || typeof found === 'string')
                        return hidden;
                    ({ columns } = found);
                }
                const records = columnRecords(columns, ask.mark);
                if (!records)
                    return hidden;
                offerViews(from, through);
                const stale = () => {
                    output.notes.push('The report changed. Run it again.');
                    return emit();
                };
                const after = z.tuple([amount, z.int()]).safeParse(seek);
                if (ask.cursor && !after.success)
                    return stale();
                const pageSize = ask.pageSize ?? REPORT_READER_POLICY.page;
                const parsed = resultEntries.safeParse(await read('SELECT platform.ledger_result_entries($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) AS answer', [
                    ask.account,
                    records.including ?? null,
                    records.excluding ?? null,
                    after.success ? after.data[0] : null,
                    after.success ? after.data[1] : null,
                    pageSize,
                ]));
                if (!parsed.success)
                    return hidden;
                const now = Date.parse(parsed.data.readInstant);
                const binding = reportHash([
                    view.principalId,
                    view.tenantId,
                    view.environmentId,
                    ...access,
                    definition.queryId,
                    model.binding,
                    input,
                    parsed.data.total,
                    records.including ?? null,
                    records.excluding ?? null,
                ]);
                if (token && (token.binding !== binding || now >= token.expires))
                    return stale();
                const displayed = [];
                for (const row of parsed.data.rows.slice(0, pageSize)) {
                    remaining();
                    displayed.push({
                        ...row,
                        source: await sourceReference(req, company, row),
                    });
                }
                const laid = resultEntryTables(parsed.data, displayed, columns.find(({ key }) => key === ask.mark).label, { from, through }, ask.currency);
                output.notes.push(...laid.notes);
                output.tables.push(...laid.tables);
                const last = displayed.at(-1);
                if (last && parsed.data.rows.length > pageSize)
                    output.next = sealReportCursor({
                        binding,
                        last: JSON.stringify([last.entry_number, last.line_number]),
                        expires: now + 900000,
                    });
                facts = {
                    total: parsed.data.total,
                    rows: displayed.map((row) => row.source === 'Withheld'
                        ? {
                            ...row,
                            source_type_id: null,
                            record_id: null,
                            source_header_revision: null,
                        }
                        : row),
                };
            }
            return Buffer.byteLength(JSON.stringify({ output, facts })) >
                REPORT_READER_POLICY.bytes
                ? narrow()
                : emit();
        };
        let statementRead;
        /**
         * BUDGET-CHARTS-1: the company's own budget beside a statement that is
         * already read and allowed. It has a time of its own, and whatever goes
         * wrong in it leaves the posted figures as they are, and says so.
         */
        const withBudget = async () => {
            const { page: posted, detailQueryId } = statementRead;
            if (posted.meta.statement !== 'income' ||
                !boundCompanyBudget(view.projections.surface.payload))
                return emit();
            const until = performance.now() + BUDGET_READ_MS;
            const left = () => {
                const ms = Math.ceil(Math.min(until - performance.now(), ingress?.() ?? Infinity));
                if (ms <= 0)
                    throw new Error('Report deadline exceeded');
                return ms;
            };
            let beside;
            try {
                beside = await requestDeadline.run(left, () => withReadSnapshot(pool, () => budgetBeside(req, posted, ask.currency, (day, currency, seek, pageSize) => withTrustedRequestRead(pool, ctx, async (client) => {
                    await setTransactionDeadline(client, left);
                    return (await client.query("SELECT platform.ledger_report_page($1,$2,$3,$4,false,$5,NULL,NULL,$6,true,'ordinary',$7,$8) AS answer", [
                        ...access,
                        day,
                        currency,
                        seek ? JSON.stringify(seek) : null,
                        pageSize,
                    ])).rows[0]?.answer;
                }), () => kindsOf(left), () => void left()), {
                    retry: false,
                    deadline: {
                        signal: AbortSignal.timeout(BUDGET_READ_MS),
                        remainingMilliseconds: left,
                    },
                }));
            }
            catch {
                beside = BUDGET_NOT_READ;
            }
            if (!beside)
                return emit();
            if ('notShown' in beside) {
                output.notes.push(beside.notShown);
                return emit();
            }
            const laid = statementTables(posted, detailQueryId, beside);
            output.notes = [...laid.notes, ...asides];
            output.tables = laid.tables;
            facts = {
                ...posted,
                groups: statementGroups('income', [...posted.rows, ...beside.added]),
                budget: {
                    currency: beside.currency,
                    byAccountCode: Object.fromEntries(beside.byCode),
                    byLine: Object.fromEntries(beside.byLine),
                    notes: beside.notes,
                },
            };
            return Buffer.byteLength(JSON.stringify({ output, facts })) >
                REPORT_READER_POLICY.bytes
                ? narrow()
                : emit();
        };
        const build = async () => {
            const anchor = registeredQueryFromPinnedView(view, owner);
            if (!anchor ||
                anchor.queryType !== 'get' ||
                anchor.readModel ||
                anchor.legalEntityScope ||
                anchor.sourceEntityId !== definition.sourceEntityId)
                return hidden;
            try {
                const base = await req.gateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: anchor.queryId,
                    arguments: { recordId: company, legalEntityId: company },
                });
                if (base.outcome !== 'exact' ||
                    base.records.length !== 1 ||
                    base.records[0]?.recordId !== company ||
                    base.records[0].archived)
                    return hidden;
            }
            catch (error) {
                if (error instanceof SemanticQueryPolicyDeniedError)
                    return hidden;
                throw error;
            }
            if (args.describe === true)
                return emit();
            if (noDays.length) {
                for (const [name, value] of noDays) {
                    const at = box(name);
                    if (!at)
                        return hidden;
                    Object.assign(at, { value, refused: NO_SUCH_DAY });
                }
                // What the report was divided by is not lost over a day.
                if (by)
                    output.keep = { by: by.id };
                return emit();
            }
            if (by) {
                const divided = await byKind(by);
                if (divided !== 'noList')
                    return divided;
                if (ask.mark)
                    return hidden;
                delete output.keep;
                asides.push(`Not shown by ${by.label}: you may not see the whole list, so only the whole company is shown.`);
            }
            if (statement) {
                const answer = await dated((asOf, from) => withTrustedRequestRead(pool, ctx, async (client) => {
                    await setTransactionDeadline(client, remaining);
                    return (await client.query('SELECT platform.ledger_statement_page($1,$2,$3,$4,$5,$6,$7,$8,$9) AS answer', [
                        ...access,
                        statement,
                        asOf,
                        from,
                        ask.currency ?? null,
                        ask.record ?? null,
                    ])).rows[0]?.answer;
                }));
                if (refused)
                    return refuse(refused, NO_REPORT_FOR_DAY);
                if (!answer)
                    return hidden;
                if (z.object({ kind: z.literal('narrow') }).safeParse(answer).success)
                    return narrow();
                const parsed = statementPage.safeParse(answer);
                if (!parsed.success || parsed.data.meta.company !== company)
                    return hidden;
                output.inputs[0].value = parsed.data.meta.through;
                output.inputs[1].value = parsed.data.meta.from;
                const target = recordInquiries(view, owner).find((q) => q.readModel?.binding === model.binding &&
                    q.readModel.resultFields.generalLedger);
                const laid = statementTables(parsed.data, target?.queryId);
                output.notes.push(...laid.notes, ...asides);
                output.tables.push(...laid.tables);
                if (kinds.length && !asides.length)
                    offerViews(parsed.data.meta.from, parsed.data.meta.through);
                facts = {
                    ...parsed.data,
                    groups: statementGroups(statement, parsed.data.rows),
                };
                statementRead = { page: parsed.data, detailQueryId: target?.queryId };
                if (Buffer.byteLength(JSON.stringify({ output, facts })) >
                    REPORT_READER_POLICY.bytes)
                    return narrow();
                return emit();
            }
            const stale = () => {
                output.notes.push('The report changed. Run it again.');
                return emit();
            };
            if (ask.cursor &&
                (!token ||
                    !(detail
                        ? z.tuple([z.string(), amount, z.int()])
                        : z.tuple([z.string(), z.boolean(), z.string(), z.string()])).safeParse(seek).success))
                return stale();
            const pageSize = ask.pageSize ?? REPORT_READER_POLICY.page;
            const raw = await dated((asOf, from) => withTrustedRequestRead(pool, ctx, async (client) => {
                await setTransactionDeadline(client, remaining);
                return (await client.query('SELECT platform.ledger_report_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS answer', [
                    ...access,
                    detail,
                    asOf,
                    from,
                    ask.account ?? null,
                    ask.currency ?? null,
                    !!ask.showZero,
                    ask.basis ?? 'ordinary',
                    seek ? JSON.stringify(seek) : null,
                    pageSize,
                ])).rows[0]?.answer;
            }));
            if (refused)
                return refuse(refused, NO_REPORT_FOR_DAY);
            if (!raw)
                return hidden;
            if (z.object({ kind: z.literal('narrow') }).safeParse(raw).success)
                return narrow();
            const parsed = page.safeParse(raw);
            if (!parsed.success)
                return hidden;
            const { meta, summary, rows, chartVersion } = parsed.data;
            const { readInstant, ...version } = meta;
            output.inputs[0].value = meta.asOf;
            if (detail)
                output.inputs[1].value = meta.from;
            const boundaryQuery = model.queries.periodBoundary?.targetId;
            const dependency = boundaryQuery
                ? registeredQueryFromPinnedView(view, boundaryQuery)
                : undefined;
            let relatedBoundary = 'unavailable';
            if (dependency?.queryType === 'get' &&
                !dependency.readModel &&
                dependency.selections.length === 1 &&
                dependency.legalEntityScope?.cardinality === 'exactlyOne') {
                try {
                    const peer = await req.gateway.invoke(view, {
                        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: dependency.queryId,
                        arguments: {
                            recordId: company,
                            [dependency.legalEntityScope.operand.parameterId]: company,
                        },
                    });
                    const row = peer.outcome === 'exact' && peer.records.length === 1
                        ? peer.records[0]
                        : undefined;
                    const fieldId = dependency.selections[0].fieldId;
                    const value = row?.recordId === company &&
                        !row.archived &&
                        !row.withheldFieldIds?.includes(fieldId)
                        ? row.values[fieldId]
                        : undefined;
                    if (value === null)
                        relatedBoundary = 'open';
                    else {
                        const instant = typeof value === 'string'
                            ? value
                            : value && typeof value === 'object' && 'instant' in value
                                ? value.instant
                                : undefined;
                        if (typeof instant === 'string' &&
                            Number.isFinite(Date.parse(instant)))
                            relatedBoundary = instant;
                    }
                }
                catch (error) {
                    if (!(error instanceof SemanticQueryPolicyDeniedError))
                        throw error;
                }
            }
            const binding = reportHash([
                view.principalId,
                view.tenantId,
                view.environmentId,
                ...access,
                definition.queryId,
                model.binding,
                input,
                version,
                chartVersion,
                summary,
                relatedBoundary,
            ]);
            if (token &&
                (binding !== token.binding || Date.parse(readInstant) >= token.expires))
                return stale();
            const next = (key) => sealReportCursor({
                binding,
                last: JSON.stringify(key),
                expires: Date.parse(readInstant) + 900000,
            });
            output.notes.push('Company ' + company, 'Books start ' + meta.booksStart, 'Books closed through ' + (meta.closedThrough ?? 'open'), periodBoundaryLabel(view.projections.surface.payload, boundaryQuery, dependency?.selections[0]?.fieldId) +
                ' ' +
                relatedBoundary, 'Posting coverage unavailable', 'Read ' +
                readInstant +
                ' · ' +
                meta.zone +
                ' · day starts ' +
                meta.boundary);
            const coverage = {
                ...meta,
                postingCoverage: 'unavailable',
                relatedClosedThrough: relatedBoundary,
            };
            if (detail) {
                const lines = line.array().safeParse(rows), periods = period.array().safeParse(summary);
                if (!lines.success || !periods.success)
                    return hidden;
                const displayed = lines.data.slice(0, pageSize);
                const body = [];
                const sourceCache = new Map();
                const visibleLines = [];
                for (const r of displayed) {
                    remaining();
                    const sourceKey = JSON.stringify([
                        r.has_source,
                        r.source_type_id,
                        r.record_id,
                        r.source_header_revision,
                    ]);
                    const source = sourceCache.get(sourceKey) ??
                        (await sourceReference(req, company, r));
                    sourceCache.set(sourceKey, source);
                    visibleLines.push(source === 'Withheld'
                        ? {
                            ...r,
                            source_type_id: null,
                            record_id: null,
                            source_header_revision: null,
                        }
                        : r);
                    body.push({ cells: journalLineCells(r, source) });
                }
                facts = { coverage, rows: visibleLines, totals: periods.data };
                output.tables.push({
                    label: 'Account totals',
                    columns: [
                        'Currency',
                        'Account',
                        'Name',
                        'Opening basis before ' + meta.from,
                        'Opening balance',
                        'Period debits',
                        'Period credits',
                        'Closing balance',
                    ],
                    rows: periods.data.map((r) => ({
                        cells: [
                            r.currency_code,
                            r.code,
                            r.label,
                            ask.basis !== 'earnings' &&
                                ['income', 'expense'].includes(r.class)
                                ? 'Fiscal year to date'
                                : 'All prior activity',
                            ...[r.opening, r.debits, r.credits, r.closing].map((v) => formatJournalAmount(v, r.minor_unit)),
                        ],
                    })),
                }, {
                    label: 'Journal lines',
                    paged: true,
                    columns: [
                        'Currency',
                        'Accounting date',
                        'Entry number',
                        'Line number',
                        'Account code',
                        'Account name',
                        'Role',
                        'Qualifier',
                        'Kind',
                        'Source reference',
                        'Debit',
                        'Credit',
                        'Running balance (entry order)',
                        'Entry ID',
                        'Account ID',
                    ],
                    rows: body,
                });
                const last = displayed.at(-1);
                if (last && lines.data.length > pageSize)
                    output.next = next([
                        last.currency_code,
                        last.entry_number,
                        last.line_number,
                    ]);
            }
            else {
                const figures = trialBalanceFigures(rows, summary);
                if (!figures)
                    return hidden;
                const target = recordInquiries(view, owner).find((q) => q.readModel?.binding === model.binding &&
                    q.readModel.resultFields.generalLedger);
                const displayed = figures.accounts.slice(0, pageSize);
                facts = {
                    coverage,
                    rows: displayed,
                    totals: figures.totals.map((r) => ({
                        ...r,
                        difference: (BigInt(r.dr) - BigInt(r.cr)).toString(),
                    })),
                };
                output.tables.push({
                    label: 'Account balances',
                    paged: true,
                    columns: [
                        'Currency',
                        'Account code',
                        'Account name',
                        'Class',
                        'Debit balance',
                        'Credit balance',
                    ],
                    rows: displayed.map((r) => {
                        const flow = ['income', 'expense'].includes(r.class);
                        const priorEnd = new Date(meta.fiscal + 'T00:00:00Z');
                        priorEnd.setUTCDate(priorEnd.getUTCDate() - 1);
                        const parameters = {
                            currency: r.currency_code,
                            asOf: r.account_id
                                ? meta.asOf
                                : priorEnd.toISOString().slice(0, 10),
                            from: flow
                                ? meta.fiscal
                                : r.account_id && meta.booksStart <= meta.asOf
                                    ? meta.booksStart
                                    : '0001-01-01',
                            basis: !r.account_id
                                ? 'earnings'
                                : flow
                                    ? 'fiscal'
                                    : 'ordinary',
                        };
                        if (r.account_id)
                            parameters.account = r.account_id;
                        return {
                            cells: [
                                r.currency_code,
                                r.code,
                                r.label,
                                r.class,
                                formatJournalAmount(r.dr, r.minor_unit),
                                formatJournalAmount(r.cr, r.minor_unit),
                            ],
                            ...(target
                                ? {
                                    drill: { column: 2, queryId: target.queryId, parameters },
                                }
                                : {}),
                        };
                    }),
                }, {
                    label: 'Whole trial balance',
                    columns: ['Currency', 'Debit', 'Credit', 'Difference', 'Check'],
                    rows: figures.totals.map((r) => {
                        const diff = BigInt(r.dr) - BigInt(r.cr);
                        return {
                            cells: [
                                r.currency_code,
                                ...[r.dr, r.cr, diff.toString()].map((v) => formatJournalAmount(v, r.minor_unit)),
                                diff === 0n ? 'Balanced' : 'Out of balance',
                            ],
                        };
                    }),
                });
                const last = displayed.at(-1);
                if (last && figures.accounts.length > pageSize)
                    output.next = next([
                        last.currency_code,
                        last.account_id === null,
                        last.code,
                        last.account_id ?? '',
                    ]);
            }
            if (Buffer.byteLength(JSON.stringify({ output, facts })) >
                REPORT_READER_POLICY.bytes)
                return narrow();
            return emit();
        };
        try {
            return await requestDeadline.run(remaining, async () => {
                const answer = await withReadSnapshot(pool, async () => {
                    const first = await heldSnapshot();
                    const response = await build();
                    return first && (await heldSnapshot()) === first
                        ? response
                        : hidden;
                }, {
                    retry: false,
                    joinExisting: true,
                    deadline: {
                        signal: AbortSignal.timeout(Math.max(1, Math.ceil(end - performance.now()))),
                        remainingMilliseconds: remaining,
                    },
                });
                if (answer.outcome !== 'exact')
                    return hidden;
                const live = await withTrustedRequestTransaction(pool, ctx, async (client) => (await client.query('SELECT platform.ledger_report_access($1,$2,$3,$4) AS ok', access)).rows[0]?.ok, remaining);
                if (!live)
                    return hidden;
                return statementRead ? await withBudget() : answer;
            });
        }
        catch (error) {
            if (error instanceof Error &&
                (('code' in error && error.code === '57014') ||
                    error.message === 'Report deadline exceeded' ||
                    error.name === 'TimeoutError')) {
                return {
                    ...hidden,
                    outcome: 'unsupported',
                    unsupportedReason: 'query-budget-exceeded',
                };
            }
            throw error;
        }
    };
}
export const reportReadRegistration = {
    binding: JOURNAL_INQUIRY_BINDING,
    capabilityId: JOURNAL_INQUIRY_CAPABILITY,
    engineGrants: [LEDGER_JOURNAL_READ_GRANT],
    create: reportReadModel,
};

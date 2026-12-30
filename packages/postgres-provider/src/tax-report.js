import { z } from 'zod';
import { JOURNAL_INQUIRY_BINDING } from '../../canonical-model/src/ledger-report.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, registeredQueryFromPinnedView, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { readPostingCoverage } from './ledger-posting-coverage.js';
import { formatMinor } from './ledger-statement-read.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withReadSnapshot, withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
/**
 * SALES-TAX-T8: the tax of one company's bills in a period, and its tie to the
 * books. The figures and the comparison come from `platform.tax_report_page`
 * (migration 0318), under the gate of every other ledger report; this module
 * parses them, names the documents this person may open and formats amounts.
 * The bills without an entry are counted in the same snapshot.
 */
export const TAX_FIGURES = [
    'all',
    'sold',
    'bare',
    'taxed',
    'untaxed',
    'collected',
    'claimed',
    'claimedByHand',
    'difference',
    'unclaimed',
];
export const TAX_ACCOUNT_FIGURES = [
    'bills',
    'hand',
    'opening',
    'movement',
];
const PAGE = REPORT_READER_POLICY.page;
const WHOLE = 500;
const minor = z.string().regex(/^-?\d+$/u);
const day = z.iso.date();
const count = z.int().min(0);
const currency = z.string().regex(/^[A-Z]{3}$/u);
const answered = z.object({
    kind: z.literal('report'),
    meta: z.object({
        company: z.uuid(),
        from: day,
        through: day,
        /** No first day was asked for: the month of the last day. */
        opened: z.boolean(),
        booksStart: day,
        closedThrough: day.nullable(),
        zone: z.string(),
        boundary: z.string(),
        readInstant: z.string(),
    }),
    currencies: z.record(currency, z.int().min(0).max(4)),
    sales: z.array(z.object({
        currency,
        all: minor,
        /** On documents with a tax answer, and on those without one. */
        sold: minor,
        bare: minor,
        bareCount: count,
    })),
    taxes: z.array(z.object({
        currency,
        tax: z.string().nullable(),
        label: z.string().nullable(),
        place: z.string().nullable(),
        taxed: minor,
        untaxed: minor,
        collected: minor,
        claimed: minor,
        /** A line of the journal that says so (SALES-TAX-T7A); in no other figure. */
        claimedByHand: minor,
        difference: minor,
        unclaimed: minor,
    })),
    accounts: z.array(z.object({
        currency,
        account: z.uuid(),
        code: z.string(),
        label: z.string(),
        collects: z.boolean(),
        bills: minor,
        hand: minor,
        opening: minor,
        movement: minor,
        difference: minor,
    })),
    /** Bills with tax from before the books started: never in them. */
    earlyCount: count,
    early: z.array(z.object({
        currency,
        day,
        stored: minor,
        type: z.string().nullable(),
        record: z.uuid().nullable(),
    })),
    brokenCount: count,
    broken: z.array(z.object({
        currency,
        why: z.enum(['differs', 'noStoredTax', 'noEntry', 'noVoidEntry']),
        day,
        entry: z.string().nullable(),
        void: z.boolean(),
        tax: z.string().nullable(),
        label: z.string().nullable(),
        account: z.string().nullable(),
        collects: z.boolean(),
        stored: minor,
        booked: minor,
        type: z.string().nullable(),
        record: z.uuid().nullable(),
    })),
    behind: z
        .object({
        count,
        sum: minor,
        rows: z.array(z.object({
            day,
            entry: z.string().nullable(),
            origin: z.enum(['bills', 'hand', 'opening']),
            void: z.boolean(),
            source: z.boolean(),
            type: z.string().nullable(),
            record: z.uuid().nullable(),
            amount: minor,
        })),
    })
        .optional(),
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isDay = (value) => value === undefined ||
    (/^\d{4}-\d{2}-\d{2}$/u.test(value) &&
        new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value);
const late = (error) => error instanceof Error && 'code' in error && error.code === '57014';
/** Each open-item operation of the application, with what it says of tax. */
const openItems = (view) => parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((operation) => operation.lifecycle === 'active' &&
    'openItem' in operation &&
    operation.openItem !== undefined
    ? [operation.openItem]
    : []);
/** What the application asks for its own ledger reports: permission and type. */
const ledgerInquiries = (view) => view.projections.query.payload.queries.flatMap((query) => query.lifecycle === 'active' &&
    query.readModel?.binding === JOURNAL_INQUIRY_BINDING
    ? [[query.permissionId, query.sourceEntityId]]
    : []);
/** Whether this application puts tax on a type of document at all. */
const taxesDocuments = (view) => openItems(view).some((binding) => ('tax' in binding && binding.tax !== undefined) ||
    ('issue' in binding &&
        'tax' in binding.issue &&
        binding.issue.tax !== undefined));
/**
 * The document as this person may read it, through the application's own read.
 * The database already left out the types they may not open; this asks for the
 * one record and its number.
 */
function documentNames(view, gateway, company) {
    const known = new Map();
    const numbers = new Map(openItems(view).flatMap((binding) => 'item' in binding
        ? [[binding.item.entityId, binding.item.numberFieldId]]
        : []));
    const { queries } = view.projections.query.payload;
    const read = async (type, record) => {
        const [found, ...more] = queries.filter((query) => query.sourceEntityId === type &&
            query.queryType === 'get' &&
            query.tier === 'q0' &&
            !query.readModel &&
            query.legalEntityScope?.cardinality === 'exactlyOne' &&
            query.lifecycle === 'active');
        const query = found && !more.length
            ? registeredQueryFromPinnedView(view, found.queryId)
            : undefined;
        if (!query?.legalEntityScope)
            return null;
        try {
            const answer = await gateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query.queryId,
                arguments: {
                    recordId: record,
                    [query.legalEntityScope.operand.parameterId]: company,
                    legalEntityId: company,
                },
            });
            const [row] = answer.records;
            if (answer.outcome !== 'exact' || row?.recordId !== record)
                return null;
            const numberField = numbers.get(type);
            const number = numberField && !row.withheldFieldIds?.includes(numberField)
                ? row.values[numberField]
                : null;
            return {
                type,
                record,
                number: typeof number === 'string' && number ? number : null,
            };
        }
        catch (error) {
            if (error instanceof SemanticQueryPolicyDeniedError)
                return null;
            throw error;
        }
    };
    return (type, record) => {
        if (type === null || record === null)
            return Promise.resolve(null);
        const key = `${type} ${record}`;
        const name = known.get(key) ?? read(type, record);
        known.set(key, name);
        return name;
    };
}
export function createTaxReportGateway({ pool, queryGateway, }) {
    const read = async (view, request) => {
        const { company, from, through, behind } = request;
        if (!UUID.test(company))
            return { kind: 'unavailable' };
        if (!isDay(from) || !isDay(through))
            return { kind: 'badDate' };
        if (from && through && from > through)
            return { kind: 'wrongDays' };
        const context = trustedContextForRequestRuntimeView(view);
        const access = [
            company,
            view.release.releaseId,
            view.pointer.fence,
            view.entryPolicyVersion,
        ];
        const size = request.whole ? WHOLE : PAGE;
        const page = request.whole ? 1 : Math.max(1, request.page ?? 1);
        const raw = await withReportReadSnapshot(pool, context, async (client) => {
            await client.query("SELECT set_config('statement_timeout',$1,true)", [
                String(REPORT_READER_POLICY.statementMs),
            ]);
            const report = (await client.query('SELECT platform.tax_report_page($1,$2,$3,$4,$5,$6,$7,$8,$9) AS answer', [
                ...access,
                from ?? null,
                through ?? null,
                behind ? JSON.stringify(behind) : null,
                (page - 1) * size,
                size,
            ])).rows[0]?.answer;
            const parsed = answered.safeParse(report);
            if (!parsed.success)
                return { report, parsed: null, coverage: null };
            const { meta } = parsed.data;
            return {
                report,
                parsed: parsed.data,
                coverage: await readPostingCoverage(client, {
                    company,
                    releaseId: view.release.releaseId,
                    fence: view.pointer.fence,
                    epoch: view.entryPolicyVersion,
                    from: meta.from,
                    to: meta.through,
                }),
            };
        });
        if (!raw.parsed) {
            const narrow = z
                .object({
                kind: z.literal('narrow'),
                from: day,
                longest: day.nullable(),
            })
                .safeParse(raw.report);
            if (narrow.success)
                return narrow.data;
            const refused = z
                .object({ kind: z.enum(['booksNotStarted', 'wrongDays']) })
                .safeParse(raw.report);
            if (refused.success)
                return { kind: refused.data.kind };
            return { kind: raw.report === null ? 'unavailable' : 'failed' };
        }
        const { broken, early, behind: rows, ...facts } = raw.parsed;
        if (rows && request.whole && rows.count > WHOLE)
            return { kind: 'tooManyRows' };
        const money = (value, unit) => formatMinor(value, facts.currencies[unit]);
        const nameOf = documentNames(view, queryGateway, company);
        const named = async (list) => {
            // One snapshot, so many names cost one connection and one identity check.
            return withReadSnapshot(pool, async () => {
                const done = [];
                for (const { type, record, ...rest } of list)
                    done.push({ ...rest, document: await nameOf(type, record) });
                return done;
            });
        };
        const { coverage } = raw;
        const report = {
            ...facts,
            sales: facts.sales.map((row) => ({
                ...row,
                all: money(row.all, row.currency),
                sold: money(row.sold, row.currency),
                bare: money(row.bare, row.currency),
            })),
            taxes: facts.taxes.map((row) => ({
                ...row,
                taxed: money(row.taxed, row.currency),
                untaxed: money(row.untaxed, row.currency),
                collected: money(row.collected, row.currency),
                claimed: money(row.claimed, row.currency),
                difference: money(row.difference, row.currency),
                unclaimed: money(row.unclaimed, row.currency),
                claimedByHand: money(row.claimedByHand, row.currency),
            })),
            accounts: facts.accounts.map((row) => ({
                ...row,
                bills: money(row.bills, row.currency),
                hand: money(row.hand, row.currency),
                opening: money(row.opening, row.currency),
                movement: money(row.movement, row.currency),
                difference: money(row.difference, row.currency),
            })),
            ties: facts.brokenCount === 0 &&
                facts.accounts.every((row) => BigInt(row.difference) === 0n),
            broken: (await named(broken)).map((row) => ({
                ...row,
                stored: money(row.stored, row.currency),
                booked: money(row.booked, row.currency),
            })),
            early: (await named(early)).map((row) => ({
                ...row,
                stored: money(row.stored, row.currency),
            })),
            behind: rows && behind
                ? {
                    count: rows.count,
                    sum: rows.count ? money(rows.sum, behind.currency) : '0',
                    page,
                    pages: Math.max(1, Math.ceil(rows.count / size)),
                    rows: (await named(rows.rows)).map((row) => ({
                        ...row,
                        amount: money(row.amount, behind.currency),
                    })),
                }
                : null,
            unposted: coverage.kind !== 'coverage'
                ? null
                : {
                    counts: coverage.totals.flatMap((row) => row.reason === 'posted' || row.reason === 'zeroTotal'
                        ? []
                        : [
                            {
                                currency: row.currency_code,
                                reason: row.reason,
                                count: row.count,
                            },
                        ]),
                    rows: await named(coverage.rows.map((row) => ({
                        currency: row.currency_code,
                        reason: row.reason,
                        day: row.withheld ? null : row.day,
                        type: row.withheld ? null : row.source_type_id,
                        record: row.withheld ? null : row.record_id,
                    }))),
                },
        };
        // Nothing is shown to a person whose right ended while it was read.
        const live = await withTrustedRequestTransaction(pool, context, async (client) => (await client.query('SELECT platform.tax_report_access($1,$2,$3,$4) AS ok', access)).rows[0]?.ok);
        return live ? report : { kind: 'unavailable' };
    };
    return {
        async offered(view) {
            const inquiries = ledgerInquiries(view);
            if (!inquiries.length || !taxesDocuments(view))
                return false;
            return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.tax_report_offered($1) AS ok', [JSON.stringify(inquiries)])).rows[0]?.ok === true);
        },
        async read(view, request) {
            try {
                return await read(view, request);
            }
            catch (error) {
                return late(error)
                    ? { kind: 'narrow', from: request.from ?? null, longest: null }
                    : { kind: 'failed' };
            }
        },
    };
}

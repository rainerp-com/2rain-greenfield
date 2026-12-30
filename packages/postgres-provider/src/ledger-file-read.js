import { z } from 'zod';
import { JOURNAL_INQUIRY_BINDING } from '../../canonical-model/src/ledger-report.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, registeredQueryFromPinnedView, } from '../../runtime/src/semantic-query-gateway.js';
import { formatMinor } from './ledger-budget.js';
import { journalLineCells } from './ledger-report-read-model.js';
import { recordLabel, recordLabelFields, UNOPENABLE_RECORD, UNTITLED_RECORD, } from './record-labels.js';
import { withReadSnapshot, withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
/** The most lines of one file. */
export const LEDGER_FILE_LINES = 50_000;
const PART = 2_000;
const FILE_MS = 60_000;
const STATEMENT_MS = 10_000;
/** Each holds a connection while it is read; pages need the others. */
const AT_ONCE = 2;
const units = z.string().regex(/^-?\d+$/u);
const day = z.iso.date();
const accountsAnswer = z.discriminatedUnion('kind', [
    z.object({
        kind: z.literal('accounts'),
        from: day,
        through: day,
        fiscal: day,
        booksStart: day,
        closedThrough: day.nullable(),
        zone: z.string(),
        boundary: z.string(),
        readInstant: z.string(),
        lines: z.int().nonnegative(),
        accounts: z.array(z.object({
            currency: z.string(),
            minorUnit: z.int().min(0).max(4),
            account: z.uuid().nullable(),
            code: z.string(),
            label: z.string(),
            opening: units,
            debits: units,
            credits: units,
            closing: units,
            lines: z.int().nonnegative(),
        })),
    }),
    z.object({
        kind: z.literal('twoYears'),
        from: day,
        through: day,
        fiscal: day,
    }),
    z.object({
        kind: z.literal('tooMany'),
        lines: z.int(),
        most: z.int(),
        from: day,
        fits: day.nullable(),
    }),
]);
const linesAnswer = z.array(z.object({
    currency: z.string(),
    code: z.string(),
    account: z.uuid(),
    entry: units,
    line: z.int(),
    day,
    kind: z.string(),
    source: z.boolean(),
    type: z.string().nullable(),
    record: z.uuid().nullable(),
    revision: units.nullable(),
    label: z.string(),
    role: z.string(),
    qualifier: z.string().nullable(),
    entryId: z.uuid(),
    side: z.enum(['D', 'C']),
    amount: units,
}));
/** A file that was begun and cannot be finished: it must not look whole. */
export class LedgerFileBrokenError extends Error {
    name = 'LedgerFileBrokenError';
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isDay = (value) => value === undefined || day.safeParse(value).success;
const pinnedQueries = (view) => view.projections.query.payload.queries.filter((query) => query.lifecycle === 'active');
const trialBalanceOf = (view) => pinnedQueries(view).find((query) => query.readModel?.binding === JOURNAL_INQUIRY_BINDING &&
    query.readModel.resultFields?.trialBalance !== undefined);
/** The record type whose books they are; null where this release has none. */
export const ledgerOwnerType = (view) => trialBalanceOf(view)?.sourceEntityId ?? null;
/** Whether this person may open the application's own trial balance here: the
 * journal inquiry right, asked of this person for this company. */
export async function mayOpenTrialBalance(view, gateway, company) {
    if (!UUID.test(company))
        return false;
    const found = trialBalanceOf(view);
    const query = found && registeredQueryFromPinnedView(view, found.queryId);
    if (!query?.legalEntityScope)
        return false;
    try {
        const answer = await gateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: company,
                [query.legalEntityScope.operand.parameterId]: company,
                describe: true,
            },
        });
        return answer.outcome === 'exact';
    }
    catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError)
            return false;
        throw error;
    }
}
/** The memo field of each journal type, by the type. */
function memoFields(view) {
    const { operations = [] } = view.projections.operation.payload;
    return new Map(operations.flatMap(({ documentPosting: posting }) => posting?.header && posting.roles?.memo
        ? [[posting.header.entity, posting.roles.memo]]
        : []));
}
/**
 * The documents of a part as this person may read them, a hundred at a time
 * through the type's own list. The page asks for each by the type's get; a
 * person who may not use that get reads no name here either.
 */
function documentNames(view, gateway, company) {
    const known = new Map();
    const memos = memoFields(view);
    const readable = new Map();
    const queriesOf = async (type) => {
        const held = readable.get(type);
        if (held !== undefined)
            return held;
        const plain = pinnedQueries(view).filter((query) => query.sourceEntityId === type &&
            query.tier === 'q0' &&
            !query.readModel &&
            query.legalEntityScope !== undefined &&
            query.filter?.kind === 'booleanPredicate' &&
            query.filter.value === true);
        const gets = plain.filter((query) => query.queryType === 'get' &&
            query.legalEntityScope?.cardinality === 'exactlyOne');
        const eligible = async (query) => (await gateway.previewEligibility(view, query.queryId, company)) ===
            'eligible';
        let found = null;
        if (gets.length === 1 && (await eligible(gets[0]))) {
            found = gets;
            for (const list of plain.filter((query) => query.queryType === 'list'))
                if (await eligible(list)) {
                    found = [list];
                    break;
                }
        }
        readable.set(type, found);
        return found;
    };
    const named = (type, row) => {
        const label = recordLabel(row, recordLabelFields(view, type));
        const memo = memos.get(type);
        const words = memo && !row.withheldFieldIds?.includes(memo) ? row.values[memo] : null;
        return {
            name: label === UNTITLED_RECORD || label === UNOPENABLE_RECORD ? '' : label,
            words: typeof words === 'string' ? words : '',
        };
    };
    return async (lines) => {
        const missing = new Map();
        for (const { type, record } of lines)
            if (type && record && !known.has(`${type} ${record}`)) {
                known.set(`${type} ${record}`, null);
                missing.set(type, (missing.get(type) ?? new Set()).add(record));
            }
        for (const [type, records] of missing) {
            const [query] = (await queriesOf(type)) ?? [];
            const registered = query && registeredQueryFromPinnedView(view, query.queryId);
            if (!query || !registered?.legalEntityScope)
                continue;
            const { cardinality, operand } = registered.legalEntityScope;
            const scope = {
                [operand.parameterId]: cardinality === 'exactlyOne' ? company : [company],
            };
            const ask = async (more) => {
                const answer = await gateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: registered.queryId,
                    arguments: { ...scope, ...more },
                });
                if (answer.outcome === 'exact')
                    for (const row of answer.records)
                        known.set(`${type} ${row.recordId}`, named(type, row));
            };
            const ids = [...records];
            if (query.queryType === 'get')
                for (const recordId of ids)
                    await ask({ recordId, legalEntityId: company });
            else {
                const size = Math.min(100, registered.maximumResultCount);
                for (let at = 0; at < ids.length; at += size)
                    await ask({
                        includeArchived: false,
                        list: {
                            schemaVersion: SHARED_LIST_QUERY_VERSION,
                            cursor: null,
                            matchMode: 'substring',
                            pageSize: size,
                            search: '',
                            sort: [],
                            relationLabels: [],
                            recordIds: ids.slice(at, at + size),
                        },
                    });
            }
        }
        return ({ type, record }) => type && record ? (known.get(`${type} ${record}`) ?? null) : null;
    };
}
const LIMITS = { lines: LEDGER_FILE_LINES, part: PART };
export function ledgerFileRead(pool, gateway) {
    const send = async (view, request, sink, begun, limits, 
    /** Only whether it can be made, and of which days. */
    look) => {
        const { company, from, through, currency } = request;
        if (!UUID.test(company))
            return { kind: 'unavailable' };
        if (!isDay(from) || !isDay(through))
            return { kind: 'badDate' };
        if (from && through && from > through)
            return { kind: 'wrongDays' };
        if (currency !== undefined && !/^[A-Z]{3}$/u.test(currency))
            return { kind: 'unavailable' };
        if (!(await mayOpenTrialBalance(view, gateway, company)))
            return { kind: 'unavailable' };
        const context = trustedContextForRequestRuntimeView(view);
        const access = [
            company,
            view.release.releaseId,
            view.pointer.fence,
            view.entryPolicyVersion,
        ];
        const end = performance.now() + FILE_MS;
        const left = () => {
            const ms = Math.ceil(end - performance.now());
            if (ms <= 0)
                throw new Error('Report deadline exceeded');
            return Math.min(STATEMENT_MS, ms);
        };
        const answer = await requestDeadline.run(left, () => withReadSnapshot(pool, async () => {
            // A read that ends the snapshot would go on in a later one.
            let snapshot;
            const ask = async (sql, values) => {
                const { held, answered } = await withTrustedRequestRead(pool, context, async (client, handle) => ({
                    held: handle,
                    answered: (await client.query(sql, [
                        ...access,
                        ...values,
                    ])).rows[0]?.answer,
                }));
                snapshot ??= held;
                if (!held || held !== snapshot)
                    throw new LedgerFileBrokenError('The snapshot did not last');
                return answered;
            };
            const head = await ask('SELECT platform.ledger_file_accounts($1,$2,$3,$4,$5::date,$6::date,$7,$8) AS answer', [from ?? null, through ?? null, currency ?? null, limits.lines]);
            if (head === null)
                return { kind: 'unavailable' };
            const found = accountsAnswer.parse(head);
            if (found.kind !== 'accounts')
                return found;
            const { accounts, ...facts } = found;
            if (look) {
                look(facts);
                return { kind: 'sent' };
            }
            const nameOf = documentNames(view, gateway, company);
            const waiting = [...accounts];
            let open;
            const row = (kind, of) => ({
                row: kind,
                currency: of.currency,
                code: of.code,
                label: of.label,
                day: kind === 'opening' ? found.from : found.through,
                balance: formatMinor(of[kind], of.minorUnit),
            });
            const close = (rows) => {
                if (!open)
                    return;
                const { of, balance, debits, credits, lines } = open;
                if (balance !== BigInt(of.closing) ||
                    debits !== BigInt(of.debits) ||
                    credits !== BigInt(of.credits) ||
                    lines !== of.lines)
                    throw new LedgerFileBrokenError('The lines of an account do not reach its closing balance');
                rows.push(row('closing', of));
                open = undefined;
            };
            const next = (rows) => {
                close(rows);
                const of = waiting.shift();
                if (!of)
                    throw new LedgerFileBrokenError('A line has no account');
                rows.push(row('opening', of));
                open = {
                    of,
                    balance: BigInt(of.opening),
                    debits: 0n,
                    credits: 0n,
                    lines: 0,
                };
                return open;
            };
            let seek = null;
            let started = false;
            for (;;) {
                const lines = linesAnswer.parse(await ask('SELECT platform.ledger_file_lines($1,$2,$3,$4,$5::date,$6::date,$7,NULL,false,$8,$9) AS answer', [
                    found.from,
                    found.through,
                    currency ?? null,
                    seek && JSON.stringify(seek),
                    limits.part,
                ]));
                const document = await nameOf(lines);
                const rows = [];
                for (const line of lines) {
                    let at = open;
                    // An account without a line in the period stands on its own.
                    while (!at ||
                        at.of.account !== line.account ||
                        at.of.currency !== line.currency)
                        at = next(rows);
                    const amount = BigInt(line.amount);
                    if (line.side === 'D')
                        at.debits += amount;
                    else
                        at.credits += amount;
                    at.balance += line.side === 'D' ? amount : -amount;
                    at.lines += 1;
                    const money = (value) => formatMinor(value, at.of.minorUnit);
                    const named = document(line);
                    rows.push({
                        row: 'line',
                        currency: line.currency,
                        code: at.of.code,
                        label: at.of.label,
                        day: line.day,
                        balance: money(at.balance.toString()),
                        line: {
                            entry: line.entry,
                            kind: line.kind,
                            words: named?.words ?? '',
                            from: !line.source
                                ? 'none'
                                : named
                                    ? { type: line.type, name: named.name }
                                    : 'withheld',
                            debit: money(line.side === 'D' ? line.amount : '0'),
                            credit: money(line.side === 'C' ? line.amount : '0'),
                        },
                    });
                }
                const last = lines.at(-1);
                const done = lines.length < limits.part || !last;
                if (done) {
                    while (waiting.length)
                        next(rows);
                    close(rows);
                }
                if (!started) {
                    begun();
                    sink.start(facts);
                    started = true;
                }
                await sink.rows(rows);
                if (done)
                    return { kind: 'sent' };
                seek = [
                    last.currency,
                    last.code,
                    last.account,
                    last.entry,
                    last.line,
                ];
            }
        }, {
            // What was sent cannot be sent again.
            retry: false,
            deadline: {
                signal: AbortSignal.timeout(FILE_MS),
                remainingMilliseconds: left,
            },
        }));
        if (answer.kind !== 'sent')
            return answer;
        // Whoever lost the right meanwhile keeps no whole file.
        const live = await withTrustedRequestTransaction(pool, context, async (client) => (await client.query('SELECT platform.ledger_report_access($1,$2,$3,$4) AS ok', access)).rows[0]?.ok);
        if (!live)
            throw new LedgerFileBrokenError('The right ended meanwhile');
        return answer;
    };
    /**
     * All rows of "Journal lines" behind a first page of the ledger, or null
     * when they do not reach that page's totals: the books changed since.
     */
    const detail = async (view, request) => {
        const { company, from, through, currency, account, basis } = request;
        const lines = [];
        let seek = null;
        return withReadSnapshot(pool, async () => {
            for (;;) {
                const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT platform.ledger_file_lines($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$10,$11) AS answer', [
                    company,
                    view.release.releaseId,
                    view.pointer.fence,
                    view.entryPolicyVersion,
                    from,
                    through,
                    currency ?? null,
                    account ?? null,
                    (basis ?? 'ordinary') !== 'ordinary',
                    seek && JSON.stringify(seek),
                    PART,
                ]));
                if (!rows[0]?.answer)
                    return null;
                const part = linesAnswer.parse(rows[0].answer);
                lines.push(...part);
                const last = part.at(-1);
                if (!last || part.length < PART)
                    break;
                if (lines.length >= LEDGER_FILE_LINES)
                    return null;
                seek = [
                    last.currency,
                    last.code,
                    last.account,
                    last.entry,
                    last.line,
                ];
            }
            const document = await documentNames(view, gateway, company)(lines);
            const minor = (value) => BigInt(value.replace('.', ''));
            const accounts = new Map(request.totals.map((of) => [
                `${of.currency} ${of.code}`,
                {
                    of,
                    unit: of.opening.split('.')[1]?.length ?? 0,
                    running: minor(of.opening),
                    debits: 0n,
                    credits: 0n,
                },
            ]));
            const cells = [];
            for (const line of lines) {
                const at = accounts.get(`${line.currency} ${line.code}`);
                if (!at)
                    return null;
                const amount = BigInt(line.amount);
                const [dr, cr] = line.side === 'D' ? [amount, 0n] : [0n, amount];
                at.debits += dr;
                at.credits += cr;
                at.running += dr - cr;
                cells.push(journalLineCells({
                    currency_code: line.currency,
                    minor_unit: at.unit,
                    account_id: line.account,
                    code: line.code,
                    label: line.label,
                    entry_id: line.entryId,
                    entry_number: line.entry,
                    line_number: line.line,
                    day: line.day,
                    role_id: line.role,
                    qualifier: line.qualifier,
                    entry_kind: line.kind,
                    dr: dr.toString(),
                    cr: cr.toString(),
                    running: at.running.toString(),
                }, !line.source
                    ? '—'
                    : line.revision !== null && document(line)
                        ? [line.type, line.record, 'revision ' + line.revision].join(' · ')
                        : 'Withheld'));
            }
            for (const { of, running, debits, credits } of accounts.values())
                if (running !== minor(of.closing) ||
                    debits !== minor(of.debits) ||
                    credits !== minor(of.credits))
                    return null;
            // The page goes by currency, entry and line, whatever the account.
            return cells.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) ||
                Number(a[2]) - Number(b[2]) ||
                Number(a[3]) - Number(b[3]));
        }, { joinExisting: true });
    };
    /** Whose files are being made: one at a time for each person. */
    const running = new Set();
    /** In words, whatever kept a file that was not begun. */
    const notBegun = (error) => ({
        kind: error instanceof Error &&
            (('code' in error && error.code === '57014') ||
                error.name === 'TimeoutError' ||
                error.message === 'Report deadline exceeded')
            ? 'slow'
            : 'failed',
    });
    return {
        detail,
        /** What `whole` would say of these days, and the days it would hold. */
        async head(view, request, limits = LIMITS) {
            let head;
            const nothing = { start: () => undefined, rows: () => undefined };
            try {
                const answer = await send(view, request, nothing, () => undefined, limits, (found) => {
                    head = found;
                });
                if (answer.kind !== 'sent')
                    return answer;
            }
            catch (error) {
                return notBegun(error);
            }
            return head ? { kind: 'head', head } : { kind: 'failed' };
        },
        /**
         * Answers `sent` when the whole file went into `sink`, or why nothing did.
         * Throws when it was begun and could not be finished.
         */
        async whole(view, request, sink, limits = LIMITS) {
            const { tenantId, principalId } = view;
            const who = `${tenantId} ${principalId}`;
            if (running.size >= AT_ONCE || running.has(who))
                return { kind: 'busy' };
            let started = false;
            running.add(who);
            try {
                return await send(view, request, sink, () => {
                    started = true;
                }, limits);
            }
            catch (error) {
                if (started)
                    throw error;
                return notBegun(error);
            }
            finally {
                running.delete(who);
            }
        },
    };
}

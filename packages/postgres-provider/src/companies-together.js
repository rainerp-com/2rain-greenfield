import { z } from 'zod';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { formatMinor, statementPage } from './ledger-statement-read.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
/**
 * INTERCO-REPORT-1: the income statement and the balance sheet of several
 * companies side by side, what is taken out between them, and the sum. The
 * facts come from `platform.ledger_companies_together` (migration 0380): each
 * company's own two statements, the accounts the companies set for each other
 * and the steps between them. This module only adds up, in whole cents.
 *
 * INTERCO-BILL-1: a paper of one company that is linked to a paper of another
 * stands on receivable and payable, not on the pair's accounts. What both still
 * have open is taken out of the two accounts (`linked`), and only where the
 * papers of each company agree with its books and one account holds them.
 * What cannot be read or proved is named as not taken out, never as 0.00. The
 * income and the cost of such papers are not taken out.
 */
const MOST_COMPANIES = 50;
const minor = z.string().regex(/^-?\d+$/u);
const day = z.iso.date();
const side = z.object({
    company: z.uuid(),
    account_id: z.uuid(),
    code: z.string(),
    label: z.string(),
    group: z.string(),
    class: z.enum(['income', 'expense']),
    amount: minor,
});
const togetherFacts = z.object({
    kind: z.literal('together'),
    from: day,
    through: day,
    readInstant: z.string(),
    companies: z
        .array(z.object({
        company: z.uuid(),
        income: statementPage,
        balance: statementPage,
    }))
        .min(2)
        .max(MOST_COMPANIES),
    pairs: z.array(z.object({
        company: z.uuid(),
        other: z.uuid(),
        dueFrom: z.uuid(),
        dueTo: z.uuid(),
    })),
    steps: z.array(z.object({
        step: z.uuid(),
        undone: z.boolean(),
        day,
        sides: z.tuple([side, side]),
    })),
});
const refused = z.union([
    z.object({ kind: z.literal('failed') }),
    z.object({
        kind: z.enum(['booksNotStarted', 'narrow']),
        companies: z.array(z.uuid()),
    }),
    z.object({
        kind: z.literal('currencies'),
        companies: z.array(z.object({ company: z.uuid(), currencies: z.array(z.string()) })),
    }),
]);
const CLASSES = [
    'income',
    'expense',
    'asset',
    'liability',
    'equity',
];
const total = (sum) => sum.companies.reduce((all, one) => all + one, sum.between);
/** "314.0000" in whole cents of the report's currency; null when it has more. */
const minorOf = (amount, unit) => {
    const found = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount);
    if (!found)
        return null;
    const [, sign, whole, part = ''] = found;
    if (/[^0]/u.test(part.slice(unit)))
        return null;
    return BigInt(sign + whole + part.slice(0, unit).padEnd(unit, '0'));
};
const PAPER_ACCOUNTS = {
    receivable: 'northstar.ledger:role.receivable',
    payable: 'northstar.ledger:role.payable',
};
/** Add the companies up. Every amount of the answer is formatted here. */
export function addTogether(facts, linkedOwed = []) {
    const ids = facts.companies.map(({ company }) => company);
    const at = new Map(ids.map((id, n) => [id, n]));
    const pages = facts.companies.flatMap((c) => [c.income, c.balance]);
    const unit = pages
        .flatMap((page) => page.rows)
        .find((row) => row.current !== '0');
    const money = (value) => formatMinor(value.toString(), unit?.minor_unit ?? 2);
    const nothing = () => ({ companies: ids.map(() => 0n), between: 0n });
    const lines = new Map();
    /**
     * One line for several companies only where code, name and kind are the same.
     * "Earnings not yet closed" is no account and has no kind: one for all.
     */
    const lineOf = (row) => {
        const key = JSON.stringify([row.class, row.group, row.code, row.label]);
        const line = lines.get(key) ?? {
            class: row.class,
            code: row.code,
            label: row.label,
            held: new Set(),
            ...nothing(),
        };
        lines.set(key, line);
        return line;
    };
    /** What each company's account holds, and the line it stands in. */
    const accounts = new Map();
    for (const [n, { income, balance }] of facts.companies.entries())
        for (const row of [...income.rows, ...balance.rows]) {
            const amount = BigInt(row.current);
            if (amount === 0n)
                continue;
            const line = lineOf(row);
            line.companies[n] += amount;
            line.held.add(n);
            if (row.account_id)
                accounts.set(`${ids[n]} ${row.account_id}`, { line, amount });
        }
    // What two of them owe each other, each direction by itself: the account of
    // the one that is owed, and the account of the one that owes.
    const owed = [];
    const unset = [];
    let unmatched = 0n;
    const pairOf = (company, other) => facts.pairs.find((p) => p.company === company && p.other === other);
    const takeOut = (company, account) => {
        const held = account && accounts.get(`${company} ${account}`);
        if (!held)
            return 0n;
        held.line.between -= held.amount;
        return held.amount;
    };
    for (const one of ids)
        for (const other of ids) {
            if (one === other)
                continue;
            const [mine, theirs] = [pairOf(one, other), pairOf(other, one)];
            if (!mine && !theirs) {
                if (at.get(one) < at.get(other))
                    unset.push([one, other]);
                continue;
            }
            const saysOwed = takeOut(one, mine?.dueFrom);
            const saysOwing = takeOut(other, theirs?.dueTo);
            if (saysOwed === 0n && saysOwing === 0n)
                continue;
            const signed = saysOwed - saysOwing;
            unmatched += signed;
            owed.push({
                owed: one,
                owing: other,
                saysOwed: money(saysOwed),
                saysOwing: money(saysOwing),
                difference: signed ? money(signed < 0n ? -signed : signed) : null,
                signed: money(signed),
                accounts: [!!mine, !!theirs],
            });
        }
    // What an invoice of one and the bill of the other still have open: the
    // smaller of the two leaves the receivable and the payable account.
    const paperAccount = (company, kind) => {
        const rows = facts.companies
            .find((one) => one.company === company)
            .balance.rows.filter((row) => row.group === PAPER_ACCOUNTS[kind] && row.current !== '0');
        const [only, ...more] = rows;
        return {
            total: rows.reduce((all, row) => all + BigInt(row.current), 0n),
            line: only?.account_id && !more.length
                ? accounts.get(`${company} ${only.account_id}`).line
                : null,
        };
    };
    const linked = linkedOwed.flatMap(({ seller, buyer, rows }) => {
        const between = { seller, buyer };
        if (!rows)
            return [{ ...between, taken: null, why: 'unread' }];
        return rows.flatMap((row) => {
            const cents = (amount) => minorOf(amount, unit?.minor_unit ?? 2);
            const [to, by] = [cents(row.owedToSeller), cents(row.owedByBuyer)];
            if (to === 0n && by === 0n)
                return [];
            if (to === null || by === null || row.currency !== unit?.currency_code)
                return [{ ...between, taken: null, why: 'unread' }];
            const said = {
                ...between,
                owedToSeller: money(to),
                owedByBuyer: money(by),
                difference: to === by ? null : money(to > by ? to - by : by - to),
            };
            const taken = to < by ? to : by;
            // Open on one side only: nothing stands twice.
            if (taken === 0n)
                return [{ ...said, taken: money(0n) }];
            const mine = paperAccount(seller, 'receivable');
            const theirs = paperAccount(buyer, 'payable');
            if (row.sellerBooks === null ||
                row.buyerBooks === null ||
                cents(row.sellerBooks) !== mine.total ||
                cents(row.buyerBooks) !== theirs.total)
                return [{ ...said, taken: null, why: 'books' }];
            if (!mine.line || !theirs.line)
                return [{ ...said, taken: null, why: 'accounts' }];
            mine.line.between -= taken;
            theirs.line.between -= taken;
            return [{ ...said, taken: money(taken) }];
        });
    });
    // An income of one that is a cost of the other counts twice: both go.
    const steps = facts.steps.map(({ day: on, undone, sides }) => {
        for (const taken of sides) {
            const line = lineOf(taken);
            line.between -= BigInt(taken.amount);
            line.held.add(at.get(taken.company));
        }
        const shown = (kind) => {
            const { company, code, label, amount } = sides.find((s) => s.class === kind);
            return { company, code, label, amount: money(BigInt(amount)) };
        };
        return { day: on, undone, income: shown('income'), cost: shown('expense') };
    });
    const amounts = (sum) => ({
        companies: sum.companies.map(money),
        between: money(sum.between),
        together: money(total(sum)),
    });
    const addUp = (signOf) => {
        const sum = nothing();
        for (const line of lines.values()) {
            const sign = signOf(line.class);
            for (const [n, amount] of line.companies.entries())
                sum.companies[n] += sign * amount;
            sum.between += sign * line.between;
        }
        return sum;
    };
    const only = (...kinds) => addUp((kind) => (kinds.includes(kind) ? 1n : 0n));
    const shown = (kinds) => [...lines.values()]
        .filter((line) => kinds.includes(line.class) &&
        (line.between !== 0n || line.companies.some((a) => a !== 0n)))
        .sort((a, b) => CLASSES.indexOf(a.class) - CLASSES.indexOf(b.class) ||
        // An account without a code is "Earnings not yet closed": the last.
        Number(a.code === '') - Number(b.code === '') ||
        (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) ||
        (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
        .map((line) => ({
        class: line.class,
        code: line.code,
        label: line.label,
        only: line.held.size === 1 ? ids[[...line.held][0]] : null,
        ...amounts(line),
    }));
    const [assets, claims] = [only('asset'), only('liability', 'equity')];
    const left = total(assets) + unmatched - total(claims);
    return {
        kind: 'together',
        from: facts.from,
        through: facts.through,
        readInstant: facts.readInstant,
        companies: ids,
        closedThrough: facts.companies.map(({ income }) => income.meta.closedThrough),
        currency: unit?.currency_code ?? null,
        income: {
            lines: shown(['income', 'expense']),
            income: amounts(only('income')),
            cost: amounts(only('expense')),
            result: amounts(addUp((kind) => kind === 'income' ? 1n : kind === 'expense' ? -1n : 0n)),
        },
        balance: {
            lines: shown(['asset', 'liability', 'equity']),
            assets: amounts(assets),
            claims: amounts(claims),
            left: money(left),
            balanced: left === 0n &&
                assets.companies.every((amount, n) => amount === claims.companies[n]),
        },
        owed,
        unset,
        steps,
        linked,
    };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
    new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value;
export function createCompaniesTogetherGateway({ pool, linkedOwed, }) {
    const accessOf = (view) => [
        view.release.releaseId,
        view.pointer.fence,
        view.entryPolicyVersion,
    ];
    const allowed = async (client, view, companies) => (await client.query('SELECT platform.ledger_together_companies($1::uuid[],$2,$3,$4)::text[] AS ids', [companies, ...accessOf(view)])).rows[0].ids;
    const read = async (view, request) => {
        const { from, through } = request;
        const companies = [...new Set(request.companies)];
        if (!companies.every((id) => UUID.test(id)))
            return { kind: 'unavailable' };
        if (companies.length < 2)
            return { kind: 'fewer' };
        if (companies.length > MOST_COMPANIES)
            return { kind: 'tooMany', most: MOST_COMPANIES };
        if (!isDay(from) || !isDay(through))
            return { kind: 'badDate' };
        if (from > through)
            return { kind: 'wrongDays' };
        const context = trustedContextForRequestRuntimeView(view);
        const raw = await withReportReadSnapshot(pool, context, async (client) => {
            await client.query("SELECT set_config('statement_timeout',$1,true)", [
                String(REPORT_READER_POLICY.statementMs),
            ]);
            return (await client.query('SELECT platform.ledger_companies_together($1::uuid[],$2,$3,$4,$5,$6) AS answer', [companies, ...accessOf(view), from, through])).rows[0]?.answer;
        });
        if (raw === null)
            return { kind: 'unavailable' };
        const said = refused.safeParse(raw);
        const facts = said.success ? null : togetherFacts.safeParse(raw);
        if (facts && !facts.success)
            return { kind: 'failed' };
        const linked = [];
        if (facts) {
            const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
            for (const seller of companies)
                for (const buyer of companies) {
                    if (seller === buyer)
                        continue;
                    // Never a report of which a part was not asked for.
                    if (performance.now() > end)
                        return { kind: 'narrow', companies: [] };
                    linked.push({
                        seller,
                        buyer,
                        rows: await linkedOwed(view, seller, buyer, through),
                    });
                }
        }
        // Nothing is shown to a person whose right ended while it was read, in any
        // of the companies; a refusal that names one is no exception.
        const still = await withTrustedRequestTransaction(pool, context, (client) => allowed(client, view, companies));
        if (still.length !== companies.length)
            return { kind: 'unavailable' };
        return said.success ? said.data : addTogether(facts.data, linked);
    };
    return {
        async offered(view, companies) {
            if (companies.length < 2)
                return [];
            return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => allowed(client, view, companies));
        },
        async read(view, request) {
            try {
                return await read(view, request);
            }
            catch (error) {
                return error instanceof Error &&
                    'code' in error &&
                    error.code === '57014'
                    ? { kind: 'narrow', companies: [] }
                    : { kind: 'failed' };
            }
        },
    };
}

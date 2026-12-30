"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sum = void 0;
exports.cents = cents;
exports.ledgerFileWorld = ledgerFileWorld;
/**
 * LEDGER-FILE-1: two companies with books of their own, a rental company and a
 * repair shop, and their ledger read whole by the engine, as the person who
 * asks. Every name and amount is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const monthly_books_world_js_1 = require("./monthly-books-world.js");
const visible_text_js_1 = require("./visible-text.js");
/** 1234.50 as 123450; a cell that is no plain figure is a fault. */
function cents(cell) {
    strict_1.default.match(cell, /^-?\d+\.\d\d$/u, `not a plain amount: ${cell}`);
    return Number(cell.replace('.', ''));
}
const sum = (values) => values.reduce((all, one) => all + one, 0);
exports.sum = sum;
async function ledgerFileWorld(w) {
    const company = async (code, name) => {
        const id = (0, node_crypto_1.randomUUID)();
        const made = await w.world.invoke('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
                [`${monthly_books_world_js_1.NS}:field.legal_entity_code`]: code,
                [`${monthly_books_world_js_1.NS}:field.legal_entity_name`]: name,
                [`${monthly_books_world_js_1.NS}:field.legal_entity_is_default`]: false,
                [`${monthly_books_world_js_1.NS}:field.legal_entity_status`]: `${monthly_books_world_js_1.NS}:option.legal_entity_status_active`,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        await w.openBooks(id, '2024-01-01');
        return id;
    };
    const write = (owner, day, lines, currency = 'CAD', source) => w.asOwner("SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$4,$5,$6,NULL)", [
        w.releaseId,
        owner,
        JSON.stringify({ civil: day }),
        currency,
        JSON.stringify(lines.map(([code, side, amount]) => ({
            accountId: w.accounts.get(`${owner} ${code}`),
            side,
            amount,
        }))),
        {
            operationReceiptId: (0, node_crypto_1.randomUUID)(),
            entryOrdinal: 1,
            ...(source && {
                sourceTypeId: source.type,
                recordId: source.record,
                sourceHeaderRevision: 1,
            }),
        },
    ]);
    /** One page of a report of the company page: the cells of its rows. */
    const page = async (owner, query, inquiry) => {
        const response = await fetch(`${w.app.baseUrl}/?${new URLSearchParams({
            surface: `${monthly_books_world_js_1.NS}:surface.legal_entity_detail`,
            record: owner,
            inquiry: `${monthly_books_world_js_1.NS}:query.bookkeeping_${query}`,
            ...Object.fromEntries(Object.entries(inquiry).map(([k, v]) => [`inquiry.${k}`, v])),
        }).toString()}`, { headers: { cookie: 'northstar-demo-actor=manager' } });
        const text = await response.text();
        strict_1.default.equal(response.status, 200);
        return [...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)].map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) => (0, visible_text_js_1.withoutTags)(cell).trim()));
    };
    const files = w.app.runtime.ledgerFiles;
    const as = (actor, work) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, work);
    /** The whole ledger as the engine hands it on: its head, then its rows. */
    const whole = async (company, ask = {}, actor = 'manager', limits, each) => {
        const rows = [];
        let head = null;
        let parts = 0;
        const answer = await as(actor, (view) => files.whole(view, { company, ...ask }, {
            start(found) {
                head = found;
            },
            async rows(more) {
                rows.push(...more);
                parts += 1;
                await each?.(parts);
            },
        }, limits));
        return { answer, head: head, rows, parts };
    };
    /** More accounts than one page of the trial balance shows. */
    const manyAccounts = async (owner, many) => {
        const codes = Array.from({ length: many }, (_, at) => String(7000 + at));
        for (const code of codes) {
            const id = (0, node_crypto_1.randomUUID)();
            w.accounts.set(`${owner} ${code}`, id);
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [owner, id, code, 'northstar.ledger:role.expense', `Cost ${code}`]);
        }
        return codes;
    };
    return {
        ...w,
        company,
        write,
        page,
        as,
        files,
        whole,
        manyAccounts,
        ACCOUNTS: monthly_books_world_js_1.ACCOUNTS,
    };
}

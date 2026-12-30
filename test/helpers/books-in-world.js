"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.words = exports.withBooksIn = exports.JOURNAL = exports.entriesPage = void 0;
/**
 * BOOKS-IN-1: a company with books whose journals take a list of entries, as the
 * Customize form offers it, and the pages that bring one in. Accounts, names and
 * amounts are invented.
 */
const visible_text_js_1 = require("./visible-text.js");
const file_jobs_world_js_1 = require("./file-jobs-world.js");
const monthly_books_world_js_1 = require("./monthly-books-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
var books_in_designs_js_1 = require("./books-in-designs.js");
Object.defineProperty(exports, "entriesPage", { enumerable: true, get: function () { return books_in_designs_js_1.entriesPage; } });
Object.defineProperty(exports, "JOURNAL", { enumerable: true, get: function () { return books_in_designs_js_1.JOURNAL; } });
const withBooksIn = (slug, chain, run) => (0, monthly_books_world_js_1.withMonthlyBooks)(slug, chain, (w) => run({ ...w, ...(0, file_jobs_world_js_1.jobsOf)(shopLike(w)), ...readsOf(w) }));
exports.withBooksIn = withBooksIn;
/** What the pages of a file ask of a world. */
const shopLike = (w) => {
    const base = w.app.baseUrl;
    const importPath = (list, company = agent_world_js_1.COMPANY) => `/?${new URLSearchParams({
        importFile: `${monthly_books_world_js_1.NS}:surface.${list}_list`,
        importCompany: company,
    }).toString()}`;
    const headers = (actor) => ({
        cookie: `northstar-demo-actor=${actor}`,
        'sec-fetch-site': 'same-origin',
    });
    const answer = async (response) => ({
        status: response.status,
        html: await response.text(),
    });
    return {
        f: { app: w.app },
        importPath,
        get: async (path, actor = 'manager') => answer(await fetch(base + path, { headers: headers(actor) })),
        post: async (list, form, actor = 'manager', company) => answer(await fetch(base + importPath(list, company), {
            method: 'POST',
            headers: {
                ...headers(actor),
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams(form).toString(),
        })),
    };
};
function readsOf(w) {
    return {
        importPath: (list, company) => shopLike(w).importPath(list, company),
        get: (path, actor) => shopLike(w).get(path, actor),
        /** Every account in minor units, debit above nothing. */
        balances: async (company = agent_world_js_1.COMPANY, through = '9999-12-31') => Object.fromEntries((await w.asOwner(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount
               FROM platform.ledger_lines l
               JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
               JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
              WHERE l.company_id = $1 AND x.accounting_date <= $2::date GROUP BY 1 ORDER BY 1`, [company, through])).map(({ code, amount }) => [code, amount])),
        entryCount: async (company = agent_world_js_1.COMPANY) => Number((await w.asOwner('SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id = $1', [company]))[0].n),
    };
}
const words = (html) => (0, visible_text_js_1.visibleText)((/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html).replaceAll('<', ' <'))
    .replace(/\s+/gu, ' ')
    .trim();
exports.words = words;

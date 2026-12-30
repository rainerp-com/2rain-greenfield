"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withMovingOver = exports.listOf = exports.movingOverDesign = exports.pageStep = exports.PAYMENT = exports.OLD_BOOKS = exports.COMPANIES = exports.JOURNAL = void 0;
exports.worldOf = worldOf;
exports.chooses = chooses;
/**
 * BOOKS-IN-1, part 2: a shop that moves over from other books: its open bills
 * (MOVE-IN-1), and the pages that take its accounts and its balances, as the
 * Customize form offers them. Accounts, names and amounts are invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const declare_file_import_js_1 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const file_import_js_1 = require("../../packages/canonical-model/src/file-import.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const as_drafted_js_1 = require("./as-drafted.js");
const books_in_designs_js_1 = require("./books-in-designs.js");
const file_jobs_world_js_1 = require("./file-jobs-world.js");
const move_in_design_js_1 = require("./move-in-design.js");
const move_in_world_js_1 = require("./move-in-world.js");
const postgres_js_1 = require("./postgres.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const visible_text_js_1 = require("./visible-text.js");
const workbook_js_1 = require("./workbook.js");
const NS = 'northstar.app';
exports.JOURNAL = 'bookkeeping_draft';
exports.COMPANIES = 'legal_entity';
exports.OLD_BOOKS = `${exports.JOURNAL}|Old books by month`;
/** What a customer paid and is not used yet: open as well when books start. */
exports.PAYMENT = 'custom_customer_payments';
/** The page a step of the catalogue starts with, as the form sends it back. */
const pageStep = (local, kind) => ({
    name: `Rows for ${local} ${kind ?? ''}`,
    draft: (authored) => {
        const offer = (0, declare_file_import_js_1.fileImportOffers)(authored).find((one) => one.entityId === `${NS}:entity.${local}` &&
            one.step?.kind === kind &&
            one.step !== undefined &&
            !one.page &&
            !one.off);
        strict_1.default.ok(offer, `${local} offers no page ${kind ?? ''}`);
        return (0, as_drafted_js_1.asDrafted)(authored, (0, books_in_designs_js_1.pageFrom)(offer));
    },
});
exports.pageStep = pageStep;
let made;
const movingOverDesign = () => (made ??= (0, three_in_one_setup_js_1.composeSteps)([
    ...move_in_design_js_1.MOVE_IN_STEPS,
    (0, move_in_design_js_1.openBills)(exports.PAYMENT),
    (0, exports.pageStep)(exports.COMPANIES),
    (0, exports.pageStep)(exports.JOURNAL, 'openBooks'),
    (0, exports.pageStep)(exports.JOURNAL, 'oldBooks'),
]));
exports.movingOverDesign = movingOverDesign;
const listOf = (rows) => (0, workbook_js_1.workbook)([{ name: 'List', rows }]);
exports.listOf = listOf;
const withMovingOver = (slug, run, design = (0, exports.movingOverDesign)()) => (process.env.DEV_PG ? DEV_ONLY : postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
    const w = await (0, move_in_world_js_1.moveInWorld)(connection, pool, process.env.DEV_PG ? 'moving-over' : slug, design);
    try {
        await run(worldOf(w, (0, file_import_js_1.fileImportDeclarations)(design.authored).map((one) => ({
            id: (0, file_import_js_1.importIdOf)(one),
            ...(one.title && { title: one.title }),
        }))));
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withMovingOver = withMovingOver;
// DEV_ONLY_BEGIN
const DEV_ONLY = (async (_s, run) => {
    const { readFileSync } = await import('node:fs');
    const { default: pg } = await import('pg');
    const connection = JSON.parse(readFileSync(process.env.DEV_PG, 'utf8'));
    const pool = new pg.Pool(connection);
    try {
        return await run({ connection, pool });
    }
    finally {
        await pool.end();
    }
});
// DEV_ONLY_END
function worldOf(w, pages = []) {
    const { app, pool, scope } = w;
    /** The page of a list; `list|title` names one of several. */
    const pageOf = (list, company) => {
        const [local, title] = list.split('|');
        const page = title && pages.find((one) => one.title === title);
        strict_1.default.ok(!title || page, `no page is called ${list}`);
        return new URLSearchParams({
            importFile: `${NS}:surface.${local}_list`,
            importCompany: company,
            ...(page && { importPage: page.id }),
        }).toString();
    };
    const jobs = (0, file_jobs_world_js_1.jobsOf)({
        f: { app },
        importPath: (list, company = agent_world_js_1.COMPANY) => `/?${pageOf(list, company)}`,
        get: async (path, actor = 'manager') => {
            const answer = await fetch(app.baseUrl + path, {
                headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            return { status: answer.status, html: await answer.text() };
        },
        post: async (list, form, actor = 'manager', company = agent_world_js_1.COMPANY) => {
            const answer = await fetch(`${app.baseUrl}/?${pageOf(list, company)}`, {
                method: 'POST',
                headers: {
                    cookie: `northstar-demo-actor=${actor}`,
                    'sec-fetch-site': 'same-origin',
                },
                body: new URLSearchParams(form),
            });
            return { status: answer.status, html: await answer.text() };
        },
    });
    const told = (page) => ({
        ...page,
        text: (0, visible_text_js_1.pageText)(/<main[\s\S]*<\/main>/u.exec(page.html)?.[0] ?? page.html).replace(/\s+/gu, ' '),
    });
    /** The form of the columns again, with what is said now. */
    const says = async (list, page, more = {}, how = {}) => told(await jobs.settle(list, await jobs.postForm(list, {
        ...jobs.columnsOf(page.html),
        ...Object.fromEntries([...page.html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [name, 'CAD'])),
        ...more,
    }, how), how));
    const brought = async (list, rows, more = {}, how = {}) => says(list, await jobs.upload(list, (0, exports.listOf)(rows), 'old.xlsx', how), more, how);
    const begun = async (list, page, how = {}) => told(await jobs.settle(list, await jobs.pressJob(list, page, 'begin', how), how));
    /** Takes a list back, from the page of its own job. */
    const back = async (list, jobId) => {
        const page = await jobs.look(list, jobId);
        const asked = await jobs.pressJob(list, page, 'undo');
        const review = told(asked).text;
        const done = told(await jobs.settle(list, await jobs.pressJob(list, asked, 'begin')));
        return { ...done, review };
    };
    const asOwner = async (sql, values = []) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [...scope]);
            const { rows } = await client.query(sql, [...values]);
            await client.query('COMMIT');
            return rows;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** The page of a list as it opens. */
    const start = async (list, how = {}) => {
        const answer = await fetch(`${app.baseUrl}/?${pageOf(list, how.company ?? agent_world_js_1.COMPANY)}`, {
            headers: { cookie: `northstar-demo-actor=${how.actor ?? 'manager'}` },
        });
        return told({ status: answer.status, html: await answer.text() });
    };
    return {
        ...w,
        start,
        listUrl: (list) => `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.${list}_list` }).toString()}`,
        jobs,
        told,
        says,
        brought,
        begun,
        back,
        asOwner,
        put: (code, kind, label, active = true) => asOwner(`SELECT north_star_internal.ledger_put_account($1,coalesce((SELECT account_id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2),$6),$2,$3,$4,$5)`, [
            agent_world_js_1.COMPANY,
            code,
            `northstar.ledger:role.${kind}`,
            label,
            active,
            (0, node_crypto_1.randomUUID)(),
        ]),
        chart: () => asOwner(`SELECT account_code AS code, split_part(kind_role_id,':role.',2) AS kind, label, active FROM platform.ledger_accounts WHERE company_id=$1 ORDER BY 1`, [agent_world_js_1.COMPANY]),
        /** The entries of the kind opening that a journal made: number, day, reason. */
        openings: (company = agent_world_js_1.COMPANY) => asOwner(`SELECT x.accounting_date::text AS day, x.reason_code AS reason, x.reverses_entry_id IS NOT NULL AS linked,
                (SELECT count(*)::integer FROM platform.ledger_lines l WHERE l.entry_id=x.entry_id) AS lines
           FROM platform.ledger_entries x WHERE x.company_id=$1 AND x.reason_code LIKE 'opening.%' ORDER BY x.entry_number`, [company]),
    };
}
/** The answers to the words of a list: the choice of each, by the word. */
function chooses(html, by) {
    const answers = {};
    for (const [, at, word] of html.matchAll(/name="meanWord-(\d+)" value="([^"]*)"/gu))
        if (word in by)
            answers[`means-${at}`] = by[word];
    return answers;
}

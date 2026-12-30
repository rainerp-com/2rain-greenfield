"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withShop = exports.dayOf = exports.said = exports.local = exports.cents = void 0;
/**
 * TASKS-MAKING: the shop of `tasks-making-shop.ts`, live on a database by its
 * own drafts, and its people. Nora is the installed owner of the tests. Omar
 * and Priya are one other person who holds one role of the company at a time,
 * given and taken by the owner's signed decision. The month is a past one: the
 * clock of the program and of the books is moved to each day in turn.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const capability_engine_grants_js_1 = require("../../packages/canonical-model/src/capability-engine-grants.js");
const role_choices_js_1 = require("../../packages/canonical-model/src/role-choices.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const postgres_js_1 = require("./postgres.js");
const proof_world_js_1 = require("./proof-world.js");
const tasks_making_open_js_1 = require("./tasks-making-open.js");
const daily_stock_world_js_1 = require("./daily-stock-world.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const tasks_making_people_js_1 = require("./tasks-making-people.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
const cents = (minor) => (Number(minor ?? 0) / 100).toFixed(2);
exports.cents = cents;
const local = (operationId) => operationId.split(':operation.')[1];
exports.local = local;
/** What a press is refused with, or 'done'. */
const said = (run) => run.then(() => 'done', (error) => error.lineRefusal?.text ?? `${String(error.code ?? '')} ${error.message}`);
exports.said = said;
const RealDate = Date;
/** The last month that is over and has a 30th day: a stock day is never ahead
 * of the real one, and the tasks end on day 29. */
const MONTH = (() => {
    const d = new RealDate();
    do
        d.setUTCDate(0);
    while (d.getUTCDate() < 30);
    return d.toISOString().slice(0, 7);
})();
/** Day n of the month, as a date. */
const dayOf = (n) => `${MONTH}-${String(n).padStart(2, '0')}`;
exports.dayOf = dayOf;
/** The program's own "now", so many milliseconds beside the real one. */
let shift = 0;
class MovedDate extends RealDate {
    constructor(...given) {
        if (given.length === 0)
            super(RealDate.now() + shift);
        else
            super(...given);
    }
    static now() {
        return RealDate.now() + shift;
    }
}
async function open(w, scope) {
    const { app, pool, world } = w;
    const { runtime } = app;
    // Every "today" of the books, and the moment a cost joined stock, reads one
    // moved clock. Nothing else of the database is moved.
    await pool.query('CREATE TABLE public.month_shift(by interval NOT NULL)');
    await pool.query("INSERT INTO public.month_shift VALUES (interval '0')");
    await pool.query('CREATE VIEW public.month_clock AS SELECT clock_timestamp()+by AS instant FROM public.month_shift');
    await pool.query('GRANT SELECT ON public.month_clock,public.month_shift TO PUBLIC');
    const NOW = '(SELECT instant FROM public.month_clock)';
    const TODAY = /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu;
    const { rows: daily } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
        AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp'`);
    strict_1.default.ok(daily.length > 5, String(daily.length));
    for (const { sql } of daily)
        await pool.query(sql.replace(TODAY, NOW));
    const { rows: stamped } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='north_star_internal' AND p.proname LIKE 'stock\\_%'
        AND p.prosrc ~ 'at:=date_trunc\\(''milliseconds'',clock_timestamp\\(\\)\\)'`);
    strict_1.default.ok(stamped.length >= 4, String(stamped.length));
    for (const { sql } of stamped)
        await pool.query(sql.replaceAll("at:=date_trunc('milliseconds',clock_timestamp())", `at:=date_trunc('milliseconds',${NOW})`));
    let today = 0;
    /** Noon of day n, and from then on as fast as the real clock. */
    const day = async (n) => {
        strict_1.default.ok(n >= today, `day ${String(n)} is over`);
        if (n === today)
            return;
        today = n;
        shift = (0, proof_world_js_1.at)(`${(0, exports.dayOf)(n)}T12:00:00.000`) - RealDate.now();
        globalThis.Date = MovedDate;
        await pool.query('UPDATE public.month_shift SET by=$1::interval', [
            `${String(shift)} milliseconds`,
        ]);
    };
    const date = () => (0, exports.dayOf)(today);
    /** This moment by the company's own clock, to the millisecond. */
    const moment = () => {
        const now = new Date();
        return {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${now.toLocaleString('sv-SE', { timeZone: proof_world_js_1.ZONE }).replace(' ', 'T')}.${String(now.getMilliseconds()).padStart(3, '0')}`,
        };
    };
    /** What one person presses and reads. */
    const person = (actor) => {
        const press = async (operation, input) => {
            const done = await world.invoke(operation, input, { actor });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
        };
        const tried = (operation, input) => (0, billing_drafts_world_js_1.outcome)(world.invoke(operation, input, { actor }));
        const named = (type, kind, given) => Object.fromEntries(Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]));
        const create = async (type, values, links = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await press(`${type}_create`, {
                recordId,
                ...(!SHARED.includes(type) && { legalEntityId: agent_world_js_1.COMPANY }),
                values: named(type, proof_world_js_1.field, values),
                relations: named(type, proof_world_js_1.relation, links),
            });
            return recordId;
        };
        const { onRecord } = w;
        const edit = async (type, id, values) => press(`${type}_update`, {
            ...(await onRecord(type, id)),
            patch: named(type, proof_world_js_1.field, values),
        });
        const move = async (type, id, action) => press(`${type}_action_${action}`, await onRecord(type, id));
        const review = (operation, id, more) => runtime.entry.run(as(actor), (view) => runtime.operationGateway.prepareIssueConfirmation(view, `${proof_world_js_1.N}operation.${operation}`, id, agent_world_js_1.COMPANY, more));
        /** Reviewed, and yes to the figures shown, as a page that posts does it. */
        const post = async (operation, id, more) => {
            const reviewed = await review(operation, id, more);
            const done = await runtime.entry.run(as(actor), (view) => runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: `${proof_world_js_1.N}operation.${operation}`,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return reviewed.review;
        };
        /** The record's own page: its address, and what it answers. */
        const urlOf = (type, id) => w.urlOf(type, id);
        const visit = async (url, body) => {
            const answer = await fetch(url, body
                ? {
                    method: 'POST',
                    headers: { ...as(actor).headers, origin: url.origin },
                    body: new URLSearchParams(body),
                    redirect: 'manual',
                }
                : as(actor));
            return { status: answer.status, html: await answer.text() };
        };
        const page = async (type, id) => (0, proof_world_js_1.words)((await visit(urlOf(type, id))).html);
        const forms = (html) => html
            .split('<form')
            .slice(1)
            .map((one) => Object.fromEntries([
            ...one
                .split('</form>')[0]
                .matchAll(/name="([^"]+)"[^>]*?value="([^"]*)"/gu),
        ].map(([, name, value]) => [
            name,
            value.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
        ])));
        /** "Review payment" and "Confirm payment application" on its page. */
        const pay = async (payment, id, document, amount) => {
            const url = urlOf(payment, id);
            url.searchParams.set('openBalances', '1');
            const shown = await visit(url);
            const offered = forms(shown.html).find((one) => one.paymentAction === 'review');
            strict_1.default.ok(offered, (0, proof_world_js_1.words)(shown.html).slice(-900));
            const reviewed = await visit(url, {
                operationId: offered.operationId,
                paymentAction: 'review',
                expectedRevision: offered.expectedRevision,
                balanceTarget: document,
                balanceAmount: amount,
            });
            const confirm = forms(reviewed.html).find((one) => one.paymentAction === 'apply');
            strict_1.default.ok(confirm, (0, proof_world_js_1.words)(reviewed.html).slice(-900));
            const done = await visit(url, confirm);
            strict_1.default.equal(done.status, 303, (0, proof_world_js_1.words)(done.html).slice(-900));
        };
        /** A use of a payment taken back. */
        const unpay = async (payment, id) => {
            const url = urlOf(payment, id);
            url.searchParams.set('openBalances', 'applied');
            const offered = forms((await visit(url)).html).find((one) => one.paymentAction === 'unapplyReview');
            strict_1.default.ok(offered, 'no release is offered');
            const confirm = forms((await visit(url, offered)).html).find((one) => one.paymentAction === 'unapply');
            strict_1.default.ok(confirm, 'the release is not confirmed');
            strict_1.default.equal((await visit(url, confirm)).status, 303);
        };
        const voided = async (type, id) => press(`${type}_action_void`, await onRecord(type, id, {}));
        /** Fill lines, its lines shown first. */
        const fill = async (type, link, id) => {
            const operation = `${type}_fill_${link}`;
            const shown = await runtime.entry.run(as(actor), (view) => runtime.operationGateway.previewLineFill(view, `${proof_world_js_1.N}operation.${operation}`, id));
            await press(operation, shown.input);
        };
        return {
            actor,
            press,
            tried,
            create,
            edit,
            move,
            review,
            post,
            page,
            pay,
            unpay,
            voided,
            fill,
            onRecord,
            /** Asks somebody who may say yes; the answer goes to one request. */
            ask: async (type, id, action) => {
                const input = await onRecord(type, id);
                return runtime.entry.run(as(actor), (view) => runtime.recordApprovals.submit(view, `${proof_world_js_1.N}operation.${type}_action_${action}`, input, agent_world_js_1.COMPANY));
            },
            /** What waits for this person's yes. */
            waiting: () => runtime.entry.run(as(actor), (view) => runtime.recordApprovals.worklist(view)),
            answer: (approval, yes, reason) => runtime.entry.run(as(actor), (view) => runtime.recordApprovals.decide(view, approval, yes ? 'APPROVED' : 'DECLINED', reason)),
        };
    };
    const nora = person('manager');
    const other = person('buyer');
    // Tasks 1 to 3, the short way: the books from day 1, one cash account, the
    // owner's money, the goods, and the accounts of stock.
    await day(1);
    const company = (args) => w.onRecord('legal_entity', agent_world_js_1.COMPANY, args);
    await nora.press('bookkeeping_books_start_set', await company({ date: (0, exports.dayOf)(1), expectedPrior: '' }));
    await nora.press('bookkeeping_chart_setup', await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }));
    for (const [code, kind, label] of [
        ['1590', 'accumulated_depreciation', 'Accumulated depreciation'],
        // As a second account of the kind "expense" every other bill is refused:
        // `ledger.ambiguousRole`. So it is one of the other expenses.
        ['6200', 'other_expense', 'Depreciation'],
    ])
        await nora.press('bookkeeping_account_put', await company({
            code,
            kind,
            label,
            active: 'yes',
            expectedLabel: '',
            expectedActive: '',
        }));
    await nora.press('bookkeeping_account_put', await company({
        code: '1000',
        kind: 'cash',
        label: 'Cash on hand',
        active: 'no',
        expectedLabel: 'Cash on hand',
        expectedActive: 'yes',
    }));
    const principal = await runtime.entry.run(as('manager'), (view) => Promise.resolve(view.principalId));
    const realm = { tenantId: scope.t, environmentId: scope.e };
    const account = async (code) => {
        const { rows } = await pool.query('SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2', [agent_world_js_1.COMPANY, code]);
        return { accountId: rows[0].id, code, name: rows[0].name };
    };
    const stockAccounts = async (operation, cost) => nora.press('bookkeeping_stock_setup', await company({
        operationId: `${proof_world_js_1.N}operation.${operation}`,
        inventoryAccount: JSON.stringify(await account('1200')),
        clearingAccount: JSON.stringify(await account('2400')),
        ...(cost && {
            costOfSalesAccount: JSON.stringify(await account(cost)),
        }),
        permanent: 'yes',
    }));
    for (const [operation, cost] of [
        [`${tasks_making_shop_js_1.RECEIPT}_action_receive_stock`],
        [`${tasks_making_shop_js_1.SENT_BACK}_action_move_goods`],
        [`${tasks_making_shop_js_1.PART}_stock_slip_take`, '5000'],
        [`${tasks_making_shop_js_1.PART}_stock_return_put_back`, '5000'],
        [`${tasks_making_shop_js_1.SALE}_lines_stock_slip_take`, '5000'],
        [`${tasks_making_shop_js_1.SALE}_lines_stock_return_put_back`, '5000'],
        [(0, exports.local)(tasks_making_shop_js_1.FINISH.finish)],
        [(0, exports.local)(tasks_making_shop_js_1.FINISH.undoFinish)],
    ])
        await stockAccounts(operation, cost);
    // The owner's switch for serial numbers, as its page writes it.
    await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, realm, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, realm, 'staff-owner'), agent_world_js_1.COMPANY);
    const place = await nora.create('location', {
        code: 'STORE',
        name: 'Main store',
        type: `${proof_world_js_1.N}option.warehouse`,
    });
    let goods = 0;
    const item = (name, more = {}) => nora.create('item', {
        sku: `G-${String((goods += 1))}`,
        name,
        base_unit: 'EA',
        ...more,
    });
    let parties = 0;
    const party = (name) => nora.create('party', { number: `C-${String((parties += 1))}`, name });
    const scoped = async (sql, given) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [scope.t, scope.e, principal]);
            return (await db.query(sql, given)).rows;
        }
        finally {
            await db.query('ROLLBACK');
            db.release();
        }
    };
    /** Pieces of an item, and what they are worth. */
    const shelf = async (id) => {
        const [row] = await scoped('SELECT trim_scale(units)::text AS units, minor::text AS value FROM north_star_internal.stock_cost_pool($1,$2)', [agent_world_js_1.COMPANY, id]);
        return `${row?.units ?? '0'} / ${(0, exports.cents)(row?.value)}`;
    };
    /** What each account holds, debit less credit; empty ones left out. */
    const books = async () => {
        const { rows } = await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`, [agent_world_js_1.COMPANY]);
        strict_1.default.equal(rows.reduce((sum, { net }) => sum + Number(net), 0), 0, 'the books are not even');
        return Object.fromEntries(rows
            .filter(({ net }) => Number(net) !== 0)
            .map(({ code, net }) => [code, (0, exports.cents)(net)]));
    };
    /** The entries posted since, each as `day: account amount, ...`. */
    const entries = async () => {
        const { rows } = await pool.query(`SELECT to_char(x.accounting_date,'FMDD')||': '||string_agg(a.account_code||' '||
                to_char((CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0,'FM999990.00'), ', ' ORDER BY l.line_number) AS entry
         FROM platform.ledger_lines l
         JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY x.entry_id,x.accounting_date,x.entry_number ORDER BY x.entry_number`, [agent_world_js_1.COMPANY]);
        return rows.map(({ entry }) => entry);
    };
    /** "Stock by item", as the owner reads it: its row of one item. */
    const stockRow = async (id) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${proof_world_js_1.N}surface.item_stock_list`);
        url.searchParams.set(`${proof_world_js_1.N}parameter.item_stock_list_legal_entity_scope`, agent_world_js_1.COMPANY);
        const html = await (await fetch(url, as('manager'))).text();
        const cells = (row) => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gu)].map(([, cell]) => (0, proof_world_js_1.words)(cell).trim());
        const rows = html.match(/<tr[\s\S]*?<\/tr>/gu) ?? [];
        const sku = String((await world.read('item', id)).values[(0, proof_world_js_1.field)('item_sku')]);
        const row = rows.map(cells).find(([first]) => first === sku);
        strict_1.default.ok(row, (0, proof_world_js_1.words)(html).slice(0, 600));
        return Object.fromEntries(cells(rows[0]).map((head, k) => [
            head.replace(/ [↑↕↓].*$/u, ''),
            row[k],
        ]));
    };
    /** The lines of a record, in the order of their numbers. */
    const lines = async (type, parent) => {
        const numberOf = ({ values }) => Number(values[(0, proof_world_js_1.field)(`${type}_lines_line_number`)]);
        return [
            ...(await world.list(`${proof_world_js_1.N}query.${type}_lines_list`, {
                parentScope: {
                    recordId: parent,
                    relationId: (0, proof_world_js_1.relation)(`${type}_lines_parent`),
                },
            })),
        ].sort((a, b) => numberOf(a) - numberOf(b));
    };
    const value = async (type, id, name) => {
        const { values } = await world.read(type, id);
        const key = Object.keys(values).find((one) => one.endsWith(`.${type}_${name}`));
        return key === undefined ? undefined : (values[key] ?? null);
    };
    return {
        ...w,
        scope,
        principal,
        nora,
        other,
        day,
        date,
        moment,
        account,
        item,
        party,
        place,
        scoped,
        company: agent_world_js_1.COMPANY,
        shelf,
        stockRow,
        books,
        entries,
        lines,
        value,
        all: (type) => world.list(`${proof_world_js_1.N}query.${type}_list`),
        state: w.state,
    };
}
/** What every role that is given to somebody lets them do: open the program. */
const SIGNED_IN = [
    'legal-entity-read-scope',
    'semantic-operation-boundary',
    'semantic-query-boundary',
].map((one) => `northstar.runtime:permission.${one}`);
/** "Names of shared records", ticked on both roles. */
const SHARED_NAMES = [
    'northstar.runtime:permission.shared_names_read',
    'northstar.runtime:scope.shared-names',
];
/**
 * The roles of the company, given to the other person one at a time. Each is
 * taken by the form of a role as it stands; it is written as rows and not made
 * live, because each would be a change of its own, approved as long as half of
 * the company (as in PROOF-3). The rights of the books that go with a right of
 * the program are worked out by the function a live role uses.
 */
async function givesRoles(w, scope) {
    const { pool } = w;
    const definition = (0, three_in_one_setup_js_1.normalized)(w.authored);
    const buyer = await w.app.runtime.entry.run(as('buyer'), (view) => Promise.resolve(view.principalId));
    for (const step of tasks_making_people_js_1.ROLE_STEPS)
        strict_1.default.ok(step.draft(w.authored), step.name);
    const taken = () => pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [scope.t, scope.e, buyer]);
    await taken();
    let has = '';
    return async (name) => {
        if (has === name)
            return;
        has = name;
        const { permissions, ticks = [], } = tasks_making_people_js_1.ROLES.find((one) => one.name === name);
        const { rows } = await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES($1,$2,gen_random_uuid(),'tasks-making-'||gen_random_uuid()) RETURNING role_id::text AS role`, [scope.t, scope.e]);
        const role = rows[0].role;
        const { rowCount } = await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id
         FROM platform.current_policy_permission_grants
        WHERE (tenant_id,environment_id)=($1,$2) AND permission_id = ANY($4) AND revoked_at IS NULL`, [scope.t, scope.e, role, [...permissions, ...SIGNED_IN]]);
        strict_1.default.equal(rowCount, permissions.length + SIGNED_IN.length, name);
        for (const [permission, resource] of [
            ...(0, capability_engine_grants_js_1.engineGrantsForDefinition)(definition, new Set(permissions)),
            ...(0, role_choices_js_1.roleChoiceGrants)(definition, {
                applicationPermissions: permissions,
                choices: ticks,
            }),
            SHARED_NAMES,
        ])
            await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)', [scope.t, scope.e, role, permission, resource]);
        await taken();
        await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [scope.t, scope.e, buyer, role, agent_world_js_1.COMPANY]);
    };
}
const withShop = (slug, run) => (0, postgres_js_1.withEphemeralPostgres)(slug, async (database) => {
    const { close, ...world } = await (0, tasks_making_open_js_1.openBlank)(database, slug);
    const { pool } = database;
    try {
        const scope = await world.app.runtime.entry.run(as('manager'), (view) => Promise.resolve({ t: view.tenantId, e: view.environmentId }));
        // Nora has the owner's seat, with the rights its own function gives it.
        const realm = { tenantId: scope.t, environmentId: scope.e };
        await (0, daily_stock_world_js_1.managerIsOwner)(world, pool, realm);
        await pool.query('SELECT north_star_internal.staff_owner_seat_sync($1,$2)', [scope.t, scope.e]);
        const works = await givesRoles(world, scope);
        await run({ ...(await open(world, scope)), works });
    }
    finally {
        globalThis.Date = RealDate;
        await close();
    }
}, { dataSizeMegabytes: 2048 });
exports.withShop = withShop;

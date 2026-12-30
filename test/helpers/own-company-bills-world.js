"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withOwnBills = exports.today = void 0;
/**
 * INTERCO-BILL-1: two companies of one owner, a repair shop and a rental
 * company, with their books, their customers and suppliers, and the engine as an
 * action, a list or a form of the blocks asks it (RULE ZERO: it has no page). The
 * trades are words of the tests only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const own_company_bills_js_1 = require("../../packages/canonical-model/src/own-company-bills.js");
const own_company_bills_js_2 = require("../../packages/postgres-provider/src/own-company-bills.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("./engine-press.js");
const monthly_books_world_js_1 = require("./monthly-books-world.js");
const own_company_bills_design_js_1 = require("./own-company-bills-design.js");
var monthly_books_world_js_2 = require("./monthly-books-world.js");
Object.defineProperty(exports, "today", { enumerable: true, get: function () { return monthly_books_world_js_2.today; } });
__exportStar(require("./own-company-bills-design.js"), exports);
const id = (kind, local) => `${monthly_books_world_js_1.NS}:${kind}.${local}`;
const withOwnBills = (slug, run) => (0, monthly_books_world_js_1.withMonthlyBooks)(slug, (0, own_company_bills_design_js_1.ownBillsDesign)().changes.map((c) => c.patch), async (w) => run(await ownWorld(w)));
exports.withOwnBills = withOwnBills;
async function ownWorld(w) {
    const { world, pool, app } = w;
    /** The shop is the company the world starts with. */
    const shop = agent_world_js_1.COMPANY;
    const rental = (0, node_crypto_1.randomUUID)();
    const succeeded = async (local, input) => {
        const done = await world.invoke(local, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const company = (recordId, name) => succeeded('legal_entity_create', {
        recordId,
        relations: {},
        values: {
            // The app calls a company by its code.
            [id('field', 'legal_entity_code')]: name,
            [id('field', 'legal_entity_name')]: name,
            [id('field', 'legal_entity_is_default')]: false,
            [id('field', 'legal_entity_status')]: id('option', 'legal_entity_status_active'),
        },
    });
    await company(rental, 'Quayside Rentals');
    await w.openBooks(rental);
    const master = w.table(id('entity', 'legal_entity'));
    const { rows: names } = await pool.query(`SELECT ${master.column(id('field', 'legal_entity_code'))} AS name FROM ${master.name} WHERE record_id=$1`, [shop]);
    const shopName = names[0].name;
    const revisionOf = async (local, recordId) => {
        const { rows } = await pool.query(`SELECT revision::int AS revision FROM ${w.table(id('entity', local)).name} WHERE record_id=$1`, [recordId]);
        return rows[0].revision;
    };
    /** A paper with lines, as its own form makes it; issued when asked. */
    const paper = async (local, at, links, lines, { issue = true, currency = 'CAD', date = (0, monthly_books_world_js_1.today)() } = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const lineIds = lines.map(() => (0, node_crypto_1.randomUUID)());
        await succeeded(`${local}_create`, {
            recordId,
            legalEntityId: at,
            values: {
                [id('field', `${local}_name`)]: 'Typed here',
                [id('field', `${local}_currency`)]: currency,
                [id('field', `${local}_document_date`)]: date,
            },
            relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                id('relation', `${local}_${k}`),
                v,
            ])),
        });
        for (const [n, line] of lines.entries())
            await succeeded(`${local}_lines_create`, {
                recordId: lineIds[n],
                legalEntityId: at,
                values: {
                    [id('field', `${local}_lines_line_number`)]: String(n + 1),
                    [id('field', `${local}_lines_item`)]: line.item,
                    [id('field', `${local}_lines_amount`)]: line.amount,
                },
                relations: {
                    [id('relation', `${local}_lines_parent`)]: recordId,
                    ...(line.of && {
                        [id('relation', `${local}_lines_invoice_line`)]: line.of,
                    }),
                },
            });
        if (issue)
            await w.issue(local, recordId, undefined, at);
        return { recordId, lineIds };
    };
    /** One amount of money, issued from the bank and used on one paper. */
    const pays = async (local, party, at, amount, target) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await succeeded(`${local}_create`, {
            recordId,
            legalEntityId: at,
            values: {
                [id('field', `${local}_name`)]: 'Transfer',
                [id('field', `${local}_currency`)]: 'CAD',
                [id('field', `${local}_document_date`)]: (0, monthly_books_world_js_1.today)(),
                [id('field', `${local}_amount`)]: amount,
            },
            relations: Object.fromEntries(Object.entries(party).map(([k, v]) => [
                id('relation', `${local}_${k}`),
                v,
            ])),
        });
        await w.issue(local, recordId, local.includes('office') ? w.accounts.get(`${at} 1010`) : undefined, at);
        await use(local, recordId, at, amount, target);
        return recordId;
    };
    /** Uses an issued payment or credit on one paper. */
    const use = (local, recordId, at, amount, target) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => 'openItem' in op &&
            op.openItem?.bindingVersion === 'openItem.apply/v1' &&
            op.openItem.source.entityId === id('entity', local));
        const input = {
            recordId,
            expectedRevision: await revisionOf(local, recordId),
            arguments: {
                lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }],
            },
        };
        const done = await app.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: operation.operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: app.runtime.operationMediation.issueConfirmationGrant(view, operation.operationId, input),
        }, app.runtime.operationMediation.issueInvocation(view, 'UI', at));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    });
    /** A registration for sales tax, written past its own form. */
    const register = async (at) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await client.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
           registration_number,effective_from,effective_to,receipt_id)
         VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-1',(now()-interval '90 days')::date,NULL,gen_random_uuid())`, [w.tenantId, w.environmentId, at]);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        return () => pool.query('DELETE FROM platform.tax_registrations WHERE company_id=$1', [
            at,
        ]);
    };
    const press = async (local, recordId, action) => succeeded(`${local}_${action}`, {
        recordId,
        expectedRevision: await revisionOf(local, recordId),
        ...(action.startsWith('action') && { arguments: {} }),
    });
    /** A draft bill is removed after its lines, as its page has it. */
    const remove = async (bill) => {
        const line = w.table(id('entity', `${own_company_bills_design_js_1.BILL}_lines`));
        const { rows } = await pool.query(`SELECT record_id AS id FROM ${line.name} WHERE ${line.column(id('relation', `${own_company_bills_design_js_1.BILL}_lines_parent`))}=$1 AND archived_at IS NULL`, [bill]);
        for (const one of rows)
            await press(`${own_company_bills_design_js_1.BILL}_lines`, one.id, 'archive');
        await press(own_company_bills_design_js_1.BILL, bill, 'archive');
    };
    const own = app.runtime.ownCompanyBills;
    const as = (ask) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, ask);
    const of = (type, recordId) => ({
        entityId: id('entity', type),
        recordId,
    });
    const offer = (recordId, at = shop, type = own_company_bills_design_js_1.INVOICE) => as((view) => own.offer(view, at, of(type, recordId)));
    /** What a person reads before the yes; the key is the one of their form. */
    const review = async (recordId, at = shop, type = own_company_bills_design_js_1.INVOICE) => ({
        key: (0, node_crypto_1.randomUUID)(),
        press: await as((view) => own.review(view, at, of(type, recordId))),
    });
    const drafted = (press) => {
        strict_1.default.ok(press?.status === 'ready' || press?.status === 'made', JSON.stringify(press));
        return press.draft;
    };
    /** The yes to what was read. */
    const confirm = (recordId, read, at = shop, type = own_company_bills_design_js_1.INVOICE, digest = drafted(read.press).digest) => as((view) => own.make(view, at, of(type, recordId), read.key, digest));
    /** Why it was refused, in the words a person reads. */
    const refusal = (press) => {
        strict_1.default.equal(press?.status, 'stopped', JSON.stringify(press));
        const stopped = press;
        return (0, own_company_bills_js_1.ownBillStopWords)(stopped.why, stopped.buyer === rental ? 'Quayside Rentals' : shopName, own_company_bills_js_2.MOST_OWN_LINES);
    };
    /** Both papers, asked with either of them. */
    const papers = (type, recordId, at) => as((view) => own.papers(view, at, of(type, recordId)));
    /** What a person of this company is told: what does not match, in words. */
    const told = (read) => {
        const called = (company) => company === rental ? 'Quayside Rentals' : shopName;
        return read
            ? (0, own_company_bills_js_1.paperDifferences)(read.papers, called(read.invoice.company), called(read.bill.company))
            : null;
    };
    /** The person's yes to who is who: null stands for nobody. */
    const nameThem = (at, customer, supplier, company = at === shop ? rental : shop) => as(async (view) => {
        const now = await own.companies(view, at);
        return own.name(view, at, [
            ['customer', customer],
            ['supplier', supplier],
        ].map(([side, record]) => ({
            company,
            side,
            entity: id('entity', 'party'),
            record,
            shown: now?.others
                .find((o) => o.company === company)
                ?.named.find((n) => n.side === side)?.record ?? null,
        })), (0, node_crypto_1.randomUUID)());
    });
    /** A company's own button, as a person presses it on its page. */
    const http = (0, engine_press_js_1.engineHttp)(app.baseUrl, {
        cookie: 'northstar-demo-actor=manager',
    });
    const button = (action, type, recordId, at) => {
        const path = new URL(w.recordUrl(type, recordId, {}, at));
        const url = path.pathname + path.search;
        const actionId = (0, engine_press_js_1.placedButton)(action, type, 'detail');
        return {
            /** Whether the page shows it. */
            there: async () => (await w.visit(path.toString())).html.includes(actionId),
            open: () => http.open(url, actionId),
            review: (typed) => http.review(url, actionId, typed),
            yes: (reviewed) => http.post(url, (0, engine_press_js_1.engineForm)(reviewed.html, 'review')),
        };
    };
    /** Every bill made in the rental company, with its lines. */
    const bills = async (type = own_company_bills_design_js_1.BILL) => {
        const head = w.table(id('entity', type));
        const line = w.table(id('entity', `${type}_lines`));
        const f = (t, local) => `x.${t.column(id('field', `${type}_${local}`))}`;
        const { rows } = await pool.query(`SELECT x.record_id AS id, ${f(head, 'name')} AS name, ${f(head, 'document_date')}::text AS date,
              x.${head.column(id('relation', `${type}_supplier`))} AS supplier, x.archived_at IS NOT NULL AS gone,
              split_part(x.${head.column(id('derived_state_field', `machine.${type}`))}, '${type}_', 2) AS state,
              (SELECT array_agg(${f(line, 'lines_item')} || ' ' || ${f(line, 'lines_amount')}::numeric(18,2) ORDER BY ${f(line, 'lines_line_number')})
                 FROM ${line.name} x WHERE x.${line.column(id('relation', `${type}_lines_parent`))} = h.id) AS lines
         FROM (SELECT record_id AS id FROM ${head.name}) h JOIN ${head.name} x ON x.record_id = h.id
        LEFT JOIN platform.intercompany_bills k ON k.bill_record_id = h.id
        WHERE x.legal_entity_id = $1 ORDER BY k.made_at, 2`, [rental]);
        return rows;
    };
    const manager = async () => (await pool.query(`SELECT m.principal_id::text AS p FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
          WHERE m.tenant_id=$1 AND r.role_key='local-demo-manager' LIMIT 1`, [w.tenantId])).rows[0].p;
    /** What this person sees while they work in one company only. */
    const worksOnlyIn = async (at, check) => {
        const who = await manager();
        const set = (to) => pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE principal_id=$1', [who, to]);
        strict_1.default.ok((await set(at)).rowCount);
        try {
            await check();
        }
        finally {
            await set(null);
        }
    };
    /** The same for two companies of three. */
    const worksInBoth = (one, two, check) => worksOnlyIn(one, async () => {
        const { rows } = await pool.query(`INSERT INTO platform.current_policy_memberships
           SELECT (jsonb_populate_record(m, jsonb_build_object('membership_id', gen_random_uuid(), 'legal_entity_id', $2::text))).*
             FROM platform.current_policy_memberships m WHERE m.principal_id=$1
         RETURNING membership_id AS id`, [await manager(), two]);
        try {
            await check();
        }
        finally {
            await pool.query('DELETE FROM platform.current_policy_memberships WHERE membership_id = ANY($1::uuid[])', [rows.map((row) => row.id)]);
        }
    });
    /** One right, taken from everybody meanwhile. */
    const without = async (permission, check) => {
        const set = (to) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`, [permission]);
        strict_1.default.ok((await set('clock_timestamp()')).rowCount, permission);
        try {
            await check();
        }
        finally {
            await set('NULL');
        }
    };
    /** An invoice of the shop to the rental company: labour and parts, 314.00. */
    const invoiceTo = (customer, lines = [
        { item: 'Labour', amount: '200' },
        { item: 'Parts', amount: '114' },
    ], more = {}) => paper(own_company_bills_design_js_1.INVOICE, shop, { customer }, lines, more);
    const creditOf = (customer, invoice, amount) => paper(own_company_bills_design_js_1.CREDIT, shop, { customer, invoice: invoice.recordId }, [
        { item: 'Parts sent back', amount, of: invoice.lineIds[1] },
    ]);
    return {
        ...w,
        shop,
        rental,
        shopName,
        rentalName: 'Quayside Rentals',
        id,
        paper,
        pays,
        use,
        press,
        remove,
        register,
        company,
        succeeded,
        as,
        offer,
        review,
        drafted,
        confirm,
        refusal,
        papers,
        told,
        pairs: (at, most) => as((view) => own.pairs(view, at, most)),
        did: (recordId, key) => as((view) => own.did(view, shop, of(own_company_bills_design_js_1.INVOICE, recordId), key)),
        owed: (seller, buyer, day = (0, monthly_books_world_js_1.today)()) => as((view) => own.owedOnDay(view, app.runtime.openAccounts, seller, buyer, day)),
        companies: (at) => as((view) => own.companies(view, at)),
        nameThem,
        button,
        bills,
        worksOnlyIn,
        worksInBoth,
        without,
        invoiceTo,
        creditOf,
    };
}

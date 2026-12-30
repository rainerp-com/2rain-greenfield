"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withBudgetWorld = withBudgetWorld;
/** BUDGET-CHARTS-1: the served application with a budget type and books. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const record_inquiry_js_1 = require("../../packages/runtime/src/record-inquiry.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const business_calendar_seed_js_1 = require("./business-calendar-seed.js");
const company_budget_fixture_js_1 = require("./company-budget-fixture.js");
const item_cost_people_js_1 = require("./item-cost-people.js");
const order_entry_fixture_js_1 = require("./order-entry-fixture.js");
const ACCOUNTS = [
    ['1000', 'cash'],
    ['4000', 'revenue'],
    ['4100', 'revenue'],
    ['6000', 'expense'],
];
async function withBudgetWorld(run, release = (0, company_budget_fixture_js_1.budgetRelease)()) {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const client = await f.pool.connect();
        try {
            await run(await worldOf(f, client));
        }
        finally {
            client.release();
        }
    }, 'demo', 0, 0, release);
}
async function worldOf(f, client) {
    const { app, pool } = f;
    const { tenantId, environmentId } = app.runtime.identity;
    const at = [tenantId, environmentId];
    const as = (actor, read) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, read);
    const principals = {
        buyer: await as('buyer', (view) => view.principalId),
        manager: await as('manager', (view) => view.principalId),
    };
    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [...at, principals.manager]);
    await (0, business_calendar_seed_js_1.seedBusinessCalendar)(client, {
        tenantId,
        timeZone: 'UTC',
        boundary: '00:00',
    });
    const { rows } = await client.query('SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', at);
    const released = rows[0].release_id;
    /** The right to read posted books, by a role of its own each time. */
    const readsBooks = async (actor) => {
        const role = (0, node_crypto_1.randomUUID)();
        await client.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [...at, role, `books-${role}`]);
        await client.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [...at, role]);
        await client.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [...at, principals[actor], role, f.scope]);
    };
    await readsBooks('manager');
    await client.query('SELECT north_star_internal.ledger_provision_company($1)', [f.scope]);
    await client.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [f.scope]);
    const account = {};
    const addAccount = async (code, kind) => {
        account[code] = (0, node_crypto_1.randomUUID)();
        await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
            f.scope,
            account[code],
            code,
            'northstar.ledger:role.' + kind,
            `${kind} ${code}`,
        ]);
    };
    for (const [code, kind] of ACCOUNTS)
        await addAccount(code, kind);
    const budgetOf = async (parts, actor = 'manager') => {
        const result = await f.invoke('custom_budget_row_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: f.scope,
            values: Object.fromEntries(Object.entries({
                account: null,
                month: null,
                amount: null,
                ...parts,
            }).map(([name, value]) => [(0, company_budget_fixture_js_1.budgetField)(name), value])),
            relations: {},
        }, (0, node_crypto_1.randomUUID)(), actor);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    return {
        f,
        client,
        principals,
        readsBooks,
        /** One more account of the company, by its code and its kind. */
        addAccount,
        account,
        released,
        /** Whole cents, on a day. */
        post: (day, lines) => client.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
            released,
            f.scope,
            JSON.stringify({ civil: day }),
            JSON.stringify(lines.map(([code, side, amount, mark]) => ({
                accountId: account[code],
                side,
                amount,
                ...(mark && { dimensions: [mark] }),
            }))),
            { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
        ]),
        budget: (account, month, amount, actor = 'manager') => budgetOf({ account, month, amount }, actor),
        /** A row that may lack a part, where the type lets it. */
        budgetOf,
        archive: async (row) => {
            const result = await f.invoke('custom_budget_row_archive', { recordId: row.recordId, expectedRevision: row.revision }, (0, node_crypto_1.randomUUID)(), 'manager');
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        },
        /** One released statement as the person reads it, or null when hidden. */
        statement: (inquiry, actor = 'manager', local = 'bookkeeping_income_statement') => as(actor, async (view) => {
            const result = await app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${company_budget_fixture_js_1.NS}:query.${local}`,
                arguments: {
                    recordId: f.scope,
                    [`${company_budget_fixture_js_1.NS}:parameter.${local}_legal_entity_scope`]: f.scope,
                    inquiry,
                },
            });
            return result.outcome === 'exact'
                ? record_inquiry_js_1.RecordInquirySchema.parse(result.records[0].values[`${company_budget_fixture_js_1.NS}:metric.${local}`])
                : null;
        }),
        denials: async () => Number((await pool.query("SELECT count(*) n FROM platform.trust_action_invocations WHERE outcome='DENIED'")).rows[0].n),
        rolesFor: (actor) => (0, item_cost_people_js_1.rolesOf)(pool, app.runtime.identity, principals[actor]),
    };
}

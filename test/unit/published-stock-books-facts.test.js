"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-BOOKS-FACTS-1: one coherent, read-only read of a company's stock
 * books mapping for the setup planner. The caller owns the transaction,
 * scope, authorization and verified release; a privilege refusal is an
 * answer, never a bypass. test/evidence/BUILDER-BOOKS-FACTS-1.expected-red.json
 * names the control that turns each claim red.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const published_stock_books_facts_js_1 = require("../../packages/postgres-provider/src/published-stock-books-facts.js");
const published_posting_requirements_js_1 = require("../../packages/customization/src/published-posting-requirements.js");
const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const RELEASE = '00000000-0000-4000-8000-0000000000a1';
const ASSET = '00000000-0000-4000-8000-000000000001';
const CLEARING = '00000000-0000-4000-8000-000000000002';
const COST = '00000000-0000-4000-8000-000000000003';
const role = (name) => 'northstar.ledger:role.' + name;
const RECEIPT = 'northstar.app:operation.custom_arrivals_action_receive_stock';
const ASK = { companyId: COMPANY, releaseId: RELEASE };
const stored = (over = {}) => ({
    scoped: true,
    enrolment: { assetAccountId: ASSET, clearingAccountId: CLEARING },
    cost_account: COST,
    routes: [RECEIPT],
    accounts: [
        {
            companyId: COMPANY,
            accountId: ASSET,
            kindRoleId: role('inventory_asset'),
            active: true,
        },
        {
            companyId: COMPANY,
            accountId: CLEARING,
            kindRoleId: role('accrued_liability'),
            active: true,
        },
        {
            companyId: COMPANY,
            accountId: COST,
            kindRoleId: role('cost_of_sales'),
            active: true,
        },
    ],
    currencies: ['CAD', 'USD'],
    ...over,
});
const client = (answer) => {
    const asked = [];
    return {
        asked,
        client: {
            query: (sql, values) => {
                asked.push({ sql, values });
                if (answer instanceof Error)
                    return Promise.reject(answer);
                return Promise.resolve({ rows: answer });
            },
        },
    };
};
(0, node_test_1.default)('a stored mapping is read as the planner facts for the verified release', async () => {
    const fake = client([stored()]);
    const read = await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(fake.client, ASK);
    strict_1.default.deepEqual(read, {
        kind: 'facts',
        facts: {
            companyId: COMPANY,
            releaseId: RELEASE,
            enrolment: { assetAccountId: ASSET, clearingAccountId: CLEARING },
            costOfSalesAccountId: COST,
            enabledOperationIds: [RECEIPT],
            accounts: stored().accounts,
            currencies: ['CAD', 'USD'],
        },
    }, 'the stored mapping was not read as stored');
    strict_1.default.deepEqual(fake.asked.map((a) => a.values), [[COMPANY, RELEASE]], 'the read did not bind exactly the company and the verified release');
    // The facts feed the planner unchanged.
    const roles = {
        effectiveAt: 'northstar.app:field.custom_arrivals_received_at',
        quantity: 'northstar.app:field.custom_arrivals_lines_arrived',
        unit: 'northstar.app:field.custom_arrivals_lines_unit',
        item: 'northstar.app:relation.custom_arrivals_lines_product',
        location: 'northstar.app:relation.custom_arrivals_location',
        costObject: 'northstar.app:relation.custom_arrivals_source',
        unitCost: 'northstar.app:field.custom_arrivals_lines_unit_cost',
        currency: 'northstar.app:field.custom_arrivals_currency',
    };
    strict_1.default.ok(read.kind === 'facts');
    const plan = (0, published_posting_requirements_js_1.planPostingSetup)({
        releaseId: RELEASE,
        operations: [
            {
                operationId: RECEIPT,
                lifecycle: 'active',
                documentPosting: {
                    bindingVersion: 'documentStock/v5',
                    engine: 'northstar.inventory:capability.posting',
                    header: { entity: 'northstar.app:entity.custom_arrivals' },
                    lines: {
                        relation: 'northstar.app:relation.custom_arrivals_lines_parent',
                    },
                    state: {
                        field: 'northstar.app:field.custom_arrivals_state',
                        from: 'northstar.app:state.custom_arrivals_ready',
                        to: 'northstar.app:state.custom_arrivals_received',
                    },
                    roles,
                    options: {},
                    effect: 'receive',
                    costing: 'actual',
                },
            },
        ],
    }, read.facts, { companyId: COMPANY, operationId: RECEIPT, currency: 'CAD' });
    strict_1.default.equal(plan.kind === 'setup' && plan.ready, true, 'read facts did not plan a ready receipt');
});
(0, node_test_1.default)('the read is one scoped, read-only statement', () => {
    const sql = published_stock_books_facts_js_1.STOCK_BOOKS_FACTS_SQL;
    strict_1.default.match(sql, /north_star_internal\.trusted_tenant_id\(\)/u);
    strict_1.default.match(sql, /north_star_internal\.trusted_environment_id\(\)/u);
    strict_1.default.doesNotMatch(sql, /\$3|\b(INSERT|UPDATE|DELETE|TRUNCATE|FOR UPDATE|FOR SHARE|set_config)\b/iu, 'the read takes tenant from a parameter or can write or lock');
    // Each table is read once, and its own WHERE, on its own alias, directly
    // after its FROM, binds the trusted scope and the asked company. Only
    // whitespace may separate them, so a later statement cannot stand in.
    for (const [table, alias, cross] of [
        ['stock_accounting_companies', 's', ', scope'],
        ['stock_cost_of_sales_accounts', 'c', ', scope'],
        ['ledger_accounts', 'a', ''],
    ]) {
        strict_1.default.equal(sql.split('platform.' + table + ' ').length - 1, 1, table + ' was read more than once');
        strict_1.default.match(sql, new RegExp(String.raw `FROM platform\.${table} ${alias}${cross}\s+WHERE \(${alias}\.tenant_id,${alias}\.environment_id,${alias}\.company_id\)=\(scope\.t,scope\.e,\$1::uuid\)`, 'u'), table + ' was read outside the trusted scope and company');
    }
    strict_1.default.match(sql, /\(r\.tenant_id,r\.environment_id,r\.company_id,r\.release_id\)=\(scope\.t,scope\.e,\$1::uuid,\$2::uuid\)/u, 'routes were read for another release');
});
(0, node_test_1.default)('no trusted scope is unavailable, never an empty mapping', async () => {
    const read = await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(client([
        stored({
            scoped: false,
            enrolment: null,
            cost_account: null,
            routes: [],
            accounts: [],
        }),
    ]).client, ASK);
    strict_1.default.equal(read.kind === 'unavailable' && read.reason, 'noTrustedScope', 'an unscoped read answered an empty mapping');
});
(0, node_test_1.default)('a privilege refusal is reported, never bypassed; other errors are the caller’s', async () => {
    const refusal = Object.assign(new Error('permission denied for table stock_accounting_companies'), { code: '42501' });
    const fake = client(refusal);
    const read = await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(fake.client, ASK);
    strict_1.default.deepEqual([read.kind, read.kind === 'unavailable' && read.reason, fake.asked.length], ['unavailable', 'restricted', 1], 'a refused read was not reported as restricted');
    strict_1.default.match((read.kind === 'unavailable' && read.restriction) || '', /stock_accounting_companies/u);
    await strict_1.default.rejects((0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(client(Object.assign(new Error('boom'), { code: '40001' })).client, ASK), /boom/u, 'a non-privilege error was swallowed');
});
(0, node_test_1.default)('a malformed or incoherent answer is unavailable, never facts', async () => {
    const cases = [
        ['two rows', [stored(), stored()]],
        ['bad currency', [stored({ currencies: ['cad'] })]],
        [
            'another company’s account',
            [
                stored({
                    accounts: [
                        { ...stored().accounts[0], companyId: OTHER },
                        ...stored().accounts.slice(1),
                    ],
                }),
            ],
        ],
        [
            'an account the mapping does not name',
            [
                stored({
                    cost_account: null,
                }),
            ],
        ],
    ];
    for (const [label, answer] of cases)
        strict_1.default.equal((await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(client(answer).client, ASK)).kind, 'unavailable', 'malformed answer read as facts: ' + label);
    const fake = client([stored()]);
    strict_1.default.equal((await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(fake.client, {
        ...ASK,
        releaseId: 'not-a-release',
    })).kind, 'unavailable');
    strict_1.default.equal(fake.asked.length, 0, 'a malformed ask reached the database');
});
(0, node_test_1.default)('an unenrolled company reads as missing setup, not as invented accounts', async () => {
    const read = await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(client([
        stored({ enrolment: null, cost_account: null, routes: [], accounts: [] }),
    ]).client, { companyId: COMPANY.toUpperCase(), releaseId: RELEASE });
    strict_1.default.ok(read.kind === 'facts');
    strict_1.default.deepEqual([
        read.facts.companyId,
        read.facts.enrolment,
        read.facts.costOfSalesAccountId,
        read.facts.accounts,
    ], [COMPANY, null, null, []], 'an unenrolled company acquired accounts');
});

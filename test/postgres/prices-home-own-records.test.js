"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-653 (estimate 140 s)
/**
 * PRICES-HOME-1 with READ-SCOPE-1 on PostgreSQL: the customer's page adds up
 * every job of the customer, so a person who sees only their own jobs reads
 * the limit there and no figure.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
(0, node_test_1.default)('PRICES-HOME-1: who sees only their own jobs reads no figure of the customer', { timeout: 600_000 }, async () => {
    const w = await (0, role_reads_world_js_1.roleReadsWorld)('prices-home-own', {
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        label: 'Customer',
        target: (0, role_reads_fixture_js_1.entity)('party'),
    }, {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        field: {
            label: 'Worth',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
    }, {
        kind: 'guardMove',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        action: 'Finish',
        requires: {
            kind: 'creditLimit',
            customer: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_customer`),
            limit: (0, role_reads_fixture_js_1.field)('party_credit_limit'),
            amount: { field: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_worth`) },
            agreed: ['Done'],
        },
    }, role_reads_fixture_js_1.ownJobs);
    try {
        const customer = (0, node_crypto_1.randomUUID)();
        const party = await w.invokeAs(w.ana, 'party_create', {
            recordId: customer,
            values: {
                [(0, role_reads_fixture_js_1.field)('party_number')]: 'C-1',
                [(0, role_reads_fixture_js_1.field)('party_name')]: 'Harbour',
                [(0, role_reads_fixture_js_1.field)('party_contact_summary')]: 'Terms',
                [(0, role_reads_fixture_js_1.field)('party_default_currency')]: `${agent_world_js_1.NS}:option.party_default_currency_cad`,
                [(0, role_reads_fixture_js_1.field)('party_credit_limit')]: '500',
            },
        });
        strict_1.default.equal(party.outcome, 'succeeded');
        for (const [name, worth, worker] of [
            ['Alpha', '120.5', w.ben.worker],
            ['Beta', '80', w.ana.worker],
        ]) {
            const job = await w.made(role_reads_fixture_js_1.JOB, { name, value: '1', worth }, { customer, ...(worker && { technician: worker }) });
            strict_1.default.equal((await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', job)).outcome, 'succeeded');
        }
        const page = async (who) => {
            const { values } = (await w.ask(who, 'party_credit_get', {
                recordId: customer,
                includeArchived: false,
            })).records[0];
            return [
                'credit_limit',
                'open_balance',
                'on_order',
                'available_credit',
            ].map((key) => values[`${agent_world_js_1.NS}:metric.customer_${key}`] ?? null);
        };
        strict_1.default.deepEqual(await page(w.ana), [
            '500.00',
            '0.00',
            '200.50',
            '299.50',
        ]);
        strict_1.default.deepEqual(await page(w.ben), ['500.00', null, null, null]);
    }
    finally {
        await w.close();
    }
});

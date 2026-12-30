"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-504 (estimate 215 s)
/**
 * EXT-FIELDS-1 on PostgreSQL: the case money on a built-in record is wanted
 * for. A customer has their own hourly rate; a job of that customer reads it
 * through its link and bills the clocked hours at it. A customer without one
 * pays the price list. A person who may not read price lists sees neither the
 * rate nor what is worked out from it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customer_rate_fixture_js_1 = require("../helpers/customer-rate-fixture.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const shop = () => (shared ??= world());
async function world() {
    const s = await (0, time_billing_world_js_1.timeBillingWorld)('customer-own-rate', (0, customer_rate_fixture_js_1.customerRateRelease)(), undefined, false);
    const list = await s.made(customer_rate_fixture_js_1.PRICE_LIST, {
        name: 'Standard',
        hourly_price: '95',
    });
    const setRate = async (customer, rate) => s.invoke('party_update', {
        recordId: customer,
        expectedRevision: await s.revisionOf('party', customer),
        patch: { [customer_rate_fixture_js_1.OWN_RATE]: rate },
    });
    let number = 0;
    const customer = async (rate) => {
        number += 1;
        const id = await s.made('party', {
            number: `R-${String(number)}`,
            name: `Account R${String(number)}`,
        });
        if (rate !== null)
            await setRate(id, rate);
        return id;
    };
    const job = (name, of) => s.made(time_billing_fixture_js_1.CALL, { name, currency: 'CAD' }, { customer: of, price_list: list });
    const read = (who, queryId, args) => s.w.run(who.actor, (view) => s.w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${agent_world_js_1.NS}:query.${queryId}`,
        arguments: args,
    }));
    return { ...s, setRate, customer, job, read };
}
(0, node_test_1.default)('a job bills its customer’s own hourly rate, and another customer the price list; a later rate changes no issued bill', async () => {
    const s = await shop();
    const { ben } = s.w;
    const agreed = await s.customer('85');
    const plain = await s.customer(null);
    const free = await s.customer('0');
    const first = await s.job('Job one', agreed);
    await s.clocked(ben, time_billing_fixture_js_1.CALL, first, '2025-03-03T16:00:00Z', 180);
    const billed = await s.press(time_billing_fixture_js_1.CALL, first);
    strict_1.default.deepEqual(await s.lines(billed.documentId), [['3 h at CAD 85.00 an hour, 3 Mar 2025', '255.00']], 'the hours were not billed at the customer’s own rate');
    const issued = await s.issue(billed.documentId, '255');
    strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
    const second = await s.job('Job two', plain);
    await s.clocked(ben, time_billing_fixture_js_1.CALL, second, '2025-03-04T16:00:00Z', 180);
    strict_1.default.deepEqual(await s.lines((await s.press(time_billing_fixture_js_1.CALL, second)).documentId), [['3 h at CAD 95.00 an hour, 4 Mar 2025', '285.00']], 'a customer without a rate did not pay the price list');
    // An agreed 0.00 is a rate, not a missing one.
    const third = await s.job('Job three', free);
    await s.clocked(ben, time_billing_fixture_js_1.CALL, third, '2025-03-05T16:00:00Z', 60);
    strict_1.default.doesNotMatch(JSON.stringify(await s.press(time_billing_fixture_js_1.CALL, third).catch(String)), /95/u);
    const gratis = await s.read(s.w.ana, `${time_billing_fixture_js_1.CALL}_get`, {
        recordId: third,
        [(0, time_clock_world_js_1.SCOPE)(time_billing_fixture_js_1.CALL)]: agent_world_js_1.COMPANY,
    });
    strict_1.default.equal(Number(gratis.records[0].values[customer_rate_fixture_js_1.SOLD_AT]), 0, 'an agreed 0.00 was sold at the price list');
    // The rate changes: the issued bill, and its job, stay as they were.
    await s.setRate(agreed, '90');
    strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.CALL, first), /No new time to bill on Job one\./u);
    strict_1.default.deepEqual(await s.lines(billed.documentId), [['3 h at CAD 85.00 an hour, 3 Mar 2025', '255.00']], 'a later rate changed an issued bill');
    const later = await s.job('Job four', agreed);
    await s.clocked(ben, time_billing_fixture_js_1.CALL, later, '2025-03-06T16:00:00Z', 60);
    strict_1.default.deepEqual(await s.lines((await s.press(time_billing_fixture_js_1.CALL, later)).documentId), [
        ['1 h at CAD 90.00 an hour, 6 Mar 2025', '90.00'],
    ]);
});
(0, node_test_1.default)('after a new rate, a job nobody saved bills the amount it shows, and a job somebody saved bills the new one', async () => {
    const s = await shop();
    const customer = await s.customer('85');
    const [kept, saved] = [
        await s.job('Job kept', customer),
        await s.job('Job saved', customer),
    ];
    await s.clocked(s.w.ben, time_billing_fixture_js_1.CALL, kept, '2025-03-10T16:00:00Z', 60);
    await s.clocked(s.w.ben, time_billing_fixture_js_1.CALL, saved, '2025-03-11T16:00:00Z', 60);
    await s.setRate(customer, '90');
    await s.invoke(`${time_billing_fixture_js_1.CALL}_update`, {
        recordId: saved,
        expectedRevision: await s.revisionOf(time_billing_fixture_js_1.CALL, saved),
        patch: { [`${agent_world_js_1.NS}:field.${time_billing_fixture_js_1.CALL}_name`]: 'Job corrected' },
    });
    for (const [recordId, day, rate] of [
        [kept, 10, '85.00'],
        [saved, 11, '90.00'],
    ]) {
        const shown = await s.read(s.w.ana, `${time_billing_fixture_js_1.CALL}_get`, {
            recordId,
            [(0, time_clock_world_js_1.SCOPE)(time_billing_fixture_js_1.CALL)]: agent_world_js_1.COMPANY,
        });
        strict_1.default.equal(Number(shown.records[0].values[customer_rate_fixture_js_1.SOLD_AT]), Number(rate));
        strict_1.default.deepEqual(await s.lines((await s.press(time_billing_fixture_js_1.CALL, recordId)).documentId), [[`1 h at CAD ${rate} an hour, ${String(day)} Mar 2025`, rate]], 'the bill does not take the amount the job shows');
    }
});
(0, node_test_1.default)('a person who may not read price lists sees neither the rate nor what is worked out from it, and saving keeps it', async () => {
    const s = await shop();
    const { ana, ben } = s.w;
    const customer = await s.customer('85');
    const recordId = await s.job('Job five', customer);
    const give = await (0, item_cost_people_js_1.rolesOf)(s.w.admin, { tenantId: s.w.tenant, environmentId: s.w.environment }, ben.principal);
    const RATES = [customer_rate_fixture_js_1.OWN_RATE, customer_rate_fixture_js_1.CUSTOMER_RATE, customer_rate_fixture_js_1.SOLD_AT];
    // Review round 1, B1: 3 hours on a day sheet, and a statement made of it.
    const TOTALS = [customer_rate_fixture_js_1.SHEET_TOTAL, customer_rate_fixture_js_1.TOTAL_DUE];
    const sheet = await s.made(customer_rate_fixture_js_1.SHEET, { name: 'Sheet one', dollar: '1' }, { customer });
    await s.made(customer_rate_fixture_js_1.HOURS, { line_number: '1', quantity: '3' }, { parent: sheet });
    await s.invoke(`${customer_rate_fixture_js_1.SHEET}_statements_generate`, {
        recordId: sheet,
        expectedRevision: await s.revisionOf(customer_rate_fixture_js_1.SHEET, sheet),
    });
    const [made] = await s.w.world.list(`${agent_world_js_1.NS}:query.${customer_rate_fixture_js_1.STATEMENT}_list`);
    const statement = made.recordId;
    const seen = async (who) => {
        const answers = [
            await s.read(who, 'party_get', { recordId: customer }),
            await s.read(who, 'party_list', {}),
            await s.read(who, `${time_billing_fixture_js_1.CALL}_get`, { recordId, [(0, time_clock_world_js_1.SCOPE)(time_billing_fixture_js_1.CALL)]: agent_world_js_1.COMPANY }),
            await s.read(who, `${time_billing_fixture_js_1.CALL}_list`, {
                [`${agent_world_js_1.NS}:parameter.${time_billing_fixture_js_1.CALL}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }),
            await s.read(who, `${customer_rate_fixture_js_1.SHEET}_get`, {
                recordId: sheet,
                [(0, time_clock_world_js_1.SCOPE)(customer_rate_fixture_js_1.SHEET)]: agent_world_js_1.COMPANY,
            }),
            await s.read(who, `${customer_rate_fixture_js_1.STATEMENT}_get`, {
                recordId: statement,
                [(0, time_clock_world_js_1.SCOPE)(customer_rate_fixture_js_1.STATEMENT)]: agent_world_js_1.COMPANY,
            }),
        ];
        const records = answers.flatMap((a) => a.records);
        return {
            shown: [
                ...RATES.filter((id) => records.some((r) => Number(r.values[id] ?? 0) === 85)),
                ...TOTALS.filter((id) => records.some((r) => Number(r.values[id] ?? 0) === 255)),
            ],
            withheld: [...RATES, ...TOTALS].filter((id) => records.some((r) => r.withheldFieldIds?.includes(id))),
            list: records.some((r) => Number(r.values[customer_rate_fixture_js_1.LIST_RATE] ?? 0) === 95),
            text: JSON.stringify(answers),
        };
    };
    const what = ({ shown, withheld, list, }) => ({
        shown,
        withheld,
        list,
    });
    const all = { shown: [...RATES, ...TOTALS], withheld: [], list: true };
    strict_1.default.deepEqual(what(await seen(ana)), all, 'who may read price lists does not see it');
    for (const without of [
        'price_list_read',
        'price_list_entry_read',
        'price_list_assignment_read',
    ]) {
        await give({ company: null, without: [without] });
        const clerk = await seen(ben);
        strict_1.default.deepEqual(what(clerk), { shown: [], withheld: [...RATES, ...TOTALS], list: true }, `the rate is shown without ${without}`);
        strict_1.default.doesNotMatch(clerk.text, /"(?:85|255)(?:\.0+)?"/u);
    }
    // A write shows it no more than a read, and leaves it as it was.
    const saved = await s.invoke('party_update', {
        recordId: customer,
        expectedRevision: await s.revisionOf('party', customer),
        patch: { [`${agent_world_js_1.NS}:field.party_name`]: 'Account renamed' },
    }, ben);
    strict_1.default.ok(!(customer_rate_fixture_js_1.OWN_RATE in saved.readBack.values), 'a save shows the rate to who may not see it');
    // Nor does looking for it: the order of the customers would tell it.
    await strict_1.default.rejects(s.read(ben, 'party_list', {
        includeArchived: false,
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 50,
            relationLabels: [],
            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [{ fieldId: customer_rate_fixture_js_1.OWN_RATE, direction: 'ascending' }],
        },
    }), index_js_1.SharedListContractError, 'customers can be put in the order of a rate the person may not see');
    // The pages: named as not shown on the customer, not offered on the form.
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, customer_rate_fixture_js_1.customerRateRelease)(),
        databaseUrl: s.w.world.databaseUrl,
        port: 0,
        tenantSlug: 'agent-world',
    });
    try {
        // Starting the demo gives its people their first roles again.
        await give({ company: null, without: ['price_list_entry_read'] });
        strict_1.default.deepEqual((await seen(ben)).withheld, [...RATES, ...TOTALS]);
        const page = async (role, actor) => (await fetch(`${app.baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.party_${role}`,
            record: customer,
        })}`, { headers: { cookie: `northstar-demo-actor=${actor}` } })).text();
        const figure = /85\.00|value="85[".]/u;
        for (const role of ['detail', 'form']) {
            strict_1.default.match(await page(role, ana.actor), figure, role);
            const clerk = await page(role, ben.actor);
            strict_1.default.match(clerk, /Account renamed/u, role);
            strict_1.default.doesNotMatch(clerk, figure, `the ${role} page shows the rate`);
            strict_1.default.match(clerk, /Own hourly rate[^<]*: not shown to you\./u);
        }
    }
    finally {
        await app.close();
    }
    await give({ company: null });
    strict_1.default.deepEqual(what(await seen(ben)), all, 'the save lost the rate, or it stays hidden');
});

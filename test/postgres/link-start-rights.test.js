"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-708 (estimate 230 s)
/**
 * LINK-START-1 on PostgreSQL: each place is read by the writer's own right.
 * Who may not read one gets nothing filled in, reads that in the same words
 * whether something stands there or not, and never gets what the next place
 * holds. An amount stays as it was: filled in, and shown by its own rights.
 * Two companies, many lines by one press, two people at once.
 *
 * Contracts and jobs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const link_start_fixture_js_1 = require("../helpers/link-start-fixture.js");
const link_start_shop_js_1 = require("../helpers/link-start-shop.js");
const UNITS = `${link_start_fixture_js_1.CONTRACTS}_lines`;
const parent = (0, link_start_fixture_js_1.relation)(`${UNITS}_parent`);
const TASKS = `${link_start_fixture_js_1.JOBS}_lines`;
/** The reads of linked records; serving pools keep the query they find when a
 * connection is made, so it is counted from before the first one. */
const reads = [];
const { query } = pg_1.default.Client.prototype;
pg_1.default.Client.prototype.query = function (...args) {
    const [first] = args;
    const text = typeof first === 'string' ? first : (first?.text ?? '');
    if (/FOR KEY SHARE/u.test(text))
        reads.push(text);
    return Reflect.apply(query, this, args);
};
let shared;
const shop = () => (shared ??= (0, link_start_shop_js_1.openLinkStartShop)('link-start-rights', [
    (0, link_start_fixture_js_1.changeSet)([
        link_start_fixture_js_1.salesRule,
        link_start_fixture_js_1.leadRule,
        ...['access_note', 'terms', 'day_price'].map(link_start_fixture_js_1.fromSite),
        {
            kind: 'addLineTable',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            label: 'Units',
            fields: [
                { label: 'What', type: 'text' },
                { label: 'Where', type: 'longText' },
                { label: 'Discount', type: 'decimal', scale: 2 },
            ],
        },
        (0, link_start_fixture_js_1.link)(link_start_fixture_js_1.JOBS, link_start_fixture_js_1.CONTRACTS, 'Contract'),
        {
            kind: 'addLineTable',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.JOBS),
            label: 'Tasks',
            fields: [
                { label: 'What', type: 'text' },
                { label: 'Where', type: 'longText' },
            ],
        },
    ]),
    {
        kind: 'declareStartingValue',
        entity: (0, link_start_fixture_js_1.entity)(TASKS),
        fieldId: (0, link_start_fixture_js_1.field)(`${TASKS}_where`),
        from: `${(0, link_start_fixture_js_1.relation)(`${TASKS}_parent`)} ${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_site`)} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_directions`)}`,
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make job',
        source: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
        target: {
            kind: 'create',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.JOBS),
            backLink: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_contract`),
            header: [
                { from: (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_name`), to: (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.JOBS}_name`) },
                {
                    from: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_site`),
                    to: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_site`),
                },
            ],
            lines: {
                from: (0, link_start_fixture_js_1.relation)(`${UNITS}_parent`),
                to: (0, link_start_fixture_js_1.relation)(`${TASKS}_parent`),
                map: [{ from: (0, link_start_fixture_js_1.field)(`${UNITS}_what`), to: (0, link_start_fixture_js_1.field)(`${TASKS}_what`) }],
            },
            repeat: 'eachPress',
        },
    },
    // From the contract of the line, and from the site of that contract.
    (0, link_start_fixture_js_1.changeSet)([
        {
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)(UNITS),
            fieldId: (0, link_start_fixture_js_1.field)(`${UNITS}_what`),
            from: `${parent} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`)}`,
        },
        {
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)(UNITS),
            fieldId: (0, link_start_fixture_js_1.field)(`${UNITS}_where`),
            from: `${parent} ${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_site`)} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_directions`)}`,
        },
        {
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)(UNITS),
            fieldId: (0, link_start_fixture_js_1.field)(`${UNITS}_discount`),
            from: `${parent} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_discount`)}`,
        },
    ]),
], [['party', 'custom_party_salesperson']]));
(0, node_test_1.default)('who may not read a place gets nothing, in the same words, and never the next one', async () => {
    const s = await shop();
    const { ben, tenant, environment, admin } = s.w;
    const [kim, lee] = [await s.person('Kim'), await s.person('Lee')];
    const plain = await s.customer();
    const full = await s.site({ access_note: 'Blue gate', day_price: '85' }, { keyholder: kim, owner: await s.customer(lee) });
    const bare = await s.site({}, { owner: await s.customer(lee) });
    const give = await (0, item_cost_people_js_1.rolesOf)(admin, { tenantId: tenant, environmentId: environment }, ben.principal);
    await give({ company: null, without: [`${link_start_fixture_js_1.SITES}_read`] });
    const said = [];
    for (const site of [full, bare]) {
        const job = await s.create(link_start_fixture_js_1.JOBS, {}, { customer: plain, site }, { who: ben });
        const [link, why] = await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead');
        strict_1.default.equal(link, null, 'the next place was taken for one not shown');
        said.push(why);
    }
    strict_1.default.deepEqual(said, [
        'Not filled in: “Keyholder of Site” is not shown to you',
        'Not filled in: “Keyholder of Site” is not shown to you',
    ]);
    // The first place is not shown and the next one is: that one is not taken
    // for it, whether the customer has a salesperson or not.
    await give({ company: null, without: ['party_read'] });
    for (const customer of [await s.customer(lee), plain]) {
        const job = await s.create(link_start_fixture_js_1.JOBS, {}, { customer, site: full }, { who: ben });
        strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'), [null, 'Not filled in: “Salesperson of Customer” is not shown to you'], 'the readable next place was taken for the one not shown');
    }
    await give({ company: null, without: [`${link_start_fixture_js_1.SITES}_read`] });
    // The first place has one: nobody asks for the others.
    const sold = await s.customer(kim);
    const job = await s.create(link_start_fixture_js_1.JOBS, {}, { customer: sold, site: full }, { who: ben });
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'))[0], kim);
    // A text is not told; an amount is filled in as it always was.
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site: full }, { who: ben });
    const { values } = await s.read(link_start_fixture_js_1.CONTRACTS, contract);
    strict_1.default.equal(values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`)] ?? null, null);
    strict_1.default.equal(values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note_comes_from`)], 'Not filled in: “Access note of Site” is not shown to you');
    strict_1.default.equal(Number(values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_day_price`)]), 85);
    await give({ company: null });
    const allowed = await s.create(link_start_fixture_js_1.JOBS, {}, { site: full }, { who: ben });
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.JOBS, allowed, 'lead'))[0], kim);
});
(0, node_test_1.default)('a contract of the other company starts from its own site', async () => {
    const s = await shop();
    const { companyB } = s.w;
    const ours = await s.site({ access_note: 'Ours' });
    const theirs = await s.site({ access_note: 'Theirs' }, {}, companyB);
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site: theirs }, { company: companyB });
    strict_1.default.equal((await s.read(link_start_fixture_js_1.CONTRACTS, contract, { company: companyB })).values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`)], 'Theirs');
    await strict_1.default.rejects(s.create(link_start_fixture_js_1.CONTRACTS, {}, { site: ours }, { company: companyB }), (error) => !/Ours/u.test(error.message));
    strict_1.default.ok(agent_world_js_1.COMPANY);
});
(0, node_test_1.default)('a line starts from its contract, and from the site of its contract', async () => {
    const s = await shop();
    const site = await s.site({ directions: 'Past the mill' });
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, { access_note: 'Blue gate', discount: '2.5' }, { site });
    const line = async (values = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await s.invoke(s.w.ana, `${UNITS}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [(0, link_start_fixture_js_1.field)(`${UNITS}_line_number`)]: '1', ...values },
            relations: { [parent]: contract },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const got = await s.read(UNITS, recordId);
        return ['what', 'where', 'discount'].map((local) => got.values[(0, link_start_fixture_js_1.field)(`${UNITS}_${local}`)] ?? null);
    };
    const [what, where, discount] = await line();
    strict_1.default.deepEqual([what, where], ['Blue gate', 'Past the mill']);
    strict_1.default.equal(Number(discount), 2.5);
    strict_1.default.equal((await line({ [(0, link_start_fixture_js_1.field)(`${UNITS}_what`)]: 'Mine' }))[0], 'Mine');
});
(0, node_test_1.default)('a button fills in what the page does, and reads each linked record once for all its lines', async () => {
    const s = await shop();
    const kim = await s.person('Kim');
    const site = await s.site({ access_note: 'Once', day_price: '85', directions: 'Past the mill' }, { keyholder: kim });
    reads.length = 0;
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site });
    // The amount reads by itself, as before this packet; the text and the
    // choice share one read.
    strict_1.default.ok(reads.length > 0 && reads.length <= 2, String(reads.length));
    const MANY = 30;
    for (let at = 1; at <= MANY; at += 1)
        await s.create(UNITS, { line_number: String(at), what: `Unit ${String(at)}` }, { parent: contract });
    const jobs = async () => (await s.w.world.list(`northstar.app:query.${link_start_fixture_js_1.JOBS}_list`)).map(({ recordId }) => recordId);
    const before = await jobs();
    reads.length = 0;
    const done = await s.act(link_start_fixture_js_1.CONTRACTS, 'jobs_generate', contract);
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.ok(reads.length <= 6, `${String(reads.length)} reads`);
    const [job] = (await jobs()).filter((id) => !before.includes(id));
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'), [
        kim,
        'Keyholder of Site',
    ]);
    const { rows } = await s.w.admin.query(`SELECT count(*)::int AS n FROM north_star_module."${s.tableOf(TASKS)}" t
      WHERE to_jsonb(t)::text LIKE '%Past the mill%'
        AND to_jsonb(t)::text LIKE '%' || $1 || '%'`, [job]);
    strict_1.default.equal(rows[0].n, MANY);
});
(0, node_test_1.default)('a customer gets another salesperson while a contract moves to that customer', async () => {
    const s = await shop();
    const [ida, kim, lee] = [
        await s.person('Ida'),
        await s.person('Kim'),
        await s.person('Lee'),
    ];
    for (let round = 0; round < 4; round += 1) {
        const to = await s.customer(kim);
        const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: await s.customer(ida) });
        await Promise.all([
            s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', to),
            s.relink('party', to, 'custom_party_salesperson', lee),
        ]);
        const [link, why] = await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson');
        strict_1.default.ok(link === kim || link === lee, 'neither the old nor the new one');
        strict_1.default.equal(why, 'Salesperson of Customer');
    }
});
(0, node_test_1.default)('two at once: the salesperson before or the one after, with the words for it', async () => {
    const s = await shop();
    const [ida, kim] = [await s.person('Ida'), await s.person('Kim')];
    for (let round = 0; round < 4; round += 1) {
        const from = await s.site({}, { keyholder: ida });
        const [job] = await Promise.all([
            s.create(link_start_fixture_js_1.JOBS, {}, { site: from }),
            s.edit(link_start_fixture_js_1.SITES, from, { access_note: 'Meanwhile' }),
        ]);
        strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'))[0], ida);
    }
    // The person is archived while a contract is being saved: never a contract
    // with somebody archived who was filled in after that.
    const sold = await s.customer(kim);
    const [contract] = await Promise.all([
        s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: sold }),
        s.archived('custom_people', kim),
    ]);
    const [link, why] = await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson');
    strict_1.default.ok(link === kim
        ? why === 'Salesperson of Customer'
        : why ===
            'Not filled in: the record in “Salesperson of Customer” is archived', String(why));
});

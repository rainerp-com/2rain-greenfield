"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-710 (estimate 300 s)
/**
 * LINK-START-1 on PostgreSQL: a link, a choice, a text, an address, a date
 * with a time and a currency start from linked records; what a person chose
 * stays, what a person left empty stays empty, and what nobody chose follows.
 *
 * Contracts and jobs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const starting_value_js_1 = require("../../packages/canonical-model/src/starting-value.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const link_start_fixture_js_1 = require("../helpers/link-start-fixture.js");
const link_start_shop_js_1 = require("../helpers/link-start-shop.js");
const OF_CUSTOMER = 'Salesperson of Customer';
let shared;
/** A depot of the customer, and what it asks for a delivery: the depot of a
 * contract starts from its customer, the charge from that depot. The customer,
 * a built-in type, has a field of its own that starts from its depot. */
const DEPOTS = 'custom_depots';
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const DEPOT_STEPS = [
    (0, link_start_fixture_js_1.changeSet)([
        {
            kind: 'addRecordType',
            label: 'Depots',
            companyOwnership: 'tenantShared',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Phone', type: 'text' },
                cad('Delivery charge'),
            ],
        },
        (0, link_start_fixture_js_1.link)('party', DEPOTS, 'Depot'),
        (0, link_start_fixture_js_1.link)(link_start_fixture_js_1.CONTRACTS, DEPOTS, 'Depot'),
        (0, link_start_fixture_js_1.link)(link_start_fixture_js_1.CONTRACTS, link_start_fixture_js_1.PEOPLE, 'Stand in'),
        {
            kind: 'addField',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            field: cad('Delivery charge'),
        },
    ]),
    (0, link_start_fixture_js_1.changeSet)([
        {
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            fieldId: (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_delivery_charge`),
            from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_depot`)} ${(0, link_start_fixture_js_1.field)(`${DEPOTS}_delivery_charge`)}`,
            otherwiseAmount: '95.00',
        },
        {
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            fieldId: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_depot`),
            from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_customer`)} ${(0, link_start_fixture_js_1.relation)('custom_party_depot')}`,
        },
        {
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)('party'),
            fieldId: (0, link_start_fixture_js_1.field)('custom_party_phone_at_night'),
            from: `${(0, link_start_fixture_js_1.relation)('custom_party_depot')} ${(0, link_start_fixture_js_1.field)(`${DEPOTS}_phone`)}`,
        },
        {
            ...link_start_fixture_js_1.salesRule,
            fieldId: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_stand_in`),
            suggest: 'yes',
        },
    ]),
];
/** A visit that must name somebody, and a note a contract may not have. */
const VISITS = 'custom_visits';
const TOURS = 'custom_tours';
const STOPS = `${TOURS}_lines`;
const PRICED = [TOURS, 'custom_rounds'];
const V = 'v6';
const LIMIT = [
    (0, link_start_fixture_js_1.changeSet)([
        {
            kind: 'addRecordType',
            label: 'Visits',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        (0, link_start_fixture_js_1.link)(VISITS, 'party', 'Customer'),
        (0, link_start_fixture_js_1.link)(VISITS, link_start_fixture_js_1.PEOPLE, 'Handler', true),
        ...PRICED.flatMap((type, at) => [
            {
                kind: 'addRecordType',
                label: at ? 'Rounds' : 'Tours',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Note', type: 'text' },
                    { ...cad('Day price'), required: true },
                ],
            },
            (0, link_start_fixture_js_1.link)(type, link_start_fixture_js_1.SITES, 'Site'),
        ]),
        {
            kind: 'addField',
            entity: (0, link_start_fixture_js_1.entity)(TOURS),
            field: { label: 'Share', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addLineTable',
            entity: (0, link_start_fixture_js_1.entity)(TOURS),
            label: 'Stops',
            fields: [
                { label: 'What', type: 'text' },
                // Six decimal places leave less room before them than a share has.
                { label: 'Load', type: 'decimal', scale: 6 },
            ],
        },
    ]),
    {
        kind: 'declareStartingValue',
        entity: (0, link_start_fixture_js_1.entity)(STOPS),
        fieldId: (0, link_start_fixture_js_1.field)(`${STOPS}_load`),
        from: `${(0, link_start_fixture_js_1.relation)(`${STOPS}_parent`)} ${(0, link_start_fixture_js_1.field)(`${TOURS}_share`)}`,
        otherwise: `${(0, link_start_fixture_js_1.relation)(`${STOPS}_parent`)} ${(0, link_start_fixture_js_1.relation)(`${TOURS}_site`)} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_discount`)}`,
    },
    // The same rules, once with the price first and once with the note first.
    ...PRICED.flatMap((type, at) => {
        const rules = [
            ['day_price', 'day_price'],
            ['note', 'access_note'],
        ].map(([to, from]) => ({
            kind: 'declareStartingValue',
            entity: (0, link_start_fixture_js_1.entity)(type),
            fieldId: (0, link_start_fixture_js_1.field)(`${type}_${to}`),
            from: `${(0, link_start_fixture_js_1.relation)(`${type}_site`)} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_${from}`)}`,
        }));
        return at ? rules.reverse() : rules;
    }),
    {
        ...link_start_fixture_js_1.salesRule,
        entity: (0, link_start_fixture_js_1.entity)(VISITS),
        fieldId: (0, link_start_fixture_js_1.relation)(`${VISITS}_handler`),
        from: `${(0, link_start_fixture_js_1.relation)(`${VISITS}_customer`)} ${(0, link_start_fixture_js_1.relation)('custom_party_salesperson')}`,
    },
    {
        kind: 'addValidation',
        rule: {
            kind: 'validationRule',
            schemaVersion: V,
            ruleId: 'northstar.app:rule.custom_entry',
            targetId: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            boundOperationIds: ['create', 'update'].map((one) => `northstar.app:operation.${link_start_fixture_js_1.CONTRACTS}_${one}`),
            trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
            absence: { kind: 'validationThreeValued', schemaVersion: V },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: 'No contract for a site without entry.',
            fieldAnchors: [(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`)],
            predicate: {
                kind: 'comparison',
                schemaVersion: V,
                operator: 'notEqual',
                left: {
                    schemaVersion: V,
                    kind: 'field',
                    fieldId: (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`),
                    select: 'value',
                },
                right: {
                    schemaVersion: V,
                    kind: 'literal',
                    scalar: { kind: 'text', value: 'No entry' },
                },
            },
        },
    },
];
const STEPS = [
    link_start_fixture_js_1.salesRule,
    (0, link_start_fixture_js_1.changeSet)([link_start_fixture_js_1.leadRule, ...link_start_fixture_js_1.EVERY_LOCAL.map(link_start_fixture_js_1.fromSite)]),
    ...DEPOT_STEPS,
    ...LIMIT,
];
const shop = () => (shared ??= (0, link_start_shop_js_1.openLinkStartShop)('link-start', STEPS, [
    [VISITS, 'customer'],
    ...PRICED.map((type) => [type, 'site']),
]));
(0, node_test_1.default)('a contract gets the salesperson of its customer, or says why not', async () => {
    const s = await shop();
    const ida = await s.person('Ida North');
    const sold = await s.customer(ida);
    const plain = await s.customer();
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: sold });
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'), [
        ida,
        OF_CUSTOMER,
    ]);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: plain }), 'salesperson'), [null, `Nothing in “${OF_CUSTOMER}”`]);
    // The customer's salesperson changes later: the saved contract stays.
    const kim = await s.person('Kim Vale');
    const { revision } = await s.read(link_start_fixture_js_1.CONTRACTS, contract);
    await s.edit(link_start_fixture_js_1.CONTRACTS, contract, { access_note: 'Ring twice' });
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'))[0], ida, `revision ${String(revision)}`);
    // Another customer: what nobody chose follows, and is empty where the new
    // one has nobody.
    const other = await s.customer(kim);
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', other);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'), [
        kim,
        OF_CUSTOMER,
    ]);
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', plain);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'), [
        null,
        `Nothing in “${OF_CUSTOMER}”`,
    ]);
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', null);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'))[0], null);
});
(0, node_test_1.default)('what a person chose stays, and so does what a person left empty', async () => {
    const s = await shop();
    const [ida, kim, lee] = [
        await s.person('Ida'),
        await s.person('Kim'),
        await s.person('Lee'),
    ];
    const [a, b] = [await s.customer(ida), await s.customer(kim)];
    const chosen = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: a, salesperson: lee });
    const said = `Chosen by a person, not “${OF_CUSTOMER}”`;
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, chosen, 'salesperson'), [
        lee,
        said,
    ]);
    await s.relink(link_start_fixture_js_1.CONTRACTS, chosen, 'customer', b);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, chosen, 'salesperson'), [
        lee,
        said,
    ]);
    // "None" on the form of a new one.
    const none = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: a }, { leftEmpty: [link_start_fixture_js_1.SALESPERSON, (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_terms`)] });
    const empty = [null, 'Left empty by a person'];
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, none, 'salesperson'), empty);
    await s.edit(link_start_fixture_js_1.CONTRACTS, none, { access_note: 'Later' });
    await s.relink(link_start_fixture_js_1.CONTRACTS, none, 'customer', b);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, none, 'salesperson'), empty);
    // Chosen, or taken away, on the saved record itself.
    const looked = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: a });
    await s.relink(link_start_fixture_js_1.CONTRACTS, looked, 'salesperson', lee);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, looked, 'salesperson'), [
        lee,
        said,
    ]);
    await s.relink(link_start_fixture_js_1.CONTRACTS, looked, 'customer', b);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, looked, 'salesperson'))[0], lee);
    await s.relink(link_start_fixture_js_1.CONTRACTS, looked, 'salesperson', null);
    await s.relink(link_start_fixture_js_1.CONTRACTS, looked, 'customer', a);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, looked, 'salesperson'), empty);
    // The history names the link that was filled in, as a chosen one.
    await strict_1.default.rejects(s.create(link_start_fixture_js_1.CONTRACTS, {}, {}, { leftEmpty: [(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_name`)] }), /left empty on purpose/u);
});
(0, node_test_1.default)('the first place that has one, the last two links away', async () => {
    const s = await shop();
    const [ida, kim, lee] = [
        await s.person('Ida'),
        await s.person('Kim'),
        await s.person('Lee'),
    ];
    const [sold, plain] = [await s.customer(ida), await s.customer()];
    const kept = await s.site({}, { keyholder: kim, owner: sold });
    const far = await s.site({}, { owner: await s.customer(lee) });
    const lead = async (links) => s.linkOf(link_start_fixture_js_1.JOBS, await s.create(link_start_fixture_js_1.JOBS, {}, links), 'lead');
    strict_1.default.deepEqual(await lead({ customer: sold, site: kept }), [
        ida,
        OF_CUSTOMER,
    ]);
    strict_1.default.deepEqual(await lead({ customer: plain, site: kept }), [
        kim,
        'Keyholder of Site',
    ]);
    strict_1.default.deepEqual(await lead({ customer: plain, site: far }), [
        lee,
        'Salesperson of Owner of Site',
    ]);
    strict_1.default.deepEqual(await lead({ customer: plain }), [
        null,
        `Nothing in “${OF_CUSTOMER}” or “Keyholder of Site” or “Salesperson of Owner of Site”`,
    ]);
    // The place after the one it came from moves nothing; its own does.
    const job = await s.create(link_start_fixture_js_1.JOBS, {}, { customer: sold, site: kept });
    await s.relink(link_start_fixture_js_1.JOBS, job, 'site', far);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'))[0], ida);
    await s.relink(link_start_fixture_js_1.JOBS, job, 'customer', plain);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'), [
        lee,
        'Salesperson of Owner of Site',
    ]);
});
(0, node_test_1.default)('an archived person is not filled in: the next place, or empty with why', async () => {
    const s = await shop();
    const [ida, kim] = [await s.person('Ida Gone'), await s.person('Kim')];
    const sold = await s.customer(ida);
    await s.archived(link_start_fixture_js_1.PEOPLE, ida);
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: sold });
    const [link, why] = await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson');
    strict_1.default.equal(link, null);
    strict_1.default.equal(why, `Not filled in: the record in “${OF_CUSTOMER}” is archived`);
    const job = await s.create(link_start_fixture_js_1.JOBS, {}, { customer: sold, site: await s.site({}, { keyholder: kim }) });
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.JOBS, job, 'lead'))[0], kim);
});
const option = (of, words) => `northstar.app:option.${of}_terms_${words}`;
const SITE_VALUES = {
    access_note: 'Ring at the blue gate',
    days_to_pay: '14',
    valid_until: '2027-03-31',
    needs_a_call_first: true,
    terms: option(link_start_fixture_js_1.SITES, 'weekly'),
    discount: '2.5',
    day_price: '85',
    usual_load: '12.5',
    directions: 'Past the mill.\nThen left.',
    paid_in: 'CAD',
    opens: {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: '2027-03-01T07:30',
    },
    gate: {
        schemaVersion: 'northstar.address-value/v1',
        text: '1 Test Road, Testville',
        lines: ['1 Test Road'],
        city: 'Testville',
        country: 'CA',
        pin: { kind: 'user', latitude: '45.5', longitude: '-75.25' },
    },
};
const OTHER_GATE = {
    schemaVersion: 'northstar.address-value/v1',
    text: '2 Other Road, Otherham',
    lines: ['2 Other Road'],
    city: 'Otherham',
    country: 'CA',
    pin: { kind: 'user', latitude: '46.25', longitude: '-74.5' },
};
(0, node_test_1.default)('every kind of field is filled from the site, exactly', async () => {
    const s = await shop();
    const site = await s.site(SITE_VALUES);
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site });
    const [from, to] = [
        (await s.read(link_start_fixture_js_1.SITES, site)).values,
        (await s.read(link_start_fixture_js_1.CONTRACTS, contract)).values,
    ];
    for (const local of link_start_fixture_js_1.EVERY_LOCAL) {
        const [theirs, ours] = [
            from[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_${local}`)],
            to[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_${local}`)],
        ];
        strict_1.default.ok(theirs !== null && theirs !== undefined, local);
        const plain = (value) => {
            if (local === 'terms')
                return String(value).split('_').at(-1);
            if (typeof value !== 'object' || value === null)
                return value;
            const { revision: _own, ...rest } = value;
            void _own;
            return rest;
        };
        strict_1.default.deepEqual(plain(ours), plain(theirs), local);
        strict_1.default.match(String(to[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_${local}_comes_from`)]), / of Site$/u, local);
    }
    // Another site: all of them follow, but the currency, which stays.
    const next = await s.site({
        ...SITE_VALUES,
        access_note: 'No bell',
        terms: option(link_start_fixture_js_1.SITES, 'monthly'),
        paid_in: 'USD',
        day_price: '90',
        gate: OTHER_GATE,
    });
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'site', next);
    const { values } = await s.read(link_start_fixture_js_1.CONTRACTS, contract);
    const at = (local) => values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_${local}`)];
    strict_1.default.equal(at('access_note'), 'No bell');
    strict_1.default.equal(at('terms'), option(link_start_fixture_js_1.CONTRACTS, 'monthly'));
    strict_1.default.equal(Number(at('day_price')), 90);
    strict_1.default.equal(at('paid_in'), 'CAD');
    const theirs = (await s.read(link_start_fixture_js_1.SITES, next)).values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_gate`)];
    strict_1.default.ok((0, starting_value_js_1.samePlaceValue)(at('gate'), theirs), 'the gate is still the one of before');
    strict_1.default.match(JSON.stringify(at('gate')), /Otherham/u);
    // A site without a gate: nothing is left of the old one, in no column.
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'site', await s.site({ ...SITE_VALUES, gate: null, day_price: '95' }));
    const bare = (await s.read(link_start_fixture_js_1.CONTRACTS, contract)).values;
    strict_1.default.equal(Number(bare[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_day_price`)]), 95);
    strict_1.default.equal(bare[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_gate`)] ?? null, null);
    const { rows } = await s.w.admin.query(`SELECT to_jsonb(t)::text AS row FROM north_star_module."${s.tableOf(link_start_fixture_js_1.CONTRACTS)}" t WHERE record_id = $1`, [contract]);
    strict_1.default.doesNotMatch(rows[0].row, /Otherham|46\.25/u, 'a part of it is left');
});
(0, node_test_1.default)('one value that cannot follow stays and says so; the link and all the others follow', async () => {
    const s = await shop();
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site: await s.site(SITE_VALUES) });
    const next = await s.site({
        ...SITE_VALUES,
        access_note: 'No entry',
        discount: '9',
        day_price: '90',
        gate: OTHER_GATE,
    });
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'site', next);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'site'))[0], next);
    const shown = async () => {
        const { values } = await s.read(link_start_fixture_js_1.CONTRACTS, contract);
        return (local) => values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_${local}`)];
    };
    let at = await shown();
    strict_1.default.equal(Number(at('discount')), 9);
    strict_1.default.equal(Number(at('day_price')), 90);
    strict_1.default.equal(at('gate').city, 'Otherham');
    strict_1.default.equal(at('access_note'), SITE_VALUES.access_note);
    strict_1.default.equal(at('access_note_comes_from'), 'Stays as it was: “Access note of Site” could not be filled in here');
    // Nobody chose it: with a site it can follow, it does.
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'site', await s.site({ ...SITE_VALUES, access_note: 'Two bells' }));
    at = await shown();
    strict_1.default.equal(at('access_note'), 'Two bells');
    strict_1.default.equal(at('access_note_comes_from'), 'Access note of Site');
});
(0, node_test_1.default)('a price that must be filled in stays at 85.00 where the new site has none, and the note follows, in either order of the rules', async () => {
    const s = await shop();
    const [from, none, next] = [
        await s.site({ access_note: 'Old gate', day_price: '85' }),
        await s.site({ access_note: 'New gate' }),
        await s.site({ access_note: 'Third gate', day_price: '90' }),
    ];
    for (const type of PRICED) {
        const id = await s.create(type, {}, { site: from });
        const shown = async () => {
            const { values } = await s.read(type, id);
            return [
                'note',
                'note_comes_from',
                'day_price',
                'day_price_comes_from',
            ].map((local) => {
                const value = values[(0, link_start_fixture_js_1.field)(`${type}_${local}`)] ?? null;
                return local === 'day_price' ? Number(value) : value;
            });
        };
        const of = ['Access note of Site', 'Day price of Site'];
        strict_1.default.deepEqual(await shown(), ['Old gate', of[0], 85, of[1]]);
        await s.relink(type, id, 'site', none);
        strict_1.default.equal((await s.linkOf(type, id, 'site'))[0], none, type);
        const stays = 'Stays at 85.00: it must be filled in. Nothing in “Day price of Site”';
        strict_1.default.deepEqual(await shown(), ['New gate', of[0], 85, stays], type);
        // Typed over, it is a person's; nobody typed this one, so it follows.
        await s.edit(type, id, { note: 'Mine' });
        strict_1.default.equal((await shown())[3], stays);
        await s.relink(type, id, 'site', next);
        strict_1.default.deepEqual((await shown()).slice(2), [90, of[1]], type);
    }
});
(0, node_test_1.default)('an empty amount whose places hold one that does not fit stops no edit of something else', async () => {
    const s = await shop();
    const tour = await s.create(TOURS, { day_price: '1' }, { site: await s.site() });
    const stop = (number) => s.create(STOPS, { line_number: number }, { parent: tour });
    const line = await stop('1');
    await s.edit(TOURS, tour, { share: '5000000000000' });
    await s.edit(STOPS, line, { what: 'Ring first' });
    const { values } = await s.read(STOPS, line);
    strict_1.default.equal(values[(0, link_start_fixture_js_1.field)(`${STOPS}_what`)], 'Ring first');
    strict_1.default.equal(values[(0, link_start_fixture_js_1.field)(`${STOPS}_load`)] ?? null, null);
    // A new line is told, and one that is given its own amount is not.
    await strict_1.default.rejects(stop('2'), /is too large for this field/u);
    await s.create(STOPS, { line_number: '3', load: '7' }, { parent: tour });
});
(0, node_test_1.default)('a link that must be filled in keeps the one that stands and says so', async () => {
    const s = await shop();
    const [ida, kim] = [await s.person('Ida'), await s.person('Kim')];
    const [a, nobody, b] = [
        await s.customer(ida),
        await s.customer(),
        await s.customer(kim),
    ];
    const visit = await s.create(VISITS, {}, { customer: a });
    await s.relink(VISITS, visit, 'customer', nobody);
    strict_1.default.deepEqual(await s.linkOf(VISITS, visit, 'handler'), [
        ida,
        'Stays as it was: it must be filled in. Nothing in “Salesperson of Customer”',
    ]);
    await s.relink(VISITS, visit, 'customer', b);
    strict_1.default.deepEqual(await s.linkOf(VISITS, visit, 'handler'), [
        kim,
        'Salesperson of Customer',
    ]);
    await strict_1.default.rejects(s.create(VISITS, {}, { customer: nobody }), /this must be filled in\. Choose it yourself/u);
});
(0, node_test_1.default)('while the rule is off, a person who changes the link is told as such, and the rule leaves it alone', async () => {
    const s = await shop();
    const [ida, kim, lee] = [
        await s.person('Ida'),
        await s.person('Kim'),
        await s.person('Lee'),
    ];
    const [a, b] = [await s.customer(ida), await s.customer(kim)];
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: a });
    const off = {
        kind: 'declareStartingValue',
        entity: link_start_fixture_js_1.salesRule.entity,
        fieldId: link_start_fixture_js_1.SALESPERSON,
        remove: 'yes',
    };
    await s.ship([...STEPS, off]);
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson', lee);
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'), [
        lee,
        'Chosen by a person',
    ]);
    await s.ship([...STEPS, off, link_start_fixture_js_1.salesRule]);
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', b);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'salesperson'))[0], lee);
});
(0, node_test_1.default)('an old record gets nothing at an unrelated edit, an emptied one stays empty; an amount is looked up as before', async () => {
    const s = await shop();
    const bare = await s.site();
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site: bare });
    await s.edit(link_start_fixture_js_1.SITES, bare, SITE_VALUES);
    await s.edit(link_start_fixture_js_1.CONTRACTS, contract, { name: 'Edited' });
    const at = async (id, local) => (await s.read(link_start_fixture_js_1.CONTRACTS, id)).values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_${local}`)] ??
        null;
    strict_1.default.equal(await at(contract, 'access_note'), null);
    strict_1.default.equal(await at(contract, 'terms'), null);
    strict_1.default.equal(Number(await at(contract, 'day_price')), 85);
    const full = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { site: bare });
    await s.edit(link_start_fixture_js_1.CONTRACTS, full, { terms: null, day_price: null });
    for (const note of ['Once', 'Twice']) {
        await s.edit(link_start_fixture_js_1.CONTRACTS, full, { name: note });
        strict_1.default.equal(await at(full, 'terms'), null);
        strict_1.default.equal(await at(full, 'terms_comes_from'), 'Left empty by a person');
    }
    strict_1.default.equal(Number(await at(full, 'day_price')), 85);
    // Typed over, and then another site: it stays.
    await s.edit(link_start_fixture_js_1.CONTRACTS, full, { access_note: 'Mine' });
    await s.relink(link_start_fixture_js_1.CONTRACTS, full, 'site', await s.site(SITE_VALUES));
    strict_1.default.equal(await at(full, 'access_note'), 'Mine');
    strict_1.default.equal(await at(full, 'terms'), null);
});
(0, node_test_1.default)('a changed customer changes the depot, and the depot its delivery charge, in one save', async () => {
    const s = await shop();
    const depot = (name, charge) => s.create(DEPOTS, { name, phone: `${name} 555`, delivery_charge: charge });
    const [north, south] = [
        await depot('North', '85'),
        await depot('South', '60'),
    ];
    let at = 0;
    const customer = (of) => s.create('party', { number: `L-D${String((at += 1))}`, name: 'Delivered' }, { custom_party_depot: of });
    const [a, b] = [await customer(north), await customer(south)];
    const charge = async (id) => {
        const { values } = await s.read(link_start_fixture_js_1.CONTRACTS, id);
        return [
            Number(values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_delivery_charge`)]),
            values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_delivery_charge_comes_from`)],
        ];
    };
    const contract = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: a });
    strict_1.default.deepEqual(await charge(contract), [85, 'Delivery charge of Depot']);
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', b);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, contract, 'depot'))[0], south);
    strict_1.default.deepEqual(await charge(contract), [60, 'Delivery charge of Depot']);
    // A typed charge stays while the depot follows.
    const typed = await s.create(link_start_fixture_js_1.CONTRACTS, { delivery_charge: '70' }, { customer: a });
    await s.relink(link_start_fixture_js_1.CONTRACTS, typed, 'customer', b);
    strict_1.default.equal((await s.linkOf(link_start_fixture_js_1.CONTRACTS, typed, 'depot'))[0], south);
    strict_1.default.equal((await charge(typed))[0], 70);
    // Where there is none: the set amount.
    await s.relink(link_start_fixture_js_1.CONTRACTS, contract, 'customer', null);
    strict_1.default.deepEqual(await charge(contract), [95, 'Set amount']);
});
(0, node_test_1.default)('an own field of a built-in type starts too', async () => {
    const s = await shop();
    const depot = await s.create(DEPOTS, { phone: '555 0100' });
    const id = await s.create('party', { number: 'L-NIGHT', name: 'Night' }, { custom_party_depot: depot });
    const { values } = await s.read('party', id);
    strict_1.default.equal(values[(0, link_start_fixture_js_1.field)('custom_party_phone_at_night')], '555 0100');
});
(0, node_test_1.default)('what is only suggested is filled in by nobody, and says so', async () => {
    const s = await shop();
    const [ida, kim] = [await s.person('Ida'), await s.person('Kim')];
    const sold = await s.customer(ida);
    // The form asks what to suggest; what is no ID suggests nothing.
    const suggested = (customer) => s.w.run(s.w.ana.actor, (view) => s.w.world.runtime.operationGateway.suggestLinks(view, `northstar.app:operation.${link_start_fixture_js_1.CONTRACTS}_create`, { [(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_customer`)]: customer }, agent_world_js_1.COMPANY));
    strict_1.default.deepEqual((await suggested(sold)).map(({ recordId }) => recordId), [ida]);
    strict_1.default.deepEqual(await suggested("' OR 1=1"), []);
    const bare = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: sold });
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, bare, 'stand_in'), [
        null,
        'Not filled in: a person chooses this on the form',
    ]);
    const chosen = await s.create(link_start_fixture_js_1.CONTRACTS, {}, { customer: sold, stand_in: kim });
    await s.relink(link_start_fixture_js_1.CONTRACTS, chosen, 'customer', await s.customer(ida));
    strict_1.default.deepEqual(await s.linkOf(link_start_fixture_js_1.CONTRACTS, chosen, 'stand_in'), [
        kim,
        'Chosen by a person',
    ]);
});

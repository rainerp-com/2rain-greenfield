// postgres-suite: postgres-619 (estimate 300 s)
/**
 * LINK-START-1 on PostgreSQL: a link, a choice, a text, an address, a date
 * with a time and a currency start from linked records; what a person chose
 * stays, what a person left empty stays empty, and what nobody chose follows.
 *
 * Contracts and jobs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { samePlaceValue } from '../../packages/canonical-model/src/starting-value.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  changeSet,
  CONTRACTS,
  EVERY_LOCAL,
  entity,
  field,
  fromSite,
  JOBS,
  leadRule,
  link,
  PEOPLE,
  relation,
  SALESPERSON,
  salesRule,
  SITES,
} from '../helpers/link-start-fixture.js';
import { openLinkStartShop } from '../helpers/link-start-shop.js';

const OF_CUSTOMER = 'Salesperson of Customer';
let shared: ReturnType<typeof openLinkStartShop> | undefined;
/** A depot of the customer, and what it asks for a delivery: the depot of a
 * contract starts from its customer, the charge from that depot. The customer,
 * a built-in type, has a field of its own that starts from its depot. */
const DEPOTS = 'custom_depots';
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const DEPOT_STEPS = [
  changeSet([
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
    link('party', DEPOTS, 'Depot'),
    link(CONTRACTS, DEPOTS, 'Depot'),
    link(CONTRACTS, PEOPLE, 'Stand in'),
    {
      kind: 'addField',
      entity: entity(CONTRACTS),
      field: cad('Delivery charge'),
    },
  ]),
  changeSet([
    {
      kind: 'declareStartingValue',
      entity: entity(CONTRACTS),
      fieldId: field(`${CONTRACTS}_delivery_charge`),
      from: `${relation(`${CONTRACTS}_depot`)} ${field(`${DEPOTS}_delivery_charge`)}`,
      otherwiseAmount: '95.00',
    },
    {
      kind: 'declareStartingValue',
      entity: entity(CONTRACTS),
      fieldId: relation(`${CONTRACTS}_depot`),
      from: `${relation(`${CONTRACTS}_customer`)} ${relation('custom_party_depot')}`,
    },
    {
      kind: 'declareStartingValue',
      entity: entity('party'),
      fieldId: field('custom_party_phone_at_night'),
      from: `${relation('custom_party_depot')} ${field(`${DEPOTS}_phone`)}`,
    },
    {
      ...salesRule,
      fieldId: relation(`${CONTRACTS}_stand_in`),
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
  changeSet([
    {
      kind: 'addRecordType',
      label: 'Visits',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    link(VISITS, 'party', 'Customer'),
    link(VISITS, PEOPLE, 'Handler', true),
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
      link(type, SITES, 'Site'),
    ]),
    {
      kind: 'addField',
      entity: entity(TOURS),
      field: { label: 'Share', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addLineTable',
      entity: entity(TOURS),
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
    entity: entity(STOPS),
    fieldId: field(`${STOPS}_load`),
    from: `${relation(`${STOPS}_parent`)} ${field(`${TOURS}_share`)}`,
    otherwise: `${relation(`${STOPS}_parent`)} ${relation(`${TOURS}_site`)} ${field(`${SITES}_discount`)}`,
  },
  // The same rules, once with the price first and once with the note first.
  ...PRICED.flatMap((type, at) => {
    const rules = [
      ['day_price', 'day_price'],
      ['note', 'access_note'],
    ].map(([to, from]) => ({
      kind: 'declareStartingValue',
      entity: entity(type),
      fieldId: field(`${type}_${to!}`),
      from: `${relation(`${type}_site`)} ${field(`${SITES}_${from!}`)}`,
    }));
    return at ? rules.reverse() : rules;
  }),
  {
    ...salesRule,
    entity: entity(VISITS),
    fieldId: relation(`${VISITS}_handler`),
    from: `${relation(`${VISITS}_customer`)} ${relation('custom_party_salesperson')}`,
  },
  {
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion: V,
      ruleId: 'northstar.app:rule.custom_entry',
      targetId: entity(CONTRACTS),
      boundOperationIds: ['create', 'update'].map(
        (one) => `northstar.app:operation.${CONTRACTS}_${one}`,
      ),
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
      absence: { kind: 'validationThreeValued', schemaVersion: V },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'No contract for a site without entry.',
      fieldAnchors: [field(`${CONTRACTS}_access_note`)],
      predicate: {
        kind: 'comparison',
        schemaVersion: V,
        operator: 'notEqual',
        left: {
          schemaVersion: V,
          kind: 'field',
          fieldId: field(`${CONTRACTS}_access_note`),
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
  salesRule,
  changeSet([leadRule, ...EVERY_LOCAL.map(fromSite)]),
  ...DEPOT_STEPS,
  ...LIMIT,
];
const shop = () =>
  (shared ??= openLinkStartShop('link-start', STEPS, [
    [VISITS, 'customer'],
    ...PRICED.map((type) => [type, 'site'] as const),
  ]));

test('a contract gets the salesperson of its customer, or says why not', async () => {
  const s = await shop();
  const ida = await s.person('Ida North');
  const sold = await s.customer(ida);
  const plain = await s.customer();
  const contract = await s.create(CONTRACTS, {}, { customer: sold });
  assert.deepEqual(await s.linkOf(CONTRACTS, contract, 'salesperson'), [
    ida,
    OF_CUSTOMER,
  ]);
  assert.deepEqual(
    await s.linkOf(
      CONTRACTS,
      await s.create(CONTRACTS, {}, { customer: plain }),
      'salesperson',
    ),
    [null, `Nothing in “${OF_CUSTOMER}”`],
  );
  // The customer's salesperson changes later: the saved contract stays.
  const kim = await s.person('Kim Vale');
  const { revision } = await s.read(CONTRACTS, contract);
  await s.edit(CONTRACTS, contract, { access_note: 'Ring twice' });
  assert.equal(
    (await s.linkOf(CONTRACTS, contract, 'salesperson'))[0],
    ida,
    `revision ${String(revision)}`,
  );
  // Another customer: what nobody chose follows, and is empty where the new
  // one has nobody.
  const other = await s.customer(kim);
  await s.relink(CONTRACTS, contract, 'customer', other);
  assert.deepEqual(await s.linkOf(CONTRACTS, contract, 'salesperson'), [
    kim,
    OF_CUSTOMER,
  ]);
  await s.relink(CONTRACTS, contract, 'customer', plain);
  assert.deepEqual(await s.linkOf(CONTRACTS, contract, 'salesperson'), [
    null,
    `Nothing in “${OF_CUSTOMER}”`,
  ]);
  await s.relink(CONTRACTS, contract, 'customer', null);
  assert.equal((await s.linkOf(CONTRACTS, contract, 'salesperson'))[0], null);
});

test('what a person chose stays, and so does what a person left empty', async () => {
  const s = await shop();
  const [ida, kim, lee] = [
    await s.person('Ida'),
    await s.person('Kim'),
    await s.person('Lee'),
  ];
  const [a, b] = [await s.customer(ida), await s.customer(kim)];
  const chosen = await s.create(
    CONTRACTS,
    {},
    { customer: a, salesperson: lee },
  );
  const said = `Chosen by a person, not “${OF_CUSTOMER}”`;
  assert.deepEqual(await s.linkOf(CONTRACTS, chosen, 'salesperson'), [
    lee,
    said,
  ]);
  await s.relink(CONTRACTS, chosen, 'customer', b);
  assert.deepEqual(await s.linkOf(CONTRACTS, chosen, 'salesperson'), [
    lee,
    said,
  ]);
  // "None" on the form of a new one.
  const none = await s.create(
    CONTRACTS,
    {},
    { customer: a },
    { leftEmpty: [SALESPERSON, field(`${CONTRACTS}_terms`)] },
  );
  const empty = [null, 'Left empty by a person'];
  assert.deepEqual(await s.linkOf(CONTRACTS, none, 'salesperson'), empty);
  await s.edit(CONTRACTS, none, { access_note: 'Later' });
  await s.relink(CONTRACTS, none, 'customer', b);
  assert.deepEqual(await s.linkOf(CONTRACTS, none, 'salesperson'), empty);
  // Chosen, or taken away, on the saved record itself.
  const looked = await s.create(CONTRACTS, {}, { customer: a });
  await s.relink(CONTRACTS, looked, 'salesperson', lee);
  assert.deepEqual(await s.linkOf(CONTRACTS, looked, 'salesperson'), [
    lee,
    said,
  ]);
  await s.relink(CONTRACTS, looked, 'customer', b);
  assert.equal((await s.linkOf(CONTRACTS, looked, 'salesperson'))[0], lee);
  await s.relink(CONTRACTS, looked, 'salesperson', null);
  await s.relink(CONTRACTS, looked, 'customer', a);
  assert.deepEqual(await s.linkOf(CONTRACTS, looked, 'salesperson'), empty);
  // The history names the link that was filled in, as a chosen one.
  await assert.rejects(
    s.create(CONTRACTS, {}, {}, { leftEmpty: [field(`${CONTRACTS}_name`)] }),
    /left empty on purpose/u,
  );
});

test('the first place that has one, the last two links away', async () => {
  const s = await shop();
  const [ida, kim, lee] = [
    await s.person('Ida'),
    await s.person('Kim'),
    await s.person('Lee'),
  ];
  const [sold, plain] = [await s.customer(ida), await s.customer()];
  const kept = await s.site({}, { keyholder: kim, owner: sold });
  const far = await s.site({}, { owner: await s.customer(lee) });
  const lead = async (links: Record<string, string>) =>
    s.linkOf(JOBS, await s.create(JOBS, {}, links), 'lead');
  assert.deepEqual(await lead({ customer: sold, site: kept }), [
    ida,
    OF_CUSTOMER,
  ]);
  assert.deepEqual(await lead({ customer: plain, site: kept }), [
    kim,
    'Keyholder of Site',
  ]);
  assert.deepEqual(await lead({ customer: plain, site: far }), [
    lee,
    'Salesperson of Owner of Site',
  ]);
  assert.deepEqual(await lead({ customer: plain }), [
    null,
    `Nothing in “${OF_CUSTOMER}” or “Keyholder of Site” or “Salesperson of Owner of Site”`,
  ]);
  // The place after the one it came from moves nothing; its own does.
  const job = await s.create(JOBS, {}, { customer: sold, site: kept });
  await s.relink(JOBS, job, 'site', far);
  assert.equal((await s.linkOf(JOBS, job, 'lead'))[0], ida);
  await s.relink(JOBS, job, 'customer', plain);
  assert.deepEqual(await s.linkOf(JOBS, job, 'lead'), [
    lee,
    'Salesperson of Owner of Site',
  ]);
});

test('an archived person is not filled in: the next place, or empty with why', async () => {
  const s = await shop();
  const [ida, kim] = [await s.person('Ida Gone'), await s.person('Kim')];
  const sold = await s.customer(ida);
  await s.archived(PEOPLE, ida);
  const contract = await s.create(CONTRACTS, {}, { customer: sold });
  const [link, why] = await s.linkOf(CONTRACTS, contract, 'salesperson');
  assert.equal(link, null);
  assert.equal(
    why,
    `Not filled in: the record in “${OF_CUSTOMER}” is archived`,
  );
  const job = await s.create(
    JOBS,
    {},
    { customer: sold, site: await s.site({}, { keyholder: kim }) },
  );
  assert.equal((await s.linkOf(JOBS, job, 'lead'))[0], kim);
});

const option = (of: string, words: string) =>
  `northstar.app:option.${of}_terms_${words}`;
const SITE_VALUES = {
  access_note: 'Ring at the blue gate',
  days_to_pay: '14',
  valid_until: '2027-03-31',
  needs_a_call_first: true,
  terms: option(SITES, 'weekly'),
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

test('every kind of field is filled from the site, exactly', async () => {
  const s = await shop();
  const site = await s.site(SITE_VALUES);
  const contract = await s.create(CONTRACTS, {}, { site });
  const [from, to] = [
    (await s.read(SITES, site)).values,
    (await s.read(CONTRACTS, contract)).values,
  ];
  for (const local of EVERY_LOCAL) {
    const [theirs, ours] = [
      from[field(`${SITES}_${local}`)],
      to[field(`${CONTRACTS}_${local}`)],
    ];
    assert.ok(theirs !== null && theirs !== undefined, local);
    const plain = (value: unknown) => {
      if (local === 'terms') return String(value).split('_').at(-1);
      if (typeof value !== 'object' || value === null) return value;
      const { revision: _own, ...rest } = value as Record<string, unknown>;
      void _own;
      return rest;
    };
    assert.deepEqual(plain(ours), plain(theirs), local);
    assert.match(
      String(to[field(`${CONTRACTS}_${local}_comes_from`)]),
      / of Site$/u,
      local,
    );
  }
  // Another site: all of them follow, but the currency, which stays.
  const next = await s.site({
    ...SITE_VALUES,
    access_note: 'No bell',
    terms: option(SITES, 'monthly'),
    paid_in: 'USD',
    day_price: '90',
    gate: OTHER_GATE,
  });
  await s.relink(CONTRACTS, contract, 'site', next);
  const { values } = await s.read(CONTRACTS, contract);
  const at = (local: string) => values[field(`${CONTRACTS}_${local}`)];
  assert.equal(at('access_note'), 'No bell');
  assert.equal(at('terms'), option(CONTRACTS, 'monthly'));
  assert.equal(Number(at('day_price')), 90);
  assert.equal(at('paid_in'), 'CAD');
  const theirs = (await s.read(SITES, next)).values[field(`${SITES}_gate`)];
  assert.ok(
    samePlaceValue(at('gate'), theirs),
    'the gate is still the one of before',
  );
  assert.match(JSON.stringify(at('gate')), /Otherham/u);
  // A site without a gate: nothing is left of the old one, in no column.
  await s.relink(
    CONTRACTS,
    contract,
    'site',
    await s.site({ ...SITE_VALUES, gate: null, day_price: '95' }),
  );
  const bare = (await s.read(CONTRACTS, contract)).values;
  assert.equal(Number(bare[field(`${CONTRACTS}_day_price`)]), 95);
  assert.equal(bare[field(`${CONTRACTS}_gate`)] ?? null, null);
  const { rows } = await s.w.admin.query<{ row: string }>(
    `SELECT to_jsonb(t)::text AS row FROM north_star_module."${s.tableOf(CONTRACTS)}" t WHERE record_id = $1`,
    [contract],
  );
  assert.doesNotMatch(rows[0]!.row, /Otherham|46\.25/u, 'a part of it is left');
});

test('one value that cannot follow stays and says so; the link and all the others follow', async () => {
  const s = await shop();
  const contract = await s.create(
    CONTRACTS,
    {},
    { site: await s.site(SITE_VALUES) },
  );
  const next = await s.site({
    ...SITE_VALUES,
    access_note: 'No entry',
    discount: '9',
    day_price: '90',
    gate: OTHER_GATE,
  });
  await s.relink(CONTRACTS, contract, 'site', next);
  assert.equal((await s.linkOf(CONTRACTS, contract, 'site'))[0], next);
  const shown = async () => {
    const { values } = await s.read(CONTRACTS, contract);
    return (local: string) => values[field(`${CONTRACTS}_${local}`)];
  };
  let at = await shown();
  assert.equal(Number(at('discount')), 9);
  assert.equal(Number(at('day_price')), 90);
  assert.equal((at('gate') as Record<string, unknown>).city, 'Otherham');
  assert.equal(at('access_note'), SITE_VALUES.access_note);
  assert.equal(
    at('access_note_comes_from'),
    'Stays as it was: “Access note of Site” could not be filled in here',
  );
  // Nobody chose it: with a site it can follow, it does.
  await s.relink(
    CONTRACTS,
    contract,
    'site',
    await s.site({ ...SITE_VALUES, access_note: 'Two bells' }),
  );
  at = await shown();
  assert.equal(at('access_note'), 'Two bells');
  assert.equal(at('access_note_comes_from'), 'Access note of Site');
});

test('a price that must be filled in stays at 85.00 where the new site has none, and the note follows, in either order of the rules', async () => {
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
        const value = values[field(`${type}_${local}`)] ?? null;
        return local === 'day_price' ? Number(value) : value;
      });
    };
    const of = ['Access note of Site', 'Day price of Site'];
    assert.deepEqual(await shown(), ['Old gate', of[0], 85, of[1]]);
    await s.relink(type, id, 'site', none);
    assert.equal((await s.linkOf(type, id, 'site'))[0], none, type);
    const stays =
      'Stays at 85.00: it must be filled in. Nothing in “Day price of Site”';
    assert.deepEqual(await shown(), ['New gate', of[0], 85, stays], type);
    // Typed over, it is a person's; nobody typed this one, so it follows.
    await s.edit(type, id, { note: 'Mine' });
    assert.equal((await shown())[3], stays);
    await s.relink(type, id, 'site', next);
    assert.deepEqual((await shown()).slice(2), [90, of[1]], type);
  }
});

test('an empty amount whose places hold one that does not fit stops no edit of something else', async () => {
  const s = await shop();
  const tour = await s.create(
    TOURS,
    { day_price: '1' },
    { site: await s.site() },
  );
  const stop = (number: string) =>
    s.create(STOPS, { line_number: number }, { parent: tour });
  const line = await stop('1');
  await s.edit(TOURS, tour, { share: '5000000000000' });
  await s.edit(STOPS, line, { what: 'Ring first' });
  const { values } = await s.read(STOPS, line);
  assert.equal(values[field(`${STOPS}_what`)], 'Ring first');
  assert.equal(values[field(`${STOPS}_load`)] ?? null, null);
  // A new line is told, and one that is given its own amount is not.
  await assert.rejects(stop('2'), /is too large for this field/u);
  await s.create(STOPS, { line_number: '3', load: '7' }, { parent: tour });
});

test('a link that must be filled in keeps the one that stands and says so', async () => {
  const s = await shop();
  const [ida, kim] = [await s.person('Ida'), await s.person('Kim')];
  const [a, nobody, b] = [
    await s.customer(ida),
    await s.customer(),
    await s.customer(kim),
  ];
  const visit = await s.create(VISITS, {}, { customer: a });
  await s.relink(VISITS, visit, 'customer', nobody);
  assert.deepEqual(await s.linkOf(VISITS, visit, 'handler'), [
    ida,
    'Stays as it was: it must be filled in. Nothing in “Salesperson of Customer”',
  ]);
  await s.relink(VISITS, visit, 'customer', b);
  assert.deepEqual(await s.linkOf(VISITS, visit, 'handler'), [
    kim,
    'Salesperson of Customer',
  ]);
  await assert.rejects(
    s.create(VISITS, {}, { customer: nobody }),
    /this must be filled in\. Choose it yourself/u,
  );
});

test('while the rule is off, a person who changes the link is told as such, and the rule leaves it alone', async () => {
  const s = await shop();
  const [ida, kim, lee] = [
    await s.person('Ida'),
    await s.person('Kim'),
    await s.person('Lee'),
  ];
  const [a, b] = [await s.customer(ida), await s.customer(kim)];
  const contract = await s.create(CONTRACTS, {}, { customer: a });
  const off = {
    kind: 'declareStartingValue',
    entity: salesRule.entity,
    fieldId: SALESPERSON,
    remove: 'yes',
  };
  await s.ship([...STEPS, off]);
  await s.relink(CONTRACTS, contract, 'salesperson', lee);
  assert.deepEqual(await s.linkOf(CONTRACTS, contract, 'salesperson'), [
    lee,
    'Chosen by a person',
  ]);
  await s.ship([...STEPS, off, salesRule]);
  await s.relink(CONTRACTS, contract, 'customer', b);
  assert.equal((await s.linkOf(CONTRACTS, contract, 'salesperson'))[0], lee);
});

test('an old record gets nothing at an unrelated edit, an emptied one stays empty; an amount is looked up as before', async () => {
  const s = await shop();
  const bare = await s.site();
  const contract = await s.create(CONTRACTS, {}, { site: bare });
  await s.edit(SITES, bare, SITE_VALUES);
  await s.edit(CONTRACTS, contract, { name: 'Edited' });
  const at = async (id: string, local: string) =>
    (await s.read(CONTRACTS, id)).values[field(`${CONTRACTS}_${local}`)] ??
    null;
  assert.equal(await at(contract, 'access_note'), null);
  assert.equal(await at(contract, 'terms'), null);
  assert.equal(Number(await at(contract, 'day_price')), 85);
  const full = await s.create(CONTRACTS, {}, { site: bare });
  await s.edit(CONTRACTS, full, { terms: null, day_price: null });
  for (const note of ['Once', 'Twice']) {
    await s.edit(CONTRACTS, full, { name: note });
    assert.equal(await at(full, 'terms'), null);
    assert.equal(await at(full, 'terms_comes_from'), 'Left empty by a person');
  }
  assert.equal(Number(await at(full, 'day_price')), 85);
  // Typed over, and then another site: it stays.
  await s.edit(CONTRACTS, full, { access_note: 'Mine' });
  await s.relink(CONTRACTS, full, 'site', await s.site(SITE_VALUES));
  assert.equal(await at(full, 'access_note'), 'Mine');
  assert.equal(await at(full, 'terms'), null);
});

test('a changed customer changes the depot, and the depot its delivery charge, in one save', async () => {
  const s = await shop();
  const depot = (name: string, charge: string) =>
    s.create(DEPOTS, { name, phone: `${name} 555`, delivery_charge: charge });
  const [north, south] = [
    await depot('North', '85'),
    await depot('South', '60'),
  ];
  let at = 0;
  const customer = (of: string) =>
    s.create(
      'party',
      { number: `L-D${String((at += 1))}`, name: 'Delivered' },
      { custom_party_depot: of },
    );
  const [a, b] = [await customer(north), await customer(south)];
  const charge = async (id: string) => {
    const { values } = await s.read(CONTRACTS, id);
    return [
      Number(values[field(`${CONTRACTS}_delivery_charge`)]),
      values[field(`${CONTRACTS}_delivery_charge_comes_from`)],
    ];
  };
  const contract = await s.create(CONTRACTS, {}, { customer: a });
  assert.deepEqual(await charge(contract), [85, 'Delivery charge of Depot']);
  await s.relink(CONTRACTS, contract, 'customer', b);
  assert.equal((await s.linkOf(CONTRACTS, contract, 'depot'))[0], south);
  assert.deepEqual(await charge(contract), [60, 'Delivery charge of Depot']);
  // A typed charge stays while the depot follows.
  const typed = await s.create(
    CONTRACTS,
    { delivery_charge: '70' },
    { customer: a },
  );
  await s.relink(CONTRACTS, typed, 'customer', b);
  assert.equal((await s.linkOf(CONTRACTS, typed, 'depot'))[0], south);
  assert.equal((await charge(typed))[0], 70);
  // Where there is none: the set amount.
  await s.relink(CONTRACTS, contract, 'customer', null);
  assert.deepEqual(await charge(contract), [95, 'Set amount']);
});

test('an own field of a built-in type starts too', async () => {
  const s = await shop();
  const depot = await s.create(DEPOTS, { phone: '555 0100' });
  const id = await s.create(
    'party',
    { number: 'L-NIGHT', name: 'Night' },
    { custom_party_depot: depot },
  );
  const { values } = await s.read('party', id);
  assert.equal(values[field('custom_party_phone_at_night')], '555 0100');
});

test('what is only suggested is filled in by nobody, and says so', async () => {
  const s = await shop();
  const [ida, kim] = [await s.person('Ida'), await s.person('Kim')];
  const sold = await s.customer(ida);
  // The form asks what to suggest; what is no ID suggests nothing.
  const suggested = (customer: string) =>
    s.w.run(s.w.ana.actor, (view) =>
      s.w.world.runtime.operationGateway.suggestLinks(
        view,
        `northstar.app:operation.${CONTRACTS}_create`,
        { [relation(`${CONTRACTS}_customer`)]: customer },
        COMPANY,
      ),
    );
  assert.deepEqual(
    (await suggested(sold)).map(({ recordId }) => recordId),
    [ida],
  );
  assert.deepEqual(await suggested("' OR 1=1"), []);
  const bare = await s.create(CONTRACTS, {}, { customer: sold });
  assert.deepEqual(await s.linkOf(CONTRACTS, bare, 'stand_in'), [
    null,
    'Not filled in: a person chooses this on the form',
  ]);
  const chosen = await s.create(
    CONTRACTS,
    {},
    { customer: sold, stand_in: kim },
  );
  await s.relink(CONTRACTS, chosen, 'customer', await s.customer(ida));
  assert.deepEqual(await s.linkOf(CONTRACTS, chosen, 'stand_in'), [
    kim,
    'Chosen by a person',
  ]);
});

// postgres-suite: postgres-618 (estimate 230 s)
/**
 * LINK-START-1 on PostgreSQL: each place is read by the writer's own right.
 * Who may not read one gets nothing filled in, reads that in the same words
 * whether something stands there or not, and never gets what the next place
 * holds. An amount stays as it was: filled in, and shown by its own rights.
 * Two companies, many lines by one press, two people at once.
 *
 * Contracts and jobs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  changeSet,
  CONTRACTS,
  entity,
  field,
  fromSite,
  JOBS,
  leadRule,
  link,
  relation,
  salesRule,
  SITES,
} from '../helpers/link-start-fixture.js';
import { openLinkStartShop } from '../helpers/link-start-shop.js';

const UNITS = `${CONTRACTS}_lines`;
const parent = relation(`${UNITS}_parent`);
const TASKS = `${JOBS}_lines`;
/** The reads of linked records; serving pools keep the query they find when a
 * connection is made, so it is counted from before the first one. */
const reads: string[] = [];
const { query } = pg.Client.prototype;
pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
  const [first] = args as [string | { text?: string }];
  const text = typeof first === 'string' ? first : (first?.text ?? '');
  if (/FOR KEY SHARE/u.test(text)) reads.push(text);
  return Reflect.apply(query, this, args);
} as never;
let shared: ReturnType<typeof openLinkStartShop> | undefined;
const shop = () =>
  (shared ??= openLinkStartShop(
    'link-start-rights',
    [
      changeSet([
        salesRule,
        leadRule,
        ...['access_note', 'terms', 'day_price'].map(fromSite),
        {
          kind: 'addLineTable',
          entity: entity(CONTRACTS),
          label: 'Units',
          fields: [
            { label: 'What', type: 'text' },
            { label: 'Where', type: 'longText' },
            { label: 'Discount', type: 'decimal', scale: 2 },
          ],
        },
        link(JOBS, CONTRACTS, 'Contract'),
        {
          kind: 'addLineTable',
          entity: entity(JOBS),
          label: 'Tasks',
          fields: [
            { label: 'What', type: 'text' },
            { label: 'Where', type: 'longText' },
          ],
        },
      ]),
      {
        kind: 'declareStartingValue',
        entity: entity(TASKS),
        fieldId: field(`${TASKS}_where`),
        from: `${relation(`${TASKS}_parent`)} ${relation(`${JOBS}_site`)} ${field(`${SITES}_directions`)}`,
      },
      {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make job',
        source: entity(CONTRACTS),
        target: {
          kind: 'create',
          entity: entity(JOBS),
          backLink: relation(`${JOBS}_contract`),
          header: [
            { from: field(`${CONTRACTS}_name`), to: field(`${JOBS}_name`) },
            {
              from: relation(`${CONTRACTS}_site`),
              to: relation(`${JOBS}_site`),
            },
          ],
          lines: {
            from: relation(`${UNITS}_parent`),
            to: relation(`${TASKS}_parent`),
            map: [{ from: field(`${UNITS}_what`), to: field(`${TASKS}_what`) }],
          },
          repeat: 'eachPress',
        },
      },
      // From the contract of the line, and from the site of that contract.
      changeSet([
        {
          kind: 'declareStartingValue',
          entity: entity(UNITS),
          fieldId: field(`${UNITS}_what`),
          from: `${parent} ${field(`${CONTRACTS}_access_note`)}`,
        },
        {
          kind: 'declareStartingValue',
          entity: entity(UNITS),
          fieldId: field(`${UNITS}_where`),
          from: `${parent} ${relation(`${CONTRACTS}_site`)} ${field(`${SITES}_directions`)}`,
        },
        {
          kind: 'declareStartingValue',
          entity: entity(UNITS),
          fieldId: field(`${UNITS}_discount`),
          from: `${parent} ${field(`${CONTRACTS}_discount`)}`,
        },
      ]),
    ],
    [['party', 'custom_party_salesperson']],
  ));

test('who may not read a place gets nothing, in the same words, and never the next one', async () => {
  const s = await shop();
  const { ben, tenant, environment, admin } = s.w;
  const [kim, lee] = [await s.person('Kim'), await s.person('Lee')];
  const plain = await s.customer();
  const full = await s.site(
    { access_note: 'Blue gate', day_price: '85' },
    { keyholder: kim, owner: await s.customer(lee) },
  );
  const bare = await s.site({}, { owner: await s.customer(lee) });
  const give = await rolesOf(
    admin,
    { tenantId: tenant, environmentId: environment },
    ben.principal,
  );
  await give({ company: null, without: [`${SITES}_read`] });
  const said: unknown[] = [];
  for (const site of [full, bare]) {
    const job = await s.create(
      JOBS,
      {},
      { customer: plain, site },
      { who: ben },
    );
    const [link, why] = await s.linkOf(JOBS, job, 'lead');
    assert.equal(link, null, 'the next place was taken for one not shown');
    said.push(why);
  }
  assert.deepEqual(said, [
    'Not filled in: “Keyholder of Site” is not shown to you',
    'Not filled in: “Keyholder of Site” is not shown to you',
  ]);
  // The first place is not shown and the next one is: that one is not taken
  // for it, whether the customer has a salesperson or not.
  await give({ company: null, without: ['party_read'] });
  for (const customer of [await s.customer(lee), plain]) {
    const job = await s.create(
      JOBS,
      {},
      { customer, site: full },
      { who: ben },
    );
    assert.deepEqual(
      await s.linkOf(JOBS, job, 'lead'),
      [null, 'Not filled in: “Salesperson of Customer” is not shown to you'],
      'the readable next place was taken for the one not shown',
    );
  }
  await give({ company: null, without: [`${SITES}_read`] });
  // The first place has one: nobody asks for the others.
  const sold = await s.customer(kim);
  const job = await s.create(
    JOBS,
    {},
    { customer: sold, site: full },
    { who: ben },
  );
  assert.equal((await s.linkOf(JOBS, job, 'lead'))[0], kim);
  // A text is not told; an amount is filled in as it always was.
  const contract = await s.create(CONTRACTS, {}, { site: full }, { who: ben });
  const { values } = await s.read(CONTRACTS, contract);
  assert.equal(values[field(`${CONTRACTS}_access_note`)] ?? null, null);
  assert.equal(
    values[field(`${CONTRACTS}_access_note_comes_from`)],
    'Not filled in: “Access note of Site” is not shown to you',
  );
  assert.equal(Number(values[field(`${CONTRACTS}_day_price`)]), 85);
  await give({ company: null });
  const allowed = await s.create(JOBS, {}, { site: full }, { who: ben });
  assert.equal((await s.linkOf(JOBS, allowed, 'lead'))[0], kim);
});

test('a contract of the other company starts from its own site', async () => {
  const s = await shop();
  const { companyB } = s.w;
  const ours = await s.site({ access_note: 'Ours' });
  const theirs = await s.site({ access_note: 'Theirs' }, {}, companyB);
  const contract = await s.create(
    CONTRACTS,
    {},
    { site: theirs },
    { company: companyB },
  );
  assert.equal(
    (await s.read(CONTRACTS, contract, { company: companyB })).values[
      field(`${CONTRACTS}_access_note`)
    ],
    'Theirs',
  );
  await assert.rejects(
    s.create(CONTRACTS, {}, { site: ours }, { company: companyB }),
    (error: Error) => !/Ours/u.test(error.message),
  );
  assert.ok(COMPANY);
});

test('a line starts from its contract, and from the site of its contract', async () => {
  const s = await shop();
  const site = await s.site({ directions: 'Past the mill' });
  const contract = await s.create(
    CONTRACTS,
    { access_note: 'Blue gate', discount: '2.5' },
    { site },
  );
  const line = async (values: Record<string, unknown> = {}) => {
    const recordId = randomUUID();
    const done = await s.invoke(s.w.ana, `${UNITS}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: { [field(`${UNITS}_line_number`)]: '1', ...values },
      relations: { [parent]: contract },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    const got = await s.read(UNITS, recordId);
    return ['what', 'where', 'discount'].map(
      (local) => got.values[field(`${UNITS}_${local}`)] ?? null,
    );
  };
  const [what, where, discount] = await line();
  assert.deepEqual([what, where], ['Blue gate', 'Past the mill']);
  assert.equal(Number(discount), 2.5);
  assert.equal((await line({ [field(`${UNITS}_what`)]: 'Mine' }))[0], 'Mine');
});

test('a button fills in what the page does, and reads each linked record once for all its lines', async () => {
  const s = await shop();
  const kim = await s.person('Kim');
  const site = await s.site(
    { access_note: 'Once', day_price: '85', directions: 'Past the mill' },
    { keyholder: kim },
  );
  reads.length = 0;
  const contract = await s.create(CONTRACTS, {}, { site });
  // The amount reads by itself, as before this packet; the text and the
  // choice share one read.
  assert.ok(reads.length > 0 && reads.length <= 2, String(reads.length));
  const MANY = 30;
  for (let at = 1; at <= MANY; at += 1)
    await s.create(
      UNITS,
      { line_number: String(at), what: `Unit ${String(at)}` },
      { parent: contract },
    );
  const jobs = async () =>
    (await s.w.world.list(`northstar.app:query.${JOBS}_list`)).map(
      ({ recordId }) => recordId,
    );
  const before = await jobs();
  reads.length = 0;
  const done = await s.act(CONTRACTS, 'jobs_generate', contract);
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.ok(reads.length <= 6, `${String(reads.length)} reads`);
  const [job] = (await jobs()).filter((id) => !before.includes(id));
  assert.deepEqual(await s.linkOf(JOBS, job!, 'lead'), [
    kim,
    'Keyholder of Site',
  ]);
  const { rows } = await s.w.admin.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM north_star_module."${s.tableOf(TASKS)}" t
      WHERE to_jsonb(t)::text LIKE '%Past the mill%'
        AND to_jsonb(t)::text LIKE '%' || $1 || '%'`,
    [job],
  );
  assert.equal(rows[0]!.n, MANY);
});

test('a customer gets another salesperson while a contract moves to that customer', async () => {
  const s = await shop();
  const [ida, kim, lee] = [
    await s.person('Ida'),
    await s.person('Kim'),
    await s.person('Lee'),
  ];
  for (let round = 0; round < 4; round += 1) {
    const to = await s.customer(kim);
    const contract = await s.create(
      CONTRACTS,
      {},
      { customer: await s.customer(ida) },
    );
    await Promise.all([
      s.relink(CONTRACTS, contract, 'customer', to),
      s.relink('party', to, 'custom_party_salesperson', lee),
    ]);
    const [link, why] = await s.linkOf(CONTRACTS, contract, 'salesperson');
    assert.ok(link === kim || link === lee, 'neither the old nor the new one');
    assert.equal(why, 'Salesperson of Customer');
  }
});

test('two at once: the salesperson before or the one after, with the words for it', async () => {
  const s = await shop();
  const [ida, kim] = [await s.person('Ida'), await s.person('Kim')];
  for (let round = 0; round < 4; round += 1) {
    const from = await s.site({}, { keyholder: ida });
    const [job] = await Promise.all([
      s.create(JOBS, {}, { site: from }),
      s.edit(SITES, from, { access_note: 'Meanwhile' }),
    ]);
    assert.equal((await s.linkOf(JOBS, job, 'lead'))[0], ida);
  }
  // The person is archived while a contract is being saved: never a contract
  // with somebody archived who was filled in after that.
  const sold = await s.customer(kim);
  const [contract] = await Promise.all([
    s.create(CONTRACTS, {}, { customer: sold }),
    s.archived('custom_people', kim),
  ]);
  const [link, why] = await s.linkOf(CONTRACTS, contract, 'salesperson');
  assert.ok(
    link === kim
      ? why === 'Salesperson of Customer'
      : why ===
          'Not filled in: the record in “Salesperson of Customer” is archived',
    String(why),
  );
});

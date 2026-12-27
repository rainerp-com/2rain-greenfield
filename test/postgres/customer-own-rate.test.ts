// postgres-suite: postgres-504 (estimate 215 s)
/**
 * EXT-FIELDS-1 on PostgreSQL: the case money on a built-in record is wanted
 * for. A customer has their own hourly rate; a job of that customer reads it
 * through its link and bills the clocked hours at it. A customer without one
 * pays the price list. A person who may not read price lists sees neither the
 * rate nor what is worked out from it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  SHARED_LIST_QUERY_VERSION,
  SharedListContractError,
} from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  CUSTOMER_RATE,
  HOURS,
  customerRateRelease,
  LIST_RATE,
  OWN_RATE,
  PRICE_LIST,
  SHEET,
  SHEET_TOTAL,
  SOLD_AT,
  STATEMENT,
  TOTAL_DUE,
} from '../helpers/customer-rate-fixture.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import { CALL } from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { SCOPE, type Person } from '../helpers/time-clock-world.js';

let shared: ReturnType<typeof world> | undefined;
const shop = () => (shared ??= world());

async function world() {
  const s = await timeBillingWorld(
    'customer-own-rate',
    customerRateRelease(),
    undefined,
    false,
  );
  const list = await s.made(PRICE_LIST, {
    name: 'Standard',
    hourly_price: '95',
  });
  const setRate = async (customer: string, rate: string | null) =>
    s.invoke('party_update', {
      recordId: customer,
      expectedRevision: await s.revisionOf('party', customer),
      patch: { [OWN_RATE]: rate },
    });
  let number = 0;
  const customer = async (rate: string | null) => {
    number += 1;
    const id = await s.made('party', {
      number: `R-${String(number)}`,
      name: `Account R${String(number)}`,
    });
    if (rate !== null) await setRate(id, rate);
    return id;
  };
  const job = (name: string, of: string) =>
    s.made(CALL, { name, currency: 'CAD' }, { customer: of, price_list: list });
  const read = (who: Person, queryId: string, args: Record<string, unknown>) =>
    s.w.run(who.actor, (view) =>
      s.w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${NS}:query.${queryId}`,
        arguments: args,
      } as never),
    );
  return { ...s, setRate, customer, job, read };
}

test('a job bills its customer’s own hourly rate, and another customer the price list; a later rate changes no issued bill', async () => {
  const s = await shop();
  const { ben } = s.w;
  const agreed = await s.customer('85');
  const plain = await s.customer(null);
  const free = await s.customer('0');

  const first = await s.job('Job one', agreed);
  await s.clocked(ben, CALL, first, '2025-03-03T16:00:00Z', 180);
  const billed = await s.press(CALL, first);
  assert.deepEqual(
    await s.lines(billed.documentId!),
    [['3 h at CAD 85.00 an hour, 3 Mar 2025', '255.00']],
    'the hours were not billed at the customer’s own rate',
  );
  const issued = await s.issue(billed.documentId!, '255');
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));

  const second = await s.job('Job two', plain);
  await s.clocked(ben, CALL, second, '2025-03-04T16:00:00Z', 180);
  assert.deepEqual(
    await s.lines((await s.press(CALL, second)).documentId!),
    [['3 h at CAD 95.00 an hour, 4 Mar 2025', '285.00']],
    'a customer without a rate did not pay the price list',
  );

  // An agreed 0.00 is a rate, not a missing one.
  const third = await s.job('Job three', free);
  await s.clocked(ben, CALL, third, '2025-03-05T16:00:00Z', 60);
  assert.doesNotMatch(
    JSON.stringify(await s.press(CALL, third).catch(String)),
    /95/u,
  );
  const gratis = await s.read(s.w.ana, `${CALL}_get`, {
    recordId: third,
    [SCOPE(CALL)]: COMPANY,
  });
  assert.equal(
    Number(gratis.records[0]!.values[SOLD_AT]),
    0,
    'an agreed 0.00 was sold at the price list',
  );

  // The rate changes: the issued bill, and its job, stay as they were.
  await s.setRate(agreed, '90');
  assert.match(
    await s.refusedPress(CALL, first),
    /No new time to bill on Job one\./u,
  );
  assert.deepEqual(
    await s.lines(billed.documentId!),
    [['3 h at CAD 85.00 an hour, 3 Mar 2025', '255.00']],
    'a later rate changed an issued bill',
  );
  const later = await s.job('Job four', agreed);
  await s.clocked(ben, CALL, later, '2025-03-06T16:00:00Z', 60);
  assert.deepEqual(await s.lines((await s.press(CALL, later)).documentId!), [
    ['1 h at CAD 90.00 an hour, 6 Mar 2025', '90.00'],
  ]);
});

test('after a new rate, a job nobody saved bills the amount it shows, and a job somebody saved bills the new one', async () => {
  const s = await shop();
  const customer = await s.customer('85');
  const [kept, saved] = [
    await s.job('Job kept', customer),
    await s.job('Job saved', customer),
  ];
  await s.clocked(s.w.ben, CALL, kept, '2025-03-10T16:00:00Z', 60);
  await s.clocked(s.w.ben, CALL, saved, '2025-03-11T16:00:00Z', 60);
  await s.setRate(customer, '90');
  await s.invoke(`${CALL}_update`, {
    recordId: saved,
    expectedRevision: await s.revisionOf(CALL, saved),
    patch: { [`${NS}:field.${CALL}_name`]: 'Job corrected' },
  });
  for (const [recordId, day, rate] of [
    [kept, 10, '85.00'],
    [saved, 11, '90.00'],
  ] as const) {
    const shown = await s.read(s.w.ana, `${CALL}_get`, {
      recordId,
      [SCOPE(CALL)]: COMPANY,
    });
    assert.equal(Number(shown.records[0]!.values[SOLD_AT]), Number(rate));
    assert.deepEqual(
      await s.lines((await s.press(CALL, recordId)).documentId!),
      [[`1 h at CAD ${rate} an hour, ${String(day)} Mar 2025`, rate]],
      'the bill does not take the amount the job shows',
    );
  }
});

test('a person who may not read price lists sees neither the rate nor what is worked out from it, and saving keeps it', async () => {
  const s = await shop();
  const { ana, ben } = s.w;
  const customer = await s.customer('85');
  const recordId = await s.job('Job five', customer);
  const give = await rolesOf(
    s.w.admin,
    { tenantId: s.w.tenant, environmentId: s.w.environment },
    ben.principal,
  );
  const RATES = [OWN_RATE, CUSTOMER_RATE, SOLD_AT];
  // Review round 1, B1: 3 hours on a day sheet, and a statement made of it.
  const TOTALS = [SHEET_TOTAL, TOTAL_DUE];
  const sheet = await s.made(
    SHEET,
    { name: 'Sheet one', dollar: '1' },
    { customer },
  );
  await s.made(HOURS, { line_number: '1', quantity: '3' }, { parent: sheet });
  await s.invoke(`${SHEET}_statements_generate`, {
    recordId: sheet,
    expectedRevision: await s.revisionOf(SHEET, sheet),
  });
  const [made] = await s.w.world.list(`${NS}:query.${STATEMENT}_list`);
  const statement = made!.recordId;
  const seen = async (who: Person) => {
    const answers = [
      await s.read(who, 'party_get', { recordId: customer }),
      await s.read(who, 'party_list', {}),
      await s.read(who, `${CALL}_get`, { recordId, [SCOPE(CALL)]: COMPANY }),
      await s.read(who, `${CALL}_list`, {
        [`${NS}:parameter.${CALL}_list_legal_entity_scope`]: COMPANY,
      }),
      await s.read(who, `${SHEET}_get`, {
        recordId: sheet,
        [SCOPE(SHEET)]: COMPANY,
      }),
      await s.read(who, `${STATEMENT}_get`, {
        recordId: statement,
        [SCOPE(STATEMENT)]: COMPANY,
      }),
    ];
    const records = answers.flatMap((a) => a.records);
    return {
      shown: [
        ...RATES.filter((id) =>
          records.some((r) => Number(r.values[id] ?? 0) === 85),
        ),
        ...TOTALS.filter((id) =>
          records.some((r) => Number(r.values[id] ?? 0) === 255),
        ),
      ],
      withheld: [...RATES, ...TOTALS].filter((id) =>
        records.some((r) => r.withheldFieldIds?.includes(id)),
      ),
      list: records.some((r) => Number(r.values[LIST_RATE] ?? 0) === 95),
      text: JSON.stringify(answers),
    };
  };
  const what = ({
    shown,
    withheld,
    list,
  }: Awaited<ReturnType<typeof seen>>) => ({
    shown,
    withheld,
    list,
  });
  const all = { shown: [...RATES, ...TOTALS], withheld: [], list: true };
  assert.deepEqual(
    what(await seen(ana)),
    all,
    'who may read price lists does not see it',
  );

  for (const without of [
    'price_list_read',
    'price_list_entry_read',
    'price_list_assignment_read',
  ]) {
    await give({ company: null, without: [without] });
    const clerk = await seen(ben);
    assert.deepEqual(
      what(clerk),
      { shown: [], withheld: [...RATES, ...TOTALS], list: true },
      `the rate is shown without ${without}`,
    );
    assert.doesNotMatch(clerk.text, /"(?:85|255)(?:\.0+)?"/u);
  }
  // A write shows it no more than a read, and leaves it as it was.
  const saved = await s.invoke(
    'party_update',
    {
      recordId: customer,
      expectedRevision: await s.revisionOf('party', customer),
      patch: { [`${NS}:field.party_name`]: 'Account renamed' },
    },
    ben,
  );
  assert.ok(
    !(OWN_RATE in saved.readBack!.values),
    'a save shows the rate to who may not see it',
  );
  // Nor does looking for it: the order of the customers would tell it.
  await assert.rejects(
    s.read(ben, 'party_list', {
      includeArchived: false,
      list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: 50,
        relationLabels: [],
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        search: '',
        sort: [{ fieldId: OWN_RATE, direction: 'ascending' }],
      },
    }),
    SharedListContractError,
    'customers can be put in the order of a rate the person may not see',
  );
  // The pages: named as not shown on the customer, not offered on the form.
  const app = await startComposedApplication({
    compiledApplication: customerRateRelease(),
    databaseUrl: s.w.world.databaseUrl,
    port: 0,
    tenantSlug: 'agent-world',
  });
  try {
    // Starting the demo gives its people their first roles again.
    await give({ company: null, without: ['price_list_entry_read'] });
    assert.deepEqual((await seen(ben)).withheld, [...RATES, ...TOTALS]);
    const page = async (role: string, actor: string) =>
      (
        await fetch(
          `${app.baseUrl}/?${new URLSearchParams({
            surface: `${NS}:surface.party_${role}`,
            record: customer,
          })}`,
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
        )
      ).text();
    const figure = /85\.00|value="85[".]/u;
    for (const role of ['detail', 'form']) {
      assert.match(await page(role, ana.actor), figure, role);
      const clerk = await page(role, ben.actor);
      assert.match(clerk, /Account renamed/u, role);
      assert.doesNotMatch(clerk, figure, `the ${role} page shows the rate`);
      assert.match(clerk, /Own hourly rate[^<]*: not shown to you\./u);
    }
  } finally {
    await app.close();
  }
  await give({ company: null });
  assert.deepEqual(
    what(await seen(ben)),
    all,
    'the save lost the rate, or it stays hidden',
  );
});

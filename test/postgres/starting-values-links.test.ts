// postgres-suite: postgres-357 (estimate 170 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: the link of a job is changed; two companies
 * keep mark-ups of their own; and a price made of what an item costs, or of a
 * customer's agreed price, is shown to nobody who may not see those.
 *
 * Jobs, customers and parts are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  BANDS,
  field,
  HOURLY,
  ITEM_PRICE,
  ITEM_STEPS,
  JOBS,
  MATERIALS,
  OWN_PRICE,
  PARTS,
  relation,
  STARTING_RULES,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { typed } from '../helpers/starting-values-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { SCOPE, timeWorld, type Person } from '../helpers/time-clock-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
const SET_CUSTOMER = `${JOBS}_set_customer`;
const FROM = 'Hourly price of Customer';

let shared: ReturnType<typeof open> | undefined;
const shop = () => (shared ??= open());

async function open() {
  const { authored } = composeSteps([
    ...STARTING_SETUP,
    ...STARTING_RULES,
    ...ITEM_STEPS,
  ]);
  authored.package = (
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json
  ).package;
  // Design data no change kind writes yet: the link of a saved job is set.
  const operations = authored.operations as Json[];
  const update = operations.find(
    (o) => o.operationId === `${N}operation.${JOBS}_update`,
  )!;
  operations.push({
    ...update,
    operationId: `${N}operation.${SET_CUSTOMER}`,
    label: 'Set the customer',
    confirmation: 'humanRequired',
    effect: {
      ...(update.effect as Json),
      kind: 'setRelationEffect',
      relationId: relation(`${JOBS}_customer`),
    },
  });
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
  const w = await timeWorld('starting-links', release);
  const invoke = (
    who: Person,
    operation: string,
    input: Json,
    company: string = COMPANY,
  ) =>
    w.run(who.actor, async (view) => {
      const operationId = `${N}operation.${operation}`;
      return w.world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: randomUUID(),
          ...(operation === SET_CUSTOMER
            ? {
                confirmationGrant:
                  w.world.runtime.operationMediation.issueConfirmationGrant(
                    view,
                    operationId,
                    input as never,
                  ),
              }
            : { confirmationGrant: null }),
        },
        w.world.runtime.operationMediation.issueInvocation(view, 'UI', company),
      );
    });
  const create = async (
    type: string,
    values: Json,
    links: Record<string, string> = {},
    company: string = COMPANY,
    who = w.ana,
  ) => {
    const recordId = randomUUID();
    const done = await invoke(
      who,
      `${type}_create`,
      {
        recordId,
        ...(['party', 'item'].includes(type) ? {} : { legalEntityId: company }),
        values: typed(
          Object.fromEntries(
            Object.entries(values).map(([key, value]) => [
              key.includes(':') ? key : field(`${type}_${key}`),
              value,
            ]),
          ),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, id]) => [
            relation(`${type}_${key}`),
            id,
          ]),
        ),
      },
      company,
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return { recordId, readBack: done.readBack! };
  };
  const read = async (
    who: Person,
    type: string,
    id: string,
    company: string = COMPANY,
  ) =>
    (
      await w.run(who.actor, (view) =>
        w.world.runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${N}query.${type}_get`,
          arguments: {
            recordId: id,
            ...(['party', 'item'].includes(type)
              ? {}
              : { [SCOPE(type)]: company }),
          },
        } as never),
      )
    ).records[0]!;
  const shown = async (id: string) => {
    const { values } = await read(w.ana, JOBS, id);
    const at = (suffix: string) => values[`${HOURLY}${suffix}`] ?? null;
    return [
      at('') === null ? null : Number(at('')),
      at('_looked_up') === null ? null : Number(at('_looked_up')),
      at('_comes_from'),
    ];
  };
  const relink = async (id: string, target: string | null) => {
    const { revision } = await read(w.ana, JOBS, id);
    return invoke(w.ana, SET_CUSTOMER, {
      recordId: id,
      expectedRevision: revision,
      target,
    });
  };
  let parties = 0;
  const customer = (price?: string) => {
    parties += 1;
    return create('party', {
      number: `S-${String(parties)}`,
      name: `Account S${String(parties)}`,
      ...(price === undefined ? {} : { [OWN_PRICE]: price }),
    });
  };
  return { w, release, invoke, create, read, shown, relink, customer };
}

test('another customer: a value nobody typed over follows, a typed one stays', async () => {
  const s = await shop();
  const [a, b, none] = [
    (await s.customer('85.00')).recordId,
    (await s.customer('60.00')).recordId,
    (await s.customer()).recordId,
  ];
  const job = async (values: Json, of?: string) =>
    (
      await s.create(
        JOBS,
        { name: 'Job', hours: '2', ...values },
        of ? { customer: of } : {},
      )
    ).recordId;
  const looked = await job({}, a);
  const done = await s.relink(looked, b);
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.equal(
    Number(done.readBack!.values[HOURLY]),
    60,
    'the answer of the press is not the record as saved',
  );
  assert.deepEqual(await s.shown(looked), [60, 60, FROM]);
  // What is worked out from it follows in the same press.
  const { values } = await s.read(s.w.ana, JOBS, looked);
  assert.equal(Number(values[field(`${JOBS}_labour`)]), 120);
  await s.relink(looked, none);
  assert.deepEqual(await s.shown(looked), [95, 95, 'Set amount']);
  await s.relink(looked, null);
  assert.deepEqual(await s.shown(looked), [95, 95, 'Set amount']);

  const over = await job({ hourly_price: '80.00' }, a);
  await s.relink(over, b);
  assert.deepEqual(await s.shown(over), [80, 60, `Typed over: ${FROM}`]);
  assert.equal(
    Number((await s.read(s.w.ana, JOBS, over)).values[field(`${JOBS}_labour`)]),
    160,
  );
});

test('two people at once on one job: the price is the one of its customer', async () => {
  const s = await shop();
  const [a, b] = [
    (await s.customer('85')).recordId,
    (await s.customer('60')).recordId,
  ];
  for (let round = 0; round < 4; round += 1) {
    const { recordId } = await s.create(
      JOBS,
      { name: 'Race' },
      { customer: a },
    );
    const { revision } = await s.read(s.w.ana, JOBS, recordId);
    await Promise.allSettled([
      s.relink(recordId, b),
      s.invoke(s.w.ben, `${JOBS}_update`, {
        recordId,
        expectedRevision: revision,
        patch: { [field(`${JOBS}_note`)]: 'Meanwhile' },
      }),
    ]);
    const [value, kept] = await s.shown(recordId);
    assert.equal(value, kept);
    assert.ok(value === 60 || value === 85);
  }
});

test('the mark-ups of one company never price a part of another', async () => {
  const s = await shop();
  const { companyB } = s.w;
  await s.create(BANDS, { name: 'Ours', percent: '60' });
  await s.create(BANDS, { name: 'Theirs', percent: '10' }, {}, companyB);
  const priced = async (company: string) => {
    const [job, material] = [
      await s.create(JOBS, { name: 'Job' }, {}, company),
      await s.create(MATERIALS, { name: 'Seal', cost: '20.00' }, {}, company),
    ];
    const part = await s.create(
      PARTS,
      { line_number: '1', task: 'Fit', quantity: '1' },
      { parent: job.recordId, material: material.recordId },
      company,
    );
    return Number(
      (await s.read(s.w.ana, PARTS, part.recordId, company)).values[
        field(`${PARTS}_selling_price`)
      ],
    );
  };
  assert.equal(await priced(COMPANY), 32);
  assert.equal(await priced(companyB), 22);
  // Nor does a material of the other company answer.
  const mine = await s.create(JOBS, { name: 'Job' });
  const theirs = await s.create(
    MATERIALS,
    { name: 'Seal', cost: '20.00' },
    {},
    companyB,
  );
  await assert.rejects(
    s.create(
      PARTS,
      { line_number: '1', task: 'Fit', quantity: '1' },
      { parent: mine.recordId, material: theirs.recordId },
    ),
    (error: Error) => !/20|32|22/u.test(error.message),
  );
});

test('a price made of a cost, or of an agreed price, is shown to nobody who may not see those', async () => {
  const s = await shop();
  const { ana, ben } = s.w;
  const [customer, item] = [
    (await s.customer('85.00')).recordId,
    (
      await s.create('item', {
        sku: 'BRG-7',
        name: 'Bearing 7',
        standard_cost_cad: '20.00',
        base_unit: 'EA',
        description: 'Test bearing',
      })
    ).recordId,
  ];
  const job = await s.create(JOBS, { name: 'Job', hours: '2' }, { customer });
  const part = await s.create(
    PARTS,
    { line_number: '1', task: 'Fit', quantity: '1' },
    { parent: job.recordId, item },
  );
  const seen = async (who: Person) => {
    const [j, p] = [
      await s.read(who, JOBS, job.recordId),
      await s.read(who, PARTS, part.recordId),
    ];
    const number = (value: unknown) =>
      value === undefined || value === null ? null : Number(value);
    return {
      price: number(p.values[ITEM_PRICE]),
      total: number(j.values[field(`${JOBS}_items_total`)]),
      hourly: number(j.values[HOURLY]),
      labour: number(j.values[field(`${JOBS}_labour`)]),
      text: JSON.stringify([j, p]),
      withheld: [...(j.withheldFieldIds ?? []), ...(p.withheldFieldIds ?? [])],
    };
  };
  const all = await seen(ana);
  assert.deepEqual(
    [all.price, all.total, all.hourly, all.labour],
    [32, 32, 85, 170],
  );
  const give = await rolesOf(
    s.w.admin,
    { tenantId: s.w.tenant, environmentId: s.w.environment },
    ben.principal,
  );
  await give({ company: null, without: ['vendor_bill_read'] });
  const noCost = await seen(ben);
  assert.deepEqual(
    [noCost.price, noCost.total, noCost.hourly],
    [null, null, 85],
    'the price tells what the item costs',
  );
  assert.doesNotMatch(noCost.text, /plus 60|"32(?:\.0+)?"|20\.00/u);
  for (const id of [
    ITEM_PRICE,
    `${ITEM_PRICE}_looked_up`,
    `${ITEM_PRICE}_comes_from`,
    field(`${JOBS}_items_total`),
  ])
    assert.ok(noCost.withheld.includes(id), `${id} is not named as withheld`);
  // The person still saves: the price is filled in, and not told.
  const own = await s.create(
    PARTS,
    { line_number: '2', task: 'Fit', quantity: '1' },
    { parent: job.recordId, item },
    COMPANY,
    ben,
  );
  assert.ok(!(ITEM_PRICE in own.readBack.values));
  assert.doesNotMatch(JSON.stringify(own.readBack), /plus 60|"32/u);
  assert.equal(
    Number((await s.read(ana, PARTS, own.recordId)).values[ITEM_PRICE]),
    32,
  );

  // The pages, with the history of what was written, say no more.
  const app = await startComposedApplication({
    compiledApplication: s.release,
    databaseUrl: s.w.world.databaseUrl,
    port: 0,
    tenantSlug: 'agent-world',
  });
  try {
    // Starting the demo gives its people their first roles again.
    await give({ company: null, without: ['vendor_bill_read'] });
    const page = async (type: string, id: string, actor: string) =>
      (
        await fetch(
          `${app.baseUrl}/?${new URLSearchParams({
            surface: `${N}surface.${type}_detail`,
            record: id,
            [SCOPE(type)]: COMPANY,
          })}`,
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
        )
      ).text();
    const tells = /32\.00|plus 60|(?<!\d)20\.00/u;
    for (const [type, id] of [
      [PARTS, part.recordId],
      [JOBS, job.recordId],
    ] as const) {
      assert.match(await page(type, id, ana.actor), tells, type);
      assert.doesNotMatch(await page(type, id, ben.actor), tells, type);
    }
  } finally {
    await app.close();
  }

  await give({ company: null, without: ['price_list_read'] });
  const noPrice = await seen(ben);
  assert.deepEqual(
    [noPrice.hourly, noPrice.labour, noPrice.price],
    [null, null, 32],
    'the job tells the price agreed with its customer',
  );
  assert.doesNotMatch(noPrice.text, /"(?:85|170)(?:\.0+)?"/u);
  await give({ company: null });
  assert.equal((await seen(ben)).price, 32);
});

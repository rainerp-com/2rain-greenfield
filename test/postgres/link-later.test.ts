// postgres-suite: postgres-877 (estimate 260 s)
/**
 * LINK-SET-LATER S3 on PostgreSQL: the customer of a saved order is changed on
 * its own page. A person reads before it what changes, old and new, and it is
 * done exactly so or not at all. 12 pieces at the customer's own 8.50 are
 * 102.00; for another customer 9.00 and 108.00; a line typed at 9.75 stays.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { placedButton } from '../helpers/engine-press.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  effects,
  linkLaterPages,
  readIn,
  reasonOf,
  type Preview,
} from '../helpers/link-later-world.js';
import {
  field,
  LINES,
  openLinkLaterShop,
  ORDERS,
  PEOPLE,
  SHOPS,
  UNITS,
  WORK,
} from '../helpers/link-later-shop.js';

test('a link of a saved record goes to another one', async (t) => {
  const s = await openLinkLaterShop('link-later-shop');
  const { prices: p, pages } = s;
  const [ann, bob] = [
    await s.create(PEOPLE, { name: 'Ann' }),
    await s.create(PEOPLE, { name: 'Bob' }),
  ];
  const maple = await s.party(
    'Maple Farm',
    {
      custom_party_delivery_charge: '85',
      custom_party_access_note: 'North gate',
    },
    { custom_party_salesperson: ann },
  );
  const oak = await s.party(
    'Oak Hill',
    {
      custom_party_delivery_charge: '60',
      custom_party_access_note: 'Ring twice',
    },
    { custom_party_salesperson: bob },
  );
  const bolt = await p.item('Bolt', { price_cad: '11' });
  await p.priceList('A', {
    of: bolt,
    prices: [['1', '9']],
    customers: [maple, oak],
  });
  await p.priceList('B', {
    of: bolt,
    priority: '20',
    prices: [['1', '8.5']],
    customers: [maple],
  });
  const order = async () => {
    const id = await p.order(maple, '2026-07-02');
    const line = await p.line(id, bolt, '12');
    const typed = await p.line(id, bolt, '2', { price: '9.75' });
    return { id, line, typed };
  };
  const figures = async (id: string, line: string) => ({
    line: (await p.shown(line)).slice(0, 2),
    delivery: Number(
      (await s.read(ORDERS, id)).values[field(`${ORDERS}_delivery`)],
    ),
    note: (await s.read(LINES, line)).values[field(`${LINES}_gate_note`)],
    customer: await s.names(ORDERS, id, 'customer'),
    salesperson: await s.names(ORDERS, id, 'salesperson'),
  });
  const forMaple = {
    line: ['8.50', '102.00'],
    delivery: 85,
    note: 'North gate',
    customer: maple,
    salesperson: ann,
  };
  const forOak = {
    line: ['9.00', '108.00'],
    delivery: 60,
    note: 'Ring twice',
    customer: oak,
    salesperson: bob,
  };

  await t.test('what was read is what is done, and back again', async () => {
    const { id, line, typed } = await order();
    assert.deepEqual(await figures(id, line), forMaple);
    const before = await s.documents(id);
    const at = pages.ask(ORDERS, 'customer', id, oak);
    const seen = await pages.look(at);
    const told = effects(seen);
    assert.deepEqual(told.Customer, ['Maple Farm (K-1)', 'Oak Hill (K-2)']);
    assert.deepEqual(told.Salesperson, ['Ann', 'Bob']);
    assert.deepEqual((told.Delivery as unknown[]).map(Number), [85, 60]);
    assert.deepEqual(
      Object.entries(told)
        .filter(([name]) =>
          /no\. 1\): (?:Price|Amount)$|^no\. 1: (?:Price|Amount)$/u.test(name),
        )
        .map(([, both]) => (both as unknown[]).map(Number)),
      [
        [102, 108],
        [8.5, 9],
      ].sort(),
      JSON.stringify(told),
    );
    assert.equal((seen as Preview).more, false);
    // Looking wrote nothing at all.
    assert.deepEqual(await figures(id, line), forMaple);
    assert.deepEqual(await s.documents(id), before);

    assert.equal((await pages.yes(at, seen as Preview)).kind, 'changed');
    assert.deepEqual(await figures(id, line), forOak);
    assert.deepEqual((await p.shown(typed)).slice(0, 2), ['9.75', '19.50']);
    assert.deepEqual(await s.documents(id), [
      ...before,
      `${ORDERS}_set_customer`,
    ]);

    const home = pages.ask(ORDERS, 'customer', id, maple);
    assert.equal(reasonOf(await pages.change(home)), 'changed');
    assert.deepEqual(await figures(id, line), forMaple);
    assert.deepEqual((await p.shown(typed)).slice(0, 2), ['9.75', '19.50']);
  });

  await t.test('something moved since: nothing is changed', async () => {
    const { id, line } = await order();
    const at = pages.ask(ORDERS, 'customer', id, oak);
    for (const meanwhile of [
      () => p.edit(line, { quantity: '10' }),
      () => s.edit(ORDERS, id, { name: 'Renamed' }),
    ]) {
      const seen = (await pages.look(at)) as Preview;
      assert.equal(seen.kind, 'preview', JSON.stringify(seen));
      await meanwhile();
      const now = await figures(id, line);
      assert.equal(reasonOf(await pages.yes(at, seen)), 'moved');
      assert.deepEqual(await figures(id, line), now);
    }
  });

  await t.test('pressed twice, at once and again: changed once', async () => {
    const { id, line } = await order();
    const at = pages.ask(ORDERS, 'customer', id, oak);
    const seen = (await pages.look(at)) as Preview;
    const key = randomUUID();
    const both = await Promise.all([
      pages.yes(at, seen, 'manager', key),
      pages.yes(at, seen, 'manager', randomUUID()),
    ]);
    assert.deepEqual(
      both.map(reasonOf).filter((one) => one === 'changed').length,
      1,
      JSON.stringify(both),
    );
    assert.equal(
      reasonOf(await pages.yes(at, seen, 'manager', key)),
      'already',
    );
    assert.deepEqual(await figures(id, line), forOak);
    assert.equal(
      (await s.documents(id)).filter((one) => one.endsWith('_set_customer'))
        .length,
      1,
    );
  });

  await t.test('no other door sets it', async () => {
    const { id } = await order();
    const input = {
      recordId: id,
      expectedRevision: (await s.read(ORDERS, id)).revision,
      target: oak,
    };
    const { operationGateway, operationMediation } = s.w.world.runtime;
    const operationId = `${NS}:operation.${ORDERS}_set_customer`;
    for (const channel of ['UI', 'AGENT', 'IMPORT', 'WORKFLOW'] as const)
      await assert.rejects(
        s.w.run('manager', (view) =>
          operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant: operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input,
              ),
            },
            operationMediation.issueInvocation(view, channel, COMPANY),
          ),
        ),
        channel,
      );
    assert.equal(await s.names(ORDERS, id, 'customer'), maple);
  });

  await t.test('a required link moves and is never emptied', async () => {
    const work = await s.create(WORK, { name: 'Pump' }, { customer: maple });
    const empty = pages.ask(WORK, 'customer', work, null);
    const said = await pages.look(empty);
    assert.equal(reasonOf(said), 'said', JSON.stringify(said));
    assert.match((said as { sentence: string }).sentence, /required/u);
    assert.equal(
      reasonOf(await pages.change(pages.ask(WORK, 'customer', work, oak))),
      'changed',
    );
    assert.equal(await s.names(WORK, work, 'customer'), oak);
    // An optional one may be left empty, and what started from it goes too.
    const { id } = await order();
    assert.equal(
      reasonOf(await pages.change(pages.ask(ORDERS, 'customer', id, null))),
      'changed',
    );
    assert.equal(await s.names(ORDERS, id, 'salesperson'), null);
  });

  await t.test(
    'C3: a paper with typed prices that somebody signed stays his',
    async () => {
      // Nothing in the design bills, prices or sends by this customer; orders
      // of the same company do deal with customers.
      const work = await s.create(WORK, { name: 'Quote' }, { customer: maple });
      const at = pages.ask(WORK, 'customer', work, oak);
      assert.equal(reasonOf(await pages.look(at)), 'preview');
      const client = await s.w.admin.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL session_replication_role = replica');
        await client.query(
          `INSERT INTO platform.signature_obligations(tenant_id,environment_id,company_id,definition_id,entity_id,record_id,
             field_id,version_id,digest,consent_digest,pointer_revision,status,release_id,fence)
           VALUES ($1,$2,$3,$4,$5,$6,$7,gen_random_uuid(),$8,$8,1,'complete',gen_random_uuid(),1)`,
          [
            s.w.tenant,
            s.w.environment,
            COMPANY,
            `${NS}:customer_link.x`,
            `${NS}:entity.${WORK}`,
            work,
            `${NS}:field.x`,
            'a'.repeat(64),
          ],
        );
        await client.query('COMMIT');
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
      assert.equal(
        reasonOf(await pages.look(at)),
        'signed',
        'a signature went along to somebody else',
      );
    },
  );

  await t.test(
    'a unit without a home shop gets one, of its company',
    async () => {
      const unit = await s.create(UNITS, { name: 'P-1' });
      const [ours, theirs] = [
        await s.create(SHOPS, { name: 'North' }),
        await s.create(SHOPS, { name: 'Elsewhere' }, {}, s.w.companyB),
      ];
      const other = await pages.look(
        pages.ask(UNITS, 'home_shop', unit, theirs),
      );
      const none = await pages.look(
        pages.ask(UNITS, 'home_shop', unit, randomUUID()),
      );
      // Its button names no shop of another company, chosen by a forged form
      // or searched for by its name.
      const offered = async (search: string) => {
        const form = await s.w.run('manager', (view) =>
          s.w.world.runtime.stepButtons.read(
            view,
            {
              surfaceId: `${NS}:surface.${UNITS}_detail`,
              actionId: placedButton('changeLink', UNITS, 'detail'),
              company: COMPANY,
              recordId: unit,
              rowId: null,
            },
            {
              answers: {
                link: `${NS}:relation.${UNITS}_home_shop`,
                to: theirs,
              },
              search: { to: search },
            },
            true,
          ),
        );
        assert.ok(form?.kind === 'ask', JSON.stringify(form));
        const to = form.asks.find(({ id }) => id === 'to');
        return to?.type === 'record'
          ? to.choices?.map(({ label }) => label)
          : [];
      };
      assert.deepEqual(
        [await offered(''), await offered('Elsewhere')],
        [['North'], []],
        'a record of another company was offered',
      );
      // The same words for one of another company and one that is not there.
      assert.equal(
        (other as { sentence: string }).sentence,
        (none as { sentence: string }).sentence,
      );
      assert.equal(
        reasonOf(await pages.change(pages.ask(UNITS, 'home_shop', unit, ours))),
        'changed',
      );
      assert.equal(await s.names(UNITS, unit, 'home_shop'), ours);
      // Opened as a record of the other company it is not found.
      assert.equal(
        reasonOf(
          await pages.look(
            pages.ask(UNITS, 'home_shop', unit, theirs, s.w.companyB),
          ),
        ),
        'notFound',
      );
    },
  );

  await t.test(
    'an archived customer is refused like an unknown one',
    async () => {
      const { id } = await order();
      const gone = await s.party('Gone');
      await s.archive('party', gone);
      const said = await pages.look(pages.ask(ORDERS, 'customer', id, gone));
      assert.equal(
        (said as { sentence: string }).sentence,
        "That record isn't available for this link.",
      );
    },
  );

  await t.test('the history names who, when, old and new', async () => {
    const { id } = await order();
    await pages.change(pages.ask(ORDERS, 'customer', id, oak));
    const list = await s.w.run('manager', (view) =>
      s.w.world.runtime.recordChanges(view as never, COMPANY, {
        entityId: `${NS}:entity.${ORDERS}`,
        recordId: id,
      }),
    );
    assert.ok(list && list !== 'withheld');
    const row = list.changes.find(
      ({ what }) => what.kind === 'value' && what.label === 'Customer',
    )!;
    assert.deepEqual(row.who, { kind: 'person', name: 'Ana Ruiz' });
    assert.ok(Date.parse(row.at) > Date.now() - 600_000);
    assert.deepEqual(
      row.what.kind === 'value' && [row.what.from, row.what.to],
      [{ text: 'Maple Farm (K-1)' }, { text: 'Oak Hill (K-2)' }],
    );
  });

  await t.test(
    'BATCH-278: a server without files changes the customer as well',
    async () => {
      const { id, line } = await order();
      const { world } = s.w;
      const runtime = await createComposedApplicationRuntime({
        compiledApplication: world.compiledApplication,
        databaseUrl: world.databaseUrl,
        tenantSlug: 'agent-world',
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        assert.equal(runtime.documents, null, 'this server has no files');
        const there = linkLaterPages({
          run: (actor, body) =>
            runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              body,
            ),
          gateway: runtime.linkChanges,
        });
        const at = there.ask(ORDERS, 'customer', id, oak);
        const seen = await there.look(at);
        assert.equal(seen.kind, 'preview', JSON.stringify(seen));
        assert.equal(reasonOf(await there.yes(at, seen as Preview)), 'changed');
      } finally {
        await runtime.close();
      }
      assert.deepEqual(await figures(id, line), forOak);
    },
  );

  await t.test('rights: who may not, and what is not told', async () => {
    const { id, line } = await order();
    const at = pages.ask(ORDERS, 'customer', id, oak);
    const give = await rolesOf(
      s.w.admin,
      { tenantId: s.w.tenant, environmentId: s.w.environment },
      s.w.ben.principal,
    );
    await give({ company: null, without: [`${ORDERS}_update`] });
    assert.equal(reasonOf(await pages.look(at, 'buyer')), 'notAllowed');
    await give({ company: null, without: [`${ORDERS}_read`] });
    assert.equal(reasonOf(await pages.look(at, 'buyer')), 'notFound');
    // Who may not read customers cannot name one, nor learn whether it is there.
    await give({ company: null, without: ['party_read'] });
    const unseen = await pages.look(at, 'buyer');
    assert.equal(
      (unseen as { sentence?: string }).sentence,
      "That record isn't available for this link.",
      JSON.stringify(unseen),
    );
    // Who may not read lines is told that more changes, and not what.
    await give({ company: null, without: [`${LINES}_read`] });
    const partly = await pages.look(at, 'buyer');
    assert.equal(partly.kind, 'preview', JSON.stringify(partly));
    assert.equal((partly as Preview).more, true);
    assert.doesNotMatch(readIn(partly), /108|8\.5|102/u);
    assert.equal(
      reasonOf(await pages.yes(at, partly as Preview, 'buyer')),
      'changed',
    );
    assert.deepEqual((await figures(id, line)).line, forOak.line);
  });
});

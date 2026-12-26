// postgres-suite: postgres-677 (estimate 260 s)
/**
 * LINK-SET-LATER S3: what goes with another customer. His credit limit is
 * asked once, with his own prices; a salesperson who is only suggested goes
 * with the yes or stays; and nobody learns from the page whether something
 * they may not see changes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  ROUND_STEPS,
  LINES,
  openLinkLaterShop,
  ORDERS,
  PEOPLE,
  SHOPS,
  UNITS,
} from '../helpers/link-later-shop.js';
import {
  effects,
  reasonOf,
  type Preview,
} from '../helpers/link-later-world.js';

test('what goes with another customer', async (t) => {
  const s = await openLinkLaterShop('link-later-follows', ROUND_STEPS);
  const { prices: p, pages } = s;
  const [ann, bob] = [
    await s.create(PEOPLE, { name: 'Ann' }),
    await s.create(PEOPLE, { name: 'Bob' }),
  ];
  const cad = `${NS}:option.party_default_currency_cad`;
  const maple = await s.party(
    'Maple Farm',
    { credit_limit: '105', default_currency: cad },
    { custom_party_salesperson: ann },
  );
  const oak = await s.party(
    'Oak Hill',
    { credit_limit: '1000', default_currency: cad },
    { custom_party_salesperson: bob },
  );
  /** Pays what Maple Farm pays, and has nobody of its own. */
  const elm = await s.party('Elm Yard');
  /** Pays what Oak Hill pays, and may owe 105.00. */
  const pine = await s.party('Pine Lodge', {
    credit_limit: '105',
    default_currency: cad,
  });
  const bolt = await p.item('Bolt', { price_cad: '11' });
  await p.priceList('A', {
    of: bolt,
    prices: [['1', '9']],
    customers: [maple, oak, elm, pine],
  });
  await p.priceList('B', {
    of: bolt,
    priority: '20',
    prices: [['1', '8.5']],
    customers: [maple, elm],
  });
  const order = async (customer: string, salesperson: string) => {
    const id = await s.create(
      ORDERS,
      { name: 'Order', currency: 'CAD', order_date: '2026-07-02' },
      { customer, salesperson },
    );
    return { id, line: await p.line(id, bolt, '12') };
  };
  const open = async (id: string) => {
    const done = await s.press(`${ORDERS}_action_open`, {
      recordId: id,
      expectedRevision: (await s.read(ORDERS, id)).revision,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const amount = async (line: string) => (await p.shown(line))[1];

  await t.test('the limit is asked once, with the new prices', async () => {
    const { id, line } = await order(oak, bob);
    assert.equal(await amount(line), '108.00');
    await open(id);
    // 108.00 of before would be above 105.00; his own 102.00 is not.
    assert.equal(
      reasonOf(await pages.change(pages.ask(ORDERS, 'customer', id, maple))),
      'changed',
    );
    assert.equal(await amount(line), '102.00');
    // Nor does an order get past a limit at the prices of the one before:
    // 108.00 is above 105.00, though the 102.00 it comes to now is not.
    const past = await pages.look(pages.ask(ORDERS, 'customer', id, pine));
    assert.equal(reasonOf(past), 'said', 'it went at the old prices');
    assert.equal(await amount(line), '102.00');
    // A second one of 102.00 is above it, and stays where it is.
    const second = await order(oak, bob);
    await open(second.id);
    const said = await pages.look(
      pages.ask(ORDERS, 'customer', second.id, maple),
    );
    assert.equal(reasonOf(said), 'said', JSON.stringify(said));
    assert.match((said as { sentence: string }).sentence, /limit/u);
    assert.equal(await s.names(ORDERS, second.id, 'customer'), oak);
  });

  await t.test('a suggested salesperson goes with the yes', async () => {
    const { id, line } = await order(maple, ann);
    const before = await s.documents(id);
    const at = pages.ask(ORDERS, 'customer', id, oak);
    const seen = (await pages.look(at)) as Preview;
    assert.deepEqual(effects(seen).Salesperson, ['Ann', 'Bob']);
    assert.deepEqual(
      seen.suggested.map(({ from, to, taken }) => [
        from?.label,
        to.label,
        taken,
      ]),
      [['Ann', 'Bob', true]],
    );
    assert.equal(reasonOf(await pages.yes(at, seen)), 'changed');
    assert.equal(await s.names(ORDERS, id, 'salesperson'), bob);
    assert.equal(await amount(line), '108.00');
    // Each by its own operation, in the history of the record.
    assert.deepEqual(await s.documents(id), [
      ...before,
      `${ORDERS}_set_customer`,
      `${ORDERS}_set_salesperson`,
    ]);
  });

  await t.test('or stays, when the person leaves it', async () => {
    const { id } = await order(maple, ann);
    const at = {
      ...pages.ask(ORDERS, 'customer', id, oak),
      leave: true as const,
    };
    const seen = (await pages.look(at)) as Preview;
    assert.equal(effects(seen).Salesperson, undefined);
    assert.equal(seen.suggested[0]!.taken, false);
    assert.equal(reasonOf(await pages.yes(at, seen)), 'changed');
    assert.equal(await s.names(ORDERS, id, 'salesperson'), ann);
    // The yes to one is no yes to the other.
    const other = await order(maple, ann);
    const plain = pages.ask(ORDERS, 'customer', other.id, oak);
    const both = (await pages.look(plain)) as Preview;
    assert.equal(
      reasonOf(
        await pages.yes(plain, {
          ...both,
          confirmation: { ...both.confirmation, takes: [] },
        }),
      ),
      'moved',
    );
    assert.equal(await s.names(ORDERS, other.id, 'customer'), maple);
  });

  await t.test('B6: hidden, whether it changes or not', async () => {
    const give = await rolesOf(
      s.w.admin,
      { tenantId: s.w.tenant, environmentId: s.w.environment },
      s.w.ben.principal,
    );
    await give({ company: null, without: [`${LINES}_read`] });
    const { id } = await order(maple, ann);
    const told = async (to: string) => {
      const seen = (await pages.look(
        { ...pages.ask(ORDERS, 'customer', id, to), leave: true },
        'buyer',
      )) as Preview;
      assert.equal(seen.kind, 'preview', JSON.stringify(seen));
      const { confirmation, ...all } = seen;
      // Whom each has as a salesperson this person may read.
      const rest = { ...all, suggested: null };
      assert.doesNotMatch(JSON.stringify(rest), /108|102|8\.5/u);
      return {
        digest: confirmation.digest,
        page: JSON.stringify(rest)
          .replaceAll(to, 'ID')
          .replaceAll(/(?:Oak Hill|Elm Yard) \(K-\d\)/gu, 'NAME'),
      };
    };
    // Another price for Oak Hill, the same one for Elm Yard.
    const [other, same] = [await told(oak), await told(elm)];
    assert.match(other.page, /"more":true/u);
    assert.equal(other.page, same.page, 'the page tells that a price differs');
    // Nor can two looks at the same be told to be the same.
    assert.notEqual((await told(elm)).digest, same.digest);
  });

  await t.test('a record that follows goes along, and is told', async () => {
    const [north, south] = [
      await s.create(SHOPS, { name: 'North', round_on: '2026-08-03' }),
      await s.create(SHOPS, { name: 'South', round_on: '2026-08-10' }),
    ];
    const unit = await s.create(UNITS, { name: 'P-7' });
    const checks = async () =>
      (
        await s.w.admin.query<{ on: string }>(
          `SELECT c.on::text AS on FROM (
             SELECT to_jsonb(r)->>k AS on FROM north_star_module."${await tableOf('custom_check')}" r
              CROSS JOIN LATERAL (SELECT key FROM jsonb_each_text(to_jsonb(r)) WHERE value ~ '^2026-08-') x(k)
              WHERE r.archived_at IS NULL) c ORDER BY 1`,
        )
      ).rows.map((row) => row.on);
    const tableOf = async (local: string) =>
      (
        await s.w.admin.query<{ name: string }>(
          `SELECT DISTINCT e->>'physicalTableName' AS name FROM platform.active_release_pointers p,
             jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
            WHERE e->>'entityId'=$1`,
          [`${NS}:entity.${local}`],
        )
      ).rows[0]!.name;
    assert.deepEqual(await checks(), []);
    for (const [shop, day] of [
      [north, '2026-08-03'],
      [south, '2026-08-10'],
    ] as const) {
      const at = pages.ask(UNITS, 'home_shop', unit, shop);
      const seen = await pages.look(at);
      assert.ok(seen.kind === 'preview', JSON.stringify(seen));
      assert.match(seen.followers.join(' '), /Check/u);
      assert.equal(reasonOf(await pages.yes(at, seen)), 'changed');
      assert.deepEqual(await checks(), [day]);
    }
  });

  await t.test('looked at ten times, nothing is written', async () => {
    const { id } = await order(maple, ann);
    const written = async () =>
      (
        await s.w.admin.query<Record<string, string>>(
          `SELECT (SELECT count(*) FROM platform.trust_action_invocations)::text AS invocations,
                  (SELECT count(*) FROM platform.trust_business_change_documents)::text AS documents,
                  (SELECT count(*) FROM platform.trust_outbox)::text AS outbox`,
        )
      ).rows[0]!;
    const revision = (await s.read(ORDERS, id)).revision;
    const before = await written();
    for (let look = 0; look < 10; look++)
      assert.equal(
        (await pages.look(pages.ask(ORDERS, 'customer', id, oak))).kind,
        'preview',
      );
    assert.deepEqual(await written(), before);
    assert.equal((await s.read(ORDERS, id)).revision, revision);
  });
});

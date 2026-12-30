// postgres-suite: postgres-813 (estimate 240 s)
/**
 * DEMAND-1 on PostgreSQL, what if: 10 a week are expected in earnest and 40 in a
 * plan, "We win the fair". A week to arrive, so two weeks count: 20 now, 80 with
 * the plan, at the 2.00 the supplier asks 40.00 and 160.00; 3.00 was paid last.
 * It changes nothing until a person takes it over by one yes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { WHAT_IF_SOURCE } from '../../packages/canonical-model/src/buying-needs-source.js';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { COMPANY } from '../agent/agent-world.js';
import { SUPPLIER_PRICED } from '../helpers/buying-orders.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import {
  DREAM,
  DREAMS,
  oneFieldHidden,
  OUTLOOK,
  OUTLOOK_THING,
  outlook,
  withDreams,
} from '../helpers/expected.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { SUPPLIER_PRICES } from '../helpers/line-prices-fixture.js';
import { LIST, SALE } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { onlyRole } from '../helpers/only-role.js';
import {
  changed,
  companyDay,
  entity,
  field,
  ns,
  ORDER,
  relation,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { pageText } from '../helpers/visible-text.js';

/** A role the shipped design has, from which a field may be kept. */
const DRIVER = 'mechanic-driver';

test(
  'DEMAND-1: a plan beside the real one, and a plan that comes true',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need-what-if',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          changed(withDreams(), SUPPLIER_PRICED),
          undefined,
          'expected-need-what-if',
          connection,
          pool,
        );
        try {
          const plan = buyingPages(w, pool, 'plan');
          const order = buyingPages(w, pool);
          const dreams = buyingPages(w, pool, 'dreams');
          const week = (n: number) =>
            timeAfter(timeOf(companyDay(0), 'week'), 'week', n - 1);
          const vase = await w.item('VASE', {
            lead_time_days: '7',
            preferred_supplier_id: w.supplier,
          });
          // What it was last bought at.
          const old = await w.order('Last year', [
            { item: vase, quantity: '1', rate: '3' },
          ]);
          await w.move(ORDER, old.recordId, 'close');
          await w.world.create(
            SUPPLIER_PRICES,
            { name: 'Asked', currency: 'CAD', price: '2', from_quantity: '1' },
            { item: vase, supplier: w.supplier },
          );
          const expects = (maybe: string, dream?: string, what = vase) =>
            w.world.create(
              OUTLOOK,
              {
                name: `${maybe} a week`,
                from: week(1),
                up_to: week(8),
                maybe,
                because: dream ? 'the fair' : 'as ever',
              },
              { what, ...(dream && { dream }) },
            );
          await expects('10');
          const fair = await w.world.create(
            DREAMS,
            { name: 'We win the fair' },
            {},
          );
          await expects('40', fair.recordId);
          const list = async (
            surface: string,
            over: string = ORDER,
            company: string = COMPANY,
            { actor = 'manager', search = '', status = 200 } = {},
          ) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${ns}surface.${surface}`);
            url.searchParams.set(
              `${ns}parameter.${over}_list_legal_entity_scope`,
              company,
            );
            if (search) url.searchParams.set('q', search);
            const response = await fetch(url, {
              headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            const html = await response.text();
            assert.equal(response.status, status, pageText(html).slice(-700));
            return pageText(/<main[\s\S]*<\/main>/u.exec(html)![0]);
          };
          const missing = async () =>
            plan.row(await plan.open(), 'VASE').Missing;
          const numbers = w.table(entity(OUTLOOK));
          const kept = async () =>
            (
              await pool.query<{ likely: string; why: string }>(
                `SELECT trim_scale(${numbers.column(outlook('maybe'))})::text AS likely,
                        ${numbers.column(outlook('because'))} AS why
                   FROM ${numbers.name} WHERE archived_at IS NULL ORDER BY 1, 2`,
              )
            ).rows.map(({ likely, why }) => `${likely} ${why}`);

          // Another person, who may do all that the manager may, in one role.
          const [manager, buyer] = await Promise.all(
            ['manager', 'buyer'].map((actor) =>
              w.runtime.entry.run(
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
                async ({ tenantId, environmentId, principalId }) => ({
                  tenantId,
                  environmentId,
                  principalId,
                }),
              ),
            ),
          );
          const alone = (without?: string) =>
            onlyRole(pool, buyer!, manager!, DRIVER, without);
          await t.test('both side by side, and nothing changes', async () => {
            const text = await list('custom_what_if_list');
            assert.match(
              text,
              /We win the fair VASE · Sample VASE Buy 20 EA .{0,40}40\.00 CAD 80 EA .{0,40}160\.00 CAD 60 EA 120\.00 CAD/u,
              text.slice(-900),
            );
            // It orders nothing, not even by a button.
            assert.doesNotMatch(text, /Order ticked|Make the drafts/u);
            assert.equal(await missing(), '20 EA');
            assert.equal(
              order.row(await order.open(), 'VASE')['To order'],
              '20 EA',
            );
          });

          await t.test(
            'without one list, each in turn, no other figure',
            async () => {
              await oneListAway({
                admin: pool,
                gateway: w.runtime.queryGateway,
                run: (work) =>
                  w.runtime.entry.run(w.manager, (view) => work(view as never)),
                company: COMPANY,
              });
            },
          );

          await t.test(
            'who may not see what the supplier asks is told no cost',
            async () => {
              const asked = async () => order.ask(await order.open(), [vase]);
              assert.match((await asked()).text, /Price of this supplier/u);
              // The price itself, and what it is found by.
              for (const hidden of ['price', 'from_quantity', 'currency'])
                await oneFieldHidden(
                  w.runtime.queryGateway,
                  field(`${SUPPLIER_PRICES}_${hidden}`),
                  async () => {
                    const text = await list('custom_what_if_list');
                    assert.match(
                      text,
                      /VASE · Sample VASE Buy 20 EA .{0,40}80 EA .{0,40}60 EA/u,
                      text.slice(-900),
                    );
                    // Nor the 3.00 paid last in its place.
                    assert.doesNotMatch(
                      text,
                      /[1-9]\d*\.\d\d|CAD/u,
                      `a cost is told to who may not see ${hidden}`,
                    );
                    // The button starts with what was paid, and says so.
                    const page = await asked();
                    assert.equal(page.status, 200, page.text.slice(-600));
                    assert.doesNotMatch(
                      page.text,
                      /Price of this supplier/u,
                      `the button tells who may not see ${hidden}`,
                    );
                    assert.equal(page.fields[`price_${vase}`], '3');
                    assert.match(page.text, /Last CAD 3\.00/u);
                  },
                );
            },
          );

          await t.test(
            'a role that a price is hidden from is told no cost',
            async () => {
              const hides = (hiddenFields: readonly string[]) =>
                w.publish({
                  kind: 'declareRoleReads',
                  roleKey: DRIVER,
                  entity: entity(SUPPLIER_PRICES),
                  hiddenFields,
                });
              const back = await alone();
              const theirs = () =>
                list('custom_what_if_list', ORDER, COMPANY, { actor: 'buyer' });
              const told =
                /20 EA .{0,40}40\.00 CAD 80 EA .{0,40}160\.00 CAD 60 EA 120\.00 CAD/u;
              // Taken back only once it was done: a refusal of the way back
              // would be told in place of what went wrong.
              let hidden = false;
              try {
                assert.match(await theirs(), told);
                // What the price is asked in: without it no price is known.
                await hides([field(`${SUPPLIER_PRICES}_currency`)]);
                hidden = true;
                // What goes live gives the example people their own role again.
                await alone();
                const text = await theirs();
                assert.match(
                  text,
                  /VASE · Sample VASE Buy 20 EA .{0,40}80 EA .{0,40}60 EA/u,
                  text.slice(-900),
                );
                assert.doesNotMatch(
                  text,
                  /[1-9]\d*\.\d\d|CAD/u,
                  'a cost is told to a role it is hidden from',
                );
                assert.match(await list('custom_what_if_list'), told);
              } finally {
                try {
                  if (hidden) {
                    await hides([]);
                    await alone();
                    assert.match(await theirs(), told);
                  }
                } finally {
                  await back();
                }
              }
            },
          );

          await t.test(
            'what cannot be counted or is not kept in stock is named',
            async () => {
              const loaf = await w.item('LOAF');
              const visit = await w.item('VISIT', {
                inventory_policy: `${ns}option.item_inventory_policy_non_stocked`,
              });
              const { recordId: crumbs } = await w.world.create(
                ORDER,
                { name: 'Crumbs', currency: 'CAD' },
                { supplier: w.supplier, location: w.main },
              );
              await w.world.create(
                `${ORDER}_lines`,
                {
                  line_number: '1',
                  description: 'Entry',
                  requested: '6',
                  unit: 'CRUMB',
                  unit_rate: '1',
                  amount: '6',
                },
                { parent: crumbs, product: loaf },
              );
              await w.move(ORDER, crumbs, 'open');
              const cafe = await w.world.create(
                DREAMS,
                { name: 'We open a cafe' },
                {},
              );
              await expects('5', cafe.recordId, visit);
              try {
                const text = await list('custom_what_if_list');
                for (const name of ['We open a cafe', 'We win the fair'])
                  assert.match(
                    text,
                    new RegExp(
                      `${name} LOAF · Sample LOAF[^·]*6 CRUMB on Crumbs cannot be counted in EA`,
                      'u',
                    ),
                    text.slice(-1500),
                  );
                assert.match(
                  text,
                  /We open a cafe VISIT · Sample VISIT[^·]*VISIT is expected but not kept in stock/u,
                );
                // Only that plan expects it.
                assert.doesNotMatch(text, /We win the fair VISIT/u);
                const now = await order.open();
                assert.match(now.text, /6 CRUMB on Crumbs cannot be counted/u);
                assert.doesNotMatch(now.text, /VISIT/u);
              } finally {
                await w.move(ORDER, crumbs, 'close');
                await pool.query(
                  `UPDATE ${w.table(entity(DREAMS)).name} SET archived_at = now() WHERE record_id = $1`,
                  [cafe.recordId],
                );
                await pool.query(
                  `UPDATE ${numbers.name} SET archived_at = now() WHERE ${numbers.link(OUTLOOK_THING)} = $1`,
                  [visit],
                );
              }
              assert.doesNotMatch(
                await list('custom_what_if_list'),
                /LOAF|VISIT/u,
              );
            },
          );

          await t.test(
            'what refuses one list refuses it whole, whatever is typed',
            async () => {
              const m = madeSteps(w);
              const cup = await w.item('CUP');
              const saucer = await w.item('SAUCER');
              const usual = { usual_one: true };
              const lists = [
                await m.partsList('Cup', cup, [[saucer, '1']], usual),
                await m.partsList('Saucer', saucer, [[vase, '1']], usual),
              ];
              // Each is made of the other: no page saves that, but it can stand
              // there from before.
              const parts = w.table(entity(`${LIST}_lines`));
              const part = parts.link(relation(`${LIST}_lines_item`));
              await pool.query(
                `UPDATE ${parts.name} SET ${part} = $1 WHERE ${part} = $2`,
                [cup, vase],
              );
              const sale = await m.sale('Cups', [[cup, '1']], week(2));
              try {
                for (const surface of [
                  'custom_what_if_list',
                  'custom_what_to_order_list',
                  'custom_plan_for_made_parts_list',
                ])
                  for (const search of ['', 'VASE', 'nothing of the kind']) {
                    const text = await list(surface, ORDER, COMPANY, {
                      search,
                    });
                    assert.match(
                      text,
                      /This list cannot be worked out yet.*What is made needs itself: .*(CUP|SAUCER).*Correct one of these parts lists/u,
                      `${surface} ${search}`,
                    );
                    assert.doesNotMatch(
                      text,
                      /Access denied|matching record|VASE · |\d EA/u,
                    );
                  }
              } finally {
                const { name } = w.table(entity(LIST));
                await pool.query(
                  `UPDATE ${name} SET archived_at = now() WHERE record_id = ANY($1::uuid[])`,
                  [lists],
                );
                await w.move(SALE, sale, 'cancel');
              }
              assert.equal(await missing(), '20 EA');
            },
          );

          await t.test(
            'why there is no list is said, and names nothing that is hidden',
            async () => {
              const m = madeSteps(w);
              const LISTS = [
                'custom_what_if_list',
                'custom_what_to_order_list',
                'custom_plan_for_made_parts_list',
              ];
              const says = async (what: RegExp, actor = 'manager') => {
                for (const surface of LISTS) {
                  const text = await list(surface, ORDER, COMPANY, { actor });
                  assert.match(text, what, `${surface} ${actor}`);
                  assert.doesNotMatch(text, /Access denied|VASE · |\d EA/u);
                }
              };
              const denials = async () =>
                (
                  await pool.query(
                    `SELECT FROM platform.trust_action_invocations WHERE outcome = 'DENIED'`,
                  )
                ).rowCount;
              const jug = await w.item('JUG');
              const heads = w.table(entity(LIST));
              const parts = w.table(entity(`${LIST}_lines`));
              const sold = w.table(entity(`${SALE}_lines`));
              const archived = (table: string, ids: string[], on: boolean) =>
                pool.query(
                  `UPDATE ${table} SET archived_at = ${on ? 'now()' : 'NULL'} WHERE record_id = ANY($1::uuid[])`,
                  [ids],
                );
              const inner = await m.partsList('Secret glaze', null, [
                [vase, '1'],
              ]);
              const outer = await m.partsList('Secret jug', jug, [], {
                usual_one: true,
              });
              const line = await w.world.create(
                `${LIST}_lines`,
                { line_number: '1', qty: '1' },
                { parent: outer, sub_list: inner },
              );
              const sale = await m.sale('Jugs', [[jug, '1']], week(2));
              const quantity = (value: string | null) =>
                pool.query(
                  `UPDATE ${parts.name} SET ${parts.column(field(`${LIST}_lines_qty`))} = $2 WHERE record_id = $1`,
                  [line.recordId, value],
                );
              /** Each fault, what the owner reads of it, and its cure. */
              const faults: readonly (readonly [
                () => Promise<unknown>,
                RegExp,
                () => Promise<unknown>,
              ])[] = [
                [
                  () => archived(heads.name, [inner], true),
                  /“Secret jug” names a list that is archived or cannot be read/u,
                  () => archived(heads.name, [inner], false),
                ],
                [
                  () => quantity('-1'),
                  /A line of “Secret jug” has no quantity, or one below zero/u,
                  () => quantity('1'),
                ],
              ];
              const back = await alone();
              try {
                const before = await denials();
                for (const [spoil, what, cure] of faults) {
                  await spoil();
                  try {
                    await says(what);
                    await says(what, 'buyer');
                  } finally {
                    await cure();
                  }
                }
                // More open lines than one plan reads.
                const { again } = enoughSteps(w, pool, m);
                await again(
                  sold.name,
                  `${sold.link(relation(`${SALE}_lines_parent`))} = '${sale}'`,
                  'generate_series(2, 20001) n',
                  `jsonb_build_object('record_id', gen_random_uuid(), '${sold.column(field(`${SALE}_lines_line_number`))}', n)`,
                );
                try {
                  const many =
                    /more than 20000 open lines, more than one plan reads/u;
                  await says(many);
                  await says(many, 'buyer');
                } finally {
                  await pool.query(
                    `UPDATE ${sold.name} SET archived_at = now()
                      WHERE ${sold.link(relation(`${SALE}_lines_parent`))} = $1
                        AND ${sold.column(field(`${SALE}_lines_line_number`))}::int > 1`,
                    [sale],
                  );
                }
                assert.equal(await denials(), before, 'a denial was written');

                // Who may not see what a parts list is called. Customize refuses to
                // hide it while an action shows it, so the gateway's answer does.
                for (const [spoil, , cure] of faults) {
                  await spoil();
                  try {
                    await oneFieldHidden(
                      w.runtime.queryGateway,
                      field(`${LIST}_name`),
                      async () => {
                        await says(
                          /A parts list, or a draft that makes something, has to be corrected first/u,
                          'buyer',
                        );
                        for (const surface of LISTS)
                          assert.doesNotMatch(
                            await list(surface, ORDER, COMPANY, {
                              actor: 'buyer',
                            }),
                            /Secret|JUG|below zero|is archived/u,
                            'a hidden name is told',
                          );
                      },
                    );
                  } finally {
                    await cure();
                  }
                }
                // The role that may open no parts list at all.
                await alone(`:permission.${LIST}_read`);
                await faults[0]![0]();
                try {
                  for (const surface of LISTS) {
                    const text = await list(surface, ORDER, COMPANY, {
                      actor: 'buyer',
                      status: 422,
                    });
                    assert.doesNotMatch(
                      text,
                      /Secret|JUG|cannot be worked out|corrected/u,
                      `${surface}: a list they may not open is told`,
                    );
                    assert.match(text, /You may not open/u, surface);
                  }
                } finally {
                  await faults[0]![2]();
                }
              } finally {
                await back();
                await archived(heads.name, [outer, inner], true);
                await w.move(SALE, sale, 'cancel');
              }
              assert.equal(await missing(), '20 EA');
            },
          );

          await t.test('an archived plan counts nowhere', async () => {
            const table = w.table(entity(DREAMS)).name;
            const archived = (on: boolean) =>
              pool.query(
                `UPDATE ${table} SET archived_at = ${on ? 'now()' : 'NULL'} WHERE record_id = $1`,
                [fair.recordId],
              );
            await archived(true);
            assert.doesNotMatch(await list('custom_what_if_list'), /VASE/u);
            assert.equal(await missing(), '20 EA');
            await archived(false);
            assert.match(await list('custom_what_if_list'), /VASE/u);
          });

          await t.test('a second company sees no plan', async () => {
            const elsewhere = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: elsewhere,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: 'Second company',
                  [`${ns}field.legal_entity_code`]: 'SECOND',
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            assert.doesNotMatch(
              await list('custom_what_if_list', ORDER, elsewhere),
              /VASE|fair/u,
            );
            assert.doesNotMatch(
              await list('custom_plans_to_try_list', DREAMS, elsewhere),
              /We win/u,
            );
          });

          await t.test(
            'who may not open the items, or not see their name, is told none by the press',
            async () => {
              const { queryGateway } = w.runtime;
              const refused = async (who: string) => {
                const asked = await dreams.ask(await dreams.open(), [
                  fair.recordId,
                ]);
                assert.match(
                  asked.text,
                  /You may not read all of/u,
                  `${who}: ${asked.text}`,
                );
                assert.doesNotMatch(asked.text, /VASE/u, who);
              };
              const ask = queryGateway.previewEligibility.bind(queryGateway);
              queryGateway.previewEligibility = async (...asked) =>
                asked[1] === `${ns}query.item_list`
                  ? ('denied' as never)
                  : ask(...asked);
              try {
                await refused('without the list of items');
              } finally {
                queryGateway.previewEligibility = ask;
              }
              await oneFieldHidden(queryGateway, field('item_name'), () =>
                refused('without the name of an item'),
              );
            },
          );

          await t.test('it comes true by one yes of one person', async () => {
            const read = async () => {
              const page = await dreams.open();
              assert.equal(page.status, 200, page.text.slice(-600));
              const asked = await dreams.ask(page, [fair.recordId]);
              assert.match(asked.text, /In place of/u);
              return asked;
            };
            const both = await Promise.all([read(), read()]);
            assert.match(
              both[0].text,
              /40 EA 10 \(a person’s number, up to \S+: as ever\), 8 times from/u,
              both[0].text,
            );
            const said = await Promise.all(
              both.map((one) => dreams.confirm(one)),
            );
            assert.equal(
              said.filter(({ text }) => /Done: 1 row/u.test(text)).length,
              1,
              `taken over by both: ${said.map(({ text }) => text.slice(0, 300)).join('\n')}`,
            );
            assert.deepEqual(await kept(), [
              '10 as ever',
              '40 the fair',
              '40 the fair',
            ]);
            assert.equal(await missing(), '80 EA');
            assert.doesNotMatch(await list('custom_what_if_list'), /VASE/u);
            assert.doesNotMatch(
              await list('custom_plans_to_try_list', DREAMS),
              /We win/u,
            );
          });

          await t.test('5,000 items and three plans; 21 plans', async () => {
            const { again } = enoughSteps(w, pool, madeSteps(w));
            const items = w.table(entity('item'));
            const asked = w.table(entity(SUPPLIER_PRICES));
            const other = await w.world.create(DREAMS, { name: 'Dream 1' }, {});
            await expects('50', other.recordId);
            const id = `overlay(overlay(md5('item ' || n) placing '4' from 13) placing 'a' from 17)::uuid`;
            const more = `(SELECT n, ${id} AS id FROM generate_series(1, 4999) n) more`;
            await again(
              items.name,
              `record_id = '${vase}'`,
              more,
              `jsonb_build_object('record_id', more.id, '${items.column(field('item_sku'))}', 'P' || lpad(more.n::text, 5, '0'))`,
            );
            await again(
              asked.name,
              `${asked.link(relation(`${SUPPLIER_PRICES}_item`))} = '${vase}'`,
              more,
              `jsonb_build_object('record_id', gen_random_uuid(), '${asked.link(relation(`${SUPPLIER_PRICES}_item`))}', more.id)`,
            );
            // Each item is expected in earnest, and otherwise in the plan.
            for (const maybe of [40, 50])
              await again(
                numbers.name,
                `archived_at IS NULL AND ${numbers.column(outlook('maybe'))} = ${String(maybe)}
                  AND (${numbers.link(DREAM)} IS NOT NULL) = ${String(maybe === 50)}`,
                more,
                `jsonb_build_object('record_id', gen_random_uuid(), '${numbers.link(OUTLOOK_THING)}', more.id)`,
              );
            const dreamt = w.table(entity(DREAMS));
            /** Plans with the same numbers as the first. */
            const plans = async (from: number, to: number) => {
              const at = `overlay(overlay(md5('dream ' || n) placing '4' from 13) placing 'a' from 17)::uuid`;
              const each = `(SELECT n, ${at} AS id FROM generate_series(${String(from)}, ${String(to)}) n) more`;
              await again(
                dreamt.name,
                `record_id = '${other.recordId}'`,
                each,
                `jsonb_build_object('record_id', more.id)`,
              );
              await again(
                numbers.name,
                `${numbers.link(DREAM)} = '${other.recordId}'`,
                each,
                `jsonb_build_object('record_id', gen_random_uuid(), '${numbers.link(DREAM)}', more.id)`,
              );
            };
            await plans(2, 3);
            await pool.query('ANALYZE');
            const timed = async (what: string) => {
              const start = performance.now();
              const text = await list('custom_what_if_list');
              const took = (performance.now() - start) / 1000;
              t.diagnostic(`${what}: ${took.toFixed(1)} s`);
              return { text, took };
            };
            const three = await timed('What if, 5,000 items, 3 plans');
            assert.match(three.text, /15,?000 matching records/u);
            // 80 for 160.00 in earnest, 100 for 200.00 with the plan.
            assert.match(
              three.text,
              /P00001 .{0,40}Buy 80 EA .{0,40}160\.00 CAD 100 EA .{0,40}200\.00 CAD 20 EA 40\.00 CAD/u,
              three.text.slice(0, 1500),
            );
            // Refused by their number alone, before any of them is read.
            await plans(4, 21);
            const many = await timed('What if, 5,000 items, 21 plans');
            assert.match(many.text, /Too much to work out at once/u);
            assert.match(
              many.text,
              /At most 20 plans stand side by side.*one plan still opens by itself/u,
            );
            assert.ok(
              many.took < three.took / 2,
              `${String(many.took)} s to refuse`,
            );
            const one = await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.rowsOfRecord(view as never, {
                sourceId: WHAT_IF_SOURCE,
                company: COMPANY,
                entityId: entity(DREAMS),
                recordId: other.recordId,
                most: 100,
              }),
            );
            assert.equal(one!.rows.length, 100);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

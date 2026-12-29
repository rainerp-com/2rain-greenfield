// postgres-suite: postgres-861 (estimate 300 s)
/**
 * OUTSIDE-1 on PostgreSQL: the price of the agreed time of a record whose LINES
 * are let, each with dates and a stage of its own, beside an amount of the
 * record itself and goods that have no price by time. It is the whole or it is
 * no total, and every reason stands beside its line.
 *
 * Orders, pumps and hoses are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ACTION_KEYS } from '../../packages/canonical-model/src/role-reads.js';
import {
  timePriceFigureId,
  TIME_PRICE_COLUMNS,
  TIME_PRICE_SOURCE,
} from '../../packages/canonical-model/src/time-price-source.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  layoutCommand,
  pricePlan,
} from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { pinnedRecordReadQuery } from '../../packages/runtime/src/record-read-state.js';
import { COMPANY } from '../agent/agent-world.js';
import { permissionGrant } from '../helpers/charge-so-far-reads.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import {
  askedPrice,
  everyday,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import {
  N,
  ZONE,
  entity,
  field,
  relation,
  when,
  withProofWorld,
  words,
  type Json,
} from '../helpers/proof-world.js';
import {
  deposit,
  DEPOSIT,
  INVOICE,
  KIND,
  kinds,
  NO_STOCK_STEPS,
  ORDER,
  orderDates,
  price,
  RULE,
  severalUnits,
  UNIT,
} from '../helpers/several-units.js';
import { set, type Step } from '../helpers/three-in-one-setup.js';

const GOODS = `${ORDER}_goods`;
const FIGURE = timePriceFigureId(entity(ORDER));
const TRANSPORT = 'Transport';
const BORDER = 'Border fee';
const goods: Step = {
  name: 'Goods of the order, without a price by time',
  draft: () =>
    set([
      {
        kind: 'addLineTable',
        entity: entity(ORDER),
        label: 'Goods',
        fields: [{ label: 'What', type: 'text', required: true }],
      },
      ...(['Starts at', 'Ends at'] as const).map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(GOODS) },
        fieldId: field(`${GOODS}_${label.toLowerCase().replace(' ', '_')}`),
        label,
        required: false,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      })),
      {
        kind: 'addField',
        entity: entity(ORDER),
        field: { label: 'Fee currency', type: 'currency', required: true },
      },
    ]),
};
const seen: readonly Step[] = [
  {
    name: 'A list with the price of each order',
    draft: () => ({
      kind: 'saveListView',
      surface: `${N}surface.${ORDER}_list`,
      label: 'Priced',
      sort: [],
      filters: [],
      columns: [`${N}list_column.${ORDER}_list_name`, FIGURE],
    }),
  },
  {
    name: 'A part of the page of an order',
    draft: (authored) => {
      const page = `${N}surface.${ORDER}_detail`;
      const known = knownForPages(
        authored,
        engineCatalogue(authored),
      )((authored.surfaces as Json[]).find((one) => one.surfaceId === page)!);
      return layoutCommand(
        { ...layoutOf(authored, page, 'detail'), known },
        {
          action: 'addPart',
          part: {
            label: 'What it comes to',
            entries: [
              {
                source: TIME_PRICE_SOURCE,
                show: 'table',
                columns: TIME_PRICE_COLUMNS.map(({ columnId }) => ({
                  columnId,
                })),
              },
            ],
          },
        },
      );
    },
  },
];
/** Rules in another currency, which nothing drafts: a bill has one. */
const abroad = (type: string, name: string, own: object): Step => ({
  name: `${name}, in another currency`,
  draft: () =>
    set([
      {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: JSON.parse(
          JSON.stringify(
            pricePlan({
              name,
              unit: 'atStart',
              schedule: 'end',
              currency: 'USD',
            }),
          ),
        ) as Json,
      },
      {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        plan: { id: name, version: '1' },
        billedType: entity(type),
        source: { kind: 'agreedInterval' },
        ...own,
      },
    ]),
});
const paidAbroad = {
  customer: relation(`${ORDER}_customer`),
  currency: field(`${ORDER}_fee_currency`),
  zone: ZONE,
};
const goodsAbroad = abroad(GOODS, TRANSPORT, {
  within: { record: entity(ORDER), relation: relation(`${GOODS}_parent`) },
  roles: {
    ...paidAbroad,
    start: field(`${GOODS}_starts_at`),
    end: field(`${GOODS}_ends_at`),
  },
});
const orderAbroad = abroad(ORDER, BORDER, {
  roles: {
    ...paidAbroad,
    start: field(`${ORDER}_from`),
    end: field(`${ORDER}_until`),
  },
});
const FROM = '2027-06-01T09:00';
const THREE = '2027-06-04T09:00';
const FIVE = '2027-06-06T09:00';
const FOR_ONE = /Nothing is booked on it yet: this is for one/u;

test(
  'OUTSIDE-1: the price of the time of a record with its lines',
  { timeout: 1_800_000 },
  async (t) => {
    await withProofWorld(
      'price-of-time-lines',
      [...NO_STOCK_STEPS, orderDates, ...kinds, price, deposit, goods, ...seen],
      async (w) => {
        const s = await severalUnits(w);
        await w.clock('2027-05-20T09:00');
        const ask = async (id: string) =>
          told(
            await askedPrice(w.app.runtime, ORDER, {
              recordId: id,
              revision: await w.revision(ORDER, id),
            }),
          );
        const ordered = async (name: string) => {
          const one = await s.order(await w.party(name), name, {
            fee_currency: 'USD',
          });
          await w.edit(ORDER, one.id, { from: when(FROM), until: when(FIVE) });
          return one;
        };
        const one = await ordered('Alder');
        const a = await one.unit(FROM, THREE);
        const b = await one.unit(FROM, FIVE);
        const hose = await w.create(
          GOODS,
          {
            line_number: '1',
            what: 'Hose',
            starts_at: when(FROM),
            ends_at: when(THREE),
          },
          { parent: one.id },
        );

        await t.test(
          'in no stage that is billed: each says so, in the words of the bill',
          async () => {
            const asked = await ask(one.id);
            assert.equal(totalOf(asked), null);
            assert.equal(asked.parts.length, 3);
            for (const part of partsOf(asked))
              assert.match(
                part,
                /: Charges are generated only while .* “Agreed” or “Closed”; it is “Draft”/u,
              );
          },
        );
        for (const each of [one, a, b]) await each.move('agree');
        await t.test('agreed, and no price is published', async () => {
          const asked = await ask(one.id);
          assert.equal(totalOf(asked), null);
          assert.equal(asked.parts.length, 3);
          for (const part of asked.parts) {
            assert.equal(part.amount, undefined, 'no price is told as free');
            assert.match(part.said.join(' '), /price/iu);
          }
        });
        await w.publish(UNIT, a.line, RULE, {
          day: '90',
          week: '500',
          fourWeek: '1500',
        });
        await t.test(
          'one of its prices is missing: the others are told, and no total',
          async () => {
            const asked = await ask(one.id);
            assert.equal(totalOf(asked), null);
            assert.match(asked.said[0]!, /^There is no total, because/u);
            const parts = partsOf(asked);
            assert.ok(parts.includes('Unit 1: CAD 270.00'), parts.join('\n'));
            assert.ok(parts.includes('Unit 2: CAD 450.00'), parts.join('\n'));
          },
        );
        await w.publish(ORDER, one.id, DEPOSIT, { price: '500' });

        await t.test(
          'the units, the amount of the order, and the goods named as not in it',
          async () => {
            const asked = await ask(one.id);
            assert.equal(totalOf(asked), 'CAD 1220.00');
            assert.deepEqual(partsOf(asked).sort(), [
              'Unit 1: CAD 270.00',
              'Unit 2: CAD 450.00',
              'itself: CAD 500.00',
            ]);
            assert.match(
              asked.said[0]!,
              /^Before tax, at the prices known on /u,
            );
            assert.deepEqual(asked.said.slice(1), [
              'Not in it, because they have no price by time: Hose.',
            ]);
            for (const { name, said } of asked.parts)
              if (name) assert.match(said.join(), FOR_ONE);
              else assert.deepEqual(said, []);
          },
        );

        const page = async () =>
          words(await (await fetch(w.urlOf(ORDER, one.id), everyday)).text());
        const list = async () => {
          const url = new URL('/', w.app.baseUrl);
          url.searchParams.set('surface', `${N}surface.${ORDER}_list`);
          url.searchParams.set(
            'view',
            `${N}list_view.custom_${ORDER}_list_priced`,
          );
          url.searchParams.set(
            `${N}parameter.${ORDER}_list_legal_entity_scope`,
            COMPANY,
          );
          return words(await (await fetch(url, everyday)).text());
        };
        await t.test('on its page, and in a list', async () => {
          const itself = await page();
          for (const said of [
            /Unit 1 .{0,40}270\.00/u,
            /Total .{0,40}1,?220\.00/u,
            /Before tax, at the prices known on/u,
            /no price by time: Hose\./u,
          ])
            assert.match(itself, said);
          assert.match(await list(), /Alder .{0,60}1,?220\.00/u);
        });

        await t.test(
          'a line that has no price yet leaves no total; taken off, it is there again',
          async () => {
            const c = await one.unit(FROM, FIVE);
            const asked = await ask(one.id);
            assert.equal(totalOf(asked), null);
            assert.match(
              partsOf(asked).find((part) => part.startsWith('Unit 3'))!,
              /it is “Draft”/u,
            );
            assert.equal(await c.remove(), 'succeeded');
            assert.equal(totalOf(await ask(one.id)), 'CAD 1220.00');
          },
        );

        const revoked = async (
          permission: string,
          run: () => Promise<void>,
        ) => {
          const { tenantId, environmentId } = w.app.runtime.identity;
          const at = {
            pool: w.pool,
            tenant: tenantId,
            environment: environmentId,
          } as never;
          const local = permission.split(':permission.')[1]!;
          await permissionGrant(at, local, true);
          try {
            await run();
          } finally {
            await permissionGrant(at, local, false);
          }
        };
        const permissionOf = (type: string, plan?: string) =>
          w.app.runtime.entry.run(everyday, (view) => {
            const { queries } = view.projections.query.payload as unknown as {
              queries: { queryId: string; permissionId: string }[];
            };
            const queryId = plan
              ? (
                  w.authored().billingPlans as {
                    id: string;
                    bindings?: { quoteQueryId: string };
                  }[]
                ).find((p) => p.id === plan && p.bindings)!.bindings!
                  .quoteQueryId
              : pinnedRecordReadQuery(view, entity(type))!.queryId;
            return Promise.resolve(
              queries.find((q) => q.queryId === queryId)!.permissionId,
            );
          });
        await t.test(
          'without the prices of the units: nothing of any price, and no name of one',
          async () => {
            await revoked(await permissionOf(UNIT, RULE), async () => {
              assert.deepEqual(
                await askedPrice(w.app.runtime, ORDER, {
                  recordId: one.id,
                  revision: await w.revision(ORDER, one.id),
                }),
                { status: 'withheld' },
              );
              for (const read of [await page(), await list()]) {
                assert.doesNotMatch(read, /270\.00|450\.00|1,?220\.00/u);
                assert.doesNotMatch(read, new RegExp(RULE, 'u'));
              }
            });
          },
        );
        await t.test(
          'without the goods: the price stands, and says so of the kind alone',
          async () => {
            await revoked(await permissionOf(GOODS), async () => {
              const asked = await ask(one.id);
              assert.equal(totalOf(asked), 'CAD 1220.00');
              assert.doesNotMatch(JSON.stringify(asked), /Hose/u);
              assert.match(asked.said.join(' '), /not shown to you/u);
            });
          },
        );
        await t.test(
          'no role is kept to its own records of a type that is billed',
          () => {
            for (const type of [ORDER, UNIT]) {
              const press = (w.authored().operations as Json[]).find(
                (one) =>
                  one.operationId === `${N}operation.${type}_billing_generate`,
              );
              if (type === UNIT && !press) continue;
              assert.ok(
                Object.keys(press!).some(
                  (key) => ACTION_KEYS[key]?.own === 'refused',
                ),
                type,
              );
            }
          },
        );

        const hold = (Object.fromEntries(
          (w.authored().operations as Json[]).flatMap((o) => {
            const booking = o.booking as Json | undefined;
            return booking?.resourceEntity === entity(KIND)
              ? [
                  [
                    String(booking.operation),
                    String(o.operationId).split('.').at(-1)!,
                  ],
                ]
              : [];
          }),
        ) as Record<string, string>)!;
        await t.test(
          'by kind: one is priced for its booking, two are not',
          async () => {
            const kind = await w.create(KIND, { name: 'Small' });
            for (const [k, name] of ['K-1', 'K-2', 'K-3'].entries())
              await w.press(hold.addMember!, {
                ...(await w.onRecord(KIND, kind)),
                arguments: {
                  resourceId: await s.pump(name),
                  membershipRevision: k,
                  reason: 'Small',
                },
              });
            const other = await ordered('Birk');
            await other.move('agree');
            const asked = async (quantity: string) => {
              const unit = await other.unit(FROM, THREE);
              await unit.move('agree');
              assert.equal(
                await w.tried(hold.hold!, {
                  ...(await w.onRecord(UNIT, unit.line)),
                  arguments: {
                    resourceId: kind,
                    quantity,
                    interval: { kind: 'time', start: FROM, end: THREE },
                  },
                }),
                'succeeded',
              );
              return ask(other.id);
            };
            const single = await asked('1');
            assert.equal(totalOf(single), 'CAD 770.00');
            assert.doesNotMatch(JSON.stringify(single), FOR_ONE);
            const two = await asked('2');
            assert.equal(totalOf(two), null, 'two at the price of one');
            assert.match(
              partsOf(two).join('\n'),
              /Unit 2: 2 are booked on it/u,
            );
          },
        );

        await t.test(
          'booked for five days where three were agreed; then billed as asked',
          async () => {
            await w.press(`${UNIT}_pump_hold`, {
              ...(await w.onRecord(UNIT, a.line)),
              arguments: {
                resourceId: s.pumps[0]!,
                quantity: '1',
                interval: { kind: 'time', start: FROM, end: FIVE },
              },
            });
            const longer = await ask(one.id);
            assert.equal(totalOf(longer), 'CAD 1400.00');
            const last = await ordered('Cedar');
            await last.move('agree');
            const units = [
              await last.unit(FROM, THREE),
              await last.unit(FROM, FIVE),
            ];
            for (const [k, unit] of units.entries()) {
              await unit.move('agree');
              await unit.hold(s.pumps[k + 1]!);
              await unit.confirm();
            }
            const asked = await ask(last.id);
            assert.equal(totalOf(asked), 'CAD 1220.00');
            assert.doesNotMatch(JSON.stringify(asked), FOR_ONE);
            await w.clock(FROM);
            for (const unit of units) await unit.out();
            const out = await ask(last.id);
            assert.equal(totalOf(out), null);
            assert.match(
              partsOf(out).join('\n'),
              /Unit 1: It was handed over/u,
            );
            await w.clock(THREE);
            await units[0]!.back();
            await w.clock(FIVE);
            await units[1]!.back();
            assert.equal(await w.generate(ORDER, last.id), 'succeeded');
            const cents = (
              await Promise.all(
                [last.id, ...units.map(({ line }) => line)].map((id) =>
                  w.charges(id, INVOICE),
                ),
              )
            )
              .flat()
              .reduce((sum, one) => sum + Number(one.cents), 0);
            assert.equal(cents, 122000, 'asked is not billed');
          },
        );

        const usd = { currency: 'USD' };
        await t.test(
          'two currencies in it: each by itself, and no total',
          async () => {
            await w.ship([goodsAbroad]);
            await w.clock('2027-05-20T09:00');
            await w.publish(GOODS, hose, TRANSPORT, { price: '40' }, usd);
            const lines = await ask(one.id);
            assert.equal(totalOf(lines), null, 'two currencies are added');
            assert.match(lines.said[0]!, /prices in two currencies/u);
            assert.ok(partsOf(lines).includes('Hose: USD 40.00'));
            assert.ok(partsOf(lines).includes('itself: CAD 500.00'));
          },
        );
        await t.test(
          'two currencies on one part of it: no amount of that part',
          async () => {
            await w.ship([orderAbroad]);
            await w.publish(ORDER, one.id, BORDER, { price: '15' }, usd);
            const both = await ask(one.id);
            assert.equal(totalOf(both), null, 'two currencies are added');
            assert.match(
              partsOf(both).join('\n'),
              /itself: Its price rules use two currencies\./u,
            );
          },
        );
      },
    );
  },
);

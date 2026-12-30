// postgres-suite: postgres-726 (estimate 110 s)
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

import pg from 'pg';

import {
  restrictableRoles,
  roleReadsProblem,
} from '../../packages/canonical-model/src/role-reads.js';
import {
  timePriceFigureId,
  TIME_PRICE_COLUMNS,
  TIME_PRICE_SOURCE,
} from '../../packages/canonical-model/src/time-price-source.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { priceOfTime } from '../../packages/postgres-provider/src/price-of-time.js';
import { pinnedRecordReadQuery } from '../../packages/runtime/src/record-read-state.js';
import { COMPANY } from '../agent/agent-world.js';
import { permissionGrant } from '../helpers/charge-so-far-reads.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { askByKind } from '../helpers/kind-count-steps.js';
import {
  FROM,
  GOODS,
  goods,
  hoseOf,
  ordersOf,
  THREE,
} from '../helpers/price-of-time-orders.js';
import {
  askedPrice,
  everyday,
  inItOf,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import {
  N,
  entity,
  relation,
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
import type { Step } from '../helpers/three-in-one-setup.js';

const FIGURE = timePriceFigureId(entity(ORDER));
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
const FIVE = '2027-06-06T09:00';
const FOR_ONE = /Nothing is booked on it yet: this is for one/u;

test(
  'OUTSIDE-1: the price of the time of a record with its lines',
  { timeout: 1_800_000 },
  async (t) => {
    await withProofWorld(
      'price-of-time-lines',
      [],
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
        const ordered = ordersOf(w, s);
        const one = await ordered('Alder');
        const a = await one.unit(FROM, THREE);
        const b = await one.unit(FROM, FIVE);
        await hoseOf(w, one.id);

        await t.test(
          'units in no stage that is billed: each says so, in the words of the bill',
          async () => {
            const asked = await ask(one.id);
            assert.equal(totalOf(asked), null);
            assert.equal(asked.parts.length, 3);
            // The bill asks the stage of a unit, and none of the order.
            for (const part of partsOf(asked).filter((p) => /^Unit/u.test(p)))
              assert.match(
                part,
                /: Charges are generated only while .* “Agreed” or “Closed”; it is “Draft”/u,
              );
          },
        );
        // An order that is agreed takes no other lines, and no change of one.
        for (const unit of [a, b]) await unit.move('agree');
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
            assert.deepEqual(inItOf(asked), [
              'In it: 720.00 for the time itself, 500.00 for “Deposit”.',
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
            /Unit 1 .{0,90}270\.00/u,
            /Total In it: 720\.00 for the time itself, 500\.00 for “Deposit”\. 1,?220\.00/u,
            /Before tax, at the prices known on/u,
            /no price by time: Hose\./u,
          ])
            assert.match(itself, said);
          assert.match(
            await list(),
            /Alder .{0,60}1,?220\.00 .{0,60}In it: 720\.00 for the time itself, 500\.00 for “Deposit”\./u,
          );
        });

        await t.test(
          'the time runs out between two records of one group: the first is whole, another is whole or has no amount',
          async () => {
            const records = [one.id];
            for (const name of ['Dogwood', 'Elder']) {
              const more = await ordered(name);
              for (const until of [THREE, FIVE])
                await (await more.unit(FROM, until)).move('agree');
              records.push(more.id);
            }
            const asked = await Promise.all(
              records.map(async (recordId) => ({
                recordId,
                revision: await w.revision(ORDER, recordId),
              })),
            );
            const { host, port, database } = w.pool.options;
            const asRuntime = new pg.Pool({
              host,
              port,
              database,
              user: 'north_star_runtime',
            });
            /** Two seconds pass once the clock was asked so many times. */
            const after = (many: number) =>
              w.app.runtime.entry.run(everyday, async (view) => {
                let looks = 0;
                const read = await priceOfTime(
                  asRuntime,
                  w.app.runtime.queryGateway,
                  () => (looks++ < many ? 0 : 2_001),
                ).read(view, {
                  entityId: entity(ORDER),
                  company: COMPANY,
                  records: asked,
                });
                return {
                  looks,
                  prices: records.map((id) => told(read?.get(id))),
                };
              });
            try {
              const all = await after(Infinity);
              assert.deepEqual(
                all.prices.map(totalOf),
                Array(3).fill('CAD 1220.00'),
              );
              const whole = [];
              for (let many = 1; many <= all.looks; many += 1) {
                const { prices } = await after(many);
                for (const [k, price] of prices.entries())
                  if (totalOf(price) === null) {
                    assert.notEqual(
                      k,
                      0,
                      'the first record is always worked out',
                    );
                    assert.deepEqual(price.parts, [], 'a part of it is told');
                    assert.match(price.said.join(), /take too long/u);
                  } else assert.deepEqual(price, all.prices[k]);
                whole.push(prices.filter((p) => totalOf(p) !== null).length);
              }
              // At once, in the middle of a record, and never.
              assert.equal(whole[0], 1, 'the time is not asked inside a group');
              assert.equal(whole.at(-1), 3);
              assert.ok(whole.includes(2), whole.join());
              assert.ok(
                whole.length > 3 + 1,
                'the clock is asked for each part of a record',
              );
            } finally {
              await asRuntime.end();
            }
          },
        );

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
          'without the prices of the units, or of the order: nothing of any price, and no name of one',
          async () => {
            for (const [type, rule] of [
              [UNIT, RULE],
              [ORDER, DEPOSIT],
            ] as const)
              await revoked(await permissionOf(type, rule), async () => {
                assert.deepEqual(
                  await askedPrice(w.app.runtime, ORDER, {
                    recordId: one.id,
                    revision: await w.revision(ORDER, one.id),
                  }),
                  { status: 'withheld' },
                );
                // The price fields of the record have rules of their own.
                const part = (await page()).split('What it comes to')[1]!;
                for (const read of [part, await list()]) {
                  assert.doesNotMatch(read, /In it:|for “/u);
                  assert.doesNotMatch(read, /270\.00|450\.00|1,?220\.00/u);
                  assert.doesNotMatch(read, new RegExp(rule, 'u'));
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
            const authored = structuredClone(w.authored()) as Record<
              string,
              Json[]
            >;
            const [role] = restrictableRoles(authored);
            const person = authored.entities!.find(
              (one) => one.accountLinkTarget,
            );
            assert.ok(role && person, 'a role, and people who can sign in');
            for (const type of [ORDER, UNIT]) {
              const link = relation(`${type}_whose`);
              const design = {
                ...authored,
                relations: [
                  ...authored.relations!,
                  {
                    ...authored.relations!.find(
                      (one) => one.relationId === relation(`${ORDER}_customer`),
                    )!,
                    relationId: link,
                    sourceEntity: { targetId: entity(type) },
                    targetEntity: { targetId: person.entityId },
                  },
                ],
                roleReads: [
                  {
                    roleKey: role.roleKey,
                    entityId: entity(type),
                    ownRelationId: link,
                  },
                ],
              };
              assert.match(
                roleReadsProblem(design)?.rule ?? 'accepted',
                /cannot be kept to its own records of/u,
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
            const units = [
              await last.unit(FROM, THREE),
              await last.unit(FROM, FIVE),
            ];
            await last.move('agree');
            for (const [k, unit] of units.entries()) {
              await unit.move('agree');
              await unit.hold(s.pumps[k + 1]!);
              // A booking that was given back counts no more.
              await unit.cancel();
              const given = await ask(last.id);
              assert.match(
                given.parts
                  .find((part) => part.name === `Unit ${String(k + 1)}`)!
                  .said.join(),
                FOR_ONE,
              );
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
      },
      // Installed with it: what an order says is asked, not how it is set up.
      [
        ...NO_STOCK_STEPS,
        orderDates,
        kinds[0]!,
        askByKind('warn', false),
        price,
        deposit,
        goods,
        ...seen,
      ],
    );
  },
);

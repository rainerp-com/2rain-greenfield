// postgres-suite: postgres-879 (estimate 70 s)
/**
 * OUTSIDE-1-B3, the money: what “Try it” says the time of a chosen thing comes to
 * goes by the closest price; and whose price, whose thing and which company's never shows. Record types are
 * made up here and  by no code.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { billingPricingPlan } from '../../packages/canonical-model/src/billing-normalization.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { TIME_WHYS } from '../../packages/canonical-model/src/time-price-question.js';
import { billingPlansIn } from '../../packages/postgres-provider/src/billing-quote.js';
import { COMPANY } from '../agent/agent-world.js';
import { permissionGrant } from '../helpers/charge-so-far-reads.js';
import { DAY, HOUR, withHires } from '../helpers/rate-hires.js';
import {
  askerOf,
  buyer,
  lineFor,
  linesOf,
  manager,
  saidOf,
  SAYS,
} from '../helpers/try-price-world.js';
import {
  CAVILS,
  THING_OPTIONS,
  THING_TYPES,
} from '../helpers/try-things-design.js';
import {
  cad,
  FROM,
  openThings,
  thingLine,
} from '../helpers/try-things-world.js';

const N = 'northstar.app:';

test(
  'OUTSIDE-1-B3: the time of a chosen thing is told as it is billed',
  { timeout: 1_200_000 },
  (t) =>
    withHires(
      'try-price-things',
      THING_TYPES,
      false,
      async (w) => {
        const things = await openThings(w);
        const { ask, told, small, plain, seven, big, bare } = things;
        const everyday = askerOf(w, buyer);
        const { app, pool, world } = w;
        const { host, port, database } = pool.options;
        const asRuntime = new pg.Pool({
          host,
          port,
          database,
          user: 'north_star_runtime',
          max: 1,
        });
        // The database may stop first.
        asRuntime.on('error', () => undefined);
        t.after(() => asRuntime.end());
        await t.test(
          'no price is published: a reason, never 0.00',
          async () => {
            const shown = await ask(CAVILS, [thingLine(FROM, DAY, plain)]);
            assert.deepEqual(linesOf(shown), [
              `${SAYS.unsure} | ${TIME_WHYS.noPrice}`,
            ]);
            assert.doesNotMatch(JSON.stringify(shown), /0\.00|CAD/u);
          },
        );

        const { gold, own } = await things.prices();
        await t.test(
          'the closest price, worked out by hand; the fee beside it prices by nothing',
          async () => {
            for (const [one, customer, amount] of [
              [bare, '', '220.00'], // 3 x 70 for everyone, and 10
              [plain, '', '280.00'], // its kind, 90
              [seven, '', '310.00'], // itself, 100
              [big, '', '610.00'], // no price per day: one week
              [bare, gold, '190.00'], // the list, 60
              [plain, gold, '175.00'], // the list for its kind, 55
              [plain, own, '250.00'], // their own for its kind, 80
              [seven, own, '160.00'], // their own for it, 50
            ] as const)
              assert.equal(
                await told(CAVILS, one, 3 * DAY, customer),
                cad(amount),
              );
          },
        );
        await t.test(
          'without what it is priced by nothing is asked, nor by another spelling',
          async () => {
            const bareLine = await ask(CAVILS, [lineFor(FROM, 3 * DAY)]);
            assert.equal(bareLine!.problem?.at, 'lines.0.thing');
            assert.equal(bareLine!.said, undefined);
            // The list offers no other spelling, and no price is found by one.
            const typed = await ask(CAVILS, [thingLine(FROM, 3 * DAY, seven)], {
              customer: own.toUpperCase(),
            });
            assert.equal(typed!.problem?.at, 'customer');
            assert.equal(typed!.said, undefined);
          },
        );

        const said = async (asker: typeof ask, one: string, customer = '') => {
          const { at, ...rest } = saidOf(
            await asker(CAVILS, [thingLine(FROM, 3 * DAY, one)], {
              customer,
            }),
          );
          assert.ok(at);
          return JSON.stringify(rest);
        };
        await t.test(
          'the thing of another company, one that may not be read and one that is not there: one answer, no price',
          async () => {
            const other = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId: other,
              values: {
                [`${N}field.legal_entity_code`]: 'TP-B',
                [`${N}field.legal_entity_name`]: 'Company B',
                [`${N}field.legal_entity_is_default`]: false,
                [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const theirs = await world.invoke('custom_cavs_create', {
              recordId: randomUUID(),
              legalEntityId: other,
              relations: {},
              values: { [`${N}field.custom_cavs_name`]: 'Of company B' },
            });
            assert.equal(theirs.outcome, 'succeeded', JSON.stringify(theirs));
            const foreign = theirs.readBack!.recordId;
            const nobody = await said(ask, randomUUID());
            assert.doesNotMatch(nobody, /CAD|\d\.\d\d/u);
            assert.equal(await said(ask, foreign), nobody);
            // Of the right type, or not at all.
            assert.equal(await said(ask, small), nobody);
            const scope = await app.runtime.entry.run(buyer, (view) =>
              Promise.resolve({
                pool,
                tenant: view.tenantId,
                environment: view.environmentId,
              } as never),
            );
            await permissionGrant(scope, 'custom_cavs_read', true);
            try {
              assert.equal(await said(everyday, seven), nobody);
            } finally {
              await permissionGrant(scope, 'custom_cavs_read', false);
            }
            assert.match(await said(everyday, seven), /CAD 310\.00/u);

            // The database by itself, whoever calls it.
            await assert.rejects(
              terms([foreign]),
              /BILLING_PRICED_ITEM_INVALID/u,
            );
            await assert.rejects(
              terms([small]),
              /BILLING_PRICED_ITEM_INVALID/u,
            );
            await assert.rejects(
              terms([seven, randomUUID()]),
              /BILLING_PRICED_ITEM_INVALID/u,
            );
            // Of a rule by a kind alone nothing else would find it out.
            const work = await world.invoke('custom_work_create', {
              recordId: randomUUID(),
              legalEntityId: other,
              relations: {},
              values: { [`${N}field.custom_work_name`]: 'Of company B' },
            });
            assert.equal(work.outcome, 'succeeded', JSON.stringify(work));
            await assert.rejects(
              terms(
                [work.readBack!.recordId],
                own,
                'billing_quote_terms_of',
                'visits',
              ),
              /BILLING_PRICED_ITEM_INVALID/u,
              'a kind of another company is priced',
            );
          },
        );

        /** The new read, or the one of a record, as the manager. */
        async function terms(
          ids: readonly string[],
          customer: string = own,
          read = 'billing_quote_terms_of',
          type = 'cavils',
        ) {
          return app.runtime.entry.run(manager, (view) =>
            withTrustedRequestRead(
              asRuntime,
              trustedContextForRequestRuntimeView(view),
              async (client) => {
                const plan = billingPlansIn(
                  view.projections.surface.payload,
                ).find(
                  ({ bindings }) =>
                    bindings?.quoteQueryId.includes(type) && bindings.pricedBy,
                )!;
                return (
                  await client.query<{
                    tables: {
                      version: string;
                      selector: Record<string, string>;
                    }[];
                    assignments: unknown[];
                    item: string;
                    item_group: string | null;
                  }>(`SELECT * FROM platform.${read}($1,$2,$3,$4,$5,$6)`, [
                    view.release.releaseId,
                    COMPANY,
                    canonicalize(billingPricingPlan(plan as never)),
                    ids,
                    ids.map(() => customer),
                    ids.map(() => '2026-06-01T15:00:00Z'),
                  ])
                ).rows;
              },
            ),
          );
        }
        await t.test(
          'the database gives a thing the prices its record gets, and none of another customer',
          async () => {
            for (const [customer, starts] of [
              [own, '2027-02-01T09:00'],
              [gold, '2027-03-01T09:00'],
            ] as const) {
              const saved = await w.hire(CAVILS, starts, 3, customer);
              saved.next.unit = seven;
              await saved.book();
              const [byRecord] = await terms(
                [saved.recordId],
                customer,
                'billing_quote_terms_for',
              );
              const [byThing] = await terms([seven], customer);
              assert.ok(byRecord!.tables.length >= 4);
              for (const part of [
                'tables',
                'assignments',
                'item',
                'item_group',
              ] as const)
                assert.deepEqual(
                  byThing![part],
                  byRecord![part],
                  `${part} of a thing are not those of its record`,
                );
              for (const { selector } of byThing!.tables)
                assert.ok(
                  selector.customerId === undefined ||
                    selector.customerId === customer,
                  'the price of another customer',
                );
            }
            assert.equal((await terms([seven], gold))[0]!.item_group, small);
          },
        );
        await t.test('25 lines at once, and how long they take', async () => {
          const lines = Array.from({ length: 25 }, (_, at) =>
            thingLine(
              FROM,
              (at + 1) * 17 * HOUR,
              [plain, seven, big, bare][at % 4]!,
            ),
          );
          await ask(CAVILS, lines);
          const from = performance.now();
          const shown = await ask(CAVILS, lines);
          t.diagnostic(`25 lines: ${(performance.now() - from).toFixed(0)} ms`);
          assert.ok(linesOf(shown).every((one) => /^CAD /u.test(one)));
        });
      },
      { installed: true, ...THING_OPTIONS },
    ),
);

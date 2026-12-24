// postgres-suite: postgres-274 (estimate 150 s)
/**
 * PRICE-FORMS-2 on PostgreSQL, over the web server a person uses: a price for
 * one customer, a price on a list and a list given to a customer, posted as
 * the record page posts them, and what is then charged. Each case is one
 * harm: one customer's price charged to another, a price confirmed for
 * somebody else than it is stored for, a person without the permission
 * entering one, a reason shown that is not the price charged, and a price
 * that changed after the review charged without a new review.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const SURFACE = `${NS}surface.custom_service_order_detail`;
const field = (local: string) => `${NS}field.custom_${local}`;
const ZONE = 'America/Edmonton';
const example = JSON.parse(
  readFileSync('apps/api/scripts/examples/service-billing.json', 'utf8'),
) as Record<string, unknown>;
const at = (days: number) => {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + days * 86_400_000));
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${day}T09:00`,
    zone: ZONE,
  };
};
const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ');
/** The hidden and typed controls of the form holding `marker`. */
const controls = (html: string, marker: string) => {
  const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
    .map((m) => m[0])
    .find((f) => f.includes(marker));
  assert.ok(form, `no form with ${marker}: ${words(html).slice(0, 1500)}`);
  return Object.fromEntries(
    [...form.matchAll(/<input[^>]*name="([^"]+)"[^>]*>/gu)].map((m) => [
      m[1]!,
      /value="([^"]*)"/u.exec(m[0])?.[1]?.replace(/&quot;/gu, '"') ?? '',
    ]),
  );
};

test(
  'PRICE-FORMS-2: a customer’s own price and price lists by form; the reason shown is the price charged; a changed price is reviewed again',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'customer-price-form',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customer-price-form',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const change = await opened.service.draft(example, 'visualBuilder');
          assert.ok(change.status === 'drafted', JSON.stringify(change));
          await opened.service.approve(change.patchId);
          assert.equal(
            (await opened.service.activate(change.patchId)).status,
            'activated',
          );
          const world = worldOver(app.runtime, String(connection.database));
          const create = async (
            operation: string,
            input: Record<string, ImmutableJsonValue>,
          ) => {
            const result = await world.invoke(operation, {
              recordId: randomUUID(),
              ...input,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const clientOf = (name: string) =>
            create('custom_client_create', {
              relations: {},
              values: { [field('client_name')]: name },
            });
          const orderOf = (
            name: string,
            client: string,
            starts: object = at(-3),
            ends: object = at(-1),
          ) =>
            create('custom_service_order_create', {
              legalEntityId: COMPANY,
              values: {
                [field('service_order_name')]: name,
                [field('service_order_currency')]: 'CAD',
                [field('service_order_starts_at')]:
                  starts as ImmutableJsonValue,
                [field('service_order_ends_at')]: ends as ImmutableJsonValue,
              },
              relations: {
                [`${NS}relation.custom_service_order_client`]: client,
              },
            });
          const harbour = await clientOf('Harbour Clinic');
          const lakeside = await clientOf('Lakeside School');
          const first = await orderOf('Harbour one', harbour);
          const second = await orderOf('Harbour two', harbour);
          const other = await orderOf('Lakeside one', lakeside);
          const third = await orderOf('Harbour three', harbour);

          type Actor = 'manager' | 'buyer';
          const cookie = (actor: Actor) => `northstar-demo-actor=${actor}`;
          const urlOf = (order: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', SURFACE);
            url.searchParams.set('record', order);
            url.searchParams.set(
              `${NS}parameter.custom_service_order_get_legal_entity_scope`,
              COMPANY,
            );
            url.searchParams.set('prices', '1');
            return url;
          };
          const get = async (order: string, actor: Actor = 'manager') =>
            (
              await fetch(urlOf(order), { headers: { cookie: cookie(actor) } })
            ).text();
          const post = async (
            order: string,
            values: Record<string, string>,
            actor: Actor = 'manager',
          ) => {
            const url = urlOf(order);
            const answer = await fetch(url, {
              method: 'POST',
              redirect: 'manual',
              headers: { origin: url.origin, cookie: cookie(actor) },
              body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
          };
          type Kind = 'base' | 'own' | 'list' | 'assign';
          const review = async (
            order: string,
            kind: Kind,
            typed: {
              amount?: string;
              list?: string;
              from?: string;
              until?: string;
            },
            actor: Actor = 'manager',
          ) => {
            const form = controls(
              await get(order),
              kind === 'base'
                ? 'Review service-day price<'
                : `name="priceKind" value="${kind}"`,
            );
            return post(
              order,
              {
                ...form,
                ...(typed.amount !== undefined && {
                  priceAmount0: typed.amount,
                }),
                ...(typed.list !== undefined && { priceList: typed.list }),
                priceFrom: typed.from ?? '2026-01-01',
                ...(typed.until !== undefined && { priceUntil: typed.until }),
              },
              actor,
            );
          };
          const confirm = (order: string, html: string) =>
            post(order, controls(html, 'confirmationGrant'));
          const publish = async (...args: Parameters<typeof review>) => {
            const shown = await review(...args);
            assert.equal(shown.status, 200, words(shown.html));
            assert.equal((await confirm(args[0], shown.html)).status, 303);
            return words(shown.html);
          };
          const tenant = [app.runtime.identity.tenantId];
          const published = async () =>
            (
              await pool.query<{ whom: string; price: string }>(
                `SELECT coalesce(selector->>'customerId',selector->>'listId','everyone') AS whom,
                        body->'values'->>'daily' AS price
                   FROM platform.billing_rate_tables WHERE tenant_id=$1 ORDER BY published_at`,
                tenant,
              )
            ).rows.map(({ whom, price }) => [whom, price]);
          const given = async () =>
            (
              await pool.query<{ customer: string; list: string }>(
                'SELECT customer_id AS customer, list_id AS list FROM platform.billing_list_assignments WHERE tenant_id=$1 ORDER BY published_at',
                tenant,
              )
            ).rows.map(({ customer, list }) => [customer, list]);
          const charged = async () =>
            (
              await pool.query<{ record: string; cents: string }>(
                `SELECT s.service_record::text AS record, l.cents::text AS cents
                   FROM platform.billing_charge_lines l
                   JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                  WHERE l.tenant_id=$1`,
                tenant,
              )
            ).rows.map(({ record, cents }) => [record, cents]);
          /** Generate charges, up to its review. */
          const generate = async (order: string) => {
            const launch = {
              compositionAction: `${NS}action.custom_service_order_billing_generate`,
            };
            const task = await post(order, launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
              task.html,
            )?.[1];
            assert.ok(taskToken, words(task.html).slice(-900));
            const press = (html: string) => {
              const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
                html,
              )?.[1];
              assert.ok(preparedId, words(html).slice(-900));
              return post(order, {
                ...launch,
                taskToken,
                preparedId,
                taskStage: 'confirm',
              });
            };
            const shown = await post(order, {
              ...launch,
              taskToken,
              taskStage: 'prepare',
            });
            return { html: shown.html, press };
          };
          const total = async (order: string) =>
            /Total CAD ([\d.]+)\./u.exec(
              words((await generate(order)).html),
            )?.[1];

          await publish(first, 'base', { amount: '45' });

          await t.test(
            'a customer’s own price names the customer and is stored for that customer',
            async () => {
              const shown = await review(first, 'own', { amount: '40' });
              assert.equal(shown.status, 200, words(shown.html));
              assert.match(
                words(shown.html),
                /Publish CAD 40\.00 per day for service-day, for Harbour Clinic only, from 2026-01-01\? .*not only this one, and for no other customer\. For a period that starts on 2026-01-01, this customer is charged CAD 40\.00 per day, because a price of their own comes before any price list/u,
              );
              assert.deepEqual(
                await published(),
                [['everyone', '45']],
                'a review published',
              );
              assert.equal((await confirm(first, shown.html)).status, 303);
              // The same page confirmed again is the same one price.
              await confirm(first, shown.html);
              assert.deepEqual(await published(), [
                ['everyone', '45'],
                [harbour, '40'],
              ]);
            },
          );

          await t.test(
            'it is charged on that customer’s other records and on nobody else’s',
            async () => {
              assert.equal(await total(second), '80.00');
              assert.equal(
                await total(other),
                '90.00',
                'one customer’s price was charged to another',
              );
              assert.match(
                words(await get(second)),
                /this customer is charged CAD 40\.00 per day, because a price of their own/u,
              );
              assert.match(
                words(await get(other)),
                /this customer is charged CAD 45\.00 per day, because they have no price of their own/u,
              );
              assert.doesNotMatch(words(await get(other)), /CAD 40\.00/u);
            },
          );

          await t.test(
            'a list’s price waits until the list is given; then it is charged and says so',
            async () => {
              const list = await publish(other, 'list', {
                amount: '30',
                list: ' gold ',
              });
              assert.match(
                list,
                /on price list GOLD, .*Lakeside School has not been given this list\. For a period .* charged CAD 45\.00 per day/u,
              );
              assert.equal(await total(other), '90.00');
              const give = await publish(other, 'assign', { list: 'Gold' });
              assert.match(
                give,
                /Give Lakeside School price list GOLD for service-day, from 2026-01-01\? .*If price list GOLD has a price for this rule/u,
              );
              assert.deepEqual(await given(), [[lakeside, 'GOLD']]);
              assert.match(
                words(await get(other)),
                /this customer is charged CAD 30\.00 per day, because they have no price of their own and price list GOLD/u,
              );
              assert.equal(await total(other), '60.00');
              assert.equal(await total(second), '80.00');
            },
          );

          await t.test(
            'the list given last comes first, and one with no price says so',
            async () => {
              await publish(other, 'assign', { list: 'SILVER' });
              assert.match(
                words(await get(other)),
                /Price list SILVER 2026-01-01 Given to this customer; the list has no price for this rule yet/u,
              );
              assert.equal(await total(other), '60.00');
              await publish(other, 'list', { amount: '35', list: 'SILVER' });
              assert.equal(await total(other), '70.00');
              await publish(other, 'assign', { list: 'GOLD' });
              assert.equal(await total(other), '60.00');
            },
          );

          await t.test(
            'a price cannot be confirmed after the record was edited',
            async () => {
              const before = await published();
              const shown = await review(third, 'own', { amount: '1' });
              assert.equal(shown.status, 200, words(shown.html));
              const revision = Number(
                controls(shown.html, 'confirmationGrant').expectedRevision,
              );
              const moved = await world.invoke('custom_service_order_update', {
                recordId: third,
                expectedRevision: revision,
                patch: { [field('service_order_name')]: 'Edited since' },
              });
              assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
              assert.notEqual((await confirm(third, shown.html)).status, 303);
              assert.deepEqual(await published(), before);
            },
          );

          await t.test(
            'the record shows the stored price in words, and no form offers its text',
            async () => {
              const url = urlOf(first);
              url.searchParams.delete('prices');
              const html = await (
                await fetch(url, { headers: { cookie: cookie('manager') } })
              ).text();
              assert.match(
                words(html),
                /Last entered here: CAD 40\.00 per day for this record’s customer, from 2026-01-01\./u,
              );
              assert.doesNotMatch(html, /billing-rate-table|planDigest/u);
              assert.doesNotMatch(
                words(await get(first)),
                /(?:Override|Assign) price|Publish prices/u,
                'a bare command beside the forms publishes what it does not show',
              );
            },
          );

          await t.test(
            'a list that is not a name, or a last day before the first, is refused in words',
            async () => {
              const before = [await published(), await given()];
              const unnamed = await review(other, 'assign', { list: '"{}' });
              assert.equal(unnamed.status, 422);
              assert.match(words(unnamed.html), /Name the price list/u);
              const form = controls(
                await get(other),
                'name="priceKind" value="own"',
              );
              const ended = await post(other, {
                ...form,
                priceAmount0: '5',
                priceFrom: '2026-02-01',
                priceUntil: '2026-01-31',
              });
              assert.equal(ended.status, 422);
              assert.match(words(ended.html), /before the first day/u);
              assert.deepEqual([await published(), await given()], before);
            },
          );

          await t.test(
            'a price that changed after the review is not charged until it is reviewed',
            async () => {
              const reviewed = await generate(other);
              assert.match(words(reviewed.html), /Total CAD 60\.00\./u);
              // Entered from another record, so this one did not change.
              await publish(first, 'list', { amount: '20', list: 'GOLD' });
              const answer = await reviewed.press(reviewed.html);
              assert.deepEqual(
                await charged(),
                [],
                'a changed price was charged without a new review',
              );
              assert.match(
                words(answer.html),
                /has changed since you reviewed it\. Nothing was done\. .*Total CAD 40\.00\./u,
              );
              // The first review's button no longer confirms anything.
              await reviewed.press(reviewed.html);
              assert.deepEqual(await charged(), []);
              const done = await reviewed.press(answer.html);
              assert.match(words(done.html), /Generate charges: done/u);
              assert.deepEqual(await charged(), [[other, '4000']]);
              await reviewed.press(answer.html);
              assert.deepEqual(await charged(), [[other, '4000']]);
            },
          );

          // The review's B1: a price with a last day. The two days charged on
          // each record are in 2026, so the test does not depend on today.
          const on = (civil: string) => ({
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${civil}T09:00`,
            zone: ZONE,
          });
          const during = (name: string, client: string) =>
            orderOf(name, client, on('2026-02-10'), on('2026-02-12'));
          const afterwards = (name: string, client: string) =>
            orderOf(name, client, on('2026-03-02'), on('2026-03-04'));
          const offer = { from: '2026-02-01', until: '2026-02-28' };

          await t.test(
            'a customer’s price with a last day says what is charged after it, and that is charged',
            async () => {
              const bayview = await clientOf('Bayview Hall');
              const february = await during('Bayview February', bayview);
              const march = await afterwards('Bayview March', bayview);
              await publish(march, 'own', { amount: '40' });
              const shown = await publish(march, 'own', {
                amount: '30',
                ...offer,
              });
              assert.match(
                shown,
                /starts on 2026-02-01, this customer is charged CAD 30\.00 per day, .* For a period that starts on or after 2026-03-01, this customer is charged CAD 45\.00 per day, because they have no price of their own and no price list with a price, so the price for everyone applies\. The earlier CAD 40\.00 per day does not come back\./u,
                'the review hides what is charged after the last day',
              );
              const page = words(await get(march));
              assert.match(
                page,
                /this customer is charged CAD 45\.00 per day, because they have no price of their own/u,
              );
              assert.match(
                page,
                /This customer 2026-02-01 2026-02-28 CAD 30\.00 per day This customer 2026-01-01 2026-01-31, then replaced CAD 40\.00 per day/u,
              );
              assert.equal(await total(february), '60.00');
              const reviewed = await generate(march);
              assert.match(words(reviewed.html), /Total CAD 90\.00\./u);
              await reviewed.press(reviewed.html);
              assert.deepEqual(
                (await charged()).filter(([record]) => record === march),
                [[march, '9000']],
              );
              // A new list is compared with what applies, not with the ended
              // price's older one.
              const given = await review(march, 'assign', {
                list: 'ELM',
                from: '2026-03-01',
              });
              assert.match(
                words(given.html),
                /If price list ELM has a price for this rule/u,
              );
            },
          );

          await t.test(
            'a price entered from an earlier day than one already published says when that one takes over',
            async () => {
              const order = await during(
                'Delta February',
                await clientOf('Delta Museum'),
              );
              await publish(order, 'own', { amount: '40', from: '2026-03-01' });
              const own = words(
                (await review(order, 'own', { amount: '30' })).html,
              );
              assert.match(
                own,
                /For a period that starts on or after 2026-03-01, this customer is charged CAD 40\.00 per day, because a price of their own/u,
              );
              assert.match(own, /2026-02-28, then replaced/u);
              assert.doesNotMatch(own, /No end/u);
              const everyone = words(
                (
                  await review(order, 'base', {
                    amount: '44',
                    from: '2025-06-01',
                  })
                ).html,
              );
              assert.match(
                everyone,
                /For a period that starts on or after 2026-01-01, the price already published for that day takes over: CAD 45\.00 per day\./u,
              );
            },
          );

          await t.test(
            'a list given again with a last day, and a list price with one, say what follows',
            async () => {
              const cedar = await clientOf('Cedar Gallery');
              const february = await during('Cedar February', cedar);
              const march = await afterwards('Cedar March', cedar);
              await publish(march, 'list', { amount: '25', list: 'SPRING' });
              await publish(march, 'assign', { list: 'SPRING' });
              assert.equal(await total(march), '50.00');
              // Harbour does not hold the list; what is said is for those who do.
              const listed = words(
                (
                  await review(first, 'list', {
                    amount: '22',
                    list: 'SPRING',
                    ...offer,
                  })
                ).html,
              );
              assert.match(
                listed,
                /For a period that starts on or after 2026-03-01, a customer with only this price list is charged CAD 45\.00 per day/u,
              );
              assert.match(
                listed,
                /Prices already on price list SPRING are shown only once Harbour Clinic has the list/u,
              );
              const held = words(
                (
                  await review(march, 'list', {
                    amount: '22',
                    list: 'SPRING',
                    ...offer,
                  })
                ).html,
              );
              assert.match(
                held,
                /For a period that starts on or after 2026-03-01, this customer is charged CAD 45\.00 per day, .* The earlier CAD 25\.00 per day does not come back\./u,
              );
              const given = await publish(march, 'assign', {
                list: 'SPRING',
                ...offer,
              });
              assert.match(
                given,
                /starts on 2026-02-01, this customer is charged CAD 25\.00 per day, .* For a period that starts on or after 2026-03-01, this customer is charged CAD 45\.00 per day, .* Having been given price list SPRING earlier does not bring it back\./u,
              );
              assert.match(
                words(await get(march)),
                /Price list SPRING 2026-01-01 2026-01-31, then replaced Given to this customer/u,
              );
              assert.equal(await total(february), '50.00');
              assert.equal(await total(march), '90.00');
              // A list new to the customer whose prices are not shown yet.
              const fresh = words(
                (await review(march, 'assign', { list: 'ELM', ...offer })).html,
              );
              assert.match(
                fresh,
                /If price list ELM has a price for this rule, .* For a period that starts on or after 2026-03-01, this customer is charged CAD 45\.00 per day/u,
              );
            },
          );

          await t.test(
            'a retry after a try that did nothing is reviewed again when the price changed, and charged once',
            async () => {
              const fern = await clientOf('Fern Library');
              const order = await afterwards('Fern March', fern);
              const mine = async () =>
                (await charged()).filter(([record]) => record === order);
              const reviewed = await generate(order);
              assert.match(words(reviewed.html), /Total CAD 90\.00\./u);
              const launch = {
                compositionAction: `${NS}action.custom_service_order_billing_generate`,
              };
              const token = /name="taskToken" value="([^"]+)"/u.exec(
                reviewed.html,
              )![1]!;
              const retry = () =>
                post(order, {
                  ...launch,
                  taskToken: token,
                  taskStage: 'retry',
                });
              // The first try fails inside the database and writes nothing.
              await pool.query(`CREATE FUNCTION public.pf2_down() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'down'; END $$;
                CREATE TRIGGER pf2_down BEFORE INSERT ON platform.billing_charge_lines FOR EACH ROW EXECUTE FUNCTION public.pf2_down()`);
              const failed = await reviewed.press(reviewed.html);
              assert.match(failed.html, /value="retry"/u);
              await pool.query(
                'DROP TRIGGER pf2_down ON platform.billing_charge_lines; DROP FUNCTION public.pf2_down()',
              );
              const other = await afterwards('Fern other', fern);
              await publish(other, 'own', { amount: '50' });
              const again = await retry();
              assert.deepEqual(
                await mine(),
                [],
                'a retry charged a price nobody reviewed',
              );
              assert.match(
                words(again.html),
                /has changed since you reviewed it\. Nothing was done\. .*Total CAD 100\.00\./u,
              );
              const done = await reviewed.press(again.html);
              assert.match(words(done.html), /Generate charges: done/u);
              assert.deepEqual(await mine(), [[order, '10000']]);
              await retry();
              assert.deepEqual(await mine(), [[order, '10000']]);
              // A try that did commit is known by its own request key, and only
              // by that one: it is replayed, never reviewed as something new.
              const key = (
                await pool.query<{ key: string }>(
                  `SELECT r.idempotency_key::text AS key FROM platform.semantic_operation_receipts r
                    WHERE r.tenant_id=$1 AND r.action_id=$2 ORDER BY r.recorded_at DESC LIMIT 1`,
                  [
                    ...tenant,
                    `${NS}operation.custom_service_order_billing_generate`,
                  ],
                )
              ).rows[0]!.key;
              const revised = Number(
                controls(await get(order), 'name="priceKind" value="own"')
                  .expectedRevision,
              );
              const retried = (retryOf: string) =>
                app.runtime.entry.run(
                  { headers: { cookie: cookie('manager') } },
                  (view) =>
                    app.runtime.operationGateway.previewTaskStep(
                      view,
                      `${NS}operation.custom_service_order_billing_generate`,
                      {
                        recordId: order,
                        expectedRevision: revised,
                        company: COMPANY,
                        retryOf,
                      },
                    ),
                );
              assert.equal(
                await retried(key),
                null,
                'a committed try is taken for one that did nothing',
              );
              assert.equal((await retried(randomUUID()))?.kind, 'preview');
            },
          );

          await t.test(
            'a list given after the review makes an older page review again',
            async () => {
              const quay = await clientOf('Quay West');
              const one = await orderOf('Quay one', quay);
              const two = await orderOf('Quay two', quay);
              const older = await review(one, 'assign', { list: 'GOLD' });
              assert.equal(older.status, 200, words(older.html));
              await publish(two, 'assign', { list: 'SILVER' });
              const before = await given();
              const answer = await confirm(one, older.html);
              assert.equal(answer.status, 422);
              assert.match(
                words(answer.html),
                /published since this review.*Nothing was published/u,
              );
              assert.deepEqual(await given(), before);
            },
          );

          await t.test(
            'a person without the price permission is offered none of the forms, and posted ones change nothing',
            async () => {
              const revision = async () =>
                controls(await get(first), 'name="priceKind" value="own"')
                  .expectedRevision;
              const before = [await published(), await given()];
              const unedited = await revision();
              const forms = Object.fromEntries(
                await Promise.all(
                  (['own', 'list', 'assign'] as const).map(async (kind) => [
                    kind,
                    controls(
                      await get(first),
                      `name="priceKind" value="${kind}"`,
                    ),
                  ]),
                ),
              ) as Record<string, Record<string, string>>;
              const buyer = await app.runtime.entry.run(
                { headers: { cookie: cookie('buyer') } },
                async (view) => view.principalId,
              );
              await pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
                  WHERE g.tenant_id=$1 AND g.permission_id=$3 AND g.revoked_at IS NULL AND g.role_id IN (
                    SELECT role_id FROM platform.current_policy_memberships
                     WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL)`,
                [
                  ...tenant,
                  buyer,
                  `${NS}permission.custom_service_order_billing_publish`,
                ],
              );
              const page = await get(first, 'buyer');
              assert.match(words(page), /Harbour one/u);
              assert.doesNotMatch(page, /name="priceKind"/u);
              for (const [kind, form] of Object.entries(forms)) {
                const refused = await post(
                  first,
                  {
                    ...form,
                    ...(kind !== 'assign' && { priceAmount0: '1' }),
                    ...(kind !== 'own' && { priceList: 'GOLD' }),
                    priceFrom: '2026-01-01',
                  },
                  'buyer',
                );
                assert.equal(refused.status, 403, kind);
              }
              assert.deepEqual([await published(), await given()], before);
              assert.equal(
                await revision(),
                unedited,
                'a refused price edited the record',
              );
              // Prices the person may not read are never called "no customer".
              await pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
                  WHERE g.tenant_id=$1 AND g.permission_id=$3 AND g.revoked_at IS NULL AND g.role_id IN (
                    SELECT role_id FROM platform.current_policy_memberships
                     WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL)`,
                [
                  ...tenant,
                  buyer,
                  `${NS}permission.custom_service_order_billing_quote`,
                ],
              );
              const unread = words(await get(first, 'buyer'));
              assert.match(
                unread,
                /The prices for this record’s customer could not be read, or you may not see them/u,
              );
              assert.doesNotMatch(unread, /names no customer/u);
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

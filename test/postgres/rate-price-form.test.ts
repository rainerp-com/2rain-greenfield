// postgres-suite: postgres-186 (estimate 150 s)
/**
 * RENTAL-FORMS-1 on PostgreSQL, over the web server a person uses: the price
 * form of a record a rate plan bills, and the charge preview, posted as the
 * page posts them. Each case is one harm: a person without the price
 * permission publishing one, a price published at another amount than the
 * page showed, one published twice, a preview that writes or differs from
 * what is charged, and the same period charged twice.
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
const ORDER = `${NS}entity.custom_service_order`;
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
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gu, ' ')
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
  'RENTAL-FORMS-1: a price is published once, at the amount shown, by a person who may; the charge preview is what is charged, once',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'rate-price-form',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'rate-price-form',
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
          const client = await create('custom_client_create', {
            relations: {},
            values: { [field('client_name')]: 'Harbour Clinic' },
          });
          const order = await create('custom_service_order_create', {
            legalEntityId: COMPANY,
            values: {
              [field('service_order_name')]: 'Call-out',
              [field('service_order_currency')]: 'CAD',
              [field('service_order_starts_at')]: at(-3),
              [field('service_order_ends_at')]: at(-1),
            },
            relations: {
              [`${NS}relation.custom_service_order_client`]: client,
            },
          });

          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', SURFACE);
          url.searchParams.set('record', order);
          url.searchParams.set(
            `${NS}parameter.custom_service_order_get_legal_entity_scope`,
            COMPANY,
          );
          url.searchParams.set('prices', '1');
          type Actor = 'manager' | 'buyer';
          const cookie = (actor: Actor) => `northstar-demo-actor=${actor}`;
          const get = async (actor: Actor = 'manager') =>
            (await fetch(url, { headers: { cookie: cookie(actor) } })).text();
          const post = async (
            values: Record<string, string>,
            actor: Actor = 'manager',
          ) => {
            const answer = await fetch(url, {
              method: 'POST',
              redirect: 'manual',
              headers: { origin: url.origin, cookie: cookie(actor) },
              body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
          };
          const published = async () =>
            (
              await pool.query<{ price: string; from: string }>(
                `SELECT body->'values'->>'daily' AS price,
                        to_char(effective_from AT TIME ZONE $2,'YYYY-MM-DD') AS "from"
                   FROM platform.billing_rate_tables WHERE tenant_id=$1 ORDER BY published_at`,
                [app.runtime.identity.tenantId, ZONE],
              )
            ).rows;
          const review = async (amount: string, from = '2026-01-01') => {
            const form = controls(await get(), 'name="priceAmount0"');
            return post({ ...form, priceAmount0: amount, priceFrom: from });
          };
          const stored = async () =>
            (
              await pool.query<{ lines: string }>(
                'SELECT count(*)::text AS lines FROM platform.billing_charge_lines WHERE tenant_id=$1',
                [app.runtime.identity.tenantId],
              )
            ).rows[0]!.lines;
          const coverage = async () =>
            (
              await pool.query<{ rows: string }>(
                'SELECT count(*)::text AS rows FROM platform.billing_service_coverage WHERE tenant_id=$1',
                [app.runtime.identity.tenantId],
              )
            ).rows[0]!.rows;
          const generate = async () => {
            const launch = {
              compositionAction: `${NS}action.custom_service_order_billing_generate`,
            };
            const task = await post(launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
              task.html,
            )?.[1];
            assert.ok(taskToken, words(task.html).slice(-900));
            const shown = await post({
              ...launch,
              taskToken,
              taskStage: 'prepare',
            });
            return {
              shown: words(shown.html),
              confirm: async () => {
                const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
                  shown.html,
                )?.[1];
                assert.ok(preparedId, words(shown.html).slice(-900));
                return words(
                  (
                    await post({
                      ...launch,
                      taskToken,
                      preparedId,
                      taskStage: 'confirm',
                    })
                  ).html,
                );
              },
            };
          };

          await t.test(
            'no price yet: the preview says so, with nothing to confirm',
            async () => {
              assert.match(words(await get()), /No price is published yet/u);
              const { shown } = await generate();
              assert.match(
                shown,
                /rate plan “service-day” cannot be drafted: no price is published for it yet/u,
              );
              assert.doesNotMatch(shown, /Confirm Generate charges/u);
            },
          );

          await t.test(
            'an amount that is not one is refused in words, and nothing is stored',
            async () => {
              const refused = await review('45,00');
              assert.equal(refused.status, 422);
              assert.match(words(refused.html), /per day as a number/u);
              assert.deepEqual(await published(), []);
            },
          );

          await t.test(
            'a person without the price permission sees no form, and a posted one changes nothing',
            async () => {
              // The buyer may read and edit service orders, and nothing more.
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants
                 (tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT r.tenant_id,r.environment_id,r.role_id,p.permission,$3
                 FROM platform.current_policy_roles r
                 JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
                 CROSS JOIN unnest($2::text[]) AS p(permission)
                WHERE r.tenant_id=$1 AND r.revoked_at IS NULL AND m.revoked_at IS NULL
                  AND m.principal_id=$4
                  AND NOT EXISTS (SELECT FROM platform.current_policy_permission_grants g
                    WHERE (g.tenant_id,g.environment_id,g.role_id,g.permission_id,g.resource_id)
                      =(r.tenant_id,r.environment_id,r.role_id,p.permission,$3) AND g.revoked_at IS NULL)`,
                [
                  app.runtime.identity.tenantId,
                  [
                    `${NS}permission.custom_service_order_read`,
                    `${NS}permission.custom_service_order_update`,
                    `${NS}permission.custom_client_read`,
                  ],
                  ORDER,
                  await app.runtime.entry.run(
                    { headers: { cookie: cookie('buyer') } },
                    async (view) => view.principalId,
                  ),
                ],
              );
              const page = words(await get('buyer'));
              assert.match(page, /Call-out/u, 'the buyer can open the order');
              assert.match(page, /needs a permission you do not have/u);
              assert.doesNotMatch(page, /Review service-day price/u);
              const revision = async () =>
                (await world.read(
                  'custom_service_order_get',
                  order,
                )) as unknown;
              const before = JSON.stringify(await revision());
              const form = controls(await get(), 'name="priceAmount0"');
              const refused = await post(
                { ...form, priceAmount0: '1.00', priceFrom: '2026-01-01' },
                'buyer',
              );
              assert.equal(refused.status, 403);
              assert.deepEqual(
                await published(),
                [],
                'a person without the price permission published a price',
              );
              assert.equal(
                JSON.stringify(await revision()),
                before,
                'a refused price was stored on the order',
              );
            },
          );

          await t.test(
            'the page shows the stored amount; only that amount can be confirmed, once',
            async () => {
              const first = await review('45');
              assert.equal(first.status, 200, words(first.html));
              assert.match(
                words(first.html),
                /Publish CAD 45\.00 per day for service-day, from 2026-01-01\?/u,
              );
              assert.deepEqual(await published(), [], 'a review published');
              const early = controls(first.html, 'confirmationGrant');
              // Someone reviews another amount on the same order meanwhile.
              const second = await review('50');
              const later = controls(second.html, 'confirmationGrant');
              const stale = await post(early);
              assert.notEqual(stale.status, 303);
              assert.deepEqual(
                await published(),
                [],
                'the first page published an amount it did not show',
              );
              // A grant moved onto the other revision is no confirmation.
              const moved = await post({
                ...early,
                expectedRevision: later.expectedRevision!,
              });
              assert.notEqual(moved.status, 303);
              assert.deepEqual(await published(), []);
              assert.equal((await post(later)).status, 303);
              assert.deepEqual(await published(), [
                { price: '50', from: '2026-01-01' },
              ]);
              // The same page confirmed again is the same one price.
              await post(later);
              assert.equal(
                (await published()).length,
                1,
                'one confirmation published two prices',
              );
            },
          );

          await t.test(
            'a later price follows the first, which stays as it was',
            async () => {
              const next = await review('45.00', '2026-02-01');
              await post(controls(next.html, 'confirmationGrant'));
              assert.deepEqual(await published(), [
                { price: '50', from: '2026-01-01' },
                { price: '45.00', from: '2026-02-01' },
              ]);
              assert.match(
                words(await get()),
                /2026-02-01 CAD 45\.00 per day 2026-01-01 CAD 50\.00 per day/u,
              );
            },
          );

          await t.test(
            'the preview writes nothing and is exactly what is drafted, once',
            async () => {
              const preview = await generate();
              assert.match(
                preview.shown,
                /Total CAD 90\.00\. Price rule From To Amount service-day \d{4}-\d{2}-\d{2} 09:00 \d{4}-\d{2}-\d{2} 09:00 CAD 90\.00/u,
              );
              assert.deepEqual(
                [await stored(), await coverage()],
                ['0', '0'],
                'the preview wrote',
              );
              assert.match(await preview.confirm(), /Generate charges: done/u);
              const { rows } = await pool.query<{ cents: string }>(
                'SELECT cents::text AS cents FROM platform.billing_charge_lines WHERE tenant_id=$1',
                [app.runtime.identity.tenantId],
              );
              assert.deepEqual(
                rows,
                [{ cents: '9000' }],
                'the drafted amount is not the previewed one',
              );
              const again = await generate();
              assert.match(again.shown, /Nothing new to charge\./u);
              assert.match(await again.confirm(), /Generate charges: done/u);
              assert.equal(
                await stored(),
                '1',
                'the same period was charged twice',
              );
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

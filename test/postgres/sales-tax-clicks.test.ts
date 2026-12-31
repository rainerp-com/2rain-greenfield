// postgres-suite: postgres-577 (estimate 200 s)
/**
 * SALES-TAX-T2 clicked in a real browser on the shipped application: from a
 * company with nothing in it to one whose bills could be taxed, a rate typed
 * wrong and entered again, a planned rate that goes out of use, two people at
 * once, a person for one company, a person without the right, and a phone.
 * Every rate, name and number is invented: tax A 10 %, tax B 4 %.
 */
import { calledAct } from '../helpers/books-act-press.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test, { type TestContext } from 'node:test';

import { chromium, type Page } from '@playwright/test';
import pg from 'pg';

import {
  NARROW_DEVICES,
  narrowObserver,
} from '../../apps/web/test/browser/measure-narrow.js';
import { sendingToday } from '../../apps/web/src/surface-runtime.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app:';
type Actor = 'manager' | 'buyer';

test('SALES-TAX-T2 clicks', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'sales-tax-clicks',
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const slug = 'sales-tax-clicks';
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        tenantSlug: slug,
      });
      const world = worldOver(app.runtime, slug, databaseUrl, slug);
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const person = async (
          actor: Actor,
          device: Parameters<typeof browser.newContext>[0] = {},
        ) => {
          const context = await browser.newContext(device);
          await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          return page;
        };
        const page = await person('manager');
        const said = async (on: Page = page) =>
          (await on.locator('main').innerText()).replace(/\s+/gu, ' ');
        /** The menu entry a person finds, never a typed address. */
        const open = async (on: Page = page) => {
          await on.goto(app.baseUrl);
          await on.locator('.shell-account > summary').click();
          await on
            .getByRole('link', { name: 'Sales tax', exact: true })
            .click();
          await on.getByRole('heading', { name: 'Sales tax' }).waitFor();
        };
        const pick = async (company: string, on: Page = page) => {
          await on.locator('select[name=company]').selectOption({
            label: company,
          });
          await on.getByRole('button', { name: 'Show', exact: true }).click();
          await on
            .getByRole('heading', { name: company, exact: true })
            .waitFor();
        };
        const follow = (name: string, on: Page = page) =>
          on.getByRole('link', { name, exact: true }).click();
        const look = async (on: Page = page) => {
          await on.getByRole('button', { name: 'Look at it' }).click();
          await on.waitForLoadState('load');
          return said(on);
        };
        const yes = async (on: Page = page) => {
          await on.getByRole('button', { name: /^Yes, /u }).click();
          await on.waitForLoadState('load');
          return said(on);
        };
        const fill = (label: string, value: string, on: Page = page) =>
          on.getByLabel(label, { exact: true }).fill(value);
        const row = (at: number, on: Page = page) =>
          on.locator(`[data-tax-row="${String(at)}"]`);
        const missing = async (on: Page = page) =>
          (await on.locator('[data-tax-missing]').count()) === 0
            ? []
            : (await on.locator('[data-tax-missing] li').allInnerTexts()).map(
                (one) => one.trim(),
              );
        /** A company with nothing in it, not even a day its books start. */
        const company = async (name: string) => {
          const id = randomUUID();
          const made = await world.invoke('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
              [NS + 'field.legal_entity_name']: name,
              [NS + 'field.legal_entity_code']: name
                .replace(/\s/gu, '')
                .toUpperCase(),
              [NS + 'field.legal_entity_is_default']: false,
              [NS + 'field.legal_entity_status']:
                NS + 'option.legal_entity_status_active',
            },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return id;
        };
        const one = await company('Tax One');
        const two = await company('Tax Two');

        // -------------------------------------------------- the second person
        const { tenant, environment, release } = (
          await pool.query<{
            tenant: string;
            environment: string;
            release: string;
          }>(
            `SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id WHERE tn.slug = $1`,
            [slug],
          )
        ).rows[0]!;
        const buyer = await app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          async (view) => trustedContextForRequestRuntimeView(view).principalId,
        );
        type Grant = readonly [string, string];
        /** One role with exactly these grants, held by the second person. */
        const hold = async (
          grants: readonly Grant[],
          companyId: string | null = null,
          during?: TestContext,
          principal = buyer,
        ) => {
          const role = randomUUID();
          const membership = randomUUID();
          await pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [tenant, environment, role, `tax-${role.slice(0, 8)}`],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,$3,g->>0,g->>1 FROM jsonb_array_elements($4::jsonb) g`,
            [tenant, environment, role, JSON.stringify(grants)],
          );
          await pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)',
            [tenant, environment, membership, principal, role, companyId],
          );
          // Also when the case fails, so that the next one starts without it.
          during?.after(async () => {
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE (tenant_id,environment_id,membership_id) = ($1,$2,$3)',
              [tenant, environment, membership],
            );
          });
        };
        /** What a role that holds "Put account" gets, as at a role's go-live. */
        const putAccount = (
          await pool.query<{ g: Grant[] }>(
            `SELECT north_star_internal.staff_selected_grants(platform.document_app($1,$2,$3),$4,false) AS g`,
            [
              tenant,
              environment,
              release,
              JSON.stringify([`${NS}permission.bookkeeping_account_put`]),
            ],
          )
        ).rows[0]!.g;
        const tax = ([permission]: Grant) =>
          permission.startsWith('northstar.tax:');
        assert.equal(putAccount.filter(tax).length, 4);
        // Everything the demo's second person holds, but not "Put account".
        const ordinary = (
          await pool.query<{ permission: string; resource: string }>(
            `SELECT DISTINCT g.permission_id AS permission, g.resource_id AS resource
               FROM platform.current_policy_memberships m
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE m.principal_id = $1 AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
            [buyer],
          )
        ).rows
          .map(({ permission, resource }): Grant => [permission, resource])
          .filter(
            (grant) =>
              !tax(grant) && !putAccount.some(([id]) => id === grant[0]),
          );
        await pool.query(
          'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL',
          [buyer],
        );
        await hold(ordinary);
        const second = await person('buyer');

        // -------------------------------------------------------- the engine
        const inOwnScope = async <T>(
          work: (client: pg.PoolClient) => Promise<T>,
          end: 'COMMIT' | 'ROLLBACK',
        ): Promise<T> => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [tenant, environment],
            );
            const result = await work(client);
            await client.query(end);
            return result;
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            client.release();
          }
        };
        /** Each tax of 100.00 on a day, by the engine; nothing is stored. */
        const taxOf = (companyId: string, day: string) =>
          inOwnScope(async (client) => {
            const { rows } = await client.query<{
              r: { components: { tax: string }[] };
            }>(
              `SELECT north_star_internal.tax_assess_document($1,'example.bill:entity.bill',gen_random_uuid(),gen_random_uuid(),
                 'output','charge','CAD',NULL,$2::date,2,$3,'[]') AS r`,
              [
                companyId,
                day,
                JSON.stringify([
                  { lineId: randomUUID(), code: 'X', base: '100.00' },
                ]),
              ],
            );
            // The larger first, whatever order the IDs give them.
            return rows[0]!.r.components
              .map((part) => part.tax)
              .sort((left, right) => Number(right) - Number(left))
              .join(' ');
          }, 'ROLLBACK').catch((error: unknown) => (error as Error).message);
        const accountsOf = async (companyId: string) =>
          (
            await pool.query<{ shown: string }>(
              `SELECT k.label || ' ' || replace(b.role_id,'northstar.ledger:role.','') || ' ' || a.account_code AS shown
                 FROM platform.ledger_account_bindings b
                 JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                 JOIN platform.tax_components k ON k.component_id = b.qualifier
                WHERE b.company_id = $1 ORDER BY 1`,
              [companyId],
            )
          ).rows.map((row) => row.shown);
        const written = async () =>
          (
            await pool.query<{ n: string }>(
              `SELECT (SELECT count(*) FROM platform.tax_catalog_reviews) || ' ' || (SELECT count(*) FROM platform.tax_catalog_receipts) AS n`,
            )
          ).rows[0]!.n;
        const menu = async (on: Page) =>
          (
            await on
              .locator('nav[aria-label="Release navigation"] a')
              .allTextContents()
          ).map((one) => one.replace('›', '').trim());
        /** The rates of the code, all of them typed again from a day. */
        const rates = async (
          from: string,
          typed: readonly string[],
          on: Page = page,
        ) => {
          await follow('Enter the rates again: X', on);
          await fill('First day these rates count', from, on);
          for (const [at, rate] of typed.entries())
            await row(at, on).getByLabel('Rate in percent').fill(rate);
          return look(on);
        };
        const chooseAccount = async (
          name: string,
          code: string,
          label: string,
          known = false,
          on: Page = page,
        ) => {
          await on
            .getByRole('link', { name: new RegExp(`account: ${name}$`, 'u') })
            .click();
          await fill('Account code', code, on);
          await fill('Account name', label, on);
          await on
            .getByLabel(known ? /is already in the books/u : /is new: add/u)
            .check();
          return look(on);
        };
        const A = 'Tax A \\(Place 1\\), tax you ';
        const B = 'Tax B \\(Place 1\\), tax you ';

        const listed = async () => {
          await page.goto(app.baseUrl);
          const names = await menu(page);
          assert.ok(names.includes('Price lists'), names.join());
          return names.includes('Tax codes');
        };
        await t.test(
          'the built-in list nobody uses is not in the menu',
          async () => {
            // The demo's own ten codes, taken out as if never entered.
            await inOwnScope(async (client) => {
              const table = (
                await client.query<{ name: string }>(
                  `SELECT v->>'physicalTableName' AS name FROM jsonb_array_elements(
                   north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target')->'entities') v
                  WHERE v->>'entityId' = $2`,
                  [release, `${NS}entity.tax_code`],
                )
              ).rows[0]!.name;
              await client.query(
                "SET LOCAL session_replication_role = 'replica'",
              );
              const gone = await client.query(
                `DELETE FROM north_star_module.${pg.escapeIdentifier(table)}`,
              );
              assert.equal(gone.rowCount, 10);
            }, 'COMMIT');
            assert.equal(await listed(), false);
          },
        );

        await t.test(
          'from an empty company to one that can tax a bill',
          async () => {
            await open();
            await pick('Tax One');
            assert.deepEqual(await missing(), [
              'a tax code that is in use and has a tax in it',
            ]);
            assert.match(await said(), /shared by all your companies/u);
            // No rate, place or starter of anybody else's is offered.
            assert.match(await said(), /No place yet\. .*No tax code yet\./u);

            await follow('Add a place');
            await fill('Name of the place', 'Place 1');
            assert.match(
              await look(),
              /For all your companies: .*Tax One.* Place — Place 1 Yes, add the place/u,
            );
            await yes();

            await follow('Add a tax number');
            await page.getByLabel('Place', { exact: false }).selectOption({
              label: 'Place 1',
            });
            await fill('Tax number', 'ONE-1');
            await fill('First day it counts', '2026-01-01');
            assert.match(
              await look(),
              /For Tax One only\. .*Place 1 .*ONE-1 .*from 2026-01-01/u,
            );
            await yes();

            await follow('Add a tax code');
            await fill('Tax code, for example X1', 'X');
            await fill('Name', 'Code X');
            await fill('First day these rates count', '2026-01-01');
            for (const [at, name, rate, back] of [
              [0, 'Tax A', '10', '100'],
              [1, 'Tax B', '4', '0'],
            ] as const) {
              await row(at).getByLabel('Name of a new tax').fill(name);
              await row(at)
                .locator('select[name^="place"]')
                .selectOption({ label: 'Place 1' });
              await row(at).getByLabel('Rate in percent').fill(rate);
              await row(at)
                .getByLabel('Claimed back on your bills, in percent')
                .fill(back);
            }
            const before = await look();
            assert.match(
              before,
              /Tax A \(Place 1\) — 10 %, all of it claimed back on your bills Tax B \(Place 1\) — 4 %, nothing claimed back/u,
            );
            assert.equal(await taxOf(one, '2026-01-31'), 'tax.codeUnavailable');
            await yes();
            assert.equal(await taxOf(one, '2026-01-31'), '10.00 4.00');

            // The accounts, once the books have started: by clicking too.
            assert.deepEqual(await missing(), [
              'for tax code X: an account for Tax A (Place 1), tax you collect',
              'for tax code X: an account for Tax A (Place 1), tax you pay and claim back',
              'for tax code X: an account for Tax B (Place 1), tax you collect',
            ]);
            await chooseAccount(`${A}collect`, '2310', 'Tax A collected');
            assert.match(
              await yes(),
              /books of this company have not started/u,
            );
            await page.goto(app.baseUrl);
            await page
              .locator('nav[aria-label="Release navigation"] a', {
                hasText: 'Companies',
              })
              .evaluate((link: HTMLElement) => link.click());
            await page.waitForLoadState('load');
            await page
              .locator('main a[href*="record="]', { hasText: 'TAXONE' })
              .first()
              .click();
            await page
              .locator('summary', { hasText: 'Custom actions' })
              .click();
            await page
              .getByRole('button', { name: calledAct('setBooksStart') })
              .click();
            await page.getByLabel(/^Books start/u).fill('2026-01-01');
            await page.getByRole('button', { name: 'Review' }).click();
            await page
              .locator('form[data-step-review] button', {
                hasText: calledAct('setBooksStart'),
              })
              .click();
            await page.getByText(/^Done: /u).waitFor();
            await open();
            await pick('Tax One');
            for (const [name, code, label] of [
              [`${A}collect`, '2310', 'Tax A collected'],
              [`${A}pay and claim back`, '1310', 'Tax A paid'],
              [`${B}collect`, '2320', 'Tax B collected'],
            ] as const) {
              assert.match(
                await chooseAccount(name, code, label),
                new RegExp(
                  `For Tax One only\\. .*Account — ${code} ${label}`,
                  'u',
                ),
              );
              assert.match(await yes(), /Entered\./u);
            }
            assert.deepEqual(await missing(), []);
            assert.doesNotMatch(await said(), /Still missing/u);
            assert.deepEqual(await accountsOf(one), [
              'Tax A tax_payable 2310',
              'Tax A tax_recoverable 1310',
              'Tax B tax_payable 2320',
            ]);
            // The other company has the rates, and none of the rest.
            assert.deepEqual(await accountsOf(two), []);
            await pick('Tax Two');
            assert.doesNotMatch(await said(), /ONE-1|2310/u);
            assert.equal((await missing()).length, 4);
          },
        );

        await t.test(
          'another site changes nothing, and a second press of a yes is the same change',
          async () => {
            const ask = page.context().request;
            const held = await written();
            for (const headers of [
              { origin: 'https://elsewhere.example' },
              { origin: app.baseUrl, 'sec-fetch-site': 'cross-site' },
            ])
              for (const form of [
                { taxForm: 'place', taxStep: 'review', label: 'Place 9' },
                { taxForm: 'place', taxStep: 'confirm', action: 'putPlace' },
              ])
                assert.equal(
                  (
                    await ask.post(`${app.baseUrl}/?salesTax`, {
                      headers: headers as Record<string, string>,
                      form: { company: one, ...form },
                    })
                  ).status(),
                  403,
                );
            assert.equal(await written(), held);

            await open();
            await pick('Tax One');
            await chooseAccount(`${B}collect`, '2321', 'Tax B moved');
            const form = Object.fromEntries(
              await page
                .locator('[data-tax-review] input[type="hidden"]')
                .evaluateAll((inputs) =>
                  (inputs as HTMLInputElement[]).map(
                    (input) => [input.name, input.value] as const,
                  ),
                ),
            );
            const changes = async () =>
              (
                await pool.query<{ n: number }>(
                  'SELECT count(*)::int AS n FROM platform.ledger_account_map_receipts WHERE company_id = $1',
                  [one],
                )
              ).rows[0]!.n;
            const before = await changes();
            for (const press of [1, 2]) {
              const answer = await ask.post(`${app.baseUrl}/?salesTax`, {
                headers: {
                  origin: app.baseUrl,
                  'sec-fetch-site': 'same-origin',
                },
                form: { ...form, taxStep: 'confirm' },
                maxRedirects: 0,
              });
              assert.equal(await changes(), before + 1, `press ${press}`);
              assert.ok([303, 409].includes(answer.status()), `press ${press}`);
            }
            assert.ok(
              (await accountsOf(one)).includes('Tax B tax_payable 2321'),
            );
            // Back to the first one, which is there already.
            await open();
            await pick('Tax One');
            await chooseAccount(`${B}collect`, '2320', 'Tax B collected', true);
            assert.match(await yes(), /Entered\./u);
          },
        );

        await t.test(
          'today is the company’s own day, not the one in UTC',
          async () => {
            const today = (instant: string) =>
              app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  sendingToday(
                    view,
                    {
                      companyCivilDays: app.runtime.companyCivilDays,
                      clock: () => new Date(instant),
                    },
                    one,
                  ),
              );
            // Edmonton is seven hours behind in January.
            assert.deepEqual(await today('2026-01-15T06:59:00Z'), {
              day: '2026-01-14',
              own: true,
            });
            assert.deepEqual(await today('2026-01-15T07:01:00Z'), {
              day: '2026-01-15',
              own: true,
            });
          },
        );

        await t.test(
          'an AI employee prepares and never says yes',
          async (during) => {
            const manager = {
              headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const { aiEmployees, taxSettings, entry } = app.runtime;
            const ai = await aiEmployees.create(manager, 'Tax helper');
            await hold([...ordinary, ...putAccount], null, during, ai);
            const session = await aiEmployees.open(manager, ai, one);
            const said = (work: Promise<unknown>) =>
              work.then(
                () => 'done',
                (error: { reason?: string }) => error.reason ?? String(error),
              );
            const places = async () =>
              (
                await pool.query<{ n: number }>(
                  "SELECT count(*)::int AS n FROM platform.tax_places WHERE label = 'Place 7'",
                )
              ).rows[0]!.n;
            const reviewed = await session.entry.run(manager, (view) =>
              taxSettings.review(view, 'putPlace', { label: 'Place 7' }, one),
            );
            assert.equal(
              await said(
                session.entry.run(manager, (view) =>
                  taxSettings.confirm(view, reviewed, one),
                ),
              ),
              'tax.personRequired',
            );
            assert.equal(await places(), 0);
            // A review is its maker's own: the person looks at it anew.
            assert.equal(
              await said(
                entry.run(manager, (view) =>
                  taxSettings.confirm(view, reviewed, one),
                ),
              ),
              'tax.reviewUnavailable',
            );
            assert.equal(await places(), 0);
            await session.end();
          },
        );

        await t.test('a rate typed wrong is entered again', async () => {
          await open();
          await pick('Tax One');
          await rates('2026-03-01', ['10', '40']);
          await yes();
          assert.equal(await taxOf(one, '2026-03-02'), '40.00 10.00');
          const shown = await rates('2026-03-01', ['10', '4']);
          assert.match(shown, /Tax B \(Place 1\) 40 %, .* 4 %, nothing/u);
          assert.match(
            shown,
            /go out of use .*The rates entered for 2026-03-01: Tax A \(Place 1\) 10 %, all of it claimed back on your bills; Tax B \(Place 1\) 40 %/u,
          );
          await yes();
          assert.equal(await taxOf(one, '2026-03-02'), '10.00 4.00');
          assert.equal(await taxOf(one, '2026-02-28'), '10.00 4.00');
          const table = await page
            .locator('[data-tax-code="X"] tbody tr')
            .allInnerTexts();
          assert.equal(table.length, 3);
          assert.match(table[1]!, /40 %[\s\S]*No: newer rates took its place/u);
          assert.match(
            table[2]!,
            /2026-02-28[\s\S]*Yes[\s\S]*you, \d{1,2} \w+ 20\d\d, \d\d:\d\d/u,
          );
        });

        await t.test(
          'a planned later rate goes out of use only after it is shown',
          async () => {
            await rates('2027-07-01', ['12', '4']);
            await yes();
            assert.equal(await taxOf(one, '2027-08-01'), '12.00 4.00');
            const shown = await rates('2027-02-01', ['11', '4']);
            assert.match(
              shown,
              /go out of use .*The rates entered for 2027-07-01: Tax A \(Place 1\) 12 %/u,
            );
            assert.match(shown, /still count up to and including 2027-01-31/u);
            // Shown is not entered.
            assert.equal(await taxOf(one, '2027-08-01'), '12.00 4.00');
            await yes();
            assert.equal(await taxOf(one, '2027-08-01'), '11.00 4.00');
            assert.equal(await taxOf(one, '2027-01-31'), '10.00 4.00');
          },
        );

        await t.test(
          'a person without the right sees nothing of it',
          async () => {
            await second.goto(app.baseUrl);
            await second.locator('.shell-account > summary').click();
            assert.equal(
              await second.getByRole('link', { name: 'Sales tax' }).count(),
              0,
            );
            const held = await written();
            const ask = second.context().request;
            const headers = {
              origin: app.baseUrl,
              'sec-fetch-site': 'same-origin',
            };
            const answers = [
              await ask.get(`${app.baseUrl}/?salesTax`),
              await ask.get(
                `${app.baseUrl}/?salesTax&company=${one}&form=code`,
              ),
              await ask.get(`${app.baseUrl}/?salesTax&company=${randomUUID()}`),
              ...(await Promise.all(
                [
                  { taxForm: 'place', taxStep: 'review', label: 'Place 9' },
                  { taxForm: 'account', taxStep: 'confirm', grant: 'x' },
                  {
                    taxForm: 'place',
                    taxStep: 'confirm',
                    action: 'putPlace',
                    reviewId: randomUUID(),
                    digest: 'x',
                  },
                ].map((form) =>
                  ask.post(`${app.baseUrl}/?salesTax`, {
                    headers,
                    form: { company: one, ...form },
                  }),
                ),
              )),
            ];
            const bodies = await Promise.all(
              answers.map(async (answer) => {
                assert.equal(answer.status(), 403);
                // The page names its own address for the switch of the demo.
                return (await answer.text()).replace(
                  /name="returnTo" value="[^"]*"/gu,
                  '',
                );
              }),
            );
            assert.equal(new Set(bodies).size, 1);
            assert.doesNotMatch(bodies[0]!, /Place 1|Tax A/u);
            assert.equal(await written(), held);
          },
        );

        await t.test(
          'a person for one company keeps its numbers and accounts only',
          async (during) => {
            await hold(putAccount, one, during);
            await open(second);
            const shown = await said(second);
            assert.match(
              shown,
              /Tax One You keep the tax numbers and the accounts/u,
            );
            assert.match(shown, /ONE-1/u);
            assert.match(shown, /2310 Tax A collected/u);
            assert.doesNotMatch(
              shown,
              /Tax codes and rates|Add a place|10 %|Tax Two/u,
            );
            await follow('Correct the number: ONE-1', second);
            await fill('Tax number', 'ONE-2', second);
            assert.match(await look(second), /ONE-1 ONE-2/u);
            await yes(second);
            assert.match(await said(second), /ONE-2/u);
            const ask = second.context().request;
            for (const form of ['code', 'place', 'taxName', 'codeName'])
              assert.equal(
                (
                  await ask.get(
                    `${app.baseUrl}/?salesTax&company=${one}&form=${form}`,
                  )
                ).status(),
                403,
              );
            assert.equal(
              (
                await ask.get(`${app.baseUrl}/?salesTax&company=${two}`)
              ).status(),
              403,
            );
          },
        );

        await t.test(
          'a right that has not come yet is said, with the way there',
          async (during) => {
            await hold(
              putAccount.filter((grant) => !tax(grant)),
              null,
              during,
            );
            await open(second);
            assert.match(
              await said(second),
              /has not reached you yet.*next change to your application that goes live: open Customize/u,
            );
            assert.equal(
              await second
                .getByRole('link', { name: 'Open Customize' })
                .getAttribute('href'),
              '/?customize',
            );
          },
        );

        await t.test('two people at once: the second yes says so', async () => {
          await hold(putAccount);
          await open();
          await pick('Tax One');
          await open(second);
          await pick('Tax One', second);
          // Rates.
          await rates('2028-01-01', ['20', '4']);
          await rates('2028-01-01', ['30', '4'], second);
          await yes(second);
          assert.match(
            await yes(),
            /Somebody else changed this after you looked at it/u,
          );
          assert.equal(await taxOf(one, '2028-01-02'), '30.00 4.00');
          // A form opened before the change says it at the review already.
          await follow('Enter the rates again: X');
          await rates('2028-02-01', ['31', '4'], second);
          await yes(second);
          await fill('First day these rates count', '2028-03-01');
          assert.match(
            await look(),
            /Somebody else changed this after you opened it/u,
          );
          // The account of a tax.
          await open();
          await pick('Tax One');
          await chooseAccount(`${B}collect`, '2330', 'Tax B other');
          await chooseAccount(
            `${B}collect`,
            '2340',
            'Tax B third',
            false,
            second,
          );
          await yes(second);
          assert.match(
            await yes(),
            /Somebody else chose the account for this tax after you looked at it/u,
          );
          assert.ok((await accountsOf(one)).includes('Tax B tax_payable 2340'));
          // An account that is there already is chosen by its exact name.
          await chooseAccount(`${B}collect`, '2320', 'Tax B Collected', true);
          assert.match(await yes(), /no active account 2320 with the name/u);
          // SMALL-CURES-1: nor is one added on a number that is taken; the form
          // stays as it was filled in.
          await page.getByLabel(/is new: add/u).check();
          await look();
          assert.match(await yes(), /There is already an account 2320/u);
          assert.equal(
            await page.getByLabel('Account code').inputValue(),
            '2320',
          );
          await page.getByLabel(/is already in the books/u).check();
          await page.getByLabel('Account name').fill('Tax B collected');
          assert.match(await look(), /already in the books .*only chosen/u);
          await yes();
          assert.ok((await accountsOf(one)).includes('Tax B tax_payable 2320'));
        });

        await t.test(
          'nothing is cut off on a phone or a small tablet',
          async () => {
            const findings: string[] = [];
            for (const device of NARROW_DEVICES) {
              const phone = await person('manager', device);
              const observe = narrowObserver(phone, findings);
              await open(phone);
              await pick('Tax One', phone);
              await observe('the page');
              assert.match(await said(phone), /ONE-2/u);
              await rates('2029-01-01', ['11', '4'], phone);
              await observe('the review of a rate');
              await phone.getByRole('link', { name: 'No, go back' }).click();
              for (const name of [
                'Enter the rates again: X',
                'Name, and in use or not: X',
                'Add a tax number',
                'Enter its last day: ONE-2',
                'Choose another account: Tax B (Place 1), tax you collect',
              ]) {
                await follow(name, phone);
                await observe(name);
                await phone
                  .getByRole('link', { name: 'Back without a change' })
                  .click();
              }
              await phone.context().close();
            }
            assert.deepEqual(findings, []);
          },
        );

        await t.test(
          'the built-in list is back where it has a record',
          async () => {
            const id = randomUUID();
            const made = await world.invoke('tax_code_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + 'field.tax_code_code']: 'OLD',
                [NS + 'field.tax_code_name']: 'Old code',
                [NS + 'field.tax_code_rate_percent']: '3',
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            // Archived is not gone: whoever looks for it still finds the list.
            // Not looked at before: a list once seen in use is remembered.
            const archived = await world.invoke('tax_code_archive', {
              recordId: id,
              expectedRevision: 1,
            });
            assert.equal(
              archived.outcome,
              'succeeded',
              JSON.stringify(archived),
            );
            assert.equal(await listed(), true);
          },
        );
      } finally {
        await browser.close();
        await app.close();
      }
    },
  );
});

// postgres-suite: postgres-95 (estimate 150 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { confirmedChoiceToken } from '../../packages/postgres-provider/src/account-choice-review.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { worldOver } from '../agent/agent-world.js';
import { nameAccountChoiceForDemoManager } from '../helpers/account-choice-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// ACCOUNT-MAP-1: "Choose account" on the company's Posting accounts page. The
// permission is held by no role implicitly; the review shows the accounts by
// code and name; what was shown is what is stored; another company's account,
// another kind, a tax account and a changed account are refused.
//
// STOP: the application may not run the page's read until the owner allows one
// function grant (docs/execution/packets/ACCOUNT-MAP-1.md). The first subtest
// observes that. PROPOSED_GRANT is that one line, run here by the test's own
// database owner to show the rest of the page under it; when it is allowed it
// moves into the migration and out of this file.
const PROPOSED_GRANT =
  'GRANT EXECUTE ON FUNCTION platform.ledger_account_choice_read(uuid,bigint,uuid) TO north_star_runtime';

const NS = 'northstar.app:';
const L = 'northstar.ledger:';
const CHOOSE = `${NS}permission.bookkeeping_account_choose`;
const PAGE = `${NS}surface.legal_entity_posting_accounts`;
const USE = `${NS}input.bookkeeping_account_choose_use`;
const ACCOUNT = `${NS}input.bookkeeping_account_choose_account`;
const role = (name: string) => `${L}role.${name}`;

test(
  'the owner chooses which account a use posts to, and nothing else can be chosen',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'account-choice',
      async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'account-choice';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug: slug,
        });
        try {
          const world = worldOver(app.runtime, slug, databaseUrl, slug);
          const headers = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment
                 FROM platform.active_release_pointers p JOIN platform.tenants n ON n.id = p.tenant_id WHERE n.slug = $1`,
              [slug],
            )
          ).rows[0]!;
          const scope = [tenant, environment];
          const manager = await app.runtime.entry.run(headers, (view) =>
            Promise.resolve(view.principalId),
          );
          const revisionOf = async (company: string) =>
            (await world.read('legal_entity', company)).revision;
          const run = async (
            local: string,
            company: string,
            args: Record<string, string>,
          ) =>
            world
              .invoke(local, {
                recordId: company,
                expectedRevision: await revisionOf(company),
                arguments: args,
              })
              .then(
                (r) => r.outcome,
                (error: unknown) =>
                  [error, (error as { cause?: unknown }).cause]
                    .filter(Boolean)
                    .map((e) => String((e as Error).message))
                    .join(' <- '),
              );
          const put = async (
            company: string,
            code: string,
            kind: string,
            label: string,
            prior = '',
          ) =>
            assert.equal(
              await run('bookkeeping_account_put', company, {
                code,
                kind,
                label,
                active: 'yes',
                expectedLabel: prior,
                expectedActive: prior ? 'yes' : '',
              }),
              'succeeded',
            );
          const books = async (code: string) => {
            const id = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + 'field.legal_entity_name']: `Company ${code}`,
                [NS + 'field.legal_entity_code']: code,
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']:
                  NS + 'option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded');
            assert.equal(
              await run('bookkeeping_books_start_set', id, {
                date: '2026-01-01',
                expectedPrior: '',
              }),
              'succeeded',
            );
            return id;
          };
          const a = await books('ACA');
          const b = await books('ACB');
          for (const [code, kind, label] of [
            ['1000', 'cash', 'Cash on hand'],
            ['1010', 'cash', 'Bank'],
            ['2200', 'tax_payable', 'Sales tax payable'],
            ['4000', 'revenue', 'Sales'],
            ['4010', 'revenue', 'Services'],
          ] as const)
            await put(a, code, kind, label);
          await put(b, '1010', 'cash', 'Bank of the other company');
          const accountId = async (company: string, code: string) =>
            (
              await pool.query<{ id: string }>(
                'SELECT account_id AS id FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)',
                [...scope, company, code],
              )
            ).rows[0]!.id;
          const stored = async (company = a) =>
            (
              await pool.query<{ role: string; code: string }>(
                `SELECT b.role_id AS role, x.account_code AS code FROM platform.ledger_account_bindings b
                   JOIN platform.ledger_accounts x USING (tenant_id,environment_id,company_id,account_id)
                  WHERE (b.tenant_id,b.environment_id,b.company_id)=($1,$2,$3) ORDER BY 1`,
                [...scope, company],
              )
            ).rows;
          /** The released task on the released page, as the page would run it. */
          const onPage = <T>(
            work: (
              view: Parameters<typeof app.runtime.taskInputReview.review>[0],
              action: Parameters<typeof app.runtime.taskInputReview.review>[1],
            ) => Promise<T>,
          ) =>
            app.runtime.entry.run(headers, (view) => {
              const page = readCompiledSurfaceManifest(view).surfaces.find(
                (s) => s.surfaceId === PAGE,
              );
              assert.ok(page?.composition, 'the page is not released');
              return work(view, page.composition.actions[0]!);
            });
          const review = (use: string, account: string, company = a) =>
            onPage((view, action) =>
              app.runtime.taskInputReview.review(view, action, company, {
                [USE]: use,
                [ACCOUNT]: account,
              }),
            );
          const reviewed = async (use: string, account: string) => {
            const r = await review(use, account);
            assert.equal(r?.kind, 'reviewed', JSON.stringify(r));
            assert.ok(r?.kind === 'reviewed');
            return {
              args: { roleId: r.inputs[USE]!, accountId: r.inputs[ACCOUNT]! },
              shown: [r.shown[USE], r.shown[ACCOUNT]],
            };
          };
          const refusal = async (use: string, account: string, company = a) => {
            const r = await review(use, account, company);
            assert.equal(r?.kind, 'refused', JSON.stringify(r));
            return r?.kind === 'refused' ? r.message : '';
          };
          const choose = (args: Record<string, string>, company = a) =>
            run('bookkeeping_account_choose', company, args);

          await t.test('no role holds the permission by "all"', async () => {
            const { rows } = await pool.query<{ grants: [string, string][] }>(
              `SELECT grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key = 'admin'`,
              scope,
            );
            assert.ok(
              !rows[0]!.grants.some(([p]) => p === CHOOSE),
              'an all-permissions role received Choose account',
            );
            assert.match(
              await choose({
                roleId: role('cash'),
                accountId: confirmedChoiceToken({
                  accountId: await accountId(a, '1010'),
                  code: '1010',
                  name: 'Bank',
                  version: '0',
                }),
              }),
              /current policy denied/u,
              'a person without the permission chose an account',
            );
            assert.deepEqual(await stored(), []);
          });
          await nameAccountChoiceForDemoManager(
            pool,
            { tenantId: tenant, environmentId: environment },
            manager,
          );

          await t.test(
            'the page refuses in words until its read is allowed',
            async () => {
              const { rows } = await pool.query<{ may: boolean }>(
                `SELECT has_function_privilege('north_star_runtime','platform.ledger_account_choice_read(uuid,bigint,uuid)','EXECUTE') AS may`,
              );
              assert.equal(rows[0]!.may, false);
              assert.match(await refusal('Cash', '1010'), /could not be read/u);
            },
          );
          await pool.query(PROPOSED_GRANT);

          await t.test('the company page links to the choice', async () => {
            const open = async (surface: string) =>
              (
                await fetch(
                  `${app.baseUrl}/?${new URLSearchParams({ surface, record: a }).toString()}`,
                  headers,
                )
              ).text();
            assert.match(
              await open(`${NS}surface.legal_entity_detail`),
              new RegExp(`data-record-page="${PAGE}"`, 'u'),
            );
            assert.match(await open(PAGE), />Choose account</u);
          });

          await t.test(
            'the page offers uses in words and active accounts, never tax',
            async () => {
              const offered = await onPage((view, action) =>
                app.runtime.taskInputReview.suggestions(view, action, a),
              );
              assert.deepEqual(
                offered,
                {
                  [USE]: ['Cash', 'Revenue'],
                  [ACCOUNT]: [
                    '1000 · Cash on hand · Cash',
                    '1010 · Bank · Cash',
                    '4000 · Sales · Revenue',
                    '4010 · Services · Revenue',
                  ],
                },
                'the page offered an account outside this company and its uses',
              );
              assert.match(
                await refusal('Tax payable', '2200'),
                /Choose one of these uses: Cash, Revenue/u,
                'a tax account was offered',
              );
              assert.match(
                await refusal('Cash', '4000'),
                /active Cash accounts: 1000 Cash on hand, 1010 Bank/u,
              );
            },
          );

          await t.test('what the review shows is what is stored', async () => {
            const r = await reviewed('Cash', '1010');
            assert.deepEqual(r.shown, [
              'Cash (now: no account chosen)',
              '1010 · Bank',
            ]);
            assert.equal(await choose(r.args), 'succeeded');
            assert.deepEqual(await stored(), [
              { role: role('cash'), code: '1010' },
            ]);
            // The same confirmation again: the map moved on, so it is refused.
            assert.match(await choose(r.args), /ledger\.priorChanged/u);
            const back = await reviewed('cash', '1000');
            assert.deepEqual(back.shown, [
              'Cash (now: 1010 · Bank)',
              '1000 · Cash on hand',
            ]);
          });

          await t.test('a posting uses the chosen account', async () => {
            const resolves = async () => {
              const client = await pool.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
                  scope,
                );
                return await client
                  .query<{ id: string }>(
                    'SELECT north_star_internal.ledger_recognition_account($1,$2,$3) AS id',
                    [a, role('revenue'), 'CAD'],
                  )
                  .then(
                    (r) => r.rows[0]!.id,
                    (e: unknown) => (e as Error).message,
                  );
              } finally {
                client.release(true);
              }
            };
            assert.match(await resolves(), /ledger\.ambiguousRole/u);
            const r = await reviewed('Revenue', '4010');
            assert.equal(await choose(r.args), 'succeeded');
            assert.equal(await resolves(), await accountId(a, '4010'));
          });

          const before = await stored();
          const version = async () =>
            (
              await pool.query<{ v: string }>(
                'SELECT version::text AS v FROM platform.ledger_account_maps WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                [...scope, a],
              )
            ).rows[0]!.v;

          await t.test(
            'an account renamed after the review is refused',
            async () => {
              const r = await reviewed('Cash', '1000');
              await put(a, '1000', 'cash', 'Petty cash', 'Cash on hand');
              assert.match(
                await choose(r.args),
                /ledger\.priorChanged/u,
                'an account the review did not show was stored',
              );
              assert.deepEqual(await stored(), before);
            },
          );

          // Below the page: the engine itself, given an account id the page
          // would never bind.
          const direct = async (roleId: string, id: string) =>
            choose({ roleId, accountId: id, expectedVersion: await version() });
          await t.test("another company's account is refused", async () => {
            const held = await stored();
            assert.match(
              await direct(role('cash'), await accountId(b, '1010')),
              /ledger\.accountUnavailable/u,
              "another company's account passed the company check",
            );
            assert.deepEqual(await stored(), held);
          });
          await t.test('an account of another kind is refused', async () => {
            const held = await stored();
            assert.match(
              await direct(role('cash'), await accountId(a, '4000')),
              /ledger\.roleMisfit/u,
              'an account of another kind was accepted',
            );
            assert.deepEqual(await stored(), held);
          });
        } finally {
          await app.close();
        }
      },
    );
  },
);

test(
  'a company set up before this release keeps its books and gains the choice',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'account-choice-upgrade',
      async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'account-choice-upgrade';
        const current = readCompiledRelease(
          'apps/web/release/app.compiled',
        ) as { applications: unknown[] };
        const open = async (compiledApplication: unknown) => {
          const runtime = await openComposedApplicationRuntime({
            compiledApplication,
            databaseUrl,
            tenantSlug: slug,
          });
          return {
            runtime,
            world: worldOver(runtime, slug, databaseUrl, slug),
          };
        };
        const facts = async () =>
          (
            await pool.query<{
              release: string;
              accounts: string;
              choices: number;
            }>(
              `SELECT (SELECT p.release_id::text FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id = p.tenant_id WHERE t.slug = $1) AS release,
                 (SELECT string_agg(account_code || ' ' || label, ', ' ORDER BY account_code) FROM platform.ledger_accounts) AS accounts,
                 (SELECT count(*)::int FROM platform.ledger_account_bindings) AS choices`,
              [slug],
            )
          ).rows[0]!;
        const company = randomUUID();
        const before = await open({
          ...current,
          applications: current.applications.slice(0, -1),
        });
        try {
          const has = await before.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve(
                readCompiledSurfaceManifest(view).surfaces.some(
                  (s) => s.surfaceId === PAGE,
                ),
              ),
          );
          assert.equal(has, false, 'the earlier release already had the page');
          const revision = async () =>
            (await before.world.read('legal_entity', company)).revision;
          await before.world.invoke('legal_entity_create', {
            recordId: company,
            relations: {},
            values: {
              [NS + 'field.legal_entity_name']: 'Earlier company',
              [NS + 'field.legal_entity_code']: 'ACU',
              [NS + 'field.legal_entity_is_default']: false,
              [NS + 'field.legal_entity_status']:
                NS + 'option.legal_entity_status_active',
            },
          });
          await before.world.invoke('bookkeeping_books_start_set', {
            recordId: company,
            expectedRevision: await revision(),
            arguments: { date: '2026-01-01', expectedPrior: '' },
          });
          for (const [code, label] of [
            ['1000', 'Cash on hand'],
            ['1010', 'Bank'],
          ] as const)
            await before.world.invoke('bookkeeping_account_put', {
              recordId: company,
              expectedRevision: await revision(),
              arguments: {
                code,
                kind: 'cash',
                label,
                active: 'yes',
                expectedLabel: '',
                expectedActive: '',
              },
            });
        } finally {
          await before.runtime.close();
        }
        const earlier = await facts();
        assert.equal(earlier.accounts, '1000 Cash on hand, 1010 Bank');
        const after = await open(current);
        try {
          const upgraded = await facts();
          assert.notEqual(upgraded.release, earlier.release);
          assert.deepEqual(
            { ...upgraded, release: earlier.release },
            earlier,
            'the upgrade changed the books',
          );
          const principal = await after.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => Promise.resolve(view.principalId),
          );
          const realm = (
            await pool.query<{ tenantId: string; environmentId: string }>(
              `SELECT p.tenant_id AS "tenantId", p.environment_id AS "environmentId" FROM platform.active_release_pointers p
                 JOIN platform.tenants t ON t.id = p.tenant_id WHERE t.slug = $1`,
              [slug],
            )
          ).rows[0]!;
          await nameAccountChoiceForDemoManager(pool, realm, principal);
          await pool.query(PROPOSED_GRANT);
          const bank = (
            await pool.query<{ id: string }>(
              "SELECT account_id AS id FROM platform.ledger_accounts WHERE account_code = '1010'",
            )
          ).rows[0]!.id;
          const chosen = await after.world.invoke(
            'bookkeeping_account_choose',
            {
              recordId: company,
              expectedRevision: (
                await after.world.read('legal_entity', company)
              ).revision,
              arguments: {
                roleId: role('cash'),
                accountId: confirmedChoiceToken({
                  accountId: bank,
                  code: '1010',
                  name: 'Bank',
                  version: '0',
                }),
              },
            },
          );
          assert.equal(chosen.outcome, 'succeeded');
          assert.equal((await facts()).choices, 1);
        } finally {
          await after.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { issueAccountGuidance } from '../../apps/web/src/ledger-refusals.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { spreadEqualPeriods } from '../../packages/domain/src/schedules/spread.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SpreadEndChoiceNeeded,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// PREPAID-SPREAD-1: a bill whose line paid for several months. Every issue,
// run, early end, reversal and void goes through the gateway as a person
// confirms it. Two steps only are made at storage level: closing the books, and
// the probes of what the database itself refuses.

const NS = 'northstar.app:';
const RUN = `${NS}operation.bookkeeping_recognition_run`;
const REVERSE = `${NS}operation.bookkeeping_recognition_reverse`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const NOTHING_DUE =
  'No month is due to be booked now. A month can be booked from its last day. Nothing was changed.';
const role = (name: string) => `northstar.ledger:role.${name}`;
const EXPENSE = role('expense');
const PREPAID = role('prepaid_expense');
const PAYABLE = role('payable');
const field = (suffix: string) => `${NS}field.custom_fee_note_${suffix}`;

test(
  'a cost paid for several months is booked month by month',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'prepaid-costs',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const tenantSlug = 'prepaid-costs';
        const app = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: openItemApplication({
            posting: true,
            payable: true,
            spreadCosts: 'prepaid_expense',
          }),
          databaseUrl,
          tenantSlug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(
            app,
            String(c.database),
            databaseUrl,
            tenantSlug,
          );
          const scope = Object.values(
            (
              await pool.query<{ t: string; e: string }>(
                'SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
                [tenantSlug],
              )
            ).rows[0]!,
          );
          const ok = async (pending: ReturnType<typeof world.invoke>) => {
            const result = await pending;
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          /** One statement as the database itself sees the tenant. */
          const trusted = async <R extends object>(
            sql: string,
            values: unknown[],
            before: readonly [string, unknown[]][] = [],
            deferred = false,
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                scope,
              );
              for (const [text, args] of before) await client.query(text, args);
              const { rows } = await client.query<R>(sql, values);
              if (deferred) await client.query('SET CONSTRAINTS ALL IMMEDIATE');
              await client.query(deferred ? 'ROLLBACK' : 'COMMIT');
              return rows;
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };
          const said = (work: Promise<unknown>) =>
            work.then(
              () => 'admitted',
              (error: unknown) =>
                plainRefusalSentence(error) ??
                issueAccountGuidance(error) ??
                (error as Error).message,
            );
          let codes = 0;
          const company = async () => {
            const id = randomUUID();
            await ok(
              world.invoke('legal_entity_create', {
                recordId: id,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: `Costs ${++codes}`,
                  [`${NS}field.legal_entity_code`]: `CST${codes}`,
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              }),
            );
            await trusted(
              'SELECT north_star_internal.ledger_set_books_start($1,$2)',
              [id, '2000-01-01'],
              [
                [
                  'SELECT north_star_internal.ledger_provision_company($1)',
                  [id],
                ],
              ],
            );
            for (const [code, kind, label] of [
              ['1400', 'prepaid_expense', 'Prepaid expenses'],
              ['2000', 'payable', 'Payables'],
              ['6000', 'expense', 'Expenses'],
              ['6900', 'other_expense', 'Other expenses'],
            ] as const)
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
                [...scope, id, code, role(kind), label],
              );
            return id;
          };
          const supplier = randomUUID();
          await ok(
            world.invoke('custom_account_create', {
              recordId: supplier,
              values: { [`${NS}field.custom_account_name`]: 'Supplier' },
              relations: {},
            }),
          );
          interface Line {
            amount: string;
            role?: string;
            from?: string;
            months?: number;
          }
          const bill = async (
            owner: string,
            day: string,
            lines: readonly Line[],
          ) => {
            const recordId = randomUUID();
            await ok(
              world.invoke('custom_fee_note_create', {
                recordId,
                legalEntityId: owner,
                values: {
                  [field('name')]: 'Bill',
                  [field('currency')]: 'CAD',
                  [field('document_date')]: day,
                },
                relations: {
                  [`${NS}relation.custom_fee_note_account`]: supplier,
                },
              }),
            );
            const ids: { recordId: string; revision: number }[] = [];
            for (const line of lines) {
              const id = randomUUID();
              await ok(
                world.invoke('custom_fee_note_lines_create', {
                  recordId: id,
                  legalEntityId: owner,
                  values: {
                    [field('lines_line_number')]: String(ids.length + 1),
                    [field('lines_amount')]: line.amount,
                    [field('lines_item')]: line.role ?? EXPENSE,
                    ...(line.from && {
                      [field('lines_recognize_from')]: line.from,
                    }),
                    ...(line.months !== undefined && {
                      [field('lines_recognition_periods')]: String(line.months),
                    }),
                  },
                  relations: {
                    [`${NS}relation.custom_fee_note_lines_parent`]: recordId,
                  },
                }),
              );
              ids.push({ recordId: id, revision: 1 });
            }
            const review = () =>
              app.entry.run(MANAGER, (view) =>
                app.operationGateway
                  .prepareIssueConfirmation(
                    view,
                    `${NS}operation.custom_fee_note_action_issue`,
                    recordId,
                    owner,
                  )
                  .then(({ review: reviewed }) => reviewed),
              );
            return {
              recordId,
              review,
              issue: async (total: string) =>
                world.invoke(
                  'custom_fee_note_action_issue',
                  {
                    recordId,
                    expectedRevision: 1,
                    arguments: {
                      total,
                      postingDigest: (
                        await previewPosting(
                          pool,
                          world,
                          'custom_fee_note_action_issue',
                          recordId,
                          owner,
                        )
                      ).postingDigest,
                      lineSetDigest: openItemLineSetDigest(ids),
                    },
                  },
                  { idempotencyKey: randomUUID() },
                ),
              void: () =>
                world.invoke('custom_fee_note_action_void', {
                  recordId,
                  expectedRevision: 2,
                  arguments: {},
                }),
            };
          };
          /** The page's review of a run, an early end or a reversal, and its yes. */
          const press = async (
            operationId: string,
            owner: string,
            ends?: string,
            twice = false,
            between?: () => Promise<void>,
          ) =>
            app.entry.run(MANAGER, async (view) => {
              const { review, grant } =
                await app.operationGateway.prepareIssueConfirmation(
                  view,
                  operationId,
                  owner,
                  owner,
                  undefined,
                  undefined,
                  true,
                  ends,
                );
              const confirm = (key: string) =>
                app.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: review.input,
                    idempotencyKey: key,
                    confirmationGrant: grant,
                  },
                  app.operationMediation.issueInvocation(view, 'UI'),
                );
              await between?.();
              const result = await confirm(randomUUID());
              assert.equal(result.outcome, 'succeeded');
              return {
                review,
                again: twice ? await said(confirm(randomUUID())) : null,
              };
            });
          const runAll = async (owner: string, times: number) => {
            for (let n = 0; n < times; n += 1) await press(RUN, owner);
          };
          /** Net debit per role, in cents. */
          const balances = async (owner: string) =>
            Object.fromEntries(
              (
                await pool.query<{ role: string; net: string }>(
                  `SELECT role_id AS role, sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS net
                   FROM platform.ledger_lines WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)
                   GROUP BY 1 HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END) <> 0`,
                  [...scope, owner],
                )
              ).rows.map((r) => [r.role, Number(r.net)]),
            );
          const costByMonth = async (owner: string) =>
            Object.fromEntries(
              (
                await pool.query<{ month: string; net: string }>(
                  `SELECT to_char(x.accounting_date,'YYYY-MM') AS month, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
                   FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                   WHERE (l.tenant_id,l.environment_id,l.company_id,l.role_id)=($1,$2,$3,$4)
                   GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0 ORDER BY 1`,
                  [...scope, owner, EXPENSE],
                )
              ).rows.map((r) => [r.month, Number(r.net)]),
            );
          const entries = async (owner: string) =>
            (
              await pool.query<{ n: number }>(
                'SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                [...scope, owner],
              )
            ).rows[0]!.n;
          const today = (
            await trusted<{ day: string }>(
              "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD') AS day",
              [],
            )
          )[0]!.day;
          /** The first day of the month `n` months from this one. */
          const month = (n: number) => {
            const [y, m] = today.split('-').map(Number) as [number, number];
            return new Date(Date.UTC(y, m - 1 + n, 1))
              .toISOString()
              .slice(0, 10);
          };
          const businessDay = async (owner: string) =>
            (
              await trusted<{ day: string }>(
                "SELECT to_char(north_star_internal.ledger_business_day($1, clock_timestamp()),'YYYY-MM-DD') AS day",
                [owner],
              )
            )[0]!.day;
          const close = (owner: string, day: string) =>
            said(
              trusted(
                'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
                [owner, day],
                [
                  [
                    `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
                       event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
                     VALUES ($1,$2,'northstar.ledger','closedThrough',$3,1,'close','period',NULL,$4,0,0,gen_random_uuid(),gen_random_uuid())`,
                    [...scope, owner, day],
                  ],
                ],
              ),
            );

          /** The company's own page, and what pressing a button on it answers. */
          const page = (
            owner: string,
            form?: Record<string, string>,
            who = MANAGER,
          ) =>
            app.entry.run(who, (view) => {
              const url =
                '/?' +
                String(
                  new URLSearchParams({
                    surface: `${NS}surface.legal_entity_detail`,
                    record: owner,
                  }),
                );
              const gateways = {
                queryGateway: app.queryGateway,
                operationGateway: app.operationGateway,
                operationMediation: app.operationMediation,
                stepButtons: app.stepButtons,
              };
              return form
                ? submitSurfaceRuntimeIntent(view, url, form, gateways)
                : renderSurfaceRuntimeWithData(view, url, gateways);
            });
          const pressed = (owner: string, who = MANAGER) =>
            page(
              owner,
              {
                operationId: RUN,
                recordId: owner,
                idempotencyKey: randomUUID(),
              },
              who,
            );
          const account = async (
            owner: string,
            code: string,
            kind: string,
            label: string,
          ) => {
            const id = randomUUID();
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$7)',
              [...scope, owner, id, code, role(kind), label],
            );
            return id;
          };
          /** The account the company assigns to a kind, now. */
          const assign = async (owner: string, kind: string, id: string) => {
            await pool.query(
              'DELETE FROM platform.ledger_account_bindings WHERE (tenant_id,environment_id,company_id,role_id)=($1,$2,$3,$4)',
              [...scope, owner, role(kind)],
            );
            await pool.query(
              'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
              [...scope, owner, role(kind), id],
            );
          };
          /** Net debit per account code, in cents. */
          const byAccount = async (owner: string) =>
            Object.fromEntries(
              (
                await pool.query<{ code: string; net: string }>(
                  `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                   WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
                   GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0`,
                  [...scope, owner],
                )
              ).rows.map((r) => [r.code, Number(r.net)]),
            );

          await t.test(
            '1,200.00 for 12 months waits in Prepaid and is booked at 100.00 a month',
            async () => {
              const owner = await company();
              const insurance = await bill(owner, '2025-01-10', [
                { amount: '1200', from: '2025-01-01', months: 12 },
                { amount: '30' },
              ]);
              const review = await insurance.review();
              assert.match(
                review.summary,
                /CAD 1200\.00 waits in Prepaid expenses and is booked as a cost in 12 monthly shares, 2025-01 to 2025-12: 100\.00 a month\./u,
              );
              await ok(insurance.issue('1230'));
              assert.deepEqual(
                await balances(owner),
                { [PREPAID]: 120_000, [EXPENSE]: 3_000, [PAYABLE]: -123_000 },
                'the paid months were booked as a cost at once',
              );
              const first = await press(RUN, owner, undefined, true);
              assert.deepEqual(
                first.review.rows,
                [
                  ['6000 Expenses', '100.00', ''],
                  ['1400 Prepaid expenses', '', '100.00'],
                ],
                'the prepared entry is not one month',
              );
              assert.match(
                first.review.summary,
                /due through 2025-01-31 in CAD\. Costs: \S+, 2025-01 \(1 of 12\): 100\.00\./u,
              );
              assert.notEqual(
                first.again,
                'admitted',
                'one yes booked a month twice',
              );
              await runAll(owner, 11);
              assert.deepEqual(
                await costByMonth(owner),
                Object.fromEntries(
                  Array.from({ length: 12 }, (_, i) => [
                    `2025-${String(i + 1).padStart(2, '0')}`,
                    i === 0 ? 13_000 : 10_000,
                  ]),
                ),
                'a month did not get its own share',
              );
              assert.deepEqual(await balances(owner), {
                [EXPENSE]: 123_000,
                [PAYABLE]: -123_000,
              });
              assert.equal(await said(press(RUN, owner)), NOTHING_DUE);
              const shown = await pressed(owner);
              assert.equal(shown.statusCode, 422, shown.html);
              assert.ok(
                shown.html.includes(NOTHING_DUE),
                'a person with the right did not read that nothing is due',
              );
              assert.doesNotMatch(shown.html, /Access denied/u);
            },
          );

          await t.test(
            '100.00 over 12 months: the words before the yes are the shares that are booked',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '100', from: '2025-01-01', months: 12 },
              ]);
              const { summary } = await cost.review();
              assert.ok(
                summary.includes(
                  'CAD 100.00 waits in Prepaid expenses and is booked as a cost in 12 monthly shares, 2025-01 to 2025-12: 8.33 or 8.34 a month, 100.00 in all.',
                ),
                `the words before the yes are not the shares that are booked: ${summary}`,
              );
              await ok(cost.issue('100'));
              await runAll(owner, 12);
              const booked = Object.values(await costByMonth(owner));
              assert.deepEqual(
                booked,
                [833, 833, 834, 833, 833, 834, 833, 833, 834, 833, 833, 834],
                'the shares of 100.00 over 12 months are not the ones told',
              );
              assert.equal(
                booked.reduce((sum, one) => sum + one, 0),
                10_000,
              );
            },
          );

          await t.test(
            'a company without anything over months reads that, not a refusal of access',
            async () => {
              const shown = await pressed(await company());
              assert.equal(shown.statusCode, 422, shown.html);
              assert.ok(
                shown.html.includes(
                  'This company has no cost and no revenue that is booked month by month.',
                ),
                'nothing scheduled was not said in words',
              );
              assert.doesNotMatch(shown.html, /Access denied/u);
            },
          );

          await t.test(
            'two accounts of one kind and none assigned: the bill is refused in words, not the month',
            async () => {
              const spread = [{ amount: '20', from: '2025-01-01', months: 2 }];
              const owner = await company();
              const second = await account(owner, '6001', 'expense', 'Cost B');
              const cost = await bill(owner, '2025-01-10', spread);
              assert.match(
                await said(cost.review()),
                /^More than one active account matches this posting\./u,
                'a bill was accepted whose months nobody can book',
              );
              assert.match(
                await said(cost.issue('20')),
                /^More than one active account matches this posting\./u,
              );
              assert.equal(await entries(owner), 0);
              await assign(owner, 'expense', second);
              await ok(cost.issue('20'));
              await press(RUN, owner);
              assert.deepEqual(await byAccount(owner), {
                1400: 1_000,
                2000: -2_000,
                6001: 1_000,
              });
              // The account the money waits in, the same way.
              const other = await company();
              const holding = await account(
                other,
                '1401',
                'prepaid_expense',
                'Prepaid B',
              );
              const waits = await bill(other, '2025-01-10', spread);
              assert.match(
                await said(waits.review()),
                /^More than one active account matches this posting\./u,
              );
              await assign(other, 'prepaid_expense', holding);
              await ok(waits.issue('20'));
              assert.deepEqual(await byAccount(other), {
                1401: 2_000,
                2000: -2_000,
              });
            },
          );

          await t.test(
            'accounts changed between the bill and a later month: the month leaves the account it waits in and takes the cost account of its day',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '30', from: '2025-01-01', months: 3 },
              ]);
              await ok(cost.issue('30'));
              await press(RUN, owner);
              await assign(
                owner,
                'expense',
                await account(owner, '6001', 'expense', 'Cost B'),
              );
              await assign(
                owner,
                'prepaid_expense',
                await account(owner, '1401', 'prepaid_expense', 'Prepaid B'),
              );
              const february = await press(RUN, owner);
              assert.deepEqual(february.review.rows, [
                ['6001 Cost B', '10.00', ''],
                ['1400 Prepaid expenses', '', '10.00'],
              ]);
              assert.deepEqual(
                await byAccount(owner),
                { 1400: 1_000, 2000: -3_000, 6000: 1_000, 6001: 1_000 },
                'a later month left another account than the one the bill filled',
              );
              // Taking it back uses the accounts of the entry, not of today.
              await assign(
                owner,
                'expense',
                await account(owner, '6002', 'expense', 'Cost C'),
              );
              await press(REVERSE, owner);
              assert.deepEqual(
                await byAccount(owner),
                { 1400: 2_000, 2000: -3_000, 6000: 1_000 },
                'a reversal used another account than its entry',
              );
              // An account that is closed stops the month in words, then goes on.
              await pool.query(
                "UPDATE platform.ledger_accounts SET active=false WHERE company_id=$1 AND account_code='6002'",
                [owner],
              );
              assert.match(
                await said(press(RUN, owner)),
                /^This posting needs an active account\./u,
              );
              await pool.query(
                "UPDATE platform.ledger_accounts SET active=true WHERE company_id=$1 AND account_code='6002'",
                [owner],
              );
              await runAll(owner, 2);
              assert.deepEqual(await byAccount(owner), {
                2000: -3_000,
                6000: 1_000,
                6002: 2_000,
              });
            },
          );

          await t.test(
            'a person without the right finds no button, and pressing it anyway shows and books nothing',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '20', from: '2025-01-01', months: 2 },
              ]);
              await ok(cost.issue('20'));
              const count = await entries(owner);
              const button =
                /name="stepButton" value="[^"]*custom_recognize_over_time/u;
              /** The buyer's one role, without one right, for the time of `work`. */
              const without = async (
                permission: string,
                work: () => Promise<void>,
              ) => {
                const revoked = await pool.query<{ role_id: string }>(
                  `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                   FROM platform.current_policy_roles r
                   WHERE (r.tenant_id,r.environment_id,r.role_id) = (g.tenant_id,g.environment_id,g.role_id)
                     AND (g.tenant_id,g.environment_id,g.permission_id) = ($1,$2,$3)
                     AND r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL RETURNING g.role_id`,
                  [...scope, permission],
                );
                assert.ok(
                  revoked.rowCount,
                  `the buyer never held ${permission}`,
                );
                try {
                  await work();
                } finally {
                  await pool.query(
                    'UPDATE platform.current_policy_permission_grants SET revoked_at = NULL WHERE (tenant_id,environment_id,permission_id) = ($1,$2,$3) AND role_id = ANY($4::uuid[])',
                    [...scope, permission, revoked.rows.map((r) => r.role_id)],
                  );
                }
              };
              const refusedAnyway = async () => {
                const forced = await pressed(owner, BUYER);
                assert.equal(
                  forced.statusCode,
                  403,
                  'a person without the right read what a month would book',
                );
                assert.doesNotMatch(forced.html, /10\.00|Prepaid|2025-01/u);
              };
              assert.match((await page(owner, undefined, BUYER)).html, button);
              await without(
                `${NS}permission.bookkeeping_recognition_run`,
                async () => {
                  const shown = await page(owner, undefined, BUYER);
                  assert.equal(shown.statusCode, 200);
                  assert.doesNotMatch(
                    shown.html,
                    button,
                    'a person without the right was offered the button',
                  );
                  assert.match((await page(owner)).html, button);
                  await refusedAnyway();
                },
              );
              // The ledger asks for its own right as well.
              await without(
                'northstar.ledger:permission.recognition_run',
                refusedAnyway,
              );
              assert.equal(await entries(owner), count);
            },
          );

          await t.test(
            'the months add up to the cent, 1,000.00 over 3 and many others',
            async () => {
              const shares = async (total: number, months: number) =>
                (
                  await trusted<{ rows: { amount: string; date: string }[] }>(
                    "SELECT north_star_internal.ledger_recognition_equal_months($1,'2025-01-31',$2,'2025-02-10') AS rows",
                    [total, months],
                  )
                )[0]!.rows;
              const three = await shares(100_000, 3);
              assert.deepEqual(
                three.map((r) => [r.amount, r.date]),
                [
                  ['33333', '2025-02-10'],
                  ['33333', '2025-02-28'],
                  ['33334', '2025-03-31'],
                ],
                'the shares of 1,000.00 are not 333.33, 333.33 and 333.34',
              );
              for (const [total, months] of [
                [1, 120],
                [100, 7],
                [999_999, 11],
                [123_457, 24],
                [5, 1],
              ] as const)
                assert.deepEqual(
                  (await shares(total, months)).map((r) => BigInt(r.amount)),
                  spreadEqualPeriods({
                    totalMinor: BigInt(total),
                    start: '2025-01-01',
                    periods: months,
                  }).map((l) => l.amountMinor),
                );
              const owner = await company();
              await ok(
                (
                  await bill(owner, '2025-03-15', [
                    { amount: '1000', from: '2025-03-20', months: 3 },
                  ])
                ).issue('1000'),
              );
              await runAll(owner, 3);
              assert.deepEqual(await costByMonth(owner), {
                '2025-03': 33_333,
                '2025-04': 33_333,
                '2025-05': 33_334,
              });
              assert.equal((await balances(owner))[PREPAID], undefined);
            },
          );

          await t.test(
            'revenue over time and a cost of the same month are one entry, each on its own sides',
            async () => {
              const owner = await company();
              for (const [code, kind] of [
                ['2200', 'deferred_revenue'],
                ['4000', 'revenue'],
              ] as const)
                await pool.query(
                  'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
                  [...scope, owner, code, role(kind)],
                );
              const cost = await bill(owner, '2025-01-10', [
                { amount: '200', from: '2025-01-01', months: 2 },
              ]);
              await ok(cost.issue('200'));
              // This application has no customer invoice: its row is stored here.
              await pool.query(
                `INSERT INTO platform.ledger_recognition_schedule (tenant_id,environment_id,company_id,entity_id,record_id,line_id,role_id,
                   currency_code,issue_entry_id,deferred_account_id,period_index,period_count,period_month,accounting_date,amount_minor,
                   line_total_minor,invoice_net_minor,counterparty_id)
                 SELECT s.tenant_id,s.environment_id,s.company_id,'northstar.app:entity.invoice',gen_random_uuid(),gen_random_uuid(),$2,
                   s.currency_code,s.issue_entry_id,a.account_id,1,1,'2025-01-01','2025-01-31',5000,5000,5000,s.counterparty_id
                 FROM platform.ledger_recognition_schedule s JOIN platform.ledger_accounts a
                   ON a.company_id=s.company_id AND a.account_code='2200' WHERE s.record_id=$1 AND s.period_index=1`,
                [cost.recordId, role('revenue')],
              );
              const both = await press(RUN, owner);
              assert.deepEqual(
                [...both.review.rows].sort(),
                [
                  ['1400 Prepaid expenses', '', '100.00'],
                  ['2200 2200', '50.00', ''],
                  ['4000 4000', '', '50.00'],
                  ['6000 Expenses', '100.00', ''],
                ],
                'income and cost of one month are on the wrong sides',
              );
              assert.match(
                both.review.summary,
                /Revenue recognized over time is in the same entry: 1 move\./u,
              );
            },
          );

          await t.test(
            'ending early books the rest once, and taking that back brings the months back',
            async () => {
              const owner = await company();
              const other = await company();
              const start = month(-1);
              const cost = await bill(owner, start, [
                { amount: '1200', from: start, months: 12 },
              ]);
              const second = await bill(owner, start, [
                { amount: '60', from: month(1), months: 6 },
              ]);
              await ok(cost.issue('1200'));
              await ok(second.issue('60'));
              assert.match(
                await said(press(RUN, owner, cost.recordId)),
                /is not booked yet\. Book the months that are due first, then end the rest\./u,
                'the rest was booked over a month that is still open',
              );
              await press(RUN, owner);
              // On the last day of a month its own share is due as well.
              const pending = await press(RUN, owner).then(
                () => null,
                (error: unknown) => error,
              );
              const booked = pending === null ? 20_000 : 10_000;
              const choice =
                pending ?? (await press(RUN, owner).catch((e: unknown) => e));
              assert.ok(choice instanceof SpreadEndChoiceNeeded);
              assert.deepEqual(
                choice.choices.map((one) => one.recordId).sort(),
                [cost.recordId, second.recordId].sort(),
              );
              assert.match(
                await said(press(RUN, other, cost.recordId)),
                /This bill has no months left to book/u,
                'another company ended this bill',
              );
              const day = await businessDay(owner);
              const ended = await press(RUN, owner, cost.recordId, true);
              assert.match(
                ended.review.summary,
                /^End this cost early: every month left is booked now, once, in one entry of/u,
              );
              assert.deepEqual(ended.review.rows, [
                ['6000 Expenses', ((120_000 - booked) / 100).toFixed(2), ''],
                [
                  '1400 Prepaid expenses',
                  '',
                  ((120_000 - booked) / 100).toFixed(2),
                ],
              ]);
              assert.notEqual(ended.again, 'admitted', 'the rest booked twice');
              assert.deepEqual(
                await balances(owner),
                { [EXPENSE]: 120_000, [PREPAID]: 6_000, [PAYABLE]: -126_000 },
                'the early end did not book exactly the rest of that one bill',
              );
              assert.equal(
                (
                  await pool.query<{ day: string }>(
                    `SELECT to_char(x.accounting_date,'YYYY-MM-DD') AS day FROM platform.ledger_entries x
                     WHERE (x.tenant_id,x.environment_id,x.company_id,x.reason_code)=($1,$2,$3,'recognition.end')`,
                    [...scope, owner],
                  )
                ).rows[0]!.day,
                day,
              );
              const count = await entries(owner);
              assert.match(
                await said(press(RUN, owner, cost.recordId)),
                /This bill has no months left to book/u,
                'an ended cost was ended again',
              );
              assert.equal(await entries(owner), count);
              const undone = await press(REVERSE, owner);
              assert.match(
                undone.review.summary,
                /It ended \S+ early: the months of that bill come back on their own days\./u,
              );
              assert.deepEqual(await balances(owner), {
                [EXPENSE]: booked,
                [PREPAID]: 126_000 - booked,
                [PAYABLE]: -126_000,
              });
            },
          );

          await t.test(
            'a bill with months in the books is not voided, and every entry is named',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '1200', from: '2025-01-01', months: 12 },
              ]);
              await ok(cost.issue('1200'));
              await runAll(owner, 2);
              const count = await entries(owner);
              assert.equal(
                await said(cost.void()),
                'This bill cannot be voided while months of its cost are in the books: 2025-01-31 100.00, 2025-02-28 100.00. Undo them first with “Take back the last months booked”, the latest first, then void the bill. Nothing was changed. If no page has the button “Take back the last months booked”, add it in Customize; it comes with “Income and costs over time”.',
                'a bill was voided under months that stay in the books',
              );
              assert.equal(await entries(owner), count);
              await press(REVERSE, owner);
              assert.match(
                await said(cost.void()),
                /in the books: 2025-01-31 100\.00\. Undo/u,
              );
              await press(REVERSE, owner);
              await ok(cost.void());
              assert.deepEqual(await balances(owner), {});
              assert.equal(
                await close(owner, '2025-03-31'),
                'admitted',
                'Close waits for a month of a voided bill',
              );
              assert.equal(
                await said(press(RUN, owner)),
                NOTHING_DUE,
                'a month of a voided bill was due',
              );
            },
          );

          await t.test(
            'a month and a void confirmed at the same moment never both stand',
            async () => {
              const make = async (owner: string) => {
                const cost = await bill(owner, '2025-01-10', [
                  { amount: '20', from: '2025-01-01', months: 2 },
                ]);
                await ok(cost.issue('20'));
                return cost;
              };
              // One after the other, either way round.
              const gone = await company();
              const first = await make(gone);
              assert.notEqual(
                await said(
                  press(RUN, gone, undefined, false, () => ok(first.void())),
                ),
                'admitted',
                'a month reviewed before the void was booked after it',
              );
              const kept = await company();
              const second = await make(kept);
              await press(RUN, kept);
              assert.notEqual(
                await said(second.void()),
                'admitted',
                'a booked month outlived its bill',
              );
              // And together.
              for (let round = 0; round < 6; round += 1) {
                const owner = await company();
                const cost = await make(owner);
                const [booked, voided] = await Promise.all([
                  said(press(RUN, owner)),
                  said(cost.void()),
                ]);
                assert.equal(
                  [booked, voided].filter((one) => one === 'admitted').length,
                  1,
                  `a booked month outlived its bill: ${booked} / ${voided}`,
                );
                assert.deepEqual(
                  await balances(owner),
                  voided === 'admitted'
                    ? {}
                    : { [EXPENSE]: 1_000, [PREPAID]: 1_000, [PAYABLE]: -2_000 },
                );
              }
            },
          );

          await t.test(
            'a closed month is refused in words, and Close waits for the months due',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '20', from: '2025-01-01', months: 2 },
              ]);
              await ok(cost.issue('20'));
              assert.match(
                await close(owner, '2025-01-31'),
                /ledger\.closeRecognitionDue: 1 /u,
                'the books closed over a month that was due',
              );
              await press(RUN, owner);
              assert.equal(await close(owner, '2025-01-31'), 'admitted');
              assert.match(
                await said(press(REVERSE, owner)),
                /reopen the books/u,
              );
              const late = await company();
              const rest = await bill(late, month(0), [
                { amount: '20', from: month(1), months: 2 },
              ]);
              await ok(rest.issue('20'));
              const day = await businessDay(late);
              assert.equal(await close(late, day), 'admitted');
              const count = await entries(late);
              assert.equal(
                await said(press(RUN, late, rest.recordId)),
                `The books are closed through ${day}, so nothing can be booked on ${day}. Reopen that month with “Open a closed month again (reopen books)” first. Nothing was changed. If no page has the button “Open a closed month again (reopen books)”, add it in Customize; it comes with “Books”.`,
                'a closed month was not refused in words',
              );
              assert.equal(await entries(late), count);
            },
          );

          await t.test(
            'a line that cannot be spread is refused in words',
            async () => {
              const owner = await company();
              for (const [line, words] of [
                [
                  { amount: '20', from: '2025-01-01' },
                  /needs both the first month and the number of months/u,
                ],
                [
                  { amount: '20', months: 3 },
                  /needs both the first month and the number of months/u,
                ],
                [
                  { amount: '20', from: '2025-01-01', months: 0 },
                  /whole number from 1 to 120/u,
                ],
                [
                  { amount: '20', from: '2025-01-01', months: 121 },
                  /whole number from 1 to 120/u,
                ],
                [
                  { amount: '-20', from: '2025-01-01', months: 2 },
                  /^A line with an amount below zero cannot be booked on this document\./u,
                ],
              ] as const)
                assert.match(
                  await said(
                    (
                      await bill(owner, '2025-01-10', [{ amount: '50' }, line])
                    ).review(),
                  ),
                  words,
                );
              assert.equal(await entries(owner), 0);
            },
          );

          await t.test(
            'a line with tax that is not claimed back cannot be spread, and says so',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '1200', from: '2025-01-01', months: 12 },
              ]);
              // Tax on such a bill is not joined yet: its facts are given here.
              const plan = (nonRecoverable: string) =>
                said(
                  trusted(
                    `WITH b AS (SELECT p.release_id AS released, north_star_internal.open_item_post_binding(p.release_id,
                           '${NS}operation.custom_fee_note_action_issue','northstar.openitem:capability.open_item_issue') AS binding
                         FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)),
                       f AS (SELECT b.binding, north_star_internal.open_item_post_facts(b.binding,
                           north_star_internal.ledger_release_projection(b.released,'northstar.compiler:projection-family.storage-target'),$3,$4) AS facts FROM b)
                     SELECT north_star_internal.open_item_post_scheduled_plan(f.binding,$4,$3,
                       f.facts||jsonb_build_object('allocations',jsonb_build_array(jsonb_build_object(
                         'lineId',f.facts#>>'{lines,0,lineId}','componentId','tax','nonRecoverable',$5::text))),
                       jsonb_build_array(jsonb_build_object('componentId','tax','tax',$5::text,'recoverable','0'))) FROM f`,
                    [...scope, cost.recordId, owner, nonRecoverable],
                  ),
                );
              assert.equal(await plan('0'), 'admitted');
              assert.match(
                await plan('96'),
                /^A line with tax that cannot be claimed back cannot be spread over months\./u,
              );
            },
          );

          await t.test(
            'the database refuses a month booked before its day without an early end',
            async () => {
              const owner = await company();
              const cost = await bill(owner, '2025-01-10', [
                { amount: '20', from: '2025-01-01', months: 2 },
              ]);
              await ok(cost.issue('20'));
              await press(RUN, owner);
              // A faulty path: a balanced entry of January that takes February.
              const release = (
                await pool.query<{ id: string }>(
                  'SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
                  scope,
                )
              ).rows[0]!.id;
              assert.match(
                await said(
                  trusted(
                    `WITH s AS (SELECT * FROM platform.ledger_recognition_schedule WHERE record_id=$1 AND period_index=2),
                       a AS (SELECT p.revenue_account_id AS cost FROM platform.ledger_recognition_postings p WHERE p.company_id=$2 LIMIT 1),
                       x AS (SELECT gen_random_uuid() AS run),
                       n AS (SELECT north_star_internal.ledger_write_entry($3,$2,'recognition',
                           jsonb_build_object('instant',north_star_internal.ledger_recognition_instant($2,'2025-01-31')),'CAD',
                           jsonb_build_array(jsonb_build_object('accountId',a.cost,'roleId',s.role_id,'qualifier',NULL,'side','D','amount',s.amount_minor::text),
                             jsonb_build_object('accountId',s.deferred_account_id,'roleId','${PREPAID}','qualifier',NULL,'side','C','amount',s.amount_minor::text)),
                           jsonb_build_object('sourceTypeId','northstar.ledger:source.recognition_run','recordId',x.run,'sourceHeaderRevision',1,
                             'sourceLineSetVersion',0,'ruleId','northstar.ledger:rule.recognition_by_months','ruleVersion',1,'mapVersion',1,
                             'recognizedThrough','2025-01-31','reasonCode','recognition.run'),NULL) AS entry FROM s,a,x),
                       r AS (INSERT INTO platform.ledger_recognition_runs (tenant_id,environment_id,company_id,run_id,currency_code,action,
                           run_date,entry_id,confirmed_digest,invocation_id)
                         SELECT s.tenant_id,s.environment_id,$2,x.run,'CAD','run','2025-01-31',n.entry,repeat('0',64),gen_random_uuid()
                         FROM s,x,n RETURNING run_id)
                     INSERT INTO platform.ledger_recognition_postings (tenant_id,environment_id,company_id,schedule_id,sequence,run_id,
                         effect,revenue_account_id,amount_minor)
                       SELECT s.tenant_id,s.environment_id,$2,s.schedule_id,1,r.run_id,1,a.cost,s.amount_minor FROM s,a,r`,
                    [cost.recordId, owner, release],
                    [],
                    true,
                  ),
                ),
                /recognition\.earlyMonth/u,
                'a month was booked before its day',
              );
            },
          );
        } finally {
          await app.close();
        }
      },
    );
  },
);

// postgres-suite: postgres-50 (estimate 110 s)
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { FakeHostedCardProvider } from '../../packages/postgres-provider/src/hosted-card-provider.js';
import {
  acceptHostedCapture,
  completeHostedCapture,
  dispatchHostedLink,
} from '../../packages/postgres-provider/src/hosted-card-service.js';
import { hostedCardGateway } from '../../packages/postgres-provider/src/hosted-card-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { withDecisionAccount } from '../helpers/staff-decision-checks.js';
import {
  APPLY,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
  note,
  line,
  openItemApplication,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';

test('hosted card collection settles a declared invoice', async (t) => {
  await withEphemeralPostgres(
    'hosted-card',
    async ({ pool, connection }) => {
      const slug = 'hosted-card';
      const url =
        'postgresql://' +
        String(connection.user) +
        '@' +
        String(connection.host) +
        ':' +
        String(connection.port) +
        '/' +
        String(connection.database);
      const runtime = await createComposedApplicationRuntime({
        databaseUrl: url,
        tenantSlug: slug,
        compiledApplication: openItemApplication({
          posting: true,
          hostedCollection: true,
        }),
        migrationsDirectory,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      });
      const world = worldOver(runtime, String(connection.database), url, slug);
      const roles = [
        'north_star_runtime',
        'north_star_workflow_worker',
        'north_star_card_verifier',
        'north_star_card_settlement',
      ];
      const pools = roles.map((user) => new pg.Pool({ ...connection, user }));
      const files = await mkdtemp(join(tmpdir(), 'fake-hosted-'));
      const provider = new FakeHostedCardProvider(files, Date.now);
      const gateway = hostedCardGateway(
        pools[0]!,
        'https://identity.invalid',
        (m, s) => provider.reveal(m, s),
      );
      const run = <T>(
        work: (view: Parameters<typeof gateway.prepare>[0]) => Promise<T>,
      ) =>
        runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          work,
        );
      try {
        const actor = await run(async (v) => v.principalId);
        const { tenant, environment } = (
          await pool.query<{ tenant: string; environment: string }>(
            'SELECT tenant_id AS tenant,environment_id AS environment FROM platform.active_release_pointers JOIN platform.tenants ON tenants.id=tenant_id WHERE slug=$1',
            [slug],
          )
        ).rows[0]!;
        const scope = [tenant, environment, COMPANY];
        const party = randomUUID();
        async function ok(result: ReturnType<typeof world.invoke>) {
          const out = await result;
          assert.equal(out.outcome, 'succeeded', JSON.stringify(out));
        }
        await ok(
          world.invoke('custom_account_create', {
            recordId: party,
            values: { 'northstar.app:field.custom_account_name': 'Customer' },
            relations: {},
          }),
        );
        await pool.query(
          "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES($1,$2,$3,'2000-01-01')",
          scope,
        );
        await pool.query(
          'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
          scope,
        );
        for (const [code, role] of [
          ['1100', 'receivable'],
          ['1050', 'undeposited_funds'],
          ['4000', 'revenue'],
        ])
          await pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES($1,$2,$3,gen_random_uuid(),$4,$5,$4)',
            [...scope, code, 'northstar.ledger:role.' + role],
          );
        async function invoice() {
          const id = randomUUID(),
            child = randomUUID();
          await ok(
            world.invoke('custom_fee_note_create', {
              recordId: id,
              legalEntityId: COMPANY,
              values: {
                [note('name')]: 'Invoice',
                [note('currency')]: 'CAD',
                [note('document_date')]: '2020-05-03',
              },
              relations: { [NOTE_ACCOUNT]: party },
            }),
          );
          await ok(
            world.invoke('custom_fee_note_lines_create', {
              recordId: child,
              legalEntityId: COMPANY,
              values: {
                [line('line_number')]: '1',
                [line('item')]: 'northstar.ledger:role.revenue',
                [line('amount')]: '168',
              },
              relations: { [NOTE_LINES_PARENT]: id },
            }),
          );
          const preview = await previewPosting(
            pool,
            world,
            'custom_fee_note_action_issue',
            id,
            COMPANY,
          );
          await ok(
            world.invoke('custom_fee_note_action_issue', {
              recordId: id,
              expectedRevision: 1,
              arguments: {
                total: '168',
                lineSetDigest: openItemLineSetDigest([
                  { recordId: child, revision: 1 },
                ]),
                postingDigest: preview.postingDigest,
              },
            }),
          );
          return id;
        }
        const target = await invoice();
        await withDecisionAccount(
          pool,
          connection,
          {
            tenantId: tenant,
            environmentId: environment,
            company: COMPANY,
            principal: actor,
          },
          async (account) => {
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          SELECT tenant_id,environment_id,role_id,x,'northstar.runtime:connector.hosted_card' FROM platform.current_policy_memberships
          CROSS JOIN unnest(ARRAY['northstar.runtime:permission.card_collect','northstar.runtime:permission.card_merchant_enable']) x WHERE membership_id=$1`,
              [account.membership],
            );
            async function confirm(kind: string, id: string) {
              const choice = { kind, company: COMPANY, targets: [id] };
              const reviewed = await account.identity.review(
                choice,
                account.handle,
              );
              const proof = await scoped(
                account.identity.pool,
                account.realm,
                async (client) =>
                  (
                    await client.query<{ id: MintedUuid }>(
                      "SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes') AS id",
                      [
                        tenant,
                        environment,
                        digest(account.handle),
                        actor,
                        COMPANY,
                        kind,
                        [id],
                        reviewed.digest,
                      ],
                    )
                  ).rows[0]!.id,
              );
              await applyStaffDecision(account.verifier, account.realm, {
                proof_id: proof,
                decision_kind: kind,
                company_id: COMPANY,
              });
            }
            const installation = await run((v) =>
              gateway.proposeMerchant(v, COMPANY),
            );
            await confirm('cardMerchant', installation);
            const scope = {
              tenant,
              environment,
              company: COMPANY,
              installation,
            };
            const merchant = (
              await pool.query<{ merchant: string }>(
                'SELECT merchant FROM platform.card_merchants WHERE installation=$1',
                [installation],
              )
            ).rows[0]!.merchant;
            const route = {
              merchant,
              keyVersion: 'synthetic-1',
              verificationKey: randomBytes(32),
            };
            const clientKey = randomUUID();
            const occurrence = await run((v) =>
              gateway.prepare(v, COMPANY, APPLY, target, 2, clientKey),
            );
            assert.equal(
              await dispatchHostedLink(pools[1]!, scope, provider),
              false,
              'a draft reached the provider',
            );
            await confirm('cardCollection', occurrence);
            assert.ok(await dispatchHostedLink(pools[1]!, scope, provider));
            const hosted = await run((v) =>
              gateway.reveal(v, COMPANY, target, occurrence),
            );
            const event = await provider.pay(hosted.split('/').at(-1)!);
            const incoming = (event: Parameters<typeof provider.sign>[0]) => {
              const { body, signature } = provider.sign(event, route);
              return acceptHostedCapture(
                pools[2]!,
                installation,
                route,
                body,
                signature,
                Date.now(),
              );
            };
            const booked = async () =>
              Number(
                (
                  await pool.query(
                    'SELECT count(*) AS n FROM platform.card_settlements WHERE occurrence=$1',
                    [occurrence],
                  )
                ).rows[0].n,
              );
            assert.equal(
              await booked(),
              0,
              'checkout changed the invoice before verification',
            );
            await t.test(
              'unverified capture cannot enter the inbox',
              async () => {
                const { body, signature } = provider.sign(event, {
                  ...route,
                  verificationKey: randomBytes(32),
                });
                await assert.rejects(
                  acceptHostedCapture(
                    pools[2]!,
                    installation,
                    route,
                    body,
                    signature,
                    Date.now(),
                  ),
                  /card.invalidSignature/u,
                  'forged capture was accepted',
                );
              },
            );
            const first = await incoming(event);
            const again = await incoming(event);
            assert.equal(again, first);
            const redelivery = await incoming({
              ...event,
              eventId: randomUUID(),
            });
            const outcomes = await Promise.all(
              [first, redelivery].map((id) =>
                completeHostedCapture(pools[3]!, id),
              ),
            );
            if (outcomes.some((o) => o !== 'booked')) {
              // Re-run the private accounting check in a transaction that
              // always rolls back, exposing its exact failing gate to CI.
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  [tenant, environment],
                );
                await client.query(
                  'SELECT north_star_internal.card_book(c,e) FROM platform.card_collections c,platform.card_inbox e WHERE c.occurrence=$1 AND e.inbox_id=$2',
                  [occurrence, first],
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            }
            assert.deepEqual(outcomes, ['booked', 'booked']);
            assert.equal(await booked(), 1);
            const [status] = await run((v) =>
              gateway.statuses(v, COMPANY, target),
            );
            assert.ok(status?.receipt && status.application);
            const receipt = status.receipt;
            const numbers = await pool.query(
              'SELECT number FROM platform.open_item_issued_numbers WHERE record_id=$1',
              [receipt],
            );
            assert.deepEqual(
              numbers.rows,
              [{ number: 'RC-000001' }],
              'unexpected receipt numbers',
            );
            const legs = await pool.query(
              'SELECT role_id,side,amount::text FROM platform.ledger_lines JOIN platform.ledger_entries USING(tenant_id,environment_id,entry_id) WHERE record_id=$1 ORDER BY side',
              [receipt],
            );
            assert.deepEqual(legs.rows, [
              {
                role_id: 'northstar.ledger:role.receivable',
                side: 'C',
                amount: '16800',
              },
              {
                role_id: 'northstar.ledger:role.undeposited_funds',
                side: 'D',
                amount: '16800',
              },
            ]);
            const balances = async () =>
              scoped(
                pool,
                account.realm,
                async (client) =>
                  (
                    await client.query<{ receipt: string; invoice: string }>(
                      `SELECT
          north_star_internal.card_item(l->'source',receipt,company_id)->>'balanceFieldId' AS receipt,
          north_star_internal.card_item(l->'target',invoice,company_id)->>'balanceFieldId' AS invoice FROM platform.card_collections c,
          LATERAL north_star_internal.card_layout(c.release_id,c.binding) l WHERE occurrence=$1`,
                      [occurrence],
                    )
                  ).rows[0],
              );
            assert.deepEqual(await balances(), {
              receipt: '0.00',
              invoice: '0.00',
            });
            await ok(
              world.invoke('custom_receipt_application_archive', {
                recordId: receipt,
                expectedRevision: 3,
                arguments: { applicationIds: [status.application] },
              }),
            );
            assert.deepEqual(await balances(), {
              receipt: '168.00',
              invoice: '168.00',
            });
            assert.equal(
              await completeHostedCapture(pools[3]!, first),
              'booked',
            );
            assert.deepEqual(await balances(), {
              receipt: '168.00',
              invoice: '168.00',
            });
            const voided = await world
              .invoke('custom_receipt_action_void', {
                recordId: receipt,
                expectedRevision: 4,
                arguments: {},
              })
              .catch((error: unknown) => String(error));
            assert.match(
              JSON.stringify(voided),
              /card.protectedReceipt/u,
              'generic Void reversed captured funds',
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE membership_id=$1',
              [account.membership],
            );
            await assert.rejects(
              run((v) =>
                gateway.prepare(v, COMPANY, APPLY, target, 2, clientKey),
              ),
              /card.unavailable/u,
              'revoked request returned saved result',
            );
          },
        );
      } finally {
        await Promise.all(pools.map((p) => p.end()));
        await runtime.close();
        await rm(files, { recursive: true, force: true });
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});

// postgres-suite: postgres-1 (estimate 1068 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import {
  archivedRuntimeRead,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-runtime-process.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  CARD_COLLECTION_OPERATION_READER,
  openItemLineSetDigest,
} from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { FakeHostedCardProvider } from '../../packages/postgres-provider/src/hosted-card-provider.js';
import {
  acceptHostedCapture,
  completeHostedCapture,
  dispatchHostedLink,
  reconcileHostedLink,
  settleNextHostedCapture,
} from '../../packages/postgres-provider/src/hosted-card-service.js';
import { hostedCardGateway } from '../../packages/postgres-provider/src/hosted-card-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { withDecisionAccount } from '../helpers/staff-decision-checks.js';
import {
  APPLY,
  NOTE,
  CREDIT,
  credit,
  CREDIT_ACCOUNT,
  NOTE_ACCOUNT,
  RECEIPT_ACCOUNT,
  receipt as receiptField,
  NOTE_LINES_PARENT,
  note,
  line,
  hostedCardLineage,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { requireCommit } from '../helpers/archived-commit.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';

type DecisionAccount = Parameters<Parameters<typeof withDecisionAccount>[3]>[0];
const PRECEDING_READER = 'b3b23c0ccf2c637c86d1d32c068e31a8a893ea2d';
const RETIRED_APPROVALS_BASE = '811eae34899da46a9e39ed32356fd673abde336a';
async function consumeDecision(
  account: DecisionAccount,
  actor: string,
  kind: string,
  id: string,
  company: string,
) {
  const choice = { kind, company, targets: [id] };
  const reviewed = await account.identity.review(choice, account.handle);
  const proof = await scoped(
    account.identity.pool,
    account.realm,
    async (client) =>
      (
        await client.query<{ id: MintedUuid }>(
          "SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes') AS id",
          [
            account.realm.tenantId,
            account.realm.environmentId,
            digest(account.handle),
            actor,
            company,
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
    company_id: company,
  });
}

test('hosted card collection settles a declared invoice', async () => {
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
      // Use the archived reader's base for both releases so unrelated reader
      // floors do not obscure the card-specific refusal and rollback witness.
      // X30 merge: the archived reader's own base still declares the retired
      // legacy purchase-order approval types, which today's compiler refuses.
      // X30's commit on that same main (b3b23c0cc) retires them; its declared
      // approval readers are stripped so the archived reader still reads it.
      requireCommit(RETIRED_APPROVALS_BASE);
      const lineage = hostedCardLineage(
        withoutCapabilityMoves(
          JSON.parse(
            execFileSync(
              'git',
              [
                'show',
                RETIRED_APPROVALS_BASE + ':apps/web/release/app.authored.json',
              ],
              { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
            ),
          ),
        ),
      );
      const runtimeOptions = {
        databaseUrl: url,
        tenantSlug: slug,
        compiledApplication: lineage.envelope,
        migrationsDirectory,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true as const,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      };
      const runtime = await createComposedApplicationRuntime(runtimeOptions);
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
      // Roll back and re-activate through the kernel after admission. Both
      // swaps commit, so the issued view names the same release at an old fence.
      const afterSwap = <T>(
        work: (view: Parameters<typeof gateway.prepare>[0]) => Promise<T>,
      ) =>
        run(async (view) => {
          const parent = await createComposedApplicationRuntime({
            ...runtimeOptions,
            releaseSelection: {
              kind: 'rollback',
              targetReleaseRoot: lineage.parentRoot,
            },
          });
          await parent.close();
          const current =
            await createComposedApplicationRuntime(runtimeOptions);
          try {
            await run(async (live) => {
              assert.equal(live.release.releaseId, view.release.releaseId);
              assert.equal(live.pointer.pointerId, view.pointer.pointerId);
              assert.equal(live.pointer.fence, view.pointer.fence + 2);
            });
            return await work(view);
          } finally {
            await current.close();
          }
        });
      try {
        const grants = await pool.query<{
          role: string;
          attest: boolean;
          book: boolean;
          write: boolean;
        }>(
          `SELECT role,
          has_function_privilege(role,'platform.card_attest(uuid,uuid,uuid,text,text,uuid,uuid,uuid,bigint,text,timestamptz)','EXECUTE') AS attest,
          has_function_privilege(role,'platform.card_complete(uuid)','EXECUTE') AS book,
          has_table_privilege(role,'platform.card_settlements','INSERT') AS write
          FROM unnest($1::text[]) role`,
          [roles],
        );
        assert.deepEqual(
          grants.rows.map((g) => [g.attest, g.book, g.write]),
          [
            [false, false, false],
            [false, false, false],
            [true, false, false],
            [false, true, false],
          ],
          'inbox or money authority escaped its service login',
        );
        const actor = await run(async (v) => v.principalId);
        const { tenant, environment } = (
          await pool.query<{ tenant: string; environment: string }>(
            'SELECT tenant_id AS tenant,environment_id AS environment FROM platform.active_release_pointers JOIN platform.tenants ON tenants.id=tenant_id WHERE slug=$1',
            [slug],
          )
        ).rows[0]!;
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
        async function books(company: string) {
          const scope = [tenant, environment, company];
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES($1,$2,$3,'2000-01-01') ON CONFLICT(tenant_id,environment_id,company_id) DO UPDATE SET books_start=excluded.books_start",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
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
        }
        await books(COMPANY);
        async function invoice(
          company: string = COMPANY,
          id: string = randomUUID(),
          amount = '168',
        ) {
          const child = randomUUID();
          await ok(
            world.invoke('custom_fee_note_create', {
              recordId: id,
              legalEntityId: company,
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
              legalEntityId: company,
              values: {
                [line('line_number')]: '1',
                [line('item')]: 'northstar.ledger:role.revenue',
                [line('amount')]: amount,
              },
              relations: { [NOTE_LINES_PARENT]: id },
            }),
          );
          const preview = await previewPosting(
            pool,
            world,
            'custom_fee_note_action_issue',
            id,
            company,
          );
          await ok(
            world.invoke('custom_fee_note_action_issue', {
              recordId: id,
              expectedRevision: 1,
              arguments: {
                total: amount,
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
            const grant = async (permission: string) =>
              pool.query(
                "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) SELECT tenant_id,environment_id,role_id,$2,'northstar.runtime:connector.hosted_card' FROM platform.current_policy_memberships WHERE membership_id=$1",
                [account.membership, permission],
              );
            await grant('northstar.runtime:permission.card_collect');
            await assert.rejects(
              run((v) => gateway.proposeMerchant(v, COMPANY)),
              /card.unavailable/u,
              'collection authority enabled a merchant',
            );
            await grant('northstar.runtime:permission.card_merchant_enable');
            const confirm = (
              kind: string,
              id: string,
              company: string = COMPANY,
            ) => consumeDecision(account, actor, kind, id, company);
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
            const page =
              '/?' +
              new URLSearchParams({
                surface: 'northstar.app:surface.custom_fee_note_detail',
                record: target,
                'northstar.app:parameter.custom_fee_note_get_legal_entity_scope':
                  COMPANY,
              });
            const gateways = {
              queryGateway: runtime.queryGateway,
              operationGateway: runtime.operationGateway,
              operationMediation: runtime.operationMediation,
              hostedCards: gateway,
            };
            const invoicePage = await run((v) =>
              renderSurfaceRuntimeWithData(v, page, gateways),
            );
            assert.equal(invoicePage.statusCode, 200);
            assert.match(
              invoicePage.html,
              /Collect by pay link/u,
              'invoice did not offer the declared collection',
            );
            const collect = (revision: string) =>
              run((v) =>
                submitSurfaceRuntimeIntent(
                  v,
                  page,
                  {
                    cardPrepare: APPLY,
                    cardInvoice: target,
                    cardRevision: revision,
                    cardKey: randomUUID(),
                  },
                  gateways,
                ),
              );
            const changedDebt = await collect('1');
            assert.equal(changedDebt.statusCode, 409);
            assert.match(changedDebt.html, /data-message="CARD_DEBT_CHANGED"/u);
            assert.match(changedDebt.html, /refresh the invoice/i);
            const prepared = await run((v) =>
              submitSurfaceRuntimeIntent(
                v,
                page,
                {
                  cardPrepare: APPLY,
                  cardInvoice: target,
                  cardRevision: '2',
                  cardKey: clientKey,
                },
                gateways,
              ),
            );
            assert.equal(prepared.statusCode, 200, prepared.html);
            const preparedReceipt = async () =>
              (
                await pool.query<{ occurrence: string; receipt: string }>(
                  'SELECT occurrence,receipt FROM platform.card_collections WHERE client_key=$1',
                  [clientKey],
                )
              ).rows;
            const original = await preparedReceipt();
            assert.equal(original.length, 1);
            const { occurrence } = original[0]!;
            assert.ok(
              prepared.html.includes(occurrence),
              'clerk confirmation did not identify the saved draft',
            );
            assert.equal(
              await dispatchHostedLink(pools[1]!, scope, provider),
              false,
              'a draft reached the provider',
            );
            const alreadyPending = await collect('2');
            assert.equal(alreadyPending.statusCode, 409);
            assert.match(
              alreadyPending.html,
              /data-message="CARD_COLLECTION_PENDING"/u,
            );
            assert.match(alreadyPending.html, /open the existing collection/i);
            const liveDue = async () =>
              (
                await scoped(
                  pool,
                  account.realm,
                  async (client) =>
                    (
                      await client.query(
                        "SELECT north_star_internal.card_item(north_star_internal.card_layout(release_id,binding)->'target',invoice,company_id)->>'balanceFieldId' AS due FROM platform.card_collections WHERE occurrence=$1",
                        [occurrence],
                      )
                    ).rows[0],
                )
              ).due as string;
            await pool.query(
              "CREATE FUNCTION public.test_card_abort_intent() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'card.abortIntent'; END $$",
            );
            await pool.query(
              "CREATE TRIGGER test_card_abort_intent BEFORE INSERT ON platform.trust_outbox FOR EACH ROW WHEN (NEW.action_id='northstar.openitem:operation.confirm_collection') EXECUTE FUNCTION public.test_card_abort_intent()",
            );
            await assert.rejects(
              confirm('cardCollection', occurrence),
              /card.abortIntent/u,
            );
            assert.equal(
              await dispatchHostedLink(pools[1]!, scope, provider),
              false,
              'rolled-back confirmation reached the provider',
            );
            assert.equal(
              (await readdir(files)).length,
              0,
              'rolled-back intent created a checkout',
            );
            await pool.query(
              'DROP TRIGGER test_card_abort_intent ON platform.trust_outbox',
            );
            await pool.query('DROP FUNCTION public.test_card_abort_intent()');
            await confirm('cardCollection', occurrence);
            const uncertain = {
              acceptedOccurrences: provider.acceptedOccurrences.bind(provider),
              lookup: async () => null,
              create: async (
                request: Parameters<typeof provider.create>[0],
              ) => {
                const reviewed = await pool.query<{ expires: Date }>(
                  'SELECT expires_at AS expires FROM platform.card_collections WHERE occurrence=$1',
                  [request.occurrence],
                );
                assert.equal(
                  request.expires,
                  reviewed.rows[0]!.expires.getTime(),
                  'dispatch changed the reviewed absolute expiry',
                );
                await provider.create(request);
                throw new Error('test.lostCreateResponse');
              },
            };
            await assert.rejects(
              dispatchHostedLink(pools[1]!, scope, uncertain),
              /lostCreateResponse/u,
            );
            await pool.query(
              "UPDATE platform.card_collections SET lease_until=clock_timestamp()-interval '1 second' WHERE occurrence=$1",
              [occurrence],
            );
            assert.ok(
              await dispatchHostedLink(pools[1]!, scope, {
                acceptedOccurrences:
                  provider.acceptedOccurrences.bind(provider),
                lookup: async () => null,
                create: (r) => provider.create(r),
              }),
            );
            assert.equal(
              (await readdir(files)).filter((n) => n.startsWith(merchant + '.'))
                .length,
              1,
              'retry created a second provider checkout',
            );
            const hosted = await run((v) =>
              gateway.reveal(v, COMPANY, target, occurrence, NOTE),
            );
            assert.equal(
              await liveDue(),
              '168.00',
              'pay link changed the balance before capture',
            );
            await ok(
              world.invoke('custom_credit_note_create', {
                recordId: target,
                legalEntityId: COMPANY,
                values: {
                  [credit('name')]: 'Other document',
                  [credit('currency')]: 'CAD',
                  [credit('document_date')]: '2020-05-03',
                },
                relations: { [CREDIT_ACCOUNT]: party },
              }),
            );
            const otherPage = page.replaceAll(
              'custom_fee_note',
              'custom_credit_note',
            );
            const otherView = await run((v) =>
              renderSurfaceRuntimeWithData(v, otherPage, gateways),
            );
            assert.equal(otherView.statusCode, 200);
            assert.doesNotMatch(
              otherView.html,
              /Show pay link|Awaiting payment/u,
              'a different record type exposed the collection',
            );
            const wrongReveal = await run((v) =>
              submitSurfaceRuntimeIntent(
                v,
                otherPage,
                { cardReveal: occurrence, cardInvoice: target },
                gateways,
              ),
            );
            assert.equal(wrongReveal.statusCode, 409);
            assert.deepEqual(
              await run((v) => gateway.statuses(v, COMPANY, target, CREDIT)),
              [],
              'a different record type exposed the collection',
            );
            await assert.rejects(
              run((v) =>
                gateway.reveal(v, COMPANY, target, occurrence, CREDIT),
              ),
              /card.unavailable/u,
            );
            assert.match(
              (
                await run((v) =>
                  renderSurfaceRuntimeWithData(v, page, gateways),
                )
              ).html,
              /Show pay link/u,
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1',
              [account.membership],
            );
            await assert.rejects(
              run((v) => gateway.reveal(v, COMPANY, target, occurrence, NOTE)),
              /card.unavailable/u,
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE membership_id=$1',
              [account.membership],
            );
            const event = await provider.pay(
              hosted.split('/').at(-1)!,
              merchant,
            );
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
            {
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
            }
            const sharedKeyOtherMerchant = { ...route, merchant: randomUUID() };
            const otherSignature = provider.sign(
              { ...event, merchant: sharedKeyOtherMerchant.merchant },
              sharedKeyOtherMerchant,
            );
            await assert.rejects(
              acceptHostedCapture(
                pools[2]!,
                installation,
                route,
                otherSignature.body,
                otherSignature.signature,
                Date.now(),
              ),
              /card.wrongMerchant/u,
              'wrong merchant crossed the verifier route',
            );
            const first = await incoming(event);
            assert.equal(
              (await run((v) => gateway.statuses(v, COMPANY, target, NOTE)))[0]
                ?.status,
              'captured',
            );
            await assert.rejects(
              run((v) => gateway.reveal(v, COMPANY, target, occurrence, NOTE)),
              /card.unavailable/u,
            );
            assert.equal(await liveDue(), '168.00');
            const again = await incoming(event);
            assert.equal(again, first);
            const rotated = {
              ...route,
              keyVersion: 'synthetic-2',
              verificationKey: randomBytes(32),
            };
            const reSigned = provider.sign(
              { ...event, eventId: randomUUID() },
              rotated,
            );
            const redelivery = await acceptHostedCapture(
              pools[2]!,
              installation,
              rotated,
              reSigned.body,
              reSigned.signature,
              Date.now(),
            );
            const outcomes = await Promise.all(
              [first, redelivery].map((id) =>
                completeHostedCapture(pools[3]!, id),
              ),
            );
            if (outcomes.every((o) => o !== 'booked')) {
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
            assert.deepEqual(
              outcomes,
              ['booked', 'booked'],
              'economic redelivery lost the committed receipt',
            );
            assert.equal(await booked(), 1);
            const [status] = await run((v) =>
              gateway.statuses(v, COMPANY, target, NOTE),
            );
            assert.ok(status?.receipt && status.application);
            const receipt = status.receipt;
            assert.ok(
              status.applied && status.journal && status.number === 'RC-000001',
              'receipt read-back did not name the posted application',
            );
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
            const afterUnapply = await incoming({
              ...event,
              eventId: randomUUID(),
            });
            assert.equal(
              await completeHostedCapture(pools[3]!, afterUnapply),
              'booked',
              'fresh redelivery after Unapply lost the original booking',
            );
            const [replayed] = await run((v) =>
              gateway.statuses(v, COMPANY, target, NOTE),
            );
            assert.deepEqual(
              [
                replayed?.receipt,
                replayed?.number,
                replayed?.journal,
                replayed?.applied,
              ],
              [receipt, 'RC-000001', status.journal, false],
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
            assert.equal(
              (await run((v) => gateway.statuses(v, COMPANY, target, NOTE)))[0]
                ?.applied,
              false,
              'unapplied funds still appeared applied',
            );
            assert.equal(
              (
                await pool.query(
                  'SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE record_id=$1',
                  [receipt],
                )
              ).rows[0].n,
              1,
              'replay or Void reversed the clearing journal',
            );
            const make = async () => {
              const invoiceId = await invoice();
              const id = await run((v) =>
                gateway.prepare(v, COMPANY, APPLY, invoiceId, 2, randomUUID()),
              );
              await confirm('cardCollection', id);
              return { invoiceId, id };
            };
            const sent = async () => {
              const draft = await make();
              assert.ok(await dispatchHostedLink(pools[1]!, scope, provider));
              const link = await run((v) =>
                gateway.reveal(v, COMPANY, draft.invoiceId, draft.id, NOTE),
              );
              return {
                ...draft,
                event: await provider.pay(link.split('/').at(-1)!, merchant),
              };
            };
            const queue = () => run((v) => gateway.queue(v, COMPANY));
            for (const [property, override, expected] of [
              ['minor', 16900, 'card.amountMismatch'],
              ['currency', 'JPY', 'card.currencyMismatch'],
              ['currency', 'ALL', 'card.currencyMismatch'],
              ['currency', 'KWD', 'card.currencyMismatch'],
            ] as const) {
              const attempt = await sent();
              const id = await incoming({
                ...attempt.event,
                [property]: override,
              });
              assert.equal(
                await completeHostedCapture(pools[3]!, id),
                'review',
                'signed ' + property + ' mismatch escaped quarantine',
              );
              assert.ok(
                (await queue()).some(
                  (r) => r.inbox === id && r.reason === expected,
                ),
                'signed ' + property + ' mismatch escaped quarantine',
              );
            }
            const queuePage = await run((v) =>
              submitSurfaceRuntimeIntent(
                v,
                page,
                { cardQueue: '1', cardInvoice: target },
                gateways,
              ),
            );
            assert.match(
              queuePage.html,
              /JPY 16800 ·/u,
              'queue misstated the JPY capture',
            );
            assert.match(queuePage.html, /CAD 169\.00 ·/u);
            assert.match(queuePage.html, /ALL 168\.00 ·/u);
            assert.match(queuePage.html, /KWD 16\.800 ·/u);
            const changed = await incoming({ ...event, minor: 17000 });
            assert.ok(
              (await queue()).some(
                (r) => r.inbox === changed && r.reason === 'card.eventChanged',
              ),
              'changed event escaped review',
            );
            const expired = await make();
            await assert.rejects(
              dispatchHostedLink(pools[1]!, scope, uncertain),
              /lostCreateResponse/u,
            );
            await pool.query(
              "UPDATE platform.card_collections SET first_send=clock_timestamp()-interval '24 hours',lease_until=clock_timestamp()-interval '1 second' WHERE occurrence=$1",
              [expired.id],
            );
            let outsideCalls = 0;
            await dispatchHostedLink(pools[1]!, scope, {
              acceptedOccurrences: provider.acceptedOccurrences.bind(provider),
              lookup: async () => null,
              create: (r) => {
                outsideCalls++;
                return provider.create(r);
              },
            });
            assert.equal(
              outsideCalls,
              0,
              'expired provider retry reached checkout',
            );
            assert.ok(
              (await queue()).some(
                (r) =>
                  r.reference === expired.id &&
                  r.reason === 'card.uncertainDelivery',
              ),
            );
            assert.ok(
              await reconcileHostedLink(pools[1]!, scope, expired.id, provider),
              'company exception did not recover the existing session',
            );
            assert.ok(
              (await queue()).some(
                (r) =>
                  r.reference === expired.id &&
                  r.reason === 'card.sessionKnown',
              ),
            );
            const edited = await sent();
            const layout = async (id: string, part: string) =>
              scoped(
                pool,
                account.realm,
                async (client) =>
                  (
                    await client.query<{ name: string }>(
                      "SELECT north_star_internal.card_layout(release_id,binding)->$2->>'table' AS name FROM platform.card_collections WHERE occurrence=$1",
                      [id, part],
                    )
                  ).rows[0]!.name,
              );
            const table = await layout(edited.id, 'target');
            assert.match(table, /^[a-z0-9_]+$/u);
            await pool.query(
              'UPDATE north_star_module."' +
                table +
                '" SET revision=revision+1 WHERE record_id=$1',
              [edited.invoiceId],
            );
            await assert.rejects(
              run((v) =>
                gateway.reveal(v, COMPANY, edited.invoiceId, edited.id, NOTE),
              ),
              /card.unavailable/u,
              'changed debt exposed a payable link',
            );
            assert.doesNotMatch(
              (
                await run((v) =>
                  renderSurfaceRuntimeWithData(
                    v,
                    page.replace(target, edited.invoiceId),
                    gateways,
                  ),
                )
              ).html,
              /Show pay link/u,
            );
            const stale = await incoming(edited.event);
            assert.equal(
              await completeHostedCapture(pools[3]!, stale),
              'review',
              'changed target revision settled without fresh approval',
            );
            assert.ok(
              (await queue()).some(
                (r) => r.inbox === stale && r.reason === 'card.revisionChanged',
              ),
            );
            const recovery = async () =>
              (
                await pool.query(
                  'SELECT receipt,status,recovery_inbox,decision_deadline FROM platform.card_collections WHERE occurrence=$1',
                  [edited.id],
                )
              ).rows[0]!;
            const beforeRecovery = await recovery();
            const freshTarget = await invoice();
            const freshKey = randomUUID();
            const recoveryRefusal = await afterSwap(async (v) => {
              const moved = await submitSurfaceRuntimeIntent(
                v,
                page.replace(target, freshTarget),
                {
                  cardPrepare: APPLY,
                  cardInvoice: freshTarget,
                  cardRevision: '2',
                  cardKey: freshKey,
                },
                gateways,
              );
              assert.equal(
                (
                  await pool.query(
                    'SELECT occurrence FROM platform.card_collections WHERE client_key=$1',
                    [freshKey],
                  )
                ).rowCount,
                0,
                'fresh card preparation stored a collection after the swap',
              );
              assert.equal(moved.statusCode, 409);
              assert.match(
                moved.html,
                /data-message="OPERATION_RELEASE_MOVED"/u,
              );
              const preparedReplay = await gateway
                .prepare(v, COMPANY, APPLY, target, 2, clientKey)
                .catch((error: unknown) =>
                  assert.fail(
                    'card preparation did not replay its original receipt after the swap: ' +
                      String(error),
                  ),
                );
              assert.equal(
                preparedReplay,
                occurrence,
                'card preparation did not replay its original receipt after the swap',
              );
              assert.deepEqual(await preparedReceipt(), original);
              return gateway
                .recover(v, COMPANY, stale)
                .catch((error: unknown) => error);
            });
            assert.deepEqual(
              await recovery(),
              beforeRecovery,
              'fresh card recovery changed the receipt after the swap',
            );
            assert.ok(recoveryRefusal instanceof Error);
            assert.equal(
              'code' in recoveryRefusal && recoveryRefusal.code,
              'MODULE_WRITE_RELEASE_MOVED',
            );
            assert.equal(
              await run((v) => gateway.recover(v, COMPANY, stale)),
              edited.id,
            );
            const recovered = await recovery();
            assert.equal(recovered.receipt, beforeRecovery.receipt);
            const recoveredReplay = await afterSwap((v) =>
              gateway.recover(v, COMPANY, stale),
            ).catch((error: unknown) =>
              assert.fail(
                'card recovery did not replay its original receipt after the swap: ' +
                  String(error),
              ),
            );
            assert.equal(
              recoveredReplay,
              edited.id,
              'card recovery did not replay its original receipt after the swap',
            );
            assert.deepEqual(await recovery(), recovered);
            const duplicate = await incoming({
              ...edited.event,
              eventId: randomUUID(),
            });
            const neighbor = await sent();
            const neighborInbox = await incoming(neighbor.event);
            assert.equal(
              await settleNextHostedCapture(pools[3]!, installation),
              'booked',
              'draft blocked the next payable capture',
            );
            assert.equal(
              await completeHostedCapture(pools[3]!, neighborInbox),
              'booked',
            );
            await pool.query(
              "UPDATE platform.card_collections SET decision_deadline=clock_timestamp()-interval '1 minute' WHERE occurrence=$1",
              [edited.id],
            );
            assert.equal(
              await run((v) => gateway.recover(v, COMPANY, stale)).catch(
                (error: unknown) =>
                  assert.fail(
                    'expired review could not reopen the same capture: ' +
                      String(error),
                  ),
              ),
              edited.id,
              'expired review could not reopen the same capture',
            );
            await confirm('cardCollection', edited.id);
            assert.equal(
              await completeHostedCapture(pools[3]!, duplicate),
              'review',
              'a different inbox redeemed the fresh approval',
            );
            assert.equal(
              await completeHostedCapture(pools[3]!, stale),
              'booked',
              'fresh decision failed to redeem the stored capture',
            );
            assert.equal(
              (await queue()).filter((r) => r.inbox === stale).length,
              0,
              'resolved capture stayed in the queue',
            );
            const abandoned = await invoice();
            const prepareAbandoned = () =>
              run((v) =>
                gateway.prepare(v, COMPANY, APPLY, abandoned, 2, randomUUID()),
              );
            const neverSent = await prepareAbandoned();
            await pool.query(
              "UPDATE platform.card_collections SET expires_at=clock_timestamp()-interval '1 minute' WHERE occurrence=$1",
              [neverSent],
            );
            assert.match(
              (
                await run((v) =>
                  renderSurfaceRuntimeWithData(
                    v,
                    page.replace(target, abandoned),
                    gateways,
                  ),
                )
              ).html,
              /Collect by pay link/u,
            );
            assert.notEqual(
              await prepareAbandoned().catch((error: unknown) =>
                assert.fail(
                  'expired unsent draft kept the invoice reserved: ' +
                    String(error),
                ),
              ),
              neverSent,
              'expired unsent draft kept the invoice reserved',
            );
            const early = await make();
            let earlyInbox = '';
            await dispatchHostedLink(pools[1]!, scope, {
              acceptedOccurrences: provider.acceptedOccurrences.bind(provider),
              lookup: (r) => provider.lookup(r),
              create: async (req) => {
                const accepted = await provider.create(req);
                const path = await provider.reveal(merchant, accepted.session);
                earlyInbox = await incoming(
                  await provider.pay(path.split('/').at(-1)!, merchant),
                );
                assert.equal(
                  await completeHostedCapture(pools[3]!, earlyInbox),
                  'booked',
                  'callback before create acknowledgement lost the payment',
                );
                return accepted;
              },
            });
            assert.equal(
              (
                await run((v) =>
                  gateway.statuses(v, COMPANY, early.invoiceId, NOTE),
                )
              )[0]?.status,
              'booked',
            );
            const cashRace = await sent();
            const cashId = randomUUID();
            await ok(
              world.invoke('custom_receipt_create', {
                recordId: cashId,
                legalEntityId: COMPANY,
                relations: { [RECEIPT_ACCOUNT]: party },
                values: {
                  [receiptField('currency')]: 'CAD',
                  [receiptField('amount')]: '168',
                  [receiptField('document_date')]: '2020-05-03',
                },
              }),
            );
            const cashPreview = await previewPosting(
              pool,
              world,
              'custom_receipt_action_issue',
              cashId,
              COMPANY,
            );
            await ok(
              world.invoke('custom_receipt_action_issue', {
                recordId: cashId,
                expectedRevision: 1,
                arguments: {
                  total: '168',
                  postingDigest: cashPreview.postingDigest,
                },
              }),
            );
            const paidInCash = await sent();
            const cashApplication = randomUUID();
            await ok(
              world.invoke('custom_receipt_application_create', {
                recordId: cashId,
                expectedRevision: 2,
                arguments: {
                  lines: [
                    {
                      applicationId: cashApplication,
                      target: paidInCash.invoiceId,
                      amount: '168.00',
                    },
                  ],
                },
              }),
            );
            await assert.rejects(
              run((v) =>
                gateway.reveal(
                  v,
                  COMPANY,
                  paidInCash.invoiceId,
                  paidInCash.id,
                  NOTE,
                ),
              ),
              /card.unavailable/u,
              'cash-settled invoice exposed a payable link',
            );
            await ok(
              world.invoke('custom_receipt_application_archive', {
                recordId: cashId,
                expectedRevision: 3,
                arguments: { applicationIds: [cashApplication] },
              }),
            );
            const cashInbox = await incoming(cashRace.event);
            const cardResult = completeHostedCapture(pools[3]!, cashInbox);
            const competingCash = world
              .invoke('custom_receipt_application_create', {
                recordId: cashId,
                expectedRevision: 4,
                arguments: {
                  lines: [
                    {
                      applicationId: randomUUID(),
                      target: cashRace.invoiceId,
                      amount: '168.00',
                    },
                  ],
                },
              })
              .then(
                (out) => out.outcome === 'succeeded',
                () => false,
              );
            const [cardWon, cashWon] = await Promise.all([
              cardResult,
              competingCash,
            ]);
            assert.equal(
              Number(cardWon === 'booked') + Number(cashWon),
              1,
              'cash and card did not settle the invoice exactly once',
            );
            const raceState = await scoped(
              pool,
              account.realm,
              async (client) =>
                (
                  await client.query<{ due: string }>(
                    "SELECT north_star_internal.card_item(north_star_internal.card_layout(release_id,binding)->'target',invoice,company_id)->>'balanceFieldId' AS due FROM platform.card_collections WHERE occurrence=$1",
                    [cashRace.id],
                  )
                ).rows[0],
            );
            assert.equal(
              raceState?.due,
              '0.00',
              'cash and card diverged from the committed balance',
            );
            if (cashWon)
              assert.ok(
                (await queue()).some((r) => r.inbox === cashInbox),
                'cash race hid the captured payment',
              );
            const fault = await sent();
            const pending = await incoming(fault.event);
            const appTable = await layout(fault.id, 'application');
            assert.match(appTable, /^[a-z0-9_]+$/u);
            await pool.query(
              "CREATE FUNCTION public.test_card_interrupt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'card.interrupted'; END $$",
            );
            await pool.query(
              'CREATE TRIGGER test_card_interrupt BEFORE INSERT ON north_star_module."' +
                appTable +
                '" FOR EACH ROW EXECUTE FUNCTION public.test_card_interrupt()',
            );
            const failed = await completeHostedCapture(pools[3]!, pending);
            const afterFailure = (
              await pool.query(
                'SELECT count(n.*)::integer AS numbers,count(j.*)::integer AS journals,count(s.*)::integer AS settlements FROM platform.card_collections c LEFT JOIN platform.open_item_issued_numbers n ON n.record_id=c.receipt LEFT JOIN platform.ledger_entries j ON j.record_id=c.receipt LEFT JOIN platform.card_settlements s ON s.occurrence=c.occurrence WHERE c.occurrence=$1',
                [fault.id],
              )
            ).rows[0];
            assert.deepEqual(
              afterFailure,
              { numbers: 0, journals: 0, settlements: 0 },
              'failed application left an orphan numbered receipt',
            );
            assert.equal(failed, 'review');
            assert.ok(
              (await queue()).some(
                (r) => r.inbox === pending && r.reason === 'card.interrupted',
              ),
            );
            await pool.query(
              'DROP TRIGGER test_card_interrupt ON north_star_module."' +
                appTable +
                '"',
            );
            await pool.query('DROP FUNCTION public.test_card_interrupt()');
            await run((v) => gateway.recover(v, COMPANY, pending));
            await confirm('cardCollection', fault.id);
            assert.equal(
              await completeHostedCapture(pools[3]!, pending),
              'booked',
            );

            const otherRuntime = await createComposedApplicationRuntime({
              ...runtimeOptions,
              tenantSlug: 'hosted-peer',
            });
            try {
              const otherRun = <T>(
                fn: (v: Parameters<typeof gateway.prepare>[0]) => Promise<T>,
              ) =>
                otherRuntime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  fn,
                );
              const peer = await otherRun(async (v) => ({
                tenantId: v.tenantId,
                environmentId: v.environmentId,
                principal: v.principalId,
                company: COMPANY,
              }));
              assert.notEqual(peer.tenantId, tenant);
              await withDecisionAccount(
                pool,
                connection,
                peer,
                async (other) => {
                  await pool.query(
                    "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) SELECT tenant_id,environment_id,role_id,'northstar.runtime:permission.card_merchant_enable','northstar.runtime:connector.hosted_card' FROM platform.current_policy_memberships WHERE membership_id=$1",
                    [other.membership],
                  );
                  const foreign = await otherRun((v) =>
                    gateway.proposeMerchant(v, COMPANY),
                  );
                  await consumeDecision(
                    other,
                    peer.principal,
                    'cardMerchant',
                    foreign,
                    COMPANY,
                  );
                  const foreignMerchant = (
                    await pool.query(
                      'SELECT merchant FROM platform.card_merchants WHERE installation=$1',
                      [foreign],
                    )
                  ).rows[0].merchant;
                  assert.notEqual(foreignMerchant, merchant);
                  const signed = provider.sign(
                    {
                      ...event,
                      eventId: randomUUID(),
                      merchant: foreignMerchant,
                    },
                    { ...route, merchant: foreignMerchant },
                  );
                  await assert.rejects(
                    acceptHostedCapture(
                      pools[2]!,
                      installation,
                      { ...route, merchant: foreignMerchant },
                      signed.body,
                      signed.signature,
                      Date.now(),
                    ),
                    /query returned no rows|card.wrongMerchant/u,
                    'wrong merchant entered another installation inbox',
                  );
                  const foreignInbox = await acceptHostedCapture(
                    pools[2]!,
                    foreign,
                    { ...route, merchant: foreignMerchant },
                    signed.body,
                    signed.signature,
                    Date.now(),
                  );
                  assert.equal(
                    await completeHostedCapture(pools[3]!, foreignInbox),
                    'review',
                    'another tenant settled the occurrence',
                  );
                  assert.ok(
                    !(await queue()).some((r) => r.inbox === foreignInbox),
                    'another tenant exposed a review',
                  );
                  assert.deepEqual(
                    await otherRun((v) =>
                      gateway.statuses(v, COMPANY, target, NOTE),
                    ),
                    [],
                    'tenant reused a pooled status result',
                  );
                },
              );
            } finally {
              await otherRuntime.close();
            }
            const b = randomUUID();
            await ok(
              world.invoke('legal_entity_create', {
                recordId: b,
                relations: {},
                values: {
                  'northstar.app:field.legal_entity_name': 'Branch',
                  'northstar.app:field.legal_entity_code': 'CARDB',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              }),
            );
            const membershipB = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) SELECT tenant_id,environment_id,$2,principal_id,role_id,$3 FROM platform.current_policy_memberships WHERE membership_id=$1',
              [account.membership, membershipB, b],
            );
            const installationB = await run((v) =>
              gateway.proposeMerchant(v, b),
            );
            await confirm('cardMerchant', installationB, b);
            // Company A's card receipt and Company B's invoice share their UUID.
            const beforeBooks = await invoice(b, receipt, '90').catch(
              (error: unknown) =>
                assert.fail(
                  'another company inherited card receipt funding: ' +
                    String(error),
                ),
            );
            await books(b);
            assert.equal(
              (await run((v) => gateway.options(v, b, APPLY, beforeBooks)))
                .prepare,
              false,
              'collection offered across incompatible issue dispositions',
            );
            await assert.rejects(
              run((v) =>
                gateway.prepare(v, b, APPLY, beforeBooks, 2, randomUUID()),
              ),
              /card.incompatibleBooks/u,
              'pre-books debt obtained a payable draft',
            );
            const another = await invoice(b);
            const merchantB = (
              await pool.query(
                'SELECT merchant FROM platform.card_merchants WHERE installation=$1',
                [installationB],
              )
            ).rows[0].merchant;
            // The independent ledger survives restoring the ERP to before the old preparation.
            const missing = randomUUID();
            const acceptedBeforeRestore = await provider.create({
              merchant: merchantB,
              providerKey: missing,
              occurrence: missing,
              minor: 16800,
              currency: 'CAD',
              expires: Date.now() + 3600000,
            });
            const lostLink = await provider.reveal(
              merchantB,
              acceptedBeforeRestore.session,
            );
            await provider.pay(lostLink.split('/').at(-1)!, merchantB);
            const crossEvent = randomUUID();
            const wrongAccount = await pools[2]!
              .query(
                'SELECT platform.card_attest($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
                [
                  installation,
                  merchantB,
                  crossEvent,
                  'f'.repeat(64),
                  'shared-synthetic',
                  occurrence,
                  event.session,
                  event.payment,
                  event.minor,
                  event.currency,
                  event.capturedAt,
                ],
              )
              .catch(() => null);
            assert.equal(
              wrongAccount,
              null,
              'wrong merchant entered another installation inbox',
            );
            const second = await run((v) =>
              gateway.prepare(v, b, APPLY, another, 2, clientKey),
            ).catch(() =>
              assert.fail('company-scoped key was rejected or reused'),
            );
            await confirm('cardCollection', second, b);
            await assert.rejects(
              dispatchHostedLink(
                pools[1]!,
                { ...scope, company: b, installation: installationB },
                provider,
              ),
              /card.reconciliationRequired/u,
              'restored installation dispatched past an unknown provider payment',
            );
            assert.equal(
              (await readdir(files)).filter(
                (n) => n.startsWith(merchantB + '.') && !n.endsWith('.origin'),
              ).length,
              1,
            );
            assert.notEqual(
              second,
              occurrence,
              'company-scoped key was rejected or reused',
            );
            assert.equal(
              await run((v) =>
                gateway.prepare(v, b, APPLY, another, 2, clientKey),
              ),
              second,
            );
            assert.equal(
              (await run((v) => gateway.statuses(v, COMPANY, another, NOTE)))
                .length,
              0,
              'another company exposed a payment status',
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE membership_id=$1',
              [membershipB],
            );
            await assert.rejects(
              run((v) => gateway.prepare(v, b, APPLY, another, 2, clientKey)),
              /card.unavailable/u,
              'revoked company returned a saved occurrence',
            );
            assert.equal(
              await run((v) =>
                gateway.prepare(v, COMPANY, APPLY, target, 2, clientKey),
              ),
              occurrence,
            );

            const boundary = await scoped(
              pool,
              account.realm,
              async (client) =>
                (
                  await client.query<{ at: Date }>(
                    "SELECT min(at) AS at FROM generate_series(date_trunc('minute',clock_timestamp())-interval '26 hours',clock_timestamp(),interval '1 minute') at WHERE north_star_internal.ledger_business_day($1,at)=north_star_internal.ledger_business_day($1,clock_timestamp())",
                    [COMPANY],
                  )
                ).rows[0]!.at,
            );
            const before = new Date(boundary.getTime() - 60_000);
            const after = new Date(boundary.getTime() + 1000);
            await pool.query(
              "CREATE OR REPLACE FUNCTION north_star_internal.card_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '" +
                before.toISOString() +
                "'::timestamptz $$",
            );
            const midnight = await make();
            const clocked = new FakeHostedCardProvider(files, () =>
              before.getTime(),
            );
            assert.ok(await dispatchHostedLink(pools[1]!, scope, clocked));
            await pool.query(
              'CREATE OR REPLACE FUNCTION north_star_internal.card_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$',
            );
            const atCapture = new FakeHostedCardProvider(files, () =>
              after.getTime(),
            );
            const reviewed = (
              await pool.query(
                'SELECT session_id FROM platform.card_collections WHERE occurrence=$1',
                [midnight.id],
              )
            ).rows[0].session_id as string;
            const payer = await atCapture.reveal(merchant, reviewed);
            const laterEvent = await atCapture.pay(
              payer.split('/').at(-1)!,
              merchant,
            );
            const later = await incoming(laterEvent);
            assert.equal(
              await completeHostedCapture(pools[3]!, later),
              'review',
              'next-day capture booked on the old civil date',
            );
            assert.ok(
              (await queue()).some(
                (r) =>
                  r.inbox === later && r.reason === 'card.postingDayChanged',
              ),
              'capture day change escaped review',
            );
            await setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through=(SELECT posting_day FROM platform.card_collections WHERE occurrence=$1) WHERE (tenant_id,environment_id,company_id)=($2,$3,$4)',
              [midnight.id, tenant, environment, COMPANY],
            );
            await run((v) => gateway.recover(v, COMPANY, later));
            await confirm('cardCollection', midnight.id);
            assert.equal(
              await completeHostedCapture(pools[3]!, later),
              'booked',
              'review on the open capture day failed',
            );
            assert.equal(
              (
                await pool.query(
                  'SELECT j.accounting_date=c.posting_day AND j.accounting_date>books.closed_through AS fresh FROM platform.card_collections c JOIN platform.ledger_companies books USING(tenant_id,environment_id,company_id) JOIN platform.ledger_entries j ON j.record_id=c.receipt WHERE c.occurrence=$1',
                  [midnight.id],
                )
              ).rows[0].fresh,
              true,
            );
            await setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through=NULL WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
              [tenant, environment, COMPANY],
            );
            const closed = await sent();
            const closedCapture = await incoming(closed.event);
            await setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through=(SELECT posting_day FROM platform.card_collections WHERE occurrence=$1) WHERE (tenant_id,environment_id,company_id)=($2,$3,$4)',
              [closed.id, tenant, environment, COMPANY],
            );
            assert.equal(
              await completeHostedCapture(pools[3]!, closedCapture),
              'review',
            );
            assert.ok(
              (await queue()).some(
                (row) =>
                  row.inbox === closedCapture &&
                  row.reason === 'card.closedPeriod',
              ),
              'closed posting period hid a verified capture',
            );
            assert.equal(
              (
                await pool.query(
                  'SELECT count(*)::integer AS n FROM platform.open_item_issued_numbers n JOIN platform.card_collections col ON col.receipt=n.record_id WHERE col.occurrence=$1',
                  [closed.id],
                )
              ).rows[0].n,
              0,
            );
            await setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through=NULL WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
              [tenant, environment, COMPANY],
            );
            const retiredInvoice = await make();
            await ok(
              world.invoke('custom_fee_note_action_void', {
                recordId: retiredInvoice.invoiceId,
                expectedRevision: 2,
                arguments: {},
              }),
            );
            await dispatchHostedLink(pools[1]!, scope, provider);
            assert.equal(
              (await readdir(files)).includes(
                merchant + '.' + retiredInvoice.id,
              ),
              false,
              'voided debt reached hosted checkout',
            );
            assert.ok(
              (await queue()).some(
                (row) => row.reference === retiredInvoice.id,
              ),
            );
            const rolled = await sent();
            const awaitingRollback = await sent();
            const oldInbox = await incoming(rolled.event);
            await withArchivedCustomizationRuntime(
              PRECEDING_READER,
              async (old) => {
                const previous = () =>
                  archivedRuntimeRead(old, {
                    databaseUrl: url,
                    identity: {
                      tenantId: tenant,
                      environmentId: environment,
                      principalId: actor,
                    },
                  });
                const refusal = await previous();
                assert.equal(refusal.outcome, 'refused');
                assert.match(
                  refusal.message ?? '',
                  new RegExp(
                    `operation-catalog requires version ${CARD_COLLECTION_OPERATION_READER} and this runtime supports 33`,
                    'u',
                  ),
                  'previous reader served a hosted collection',
                );
                const parent = await createComposedApplicationRuntime({
                  ...runtimeOptions,
                  releaseSelection: {
                    kind: 'rollback',
                    targetReleaseRoot: lineage.parentRoot,
                  },
                });
                try {
                  assert.equal(parent.releaseRoot, lineage.parentRoot);
                  await assert.rejects(
                    run((v) =>
                      gateway.reveal(
                        v,
                        COMPANY,
                        awaitingRollback.invoiceId,
                        awaitingRollback.id,
                        NOTE,
                      ),
                    ),
                    /card.unavailable/u,
                    'rollback exposed an awaiting pay link',
                  );
                  const restored = await previous();
                  assert.equal(
                    restored.outcome,
                    'loaded',
                    `previous reader refused the roles-only parent: ${JSON.stringify(restored)}`,
                  );
                  assert.equal(
                    await completeHostedCapture(pools[3]!, oldInbox),
                    'review',
                    'rollback allowed an old collection to book',
                  );
                  assert.ok(
                    (await queue()).some(
                      (r) =>
                        r.inbox === oldInbox &&
                        r.reason === 'card.releaseChanged',
                    ),
                    'rollback hid pending funds',
                  );
                  const { receipt: funded } = (
                    await pool.query<{ receipt: string }>(
                      'SELECT receipt FROM platform.card_collections WHERE occurrence=$1',
                      [rolled.id],
                    )
                  ).rows[0]!;
                  const creditTable = await layout(rolled.id, 'source');
                  assert.match(creditTable, /^[a-z0-9_]+$/u);
                  await assert.rejects(
                    scoped(pools[0]!, account.realm, async (client) => {
                      await client.query(
                        'SET LOCAL ROLE north_star_module_runtime',
                      );
                      await client.query(
                        'UPDATE north_star_module."' +
                          creditTable +
                          '" SET revision=revision+1 WHERE record_id=$1',
                        [funded],
                      );
                    }),
                    /card.protectedReceipt/u,
                    'raw update reached the funded draft after rollback',
                  );
                  const priorWorld = worldOver(
                    parent,
                    String(connection.database),
                    url,
                    slug,
                  );
                  const plan = await previewPosting(
                    pool,
                    priorWorld,
                    'custom_receipt_action_issue',
                    funded,
                    COMPANY,
                  );
                  const issue = await priorWorld
                    .invoke('custom_receipt_action_issue', {
                      recordId: funded,
                      expectedRevision: 1,
                      arguments: {
                        total: '168',
                        postingDigest: plan.postingDigest,
                      },
                    })
                    .catch((err: unknown) => String(err));
                  assert.match(
                    JSON.stringify(issue),
                    /card.protectedReceipt/u,
                    'rollback admitted an unfunded receipt',
                  );
                } finally {
                  await parent.close();
                }
              },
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

// postgres-suite: postgres-115 (estimate 150 s)
// JOB-PROFITABILITY-2: an owner-built invoice whose lines link to a record of
// a declared cost-object type stores each line's record on its revenue
// journal line at posting; the void mirrors it; the record's own page then
// counts it and says it includes invoice lines. A line naming a record on a
// balance-sheet counter is refused, never posted without its record.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { UNIT, UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import {
  applicationFromFixture,
  NOTE,
  NOTE_LINES,
  openItemAuthored,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const NOTE_UNIT = `${ns}relation.custom_fee_note_lines_unit`;
const role = (name: string) => `northstar.ledger:role.${name}`;

function fixture() {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    extraPatches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope: 'line',
        relationId: UNIT_LINK,
        operationId: `${ns}operation.bookkeeping_draft_post`,
      },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Unit', target: UNIT },
    ],
  });
  const rule = (
    authored.openItemPostings as {
      openItemEntityId: string;
      counterRole: Record<string, unknown>;
    }[]
  ).find((r) => r.openItemEntityId === NOTE)!;
  rule.counterRole = {
    ...rule.counterRole,
    // A liability counter, so the refusal of a record on it is reachable.
    allowedRoleIds: [
      role('deferred_revenue'),
      role('other_income'),
      role('revenue'),
    ],
    costObjectLink: NOTE_UNIT,
  };
  return applicationFromFixture({ authored, bindings });
}

test(
  'invoice lines carry their record into the journal',
  { timeout: 1_800_000 },
  async (t) => {
    const tenantSlug = 'open-item-line-cost-object';
    await withEphemeralPostgres(
      tenantSlug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: fixture(),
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
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const { tenantId, environmentId, principalId } =
            await runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
              }),
            );
          const scope = [tenantId, environmentId];
          const ok = async (pending: ReturnType<typeof world.invoke>) => {
            const result = await pending;
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          const party = randomUUID();
          await ok(
            world.invoke('custom_account_create', {
              recordId: party,
              values: { [`${ns}field.custom_account_name`]: 'Account' },
              relations: {},
            }),
          );
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
            [...scope, COMPANY, '2000-01-01'],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [...scope, COMPANY],
          );
          for (const [code, kind] of [
            ['1100', 'receivable'],
            ['2400', 'deferred_revenue'],
            ['4000', 'revenue'],
            ['4100', 'other_income'],
          ] as const)
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, COMPANY, code, role(kind)],
            );
          // The record page's read needs the company journal read.
          const policyRole = randomUUID();
          await pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [...scope, policyRole, 'profitability_report'],
          );
          await pool.query(
            "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
            [...scope, policyRole],
          );
          await pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
            [...scope, principalId, policyRole, COMPANY],
          );
          const unit = randomUUID(),
            other = randomUUID(),
            archived = randomUUID();
          await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
          await world.create('custom_unit', { name: 'Unit 18' }, {}, other);
          await world.create('custom_unit', { name: 'Unit 19' }, {}, archived);
          const field = (suffix: string) =>
            `${ns}field.custom_fee_note_${suffix}`;
          const draft = async (
            lines: readonly [string, string, string | null][],
          ) => {
            const recordId = randomUUID();
            await ok(
              world.invoke('custom_fee_note_create', {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [field('name')]: 'Invoice',
                  [field('currency')]: 'CAD',
                  [field('document_date')]: '2020-05-03',
                },
                relations: { [`${ns}relation.custom_fee_note_account`]: party },
              }),
            );
            const ids: { recordId: string; revision: number }[] = [];
            for (const [amount, chosen, on] of lines) {
              const id = randomUUID();
              await ok(
                world.invoke('custom_fee_note_lines_create', {
                  recordId: id,
                  legalEntityId: COMPANY,
                  values: {
                    [field('lines_line_number')]: String(ids.length + 1),
                    [field('lines_amount')]: amount,
                    [field('lines_item')]: chosen,
                  },
                  relations: {
                    [`${ns}relation.custom_fee_note_lines_parent`]: recordId,
                    ...(on ? { [NOTE_UNIT]: on } : {}),
                  },
                }),
              );
              ids.push({ recordId: id, revision: 1 });
            }
            return {
              recordId,
              preview: () =>
                previewPosting(
                  pool,
                  world,
                  'custom_fee_note_action_issue',
                  recordId,
                  COMPANY,
                ),
              issue: async (total: string) =>
                world.invoke('custom_fee_note_action_issue', {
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
                        COMPANY,
                      )
                    ).postingDigest,
                    lineSetDigest: openItemLineSetDigest(ids),
                  },
                }),
              void: () =>
                world.invoke('custom_fee_note_action_void', {
                  recordId,
                  expectedRevision: 2,
                  arguments: {},
                }),
            };
          };
          const journal = async (recordId: string, reason: string) =>
            (
              await pool.query<{
                code: string;
                side: string;
                amount: string;
                record: string | null;
              }>(
                `SELECT a.account_code AS code,l.side,l.amount::text,s.members->0->>'recordId' AS record
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                   JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
                   LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3 AND x.reason_code=$4 ORDER BY l.line_number`,
                [...scope, recordId, reason],
              )
            ).rows.map((r) => [r.code, r.side, r.amount, r.record]);
          const page = async (id: string) =>
            (await world.read('custom_unit', id)).costObjectProfitAndLoss;

          await t.test(
            'each revenue line stores its own record, and the void mirrors it',
            async () => {
              const doc = await draft([
                ['4', role('revenue'), unit],
                ['3', role('other_income'), unit],
                ['2', role('revenue'), other],
                ['1', role('revenue'), null],
              ]);
              const review = await doc.preview();
              assert.ok(review.postingDigest);
              await ok(doc.issue('10'));
              const sorted = (rows: unknown[][]) =>
                rows.map((r) => JSON.stringify(r)).sort();
              assert.deepEqual(
                sorted(await journal(doc.recordId, 'openItem.issue')),
                sorted([
                  ['1100', 'D', '1000', null],
                  ['4000', 'C', '100', null],
                  ['4000', 'C', '400', unit],
                  ['4000', 'C', '200', other],
                  ['4100', 'C', '300', unit],
                ]),
                'an invoice line lost its record link',
              );
              const before = await page(unit);
              assert.equal(before?.status, 'available');
              assert.deepEqual(
                before.totals,
                [
                  {
                    currency: 'CAD',
                    revenue: '7.00',
                    parts: '0.00',
                    otherCost: '0.00',
                    cost: '0.00',
                    margin: '7.00',
                  },
                ],
                'the record does not count its invoice lines',
              );
              assert.deepEqual(before.sources, ['document']);
              await ok(doc.void());
              const mirror = await journal(doc.recordId, 'openItem.void');
              assert.deepEqual(
                mirror.map((l) => l[3]).sort(),
                [null, null, other, unit, unit].sort(),
                "the void lost a line's record link",
              );
              const after = await page(unit);
              assert.deepEqual(
                after?.status === 'available' ? after.totals : after,
                [
                  {
                    currency: 'CAD',
                    revenue: '0.00',
                    parts: '0.00',
                    otherCost: '0.00',
                    cost: '0.00',
                    margin: '0.00',
                  },
                ],
                'the void did not net the record',
              );
            },
          );

          await t.test(
            'a record on a balance-sheet counter is refused, not dropped',
            async () => {
              const doc = await draft([['5', role('deferred_revenue'), unit]]);
              await assert.rejects(
                doc.preview(),
                /openItemPost\.costObjectRole/u,
                'a record on a balance-sheet counter was posted without it',
              );
              const result = await doc
                .issue('5')
                .catch((error: unknown) => error);
              assert.match(
                JSON.stringify(result) + String(result),
                /costObjectRole/u,
              );
              assert.deepEqual(
                await journal(doc.recordId, 'openItem.issue'),
                [],
              );
            },
          );

          await t.test('an archived record cannot be posted to', async () => {
            const doc = await draft([['5', role('revenue'), archived]]);
            const client = await pool.connect();
            let target: { tbl: string; col: string };
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
                scope,
              );
              target = (
                await client.query<{ tbl: string; col: string }>(
                  `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p,
                     jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
                       'northstar.compiler:projection-family.storage-target')->'entities') s
                    WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
                  [...scope, UNIT],
                )
              ).rows[0]!;
            } finally {
              client.release();
            }
            await pool.query(
              `UPDATE north_star_module.${escapeIdentifier(target.tbl)} SET ${escapeIdentifier(target.col)}=now() WHERE record_id=$1`,
              [archived],
            );
            const result = await doc
              .issue('5')
              .catch((error: unknown) => error);
            assert.match(
              JSON.stringify(result) + String(result),
              /costObjectUnavailable/u,
              'a line naming an archived record was posted',
            );
            assert.deepEqual(await journal(doc.recordId, 'openItem.issue'), []);
          });
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

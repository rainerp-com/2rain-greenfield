// postgres-suite: postgres-160 (estimate 467 s)
/**
 * ACCT-DOC-CORE: the posting kernel's issue-with-application, zero-total void
 * and stock-bill guard, on the tenant-named fixture (fee notes and receipts;
 * no first-party name), in both directions: a receivable bench (a fee note
 * paid by a receipt) and a payable bench (a supplier's fee note paid by a
 * receipt, with a declared Stock line). Each control observes the stored
 * fact: grants, dispositions, journal lines, application rows, supply claims.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier, type Pool } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  APPLICATION,
  APPLICATION_SOURCE,
  APPLICATION_TARGET,
  ISSUE_APPLY_RECEIPT,
  ISSUE_NOTE,
  ISSUE_RECEIPT,
  NOTE,
  NOTE_DELIVERY,
  NOTE_PART,
  RECEIPT,
  applied as appliedField,
  note,
  openItemApplication,
  openItemAuthored,
  applicationFromFixture,
  receipt,
  type OpenItemOptions,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

const ns = 'northstar.app:';
const role = (name: string) => `northstar.ledger:role.${name}`;
const stateField = (local: string) =>
  `${ns}derived_state_field.machine.custom_${local}`;

// Only the source issue read is narrowed. The source detail surface keeps
// its original query. An authorized row does not authorize every field.
function restrictedSource(
  options: OpenItemOptions,
  omitted: 'number' | 'balance',
) {
  const fixture = openItemAuthored(options);
  const issue = fixture.authored.operations.find(
    (op: { operationId: string }) => op.operationId === ISSUE_RECEIPT,
  );
  const read = structuredClone(
    fixture.authored.queries.find(
      (q: { queryId: string }) => q.queryId === issue.readBack.targetId,
    ),
  );
  read.queryId += '_credit';
  const count = read.selections.length;
  read.selections = read.selections.filter(
    (selection: { field: { targetId: string } }) =>
      selection.field.targetId !== receipt(omitted),
  );
  assert.equal(read.selections.length, count - 1);
  for (const selection of read.selections) selection.selectionId += '_credit';
  fixture.authored.queries.push(read);
  issue.readBack.targetId = read.queryId;
  return applicationFromFixture(fixture);
}

/** One tenant on the shared database, its world and its stored-fact reads. */
async function bench(
  connection: {
    user?: unknown;
    host?: unknown;
    port?: unknown;
    database?: unknown;
  },
  pool: Pool,
  tenantSlug: string,
  options: OpenItemOptions,
  omitted?: 'number' | 'balance',
) {
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const runtime = await createComposedApplicationRuntime({
    capabilityOperationExecutorFactories: [
      INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
      RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
      ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
    ],
    compiledApplication: omitted
      ? restrictedSource(options, omitted)
      : openItemApplication(options),
    databaseUrl,
    tenantSlug,
    migrationsDirectory,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    localDemoIdentity: true,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
  const world = worldOver(
    runtime,
    String(connection.database),
    databaseUrl,
    tenantSlug,
  );
  const ctx = (
    await pool.query<{ tenant: string; environment: string; release: string }>(
      'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
      [tenantSlug],
    )
  ).rows[0]!;
  const scope = [ctx.tenant, ctx.environment];
  const payable = options.payable === true;
  const party = randomUUID();
  const second = randomUUID();
  const ok = async (pending: ReturnType<typeof world.invoke>) => {
    const result = await pending;
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result;
  };
  const resultOf = (pending: ReturnType<typeof world.invoke>) =>
    pending.then(
      (result) =>
        result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
      (error: unknown) => String(error),
    );
  await ok(
    world.invoke('custom_account_create', {
      recordId: party,
      values: { [`${ns}field.custom_account_name`]: 'Account' },
      relations: {},
    }),
  );
  await ok(
    world.invoke('legal_entity_create', {
      recordId: second,
      relations: {},
      values: {
        [`${ns}field.legal_entity_name`]: 'Second company',
        [`${ns}field.legal_entity_code`]: 'ADCB',
        [`${ns}field.legal_entity_is_default`]: false,
        [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
      },
    }),
  );
  const accounts: Record<string, string> = {};
  for (const company of [COMPANY, second]) {
    await pool.query(
      'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
      [...scope, company, '2000-01-01'],
    );
    await pool.query(
      'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
      [...scope, company],
    );
    for (const [code, kind] of [
      ['1100', 'receivable'],
      ['2000', 'payable'],
      ['1050', 'undeposited_funds'],
      ['4000', 'revenue'],
      ['4100', 'other_income'],
      ['5000', 'expense'],
      ['5100', 'other_expense'],
      ['1200', 'inventory_asset'],
      ['2100', 'accrued_liability'],
    ] as const) {
      const id = randomUUID();
      if (company === COMPANY) accounts[kind] = id;
      await pool.query(
        'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
        [...scope, company, id, code, role(kind)],
      );
    }
  }
  const counter = payable ? role('expense') : role('revenue');
  /** A shared Part or Delivery record a fee note line may link to. */
  const linked = async (kind: 'part' | 'delivery') => {
    const recordId = randomUUID();
    await ok(
      world.invoke(`custom_${kind}_create`, {
        recordId,
        values: { [`${ns}field.custom_${kind}_name`]: kind },
        relations: {},
      }),
    );
    return recordId;
  };
  /** A draft fee note or receipt; lines are [amount, role, stock?, links?]. */
  const draft = async (
    kind: 'receipt' | 'fee_note',
    lines: readonly (readonly [
      string,
      string | null,
      (boolean | undefined)?,
      { part?: string; delivery?: string }?,
    ])[],
    company: string = COMPANY,
    // OPEN-ITEM-TARGET-TRANSACTION-1: another currency or counterparty.
    other: { currency?: string; account?: string } = {},
  ) => {
    const field = (suffix: string) => `${ns}field.custom_${kind}_${suffix}`;
    const recordId = randomUUID();
    await ok(
      world.invoke(`custom_${kind}_create`, {
        recordId,
        legalEntityId: company,
        values: {
          [field('name')]: 'Document',
          [field('currency')]: other.currency ?? 'CAD',
          [field('document_date')]: '2020-05-03',
          ...(kind === 'receipt' && { [field('amount')]: lines[0]![0] }),
        },
        relations: {
          [`${ns}relation.custom_${kind}_account`]: other.account ?? party,
        },
      }),
    );
    const ids: { recordId: string; revision: number }[] = [];
    if (kind === 'fee_note')
      for (const [amount, chosen, stock, links] of lines) {
        const id = randomUUID();
        await ok(
          world.invoke(`custom_${kind}_lines_create`, {
            recordId: id,
            legalEntityId: company,
            values: {
              [field('lines_line_number')]: String(ids.length + 1),
              [field('lines_amount')]: amount,
              ...(chosen !== null && { [field('lines_item')]: chosen }),
              ...(stock !== undefined && { [field('lines_stock')]: stock }),
            },
            relations: {
              [`${ns}relation.custom_${kind}_lines_parent`]: recordId,
              ...(links?.part !== undefined && { [NOTE_PART]: links.part }),
              ...(links?.delivery !== undefined && {
                [NOTE_DELIVERY]: links.delivery,
              }),
            },
          }),
        );
        ids.push({ recordId: id, revision: 1 });
      }
    const digest = async () =>
      (
        await previewPosting(
          pool,
          world,
          `custom_${kind}_action_issue`,
          recordId,
          company,
        )
      ).postingDigest;
    return {
      recordId,
      company,
      digest,
      issue: async (total: string) =>
        world.invoke(`custom_${kind}_action_issue`, {
          recordId,
          expectedRevision: 1,
          arguments: {
            total,
            postingDigest: await digest(),
            ...(kind === 'fee_note' && {
              lineSetDigest: openItemLineSetDigest(ids),
            }),
          },
        }),
      /** ACCT-DOC-CORE: issue the receipt and apply its total to `target`. */
      issueApply: async (
        total: string,
        target: string,
        options: { key?: string; applicationId?: string } = {},
      ) =>
        world.invoke(
          'custom_receipt_action_issue_apply',
          {
            recordId,
            expectedRevision: 1,
            arguments: {
              total,
              postingDigest: await digest(),
              application: {
                applicationId: options.applicationId ?? randomUUID(),
                target,
              },
            },
          },
          { idempotencyKey: options.key ?? randomUUID() },
        ),
      withdraw: (expectedRevision = 2) =>
        world.invoke(`custom_${kind}_action_void`, {
          recordId,
          expectedRevision,
          arguments: {},
        }),
    };
  };
  const journal = async (recordId: string, reason = 'openItem.issue') =>
    (
      await pool.query<{ role: string; side: string; amount: string }>(
        `SELECT l.role_id AS role,l.side,l.amount::text FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
          WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3 AND x.reason_code=$4
          ORDER BY l.role_id,l.side`,
        [...scope, recordId, reason],
      )
    ).rows.map((l) => [l.role, l.side, l.amount]);
  const entries = async (recordId: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
          [...scope, recordId],
        )
      ).rows[0]!.n,
    );
  const storage = async (entityId: string) => {
    const rows = (
      await pool.query<{ table: string; field: string; column: string }>(
        `SELECT h->>'physicalTableName' AS table,c->>'canonicalFieldId' AS field,c->>'physicalName' AS column
           FROM platform.tenant_release_projection_links p
           JOIN platform.tenant_release_chunk_links k USING(tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs b ON b.content_hash=k.chunk_hash
           CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes,'UTF8')::jsonb->'entities') h
           CROSS JOIN LATERAL jsonb_array_elements(h->'columns') c
          WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.release_id=$3
            AND p.projection_family_id='northstar.compiler:projection-family.storage-target' AND h->>'entityId'=$4`,
        [...scope, ctx.release, entityId],
      )
    ).rows;
    return {
      table: `north_star_module.${escapeIdentifier(rows[0]!.table)}`,
      rawTable: rows[0]!.table,
      column: (fieldId: string) =>
        escapeIdentifier(rows.find((row) => row.field === fieldId)!.column),
    };
  };
  const figures = async (
    entityId: string,
    recordId: string,
    prefix: (s: string) => string,
  ) => {
    const s = await storage(entityId);
    return (
      await pool.query<Record<string, string | null>>(
        `SELECT ${s.column(prefix('applied'))}::text AS applied,${s.column(prefix('balance'))}::text AS balance,
                ${s.column(prefix('number'))} AS number,revision::text AS revision
           FROM ${s.table} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
        [...scope, recordId],
      )
    ).rows[0]!;
  };
  const applications = async (source: string) => {
    const s = await storage(APPLICATION);
    return (
      await pool.query<{ amount: string; archived: boolean }>(
        `SELECT ${s.column(appliedField('amount'))}::text AS amount,archived_at IS NOT NULL AS archived
           FROM ${s.table} a WHERE tenant_id=$1 AND environment_id=$2 AND to_jsonb(a)::text LIKE '%' || $3 || '%'`,
        [...scope, source],
      )
    ).rows;
  };
  /** The record's posting facts and digest, its rule's counter-role keys dropped. */
  const postingFacts = async (
    recordId: string,
    company: string,
    drop: readonly string[],
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope,
      );
      return (
        await client.query<{
          facts: { lines: Record<string, unknown>[] };
          digest: string;
        }>(
          `WITH b AS (SELECT jsonb_set(bnd,'{item,posting,counterRole}',(bnd#>'{item,posting,counterRole}') - $6::text[]) AS bnd
               FROM north_star_internal.open_item_post_binding($1,$2,'northstar.openitem:capability.open_item_issue') bnd),
             f AS (SELECT bnd, north_star_internal.open_item_post_facts(bnd,
               north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target'),$3,$4) AS facts FROM b)
           SELECT facts, north_star_internal.open_item_post_plan(bnd,$4,$3,facts,$5::jsonb)->>'postingDigest' AS digest FROM f`,
          [
            ctx.release,
            `${ns}operation.custom_fee_note_action_issue`,
            recordId,
            company,
            '[]',
            drop,
          ],
        )
      ).rows[0]!;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  return {
    runtime,
    world,
    ctx,
    linked,
    postingFacts,
    scope,
    accounts,
    second,
    counter,
    payable,
    ok,
    resultOf,
    draft,
    journal,
    entries,
    storage,
    figures,
    applications,
  };
}

test(
  'ACCT-DOC-CORE issue-with-application, zero-total void and stock-bill guard',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'acct-doc-core',
      async ({ connection, pool }) => {
        for (const direction of ['receivable', 'payable'] as const) {
          const b = await bench(
            connection,
            pool,
            `acct-doc-core-${direction}`,
            {
              posting: true,
              issueWithApplication: true,
              // Both benches share the module tables: both declare the Stock line.
              stockLines: true,
              stockLineMember: true,
              ...(direction === 'payable' && { payable: true }),
            },
          );
          try {
            const control = role(direction);
            await t.test(
              `${direction}: one confirmation issues and applies with one entry, one grant per leg, and a replay returns the first receipt`,
              async () => {
                const charge = await b.draft('fee_note', [['10', b.counter]]);
                await b.ok(charge.issue('10'));
                const cash = await b.draft('receipt', [['4', null]]);
                const key = randomUUID();
                const applicationId = randomUUID();
                const first = await b.ok(
                  cash.issueApply('4', charge.recordId, { key, applicationId }),
                );
                const again = await b.ok(
                  cash.issueApply('4', charge.recordId, { key, applicationId }),
                );
                assert.deepEqual(
                  again.trust,
                  first.trust,
                  'a replay did not return the first receipt',
                );
                assert.equal(await b.entries(cash.recordId), 1);
                assert.deepEqual(await b.journal(cash.recordId), [
                  [control, direction === 'payable' ? 'D' : 'C', '400'],
                  [
                    role('undeposited_funds'),
                    direction === 'payable' ? 'C' : 'D',
                    '400',
                  ],
                ]);
                assert.deepEqual(
                  (await b.applications(cash.recordId)).map(
                    (row) => row.amount,
                  ),
                  ['4.00'],
                  'a replay made a second application',
                );
                const legs = (
                  await pool.query<{ capability: string; invocation: string }>(
                    `SELECT capability_id AS capability,invocation_id::text AS invocation
                       FROM platform.open_item_approval_grants WHERE tenant_id=$1 AND environment_id=$2
                        AND input->>'recordId'=$3 AND consumed_at IS NOT NULL ORDER BY capability_id`,
                    [...b.scope, cash.recordId],
                  )
                ).rows;
                assert.deepEqual(
                  legs.map((leg) => leg.capability),
                  [
                    'northstar.openitem:capability.open_item_apply',
                    'northstar.openitem:capability.open_item_issue',
                  ],
                );
                assert.equal(legs[0]!.invocation, legs[1]!.invocation);
                assert.deepEqual(
                  await b.figures(RECEIPT, cash.recordId, receipt),
                  {
                    applied: '4.00',
                    balance: '0.00',
                    number: 'RC-000001',
                    revision: '3',
                  },
                );
                const target = await b.figures(NOTE, charge.recordId, note);
                assert.equal(target.balance, '6.00');
              },
            );
            await t.test(
              `${direction}: neither end commits alone`,
              async () => {
                const charge = await b.draft('fee_note', [['5', b.counter]]);
                await b.ok(charge.issue('5'));
                const cash = await b.draft('receipt', [['5', null]]);
                const lines = await b.storage(APPLICATION);
                const items = [
                  [await b.storage(RECEIPT), receipt],
                  [await b.storage(NOTE), note],
                ] as const;
                // A faulty apply: its line is stored archived and neither item's
                // applied moves, so the core's own gates see nothing applied.
                await pool.query(
                  'CREATE FUNCTION public.acct_doc_core_archived() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.archived_at := clock_timestamp(); RETURN NEW; END $$',
                );
                await pool.query(
                  `CREATE TRIGGER acct_doc_core_archived BEFORE INSERT ON ${lines.table} FOR EACH ROW EXECUTE FUNCTION public.acct_doc_core_archived()`,
                );
                for (const [s, prefix] of items) {
                  const fn = `public.acct_doc_core_frozen_${s.rawTable.slice(-20)}`;
                  await pool.query(
                    `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                      IF OLD.${s.column(prefix('balance'))} IS NOT NULL THEN
                        NEW.${s.column(prefix('applied'))} := OLD.${s.column(prefix('applied'))};
                        NEW.${s.column(prefix('balance'))} := OLD.${s.column(prefix('balance'))};
                        NEW.${s.column(stateField(prefix === receipt ? 'receipt' : 'fee_note'))} :=
                          OLD.${s.column(stateField(prefix === receipt ? 'receipt' : 'fee_note'))}; END IF;
                      RETURN NEW; END $$`,
                  );
                  await pool.query(
                    `CREATE TRIGGER acct_doc_core_frozen BEFORE UPDATE ON ${s.table} FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
                  );
                }
                try {
                  assert.match(
                    await b.resultOf(cash.issueApply('5', charge.recordId)),
                    /openItemPost\.applicationMissing/u,
                    'one end committed alone',
                  );
                } finally {
                  await pool.query(
                    `DROP TRIGGER acct_doc_core_archived ON ${lines.table}`,
                  );
                  await pool.query(
                    'DROP FUNCTION public.acct_doc_core_archived()',
                  );
                  for (const [s] of items) {
                    await pool.query(
                      `DROP TRIGGER acct_doc_core_frozen ON ${s.table}`,
                    );
                    await pool.query(
                      `DROP FUNCTION public.acct_doc_core_frozen_${s.rawTable.slice(-20)}()`,
                    );
                  }
                }
                assert.equal(await b.entries(cash.recordId), 0);
                assert.deepEqual(
                  await b.figures(RECEIPT, cash.recordId, receipt),
                  {
                    applied: null,
                    balance: null,
                    number: null,
                    revision: '1',
                  },
                );
                // And an issue that loses its disposition takes its application with it.
                await pool.query(
                  'CREATE FUNCTION public.acct_doc_core_skip() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$',
                );
                await pool.query(
                  'CREATE TRIGGER acct_doc_core_skip BEFORE INSERT ON platform.open_item_post_dispositions FOR EACH ROW EXECUTE FUNCTION public.acct_doc_core_skip()',
                );
                try {
                  assert.match(
                    await b.resultOf(cash.issueApply('5', charge.recordId)),
                    /openItemPost\.missingDisposition/u,
                  );
                } finally {
                  await pool.query(
                    'DROP TRIGGER acct_doc_core_skip ON platform.open_item_post_dispositions',
                  );
                  await pool.query('DROP FUNCTION public.acct_doc_core_skip()');
                }
                assert.deepEqual(await b.applications(cash.recordId), []);
                await b.ok(cash.issueApply('5', charge.recordId));
                assert.equal(
                  (await b.figures(NOTE, charge.recordId, note)).balance,
                  '0.00',
                );
              },
            );
            await t.test(
              `${direction}: an issue leg whose apply leg was never consumed refuses openItemPost.legMissing`,
              async () => {
                const charge = await b.draft('fee_note', [['5', b.counter]]);
                await b.ok(charge.issue('5'));
                const cash = await b.draft('receipt', [['5', null]]);
                // The apply leg's consumption is skipped: the issue leg alone
                // reaches commit, with its disposition and its entry.
                await pool.query(
                  'CREATE FUNCTION public.acct_doc_core_skip_leg() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$',
                );
                await pool.query(
                  `CREATE TRIGGER acct_doc_core_skip_leg BEFORE UPDATE ON platform.open_item_approval_grants FOR EACH ROW
                     WHEN (NEW.capability_id = 'northstar.openitem:capability.open_item_apply') EXECUTE FUNCTION public.acct_doc_core_skip_leg()`,
                );
                try {
                  assert.match(
                    await b.resultOf(cash.issueApply('5', charge.recordId)),
                    /openItemPost\.legMissing/u,
                    'an issue leg committed without its apply leg',
                  );
                } finally {
                  await pool.query(
                    'DROP TRIGGER acct_doc_core_skip_leg ON platform.open_item_approval_grants',
                  );
                  await pool.query(
                    'DROP FUNCTION public.acct_doc_core_skip_leg()',
                  );
                }
                assert.equal(await b.entries(cash.recordId), 0);
                assert.deepEqual(await b.applications(cash.recordId), []);
                assert.equal(
                  (await b.figures(RECEIPT, cash.recordId, receipt)).revision,
                  '1',
                );
              },
            );
            await t.test(
              `${direction}: a zero-total issue-with-application refuses openItem.amountInvalid and draws nothing`,
              async () => {
                const charge = await b.draft('fee_note', [['5', b.counter]]);
                await b.ok(charge.issue('5'));
                const zero = await b.draft('receipt', [['0', null]]);
                const numbering = async () =>
                  (
                    await pool.query<{ counters: unknown }>(
                      `SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY legal_entity_id,sequence_id),'[]') AS counters
                         FROM platform.open_item_number_counters c WHERE tenant_id=$1 AND environment_id=$2`,
                      b.scope,
                    )
                  ).rows[0]!.counters;
                const before = await numbering();
                assert.match(
                  await b.resultOf(zero.issueApply('0', charge.recordId)),
                  /openItem\.amountInvalid/u,
                  'a zero-total issue-with-application did not refuse openItem.amountInvalid',
                );
                assert.equal(await b.entries(zero.recordId), 0);
                assert.deepEqual(await b.applications(zero.recordId), []);
                assert.deepEqual(
                  (
                    await pool.query(
                      'SELECT 1 FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
                      [...b.scope, zero.recordId],
                    )
                  ).rows,
                  [],
                );
                assert.deepEqual(await numbering(), before);
                assert.deepEqual(
                  await b.figures(RECEIPT, zero.recordId, receipt),
                  {
                    applied: null,
                    balance: null,
                    number: null,
                    revision: '1',
                  },
                );
                const s = await b.storage(RECEIPT);
                assert.deepEqual(
                  (
                    await pool.query<{ state: string }>(
                      `SELECT ${s.column(stateField('receipt'))} AS state FROM ${s.table} WHERE tenant_id=$1 AND record_id=$2`,
                      [b.scope[0], zero.recordId],
                    )
                  ).rows.map((row) => row.state),
                  [`${ns}state.custom_receipt_draft`],
                );
              },
            );
            await t.test(
              `${direction}: the commit check ties the application to the target and ID the person confirmed`,
              async () => {
                const charge = await b.draft('fee_note', [['6', b.counter]]);
                await b.ok(charge.issue('6'));
                const cash = await b.draft('receipt', [['6', null]]);
                await b.ok(cash.issueApply('6', charge.recordId));
                // The issue leg holds what the person confirmed; an executor
                // fault would apply elsewhere. Re-run the commit check against
                // a changed confirmation (triggers off, rolled back).
                const verify = async (confirmed: Record<string, string>) => {
                  const client = await pool.connect();
                  try {
                    await client.query('BEGIN');
                    await client.query(
                      'SET LOCAL session_replication_role = replica',
                    );
                    await client.query(
                      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                      b.scope,
                    );
                    await client.query(
                      `UPDATE platform.open_item_approval_grants
                          SET input=jsonb_set(input,'{arguments,application}',(input#>'{arguments,application}') || $4::jsonb)
                        WHERE tenant_id=$1 AND environment_id=$2 AND input->>'recordId'=$3
                          AND capability_id='northstar.openitem:capability.open_item_issue'`,
                      [...b.scope, cash.recordId, JSON.stringify(confirmed)],
                    );
                    return await client
                      .query(
                        `SELECT north_star_internal.open_item_verify_legs(a) FROM platform.open_item_approval_grants a
                          WHERE tenant_id=$1 AND environment_id=$2 AND input->>'recordId'=$3
                            AND capability_id='northstar.openitem:capability.open_item_issue'`,
                        [...b.scope, cash.recordId],
                      )
                      .then(
                        (result) => `verified ${String(result.rowCount)}`,
                        (error: Error) => error.message,
                      );
                  } finally {
                    await client.query('ROLLBACK');
                    client.release();
                  }
                };
                assert.equal(await verify({}), 'verified 1');
                assert.equal(
                  await verify({ target: randomUUID() }),
                  'openItemPost.applicationMissing',
                  'the commit check accepted an application to a target the person did not confirm',
                );
                assert.equal(
                  await verify({ applicationId: randomUUID() }),
                  'openItemPost.applicationMissing',
                  'the commit check accepted an application ID the person did not confirm',
                );
              },
            );
            await t.test(
              `${direction}: a combined confirmation locks its target before the journal writer`,
              async () => {
                const charge = await b.draft('fee_note', [['4', b.counter]]);
                await b.ok(charge.issue('4'));
                const cash = await b.draft('receipt', [['4', null]]);
                const s = await b.storage(NOTE);
                // Another writer holds the target row (as an issue or void of
                // it does before it takes the journal counter).
                const holder = await pool.connect();
                let pending: Promise<string> | undefined;
                let counter: string;
                try {
                  await holder.query('BEGIN');
                  await holder.query(
                    `SELECT 1 FROM ${s.table} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE`,
                    [...b.scope, charge.recordId],
                  );
                  pending = b.resultOf(cash.issueApply('4', charge.recordId));
                  let waiting = 0;
                  for (let poll = 0; poll < 600 && waiting === 0; poll += 1) {
                    waiting = (
                      await pool.query<{ n: number }>(
                        `SELECT count(*)::int AS n FROM pg_stat_activity
                          WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FOR NO KEY UPDATE%'`,
                      )
                    ).rows[0]!.n;
                    if (waiting === 0)
                      await new Promise((done) => setTimeout(done, 100));
                  }
                  assert.equal(
                    waiting,
                    1,
                    'the combined confirmation never waited for its target',
                  );
                  // While it waits, the journal counter is free.
                  counter = await holder
                    .query(
                      'SELECT 1 FROM platform.ledger_entry_counters WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 FOR UPDATE NOWAIT',
                      [...b.scope, COMPANY],
                    )
                    .then(
                      () => 'free',
                      (error: { code?: string }) => String(error.code),
                    );
                } finally {
                  await holder.query('ROLLBACK');
                  holder.release();
                }
                assert.equal(
                  counter,
                  'free',
                  'the combined confirmation held the journal counter while it waited for its target',
                );
                assert.equal(await pending, 'succeeded');
                assert.equal(
                  (await b.figures(NOTE, charge.recordId, note)).balance,
                  '0.00',
                );
              },
            );
            if (direction === 'receivable')
              await t.test(
                'platform.open_item_consume_leg refuses a leg without its lead’s transaction, operation or person',
                async () => {
                  const fence = (
                    await pool.query<{ fence: string }>(
                      'SELECT fence::text AS fence FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2',
                      b.scope,
                    )
                  ).rows[0]!.fence;
                  const grant = (
                    client: { query: Pool['query'] },
                    values: {
                      id: string;
                      capability: string;
                      principal: string;
                      human: string;
                      operation: string;
                      key: string;
                      input: string;
                      consumed: boolean;
                    },
                  ) =>
                    client.query(
                      `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,
                         release_id,fence,operation_id,request_key,input,channel,consumed_at,invocation_id,consumed_xact)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'UI',
                         CASE WHEN $12 THEN clock_timestamp() END,CASE WHEN $12 THEN gen_random_uuid() END,CASE WHEN $12 THEN pg_current_xact_id() END)`,
                      [
                        ...b.scope,
                        values.id,
                        values.capability,
                        values.principal,
                        values.human,
                        b.ctx.release,
                        fence,
                        values.operation,
                        values.key,
                        values.input,
                        values.consumed,
                      ],
                    );
                  const issueCapability =
                    'northstar.openitem:capability.open_item_issue';
                  const applyCapability =
                    'northstar.openitem:capability.open_item_apply';
                  type Variant =
                    | 'valid'
                    | 'no lead'
                    | 'lead from an earlier transaction'
                    | 'lead of the plain issue operation'
                    | 'another person';
                  const attempt = async (variant: Variant) => {
                    const principal = randomUUID();
                    const human = randomUUID();
                    const key = randomUUID();
                    const lead = randomUUID();
                    const leg = randomUUID();
                    const operation =
                      variant === 'lead of the plain issue operation'
                        ? ISSUE_RECEIPT
                        : ISSUE_APPLY_RECEIPT;
                    const input = JSON.stringify({
                      recordId: randomUUID(),
                      expectedRevision: 2,
                      arguments: { lines: [] },
                    });
                    const leadGrant = {
                      id: lead,
                      capability: issueCapability,
                      principal,
                      human,
                      operation,
                      key,
                      input: '{}',
                      consumed: true,
                    };
                    if (variant === 'lead from an earlier transaction')
                      await grant(pool, leadGrant);
                    const client = await pool.connect();
                    try {
                      await client.query('BEGIN');
                      if (
                        variant !== 'no lead' &&
                        variant !== 'lead from an earlier transaction'
                      )
                        await grant(client, leadGrant);
                      await grant(client, {
                        id: leg,
                        capability: applyCapability,
                        principal:
                          variant === 'another person'
                            ? randomUUID()
                            : principal,
                        human,
                        operation,
                        key,
                        input,
                        consumed: false,
                      });
                      await client.query('SET LOCAL ROLE north_star_runtime');
                      await client.query(
                        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                        [...b.scope, principal],
                      );
                      return await client
                        .query(
                          'SELECT platform.open_item_consume_leg($1,$2,$3,$4,$5,$6,$7,$8,$9)',
                          [
                            leg,
                            lead,
                            applyCapability,
                            b.ctx.release,
                            fence,
                            operation,
                            key,
                            input,
                            'UI',
                          ],
                        )
                        .then(
                          () => 'consumed',
                          (error: Error) => error.message,
                        );
                    } finally {
                      await client.query('ROLLBACK');
                      client.release();
                    }
                  };
                  assert.equal(await attempt('valid'), 'consumed');
                  for (const variant of [
                    'no lead',
                    'lead from an earlier transaction',
                    'lead of the plain issue operation',
                    'another person',
                  ] as const)
                    assert.equal(
                      await attempt(variant),
                      'openItem.approvalRequired',
                      `a leg was consumed with ${variant}`,
                    );
                },
              );
            await t.test(
              `${direction}: inherited controls hold on the combined path (closed period, apply bound, company wall, void mirror)`,
              async () => {
                const charge = await b.draft('fee_note', [['3', b.counter]]);
                await b.ok(charge.issue('3'));
                const over = await b.draft('receipt', [['4', null]]);
                assert.match(
                  await b.resultOf(over.issueApply('4', charge.recordId)),
                  /openItem\.exceedsBalance/u,
                );
                assert.equal(await b.entries(over.recordId), 0);
                const foreign = await b.draft(
                  'fee_note',
                  [['3', b.counter]],
                  b.second,
                );
                await b.ok(foreign.issue('3'));
                const crossed = await b.draft('receipt', [['3', null]]);
                assert.match(
                  await b.resultOf(crossed.issueApply('3', foreign.recordId)),
                  /openItem\.companyMismatch/u,
                );
                await setClosedThroughAsOwner(
                  pool,
                  "UPDATE platform.ledger_companies SET closed_through='2099-12-31' WHERE tenant_id=$1 AND company_id=$2",
                  [b.scope[0], COMPANY],
                );
                try {
                  assert.match(
                    await b.resultOf(crossed.issueApply('3', charge.recordId)),
                    /ledger\.closedBooks.*2099-12-31/u,
                  );
                } finally {
                  await setClosedThroughAsOwner(
                    pool,
                    'UPDATE platform.ledger_companies SET closed_through=NULL WHERE tenant_id=$1 AND company_id=$2',
                    [b.scope[0], COMPANY],
                  );
                }
                assert.equal(await b.entries(crossed.recordId), 0);
                assert.deepEqual(await b.applications(crossed.recordId), []);
                // Void mirror: unapply the combined application, then void.
                const cash = await b.draft('receipt', [['3', null]]);
                const applicationId = randomUUID();
                await b.ok(
                  cash.issueApply('3', charge.recordId, { applicationId }),
                );
                await b.ok(
                  b.world.invoke('custom_receipt_application_archive', {
                    recordId: cash.recordId,
                    expectedRevision: 3,
                    arguments: { applicationIds: [applicationId] },
                  }),
                );
                await b.ok(cash.withdraw(4));
                const issued = await b.journal(cash.recordId);
                assert.deepEqual(
                  await b.journal(cash.recordId, 'openItem.void'),
                  issued.map(([r, side, amount]) => [
                    r,
                    side === 'D' ? 'C' : 'D',
                    amount,
                  ]),
                );
              },
            );
            // BANK-RECONCILIATION-1 (review D1 note): the bank's receipt-void
            // guard on the document's real issue and void operations, not a
            // direct writer call. The deposit row stands in for a posted bank
            // deposit holding the receipt's undeposited-funds line (its own
            // suite, bank-reconciliation.test.ts, posts real deposits).
            if (direction === 'receivable')
              await t.test(
                'receivable: the real open-item void of a receipt held by a bank deposit is refused until the deposit is voided',
                async () => {
                  const cash = await b.draft('receipt', [['5', null]]);
                  await b.ok(cash.issue('5'));
                  const held = (
                    await pool.query<{ entry: string; line: number }>(
                      `SELECT x.entry_id::text AS entry, l.line_number AS line
                         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                        WHERE (x.tenant_id, x.environment_id, x.record_id, x.reason_code) = ($1,$2,$3,'openItem.issue')
                          AND l.role_id = $4 AND l.side = 'D'`,
                      [...b.scope, cash.recordId, role('undeposited_funds')],
                    )
                  ).rows;
                  assert.equal(
                    held.length,
                    1,
                    'the receipt did not debit undeposited funds',
                  );
                  const bank = randomUUID();
                  const deposit = randomUUID();
                  await pool.query(
                    "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,'1000',$5,true,'Bank')",
                    [...b.scope, COMPANY, bank, role('cash')],
                  );
                  await pool.query(
                    `INSERT INTO platform.bank_deposits (tenant_id,environment_id,company_id,deposit_id,bank_account_id,currency_code,
                       total,entry_id,state,invocation_id,principal_id)
                     VALUES ($1,$2,$3,$4,$5,'CAD',500,$6,'posted',gen_random_uuid(),gen_random_uuid())`,
                    [...b.scope, COMPANY, deposit, bank, held[0]!.entry],
                  );
                  await pool.query(
                    `INSERT INTO platform.bank_deposit_items (tenant_id,environment_id,company_id,deposit_id,entry_id,line_number,amount)
                     VALUES ($1,$2,$3,$4,$5,$6,500)`,
                    [
                      ...b.scope,
                      COMPANY,
                      deposit,
                      held[0]!.entry,
                      held[0]!.line,
                    ],
                  );
                  assert.match(
                    await b.resultOf(cash.withdraw()),
                    /bank\.receiptDeposited/u,
                    'the real open-item void of a deposited receipt was admitted',
                  );
                  assert.equal(await b.entries(cash.recordId), 1);
                  await pool.query(
                    `UPDATE platform.bank_deposits SET state='voided', void_entry_id=entry_id, void_reason='Deposit undone',
                       void_invocation_id=gen_random_uuid(), void_principal_id=gen_random_uuid(), voided_at=clock_timestamp()
                     WHERE (tenant_id,environment_id,deposit_id)=($1,$2,$3)`,
                    [...b.scope, deposit],
                  );
                  await pool.query(
                    'UPDATE platform.bank_deposit_items SET live=false WHERE (tenant_id,environment_id,deposit_id)=($1,$2,$3)',
                    [...b.scope, deposit],
                  );
                  await b.ok(cash.withdraw());
                  assert.equal(await b.entries(cash.recordId), 2);
                },
              );
            await t.test(
              `${direction}: a zero-total item voids and releases its claims`,
              async () => {
                const zero = await b.draft('fee_note', [['0', b.counter]]);
                await b.ok(zero.issue('0'));
                const s = await b.storage(NOTE);
                const lineId = (
                  await pool.query<{ id: string }>(
                    `SELECT l.record_id::text AS id FROM north_star_module.${escapeIdentifier((await b.storage(`${NOTE}_lines`)).rawTable)} l
                    WHERE l.tenant_id=$1 AND to_jsonb(l)::text LIKE '%' || $2 || '%'`,
                    [b.scope[0], zero.recordId],
                  )
                ).rows[0]!.id;
                // The claim this zero-total item holds on its supplied quantity.
                await pool.query(
                  `INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,line_id,line_revision,
                   counterparty_id,currency,supplier,supply_key,sources,invocation_id,issued_at)
                 VALUES ($1,$2,$3,$4,$5,1,gen_random_uuid(),'CAD','northstar.app:capability.acct_doc_core','zero',
                   jsonb_build_array(jsonb_build_object('entityId','e','recordId',gen_random_uuid(),'revision',1)),gen_random_uuid(),clock_timestamp())`,
                  [...b.scope, COMPANY, zero.recordId, lineId],
                );
                await b.ok(zero.withdraw());
                assert.deepEqual(
                  (
                    await pool.query<{ state: string }>(
                      `SELECT ${s.column(stateField('fee_note'))} AS state FROM ${s.table} WHERE tenant_id=$1 AND record_id=$2`,
                      [b.scope[0], zero.recordId],
                    )
                  ).rows.map((row) => row.state),
                  [`${ns}state.custom_fee_note_void`],
                );
                assert.deepEqual(
                  (
                    await pool.query<{ released: boolean }>(
                      'SELECT released_at IS NOT NULL AS released FROM platform.open_item_supplied_lines WHERE tenant_id=$1 AND line_id=$2',
                      [b.scope[0], lineId],
                    )
                  ).rows,
                  [{ released: true }],
                  'a zero-total void left its quantities claimed',
                );
                assert.deepEqual(
                  (
                    await pool.query<{
                      reason: string;
                      not_posted: string | null;
                    }>(
                      'SELECT reason_code AS reason,not_posted FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND record_id=$2 ORDER BY reason_code',
                      [b.scope[0], zero.recordId],
                    )
                  ).rows,
                  [
                    { reason: 'openItem.issue', not_posted: 'zeroTotal' },
                    { reason: 'openItem.void', not_posted: 'zeroTotal' },
                  ],
                );
                // A settled item with something applied still refuses.
                const charge = await b.draft('fee_note', [['2', b.counter]]);
                await b.ok(charge.issue('2'));
                const cash = await b.draft('receipt', [['2', null]]);
                await b.ok(cash.issueApply('2', charge.recordId));
                assert.match(
                  await b.resultOf(charge.withdraw(3)),
                  /openItem\.(notOpen|applied)/u,
                );
              },
            );
            await t.test(
              `${direction}: a stock line in an enrolled company refuses every expense counter by name`,
              async () => {
                const expenses =
                  direction === 'payable'
                    ? [role('expense'), role('other_expense')]
                    : [role('other_expense')];
                const stocked = async (
                  company: string = COMPANY,
                  counter = expenses[0]!,
                  // null: the flag left unset.
                  stock: boolean | null = true,
                  links: { part?: string; delivery?: string } = {},
                ) =>
                  b.draft(
                    'fee_note',
                    [
                      ['7', counter, stock ?? undefined, links],
                      ['1', b.counter, false],
                    ],
                    company,
                  );
                const part = await b.linked('part');
                const delivery = await b.linked('delivery');
                const before = await stocked();
                await b.ok(before.issue('8'));
                // Undeclared stock lines read nothing new: the facts carry no
                // item or receipt key and the plan digest is unchanged.
                const facts = await stocked(COMPANY, b.counter, false, {
                  part,
                });
                const declared = await b.postingFacts(
                  facts.recordId,
                  COMPANY,
                  [],
                );
                assert.deepEqual(
                  declared.facts.lines
                    .map((line) => line.item)
                    .filter((item) => item !== null),
                  [part],
                );
                for (const drop of [
                  ['stockLines'],
                  ['stockLines', 'stockLineFieldId'],
                ]) {
                  const undeclared = await b.postingFacts(
                    facts.recordId,
                    COMPANY,
                    drop,
                  );
                  assert.deepEqual(
                    undeclared.facts.lines.map((line) =>
                      Object.keys(line).sort(),
                    ),
                    declared.facts.lines.map((line) =>
                      Object.keys(line)
                        .filter((key) => !['item', 'receipt'].includes(key))
                        .filter(
                          (key) =>
                            key !== 'stock' ||
                            !drop.includes('stockLineFieldId'),
                        )
                        .sort(),
                    ),
                    'an undeclared stock lines member changed the posting facts',
                  );
                  assert.equal(undeclared.digest, declared.digest);
                }
                await pool.query(
                  'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4),($1,$2,$3,$5)',
                  [
                    ...b.scope,
                    COMPANY,
                    b.accounts.inventory_asset,
                    b.accounts.accrued_liability,
                  ],
                );
                await pool.query(
                  `INSERT INTO platform.stock_accounting_companies
                     SELECT $1,$2,$3,$4,$5,release_id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2`,
                  [
                    ...b.scope,
                    COMPANY,
                    b.accounts.inventory_asset,
                    b.accounts.accrued_liability,
                  ],
                );
                const refuses = async (
                  bill: Awaited<ReturnType<typeof stocked>>,
                  counter: string,
                  message: string,
                ) => {
                  assert.match(
                    await b.resultOf(bill.issue('8')),
                    new RegExp(
                      `openItemPost\\.stockLineExpense: ${counter.replace('.', '\\.')}`,
                      'u',
                    ),
                    message,
                  );
                  await assert.rejects(
                    bill.digest(),
                    /openItemPost\.stockLineExpense/u,
                  );
                  assert.equal(await b.entries(bill.recordId), 0);
                };
                for (const counter of expenses)
                  await refuses(
                    await stocked(COMPANY, counter),
                    counter,
                    'a stock line posted to expense in an enrolled company',
                  );
                // R5 (BILL-CLAIM amendment 1): the flag is not the only
                // test. A line naming an item, flag unticked or unset, is stock.
                for (const stock of [null, false])
                  await refuses(
                    await stocked(COMPANY, expenses[0]!, stock, { part }),
                    expenses[0]!,
                    'a stocked item on an unflagged line posted to expense',
                  );
                await refuses(
                  await stocked(COMPANY, expenses[0]!, null, {
                    delivery,
                  }),
                  expenses[0]!,
                  'a received line on an unflagged line posted to expense',
                );
                // A line naming no item, no receipt and no flag is not stock.
                const service = await stocked(COMPANY, expenses[0]!, null);
                assert.equal(
                  await b.resultOf(service.issue('8')),
                  'succeeded',
                  'a line naming no item refused as stock',
                );
                const plain = await b.draft('fee_note', [
                  ['7', expenses[0]!, false],
                ]);
                await b.ok(plain.issue('7'));
                const elsewhere = await stocked(b.second, expenses[0]!, true, {
                  part,
                });
                await b.ok(elsewhere.issue('8'));
              },
            );
          } finally {
            await b.runtime.close();
          }
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

/**
 * OPEN-ITEM-TARGET-TRANSACTION-1: target issue (`openItem.issueApply/v2`) on
 * the same tenant-named fixture. The fee note's own issue operation issues
 * the fee note (the target) and applies one named, already posted receipt
 * (the source) to it for the fee note's whole total, in one transaction,
 * under one person-confirmed invocation: an issue leg on the fee note and an
 * apply leg on the receipt (recordId = source, expectedRevision =
 * sourceRevision, one line for the server-derived total).
 *
 * Every target issue here is confirmed the way a person confirms one: the
 * server's review (`prepareIssueConfirmation` with the application) returns
 * the reviewed input and its reviewed grant, and the confirmation sends that
 * exact input and grant through the same entry, as the same manager, on the
 * same runtime instance (as staff-return-refund.ts does). An ordinary
 * confirmation minted for the same input is refused. Each case reads the
 * stored facts: grants, dispositions, journal lines, application rows,
 * figures, states and number counters, on the target and on the source that
 * was actually submitted.
 */
/** The reviewed input of a target issue, as the server returns it. */
type ReviewedTargetInput = {
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly arguments: {
    readonly total: string;
    readonly application: {
      readonly applicationId: string;
      readonly source: string;
      readonly sourceRevision: number;
    };
  } & Record<string, unknown>;
};
type Bench = Awaited<ReturnType<typeof bench>>;

test(
  'OPEN-ITEM-TARGET-TRANSACTION-1 target issue applies a posted source in the same transaction',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'open-item-target',
      async ({ connection, pool }) => {
        const benches = {} as Record<'receivable' | 'payable', Bench>;
        try {
          for (const direction of ['receivable', 'payable'] as const)
            benches[direction] = await bench(
              connection,
              pool,
              `open-item-target-${direction}`,
              {
                posting: true,
                targetIssue: true,
                ...(direction === 'payable' && { payable: true }),
              },
              direction === 'payable' ? 'number' : undefined,
            );
          for (const direction of ['receivable', 'payable'] as const) {
            const b = benches[direction];
            const elsewhere =
              benches[direction === 'receivable' ? 'payable' : 'receivable'];
            const control = role(direction);
            const issueCapability =
              'northstar.openitem:capability.open_item_issue';
            const applyCapability =
              'northstar.openitem:capability.open_item_apply';
            // The same demo manager `world.invoke` runs as.
            const manager = {
              headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const gateway = b.runtime.operationGateway;
            const prepare = gateway.prepareIssueConfirmation.bind(gateway);

            // ---- The server's review and the exact confirmation it allows.
            const review = (
              target: { recordId: string; company: string },
              application?: {
                source: string;
                applicationId?: string;
                sourceRevision?: number;
              },
            ) =>
              b.runtime.entry.run(manager, (view) =>
                prepare(
                  view,
                  ISSUE_NOTE,
                  target.recordId,
                  target.company,
                  application && {
                    source: application.source,
                    applicationId: application.applicationId ?? randomUUID(),
                    ...(application.sourceRevision !== undefined && {
                      sourceRevision: application.sourceRevision,
                    }),
                  },
                ),
              );
            const reviewed = async (
              target: { recordId: string; company: string },
              application: {
                source: string;
                applicationId?: string;
                sourceRevision?: number;
              },
            ) => {
              const { review: shown, grant } = await review(
                target,
                application,
              );
              return {
                summary: shown.summary,
                input: shown.input as unknown as ReviewedTargetInput,
                envelope: {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: ISSUE_NOTE,
                  input: shown.input,
                  confirmationGrant: grant,
                  idempotencyKey: randomUUID(),
                } as const,
              };
            };
            type Envelope = Awaited<ReturnType<typeof reviewed>>['envelope'];
            const confirm = (envelope: Envelope) =>
              b.runtime.entry.run(manager, (view) =>
                gateway.invoke(
                  view,
                  envelope,
                  b.runtime.operationMediation.issueInvocation(view, 'UI'),
                ),
              );
            /** Review, then confirm exactly what was reviewed. */
            const issueTarget = async (
              target: { recordId: string; company: string },
              application: {
                source: string;
                applicationId?: string;
                sourceRevision?: number;
              },
            ) => {
              const done = await reviewed(target, application);
              return { ...done, result: await b.ok(confirm(done.envelope)) };
            };

            // ---- Stored facts, read on the bench that owns the record.
            const consumedGrants = async (on: Bench, recordId: string) =>
              (
                await pool.query<{
                  capability: string;
                  operation: string;
                  invocation: string | null;
                  xact: string | null;
                  input: {
                    recordId: string;
                    expectedRevision: number;
                    arguments: Record<string, unknown>;
                  };
                }>(
                  `SELECT capability_id AS capability,operation_id AS operation,invocation_id::text AS invocation,
                          consumed_xact::text AS xact,input
                     FROM platform.open_item_approval_grants WHERE tenant_id=$1 AND environment_id=$2
                      AND input->>'recordId'=$3 AND consumed_at IS NOT NULL ORDER BY capability_id,consumed_at`,
                  [...on.scope, recordId],
                )
              ).rows;
            const dispositions = async (on: Bench, recordId: string) =>
              (
                await pool.query<{ reason: string }>(
                  'SELECT reason_code AS reason FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 ORDER BY reason_code',
                  [...on.scope, recordId],
                )
              ).rows.map((row) => row.reason);
            const numbering = async (on: Bench) =>
              (
                await pool.query<{ counters: unknown }>(
                  `SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY legal_entity_id,sequence_id),'[]') AS counters
                     FROM platform.open_item_number_counters c WHERE tenant_id=$1 AND environment_id=$2`,
                  on.scope,
                )
              ).rows[0]!.counters;
            /** One item's row (or null), entries, dispositions, applications and consumed grants. */
            const side = async (
              on: Bench,
              kind: 'receipt' | 'fee_note',
              recordId: string,
            ) => {
              const s = await on.storage(kind === 'receipt' ? RECEIPT : NOTE);
              const prefix = kind === 'receipt' ? receipt : note;
              return {
                row:
                  (
                    await pool.query<Record<string, string | null>>(
                      `SELECT ${s.column(prefix('applied'))}::text AS applied,${s.column(prefix('balance'))}::text AS balance,
                              ${s.column(prefix('number'))} AS number,${s.column(stateField(kind))} AS state,revision::text AS revision
                         FROM ${s.table} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                      [...on.scope, recordId],
                    )
                  ).rows[0] ?? null,
                entries: await on.entries(recordId),
                dispositions: await dispositions(on, recordId),
                applications: await on.applications(recordId),
                grants: await consumedGrants(on, recordId),
              };
            };
            /** The persisted applications naming `source`, by their own columns. */
            const persisted = async (source: string) => {
              const s = await b.storage(APPLICATION);
              const link = (relationId: string) =>
                escapeIdentifier(
                  physicalNameFor('column', relationId + '/target-record-id'),
                );
              return (
                await pool.query<{
                  id: string;
                  source: string;
                  target: string;
                  amount: string;
                  archived: boolean;
                }>(
                  `SELECT record_id::text AS id,${link(APPLICATION_SOURCE)}::text AS source,
                          ${link(APPLICATION_TARGET)}::text AS target,
                          ${s.column(appliedField('amount'))}::text AS amount,archived_at IS NOT NULL AS archived
                     FROM ${s.table} WHERE tenant_id=$1 AND environment_id=$2 AND ${link(APPLICATION_SOURCE)}=$3
                    ORDER BY record_id`,
                  [...b.scope, source],
                )
              ).rows;
            };
            /** Both sides of a target issue, and the number counters. */
            const books = async (
              target: { recordId: string },
              source: {
                on: Bench;
                kind: 'receipt' | 'fee_note';
                recordId: string;
              },
            ) => ({
              target: await side(b, 'fee_note', target.recordId),
              source: await side(source.on, source.kind, source.recordId),
              numbering: await numbering(b),
              sourceNumbering: await numbering(source.on),
            });
            const receiptSide = (recordId: string, on: Bench = b) => ({
              on,
              kind: 'receipt' as const,
              recordId,
            });
            /** The issue journal of a fee note of `cents` in this direction. */
            const issueJournal = (cents: string) =>
              [
                [control, direction === 'payable' ? 'C' : 'D', cents],
                [b.counter, direction === 'payable' ? 'D' : 'C', cents],
              ].sort((x, y) =>
                x[0]! === y[0]!
                  ? x[1]! < y[1]!
                    ? -1
                    : 1
                  : x[0]! < y[0]!
                    ? -1
                    : 1,
              );
            /** An issued receipt (the source) of `amount`, at revision 2. */
            const posted = async (
              amount: string,
              company?: string,
              other?: { currency?: string; account?: string },
              on: Bench = b,
            ) => {
              const source = await on.draft(
                'receipt',
                [[amount, null]],
                company,
                other,
              );
              await on.ok(source.issue(amount));
              return source;
            };
            const otherParty = async () => {
              const account = randomUUID();
              await b.ok(
                b.world.invoke('custom_account_create', {
                  recordId: account,
                  values: { [`${ns}field.custom_account_name`]: 'Other' },
                  relations: {},
                }),
              );
              return account;
            };

            if (direction === 'receivable')
              await t.test(
                'a readable credit without a visible balance cannot produce a review',
                async () => {
                  const hidden = await bench(
                    connection,
                    pool,
                    'open-item-target-hidden',
                    { posting: true, targetIssue: true },
                    'balance',
                  );
                  try {
                    const source = await posted('10', COMPANY, {}, hidden);
                    const target = await hidden.draft('fee_note', [
                      ['4', hidden.counter],
                    ]);
                    const before = await side(
                      hidden,
                      'receipt',
                      source.recordId,
                    );
                    assert.equal(before.row!.balance, '10.00');
                    await assert.rejects(
                      hidden.runtime.entry.run(manager, (view) =>
                        hidden.runtime.operationGateway.prepareIssueConfirmation(
                          view,
                          ISSUE_NOTE,
                          target.recordId,
                          target.company,
                          {
                            source: source.recordId,
                            applicationId: randomUUID(),
                          },
                        ),
                      ),
                      /openItem\.unavailable/u,
                    );
                    assert.deepEqual(
                      await side(hidden, 'receipt', source.recordId),
                      before,
                    );
                    assert.equal(
                      (await side(hidden, 'fee_note', target.recordId)).entries,
                      0,
                    );
                  } finally {
                    await hidden.runtime.close();
                  }
                },
              );
            await t.test(
              `${direction}: the reviewed confirmation issues the target and applies its whole total from a posted source, leaving the rest open; the exact retry replays it`,
              async () => {
                const source = await posted('10');
                const target = await b.draft('fee_note', [['4', b.counter]]);
                const applicationId = randomUUID();
                const other = await posted('10');
                const fresh = await books(target, receiptSide(source.recordId));
                // The review states no bare target: it needs the application.
                await assert.rejects(
                  review(target),
                  'a target issue was reviewed without its application',
                );
                // An explicit stale revision is refused at review.
                for (const sourceRevision of [1, 3])
                  await assert.rejects(
                    review(target, {
                      source: source.recordId,
                      applicationId,
                      sourceRevision,
                    }),
                    /openItem\.recordChanged/u,
                    `a review accepted source revision ${String(sourceRevision)}`,
                  );
                const explicit = await reviewed(target, {
                  source: source.recordId,
                  applicationId,
                  sourceRevision: 2,
                });
                const sourceNumber = fresh.source.row!.number;
                assert.ok(sourceNumber);
                assert.ok(
                  explicit.summary.includes(
                    'Available CAD 10.00. Remaining CAD 6.00.',
                  ),
                );
                if (direction === 'payable') {
                  assert.ok(
                    explicit.summary.includes('from ' + source.recordId + '.'),
                  );
                  assert.ok(
                    !explicit.summary.includes(sourceNumber),
                    'the omitted number was disclosed',
                  );
                } else
                  assert.ok(
                    explicit.summary.includes('from ' + sourceNumber + '.'),
                  );
                assert.equal(
                  explicit.input.arguments.application.sourceRevision,
                  2,
                );
                // Omitted, the server inserts the verified source revision.
                const { input, envelope } = await reviewed(target, {
                  source: source.recordId,
                  applicationId,
                });
                assert.equal(input.recordId, target.recordId);
                assert.equal(input.expectedRevision, 1);
                assert.equal(Number(input.arguments.total), 4);
                assert.deepEqual(input.arguments.application, {
                  applicationId,
                  source: source.recordId,
                  sourceRevision: 2,
                });
                assert.deepEqual(
                  await books(target, receiptSide(source.recordId)),
                  fresh,
                  'a review changed the books',
                );
                // An ordinary confirmation minted for the reviewed input,
                // and the plain issue call, are refused.
                assert.notEqual(
                  await b.resultOf(
                    b.world.invoke(
                      'custom_fee_note_action_issue',
                      envelope.input,
                    ),
                  ),
                  'succeeded',
                  'an ordinary confirmation issued the target',
                );
                assert.notEqual(
                  await b.resultOf(target.issue('4')),
                  'succeeded',
                  'the target was issued without its application',
                );
                // The reviewed grant does not cover a changed total or source.
                const untouchedOther = await side(b, 'receipt', other.recordId);
                for (const changed of [
                  { total: '3' },
                  {
                    application: {
                      ...input.arguments.application,
                      source: other.recordId,
                    },
                  },
                ])
                  assert.notEqual(
                    await b.resultOf(
                      confirm({
                        ...envelope,
                        idempotencyKey: randomUUID(),
                        input: {
                          ...input,
                          arguments: { ...input.arguments, ...changed },
                        },
                      }),
                    ),
                    'succeeded',
                    `the reviewed grant confirmed a changed ${Object.keys(changed)[0]!}`,
                  );
                assert.deepEqual(
                  await books(target, receiptSide(source.recordId)),
                  fresh,
                  'a refused confirmation changed the books',
                );
                assert.deepEqual(
                  await side(b, 'receipt', other.recordId),
                  untouchedOther,
                  'a refused confirmation changed the substituted source',
                );
                // The reviewed confirmation, and its exact retry.
                const first = await b.ok(confirm(envelope));
                const after = await books(target, receiptSide(source.recordId));
                const again = await b.ok(confirm(envelope));
                assert.deepEqual(
                  again.trust,
                  first.trust,
                  'the exact retry did not replay the first receipt',
                );
                assert.deepEqual(
                  await books(target, receiptSide(source.recordId)),
                  after,
                  'the exact retry changed the books',
                );
                // An issued target is no longer reviewed for issue.
                await assert.rejects(
                  review(target, { source: source.recordId }),
                  /^Error: openItem\.unavailable$/u,
                );
                // One issue entry, on the target only.
                assert.equal(after.target.entries, 1);
                assert.deepEqual(
                  await b.journal(target.recordId),
                  issueJournal('400'),
                );
                assert.equal(
                  after.source.entries,
                  1,
                  'the application posted to the source',
                );
                assert.deepEqual(after.target.dispositions, ['openItem.issue']);
                // The one persisted application: its ID, ends, amount, status.
                assert.deepEqual(await persisted(source.recordId), [
                  {
                    id: applicationId,
                    source: source.recordId,
                    target: target.recordId,
                    amount: '4.00',
                    archived: false,
                  },
                ]);
                // The target is settled at issue; the source keeps the rest.
                assert.deepEqual(after.target.row, {
                  applied: '4.00',
                  balance: '0.00',
                  number: 'FN-000001',
                  state: `${ns}state.custom_fee_note_settled`,
                  revision: after.target.row!.revision,
                });
                assert.deepEqual(after.source.row, {
                  applied: '4.00',
                  balance: '6.00',
                  number: fresh.source.row!.number,
                  state: `${ns}state.custom_receipt_partially_settled`,
                  revision: '3',
                });
                // Two legs: one invocation, one transaction, the target's
                // operation; the issue leg holds the reviewed input, the
                // apply leg the source at its confirmed revision for the
                // server-derived total.
                const issueLeg = after.target.grants.filter(
                  (leg) => leg.capability === issueCapability,
                );
                const applyLeg = after.source.grants.filter(
                  (leg) => leg.capability === applyCapability,
                );
                assert.equal(issueLeg.length, 1);
                assert.equal(applyLeg.length, 1);
                assert.equal(issueLeg[0]!.operation, ISSUE_NOTE);
                assert.equal(applyLeg[0]!.operation, ISSUE_NOTE);
                assert.ok(issueLeg[0]!.invocation);
                assert.equal(issueLeg[0]!.invocation, applyLeg[0]!.invocation);
                assert.ok(issueLeg[0]!.xact);
                assert.equal(
                  issueLeg[0]!.xact,
                  applyLeg[0]!.xact,
                  'the two legs were consumed in different transactions',
                );
                assert.deepEqual(issueLeg[0]!.input, envelope.input);
                assert.deepEqual(
                  {
                    recordId: applyLeg[0]!.input.recordId,
                    expectedRevision: applyLeg[0]!.input.expectedRevision,
                    lines: (
                      applyLeg[0]!.input.arguments.lines as {
                        applicationId: string;
                        target: string;
                        amount: string;
                      }[]
                    ).map((l) => [l.applicationId, l.target, Number(l.amount)]),
                  },
                  {
                    recordId: source.recordId,
                    expectedRevision: 2,
                    lines: [[applicationId, target.recordId, 4]],
                  },
                  'the apply leg is not the one reviewed application for the total',
                );
              },
            );

            await t.test(
              `${direction}: the review refuses an unavailable, foreign or short source and a zero target before grant consumption, on the source actually submitted`,
              async () => {
                const refusesReview = async (
                  label: string,
                  amount: string,
                  source: {
                    on: Bench;
                    kind: 'receipt' | 'fee_note';
                    recordId: string;
                  },
                  pattern: RegExp,
                ) => {
                  const target = await b.draft('fee_note', [
                    [amount, b.counter],
                  ]);
                  const before = await books(target, source);
                  await assert.rejects(
                    review(target, { source: source.recordId }),
                    pattern,
                    label,
                  );
                  assert.deepEqual(
                    await books(target, source),
                    before,
                    `${label} changed the books`,
                  );
                  assert.equal(before.target.entries, 0, label);
                  return before;
                };
                // 50.01 against 50: the review refuses, nothing moves.
                const fifty = await posted('50');
                const short = await refusesReview(
                  'a target above its source’s credit',
                  '50.01',
                  receiptSide(fifty.recordId),
                  /openItem\.exceedsBalance/u,
                );
                assert.equal(short.source.row!.balance, '50.00');
                assert.equal(short.target.row!.revision, '1');
                assert.equal(
                  short.target.row!.state,
                  `${ns}state.custom_fee_note_draft`,
                );
                await refusesReview(
                  'a zero target',
                  '0',
                  receiptSide((await posted('10')).recordId),
                  /openItem\.amountInvalid/u,
                );
                await refusesReview(
                  'a missing source',
                  '3',
                  receiptSide(randomUUID()),
                  /openItem\.(recordMissing|sourceNotOpen)/u,
                );
                await refusesReview(
                  'an unposted source',
                  '3',
                  receiptSide(
                    (await b.draft('receipt', [['10', null]])).recordId,
                  ),
                  /openItem\.sourceNotOpen/u,
                );
                const voided = await posted('10');
                await b.ok(voided.withdraw(2));
                await refusesReview(
                  'a voided source',
                  '3',
                  receiptSide(voided.recordId),
                  /openItem\.sourceNotOpen/u,
                );
                await refusesReview(
                  'another counterparty',
                  '3',
                  receiptSide(
                    (
                      await posted('10', COMPANY, {
                        account: await otherParty(),
                      })
                    ).recordId,
                  ),
                  /openItem\.counterpartyMismatch/u,
                );
                await useOtherCurrencies(
                  pool,
                  COMPANY,
                  { USD: [['2020-05-03', '1.35']] },
                  { tenant: b.scope[0] },
                );
                await refusesReview(
                  'another currency',
                  '3',
                  receiptSide(
                    (await posted('10', COMPANY, { currency: 'USD' })).recordId,
                  ),
                  /openItem\.currencyMismatch/u,
                );
                // CURRENCY-1: a paper in dollars says what it is worth at home; one in home money does not.
                for (const [currency, worth] of [
                  ['USD', /USD 5\.00 at 1\.35 of 2020-05-03: CAD 6\.75\./u],
                  ['CAD', null],
                ] as const) {
                  const { review: shown } = await review(
                    await b.draft('fee_note', [['5', b.counter]], COMPANY, {
                      currency,
                    }),
                    {
                      source: (await posted('10', COMPANY, { currency }))
                        .recordId,
                    },
                  );
                  if (worth) assert.match(shown.summary, worth);
                  else assert.doesNotMatch(shown.summary, / at \d/u);
                }
                await refusesReview(
                  'another company',
                  '3',
                  receiptSide((await posted('10', b.second)).recordId),
                  /openItem\.recordMissing/u,
                );
                // A source in the other direction's tenant, read on its own bench.
                await refusesReview(
                  'a source of another tenant',
                  '3',
                  receiptSide(
                    (await posted('10', COMPANY, {}, elsewhere)).recordId,
                    elsewhere,
                  ),
                  /openItem\.(recordMissing|sourceNotOpen)/u,
                );
                // An issued target is not the bound source type.
                const issuedNote = await b.draft('fee_note', [
                  ['5', b.counter],
                ]);
                await issueTarget(issuedNote, {
                  source: (await posted('5')).recordId,
                });
                await refusesReview(
                  'a target as a source',
                  '3',
                  { on: b, kind: 'fee_note', recordId: issuedNote.recordId },
                  /openItem\.(recordMissing|sourceNotOpen|directionMismatch)/u,
                );
                // Exactly 50 settles both; the spent source then refuses.
                const exact = await b.draft('fee_note', [['50', b.counter]]);
                await issueTarget(exact, { source: fifty.recordId });
                assert.deepEqual(
                  await b.journal(exact.recordId),
                  issueJournal('5000'),
                );
                const spent = await side(b, 'receipt', fifty.recordId);
                assert.equal(spent.row!.applied, '50.00');
                assert.equal(spent.row!.balance, '0.00');
                await refusesReview(
                  'a spent source',
                  '1',
                  receiptSide(fifty.recordId),
                  /openItem\.(exceedsBalance|sourceNotOpen)/u,
                );
              },
            );

            await t.test(
              `${direction}: a fault while the application is stored rolls back the approval, issue, number, journal, application and credit`,
              async () => {
                const source = await posted('10');
                const target = await b.draft('fee_note', [['4', b.counter]]);
                const { envelope } = await reviewed(target, {
                  source: source.recordId,
                });
                const before = await books(
                  target,
                  receiptSide(source.recordId),
                );
                const lines = await b.storage(APPLICATION);
                await pool.query(
                  "CREATE SEQUENCE public.open_item_fault_observed; CREATE FUNCTION public.open_item_target_fault() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN PERFORM nextval('public.open_item_fault_observed'); RAISE EXCEPTION 'openItemTarget.faultInjected'; END $$",
                );
                await pool.query(
                  `CREATE TRIGGER open_item_target_fault BEFORE INSERT ON ${lines.table} FOR EACH ROW EXECUTE FUNCTION public.open_item_target_fault()`,
                );
                let result: string;
                try {
                  result = await b.resultOf(confirm(envelope));
                  // A sequence increment survives transaction rollback.
                  const observed = await pool.query<{ is_called: boolean }>(
                    'SELECT is_called FROM public.open_item_fault_observed',
                  );
                  assert.equal(
                    observed.rows[0]!.is_called,
                    true,
                    'the insert fault did not run',
                  );
                } finally {
                  await pool.query(
                    `DROP TRIGGER open_item_target_fault ON ${lines.table}`,
                  );
                  await pool.query(
                    'DROP FUNCTION public.open_item_target_fault(); DROP SEQUENCE public.open_item_fault_observed',
                  );
                }
                assert.notEqual(
                  result,
                  'succeeded',
                  'the fault did not refuse',
                );
                assert.deepEqual(
                  await books(target, receiptSide(source.recordId)),
                  before,
                  'a fault in the application left a partial target issue',
                );
                assert.deepEqual(before.target.grants, []);
                assert.deepEqual(before.target.dispositions, []);
                assert.deepEqual(await persisted(source.recordId), []);
                // Without the fault, a new review of the same target applies.
                await issueTarget(target, { source: source.recordId });
                assert.equal(
                  (await side(b, 'receipt', source.recordId)).row!.balance,
                  '6.00',
                );
              },
            );

            await t.test(
              `${direction}: two reviewed targets compete for one source: one applies, the other refuses and changes nothing`,
              async () => {
                const source = await posted('10');
                const x = await b.draft('fee_note', [['6', b.counter]]);
                const y = await b.draft('fee_note', [['6', b.counter]]);
                // Both reviews are valid before either confirmation runs.
                const ids = [randomUUID(), randomUUID()] as const;
                const prepared = [
                  await reviewed(x, {
                    source: source.recordId,
                    applicationId: ids[0],
                  }),
                  await reviewed(y, {
                    source: source.recordId,
                    applicationId: ids[1],
                  }),
                ];
                for (const done of prepared)
                  assert.equal(
                    done.input.arguments.application.sourceRevision,
                    2,
                  );
                const before = [
                  await books(x, receiptSide(source.recordId)),
                  await books(y, receiptSide(source.recordId)),
                ];
                // Hold the source until both confirmations are seen waiting.
                const s = await b.storage(RECEIPT);
                const holder = await pool.connect();
                let pending: Promise<string>[] = [];
                try {
                  await holder.query('BEGIN');
                  await holder.query(
                    `SELECT 1 FROM ${s.table} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE`,
                    [...b.scope, source.recordId],
                  );
                  const pid = (
                    await holder.query<{ pid: number }>(
                      'SELECT pg_backend_pid() AS pid',
                    )
                  ).rows[0]!.pid;
                  pending = prepared.map((done) =>
                    b.resultOf(confirm(done.envelope)),
                  );
                  let waiting = 0;
                  const until = performance.now() + 60_000;
                  while (waiting < 2 && performance.now() < until)
                    waiting = (
                      await pool.query<{ n: number }>(
                        `WITH RECURSIVE blocked(pid) AS (
                          SELECT $1::int
                          UNION
                          SELECT a.pid FROM pg_stat_activity a JOIN blocked b
                            ON b.pid=ANY(pg_blocking_pids(a.pid))
                          WHERE a.datname=current_database() AND a.wait_event_type='Lock'
                        ) SELECT count(*)::int AS n FROM blocked WHERE pid<>$1`,
                        [pid],
                      )
                    ).rows[0]!.n;
                  assert.equal(
                    waiting,
                    2,
                    'both confirmations were not waiting on the held source',
                  );
                } finally {
                  await holder.query('ROLLBACK');
                  holder.release();
                }
                const results = await Promise.all(pending);
                assert.equal(
                  results.filter((result) => result === 'succeeded').length,
                  1,
                  'not exactly one competing target applied',
                );
                const won = results[0] === 'succeeded' ? 0 : 1;
                const lost = 1 - won;
                const [winner, loser] = [[x, y][won]!, [x, y][lost]!];
                assert.match(
                  results[lost]!,
                  /openItem\.(recordChanged|exceedsBalance)/u,
                );
                // The winner's journal and application.
                assert.deepEqual(
                  await b.journal(winner.recordId),
                  issueJournal('600'),
                );
                assert.deepEqual(await persisted(source.recordId), [
                  {
                    id: ids[won],
                    source: source.recordId,
                    target: winner.recordId,
                    amount: '6.00',
                    archived: false,
                  },
                ]);
                const settled = await books(
                  winner,
                  receiptSide(source.recordId),
                );
                assert.equal(settled.source.row!.applied, '6.00');
                assert.equal(settled.source.row!.balance, '4.00');
                // The loser is exactly as before.
                assert.deepEqual(
                  await side(b, 'fee_note', loser.recordId),
                  before[lost]!.target,
                  'the losing target changed',
                );
                // A new review at the current revision refuses on credit
                // alone, and neither side moves.
                const current = await books(
                  loser,
                  receiptSide(source.recordId),
                );
                await assert.rejects(
                  review(loser, {
                    source: source.recordId,
                    sourceRevision: Number(current.source.row!.revision),
                  }),
                  /openItem\.exceedsBalance/u,
                  'a second target took more than the source had left',
                );
                assert.deepEqual(
                  await books(loser, receiptSide(source.recordId)),
                  current,
                );
                assert.deepEqual(
                  await side(b, 'fee_note', winner.recordId),
                  settled.target,
                );
              },
            );

            await t.test(
              `${direction}: the application unapplies, the target then voids with the issue's mirror, and the source is whole again`,
              async () => {
                const source = await posted('10');
                const target = await b.draft('fee_note', [['4', b.counter]]);
                const applicationId = randomUUID();
                await issueTarget(target, {
                  source: source.recordId,
                  applicationId,
                });
                // A settled target with its application refuses the void.
                const settled = await side(b, 'fee_note', target.recordId);
                assert.match(
                  await b.resultOf(
                    target.withdraw(Number(settled.row!.revision)),
                  ),
                  /openItem\.(notOpen|applied)/u,
                );
                assert.equal(
                  (await side(b, 'fee_note', target.recordId)).entries,
                  1,
                );
                await b.ok(
                  b.world.invoke('custom_receipt_application_archive', {
                    recordId: source.recordId,
                    expectedRevision: Number(
                      (await side(b, 'receipt', source.recordId)).row!.revision,
                    ),
                    arguments: { applicationIds: [applicationId] },
                  }),
                );
                assert.deepEqual(await persisted(source.recordId), [
                  {
                    id: applicationId,
                    source: source.recordId,
                    target: target.recordId,
                    amount: '4.00',
                    archived: true,
                  },
                ]);
                const reopened = await side(b, 'fee_note', target.recordId);
                assert.equal(reopened.row!.applied, '0.00');
                assert.equal(reopened.row!.balance, '4.00');
                assert.equal(
                  reopened.row!.state,
                  `${ns}state.custom_fee_note_open`,
                );
                const whole = await side(b, 'receipt', source.recordId);
                assert.equal(whole.row!.applied, '0.00');
                assert.equal(whole.row!.balance, '10.00');
                await b.ok(target.withdraw(Number(reopened.row!.revision)));
                const voided = await side(b, 'fee_note', target.recordId);
                assert.equal(
                  voided.row!.state,
                  `${ns}state.custom_fee_note_void`,
                );
                const issued = await b.journal(target.recordId);
                assert.deepEqual(issued, issueJournal('400'));
                assert.deepEqual(
                  await b.journal(target.recordId, 'openItem.void'),
                  issued.map(([r, sideOf, amount]) => [
                    r,
                    sideOf === 'D' ? 'C' : 'D',
                    amount,
                  ]),
                );
                assert.deepEqual(voided.dispositions, [
                  'openItem.issue',
                  'openItem.void',
                ]);
                // The source's own books never moved.
                assert.equal(whole.entries, 1);
                // The freed credit applies to a new target.
                const next = await b.draft('fee_note', [['10', b.counter]]);
                await issueTarget(next, { source: source.recordId });
                assert.equal(
                  (await side(b, 'receipt', source.recordId)).row!.balance,
                  '0.00',
                );
              },
            );

            await t.test(
              `${direction}: an occupied ID or a reassigned earlier allocation refuses the whole issue`,
              async () => {
                const original = await posted('10');
                const first = await b.draft('fee_note', [['3', b.counter]]);
                const used = randomUUID();
                await issueTarget(first, {
                  source: original.recordId,
                  applicationId: used,
                });
                const second = await b.draft('fee_note', [['4', b.counter]]);
                const other = await posted('10');
                const existing = await persisted(original.recordId);
                assert.deepEqual(existing, [
                  {
                    id: used,
                    source: original.recordId,
                    target: first.recordId,
                    amount: '3.00',
                    archived: false,
                  },
                ]);
                const snapshot = async () => ({
                  targets: [
                    await books(first, receiptSide(original.recordId)),
                    await books(second, receiptSide(other.recordId)),
                  ],
                  prior: await persisted(original.recordId),
                  other: await persisted(other.recordId),
                });
                const before = await snapshot();
                const duplicate = await reviewed(second, {
                  source: other.recordId,
                  applicationId: used,
                });
                assert.match(
                  await b.resultOf(confirm(duplicate.envelope)),
                  /openItemPost\.applicationAlreadyExists/u,
                );
                assert.deepEqual(await snapshot(), before);
                const lines = await b.storage(APPLICATION);
                const link = escapeIdentifier(
                  physicalNameFor(
                    'column',
                    APPLICATION_TARGET + '/target-record-id',
                  ),
                );
                const spare = await b.draft('fee_note', [['3', b.counter]]);
                const next = await reviewed(second, {
                  source: original.recordId,
                });
                // Move only the earlier allocation to a different draft in
                // the same company. Both the sum and line count still agree.
                await pool.query(
                  `CREATE FUNCTION public.open_item_move_prior() RETURNS trigger LANGUAGE plpgsql AS $$
                     BEGIN
                       UPDATE ${lines.table} SET ${link}=TG_ARGV[1]::uuid
                         WHERE (tenant_id,environment_id,record_id)=(NEW.tenant_id,NEW.environment_id,TG_ARGV[0]::uuid);
                       IF NOT FOUND THEN RAISE EXCEPTION 'test.priorRowAbsent'; END IF;
                       RETURN NEW;
                     END $$`,
                );
                await pool.query(
                  `CREATE TRIGGER open_item_move_prior AFTER INSERT ON ${lines.table}
                     FOR EACH ROW EXECUTE FUNCTION public.open_item_move_prior('${used}','${spare.recordId}')`,
                );
                try {
                  assert.match(
                    await b.resultOf(confirm(next.envelope)),
                    /openItemPost\.targetBalanceMismatch/u,
                  );
                } finally {
                  await pool.query(
                    `DROP TRIGGER open_item_move_prior ON ${lines.table}`,
                  );
                  await pool.query(
                    'DROP FUNCTION public.open_item_move_prior()',
                  );
                }
                assert.deepEqual(await snapshot(), before);
                await issueTarget(second, { source: original.recordId });
                const rows = await persisted(original.recordId);
                assert.equal(rows.length, 2);
                assert.deepEqual(
                  rows.find((row) => row.id === used),
                  existing[0],
                );
              },
            );

            await t.test(
              `${direction}: no issued target is left without its application`,
              async () => {
                const s = await b.storage(NOTE);
                const applications = await b.storage(APPLICATION);
                const link = (relationId: string) =>
                  escapeIdentifier(
                    physicalNameFor('column', relationId + '/target-record-id'),
                  );
                // Even an unapplied line must still have the original stored row
                // and a creation occurrence in the same transaction as both grants.
                const bare = (
                  await pool.query<{ id: string }>(
                    `SELECT n.record_id::text AS id FROM ${s.table} n
                      WHERE n.tenant_id=$1 AND n.environment_id=$2 AND n.${s.column(note('number'))} IS NOT NULL
                        AND NOT EXISTS (SELECT FROM platform.open_item_approval_grants a
                          JOIN platform.open_item_approval_grants i USING(tenant_id,environment_id,invocation_id,operation_id,consumed_xact)
                          JOIN ${applications.table} l ON (l.tenant_id,l.environment_id,l.record_id) =
                            (a.tenant_id,a.environment_id,(a.input#>>'{arguments,lines,0,applicationId}')::uuid)
                          JOIN platform.record_creation_occurrences c ON
                            (c.tenant_id,c.environment_id,c.record_type,c.record_id,c.writer_xid,c.action_id,c.kind) =
                            (a.tenant_id,a.environment_id,$5,l.record_id,a.consumed_xact,a.operation_id,'created')
                          WHERE (a.tenant_id,a.environment_id)=(n.tenant_id,n.environment_id)
                            AND a.capability_id=$3 AND a.operation_id=$4 AND a.consumed_at IS NOT NULL
                            AND i.capability_id=$6 AND i.input->>'recordId'=n.record_id::text
                            AND l.${link(APPLICATION_SOURCE)}::text=a.input->>'recordId'
                            AND l.${link(APPLICATION_TARGET)}=n.record_id
                            AND l.${applications.column(appliedField('amount'))}::numeric=(a.input#>>'{arguments,lines,0,amount}')::numeric
                            AND a.input#>>'{arguments,lines,0,target}'=n.record_id::text)`,
                    [
                      ...b.scope,
                      applyCapability,
                      ISSUE_NOTE,
                      APPLICATION,
                      issueCapability,
                    ],
                  )
                ).rows;
                assert.deepEqual(bare, [], 'a target was issued alone');
              },
            );
          }
        } finally {
          for (const b of Object.values(benches)) await b.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-64 (estimate 170 s)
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
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  APPLICATION,
  NOTE,
  RECEIPT,
  applied as appliedField,
  note,
  openItemApplication,
  receipt,
  type OpenItemOptions,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const role = (name: string) => `northstar.ledger:role.${name}`;
const stateField = (local: string) =>
  `${ns}derived_state_field.machine.custom_${local}`;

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
) {
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const runtime = await createComposedApplicationRuntime({
    capabilityOperationExecutorFactories: [
      INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
      RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
      ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
    ],
    compiledApplication: openItemApplication(options),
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
  /** A draft fee note or receipt; lines are [amount, role, stock?]. */
  const draft = async (
    kind: 'receipt' | 'fee_note',
    lines: readonly (readonly [string, string | null, boolean?])[],
    company: string = COMPANY,
  ) => {
    const field = (suffix: string) => `${ns}field.custom_${kind}_${suffix}`;
    const recordId = randomUUID();
    await ok(
      world.invoke(`custom_${kind}_create`, {
        recordId,
        legalEntityId: company,
        values: {
          [field('name')]: 'Document',
          [field('currency')]: 'CAD',
          [field('document_date')]: '2020-05-03',
          ...(kind === 'receipt' && { [field('amount')]: lines[0]![0] }),
        },
        relations: { [`${ns}relation.custom_${kind}_account`]: party },
      }),
    );
    const ids: { recordId: string; revision: number }[] = [];
    if (kind === 'fee_note')
      for (const [amount, chosen, stock] of lines) {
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
  return {
    runtime,
    world,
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
                    /openItemPost\.(missingDisposition|legMissing)/u,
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
                await pool.query(
                  "UPDATE platform.ledger_companies SET closed_through='2099-12-31' WHERE tenant_id=$1 AND company_id=$2",
                  [b.scope[0], COMPANY],
                );
                try {
                  assert.match(
                    await b.resultOf(crossed.issueApply('3', charge.recordId)),
                    /ledger\.closedBooks.*2099-12-31/u,
                  );
                } finally {
                  await pool.query(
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
            if (direction === 'payable')
              await t.test(
                'payable: a stock line in an enrolled company refuses every expense counter by name',
                async () => {
                  const stocked = async (
                    company: string = COMPANY,
                    counter = role('expense'),
                    stock = true,
                  ) =>
                    b.draft(
                      'fee_note',
                      [
                        ['7', counter, stock],
                        ['1', role('other_expense'), false],
                      ],
                      company,
                    );
                  const before = await stocked();
                  await b.ok(before.issue('8'));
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
                  for (const counter of [
                    role('expense'),
                    role('other_expense'),
                  ]) {
                    const bill = await stocked(COMPANY, counter);
                    assert.match(
                      await b.resultOf(bill.issue('8')),
                      new RegExp(
                        `openItemPost\\.stockLineExpense: ${counter.replace('.', '\\.')}`,
                        'u',
                      ),
                      'a stock line posted to expense in an enrolled company',
                    );
                    await assert.rejects(
                      bill.digest(),
                      /openItemPost\.stockLineExpense/u,
                    );
                    assert.equal(await b.entries(bill.recordId), 0);
                  }
                  const plain = await b.draft('fee_note', [
                    ['7', role('expense'), false],
                  ]);
                  await b.ok(plain.issue('7'));
                  const elsewhere = await stocked(b.second);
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

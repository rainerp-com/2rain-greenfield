// postgres-suite: postgres-225 (estimate 70 s)
/**
 * POSTING-RULES-2 on PostgreSQL (batch-246 integration review H1 and H2):
 * an owner's posting rules beside a linked step, a bank deposit and a fixed
 * asset in one company, every balance asserted.
 *
 * The record types, lifecycles, rules and the linked step are Customize
 * patches (test/helpers/posting-rule-fixture.ts) installed at boot. Every
 * step and edit goes through the real gateway and the generic press, which
 * calls `platform.posting_rule_step` (0210) in the write's transaction; the
 * deposit is the bookkeeping page's operation through the gateway; the asset
 * registration is the register's own function (0206). Books, accounts and
 * designations are rows written here.
 *
 * Proves, each red without migration 0211:
 * - a deposited cash sale's Cancel (its rule's reverse step) is refused while
 *   the deposit is live, and nothing is reversed (review H2 scenario A);
 * - a cash sale posted and cancelled offers neither its post nor its mirror as
 *   an undeposited receipt, and a deposit naming its post line is refused
 *   (scenario B), while a standing cash sale is still offered;
 * - an asset purchase whose cost is a registered asset's cost line cannot be
 *   cancelled, and a purchase posted and cancelled cannot be registered
 *   (scenario C);
 * - beside them, a linked step on a ruled type's unruled move (Return) runs
 *   and posts nothing, and the forfeit rule posts once (review H1);
 * - a Job ticket whose ENDED rule reads a stored total of its lines takes
 *   its post step, posts nothing and is not held: a line edit rewrites the
 *   total (BATCH-249C, the M-3 ruling: an ended rule holds only a record it
 *   really posted, proved in posting-rule-customize-form).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { installableOpenItems } from '../helpers/open-item-fixture.js';
import {
  ASSET_BUY,
  ASSET_SALE,
  endedTotalPatches,
  endedTotalRule,
  forfeitMember,
  handoffPatches,
  handoffStep,
  mirrorGuardPatches,
  postingRuleCustomized,
} from '../helpers/posting-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const role = (name: string) => `northstar.ledger:role.${name}`;
const field = (local: string) => `${ns}field.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('POSTING-RULES-2: posting rules beside a linked step, a bank deposit and a fixed asset keep every balance', async () => {
  const name = 'posting-rule-mirror';
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const { authored, bindings } = postingRuleCustomized([
        forfeitMember,
        ...handoffPatches,
        handoffStep('return'),
        ...mirrorGuardPatches,
        ...endedTotalPatches,
        ...endedTotalRule(),
      ]);
      const runtime = await createComposedApplicationRuntime({
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        compiledApplication: installableOpenItems(authored, bindings),
        databaseUrl,
        tenantSlug: name,
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        await proof(
          pool,
          runtime,
          worldOver(runtime, String(connection.database), databaseUrl, name),
          name,
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});

async function proof(
  pool: Pool,
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  world: ReturnType<typeof worldOver>,
  tenantSlug: string,
): Promise<void> {
  const { tenant, environment, release, fence } = (
    await pool.query<{
      tenant: string;
      environment: string;
      release: string;
      fence: string;
    }>(
      'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release,p.fence::text AS fence FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
      [tenantSlug],
    )
  ).rows[0]!;
  const scope = [tenant, environment] as const;
  /** A statement in one READ COMMITTED transaction under the trusted scope. */
  const trusted = async <T>(
    sql: string,
    params: readonly unknown[],
    principal: string | null = null,
  ): Promise<T[]> => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',coalesce($3,''),true)",
        [...scope, principal],
      );
      const rows = (await db.query(sql, [...params])).rows as T[];
      await db.query('COMMIT');
      return rows;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  const refusal = (pending: Promise<unknown>) =>
    pending.then(
      () => 'admitted',
      (error: unknown) => String((error as Error).message),
    );
  const outcome = (pending: ReturnType<typeof world.invoke>) =>
    pending.then(
      (result) =>
        result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
      (error: unknown) =>
        [error, (error as { cause?: unknown }).cause]
          .filter(Boolean)
          .map((e) => String((e as Error).message ?? e))
          .join(' <- '),
    );

  // Books, accounts (code, role) and the rule roles' designations.
  const accounts = new Map<string, string>();
  await trusted('SELECT north_star_internal.ledger_provision_company($1)', [
    COMPANY,
  ]);
  await trusted('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
    COMPANY,
    '2026-01-01',
  ]);
  const designated = [
    'undeposited_funds',
    'revenue',
    'fixed_asset',
    'accrued_liability',
    'other_current_liability',
    'other_income',
  ];
  for (const [code, kind] of [
    ['1000', 'cash'],
    ['1050', 'undeposited_funds'],
    ['1500', 'fixed_asset'],
    ['1590', 'accumulated_depreciation'],
    ['2100', 'accrued_liability'],
    ['2300', 'other_current_liability'],
    ['4000', 'revenue'],
    ['4900', 'other_income'],
    ['6100', 'expense'],
    ['6900', 'other_expense'],
  ] as const) {
    const id = randomUUID();
    accounts.set(code, id);
    await trusted(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [COMPANY, id, code, role(kind), `Account ${code}`],
    );
    if (designated.includes(kind))
      await pool.query(
        'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
        [...scope, COMPANY, role(kind), id],
      );
  }
  /** A principal whose published role holds exactly these grants. */
  const principalWith = async (
    grants: readonly (readonly [string, string])[],
  ) => {
    const roleId = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, roleId, `rules_${roleId.slice(0, 8)}`],
    );
    for (const [permission, resource] of grants)
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
        [...scope, roleId, permission, resource],
      );
    const principal = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
      [...scope, principal, roleId],
    );
    return principal;
  };
  const depositor = await principalWith([
    [
      'northstar.ledger:permission.bank_deposit',
      'northstar.ledger:capability.bank',
    ],
  ]);
  const registrar = await principalWith([
    [
      'northstar.ledger:permission.assets_configure',
      'northstar.ledger:capability.fixed_assets',
    ],
  ]);

  // Records, steps and what the journal holds for each.
  const revisions = new Map<string, number>();
  const created = async (
    type: string,
    values: Record<string, string>,
    relations: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    const made = await outcome(
      world.invoke(`custom_${type}_create`, {
        recordId,
        legalEntityId: COMPANY,
        values: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
        ),
        relations,
      }),
    );
    assert.equal(made, 'succeeded', `${type} not created: ${made}`);
    revisions.set(recordId, 1);
    return recordId;
  };
  const stepOf = async (type: string, action: string, recordId: string) => {
    const result = await outcome(
      world.invoke(`custom_${type}_action_${action}`, {
        recordId,
        expectedRevision: revisions.get(recordId)!,
      }),
    );
    if (result === 'succeeded')
      revisions.set(recordId, revisions.get(recordId)! + 1);
    return result;
  };
  /**
   * POSTING-RULES-3 (review M-1): presses a step on the record's own page,
   * as the person does, and returns the page the press answers with.
   */
  const pressOnPage = async (type: string, label: string, recordId: string) => {
    const pageUrl =
      '/?' +
      new URLSearchParams({
        surface: `${ns}surface.custom_${type}_detail`,
        record: recordId,
        [`${ns}parameter.custom_${type}_get_legal_entity_scope`]: COMPANY,
      }).toString();
    const gateways = {
      queryGateway: runtime.queryGateway,
      operationGateway: runtime.operationGateway,
      operationMediation: runtime.operationMediation,
    };
    const page = await runtime.entry.run(MANAGER, (view) =>
      renderSurfaceRuntimeWithData(view, pageUrl, gateways),
    );
    assert.equal(page.statusCode, 200, page.html);
    const hidden = (html: string) =>
      Object.fromEntries(
        Array.from(
          html.matchAll(
            /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
          ),
          (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
        ),
      ) as Record<string, string>;
    const form = Array.from(
      page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
      (m) => m[1]!,
    ).find((candidate) =>
      new RegExp(`>\\s*${label}\\s*</button>`, 'u').test(candidate),
    );
    assert.ok(form, `the ${type} page offers ${label}`);
    const fields = hidden(form);
    const button = new RegExp(
      `<button[^>]*\\bname="([^"]+)"[^>]*\\bvalue="([^"]*)"[^>]*>\\s*${label}\\s*</button>`,
      'u',
    ).exec(form);
    if (button) fields[button[1]!] = button[2]!;
    const press = (input: Record<string, string>) =>
      runtime.entry.run(MANAGER, (view) =>
        submitSurfaceRuntimeIntent(view, pageUrl, input, gateways),
      );
    let answered = await press(fields);
    // A move a person confirms: confirm, as the page asks.
    if (answered.statusCode === 200)
      answered = await press(hidden(answered.html));
    return answered;
  };
  /** The plain sentence a refused press shows, or the page when there is none. */
  const pageSentence = (page: { statusCode: number; html: string }) =>
    page.statusCode === 422
      ? (/<main role="alert" data-plain-refusal>[\s\S]*?<p>([\s\S]*?)<\/p>/u.exec(
          page.html,
        )?.[1] ?? page.html)
      : `${page.statusCode} ${page.html}`;
  const stateOf = async (type: string, recordId: string) =>
    String(
      (await world.read(`custom_${type}`, recordId)).values[
        `${ns}derived_state_field.machine.custom_${type}`
      ] ?? '',
    );
  const entriesOf = async (record: string) =>
    (
      await pool.query<{
        entryId: string;
        number: string;
        reason: string;
        ordinal: string;
        lines: [string, string, string][];
      }>(
        `SELECT x.entry_id AS "entryId", x.entry_number::text AS number, x.reason_code AS reason,
                x.source_line_set_version::text AS ordinal,
                (SELECT json_agg(json_build_array(a.account_code, l.side, l.amount::text) ORDER BY l.line_number)
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                  WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)) AS lines
           FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
          ORDER BY x.entry_number`,
        [...scope, record],
      )
    ).rows;
  const companyRevision = async () =>
    (
      await runtime.entry.run(MANAGER, (view) =>
        runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${ns}query.legal_entity_get`,
          arguments: { recordId: COMPANY },
        }),
      )
    ).records[0]!.revision;
  /** The bookkeeping page's deposit, through the gateway. */
  const deposit = async (entryNumbers: readonly string[], total: string) =>
    outcome(
      world.invoke('bookkeeping_bank_deposit', {
        recordId: COMPANY,
        expectedRevision: await companyRevision(),
        arguments: {
          date: '2026-12-16',
          bankAccountId: '1000',
          receipts: entryNumbers.join(', '),
          expectedTotal: total,
        },
      }),
    );
  const candidates = async () =>
    (
      await trusted<{ c: { entryId: string; lineNumber: number }[] }>(
        'SELECT platform.bank_deposit_candidates($1,$2,$3) AS c',
        [COMPANY, release, fence],
        depositor,
      )
    )[0]!.c.map((c) => `${c.entryId}:${c.lineNumber}`);
  const register = (source: string, record: string, entityId = ASSET_BUY) =>
    refusal(
      trusted(
        'SELECT platform.fixed_asset_register($1,$2,$3) AS r',
        [
          COMPANY,
          randomUUID(),
          JSON.stringify({
            entityId,
            recordId: record,
            sourceEntryId: source,
            sourceLineNumber: 1,
            residual: '0',
            inService: '2026-12-15',
            lifeMonths: 36,
            method: 'straightLine',
            accumulatedAccountId: accounts.get('1590'),
            expenseAccountId: accounts.get('6100'),
            disposalAccountId: accounts.get('6900'),
          }),
        ],
        registrar,
      ),
    );

  // H1 beside: the forfeit rule posts once; a linked step on Return (a move
  // that never touches the posted state) runs and posts nothing.
  const client = randomUUID();
  assert.equal(
    await outcome(
      world.invoke('custom_client_create', {
        recordId: client,
        values: { [field('client_name')]: 'A client' },
        relations: {},
      }),
    ),
    'succeeded',
  );
  const depositRecord = (kept: string) =>
    created(
      'deposit',
      {
        name: 'Deposit',
        currency: 'CAD',
        received_on: '2026-12-10',
        amount: '400',
        kept,
      },
      { [`${ns}relation.custom_deposit_client`]: client },
    );
  const forfeited = await depositRecord('150');
  assert.equal(await stepOf('deposit', 'forfeit', forfeited), 'succeeded');
  const returned = await depositRecord('90');
  const handoff = await created(
    'handoff',
    { name: 'Handoff' },
    { [`${ns}relation.custom_handoff_deposit`]: returned },
  );
  // A move with a linked step is confirmed from its review on the page only.
  const completeOp = `${ns}operation.custom_handoff_action_complete`;
  const completed = await outcome(
    runtime.entry.run(MANAGER, async (view) => {
      const prepared = await runtime.operationGateway.prepareMoveReview(
        view,
        runtime.operationMediation.issueInvocation(view, 'UI'),
        completeOp,
        handoff,
        COMPANY,
      );
      assert.ok(prepared.grant, 'the linked move review gave no grant');
      return runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: completeOp,
          input: prepared.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: prepared.grant ?? null,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      );
    }),
  );
  assert.equal(
    completed,
    'succeeded',
    `the handoff was not completed: ${completed}`,
  );
  assert.match(
    await stateOf('deposit', returned),
    /returned/u,
    'the linked step did not move the deposit to Returned',
  );
  assert.deepEqual(
    (await entriesOf(returned)).length + (await entriesOf(handoff)).length,
    0,
    'a linked step on an unruled move posted',
  );
  assert.deepEqual(
    (await entriesOf(forfeited)).map((e) => [e.reason, e.lines]),
    [
      [
        'postingRule.post',
        [
          ['2300', 'D', '15000'],
          ['4900', 'C', '15000'],
        ],
      ],
    ],
  );

  // Scenario A: a deposited cash sale cannot be cancelled.
  const sale = (amount: string) =>
    created('cash_sale', {
      name: 'Sale',
      currency: 'CAD',
      sold_on: '2026-12-12',
      amount,
    });
  const deposited = await sale('500');
  assert.equal(await stepOf('cash_sale', 'post', deposited), 'succeeded');
  const [depositedPost] = await entriesOf(deposited);
  assert.deepEqual(depositedPost!.lines, [
    ['1050', 'D', '50000'],
    ['4000', 'C', '50000'],
  ]);
  const made = await deposit([depositedPost!.number], '500.00');
  assert.equal(made, 'succeeded', `the cash sale was not deposited: ${made}`);
  const refusedCancel = await stepOf('cash_sale', 'cancel', deposited);
  assert.match(
    refusedCancel,
    /This record's money is in a bank deposit\. Void the deposit first, then take this step\./u,
    `a deposited cash sale was cancelled (H2 scenario A): ${refusedCancel}`,
  );
  // Review M-1: the person pressing Cancel on the page reads that sentence.
  assert.equal(
    pageSentence(await pressOnPage('cash_sale', 'Cancel', deposited)),
    'This record&#39;s money is in a bank deposit. Void the deposit first, then take this step.',
    'the page did not say why a deposited cash sale cannot be cancelled',
  );
  assert.equal(
    (await entriesOf(deposited)).length,
    1,
    'the refused cancel left a mirror',
  );
  assert.match(await stateOf('cash_sale', deposited), /posted/u);

  // Scenario B: a cash sale posted and cancelled is not an undeposited
  // receipt; a standing one still is.
  const cancelled = await sale('200');
  assert.equal(await stepOf('cash_sale', 'post', cancelled), 'succeeded');
  assert.equal(await stepOf('cash_sale', 'cancel', cancelled), 'succeeded');
  const [cancelledPost, cancelledMirror] = await entriesOf(cancelled);
  assert.deepEqual(
    [cancelledPost!.reason, cancelledMirror!.reason, cancelledMirror!.lines],
    [
      'postingRule.post',
      'postingRule.reverse',
      [
        ['1050', 'C', '20000'],
        ['4000', 'D', '20000'],
      ],
    ],
  );
  const standing = await sale('300');
  assert.equal(await stepOf('cash_sale', 'post', standing), 'succeeded');
  const [standingPost] = await entriesOf(standing);
  const offered = await candidates();
  assert.ok(
    offered.includes(`${standingPost!.entryId}:1`),
    `a standing cash sale is not offered: ${offered.join(' ')}`,
  );
  assert.ok(
    !offered.some(
      (c) =>
        c.startsWith(cancelledPost!.entryId) ||
        c.startsWith(cancelledMirror!.entryId),
    ),
    `a reversed cash sale is offered as a receipt (H2 scenario B): ${offered.join(' ')}`,
  );
  const reversedDeposit = await deposit([cancelledPost!.number], '200.00');
  assert.match(
    reversedDeposit,
    /bank\.notUndepositedReceipt/u,
    `a reversed cash sale was deposited (H2 scenario B): ${reversedDeposit}`,
  );

  // Scenario C: a capitalized purchase cannot be cancelled; a cancelled one
  // cannot be registered.
  const purchase = (cost: string) =>
    created('asset_purchase', {
      name: 'Purchase',
      currency: 'CAD',
      bought_on: '2026-12-11',
      cost,
    });
  const capitalized = await purchase('1200');
  assert.equal(
    await stepOf('asset_purchase', 'approve', capitalized),
    'succeeded',
  );
  const [capitalizedPost] = await entriesOf(capitalized);
  assert.equal(
    await register(capitalizedPost!.entryId, capitalized),
    'admitted',
  );
  const inService =
    'The cost booked here is registered as a fixed asset in service. Withdraw that asset first (reverse its posted depreciation before that), or leave this as it is: what you owe the supplier is lowered with a supplier credit, not on the Fixed asset account, and your bookkeeper corrects the rest with a journal entry.';
  const refusedMirror = await stepOf('asset_purchase', 'cancel', capitalized);
  assert.ok(
    refusedMirror.includes(inService),
    `a capitalized purchase was cancelled (H2 scenario C): ${refusedMirror}`,
  );
  assert.equal(
    pageSentence(await pressOnPage('asset_purchase', 'Cancel', capitalized)),
    inService,
    'the page did not say why a capitalized purchase cannot be cancelled',
  );
  assert.equal((await entriesOf(capitalized)).length, 1);
  const withdrawn = await purchase('800');
  assert.equal(
    await stepOf('asset_purchase', 'approve', withdrawn),
    'succeeded',
  );
  assert.equal(
    await stepOf('asset_purchase', 'cancel', withdrawn),
    'succeeded',
  );
  const [withdrawnPost, withdrawnMirror] = await entriesOf(withdrawn);
  assert.match(
    await register(withdrawnPost!.entryId, withdrawn),
    /fixedAsset\.costLineRefused/u,
    'a reversed purchase was registered as an asset (H2 scenario C)',
  );
  assert.match(
    await register(withdrawnMirror!.entryId, withdrawn),
    /fixedAsset\.costLineRefused/u,
    'a rule mirror was registered as an asset',
  );
  // Review L-2 (BATCH-249C): a rule that CREDITS a fixed asset; its mirror's
  // first line DEBITS it, and only the rule-mirror clause says it never stands.
  const sold = await created('asset_sale', {
    name: 'Sale',
    currency: 'CAD',
    sold_on: '2026-12-11',
    cost: '300',
  });
  assert.equal(await stepOf('asset_sale', 'approve', sold), 'succeeded');
  assert.equal(await stepOf('asset_sale', 'cancel', sold), 'succeeded');
  const [salePost, saleMirror] = await entriesOf(sold);
  assert.deepEqual(salePost!.lines[0], ['1500', 'C', '30000']);
  assert.deepEqual(saleMirror!.lines[0], ['1500', 'D', '30000']);
  assert.match(
    await register(saleMirror!.entryId, sold, ASSET_SALE),
    /fixedAsset\.costLineRefused/u,
    'a rule mirror that debits a fixed asset was registered (review L-2)',
  );

  // M1 (narrowed by BATCH-249C): an ended rule holds only what it really posted.
  const ticket = await created('job_ticket', {
    name: 'Ticket',
    currency: 'CAD',
    ticket_date: '2026-12-12',
  });
  const ticketLines: string[] = [];
  for (const [index, amount] of ['10', '20'].entries()) {
    const line = randomUUID();
    ticketLines.push(line);
    assert.equal(
      await outcome(
        world.invoke('custom_job_ticket_lines_create', {
          recordId: line,
          legalEntityId: COMPANY,
          values: {
            [field('job_ticket_lines_line_number')]: String(index + 1),
            [field('job_ticket_lines_amount')]: amount,
          },
          relations: {
            [`${ns}relation.custom_job_ticket_lines_parent`]: ticket,
          },
        }),
      ),
      'succeeded',
    );
  }
  const ticketRow = () => world.read('custom_job_ticket', ticket);
  const total = async () =>
    String((await ticketRow()).values[field('job_ticket_total')]);
  assert.equal(await total(), '30.00');
  revisions.set(ticket, (await ticketRow()).revision);
  assert.equal(await stepOf('job_ticket', 'post', ticket), 'succeeded');
  assert.equal(
    (await entriesOf(ticket)).length,
    0,
    'an ended rule posted on its post step',
  );
  const lineRevisions = new Map<string, number>();
  const adjust = async (amount: string) => {
    const line = ticketLines[0]!;
    const result = await outcome(
      world.invoke('custom_job_ticket_lines_action_adjust', {
        recordId: line,
        expectedRevision:
          lineRevisions.get(line) ??
          (await world.read('custom_job_ticket_lines', line)).revision,
        arguments: { [field('job_ticket_lines_amount')]: amount },
      }),
    );
    return result;
  };
  // BATCH-249C (POSTING-RULES-3 M-3 ruling): the ticket took the step after
  // its rule ended and posted nothing, so nothing holds it: the line move
  // goes through and the stored total follows. (A record that really posted
  // under a rule ended later stays held: posting-rule-customize-form.)
  const freeAdjust = await adjust('15');
  assert.equal(
    freeAdjust,
    'succeeded',
    `a ticket that took its step after its rule ended stayed held: ${freeAdjust}`,
  );
  assert.equal(await total(), '35.00');
  // Its reverse step has nothing to reverse.
  revisions.set(ticket, (await ticketRow()).revision);
  assert.equal(await stepOf('job_ticket', 'undo', ticket), 'succeeded');
  assert.equal((await entriesOf(ticket)).length, 0);

  // Every balance of the company, from the lines and from the projection.
  const balances = Object.fromEntries(
    (
      await pool.query<{ code: string; net: string }>(
        `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
           FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1 ORDER BY 1`,
        [...scope, COMPANY],
      )
    ).rows.map((r) => [r.code, r.net]),
  );
  assert.deepEqual(balances, {
    '1000': '50000', // the deposit
    '1050': '30000', // 500 - 500 deposited + 200 - 200 + 300
    '1500': '120000', // 1200 + 800 - 800
    '2100': '-120000',
    '2300': '15000',
    '4000': '-80000', // -500 - 200 + 200 - 300
    '4900': '-15000',
  });
  const projected = (
    await pool.query<{ mismatched: string }>(
      `SELECT count(*)::text AS mismatched FROM (
         SELECT b.account_id, sum(b.debit_total - b.credit_total) AS net FROM platform.ledger_balances b
          WHERE (b.tenant_id,b.environment_id,b.company_id)=($1,$2,$3) GROUP BY 1) p
       FULL JOIN (SELECT l.account_id, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
          FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1) s
         USING (account_id) WHERE p.net IS DISTINCT FROM s.net`,
      [...scope, COMPANY],
    )
  ).rows[0]!.mismatched;
  assert.equal(projected, '0', 'the balance projection differs from the lines');
}

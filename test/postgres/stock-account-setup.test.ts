// postgres-suite: postgres-375 (estimate 318 s)
/**
 * STOCK-ACCOUNT-SETUP-1. The holder of the ledger's own `stock_setup`
 * permission picks a released stock action by name and the stock accounts by
 * code on the company's "Set up stock accounting" task; the review step shows
 * each account and the confirmation binds those exact accounts (id, code and
 * name). No database operator. books_configure alone is not enough, an AI
 * employee is refused, the choice is permanent, re-coding an account after
 * the review is refused. An enabled action stays enabled when an unrelated
 * design goes live and asks again when its own meaning changes
 * (STOCK-BOOKS-CARRY-2).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool, PoolClient } from 'pg';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationRequestEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { authorisedStockBooksSource } from '../../packages/postgres-provider/src/published-stock-books-choices.js';
import {
  confirmedAccountToken,
  prepareStockSetup,
  namedStockActions,
  type ReviewedSlot,
} from '../../packages/postgres-provider/src/stock-setup-review.js';
import { STOCK_ACTION_NOT_ENABLED_SENTENCE } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { COMPANY } from '../agent/agent-world.js';
import { activateMapFixtureChange } from '../helpers/planner-map-fixture.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import {
  SECOND_PRICE,
  stockIssueApplication,
} from '../helpers/document-stock-fixture.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { companyRevision } from '../helpers/staff-books-start.js';
import {
  grantStockSetupForTest,
  nameStockSetupForDemoManager,
  storedStockSetup,
  STOCK_SETUP_GRANT,
} from '../helpers/stock-setup-fixture.js';

const STOCK_SETUP = 'northstar.app:operation.bookkeeping_stock_setup';
type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];

const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };

/** The signed-in company task's confirmed request and its outcome text. */
function stockSetupCommands(w: World, actor = w.manager) {
  const realm = { tenantId: w.scope.t, environmentId: w.scope.e };
  const prepare = async (
    args: Record<string, string>,
    company: string = COMPANY,
  ) => {
    const input = {
      recordId: company,
      expectedRevision: await companyRevision(w.pool, realm, COMPANY),
      arguments: args,
    };
    return w.runtime.entry.run(actor, (view) =>
      Promise.resolve<SemanticOperationRequestEnvelope>({
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: STOCK_SETUP,
        input,
        idempotencyKey: randomUUID(),
        confirmationGrant: w.runtime.operationMediation.issueConfirmationGrant(
          view,
          STOCK_SETUP,
          input,
        ),
      }),
    );
  };
  // The same signed-in actor prepares and sends (review BLOCKING 2).
  const send = (command: SemanticOperationRequestEnvelope) =>
    w.runtime.entry
      .run(actor, (view) =>
        w.runtime.operationGateway.invoke(
          view,
          command,
          w.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      )
      .then(
        (result) => ({
          text:
            result.outcome === 'succeeded'
              ? 'succeeded'
              : `${result.outcome} ${String(result.unsupportedReason)}`,
          trust: result.trust,
        }),
        (error: unknown) => ({
          text: `${String((error as Error).message)} ${String((error as { code?: unknown }).code)}`,
          trust: undefined,
        }),
      );
  const run = async (args: Record<string, string>, company?: string) =>
    send(await prepare(args, company));
  return { realm, prepare, send, run };
}

/** Revoke every grant of `permission` on the principal's live roles. */
async function revokeHeld(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  principal: string,
  permission: string,
) {
  await pool.query(
    `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
      WHERE (g.tenant_id, g.environment_id, g.permission_id) = ($1,$2,$3) AND g.revoked_at IS NULL
        AND g.role_id IN (SELECT m.role_id FROM platform.current_policy_memberships m
          WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1,$2,$4) AND m.revoked_at IS NULL)`,
    [realm.tenantId, realm.environmentId, permission, principal],
  );
}

async function holds(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  principal: string,
  permission: string,
) {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM platform.current_policy_memberships m
       JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id, g.permission_id) = ($1,$2,$3,$4)
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
    [realm.tenantId, realm.environmentId, principal, permission],
  );
  return rows[0]!.n > 0;
}

/** A priced receipt draft of `quantity` at `unitCost` CAD, marked ready. */
async function pricedReceipt(
  w: World,
  quantity: string,
  unitCost = '4',
  /** What the second price says, where the receipt declares one. */
  otherCost = w.f.storage.entities.some((e) =>
    e.columns.some((c) => c.canonicalFieldId === SECOND_PRICE),
  )
    ? '9'
    : undefined,
) {
  const { f, world, ns, field, item, location } = w;
  const id = randomUUID();
  const line = randomUUID();
  const now = new Date().toISOString();
  const created = await world.invoke(f.name + '_create', {
    recordId: id,
    legalEntityId: COMPANY,
    relations: {},
    values: {
      [field(f.name + '_kind')]: ns + 'option.' + f.name + '_kind_manual',
      [field(f.name + '_currency')]: 'CAD',
      [field(f.name + '_date')]: now.slice(0, 10),
      [f.block.roles.effectiveAt]: now,
    },
  });
  assert.equal(created.outcome, 'succeeded');
  const added = await world.invoke(f.name + '_line_create', {
    recordId: line,
    legalEntityId: COMPANY,
    values: {
      [field(f.name + '_line_number')]: '1',
      [field(f.name + '_line_side')]:
        ns + 'option.' + f.name + '_line_side_debit',
      [f.block.roles.quantity]: quantity,
      [f.block.roles.unit]: 'EA',
      ...(f.block.roles.unitCost && { [f.block.roles.unitCost]: unitCost }),
      ...(otherCost && { [SECOND_PRICE]: otherCost }),
    },
    relations: {
      [f.block.lines.relation]: id,
      [f.block.roles.item]: item,
      [f.block.roles.location]: location,
      [f.block.roles.costObject]: id,
    },
  });
  assert.equal(added.outcome, 'succeeded');
  const ready = await world.invoke(f.name + '_ready', {
    recordId: id,
    expectedRevision: 1,
  });
  assert.equal(ready.outcome, 'succeeded');
  return { id, line };
}

async function activePointer(pool: Pool) {
  return (
    await pool.query<{ release: string; fence: string }>(
      'SELECT release_id::text AS release, fence::text AS fence FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!;
}

/**
 * Writes the approval grant the issuer would attest for `args` on COMPANY,
 * as the owner connection, and returns the apply's eight parameters.
 */
async function attestDirect(
  w: World,
  principal: string,
  args: Record<string, string>,
  human: string = principal,
) {
  if (!principal) throw new Error('no principal');
  const { pool } = w;
  const pointer = await activePointer(pool);
  const policy = (
    await pool.query<{ version: string }>(
      `SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
         FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS version`,
      [w.scope.t, w.scope.e],
    )
  ).rows[0]!.version;
  const input = {
    recordId: COMPANY,
    expectedRevision: await companyRevision(
      pool,
      { tenantId: w.scope.t, environmentId: w.scope.e },
      COMPANY,
    ),
    arguments: args,
  };
  const grant = randomUUID();
  const key = randomUUID();
  await pool.query(
    `INSERT INTO platform.ledger_approval_grants (tenant_id, environment_id, grant_id, capability_id,
       principal_id, human_id, release_id, fence, operation_id, request_key, input, channel)
     VALUES ($1,$2,$3,'northstar.ledger:capability.ledger_stock_setup',$4,$10,$5,$6,$7,$8,$9,'UI')`,
    [
      w.scope.t,
      w.scope.e,
      grant,
      principal,
      pointer.release,
      pointer.fence,
      STOCK_SETUP,
      key,
      JSON.stringify(input),
      human,
    ],
  );
  return [
    grant,
    pointer.release,
    pointer.fence,
    STOCK_SETUP,
    key,
    'UI',
    policy,
    JSON.stringify(input),
  ];
}

/** `work` as the runtime role for `principal`, always rolled back. */
async function asRuntimeValue<T>(
  w: World,
  principal: string,
  work: (client: PoolClient) => Promise<T>,
  issuance?: string,
): Promise<{ value: T } | { refused: string }> {
  const client = await w.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE north_star_runtime');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
      [w.scope.t, w.scope.e, principal],
    );
    if (issuance)
      await client.query(
        "SELECT set_config('north_star.ai_issuance_id',$1,true)",
        [issuance],
      );
    return { value: await work(client) };
  } catch (error) {
    return { refused: String((error as Error).message) };
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}

/** The ledger's own gate, called as the runtime role: admitted or refusal. */
async function asRuntime(
  w: World,
  principal: string,
  work: (client: PoolClient) => Promise<unknown>,
  issuance?: string,
) {
  const result = await asRuntimeValue(w, principal, work, issuance);
  return 'refused' in result ? result.refused : 'admitted';
}

/**
 * The task's review step, as `principal` (the code the composed gateway
 * runs): the plain action name and typed codes resolved, reviewed, and
 * returned as the arguments the confirmation binds, or the refusal text.
 */
async function reviewStep(
  w: World,
  principal: string,
  typed: { action: string; inventory: string; clearing: string; cost?: string },
): Promise<
  | { readonly refused: string }
  | {
      readonly shown: readonly ReviewedSlot[];
      readonly args: Record<string, string>;
    }
> {
  const pointer = await activePointer(w.pool);
  const result = await asRuntimeValue(w, principal, async (client) => {
    const source = authorisedStockBooksSource(
      client,
      Number(pointer.fence),
      COMPANY.toLowerCase(),
      pointer.release.toLowerCase(),
    );
    return prepareStockSetup(client, source, {
      companyId: COMPANY.toLowerCase(),
      releaseId: pointer.release.toLowerCase(),
      action: typed.action,
      codes: {
        inventoryAsset: typed.inventory,
        receiptClearing: typed.clearing,
        costOfSales: typed.cost ?? '',
      },
    });
  });
  if ('refused' in result) return { refused: result.refused };
  const prepared = result.value;
  if (prepared.kind === 'refused') return { refused: prepared.message };
  const token = (slot: string) => {
    const reviewed = prepared.slots.find((s) => s.slot === slot);
    return reviewed?.account && reviewed.state !== 'unused'
      ? confirmedAccountToken(reviewed.account)
      : '';
  };
  return {
    shown: prepared.slots,
    args: {
      operationId: prepared.action.operationId,
      inventoryAccount: token('inventoryAsset'),
      clearingAccount: token('receiptClearing'),
      costOfSalesAccount: token('costOfSales'),
      permanent: 'yes',
    },
  };
}

/** A confirmed token built from the stored account with `code`. */
async function tokenFor(w: World, code: string) {
  const { rows } = await w.pool.query<{ id: string; label: string }>(
    `SELECT account_id::text AS id, label FROM platform.ledger_accounts
      WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
    [w.scope.t, w.scope.e, COMPANY, code],
  );
  assert.equal(rows.length, 1, 'no account ' + code);
  return confirmedAccountToken({
    accountId: rows[0]!.id,
    code,
    name: rows[0]!.label,
  });
}

/** `work` as the owner connection in the trusted scope, committed. */
async function asOwner(
  w: World,
  work: (client: PoolClient) => Promise<unknown>,
) {
  const client = await w.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      [w.scope.t, w.scope.e],
    );
    await work(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Re-codes (or adds) an account as a books_configure writer could. */
const putAccount = (
  w: World,
  id: string,
  code: string,
  role: string,
  label: string,
) =>
  asOwner(w, (client) =>
    client.query(
      'SELECT north_star_internal.ledger_put_account($1,$2::uuid,$3,$4,$5,true)',
      [COMPANY, id, code, 'northstar.ledger:role.' + role, label],
    ),
  );

async function accountOf(w: World, code: string) {
  const { rows } = await w.pool.query<{ id: string; label: string }>(
    `SELECT account_id::text AS id, label FROM platform.ledger_accounts
      WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
    [w.scope.t, w.scope.e, COMPANY, code],
  );
  assert.equal(rows.length, 1, 'no account ' + code);
  return rows[0]!;
}

/** The plain name the task offers for `operationId`. */
async function actionName(w: World, principal: string, operationId: string) {
  const pointer = await activePointer(w.pool);
  const result = await asRuntimeValue(w, principal, async (client) =>
    namedStockActions(
      authorisedStockBooksSource(
        client,
        Number(pointer.fence),
        COMPANY.toLowerCase(),
        pointer.release.toLowerCase(),
      ),
      pointer.release.toLowerCase(),
    ),
  );
  assert.ok('value' in result, 'the holder could not list the stock actions');
  const action = result.value.find((a) => a.operationId === operationId);
  assert.ok(action, operationId + ' is not offered by name');
  assert.notEqual(action.label, operationId, 'the action has no plain name');
  return action.label;
}

async function activeRelease(pool: Pool) {
  return (
    await pool.query<{ release: string }>(
      'SELECT release_id::text AS release FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!.release;
}

/**
 * Owner ruling 2026-12-18, through the real published-role path: a fresh
 * principal holding, for COMPANY, exactly the grants the published role
 * catalog derives for `selection` from the verified design
 * (`staff_selected_grants`, the function `staff_role_catalog` uses). For
 * "all" the catalog's own Admin row must carry the same grants.
 */
async function publishedRoleHolder(w: World, selection: 'all' | string[]) {
  const { pool } = w;
  const { rows } = await pool.query<{ grants: [string, string][] }>(
    `SELECT north_star_internal.staff_selected_grants(app.definition,$3::jsonb,false) AS grants
       FROM north_star_internal.staff_verified_app($1,$2) app`,
    [w.scope.t, w.scope.e, JSON.stringify(selection)],
  );
  assert.equal(rows.length, 1, 'no verified design to derive roles from');
  const grants = rows[0]!.grants;
  if (selection === 'all') {
    const admin = await pool.query<{ grants: [string, string][] }>(
      `SELECT grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key='admin'`,
      [w.scope.t, w.scope.e],
    );
    assert.equal(admin.rows.length, 1, 'the shipped design has no Admin role');
    assert.ok(
      grants.every(([permission]) =>
        admin.rows[0]!.grants.some(([held]) => held === permission),
      ),
      'the Admin catalog row differs from the "all" selection',
    );
  }
  const principal = randomUUID();
  const role = randomUUID();
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
    [w.scope.t, w.scope.e, role, 'test-published-' + role.slice(0, 8)],
  );
  for (const [permission, resource] of grants)
    await pool.query(
      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
      [w.scope.t, w.scope.e, role, permission, resource],
    );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
    [w.scope.t, w.scope.e, principal, role, COMPANY],
  );
  return { principal, permissions: grants.map(([permission]) => permission) };
}

const APPLY =
  'SELECT platform.ledger_apply_stock_setup($1,$2,$3,$4,$5,$6,$7,$8)';
const BOOKS_CONFIGURE = 'northstar.ledger:permission.books_configure';

test(
  'the stock setup permission holder chooses the stock accounts and enables the receipt without an operator',
  { timeout: 900_000 },
  async () =>
    withStockDocuments(
      false,
      async (w) => {
        const { pool, f } = w;
        const commands = stockSetupCommands(w);
        const { realm, run } = commands;
        const principal = await w.runtime.entry.run(w.manager, (view) =>
          Promise.resolve(view.principalId),
        );
        // Neither demo role holds stock setup implicitly (owner ruling).
        assert.ok(
          !(await holds(pool, realm, principal, STOCK_SETUP_GRANT[0])),
          'the demo manager received stock setup without naming it',
        );
        await nameStockSetupForDemoManager(pool, realm, principal);
        // The fixture starts the books and adds 1200 (inventory) and 2100
        // (clearing); it neither enrols nor enables.
        const books = await actualReceiptBooks(pool, w.scope, undefined, true);
        const nothing = await storedStockSetup(pool, realm, COMPANY);
        assert.deepEqual(nothing, { enrolment: null, cost: null, routes: [] });
        const receive = f.operation.operationId;
        // The task offers the action by its plain name, and the review step
        // shows each role's account by code, name and kind.
        const name = await actionName(w, principal, receive);
        const typed = { action: name, inventory: '1200', clearing: '2100' };
        const confirmed = await reviewStep(w, principal, typed);
        if (!('args' in confirmed)) assert.fail(JSON.stringify(confirmed));
        const inventory = await accountOf(w, '1200');
        const clearing = await accountOf(w, '2100');
        assert.deepEqual(
          confirmed.shown.map((s) => [s.slot, s.state, s.account, s.kind]),
          [
            [
              'inventoryAsset',
              'chosen',
              { accountId: inventory.id, code: '1200', name: inventory.label },
              'Inventory asset',
            ],
            [
              'receiptClearing',
              'chosen',
              { accountId: clearing.id, code: '2100', name: clearing.label },
              'Goods received not billed',
            ],
            ['costOfSales', 'unused', null, 'Cost of sales'],
          ],
        );
        const chosen = confirmed.args;

        // The real role path: the full demo role holds books_configure
        // through its bookkeeping permissions, but its role does not
        // include the stock setup permission, so it is refused.
        const buyer = await w.runtime.entry.run(BUYER, (view) =>
          Promise.resolve(view.principalId),
        );
        assert.ok(await holds(pool, realm, buyer, BOOKS_CONFIGURE));
        assert.ok(
          !(await holds(pool, realm, buyer, STOCK_SETUP_GRANT[0])) &&
            !(await holds(
              pool,
              realm,
              buyer,
              'northstar.app:permission.bookkeeping_stock_setup',
            )),
          'the full role received the stock setup permission without including it',
        );
        const buyerRun = await stockSetupCommands(w, BUYER).run(chosen);
        // The buyer both prepares and sends: the gateway refuses it for its
        // own missing app permission, by name.
        assert.match(
          buyerRun.text,
          /^current policy denied operation northstar\.app:operation\.bookkeeping_stock_setup .*SEMANTIC_OPERATION_POLICY_DENIED$/u,
          'a books_configure role without the stock setup permission was not refused by the gateway for it: ' +
            buyerRun.text,
        );
        const buyerDirect = await asRuntime(w, buyer, async (client) =>
          client.query(APPLY, await attestDirect(w, buyer, chosen)),
        );
        assert.match(
          buyerDirect,
          /ledger\.unavailable/u,
          'the stock setup wrapper admitted a books_configure-only holder (the full role): ' +
            buyerDirect,
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);

        // Owner ruling 2026-12-18: a published role with "all" (Admin) and
        // one listing every other bookkeeping permission hold neither stock
        // setup permission and are refused by the ledger; a published role
        // that names it is admitted (rolled back).
        const bookkeeping = (
          await pool.query<{ id: string }>(
            `SELECT permission->>'permissionId' AS id
               FROM north_star_internal.staff_verified_app($1,$2) app,
                    jsonb_array_elements(app.definition->'permissions') permission
              WHERE permission->>'permissionId' LIKE 'northstar.app:permission.bookkeeping_%'
                AND permission->>'lifecycle'='active'`,
            [w.scope.t, w.scope.e],
          )
        ).rows.map((r) => r.id);
        const APP_STOCK = 'northstar.app:permission.bookkeeping_stock_setup';
        assert.ok(bookkeeping.includes(APP_STOCK));
        for (const [selection, label] of [
          ['all', 'an all-permissions role'],
          [bookkeeping.filter((id) => id !== APP_STOCK), 'a bookkeeping role'],
        ] as const) {
          const holder = await publishedRoleHolder(w, selection);
          assert.ok(holder.permissions.includes(BOOKS_CONFIGURE));
          const refused = await asRuntime(w, holder.principal, async (client) =>
            client.query(
              APPLY,
              await attestDirect(w, holder.principal, chosen),
            ),
          );
          assert.match(
            refused,
            /ledger\.unavailable/u,
            label + ' set up stock accounting without naming it: ' + refused,
          );
        }
        const naming = await publishedRoleHolder(w, [APP_STOCK]);
        assert.equal(
          await asRuntime(w, naming.principal, async (client) =>
            client.query(
              APPLY,
              await attestDirect(w, naming.principal, chosen),
            ),
          ),
          'admitted',
          'a published role naming stock setup was refused',
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);

        // books_configure alone is not the stock setup permission.
        await revokeHeld(pool, realm, principal, STOCK_SETUP_GRANT[0]);
        assert.ok(
          await holds(pool, realm, principal, BOOKS_CONFIGURE),
          'the manager must still hold books_configure',
        );
        // The ledger's own gate, without the review read in front of it:
        // the apply and the authorised read, called as the runtime role.
        const direct = await asRuntime(w, principal, async (client) =>
          client.query(APPLY, await attestDirect(w, principal, chosen)),
        );
        assert.match(
          direct,
          /ledger\.unavailable/u,
          'the stock setup wrapper admitted a books_configure-only holder: ' +
            direct,
        );
        const pointer = await activePointer(pool);
        const read = await asRuntime(w, principal, (client) =>
          client.query('SELECT platform.ledger_stock_setup_read($1,$2,$3)', [
            pointer.release,
            pointer.fence,
            COMPANY,
          ]),
        );
        assert.match(
          read,
          /ledger\.unavailable/u,
          'the stock setup read admitted a books_configure-only holder: ' +
            read,
        );
        const unreviewed = await reviewStep(w, principal, typed);
        assert.ok(
          'refused' in unreviewed &&
            /ledger\.unavailable/u.test(unreviewed.refused),
          'the review step served a books_configure-only holder',
        );
        const configureOnly = await run(chosen);
        assert.match(
          configureOnly.text,
          /ledger\.unavailable/u,
          'a books_configure-only holder set up stock accounting: ' +
            configureOnly.text,
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);

        // A grant scoped to another company does not reach this one.
        const elsewhere = await grantStockSetupForTest(
          pool,
          realm,
          principal,
          randomUUID(),
        );
        const crossed = await run(chosen);
        assert.match(
          crossed.text,
          /ledger\.unavailable/u,
          'another company’s grant set up this company: ' + crossed.text,
        );
        await elsewhere.revoke();

        // A revoked membership is refused.
        const revoked = await grantStockSetupForTest(
          pool,
          realm,
          principal,
          COMPANY,
        );
        await revoked.revoke();
        const afterRevoke = await run(chosen);
        assert.match(
          afterRevoke.text,
          /ledger\.unavailable/u,
          'a revoked membership set up stock accounting: ' + afterRevoke.text,
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);

        await grantStockSetupForTest(pool, realm, principal, COMPANY);
        // An AI employee holding the same grant is refused outright: a
        // permanent choice is a person's.
        const ai = randomUUID();
        await pool.query(
          `INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by)
           VALUES ($1,$2,$3,'Stock helper',$4)`,
          [realm.tenantId, realm.environmentId, ai, principal],
        );
        await grantStockSetupForTest(pool, realm, ai, COMPANY);
        // The harm case: an AI employee with a live issuance in this company,
        // opened by the person who holds stock setup, confirming as that
        // person. ledger_may admits it (the person's grant and its own); only
        // the outright refusal keeps a permanent choice a person's.
        const issuance = (
          await pool.query<{ id: string }>(
            `INSERT INTO platform.ai_employee_issuances(tenant_id,environment_id,principal_id,human_id,company_id)
             VALUES ($1,$2,$3,$4,$5) RETURNING issuance_id::text AS id`,
            [realm.tenantId, realm.environmentId, ai, principal, COMPANY],
          )
        ).rows[0]!.id;
        const aiIssued = await asRuntime(
          w,
          ai,
          async (client) =>
            client.query(APPLY, await attestDirect(w, ai, chosen, principal)),
          issuance,
        );
        assert.match(
          aiIssued,
          /stockSetup\.personOnly/u,
          'an AI employee under a live issuance set up stock accounting: ' +
            aiIssued,
        );
        await pool.query(
          'UPDATE platform.ai_employee_issuances SET ended_at=clock_timestamp() WHERE issuance_id=$1',
          [issuance],
        );
        const aiDirect = await asRuntime(w, ai, async (client) =>
          client.query(APPLY, await attestDirect(w, ai, chosen)),
        );
        assert.match(
          aiDirect,
          /stockSetup\.personOnly/u,
          'an AI employee was not refused outright: ' + aiDirect,
        );
        const aiRead = await asRuntime(w, ai, (client) =>
          client.query('SELECT platform.ledger_stock_setup_read($1,$2,$3)', [
            pointer.release,
            pointer.fence,
            COMPANY,
          ]),
        );
        assert.match(aiRead, /ledger\.unavailable/u, aiRead);

        // A swapped account kind: the review step finds no such account...
        const swappedReview = await reviewStep(w, principal, {
          ...typed,
          inventory: '2100',
          clearing: '1200',
        });
        assert.ok(
          'refused' in swappedReview &&
            /No active Inventory asset account has the code 2100/u.test(
              swappedReview.refused,
            ),
          JSON.stringify(swappedReview),
        );
        // ...a forged confirmation is refused by the review in the write
        // transaction...
        const forged = {
          ...chosen,
          inventoryAccount: await tokenFor(w, '2100'),
          clearingAccount: await tokenFor(w, '1200'),
        };
        const swapped = await run(forged);
        assert.match(
          swapped.text,
          /stockSetup\.reviewRefused: notCandidate inventoryAsset, notCandidate receiptClearing/u,
          'a clearing account was accepted as inventory: ' + swapped.text,
        );
        // ...and the wrapper itself names the wrong kind before the setup
        // functions (which would refuse it again without naming it).
        const wrongKind = await asRuntime(w, principal, async (client) =>
          client.query(APPLY, await attestDirect(w, principal, forged)),
        );
        assert.match(
          wrongKind,
          /stockSetup\.accountKind: (inventory account 2100 is not an active inventory_asset|clearing account 1200 is not an active accrued_liability) account/u,
          'the wrapper did not refuse a wrong account kind by name: ' +
            wrongKind,
        );
        // The last line under the wrapper: the enrolment it calls refuses a
        // swapped pair (clearing as inventory) and stores nothing (rolled back).
        const enrolled = await (async () => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [realm.tenantId, realm.environmentId],
            );
            await client.query(
              'SELECT north_star_internal.stock_enrol_company($1,$2,$3)',
              [COMPANY, clearing.id, inventory.id],
            );
            return (
              await client.query(
                'SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                [realm.tenantId, realm.environmentId, COMPANY],
              )
            ).rowCount === 1
              ? 'stored'
              : 'not stored';
          } catch (error) {
            return String((error as Error).message);
          } finally {
            await client.query('ROLLBACK').catch(() => undefined);
            client.release();
          }
        })();
        assert.equal(
          enrolled,
          'stockAccounting.unavailable',
          'a wrong-kind account was enrolled for stock accounting: ' + enrolled,
        );

        // A cost of sales account named with a receipt action is reviewed
        // and refused, never designated unreviewed.
        await putAccount(
          w,
          randomUUID(),
          '5000',
          'cost_of_sales',
          'Cost of goods sold',
        );
        const withCost = await run({
          ...chosen,
          costOfSalesAccount: await tokenFor(w, '5000'),
        });
        assert.match(
          withCost.text,
          /stockSetup\.notNeeded/u,
          'a cost of sales account named with a receipt action skipped the review: ' +
            withCost.text,
        );
        const costReview = await reviewStep(w, principal, {
          ...typed,
          cost: '5000',
        });
        assert.ok(
          'refused' in costReview &&
            /stockSetup\.notNeeded/u.test(costReview.refused),
          JSON.stringify(costReview),
        );
        // The wrapper itself refuses it too, for a caller that skips the
        // review: no permanent cost of sales account for a receipt.
        const costDirect = await asRuntime(w, principal, async (client) =>
          client.query(
            APPLY,
            await attestDirect(w, principal, {
              ...chosen,
              costOfSalesAccount: await tokenFor(w, '5000'),
            }),
          ),
        );
        assert.match(
          costDirect,
          /stockSetup\.costNotUsed/u,
          'the wrapper designated a cost of sales account for a receipt without the review: ' +
            costDirect,
        );
        const unconfirmed = await run({ ...chosen, permanent: '' });
        assert.match(
          unconfirmed.text,
          /stockSetup\.permanenceNotConfirmed/u,
          'stock accounts were set up without confirming they are permanent: ' +
            unconfirmed.text,
        );
        // A value that is not in the task's normalised form is refused,
        // never repaired.
        const padded = await run({
          ...chosen,
          operationId: ' ' + chosen.operationId,
        });
        assert.notEqual(padded.text, 'succeeded', padded.text);
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);

        // Re-coding between the review and the confirmation: the reviewed
        // account 1200 becomes 1299 and a fresh account takes code 1200.
        // The confirmation binds the reviewed account, and the apply refuses
        // it because its code changed; the fresh account is never chosen.
        await putAccount(
          w,
          inventory.id,
          '1299',
          'inventory_asset',
          inventory.label,
        );
        const fresh = randomUUID();
        await putAccount(
          w,
          fresh,
          '1200',
          'inventory_asset',
          'Shiny new store',
        );
        const steered = await run(chosen);
        assert.match(
          steered.text,
          /stockSetup\.accountChanged/u,
          'the review did not refuse an account re-coded after it was reviewed: ' +
            steered.text,
        );
        const steeredDirect = await asRuntime(w, principal, async (client) =>
          client.query(APPLY, await attestDirect(w, principal, chosen)),
        );
        assert.match(
          steeredDirect,
          /stockSetup\.accountChanged: the inventory account changed after it was reviewed/u,
          'an account re-coded after the review was designated: ' +
            steeredDirect,
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);
        // A fresh review shows the account now coded 1200 by its own name.
        const again1200 = await reviewStep(w, principal, typed);
        if (!('args' in again1200)) assert.fail(JSON.stringify(again1200));
        assert.deepEqual(again1200.shown[0]?.account, {
          accountId: fresh,
          code: '1200',
          name: 'Shiny new store',
        });
        await putAccount(
          w,
          fresh,
          '1201',
          'inventory_asset',
          'Shiny new store',
        );
        await putAccount(
          w,
          inventory.id,
          '1200',
          'inventory_asset',
          inventory.label,
        );

        // The receipt is refused until the route exists.
        const source = await pricedReceipt(w, '5');
        const release = await activeRelease(pool);
        const command = await commands.prepare(chosen);
        const first = await commands.send(command);
        assert.equal(first.text, 'succeeded', first.text);
        const stored = await storedStockSetup(pool, realm, COMPANY);
        assert.deepEqual(stored, {
          enrolment: { asset: inventory.id, clearing: clearing.id },
          cost: null,
          routes: [{ release, operation: receive, carried: null }],
        });
        // The retry is a replay: same receipt, nothing new stored.
        const retry = await commands.send(command);
        assert.equal(retry.text, 'succeeded', retry.text);
        assert.deepEqual(
          retry.trust,
          first.trust,
          'the retry was not a replay',
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), stored);
        const spent = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM platform.ledger_approval_grants
            WHERE (tenant_id,environment_id,operation_id)=($1,$2,$3) AND consumed_at IS NOT NULL`,
          [realm.tenantId, realm.environmentId, STOCK_SETUP],
        );
        assert.equal(
          spent.rows[0]!.n,
          1,
          'setup spent other than one approval',
        );

        // A second, different pair is refused: the choice is permanent.
        await putAccount(
          w,
          randomUUID(),
          '1210',
          'inventory_asset',
          'Second store',
        );
        const otherReview = await reviewStep(w, principal, {
          ...typed,
          inventory: '1210',
        });
        assert.ok(
          'refused' in otherReview &&
            /stockSetup\.alreadyChosen/u.test(otherReview.refused),
          JSON.stringify(otherReview),
        );
        const otherPair = {
          ...chosen,
          inventoryAccount: await tokenFor(w, '1210'),
        };
        const other = await run(otherPair);
        assert.match(
          other.text,
          /stockSetup\.alreadyChosen/u,
          'a second inventory account replaced the first: ' + other.text,
        );
        const again = await run(chosen);
        assert.match(again.text, /stockSetup\.alreadySetUp/u, again.text);
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), stored);

        // Receive 5 at CAD 4: CAD 20 in the chosen inventory and clearing.
        const reviewed = await w.review(source.id);
        const posted = await w.post(reviewed);
        assert.equal(posted.outcome, 'succeeded');
        await books.check(source, w.item, f.block.header.entity);

        // Publish an unrelated design. The action means what it meant when the
        // person confirmed it, so it stays enabled; the row names its parent.
        const waiting = await pricedReceipt(w, '1');
        const opened = await openCustomizeService({
          compiledApplication: f.application,
          databaseUrl: w.databaseUrl,
          tenantSlug: w.slug,
        });
        try {
          await activateMapFixtureChange(opened.service, {
            kind: 'addRecordType',
            companyOwnership: 'entityOwned',
            label: 'Shelf note',
            fields: [{ type: 'text', label: 'Name', required: true }],
          });
        } finally {
          await opened.close();
        }
        const unrelated = await activeRelease(pool);
        assert.notEqual(unrelated, release, 'no new release was published');
        const byRelease = (
          rows: {
            release: string;
            operation: string;
            carried: string | null;
          }[],
        ) => rows.sort((a, b) => a.release.localeCompare(b.release));
        const carried = {
          ...stored,
          routes: byRelease([
            { release, operation: receive, carried: null },
            { release: unrelated, operation: receive, carried: release },
          ]),
        };
        assert.deepEqual(
          await storedStockSetup(pool, realm, COMPANY),
          carried,
          'an unrelated design switched the receipt off',
        );
        const stillOn = await w.review(waiting.id).then(w.post, String);
        assert.equal(
          typeof stillOn === 'string' ? stillOn : stillOn.outcome,
          'succeeded',
          'the receipt after an unrelated design was refused',
        );

        // Publish a design whose receipt values stock from another field.
        // Nobody confirmed that, so nothing posts until somebody does.
        const changed = stockIssueApplication(false, true, true, 'receive', {
          second: 'posts',
          after: f.application,
        });
        const upgraded = {
          compiledApplication: changed.application,
          databaseUrl: w.databaseUrl,
          tenantSlug: w.slug,
        };
        // Starting with the new application records it and drafts the upgrade.
        const boot = await openComposedApplicationRuntime(upgraded);
        const upgrade = boot.customizationUpgrade;
        await boot.close();
        assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
        const upgrading = await openCustomizeService(upgraded);
        try {
          await upgrading.service.approve(upgrade.upgradeId);
          await upgrading.service.activate(upgrade.upgradeId);
        } finally {
          await upgrading.close();
        }
        const republished = await activeRelease(pool);
        assert.notEqual(republished, unrelated, 'no new release was published');
        assert.deepEqual(
          await storedStockSetup(pool, realm, COMPANY),
          carried,
          'a changed receipt stayed enabled without a new confirmation',
        );
        const next = await pricedReceipt(w, '1');
        await assert.rejects(
          w.review(next.id),
          {
            code: 'INVENTORY_STOCK_ACTION_NOT_ENABLED',
            message:
              'INVENTORY_STOCK_ACTION_NOT_ENABLED: ' +
              STOCK_ACTION_NOT_ENABLED_SENTENCE,
          },
          'a changed receipt was reviewed on the old release’s route',
        );
        // The harm case for a second pair: on this release the action has
        // no route yet, so without the wrapper's refusal a confirmation that
        // named another inventory account would enable the action, posting
        // to the stored pair it never named (the apply is called directly;
        // the test rolls it back).
        const steerNew = await asRuntime(w, principal, async (client) =>
          client.query(APPLY, await attestDirect(w, principal, otherPair)),
        );
        assert.match(
          steerNew,
          /stockSetup\.alreadyChosen: the inventory and clearing accounts are already set/u,
          'a second, different pair enabled an action under accounts it does not post to: ' +
            steerNew,
        );
        // The wrapper names the refusal (checked here, after the harm case,
        // so a missing refusal reds on the harm first).
        const otherDirect = await asRuntime(w, principal, async (client) =>
          client.query(APPLY, await attestDirect(w, principal, otherPair)),
        );
        assert.match(
          otherDirect,
          /stockSetup\.alreadyChosen: the inventory and clearing accounts are already set/u,
          'the wrapper did not refuse a second, different pair by name: ' +
            otherDirect,
        );
        const reconfirmed = await reviewStep(w, principal, typed);
        if (!('args' in reconfirmed)) assert.fail(JSON.stringify(reconfirmed));
        assert.deepEqual(
          reconfirmed.shown.map((s) => [s.slot, s.state]),
          [
            ['inventoryAsset', 'kept'],
            ['receiptClearing', 'kept'],
            ['costOfSales', 'unused'],
          ],
        );
        const reenabled = await run(reconfirmed.args);
        assert.equal(reenabled.text, 'succeeded', reenabled.text);
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), {
          ...stored,
          routes: byRelease([
            ...carried.routes,
            { release: republished, operation: receive, carried: null },
          ]),
        });
        const nextPosted = await w.post(await w.review(next.id));
        assert.equal(nextPosted.outcome, 'succeeded');
      },
      true,
      'enrol',
      'receive',
      undefined,
      { second: 'declared' },
    ),
);

test(
  'stock setup is refused once the company has a stock movement',
  { timeout: 900_000 },
  async () =>
    withStockDocuments(
      false,
      async (w) => {
        const { pool, f } = w;
        const { realm, run } = stockSetupCommands(w);
        const principal = await w.runtime.entry.run(w.manager, (view) =>
          Promise.resolve(view.principalId),
        );
        // Neither demo role holds stock setup implicitly (owner ruling).
        assert.ok(
          !(await holds(pool, realm, principal, STOCK_SETUP_GRANT[0])),
          'the demo manager received stock setup without naming it',
        );
        await nameStockSetupForDemoManager(pool, realm, principal);
        await actualReceiptBooks(pool, w.scope, undefined, true);
        const typed = {
          action: await actionName(w, principal, f.operation.operationId),
          inventory: '1200',
          clearing: '2100',
        };
        // Reviewed while nothing had moved, confirmed after something did.
        const confirmed = await reviewStep(w, principal, typed);
        if (!('args' in confirmed)) assert.fail(JSON.stringify(confirmed));
        // Unenrolled, the priced receipt records stock without a journal.
        const source = await pricedReceipt(w, '5');
        assert.equal(
          (await w.post(await w.review(source.id))).outcome,
          'succeeded',
        );
        const again = await reviewStep(w, principal, typed);
        assert.match(
          'refused' in again ? again.refused : JSON.stringify(again),
          /^Stock has moved in this company already/u,
        );
        const late = await run(confirmed.args);
        assert.match(
          late.text,
          /stockAccounting\.nonEmpty/u,
          'stock accounts were chosen after stock had moved: ' + late.text,
        );
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), {
          enrolment: null,
          cost: null,
          routes: [],
        });
      },
      true,
      'enrol',
      'receive',
    ),
);

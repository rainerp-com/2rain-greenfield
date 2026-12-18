// postgres-suite: postgres-102 (estimate 120 s)
/**
 * STOCK-ACCOUNT-SETUP-1. The holder of the ledger's own `stock_setup`
 * permission chooses the stock accounts by code on the company's released
 * "Set up stock accounting" task and enables one released stock action, with
 * no database operator. books_configure alone is not enough, the choice is
 * permanent, and a route stays keyed to the release it was enabled under.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationRequestEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { activateMapFixtureChange } from '../helpers/planner-map-fixture.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { companyRevision } from '../helpers/staff-books-start.js';
import {
  grantStockSetupForTest,
  storedStockSetup,
  STOCK_SETUP_GRANT,
} from '../helpers/stock-setup-fixture.js';

const STOCK_SETUP = 'northstar.app:operation.bookkeeping_stock_setup';
type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];

/** The signed-in company task's confirmed request and its outcome text. */
function stockSetupCommands(w: World) {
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
    return w.runtime.entry.run(w.manager, (view) =>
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
  const send = (command: SemanticOperationRequestEnvelope) =>
    w.runtime.entry
      .run(w.manager, (view) =>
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
async function pricedReceipt(w: World, quantity: string, unitCost = '4') {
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
) {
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
     VALUES ($1,$2,$3,'northstar.ledger:capability.ledger_stock_setup',$4,$4,$5,$6,$7,$8,$9,'UI')`,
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
async function asRuntime(
  w: World,
  principal: string,
  work: (client: import('pg').PoolClient) => Promise<unknown>,
) {
  const client = await w.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE north_star_runtime');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
      [w.scope.t, w.scope.e, principal],
    );
    await work(client);
    return 'admitted';
  } catch (error) {
    return String((error as Error).message);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}

async function activeRelease(pool: Pool) {
  return (
    await pool.query<{ release: string }>(
      'SELECT release_id::text AS release FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!.release;
}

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
        // The fixture starts the books and adds 1200 (inventory) and 2100
        // (clearing); it neither enrols nor enables.
        const books = await actualReceiptBooks(pool, w.scope, undefined, true);
        const nothing = await storedStockSetup(pool, realm, COMPANY);
        assert.deepEqual(nothing, { enrolment: null, cost: null, routes: [] });
        const receive = f.operation.operationId;
        const chosen = {
          operationId: receive,
          inventoryAccount: '1200',
          clearingAccount: '2100',
          permanent: 'yes',
        };

        // books_configure alone is not the stock setup permission.
        await revokeHeld(pool, realm, principal, STOCK_SETUP_GRANT[0]);
        assert.ok(
          await holds(
            pool,
            realm,
            principal,
            'northstar.ledger:permission.books_configure',
          ),
          'the manager must still hold books_configure',
        );
        // The ledger's own gate, without the review read in front of it:
        // the apply and the authorised read, called as the runtime role.
        const direct = await asRuntime(w, principal, async (client) => {
          const grant = await attestDirect(w, principal, chosen);
          return client.query(
            'SELECT platform.ledger_apply_stock_setup($1,$2,$3,$4,$5,$6,$7,$8)',
            grant,
          );
        });
        assert.match(
          direct,
          /ledger\.unavailable/u,
          'the stock setup wrapper admitted a books_configure-only holder: ' +
            direct,
        );
        const pointer = await activePointer(pool);
        const read = await asRuntime(w, principal, (client) =>
          client.query('SELECT platform.ledger_stock_setup_read($1,$2,$3,$4)', [
            pointer.release,
            pointer.fence,
            COMPANY,
            [],
          ]),
        );
        assert.match(
          read,
          /ledger\.unavailable/u,
          'the stock setup read admitted a books_configure-only holder: ' +
            read,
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
        // A swapped account kind is refused by name, and nothing is stored.
        const swapped = await run({
          ...chosen,
          inventoryAccount: '2100',
          clearingAccount: '1200',
        });
        // The read-only stock account review refuses it in the write
        // transaction, before the ledger's own kind check.
        assert.match(
          swapped.text,
          /stockSetup\.reviewRefused: notCandidate inventoryAsset, notCandidate receiptClearing/u,
          'a clearing account was accepted as inventory: ' + swapped.text,
        );
        // A receipt needs no cost of sales slot, so only the ledger checks
        // a cost of sales account named with it.
        const wrongCost = await run({ ...chosen, costOfSalesAccount: '2100' });
        assert.match(
          wrongCost.text,
          /stockSetup\.accountKind: costOfSales account 2100 is not an active cost_of_sales account/u,
          'a clearing account was accepted as cost of sales: ' + wrongCost.text,
        );
        const unconfirmed = await run({ ...chosen, permanent: '' });
        assert.match(unconfirmed.text, /stockSetup\.permanenceNotConfirmed/u);
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), nothing);

        // The receipt is refused until the route exists.
        const source = await pricedReceipt(w, '5');
        const release = await activeRelease(pool);
        const command = await commands.prepare(chosen);
        const first = await commands.send(command);
        assert.equal(first.text, 'succeeded', first.text);
        const stored = await storedStockSetup(pool, realm, COMPANY);
        const accounts = await pool.query<{ code: string; id: string }>(
          `SELECT account_code AS code, account_id::text AS id FROM platform.ledger_accounts
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND account_code IN ('1200','2100')`,
          [realm.tenantId, realm.environmentId, COMPANY],
        );
        const id = Object.fromEntries(accounts.rows.map((r) => [r.code, r.id]));
        assert.deepEqual(stored, {
          enrolment: { asset: id['1200'], clearing: id['2100'] },
          cost: null,
          routes: [{ release, operation: receive }],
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
        const scoped = await pool.connect();
        try {
          await scoped.query('BEGIN');
          await scoped.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [realm.tenantId, realm.environmentId],
          );
          await scoped.query(
            "SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'1210','northstar.ledger:role.inventory_asset','Second store',true)",
            [COMPANY],
          );
          await scoped.query('COMMIT');
        } finally {
          scoped.release();
        }
        const other = await run({ ...chosen, inventoryAccount: '1210' });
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

        // Publish another design. The route stays keyed to its release:
        // nothing carries it forward until the permission holder enables
        // the action again with the same, already fixed, accounts.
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
        const republished = await activeRelease(pool);
        assert.notEqual(republished, release, 'no new release was published');
        assert.deepEqual(
          await storedStockSetup(pool, realm, COMPANY),
          stored,
          'publishing changed the stock setup',
        );
        const next = await pricedReceipt(w, '1');
        await assert.rejects(
          w.review(next.id),
          { code: 'INVENTORY_DOCUMENT_UNAVAILABLE' },
          'the old release’s route carried forward to the new design',
        );
        const reenabled = await run(chosen);
        assert.equal(reenabled.text, 'succeeded', reenabled.text);
        assert.deepEqual(await storedStockSetup(pool, realm, COMPANY), {
          ...stored,
          routes: [
            { release, operation: receive },
            { release: republished, operation: receive },
          ].sort((a, b) => a.release.localeCompare(b.release)),
        });
        const nextPosted = await w.post(await w.review(next.id));
        assert.equal(nextPosted.outcome, 'succeeded');
      },
      true,
      'enrol',
      'receive',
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
        await actualReceiptBooks(pool, w.scope, undefined, true);
        // Unenrolled, the priced receipt records stock without a journal.
        const source = await pricedReceipt(w, '5');
        assert.equal(
          (await w.post(await w.review(source.id))).outcome,
          'succeeded',
        );
        const late = await run({
          operationId: f.operation.operationId,
          inventoryAccount: '1200',
          clearingAccount: '2100',
          permanent: 'yes',
        });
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

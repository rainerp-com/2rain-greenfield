import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationRequestEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import {
  type DebtLedger,
  operatorGrantsTemporaryBookkeeper,
} from './from-blank-debts.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import {
  ACCOUNT_PUT_ACTION,
  BOOKS_START_ACTION,
  staffBooksForm,
  assertBooksTaskDone,
} from './staff-books-form.js';

const NS = 'northstar.app:';
export const STAFF_BOOKS_START = NS + 'operation.bookkeeping_books_start_set';
export const STAFF_ACCOUNT_PUT = NS + 'operation.bookkeeping_account_put';
const STAFF_CHART_SETUP = NS + 'operation.bookkeeping_chart_setup';
export const LEDGER_BOOKS_GRANT = [
  'northstar.ledger:permission.books_configure',
  'northstar.ledger:capability.books',
] as const;

/**
 * The installed staff fixture lacks the ledger configuration permission.
 * As in ledger-books-by-hand.test.ts,
 * this adds one fixture role holding only that grant and one membership for
 * `principal` scoped to `company` (never unscoped). Nothing else is granted,
 * no approval is simulated, and `revoke` ends the membership.
 */
export async function provisionStaffBookkeeper(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  principal: string,
  company: string,
  debts?: DebtLedger,
) {
  const { tenantId, environmentId } = realm;
  const role = randomUUID();
  await operatorGrantsTemporaryBookkeeper(debts, async () => {
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [
        tenantId,
        environmentId,
        role,
        'test-books-configure-' + role.slice(0, 8),
      ],
    );
    await pool.query(
      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
      [tenantId, environmentId, role, ...LEDGER_BOOKS_GRANT],
    );
    await pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [tenantId, environmentId, principal, role, company],
    );
  });
  return {
    role,
    async revoke() {
      const revoked = await pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
        [tenantId, environmentId, principal, role],
      );
      assert.equal(revoked.rowCount, 1, 'the fixture membership was not live');
    },
  };
}

/**
 * OWNER-SEAT-1: the install step seats the owner, so a seated owner already
 * holds every published permission and its engine grants. A test that must
 * observe an owner WITHOUT `permission` revokes that one seat row (the seat
 * sync never revives a revoked row). Disclosed as fixture state in each use.
 */
export async function unseatOwner(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  permission: string,
) {
  const revoked = await pool.query(
    `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
       FROM platform.current_policy_roles r
      WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
        AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
        AND g.permission_id=$3 AND g.revoked_at IS NULL`,
    [realm.tenantId, realm.environmentId, permission],
  );
  assert.equal(
    revoked.rowCount,
    1,
    'the owner was not seated with ' + permission,
  );
}

/** OWNER-SEAT-1: the owner's books grant comes from the install seat alone. */
export async function assertSeatedBookkeeper(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  principal: string,
  company: string,
) {
  assert.equal(
    await holdsFor(pool, realm, principal, LEDGER_BOOKS_GRANT[0], company),
    true,
    'the install step did not seat the owner with the books grant',
  );
}

/** Whether `principal` currently holds `permission` for `company`. */
export async function holdsFor(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  principal: string,
  permission: string,
  company: string,
) {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM platform.current_policy_memberships m
     JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
     JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND (m.legal_entity_id IS NULL OR m.legal_entity_id=$5)`,
    [realm.tenantId, realm.environmentId, principal, permission, company],
  );
  return rows[0]!.n > 0;
}

/** The released legal-entity master's stored revision for `company`. */
export async function companyRevision(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  company: string,
) {
  const { tenantId, environmentId } = realm;
  const master = (
    await pool.query<{ tableName: string; column: string }>(
      `SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
           AND blob.artifact_kind = 'projectionChunk'
         CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
        WHERE (p.tenant_id, p.environment_id) = ($1,$2)
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
          AND v ? 'legalEntityMaster'`,
      [tenantId, environmentId],
    )
  ).rows;
  assert.equal(master.length, 1, 'one released legal-entity master');
  const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
  const { rows } = await pool.query<{ revision: string }>(
    `SELECT ${quoted(master[0]!.column)}::text AS revision
       FROM north_star_module.${quoted(master[0]!.tableName)}
      WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
    [tenantId, environmentId, company],
  );
  assert.equal(rows.length, 1, 'no stored company ' + company);
  return Number(rows[0]!.revision);
}

/** What books start and account put persist for `company`, read directly. */
export async function storedBooks(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  company: string,
) {
  const scope = [realm.tenantId, realm.environmentId, company];
  return {
    companies: (
      await pool.query<{ start: string | null }>(
        `SELECT to_char(books_start,'YYYY-MM-DD') AS start FROM platform.ledger_companies
         WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`,
        scope,
      )
    ).rows,
    accounts: (
      await pool.query<{
        account_id: string;
        account_code: string;
        kind_role_id: string;
        active: boolean;
        label: string;
      }>(
        `SELECT account_id,account_code,kind_role_id,active,label FROM platform.ledger_accounts
         WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY account_code`,
        scope,
      )
    ).rows,
    // Spent ledger approvals whose input names this company.
    consumed: (
      await pool.query<{ operation: string; principal: string; n: number }>(
        `SELECT operation_id AS operation, principal_id::text AS principal, count(*)::int AS n
         FROM platform.ledger_approval_grants
         WHERE (tenant_id,environment_id)=($1,$2) AND input->>'recordId'=$3::text
           AND consumed_at IS NOT NULL
         GROUP BY operation_id, principal_id ORDER BY operation_id, principal_id`,
        scope,
      )
    ).rows,
  };
}

/**
 * Confirmed requests through the signed-in staff gateway. `send` returns
 * 'succeeded' with its trust, or the refusal's message and code; sending
 * the same prepared command again is a retry under the same key.
 */
export async function staffLedgerCommands(
  f: BrowserStaffFixture,
  handle: string,
) {
  const { entry, operationGateway, operationMediation } =
    await staffDocumentGateway(f, handle);
  const prepare = (operationId: string, input: ImmutableJsonValue) =>
    entry.run({}, (view) =>
      Promise.resolve<SemanticOperationRequestEnvelope>({
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: randomUUID(),
        confirmationGrant: operationMediation.issueConfirmationGrant(
          view,
          operationId,
          input,
        ),
      }),
    );
  const send = (command: SemanticOperationRequestEnvelope) =>
    entry
      .run({}, (view) =>
        operationGateway.invoke(
          view,
          command,
          operationMediation.issueInvocation(view, 'UI'),
        ),
      )
      .then(
        (result) =>
          result.outcome === 'succeeded'
            ? { text: 'succeeded', trust: result.trust }
            : {
                text: `${result.outcome} ${JSON.stringify(result)}`,
                trust: undefined,
              },
        (error: unknown) => ({
          text: `${String((error as Error).message)} ${String((error as { code?: unknown }).code)}`,
          trust: undefined,
        }),
      );
  return { prepare, send };
}

export interface StaffAccountChoice {
  readonly code: string;
  readonly kind: string;
  readonly label: string;
}

/**
 * How the signed-in owner sends each bookkeeping operation: 'gateway' sends
 * the confirmed request to the signed-in operation gateway and retries it
 * under its key; 'form' uses the released company record page's "Set books
 * start", "Set up chart" and "Put account" tasks (staff-books-form.ts) and sends the same
 * rendered confirm form again.
 */
export type StaffBooksTransport = 'gateway' | 'form';

/**
 * Starts `company`'s books on `date` and adds the starter or individual accounts
 * through the published bookkeeping operations, each confirmed and retried
 * once. Requires an existing `books_configure` holding for the signed-in
 * principal (see `provisionStaffBookkeeper`). Returns the stored account ID
 * for each kind.
 */
export async function staffStartBooks(
  f: BrowserStaffFixture,
  handle: string,
  principal: string,
  company: string,
  date: string,
  accounts: readonly StaffAccountChoice[] | 'canada-v2',
  via: StaffBooksTransport = 'gateway',
): Promise<Record<string, string>> {
  return staffPutAccounts(f, handle, principal, company, accounts, via, date);
}

/** Without a new start date, add accounts to an existing set of books.
 * Both paths confirm each operation and check its retry against stored facts. */
export async function staffPutAccounts(
  f: BrowserStaffFixture,
  handle: string,
  principal: string,
  company: string,
  accounts: readonly StaffAccountChoice[] | 'canada-v2',
  via: StaffBooksTransport,
  startDate?: string,
): Promise<Record<string, string>> {
  const { pool } = f;
  const realm = f.realm;
  const before = await storedBooks(pool, realm, company);
  const gateway =
    via === 'gateway' ? await staffLedgerCommands(f, handle) : undefined;
  const form = via === 'form' ? staffBooksForm(f, handle) : undefined;
  const run = async (
    operationId:
      | typeof STAFF_BOOKS_START
      | typeof STAFF_ACCOUNT_PUT
      | typeof STAFF_CHART_SETUP,
    args: ImmutableJsonValue,
    values: Readonly<Record<string, string>>,
  ) => {
    let retry: () => Promise<void>;
    if (gateway) {
      const command = await gateway.prepare(operationId, {
        recordId: company,
        expectedRevision: await companyRevision(pool, realm, company),
        arguments: args,
      });
      const first = await gateway.send(command);
      assert.equal(first.text, 'succeeded', operationId + ': ' + first.text);
      retry = async () => {
        const second = await gateway.send(command);
        assert.equal(second.text, 'succeeded', 'retry: ' + second.text);
        assert.deepEqual(
          second.trust,
          first.trust,
          'the retry was not a replay',
        );
      };
    } else {
      assert.ok(form);
      const action =
        operationId === STAFF_BOOKS_START
          ? BOOKS_START_ACTION
          : operationId === STAFF_CHART_SETUP
            ? NS + 'action.bookkeeping_chart_setup'
            : ACCOUNT_PUT_ACTION;
      const sent = await form.run(company, action, values);
      const receipt = assertBooksTaskDone(sent.confirmed.html, action);
      retry = async () => {
        const again = await form.resend(company, sent.confirmed, sent.confirm);
        const replay = assertBooksTaskDone(again.html, 'retry of ' + action);
        assert.ok(
          receipt === replay,
          action + ' returned another receipt on retry',
        );
      };
    }
    const after = await storedBooks(pool, realm, company);
    await retry();
    assert.deepEqual(
      await storedBooks(pool, realm, company),
      after,
      'a retry of ' + operationId + ' changed the books',
    );
    return after;
  };
  const spent = (
    rows: Awaited<ReturnType<typeof storedBooks>>['consumed'],
    operationId: string,
  ) =>
    rows.find((r) => r.operation === operationId && r.principal === principal)
      ?.n ?? 0;

  let started = before;
  if (startDate === undefined) {
    assert.equal(before.companies.length, 1, 'missing company books');
    assert.notEqual(before.companies[0]!.start, null, 'books not started');
  } else {
    const date = startDate;
    const prior = before.companies[0]?.start ?? null;
    if (form) {
      assert.equal(
        prior,
        null,
        'the commercial flow already had a books start',
      );
      assert.deepEqual(
        before.accounts,
        [],
        'the commercial flow already had accounts',
      );
    }
    started = await run(
      STAFF_BOOKS_START,
      { date, expectedPrior: prior },
      { date, prior: prior ?? '' },
    );
    assert.deepEqual(started.companies, [{ start: date }]);
    assert.deepEqual(started.accounts, before.accounts);
    assert.equal(
      spent(started.consumed, STAFF_BOOKS_START),
      spent(before.consumed, STAFF_BOOKS_START) + 1,
      'books start did not spend exactly one approval',
    );
  }
  if (accounts === 'canada-v2') {
    // The released starter creates the whole chart in one reviewed task.
    // Resolve only the six roles needed by this cycle, by explicit code.
    assert.deepEqual(started.accounts, []);
    const args = { starter: 'canada', version: '2', jurisdiction: 'CA' };
    const chart = await run(STAFF_CHART_SETUP, args, args);
    assert.deepEqual(chart.companies, started.companies);
    assert.deepEqual(chart.consumed, [
      ...started.consumed,
      { operation: STAFF_CHART_SETUP, principal, n: 1 },
    ]);
    assert.equal(chart.accounts.length, 31);
    const ids: Record<string, string> = {};
    for (const [code, kind] of Object.entries({
      '1050': 'undeposited_funds',
      '1100': 'receivable',
      '1200': 'inventory_asset',
      '2400': 'accrued_liability',
      '4000': 'revenue',
      '5000': 'cost_of_sales',
    })) {
      const rows = chart.accounts.filter((a) => a.account_code === code);
      assert.equal(rows.length, 1, code);
      const account = rows[0]!;
      assert.ok(account.active, code);
      assert.equal(account.kind_role_id, 'northstar.ledger:role.' + kind, code);
      ids[kind] = account.account_id;
    }
    assert.equal(new Set(Object.values(ids)).size, 6);
    return ids;
  }
  let current = started;
  const ids: Record<string, string> = {};
  for (const { code, kind, label } of accounts) {
    const prior = current;
    const account = { code, kind, label, active: 'yes' };
    current = await run(
      STAFF_ACCOUNT_PUT,
      { ...account, expectedLabel: null, expectedActive: null },
      { ...account, prior_label: '', prior_active: '' },
    );
    const added = current.accounts.filter(
      (a) => !prior.accounts.some((p) => p.account_id === a.account_id),
    );
    assert.equal(added.length, 1, 'expected one new account for ' + code);
    assert.deepEqual(
      { ...added[0], account_id: undefined },
      {
        account_id: undefined,
        account_code: code,
        kind_role_id: 'northstar.ledger:role.' + kind,
        active: true,
        label,
      },
      'the stored account is not the one the owner entered',
    );
    assert.equal(
      spent(current.consumed, STAFF_ACCOUNT_PUT),
      spent(prior.consumed, STAFF_ACCOUNT_PUT) + 1,
      'the account put did not spend exactly one approval',
    );
    assert.deepEqual(current.companies, started.companies);
    ids[kind] = added[0]!.account_id;
  }
  return ids;
}

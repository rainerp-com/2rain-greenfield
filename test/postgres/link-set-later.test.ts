// postgres-suite: postgres-75 (estimate 300 s)
/**
 * LINK-SET-LATER S1 (docs/design-notes/LINK-SET-LATER.md §2, §3, §6; ADR-0052
 * §4 amended 2026-12-06; confirm2 B1-B4): a link is set, changed or cleared
 * on a record that already exists, by a hand-authored `setRelationEffect`
 * operation, always confirmed by a person. C-numbers are the note's controls.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import pg from 'pg';

import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type TrustedInvocationChannel,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  worldOver,
  type AgentWorld,
  type AgentWorlds,
} from '../agent/agent-world.js';
import {
  accountId,
  billingLink,
  linkSetRelease,
  parentLink,
  ruleMessage,
  setBilling,
  setParent,
} from '../helpers/link-set-fixture.js';

type World = AgentWorld & { close(): Promise<void> };
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const key = (n: number) =>
  `75000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('link-set-later', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
after(async () => {
  release?.();
  await running;
});

async function openWorld(name: string) {
  const world = (await worlds.fresh(name, linkSetRelease())) as World;
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  const column = async (relationId: string) => {
    const local = relationId.split(':relation.')[1]!;
    const found = await admin.query<{
      table_name: string;
      column_name: string;
    }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND data_type = 'uuid'
          AND column_name LIKE '%' || $1 || '%'`,
      [local.replace('custom_site_', '')],
    );
    assert.equal(found.rows.length, 1, JSON.stringify(found.rows));
    return found.rows[0]!;
  };
  const billing = await column(billingLink);
  const parent = await column(parentLink);
  /** The stored row(s) for a record id: link values, revision, company. */
  const row = async (recordId: string) =>
    (
      await admin.query<{
        billing: string | null;
        parent: string | null;
        revision: string;
        company: string;
      }>(
        `SELECT "${billing.column_name}"::text AS billing,
                "${parent.column_name}"::text AS parent,
                revision::text AS revision, legal_entity_id::text AS company
           FROM north_star_module."${billing.table_name}"
          WHERE record_id = $1 ORDER BY legal_entity_id`,
        [recordId],
      )
    ).rows;
  const audits = async (recordId: string, operationId: string) =>
    (
      await admin.query<{
        changes: {
          fieldId: string;
          oldState: { state: string; value?: unknown };
          newState: { state: string; value?: unknown };
        }[];
        execution_principal_id: string;
        revision: string;
      }>(
        `SELECT changes, execution_principal_id::text, revision::text
           FROM platform.trust_business_change_documents
          WHERE record_id = $1 AND action_id = $2 ORDER BY revision`,
        [recordId, operationId],
      )
    ).rows;
  const account = async (limit: number, company = COMPANY) =>
    (
      await worldOver(
        world.runtime,
        world.databaseName,
        world.databaseUrl,
        world.tenantSlug,
        company,
      ).create('custom_account', {
        name: `Account ${String(limit)}`,
        credit_limit: String(limit),
      })
    ).recordId;
  const site = async (
    amount: number,
    relations: Record<string, string> = {},
    recordId?: string,
    company = COMPANY,
  ) =>
    (
      await worldOver(
        world.runtime,
        world.databaseName,
        world.databaseUrl,
        world.tenantSlug,
        company,
      ).create(
        'custom_site',
        { name: `Site ${String(amount)}`, amount: String(amount) },
        relations,
        recordId,
      )
    ).recordId;
  const revision = async (recordId: string) =>
    Number((await row(recordId))[0]!.revision);

  /**
   * One set call. By default it is a person's confirmed call on the page
   * (UI, a grant minted for this exact input); each option takes one part of
   * that away.
   */
  const set = async (
    operationId: string,
    recordId: string,
    target: string | null | undefined,
    options: {
      expectedRevision?: number;
      grant?: boolean;
      channel?: TrustedInvocationChannel;
      company?: string;
      idempotencyKey?: string;
    } = {},
  ) => {
    const input: Record<string, ImmutableJsonValue> = {
      recordId,
      expectedRevision: options.expectedRevision ?? (await revision(recordId)),
      ...(target === undefined ? {} : { target }),
    };
    return world.runtime.entry.run(MANAGER, (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: options.idempotencyKey ?? randomUUID(),
          confirmationGrant:
            options.grant === false
              ? null
              : world.runtime.operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
        },
        world.runtime.operationMediation.issueInvocation(
          view,
          options.channel ?? 'UI',
          options.company ?? COMPANY,
        ),
      ),
    );
  };
  /** The whole refusal, serialized, or `accepted:<outcome>`. */
  const refusal = (call: Promise<{ outcome: string }>) =>
    call.then(
      (result) => `accepted:${result.outcome}`,
      (error: {
        name?: string;
        code?: string;
        subjectId?: string | null;
        message?: string;
        details?: unknown;
      }) =>
        JSON.stringify([
          error.code ?? error.name ?? null,
          error.subjectId ?? null,
          error.message ?? null,
          error.details ?? null,
        ]),
    );
  const move = async (recordId: string, action: string) => {
    const moved = await world.invoke(`custom_site_action_${action}`, {
      recordId,
      expectedRevision: await revision(recordId),
    });
    assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
  };
  const archive = async (local: string, recordId: string) => {
    const archived = await world.invoke(`${local}_archive`, {
      recordId,
      expectedRevision: Number((await world.read(local, recordId)).revision),
    });
    assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
  };
  const otherCompany = async () => {
    const recordId = randomUUID();
    const created = await world.invoke('legal_entity_create', {
      recordId,
      values: {
        [`${NS}:field.legal_entity_code`]: `LSL-${recordId.slice(0, 4)}`,
        [`${NS}:field.legal_entity_name`]: 'Second company',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
    return recordId;
  };
  return {
    world,
    admin,
    row,
    audits,
    account,
    site,
    set,
    refusal,
    move,
    archive,
    otherCompany,
    revision,
    close: async () => {
      await admin.end();
      await world.close();
    },
  };
}
type Opened = Awaited<ReturnType<typeof openWorld>>;
let shared: Promise<Opened> | undefined;
const world = () => (shared ??= openWorld('link-set-later'));
after(async () => {
  if (shared) await (await shared).close().catch(() => undefined);
});

const UNAVAILABLE = JSON.stringify([
  'MODULE_LINK_SET_TARGET_UNAVAILABLE',
  billingLink,
  "That record isn't available for this link.",
  null,
]);

test('set, change and clear a link on an old record; one audit row each; a replay adds none (C3, C7)', async () => {
  const w = await world();
  const small = await w.account(100);
  const large = await w.account(1000);
  const site = await w.site(50);
  assert.equal((await w.row(site))[0]!.billing, null);

  const first = await w.set(setBilling, site, small, {
    idempotencyKey: key(1),
  });
  assert.equal(first.outcome, 'succeeded', JSON.stringify(first));
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.revision]),
    [[small, '2']],
  );
  // C7: the same request again returns the first result and writes nothing.
  const replay = await w.set(setBilling, site, small, {
    idempotencyKey: key(1),
    expectedRevision: 1,
  });
  assert.equal(replay.outcome, 'succeeded', JSON.stringify(replay));
  assert.equal(await w.revision(site), 2);

  assert.equal((await w.set(setBilling, site, large)).outcome, 'succeeded');
  assert.equal((await w.set(setBilling, site, null)).outcome, 'succeeded');
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.revision]),
    [[null, '4']],
  );
  // C3: one stored row per change, with the old and the new target.
  const rows = await w.audits(site, setBilling);
  assert.equal(
    rows.length,
    3,
    'C3/C7: a link change wrote no audit row, or a replay wrote a second one',
  );
  const states = rows.map((r) => {
    const change = r.changes.find(
      (c) => c.fieldId === auditFieldId(billingLink),
    );
    assert.ok(change, 'C3: the audit row does not name the link');
    return [r.revision, change.oldState, change.newState];
  });
  assert.deepEqual(states, [
    ['2', { state: 'CLEARED' }, { state: 'VALUE', value: small }],
    ['3', { state: 'VALUE', value: small }, { state: 'VALUE', value: large }],
    ['4', { state: 'VALUE', value: large }, { state: 'CLEARED' }],
  ]);
  assert.ok(rows.every((r) => r.execution_principal_id.length > 0));
});

test('a stale revision is refused and writes nothing (C4)', async () => {
  const w = await world();
  const account = await w.account(100);
  const site = await w.site(10);
  assert.equal((await w.set(setParent, site, null)).outcome, 'succeeded');
  const stale = await w.refusal(
    w.set(setBilling, site, account, { expectedRevision: 1 }),
  );
  assert.equal(
    JSON.parse(stale)[0],
    'MODULE_REVISION_CONFLICT',
    `C4: a set on a stale revision was not refused as a conflict: ${stale}`,
  );
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.revision]),
    [[null, '2']],
  );
});

test('an unknown, another company’s or an archived target is one refusal (C1, C2, A5, B4)', async () => {
  const w = await world();
  const site = await w.site(10);
  const second = await w.otherCompany();
  const foreign = await w.account(100, second);
  const archived = await w.account(100);
  await w.archive('custom_account', archived);
  const unknown = await w.refusal(w.set(setBilling, site, randomUUID()));
  assert.equal(unknown, UNAVAILABLE);
  assert.equal(
    await w.refusal(w.set(setBilling, site, foreign)),
    UNAVAILABLE,
    'C1/C2 crossed company: another company account was set, or told apart from an unknown id',
  );
  assert.equal(await w.refusal(w.set(setBilling, site, archived)), UNAVAILABLE);
  // B4 (i): a link that keeps its reference on archive (create would take an
  // archived target there) still refuses an archived one on set.
  const parent = await w.site(5);
  await w.archive('custom_site', parent);
  const parentRefusal = await w.refusal(w.set(setParent, site, parent));
  assert.equal(
    parentRefusal,
    UNAVAILABLE.replace(billingLink, parentLink),
    `B4: an archived target was set on a retainReference link: ${parentRefusal}`,
  );
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.parent, r.revision]),
    [[null, null, '1']],
  );
});

test('a record cannot be linked to itself (C16)', async () => {
  const w = await world();
  const site = await w.site(10);
  const self = await w.refusal(w.set(setParent, site, site));
  assert.equal(
    JSON.parse(self)[0],
    'MODULE_LINK_SET_SELF',
    `C16: a Site was linked to itself: ${self}`,
  );
  assert.equal(JSON.parse(self)[2], "A record can't be linked to itself.");
});

test('the validation rule added after the operation checks the new target (C12)', async () => {
  const w = await world();
  const small = await w.account(100);
  const large = await w.account(1000);
  const site = await w.site(500, { billing_account: large });
  const over = await w.refusal(w.set(setBilling, site, small));
  assert.equal(
    JSON.stringify(JSON.parse(over).slice(0, 1).concat(JSON.parse(over)[2])),
    JSON.stringify(['MODULE_VALIDATION_REFUSED', ruleMessage]),
    `C12: a link to an account under the site amount passed the rule: ${over}`,
  );
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.revision]),
    [[large, '1']],
  );
});

test('an approval rule in force refuses, read from the update operation at run time (C8)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  await w.move(site, 'approve');
  const refused = await w.refusal(w.set(setBilling, site, account));
  assert.equal(
    JSON.parse(refused)[0],
    'MODULE_LINK_SET_APPROVAL',
    `C8: a link was set on an Approved Site under "edits need approval": ${refused}`,
  );
  assert.equal((await w.row(site))[0]!.billing, null);
});

test('a posted record refuses: the update operation precondition added later applies (C21, B1)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  await w.move(site, 'approve');
  await w.move(site, 'post');
  const refused = await w.refusal(w.set(setBilling, site, account));
  assert.equal(
    refused,
    JSON.stringify([
      'MODULE_LINK_SET_STATE',
      billingLink,
      "This record can't be changed in its current state.",
      null,
    ]),
    `B1: a link was set on a Posted Site: ${refused}`,
  );
  assert.equal((await w.row(site))[0]!.billing, null);
});

test('the same record id in two companies: only the authorized company row changes (C17)', async () => {
  const w = await world();
  const second = await w.otherCompany();
  const account = await w.account(1000);
  const recordId = randomUUID();
  await w.site(10, {}, recordId, COMPANY);
  await w.site(10, {}, recordId, second);
  const before = await w.row(recordId);
  assert.equal(before.length, 2);
  const result = await w.set(setBilling, recordId, account, {
    expectedRevision: 1,
  });
  assert.equal(
    result.outcome,
    'succeeded',
    `C17: the set did not change exactly its own company's row: ${JSON.stringify(result)}`,
  );
  const afterRows = await w.row(recordId);
  const home = afterRows.find((r) => r.company === COMPANY)!;
  const other = afterRows.find((r) => r.company === second)!;
  assert.deepEqual([home.billing, home.revision], [account, '2']);
  assert.deepEqual(
    [other.billing, other.revision],
    [null, '1'],
    'C17 crossed company: the other company row with the same id changed',
  );
});

test('no grant, no set: every channel needs a person’s confirmation (C18, C24)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  for (const channel of ['UI', 'AGENT', 'WORKFLOW', 'IMPORT', 'API'] as const) {
    const refused = await w.refusal(
      w.set(setBilling, site, account, { grant: false, channel }),
    );
    assert.equal(
      JSON.parse(refused)[0],
      'SemanticOperationConfirmationRequiredError',
      `C18: a set without a confirmation ran on ${channel}: ${refused}`,
    );
  }
  assert.equal(await w.revision(site), 1);
});

test('a call without a target is refused at the gateway, never read as a clear (B3)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10, { billing_account: account });
  const missing = await w.refusal(w.set(setBilling, site, undefined));
  assert.equal(
    JSON.parse(missing)[0],
    'MalformedSemanticOperationRequestError',
    `B3: a set without a target reached the writer: ${missing}`,
  );
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.revision]),
    [[account, '1']],
  );
});

test('a person who cannot read Accounts gets the same refusal as for an unknown id (C11, A5)', async () => {
  // Revoking a grant changes the whole world, so this scene takes its own.
  const own = await openWorld('link-set-later-grant');
  try {
    const account = await own.account(1000);
    const site = await own.site(10);
    const [tenantId, environmentId, principalId] =
      await own.world.runtime.entry.run(MANAGER, async (view) => [
        view.tenantId,
        view.environmentId,
        view.principalId,
      ]);
    const revoked = await own.admin.query(
      `UPDATE platform.current_policy_permission_grants AS g
          SET revoked_at = transaction_timestamp()
         FROM platform.current_policy_memberships AS m
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
          AND m.revoked_at IS NULL
          AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
          AND g.resource_id = $4 AND g.revoked_at IS NULL`,
      [tenantId, environmentId, principalId, accountId],
    );
    assert.ok((revoked.rowCount ?? 0) > 0, 'no Account grant was revoked');
    const unreadable = await own.refusal(own.set(setBilling, site, account));
    assert.equal(
      unreadable,
      UNAVAILABLE,
      `C11: a person who cannot read Accounts set one, or was told it exists: ${unreadable}`,
    );
    assert.equal(
      await own.refusal(own.set(setBilling, site, randomUUID())),
      UNAVAILABLE,
    );
    assert.equal((await own.row(site))[0]!.billing, null);
  } finally {
    await own.close();
  }
});

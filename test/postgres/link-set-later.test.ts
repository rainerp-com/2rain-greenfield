// postgres-suite: postgres-76 (estimate 300 s)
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
  companyLink,
  linkSetRelease,
  linkSetStorage,
  ownerLink,
  parentLink,
  regionCompanyLink,
  ruleMessage,
  setBilling,
  setCompany,
  setOwner,
  setOwnerGuarded,
  setParent,
  setRegionCompany,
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
  const physical = linkSetStorage();
  /** The stored row(s) for a record id: link values, revision, company. */
  const row = async (recordId: string) =>
    (
      await admin.query<{
        billing: string | null;
        parent: string | null;
        revision: string;
        company: string;
      }>(
        `SELECT "${physical.billing}"::text AS billing,
                "${physical.parent}"::text AS parent,
                revision::text AS revision, legal_entity_id::text AS company
           FROM north_star_module."${physical.table}"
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
  const account = async (limit: number, company: string = COMPANY) =>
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
    company: string = COMPANY,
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
      /** null: the entry names no company (review N3). */
      company?: string | null;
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
          options.company === null ? undefined : (options.company ?? COMPANY),
        ),
      ),
    );
  };
  /**
   * The call must be refused; the whole refusal comes back serialized. A
   * call that succeeds fails here with node's "Missing expected rejection",
   * naming the claim that was broken.
   */
  const refuses = async (call: Promise<unknown>, claim: string) => {
    let serialized = '';
    await assert.rejects(
      call,
      (error: {
        code?: string;
        subjectId?: string | null;
        message?: string;
        details?: unknown;
      }) => {
        serialized = JSON.stringify([
          error.code ?? null,
          error.subjectId ?? null,
          error.message ?? null,
          error.details ?? null,
        ]);
        return true;
      },
      claim,
    );
    return serialized;
  };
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
    refuses,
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
  {},
]);
const codeOf = (serialized: string) => (JSON.parse(serialized) as string[])[0];
/** The outcome of a call that should succeed, or its whole refusal. */
const outcomeOf = (call: Promise<{ outcome: string }>) =>
  call.then(
    (result) => result.outcome,
    (error: { code?: string; message?: string }) =>
      `refused ${error.code ?? '?'}: ${error.message ?? String(error)}`,
  );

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
    [
      '2',
      { state: 'CLEARED' },
      { representation: 'VALUE', state: 'VALUE', value: small },
    ],
    [
      '3',
      { representation: 'VALUE', state: 'VALUE', value: small },
      { representation: 'VALUE', state: 'VALUE', value: large },
    ],
    [
      '4',
      { representation: 'VALUE', state: 'VALUE', value: large },
      { state: 'CLEARED' },
    ],
  ]);
  assert.ok(rows.every((r) => r.execution_principal_id.length > 0));
});

test('a stale revision is refused and writes nothing (C4)', async () => {
  const w = await world();
  const account = await w.account(100);
  const site = await w.site(10);
  const parent = await w.site(5);
  assert.equal((await w.set(setParent, site, parent)).outcome, 'succeeded');
  const stale = await w.refuses(
    w.set(setBilling, site, account, { expectedRevision: 1 }),
    'C4: a set on a stale revision was written',
  );
  assert.equal(
    codeOf(stale),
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
  assert.equal(
    await w.refuses(
      w.set(setBilling, site, randomUUID()),
      'C1: an unknown target was set',
    ),
    UNAVAILABLE,
    'C1: an unknown target is not the one plain refusal',
  );
  assert.equal(
    await w.refuses(
      w.set(setBilling, site, foreign),
      'C2 crossed company: another company account was set',
    ),
    UNAVAILABLE,
    'C1/C2 existence oracle: another company account is told apart from an unknown id',
  );
  assert.equal(
    await w.refuses(
      w.set(setBilling, site, archived),
      'A5: an archived target was set',
    ),
    UNAVAILABLE,
    'A5: an archived target is told apart from an unknown id',
  );
  // B4 (i): a link that keeps its reference on archive (create would take an
  // archived target there) still refuses an archived one on set.
  const parent = await w.site(5);
  await w.archive('custom_site', parent);
  assert.equal(
    await w.refuses(
      w.set(setParent, site, parent),
      'B4: an archived target was set on a retainReference link',
    ),
    UNAVAILABLE.replace(billingLink, parentLink),
  );
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.parent, r.revision]),
    [[null, null, '1']],
  );
});

test('a record cannot be linked to itself (C16)', async () => {
  const w = await world();
  const site = await w.site(10);
  const self = await w.refuses(
    w.set(setParent, site, site),
    'C16: a Site was linked to itself',
  );
  assert.deepEqual(
    (JSON.parse(self) as string[]).slice(0, 3),
    ['MODULE_LINK_SET_SELF', parentLink, "A record can't be linked to itself."],
    self,
  );
});

test('the validation rule added after the operation checks the new target (C12)', async () => {
  const w = await world();
  const small = await w.account(100);
  const large = await w.account(1000);
  const site = await w.site(500, { billing_account: large });
  const over = await w.refuses(
    w.set(setBilling, site, small),
    'C12: a link to an account under the site amount passed the rule',
  );
  assert.deepEqual(
    [codeOf(over), (JSON.parse(over) as string[])[2]],
    ['MODULE_VALIDATION_REFUSED', ruleMessage],
    `C12: the rule did not decide on the new target: ${over}`,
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
  const refused = await w.refuses(
    w.set(setBilling, site, account),
    'C8: a link was set on an Approved Site under "edits need approval"',
  );
  assert.equal(
    codeOf(refused),
    'MODULE_LINK_SET_APPROVAL',
    `C8: the approval rule did not refuse: ${refused}`,
  );
  assert.equal((await w.row(site))[0]!.billing, null);
});

test('a posted record refuses: the update operation precondition added later applies (C21, B1)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  await w.move(site, 'approve');
  await w.move(site, 'post');
  const refused = await w.refuses(
    w.set(setBilling, site, account),
    'B1: a link was set on a Posted Site',
  );
  assert.equal(
    refused,
    JSON.stringify([
      'MODULE_LINK_SET_STATE',
      billingLink,
      "This record can't be changed in its current state.",
      {},
    ]),
  );
  assert.equal((await w.row(site))[0]!.billing, null);
});

test('the same record id in two companies: only the named company row changes (C17)', async () => {
  const w = await world();
  const second = await w.otherCompany();
  const home = await w.account(1000);
  const foreign = await w.account(1000, second);
  const recordId = randomUUID();
  await w.site(10, { billing_account: home }, recordId, COMPANY);
  await w.site(10, { billing_account: foreign }, recordId, second);
  assert.equal((await w.row(recordId)).length, 2);
  // A clear meets no foreign key, so only the company predicate (and the
  // one-row check behind it) keeps the other company's row out.
  const result = await w.set(setBilling, recordId, null, {
    expectedRevision: 1,
  });
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  const rows = await w.row(recordId);
  const mine = rows.find((r) => r.company === COMPANY)!;
  const other = rows.find((r) => r.company === second)!;
  assert.deepEqual([mine.billing, mine.revision], [null, '2']);
  assert.deepEqual(
    [other.billing, other.revision],
    [foreign, '1'],
    'C17 crossed company: the other company row with the same id changed',
  );
});

test('no grant, no set: every channel needs a person’s confirmation (C18, C24)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  for (const channel of ['UI', 'AGENT', 'WORKFLOW', 'IMPORT', 'API'] as const) {
    const refused = await w.refuses(
      w.set(setBilling, site, account, { grant: false, channel }),
      `C18: a set without a confirmation ran on ${channel}`,
    );
    assert.equal(
      codeOf(refused),
      'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED',
      refused,
    );
  }
  assert.equal(await w.revision(site), 1);
});

test('a call without a target is refused at the gateway, never read as a clear (B3)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10, { billing_account: account });
  const missing = await w.refuses(
    w.set(setBilling, site, undefined),
    'B3: a set without a target was written',
  );
  assert.deepEqual(
    (JSON.parse(missing) as string[]).slice(2, 3),
    ['a link change names its target, or null to clear it'],
    `B3: a set without a target passed the gateway: ${missing}`,
  );
  assert.notEqual(
    codeOf(missing),
    'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED',
    'B3: the gateway let a set without a target through to the writer',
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
    assert.equal(
      await own.refuses(
        own.set(setOwner, site, account),
        'C11: a person who cannot read Accounts set one',
      ),
      UNAVAILABLE.replace(billingLink, ownerLink),
      'C11 existence oracle: an unreadable account is told apart from an unknown id',
    );
    assert.equal(
      await own.refuses(
        own.set(setOwner, site, randomUUID()),
        'C11: an unknown account was set',
      ),
      UNAVAILABLE.replace(billingLink, ownerLink),
    );
    assert.equal(await own.revision(site), 1);
  } finally {
    await own.close();
  }
});

test('a set to the value the link already has writes nothing and keeps the revision (N1)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  assert.equal((await w.set(setBilling, site, account)).outcome, 'succeeded');
  const unchanged = JSON.stringify([
    'MODULE_LINK_SET_UNCHANGED',
    billingLink,
    'This link already points there, so nothing was changed.',
    {},
  ]);
  assert.equal(
    await w.refuses(
      w.set(setBilling, site, account.toUpperCase()),
      'N1: a set to the same target was written and bumped the revision',
    ),
    unchanged,
  );
  assert.equal(await w.revision(site), 2, 'N1: the revision moved');
  assert.equal((await w.set(setBilling, site, null)).outcome, 'succeeded');
  assert.equal(
    await w.refuses(
      w.set(setBilling, site, null),
      'N1: clearing an empty link was written',
    ),
    unchanged,
  );
  assert.deepEqual(
    (await w.row(site)).map((r) => [r.billing, r.revision]),
    [[null, '3']],
  );
  assert.equal((await w.audits(site, setBilling)).length, 2);
});

test('a set whose entry names no company is refused on a company-owned type (N3, G7)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  const refused = await w.refuses(
    w.set(setBilling, site, account, { company: null }),
    'N3: a set addressed its record without the entry naming a company',
  );
  assert.deepEqual(
    (JSON.parse(refused) as string[]).slice(0, 2),
    ['MODULE_LINK_SET_COMPANY_REQUIRED', billingLink],
    refused,
  );
  assert.equal(await w.revision(site), 1);
});

test('an archived record refuses a link change at run time (G5)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = await w.site(10);
  await w.archive('custom_site', site);
  const refused = await w.refuses(
    w.set(setBilling, site, account, {
      expectedRevision: await w.revision(site),
    }),
    'G5: a link was set on an archived record',
  );
  assert.equal(
    codeOf(refused),
    'MODULE_LINK_SET_RECORD_ARCHIVED',
    `G5: an archived record was not refused by name: ${refused}`,
  );
  assert.equal((await w.row(site))[0]!.billing, null);
});

test('the set disclosure needs the set operation and is empty without a customer link (S2)', async () => {
  const w = await world();
  const site = await w.site(10);
  const documents = w.world.runtime.documents;
  assert.ok(documents?.linkSetDisclosure, 'the document gateway offers it');
  const target = {
    surfaceId: 'northstar.app:surface.custom_site_detail',
    recordId: site,
    companyId: COMPANY,
  };
  const disclosed = await w.world.runtime.entry.run(MANAGER, (view) =>
    documents.linkSetDisclosure!(view, target, setBilling),
  );
  assert.deepEqual(disclosed, { openCustomerLinks: 0, sentence: null });
  await assert.rejects(
    w.world.runtime.entry.run(MANAGER, (view) =>
      documents.linkSetDisclosure!(
        view,
        target,
        'northstar.app:operation.custom_site_update',
      ),
    ),
    { status: 404 },
  );
});

test('a precondition that cannot run on the record keeps its own name (S2 review G1, N2)', async () => {
  const w = await world();
  const account = await w.account(1000);
  const site = (
    await worldOver(
      w.world.runtime,
      w.world.databaseName,
      w.world.databaseUrl,
      w.world.tenantSlug,
      COMPANY,
    ).create('custom_site', {
      name: 'Site with a due date',
      amount: '10',
      due: '2026-12-01',
    })
  ).recordId;
  const refused = await w.refuses(
    w.set(setOwnerGuarded, site, account),
    'G1: a set ran past a precondition it could not evaluate',
  );
  assert.equal(
    codeOf(refused),
    'MODULE_OPERATION_PRECONDITION_UNSUPPORTED',
    `G1 (N2): an unexecutable precondition was reported as the record's state: ${refused}`,
  );
  assert.equal(await w.revision(site), 1);
});

test('only the record get of the target decides; a report get under another permission does not (S2 review P1, G2)', async () => {
  // Revoking grants changes the whole world, so this scene takes its own.
  const own = await openWorld('link-set-later-report');
  try {
    const site = await own.site(10);
    const [tenantId, environmentId, principalId] =
      await own.world.runtime.entry.run(MANAGER, async (view) => [
        view.tenantId,
        view.environmentId,
        view.principalId,
      ]);
    const revoke = (permissionId: string) =>
      own.admin.query(
        `UPDATE platform.current_policy_permission_grants AS g
            SET revoked_at = transaction_timestamp()
           FROM platform.current_policy_memberships AS m
          WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
            AND m.revoked_at IS NULL
            AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
            AND g.permission_id = $4 AND g.revoked_at IS NULL`,
        [tenantId, environmentId, principalId, permissionId],
      );
    // Company has its record get (legal_entity_read) and two report gets
    // (trial balance, GL detail) under bookkeeping_report_read.
    await revoke('northstar.app:permission.bookkeeping_report_read');
    const allowed = await outcomeOf(own.set(setCompany, site, COMPANY));
    assert.equal(
      allowed,
      'succeeded',
      `P1: a report get decided whether the Company may be read: ${allowed}`,
    );
    assert.equal((await own.set(setCompany, site, null)).outcome, 'succeeded');
    // N4: the record get still decides, and says no without its grant.
    const revoked = await revoke('northstar.app:permission.legal_entity_read');
    assert.ok((revoked.rowCount ?? 0) > 0, 'the Company read was held');
    assert.equal(
      await own.refuses(
        own.set(setCompany, site, COMPANY),
        'N4: a person who cannot read Companies set one',
      ),
      UNAVAILABLE.replace(billingLink, companyLink),
    );
    assert.equal(await own.revision(site), 3);
  } finally {
    await own.close();
  }
});

test('a type no company owns links to Company; its company-scoped report gets do not decide (S2 review P1)', async () => {
  const w = await world();
  const region = randomUUID();
  const created = await w.world.invoke('custom_region_create', {
    recordId: region,
    values: { [`${NS}:field.custom_region_name`]: 'North' },
  });
  assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
  const revision = async () =>
    Number((await w.world.read('custom_region', region)).revision);
  // Company's record get has no company scope; its trial balance and GL
  // detail gets do. Before the fix no actor could ever set this link.
  const allowed = await outcomeOf(
    w.set(setRegionCompany, region, COMPANY, {
      company: null,
      expectedRevision: await revision(),
    }),
  );
  assert.equal(
    allowed,
    'succeeded',
    `P1: a company-scoped report get refused a set on a type no company owns: ${allowed}`,
  );
  assert.equal(await revision(), 2);
  const stored = await w.admin.query<{ company: string | null }>(
    `SELECT changes #>> '{0,newState,value}' AS company
       FROM platform.trust_business_change_documents
      WHERE record_id = $1 AND action_id = $2`,
    [region, setRegionCompany],
  );
  assert.deepEqual(
    stored.rows.map((row) => row.company),
    [COMPANY],
    `the audit names the Company set on ${regionCompanyLink}`,
  );
});

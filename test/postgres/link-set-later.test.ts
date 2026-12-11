// postgres-suite: postgres-76 (estimate 360 s)
/**
 * LINK-SET-LATER S1 (docs/design-notes/LINK-SET-LATER.md §2, §3, §6; ADR-0052
 * §4 amended 2026-12-06; confirm2 B1-B4): a link is set, changed or cleared
 * on a record that already exists, by a hand-authored `setRelationEffect`
 * operation, always confirmed by a person. C-numbers are the note's controls.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';
import pg from 'pg';

import { declaredViewerFilters } from '../../apps/web/src/list-declaration.js';
import {
  CONTEXT_OPERAND_IDS,
  normalizeApplicationPackage,
  type SurfaceList,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';

import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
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
  linkSetStorage,
  ownerLink,
  parentLink,
  ruleMessage,
  setBilling,
  setOwner,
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
  assert.equal((await w.set(setParent, site, null)).outcome, 'succeeded');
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

// ---- SDG-S3b: "mine" through one link (Stop -> Trip -> Driver) ----
// Customize-built, company-owned Trips with a Driver link to the workers, and
// Stops linked to a Trip. A saved "My stops" view says mine THROUGH the Trip:
// the person looking sees the stops of the trips they drive, in the company
// they read, and nothing when they may not read Trips (never a wider read).
const tripStop = {
  trip: `${NS}:entity.custom_trip`,
  stopSurface: `${NS}:surface.custom_stop_list`,
  driver: `${NS}:relation.custom_trip_driver`,
  stopTrip: `${NS}:relation.custom_stop_trip`,
};
function mineThroughRelease() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const setup = [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Trip',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addRecordType',
          label: 'Stop',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: tripStop.trip,
          label: 'Driver',
          target: `${NS}:entity.party`,
          required: false,
        },
        {
          kind: 'addLink',
          entity: `${NS}:entity.custom_stop`,
          label: 'Trip',
          target: tripStop.trip,
          required: false,
        },
      ],
    },
  ] as unknown as CustomizationPatch[];
  const before = applyCustomizationPatches(base, setup);
  assert.equal(before.status, 'applied', JSON.stringify(before).slice(0, 800));
  const columns = customizationTargets(
    (before as unknown as { authored: never }).authored,
  )
    .lists.find((list) => list.surfaceId === tripStop.stopSurface)!
    .savedView!.columns.map((column) => column.columnId);
  const applied = applyCustomizationPatches(base, [
    ...setup,
    {
      kind: 'saveListView',
      surface: tripStop.stopSurface,
      label: 'My stops',
      columns,
      sort: [],
      filters: [
        {
          field: tripStop.driver,
          viewer: 'linkedRecord',
          through: tripStop.stopTrip,
        },
      ],
    } as unknown as CustomizationPatch,
  ]);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 800),
  );
  const authored = (applied as unknown as { authored: Record<string, unknown> })
    .authored;
  authored.package = base.package;
  const list = (
    normalizeApplicationPackage(authored as never) as unknown as {
      surfaces: { surfaceId: string; list?: SurfaceList }[];
    }
  ).surfaces.find(
    (surface) => surface.surfaceId === tripStop.stopSurface,
  )!.list!;
  return {
    list,
    release: nextPlatformRelease(
      JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
      authored,
      customPermissionBindings(authored),
    ),
  };
}

test('SDG-S3b: "My stops" lists the stops of the trips the person looking drives, in their company, and nothing when they may not read Trips', async () => {
  const { list, release: compiled } = mineThroughRelease();
  const viewerFilters = declaredViewerFilters(
    list.views.find((view) => view.label === 'My stops')!,
  );
  assert.deepEqual(viewerFilters, [
    {
      fieldId: tripStop.driver,
      operand: CONTEXT_OPERAND_IDS.currentRecord,
      through: {
        relationId: tripStop.stopTrip,
        queryId: `${NS}:query.custom_trip_list`,
      },
    },
  ]);
  const world = (await worlds.fresh('mine-through-link', compiled)) as World;
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  try {
    const [tenant, environment, principal, activated] =
      await world.runtime.entry.run(MANAGER, async (view) => [
        view.tenantId,
        view.environmentId,
        view.principalId,
        parsePinnedOperationCatalog(view.projections.operation.payload).some(
          (operation) =>
            operation.operationId === `${NS}:operation.custom_stop_create`,
        ),
      ]);
    // The release repository asks the query reader as the compiler did.
    assert.ok(
      activated,
      'S3b-C4: the release with a "mine through a link" view was not activated',
    );
    await admin.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,'Ana Ruiz','attended','active') ON CONFLICT DO NOTHING`,
      [tenant, environment, principal, randomBytes(32)],
    );
    const worker = async (name: string) => {
      const recordId = randomUUID();
      const made = await world.invoke('party_create', {
        recordId,
        values: {
          [`${NS}:field.party_name`]: name,
          [`${NS}:field.party_number`]: `D-${recordId.slice(0, 8)}`,
        },
        relations: {},
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const role = await world.invoke('party_role_create', {
        recordId: randomUUID(),
        values: {
          [`${NS}:field.party_role_kind`]: `${NS}:option.worker`,
          [`${NS}:field.party_role_status`]: `${NS}:option.active`,
        },
        relations: { [`${NS}:relation.party_role_party`]: recordId },
      });
      assert.equal(role.outcome, 'succeeded', JSON.stringify(role));
      return recordId;
    };
    const driverA = await worker('Driver A');
    const driverB = await worker('Driver B');
    const linkTo = async (record: string) => {
      await admin.query(
        `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$3
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`,
        [tenant, environment, principal],
      );
      await admin.query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
         VALUES($1,$2,$3,$4,$5,$3)`,
        [tenant, environment, principal, `${NS}:entity.party`, record],
      );
    };
    const secondCompany = randomUUID();
    const company = await world.invoke('legal_entity_create', {
      recordId: secondCompany,
      values: {
        [`${NS}:field.legal_entity_code`]: `S3B-${secondCompany.slice(0, 4)}`,
        [`${NS}:field.legal_entity_name`]: 'Second company',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
    const over = (legalEntity: string) =>
      worldOver(
        world.runtime,
        world.databaseName,
        world.databaseUrl,
        world.tenantSlug,
        legalEntity,
      );
    const trip = async (
      name: string,
      driver: string | null,
      legalEntity: string = COMPANY,
    ) =>
      (
        await over(legalEntity).create(
          'custom_trip',
          { name },
          driver ? { driver } : {},
        )
      ).recordId;
    const stop = async (
      name: string,
      onTrip: string | null,
      legalEntity: string = COMPANY,
    ) =>
      (
        await over(legalEntity).create(
          'custom_stop',
          { name },
          onTrip ? { trip: onTrip } : {},
        )
      ).recordId;
    const tripA = await trip('Trip A', driverA);
    const tripB = await trip('Trip B', driverB);
    const tripNobody = await trip('Trip unassigned', null);
    const ofA = [await stop('A one', tripA), await stop('A two', tripA)];
    const ofB = await stop('B one', tripB);
    const unassigned = await stop('On an unassigned trip', tripNobody);
    const loose = await stop('No trip', null);
    const tripAElsewhere = await trip(
      'Trip A elsewhere',
      driverA,
      secondCompany,
    );
    const elsewhere = await stop('A elsewhere', tripAElsewhere, secondCompany);
    const read = async (
      extra: Record<string, unknown>,
      legalEntity: string = COMPANY,
    ) =>
      world.runtime.entry.run(MANAGER, async (view) =>
        world.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${NS}:query.custom_stop_list`,
          arguments: {
            includeArchived: false,
            [`${NS}:parameter.custom_stop_list_legal_entity_scope`]:
              legalEntity,
            list: {
              cursor: null,
              matchMode: 'substring',
              pageSize: 50,
              relationLabels: [],
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              search: '',
              sort: [],
              ...extra,
            },
          },
        }),
      );
    const ids = (result: Awaited<ReturnType<typeof read>>) =>
      result.records.map((row) => row.recordId).sort();
    await linkTo(driverA);
    const all = ids(await read({}));
    assert.ok(
      [...ofA, ofB, unassigned, loose].every((id) => all.includes(id)),
      'the list without the view lost rows',
    );
    const forA = await read({ viewerFilters });
    assert.deepEqual(
      ids(forA),
      [...ofA].sort(),
      'S3b-C3: "My stops" showed a stop of a trip another driver drives',
    );
    assert.deepEqual(forA.listCoverage?.viewer, { linked: true });
    assert.ok(
      !JSON.stringify(forA.listCoverage).includes(driverA),
      'the resolved driver leaked into the list answer',
    );
    // The tab count follows the same join.
    const counted = await read({
      viewCounts: [
        { viewId: `${NS}:view.my_stops`, filters: [], viewerFilters },
      ],
    });
    assert.equal(
      counted.listCoverage?.viewCounts?.[0]?.totalCount,
      2,
      'S3b-C3: the "My stops" tab counted stops of other drivers',
    );
    // Linked to driver B, the same person sees B's stop and nothing of A's.
    await linkTo(driverB);
    assert.deepEqual(
      ids(await read({ viewerFilters })),
      [ofB],
      'S3b-C3: "My stops" did not follow the person looking',
    );
    // Another company's Trip: its stops are not shown in this company, and
    // in that company only its own stops are.
    await linkTo(driverA);
    assert.ok(!ids(forA).includes(elsewhere));
    assert.deepEqual(
      ids(await read({ viewerFilters }, secondCompany)),
      [elsewhere],
      'S3b-C2: "My stops" crossed the company boundary',
    );
    // A hop the request names that is not a to-one link of the Stop to a
    // record with a worker link is refused, never ignored.
    await assert.rejects(
      read({
        viewerFilters: [
          {
            ...viewerFilters[0],
            through: {
              relationId: tripStop.driver,
              queryId: `${NS}:query.custom_trip_list`,
            },
          },
        ],
      }),
      (error: unknown) => {
        assert.equal(
          (error as { code?: string }).code,
          'MODULE_LIST_FIELD_INVALID',
        );
        return true;
      },
    );
    // Trips read in the second company only: in this company the hop is not
    // readable, so the view is empty (decided for the companies read).
    const tripPermission = `${NS}:permission.custom_trip_read`;
    const roles = await admin.query<{ role_id: string }>(
      `SELECT DISTINCT m.role_id::text AS role_id
         FROM platform.current_policy_memberships AS m
         JOIN platform.current_policy_permission_grants AS g
           ON (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL AND g.resource_id = $4`,
      [tenant, environment, principal, tripStop.trip],
    );
    assert.ok(roles.rows.length > 0, 'the person held no Trip grant');
    const tripGrants = await admin.query<{
      permission_id: string;
    }>(
      `SELECT DISTINCT g.permission_id FROM platform.current_policy_permission_grants AS g
        WHERE (g.tenant_id, g.environment_id) = ($1, $2) AND g.resource_id = $3 AND g.revoked_at IS NULL`,
      [tenant, environment, tripStop.trip],
    );
    assert.ok(
      tripGrants.rows.some((row) => row.permission_id === tripPermission),
      JSON.stringify(tripGrants.rows),
    );
    await admin.query(
      `UPDATE platform.current_policy_permission_grants AS g
          SET revoked_at = transaction_timestamp()
         FROM platform.current_policy_memberships AS m
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
          AND m.revoked_at IS NULL
          AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
          AND g.resource_id = $4 AND g.revoked_at IS NULL`,
      [tenant, environment, principal, tripStop.trip],
    );
    const companyRole = randomUUID();
    await admin.query(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'s3b-trip-reader')`,
      [tenant, environment, companyRole],
    );
    await admin.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       VALUES($1,$2,$3,$4,$5)`,
      [tenant, environment, companyRole, tripPermission, tripStop.trip],
    );
    await admin.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
      [tenant, environment, principal, companyRole, secondCompany],
    );
    assert.deepEqual(
      ids(await read({ viewerFilters }, secondCompany)),
      [elsewhere],
      'a Trip read granted in the second company did not answer there',
    );
    const unreadable = await read({ viewerFilters });
    assert.deepEqual(
      ids(unreadable),
      [],
      'S3b-C1: a person who may not read Trips in this company saw stops through them',
    );
    // The list itself is untouched: the view only narrows.
    assert.ok(ids(await read({})).includes(ofA[0]!));
    // No Trip read anywhere: the view is empty in every company.
    await admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at = transaction_timestamp()
        WHERE (tenant_id, environment_id, role_id) = ($1, $2, $3)`,
      [tenant, environment, companyRole],
    );
    assert.deepEqual(
      ids(await read({ viewerFilters }, secondCompany)),
      [],
      'S3b-C1: a person who may not read Trips saw stops through them',
    );
  } finally {
    await admin.end();
    await world.close();
  }
});

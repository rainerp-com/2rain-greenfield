// postgres-suite: postgres-composed-advancement
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { issueFromStaffDocument } from '../helpers/staff-document-stock.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  createMaterial,
  ownerSession,
  sessionFor,
  transport,
  field,
} from '../helpers/staff-preview-client.js';
import test from 'node:test';
import {
  staffRequestEntry,
  recordStaffCustomizationProposal,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  grantPreview,
  previewPaths,
} from '../helpers/staff-builder-preview.js';
import { holding, settle, waiters } from '../helpers/write-fence-race.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { staffRefundActivePreview } from '../../packages/postgres-provider/src/staff-field-preview.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import {
  composeServingGateways,
  loadServingRelease,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { ObservabilityMetrics } from '../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';

async function insertEquivalentPatch(
  f: BrowserStaffFixture,
  actor: Parameters<typeof recordStaffCustomizationProposal>[1],
  patchId: string,
) {
  const {
    pool,
    review,
    realm: { tenantId, environmentId },
  } = f;
  assert.ok(review);
  // A caller of the database proposal function can still insert an
  // equivalent payload without passing the serialized service writer.
  const proposal = (
    await pool.query(
      `SELECT to_jsonb(p) || jsonb_build_object('payload',alternate.bytes,
               'payload_digest',encode(sha256(alternate.bytes),'hex')) AS raw
           FROM platform.customization_patches p
           CROSS JOIN LATERAL (SELECT convert_to(jsonb_set(convert_from(p.payload,'UTF8')::jsonb,
             '{field,required}', 'false')::text,'UTF8') AS bytes) alternate
          WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
      [tenantId, environmentId, patchId],
    )
  ).rows[0]!.raw;
  const alternateId = await withTrustedRequestTransaction(
    review.runtime,
    actor,
    (client) => recordStaffCustomizationProposal(client, actor, proposal),
  );
  assert.ok(alternateId && alternateId !== patchId);
  return alternateId;
}

// Compare actual physical row identities and versions, including changed rows
// whose values were put back. Exclude authentication activity and read audit.
async function snapshot({ pool, locationTable }: BrowserStaffFixture) {
  assert.match(locationTable, /^nsm_t_[a-z2-7]+$/u);
  const result: Record<string, unknown[]> = {};
  for (const name of [
    'north_star_module.' + locationTable,
    'platform.customization_patches',
    'platform.app_package_revisions',
    'platform.tenant_releases',
    'platform.tenant_release_admissions',
    'north_star_internal.module_storage_generations',
    'platform.transition_preparation_receipts',
    'platform.release_activation_preparations',
    'platform.release_activation_attempts',
    'platform.release_approvals',
    'platform.release_activation_history',
    'platform.active_release_pointers',
    'platform.current_policy_permission_grants',
    'platform.current_policy_memberships',
  ]) {
    result[name] = (
      await pool.query(
        `SELECT xmin::text, ctid::text FROM ${name} ORDER BY 1, 2`,
      )
    ).rows;
  }
  assert.ok(result['north_star_module.' + locationTable]!.length > 0);
  assert.ok(result['platform.active_release_pointers']!.length > 0);
  return result;
}

test('staff field preview requires a live environment author and a readable record and leaves no stored changes', async () => {
  await withStaffBrowser(async (f) => {
    const { pool, realm } = f;
    const session = await ownerSession(f);
    const visit = transport(f, session);
    const { record, builder } = previewPaths(f);
    const denied = async (path: string, reason: string) => {
      const page = await visit(path);
      assert.equal(page.status, 404, reason);
      assert.doesNotMatch(page.html, /previewBase|North depot/u);
    };
    const ordinary = await visit(record);
    assert.equal(
      ordinary.status,
      200,
      'staff owner could not read the test record',
    );
    assert.match(ordinary.html, /North depot/u);
    assert.doesNotMatch(
      ordinary.html,
      /location_detail_preview/u,
      'non-author was offered the preview',
    );
    await denied(builder, 'non-author opened the preview');
    const grant = await grantPreview(f, f.company);
    await denied(builder, 'company grant opened the preview');
    assert.equal((await grant.widen()).rowCount, 1);
    const allowed = await visit(record);
    assert.match(allowed.html, /location_detail_preview/u);
    const before = await snapshot(f);
    const opened = await visit(builder);
    assert.equal(
      opened.status,
      200,
      'authorized staff could not open the builder',
    );
    assert.match(opened.html, /North depot/u);
    const base = opened.html.match(
      /name="previewBase" value="([a-f0-9]{64})"/u,
    )?.[1];
    assert.ok(base);
    const form = (label = 'Dock instructions', baseValue = base) =>
      new URLSearchParams({
        _csrf: csrf(session),
        previewBase: baseValue,
        previewLabel: label,
      });
    const preview = await visit(builder, form());
    assert.equal(preview.status, 200, 'staff preview was not accepted');
    assert.match(preview.html, /Add Dock instructions as optional text/u);
    assert.doesNotMatch(
      preview.html,
      /desired_state|customize_author|app_package_revision_id/u,
    );
    assert.deepEqual(
      new Set([opened.instance, preview.instance]),
      new Set(['0', '1']),
    );
    for (const [type, description] of [
      ['text', 'text'],
      ['number', 'whole number'],
      ['date', 'date'],
      ['yesNo', 'yes or no'],
    ] as const) {
      const typed = form();
      typed.set('previewType', type);
      const result = await visit(builder, typed);
      assert.equal(result.status, 200, 'staff preview refused ' + type);
      assert.ok(
        result.html.includes(
          'Add Dock instructions as optional ' + description + ' on ',
        ),
        'preview lost the selected type ' + type,
      );
    }
    const escaped = await visit(builder, form('Dock <west>'));
    assert.equal(escaped.status, 200);
    assert.match(escaped.html, /Dock &lt;west&gt;/u);
    assert.doesNotMatch(escaped.html, /Dock <west>/u);
    const conflict = await visit(builder, form('Location name'));
    assert.equal(
      conflict.status,
      422,
      'the builder proposed an existing field',
    );
    const invalid = await visit(builder, form('  '));
    assert.equal(invalid.status, 422);
    assert.match(invalid.html, /Choose a different field name/u);
    const stale = await visit(
      builder,
      form('Dock instructions', '0'.repeat(64)),
    );
    assert.equal(stale.status, 409, 'a stale preview was offered');
    assert.doesNotMatch(stale.html, /Dock instructions/u);
    const noCsrf = form();
    noCsrf.delete('_csrf');
    const duplicate = form();
    duplicate.append('previewLabel', 'Other');
    const duplicateType = form();
    duplicateType.append('previewType', 'date');
    duplicateType.append('previewType', 'number');
    const unsupported = form();
    unsupported.set('previewType', 'currency');
    const unknown = form();
    unknown.set('previewType', 'other');
    const mixed = form();
    mixed.append('intent', 'archive');
    const mixedType = form();
    mixedType.set('previewType', 'yesNo');
    mixedType.set('intent', 'archive');
    const spoofed = form();
    spoofed.append('principalId', randomUUID());
    for (const response of [
      await visit(builder, noCsrf),
      await visit(builder, form(), { origin: 'null' }),
      await visit(builder, duplicateType),
      await visit(builder, unsupported),
      await visit(builder, unknown),
      await visit(builder, mixedType),
      await visit(builder, duplicate),
      await visit(builder, mixed),
      await visit(builder, spoofed),
      await visit(builder, form(), { 'x-rain-fragment': '1' }),
      await visit(builder, form(), {
        origin: realm.identityOrigin,
        'sec-fetch-site': 'cross-site',
      }),
      await visit(builder, form(), { 'x-tenant-id': randomUUID() }),
      await visit(builder + '&tenant_id=' + randomUUID(), form()),
      await visit(record, form()),
      await visit(builder + '&record=' + randomUUID(), form()),
    ]) {
      assert.ok(
        [400, 403, 404].includes(response.status),
        'malformed staff preview passed ' + response.status,
      );
      assert.doesNotMatch(response.html, /Dock instructions/u);
    }
    assert.deepEqual(
      await snapshot(f),
      before,
      'preview changed persistent business, grant or release rows',
    );

    // A genuine query waits for the location table with a snapshot already
    // open. Revoke the author grant before the record read can return.
    await holding(
      pool,
      (c) =>
        c.query(
          'LOCK TABLE north_star_module.' +
            f.locationTable +
            ' IN ACCESS EXCLUSIVE MODE',
        ),
      async (release) => {
        const pending = settle(visit(builder, form()));
        assert.ok(
          await waiters(pool, 1, pending),
          'the record read never reached the barrier',
        );
        const locked = await pool.query(
          "SELECT FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted",
          ['north_star_module.' + f.locationTable],
        );
        assert.equal(locked.rowCount, 1, 'wrong lock at preview barrier');
        assert.equal((await grant.revoke()).rowCount, 1);
        await release();
        const response = await pending;
        assert.ok(response.ok);
        assert.ok(
          [403, 404, 409].includes(response.value.status),
          'revoked preview escaped the snapshot',
        );
        assert.doesNotMatch(response.value.html, /Dock instructions/u);
      },
    );
    await denied(builder, 'revoked author could still preview');
    const restored = await pool.query(
      `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=NULL
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='preview-author'`,
      [realm.tenantId, realm.environmentId],
    );
    assert.equal(restored.rowCount, 1);
    assert.equal((await visit(builder)).status, 200);
    assert.equal(
      (await visit(builder, form())).status,
      409,
      'an obsolete policy revision passed the preview guard',
    );
    const removed = await pool.query(
      `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=now()
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
           AND g.permission_id='northstar.app:permission.location_read'`,
      [realm.tenantId, realm.environmentId],
    );
    assert.equal(removed.rowCount, 1);
    const noRead = await visit(builder);
    assert.ok(
      [403, 404].includes(noRead.status),
      'author access bypassed the record read',
    );
    assert.doesNotMatch(noRead.html, /previewBase|North depot/u);
  });
});

// BUILDER-REFUND-ACTIVE-1: the refund preview reads only the active, verified
// release the issued staff view pins, for a live environment author, over a
// paired Builder and record surface. It returns display fields and saves nothing.
test('staff refund preview reads the active release for a live author over a paired target and saves nothing', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const handle = await ownerSession(f);
      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const preview = staffRefundActivePreview(pool, queryGateway);
      const app = 'northstar.app:';
      const target = {
        recordSurfaceId: app + 'surface.location_detail',
        builderSurfaceId: app + 'surface.location_detail_preview',
        queryId: app + 'query.location_get',
        entityId: app + 'entity.location',
      };
      // As in the web host, one read snapshot holds each request's reads.
      const run = (t: typeof target, refund?: unknown) =>
        withReadSnapshot(pool, () =>
          entry.run({}, (view) => preview(view, t, refund)),
        );
      const ready = { status: 'ready', entityLabel: 'Location', choices: [] };

      assert.equal(await run(target), null, 'non-author saw a refund preview');
      const grant = await grantPreview(f, f.company);
      assert.equal(
        await run(target),
        null,
        'company-only author grant opened a refund preview',
      );
      assert.equal((await grant.widen()).rowCount, 1);
      const before = await snapshot(f);
      const shown = await run(target);
      assert.deepEqual(shown, ready, 'live author was refused the preview');
      assert.equal(
        await entry.run({}, (view) => preview(view, target)),
        null,
        'refund preview read outside a request snapshot',
      );
      assert.doesNotMatch(
        JSON.stringify(shown),
        /change|patch|desired_state|definition/u,
      );
      // A choice of credit outside the release's readable credits is refused
      // and shows no refund terms.
      assert.deepEqual(
        await run(target, {
          credit: app + 'entity.location',
          label: 'Refund',
          applicationLabel: 'Refund application',
          prefix: 'RF',
        }),
        { status: 'invalid', entityLabel: 'Location', choices: [] },
        'refund of an unavailable credit was previewed',
      );
      for (const [reason, mismatched] of [
        [
          'swapped surfaces',
          {
            ...target,
            recordSurfaceId: target.builderSurfaceId,
            builderSurfaceId: target.recordSurfaceId,
          },
        ],
        [
          'record surface only',
          { ...target, builderSurfaceId: target.recordSurfaceId },
        ],
        [
          'unknown builder',
          { ...target, builderSurfaceId: app + 'surface.other' },
        ],
        ['other query', { ...target, queryId: app + 'query.item_get' }],
        ['other entity', { ...target, entityId: app + 'entity.item' }],
      ] as const)
        assert.equal(
          await run(mismatched),
          null,
          'refund preview accepted a mismatched target: ' + reason,
        );
      assert.deepEqual(
        await snapshot(f),
        before,
        'refund preview changed persistent business, grant or release rows',
      );
      // A service request, not a signed-in staff member, is refused before
      // any release read, even when its principal holds a live author grant.
      const serviceRole = [tenantId, environmentId, randomUUID()];
      await f.pool.query(
        "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'service-author')",
        serviceRole,
      );
      await f.pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id)
          VALUES($1,$2,$3,gen_random_uuid(),$4,NULL)`,
        [...serviceRole, SYSTEM_EXECUTION_PRINCIPAL.principalId],
      );
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`,
        serviceRole,
      );
      const granted = await snapshot(f);
      const service = await new AuthenticatedRequestEntryAdapter(async () => ({
        tenantId,
        environmentId,
        principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
      })).enter({});
      const pointer = await readVerifiedServing(pool, service);
      assert.ok(pointer);
      const serving = await loadServingRelease(
        pool,
        service,
        pointer.releaseId,
      );
      const { policy } = composeServingGateways(
        pool,
        pool,
        service,
        serving,
        new ObservabilityMetrics(),
        {
          approvalPool: f.review.approvals,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        },
      );
      const serviceEntry = new AuthenticatedRequestRuntimeEntryAdapter(
        new AuthenticatedRequestEntryAdapter(async () => ({
          tenantId,
          environmentId,
          principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
        })),
        new PostgresRequestRuntimeViewService(pool),
        policy,
      );
      assert.equal(
        await withReadSnapshot(pool, () =>
          serviceEntry.run({}, (view) => preview(view, target)),
        ),
        null,
        'a non-staff request saw a refund preview',
      );
      assert.deepEqual(await snapshot(f), granted);

      // A withheld author grant or a retired membership closes the preview.
      assert.equal((await grant.revoke()).rowCount, 1);
      assert.equal(
        await run(target),
        null,
        'revoked author saw a refund preview',
      );
      const restore = (table: string) =>
        f.pool.query(
          `UPDATE platform.${table} AS g SET revoked_at=NULL
             FROM platform.current_policy_roles AS r
            WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2
              AND r.role_key='preview-author'`,
          [tenantId, environmentId],
        );
      assert.equal(
        (await restore('current_policy_permission_grants')).rowCount,
        1,
      );
      assert.deepEqual(await run(target), ready);
      assert.equal((await grant.retireMembership()).rowCount, 1);
      assert.equal(
        await run(target),
        null,
        'retired author membership saw a refund preview',
      );
      assert.equal((await restore('current_policy_memberships')).rowCount, 1);
      assert.deepEqual(await run(target), ready);

      // The view pins the pointer fence it was issued at. Once the pointer
      // moves on, that view has no active release left to preview.
      let issued: Parameters<typeof preview>[0] | undefined;
      await withReadSnapshot(pool, () =>
        entry.run({}, (view) => {
          issued = view;
        }),
      );
      assert.ok(issued);
      assert.deepEqual(
        await withReadSnapshot(pool, () => preview(issued!, target)),
        ready,
      );
      await f.pool.query(
        'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap',
      );
      try {
        const moved = await f.pool.query(
          `UPDATE platform.active_release_pointers SET fence = fence + 1
            WHERE tenant_id = $1 AND environment_id = $2`,
          [tenantId, environmentId],
        );
        assert.equal(moved.rowCount, 1);
      } finally {
        await f.pool.query(
          'ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap',
        );
      }
      assert.equal(
        await withReadSnapshot(pool, () => preview(issued!, target)),
        null,
        'refund preview read a stale release',
      );
    },
    { drafts: true },
  );
});

// BUILDER-REFUND-ACTIVE-1: against an active release that holds a posted
// customer receipt, the signed-in preview offers that credit only while the
// actor can read both the credit and its customer, and saves nothing.
async function publishThroughReview(
  session: Awaited<ReturnType<typeof planningSession>>,
  form: URLSearchParams,
  what: string,
) {
  const { pool, review, visit, builder, tenantId, environmentId, actor } =
    session;
  const proposal = await visit(builder, form);
  assert.equal(proposal.status, 200, 'expected a ' + what + ' preview');
  form.set('previewSave', field(proposal.html, 'previewSave'));
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'expected a saved ' + what);
  form.delete('previewSave');
  const token = field(saved.html, 'previewReview');
  form.set('previewReview', token);
  const sent = await visit(builder, form);
  assert.equal(sent.status, 200);
  assert.match(sent.html, /Sent for review/u);
  const patch = token.split('.')[0]!;
  const pending = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    [tenantId, environmentId, patch],
  );
  assert.equal(pending.rowCount, 1);
  await review.approve(pending.rows[0].terms.preparation, actor.principalId);
  assert.equal((await review.activate(patch)).status, 'activated');
  return session.active();
}

test('staff refund preview offers a posted customer credit of the active release only while both reads are live', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const session = await planningSession(f);
      const { handle, visit, builder } = session;
      const ns = 'northstar.app:';
      const order = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Dispatch orders',
          previewHeaderLink: ns + 'entity.party',
          previewHeaderLinkLabel: 'Customer',
          previewLink: ns + 'entity.item',
          previewLinkLabel: 'Product',
          previewLines: 'Entries',
          previewValue: 'Requested',
          previewType: 'exactDecimal',
          previewStock: 'demandAndTakeWithCost',
          previewStockLimit: 'Batch size',
          previewColumn1: 'Discount',
          previewFormat1: 'money',
          previewColumn2: 'Charge',
          previewFormat2: 'money',
          previewInvoice: 'Customer bill',
          previewInvoiceAmount: 'Charge',
          previewInvoicePrefix: 'CB',
        }),
        'priced order',
      );
      const grant = planGrant(f, order.permissions);
      await grant(ns + 'permission.custom_customer_bill_read');
      const paid = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Customer receipt',
          previewReceiptTarget: ns + 'entity.custom_customer_bill',
          previewReceiptPrefix: 'RC',
          previewApplication: 'Payment allocation',
          previewType: 'text',
        }),
        'customer receipt',
      );
      await planGrant(
        f,
        paid.permissions,
      )(ns + 'permission.custom_customer_receipt_read');

      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const preview = staffRefundActivePreview(pool, queryGateway);
      const target = {
        recordSurfaceId: ns + 'surface.location_detail',
        builderSurfaceId: ns + 'surface.location_detail_preview',
        queryId: ns + 'query.location_get',
        entityId: ns + 'entity.location',
      };
      const run = (refund?: unknown) =>
        withReadSnapshot(pool, () =>
          entry.run({}, (view) => preview(view, target, refund)),
        );
      const credit = ns + 'entity.custom_customer_receipt';
      const refund = {
        credit,
        label: 'Customer refund',
        applicationLabel: 'Refund application',
        prefix: 'RF',
      };

      const before = await snapshot(f);
      const offered = await run();
      assert.ok(offered && offered.status === 'ready');
      assert.deepEqual(
        offered.choices.map((choice) => [choice.credit, choice.label]),
        [[credit, 'Customer receipt']],
        'the posted customer receipt was not offered for a refund',
      );
      const shown = await run(refund);
      assert.ok(shown && shown.status === 'preview', 'no refund preview');
      assert.deepEqual(
        'refund' in shown && shown.refund,
        {
          label: 'Customer refund',
          applicationLabel: 'Refund application',
          prefix: 'RF',
          credit,
          creditLabel: 'Customer receipt',
          customerLabel: offered.choices[0]!.customerLabel,
          debitRoleId: 'northstar.ledger:role.receivable',
          creditRoleId: 'northstar.ledger:role.cash',
        },
        'refund preview lost the cash direction or the selected credit',
      );
      assert.deepEqual(Object.keys(shown).sort(), [
        'choices',
        'entityLabel',
        'refund',
        'status',
      ]);
      assert.doesNotMatch(
        JSON.stringify(shown),
        /patch|desired_state|"change"|definition|postings/u,
        'refund preview exposed the customization change',
      );
      assert.deepEqual(
        await snapshot(f),
        before,
        'a successful refund preview changed stored rows',
      );
      assert.equal((await session.active()).release, paid.release);

      // Withhold the read of the credit, then of its customer.
      const read = async (permission: string, enabled: boolean) => {
        const result = await f.pool.query(
          `UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$4`,
          [tenantId, environmentId, enabled, ns + 'permission.' + permission],
        );
        assert.ok((result.rowCount ?? 0) >= 1, 'no grant of ' + permission);
      };
      for (const permission of ['custom_customer_receipt_read', 'party_read']) {
        await read(permission, false);
        assert.deepEqual(
          (await run())?.choices,
          [],
          'refund offered a credit without ' + permission,
        );
        assert.equal(
          (await run(refund))?.status,
          'invalid',
          'refund previewed a credit without ' + permission,
        );
        await read(permission, true);
        assert.equal((await run(refund))?.status, 'preview');
      }
    },
    { drafts: true },
  );
});

test('staff save records exactly the reviewed field once across hosts without publishing', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm } = f;
      const session = await ownerSession(f);
      const visit = transport(f, session);
      const { builder, record } = previewPaths(f);
      const grant = await grantPreview(f);
      const label = 'Dock instructions';
      const preview = async () => {
        const opened = await visit(builder);
        assert.equal(opened.status, 200);
        assert.doesNotMatch(opened.html, /name="previewSave"/u);
        const base = opened.html.match(
          /name="previewBase" value="([a-f0-9]{64})"/u,
        )?.[1];
        assert.ok(base);
        const form = new URLSearchParams({
          _csrf: csrf(session),
          previewBase: base,
          previewLabel: label,
        });
        const reviewed = await visit(builder, form);
        assert.equal(reviewed.status, 200);
        assert.match(reviewed.html, /Add Dock instructions as optional text/u);
        const token = reviewed.html.match(
          /name="previewSave" value="([a-f0-9]{64})"/u,
        )?.[1];
        assert.ok(token, 'staff preview did not offer a signed save');
        form.set('previewSave', token);
        return { form, token, instance: reviewed.instance };
      };

      const before = await snapshot(f);
      const first = await preview();
      const tampered = new URLSearchParams(first.form);
      tampered.set(
        'previewSave',
        (first.token[0] === '0' ? '1' : '0') + first.token.slice(1),
      );
      const bad = await visit(builder, tampered);
      assert.equal(bad.status, 409, 'tampered save token accepted');
      const altered = new URLSearchParams(first.form);
      altered.set('previewLabel', 'Different field');
      assert.equal(
        (await visit(builder, altered)).status,
        409,
        'changed field accepted with the original save token',
      );
      const changedType = new URLSearchParams(first.form);
      changedType.set('previewType', 'date');
      assert.equal(
        (await visit(builder, changedType)).status,
        409,
        'save accepted a changed field type',
      );
      const noCsrf = new URLSearchParams(first.form);
      noCsrf.delete('_csrf');
      const duplicate = new URLSearchParams(first.form);
      duplicate.append('previewSave', first.token);
      const forged = new URLSearchParams(first.form);
      forged.set('entity', 'northstar.app:entity.party');
      for (const response of [
        await visit(builder, noCsrf),
        await visit(builder, duplicate),
        await visit(builder, forged),
        await visit(builder, first.form, { 'x-rain-fragment': '1' }),
        await visit(record, first.form),
      ]) {
        assert.ok(
          [400, 403, 404, 409].includes(response.status),
          'untrusted save reached the writer',
        );
      }
      assert.deepEqual(
        await snapshot(f),
        before,
        'preview or refused save wrote a proposal',
      );
      assert.equal((await grant.revoke()).rowCount, 1);
      const revoked = await snapshot(f);
      assert.ok(
        [403, 404, 409].includes((await visit(builder, first.form)).status),
        'revoked author saved a preview',
      );
      assert.deepEqual(
        await snapshot(f),
        revoked,
        'revoked save changed persistent rows',
      );
      const restored = await pool.query(
        `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=NULL
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='preview-author'`,
        [realm.tenantId, realm.environmentId],
      );
      assert.equal(restored.rowCount, 1);
      const original = await snapshot(f);
      assert.equal(
        (await visit(builder, first.form)).status,
        409,
        'an old preview survived grant rotation',
      );
      const current = await preview();
      assert.deepEqual(
        await snapshot(f),
        original,
        'preview saved a draft without explicit submission',
      );
      const saved = await visit(builder, current.form);
      assert.equal(saved.status, 200, 'staff proposal was not saved');
      assert.match(saved.html, /Draft saved for review/u);
      assert.match(saved.html, /Nothing has been published/u);
      assert.doesNotMatch(saved.html, /name="previewSave"/u);
      const once = await snapshot(f);
      const retry = await visit(builder, current.form);
      assert.equal(retry.status, 200);
      assert.match(retry.html, /Draft already saved/u);
      assert.notEqual(
        saved.instance,
        current.instance,
        'save stayed on the preview host',
      );
      assert.notEqual(
        retry.instance,
        saved.instance,
        'retry stayed on the saving host',
      );
      assert.deepEqual(await snapshot(f), once, 'retry rewrote the proposal');
      for (const [table, rows] of Object.entries(original)) {
        if (
          [
            'platform.customization_patches',
            'platform.app_package_revisions',
            'platform.tenant_releases',
          ].includes(table)
        )
          continue;
        assert.deepEqual(once[table], rows, 'saving changed ' + table);
      }
      assert.equal(once['platform.customization_patches']!.length, 1);
      const savedPatch = await pool.query(
        `SELECT patch.channel, convert_from(patch.payload, 'UTF8')::jsonb AS payload,
              patch.authored_by = staff.principal_id AS by_session,
              patch.parent_revision_id = live.app_package_revision_id AS on_current,
              patch.resulting_release_id <> live.release_id AS separate_release,
              field->>'presence' AS presence, field->'fieldType'->>'kind' AS field_type
         FROM platform.customization_patches patch
         JOIN platform.staff_sessions staff USING (tenant_id, environment_id)
         JOIN platform.active_release_pointers pointer USING (tenant_id, environment_id)
         JOIN platform.tenant_releases live
           ON live.tenant_id=pointer.tenant_id AND live.environment_id=pointer.environment_id
          AND live.release_id=pointer.release_id
         JOIN platform.app_package_revisions revision
           ON revision.tenant_id=patch.tenant_id AND revision.revision_id=patch.resulting_revision_id
         CROSS JOIN LATERAL jsonb_array_elements(convert_from(revision.desired_state, 'UTF8')::jsonb->'fields') field
        WHERE patch.tenant_id=$1 AND patch.environment_id=$2 AND staff.application_digest=$3
          AND field->>'label'=$4 AND field->'entity'->>'targetId'='northstar.app:entity.location'`,
        [realm.tenantId, realm.environmentId, digest(session), label],
      );
      assert.deepEqual(savedPatch.rows, [
        {
          channel: 'visualBuilder',
          payload: {
            kind: 'addField',
            entity: 'northstar.app:entity.location',
            field: { type: 'text', label },
            screens: 'record',
          },
          by_session: true,
          on_current: true,
          separate_release: true,
          presence: 'optional',
          field_type: 'textFieldType',
        },
      ]);
      const live = await visit(record);
      assert.equal(live.status, 200);
      assert.match(live.html, /North depot/u);
      assert.doesNotMatch(
        live.html,
        /Dock instructions/u,
        'the draft appeared on the live record',
      );

      // Preparing a human review is a separate command. Its caller must
      // own the proposal, even when another author has the same grant.
      const review = f.review;
      assert.ok(review);
      const draft = review.saved();
      assert.ok(draft);
      const { tenantId, environmentId } = realm;
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      const other = randomUUID();
      await pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Other author','attended','active')",
        [tenantId, environmentId, other, randomBytes(32)],
      );
      const joined = await pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         SELECT tenant_id,environment_id,role_id,gen_random_uuid(),$3
           FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key='preview-author'`,
        [tenantId, environmentId, other],
      );
      assert.equal(joined.rowCount, 1);
      const otherActor = await enter(await sessionFor(f, other));
      const actor = await enter(session);
      const base = await readVerifiedServing(review.runtime, actor);
      assert.ok(base);
      const beforeReview = await snapshot(f);
      // Verification creates and archives probe records in the same tables.
      // Keep every original physical version, including already archived rows.
      // Only new, archived probes may remain after verification returns.
      const locations = async () =>
        (
          await pool.query<{
            record_id: string;
            archived: boolean;
            xmin: string;
            ctid: string;
          }>(
            `SELECT record_id, archived_at IS NOT NULL AS archived, xmin::text, ctid::text
           FROM north_star_module.${f.locationTable}
          WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id`,
            [tenantId, environmentId],
          )
        ).rows;
      const originalLocations = await locations();
      const originalIds = new Set(
        originalLocations.map((row) => row.record_id),
      );
      assert.ok(
        originalLocations.some(
          (row) => row.record_id === f.locationId && !row.archived,
        ),
      );
      const wrongAuthor = () =>
        assert.rejects(
          review.prepare(draft.patchId, otherActor, base),
          {
            code: 'CUSTOMIZE_CHANGE_NOT_FOUND',
          },
          'another author submitted the field',
        );
      const stale = async () => {
        for (const generation of [
          { ...base, pointerId: randomUUID() },
          { ...base, releaseId: randomUUID() },
          { ...base, fence: base.fence - 1 },
        ]) {
          await assert.rejects(
            review.prepare(draft.patchId, actor, generation),
            { code: 'CUSTOMIZE_DRAFT_STALE' },
            'a stale release reached review',
          );
        }
      };
      await wrongAuthor();
      await stale();
      assert.deepEqual(
        await snapshot(f),
        beforeReview,
        'refused preparation wrote rows',
      );

      const prepare = () => review.prepare(draft.patchId, actor, base);
      const prepared = await prepare();
      assert.equal(prepared.status, 'prepared');
      const terms = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS review
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3`,
        [tenantId, environmentId, draft.releaseId],
      );
      assert.equal(terms.rowCount, 1);
      const persisted = terms.rows[0].review;
      assert.ok(persisted);
      assert.equal(persisted.preparation, prepared.preparationId);
      assert.equal(persisted.candidate, draft.releaseId);
      assert.equal(persisted.root, draft.releaseRoot);
      assert.equal(persisted.source, base.releaseId);
      assert.equal(persisted.pointer, base.pointerId);
      assert.equal(persisted.fence, String(base.fence));
      assert.equal(persisted.diff, draft.renderedDiff);
      assert.equal(persisted.diffDigest, draft.canonicalDiffDigest);
      assert.equal(persisted.renderedDiffDigest, draft.renderedDigest);
      assert.equal(persisted.patches.length, 1);
      assert.equal(persisted.patches[0].patch, draft.patchId);
      assert.equal(persisted.patches[0].author, actor.principalId);
      assert.deepEqual(
        persisted.patches[0].change,
        savedPatch.rows[0]!.payload,
      );
      const pending = await snapshot(f);
      const afterLocations = await locations();
      assert.deepEqual(
        afterLocations.filter(
          (row) => originalIds.has(row.record_id) || !row.archived,
        ),
        originalLocations,
        'preparing a review changed live locations',
      );
      for (const table of [
        'platform.customization_patches',
        'platform.release_activation_attempts',
        'platform.release_approvals',
        'platform.release_activation_history',
        'platform.active_release_pointers',
      ])
        assert.deepEqual(
          pending[table],
          beforeReview[table],
          'preparing a review changed ' + table,
        );
      await wrongAuthor();
      await stale();
      assert.deepEqual(await prepare(), prepared);
      assert.deepEqual(await snapshot(f), pending, 'review retry wrote rows');
      // A different payload can produce the same compiled release. Its
      // author must not join the already submitted staff decision terms.
      const alias = await review.draft(
        {
          ...savedPatch.rows[0]!.payload,
          field: { type: 'text', label, required: false },
        },
        otherActor,
        base,
      );
      assert.equal(
        alias.status,
        'refused',
        'a second author joined a submitted release',
      );
      assert.equal(alias.code, 'CUSTOMIZE_RELEASE_REVISION_CONFLICT');
      assert.deepEqual(
        await snapshot(f),
        pending,
        'an alias changed the submitted decision',
      );
      const termsFor = [tenantId, environmentId, prepared.preparationId];
      const readTerms = `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS review,
                north_star_internal.staff_release_terms($1,$2,$3,'release') AS ordinary`;
      // Even a valid upgrade for this same release must not take over an
      // existing field decision. Roll it back to probe aliases independently.
      const probe = await pool.connect();
      try {
        await probe.query('BEGIN');
        const inserted = await probe.query(
          `INSERT INTO platform.customization_upgrades
             (tenant_id,environment_id,upgrade_id,source_release_id,base_release_id,candidate_release_id,
              candidate_revision_id,payload,payload_digest,authored_by,compiler_acknowledgement)
           SELECT p.tenant_id,p.environment_id,gen_random_uuid(),$4,$4,p.resulting_release_id,
                  p.resulting_revision_id,v.payload,encode(sha256(v.payload),'hex'),p.authored_by,p.compiler_acknowledgement
             FROM platform.customization_patches p
             CROSS JOIN LATERAL (SELECT convert_to(jsonb_build_object(
               'version','northstar.customization-upgrade/v1','sourceReleaseId',$4::uuid,'baseReleaseId',$4::uuid,
               'candidateReleaseId',p.resulting_release_id,'candidateRevisionId',p.resulting_revision_id,
               'patchIds',jsonb_build_array(p.patch_id))::text,'UTF8') AS payload) v
            WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.patch_id=$3`,
          [tenantId, environmentId, draft.patchId, base.releaseId],
        );
        assert.equal(inserted.rowCount, 1);
        const changed = (await probe.query(readTerms, termsFor)).rows[0]!;
        assert.equal(
          changed.review,
          null,
          'a later upgrade took over a submitted field',
        );
        assert.equal(changed.ordinary, null);
      } finally {
        await probe.query('ROLLBACK');
        probe.release();
      }
      assert.deepEqual(
        (await pool.query(readTerms, termsFor)).rows[0]!.review,
        persisted,
      );
      await insertEquivalentPatch(f, otherActor, draft.patchId);
      const ambiguous = await pool.query(readTerms, termsFor);
      assert.equal(
        ambiguous.rows[0]!.review,
        null,
        'a direct SQL alias joined the decision',
      );
      assert.equal(ambiguous.rows[0]!.ordinary, null);
      await assert.rejects(prepare(), { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' });
      assert.equal((await grant.revoke()).rowCount, 1);
      const afterRevoke = await snapshot(f);
      await assert.rejects(prepare(), /customization author grant required/);
      assert.deepEqual(
        await snapshot(f),
        afterRevoke,
        'revoked retry wrote rows',
      );
    },
    { drafts: true },
  );
});

function locationText(label: string) {
  return {
    kind: 'addField',
    entity: 'northstar.app:entity.location',
    screens: 'record',
    field: { type: 'text', label },
  } as const;
}

// Row snapshots alone miss a second staging attempt that rolls back on
// catalog drift. A sequence in the disposable database survives rollback.
async function observeStaging({ pool }: BrowserStaffFixture) {
  await pool.query(`
    CREATE SEQUENCE north_star_internal.staging_attempts;
    CREATE FUNCTION north_star_internal.observe_staging() RETURNS trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
      BEGIN PERFORM nextval('north_star_internal.staging_attempts'); RETURN NEW; END $$;
    CREATE TRIGGER observe_staging BEFORE INSERT ON north_star_internal.module_storage_generations
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.observe_staging()`);
  return async () =>
    assert.deepEqual(
      (
        await pool.query(
          'SELECT is_called, last_value::int FROM north_star_internal.staging_attempts',
        )
      ).rows,
      [{ is_called: true, last_value: 1 }],
      'expected one storage staging attempt',
    );
}

test('a cut after staging cannot leave a staff decision or duplicate a generation', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const handle = await ownerSession(f);
      await grantPreview(f);
      const actor = await staffRequestEntry(review.runtime, () => ({
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = await readVerifiedServing(review.runtime, actor);
      assert.ok(base);
      // The proposal writer also serves other tools. A valid change set
      // owned by this author is insufficient to use the Builder review path.
      const unrelated = await review.draft(
        {
          kind: 'changeSet',
          patches: [locationText('Contact note'), locationText('Pickup note')],
        },
        actor,
        base,
      );
      assert.equal(unrelated.status, 'drafted');
      const beforeUnrelated = await snapshot(f);
      await assert.rejects(
        review.prepare(unrelated.patchId, actor, base),
        { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' },
        'unrelated change set reached review',
      );
      assert.deepEqual(
        await snapshot(f),
        beforeUnrelated,
        'unrelated draft staged storage',
      );
      // Force a real interruption after committed storage preparation. The
      // final transaction rolls back its receipt and preparation together.
      const next = await review.draft(
        locationText('Second delivery note'),
        actor,
        base,
      );
      assert.equal(next.status, 'drafted');
      const other = await review.draft(
        locationText('Dispatch note'),
        actor,
        base,
      );
      assert.equal(other.status, 'drafted');
      assert.notEqual(other.releaseId, next.releaseId);
      const submitNext = () => review.prepare(next.patchId, actor, base);
      const assertStagedOnce = await observeStaging(f);
      const beforeCut = await snapshot(f);
      await pool.query(`
        CREATE FUNCTION north_star_internal.stop_test_review() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'test cut after storage'; END $$;
        CREATE TRIGGER stop_test_review BEFORE INSERT ON platform.release_activation_preparations
          FOR EACH ROW EXECUTE FUNCTION north_star_internal.stop_test_review()`);
      try {
        await assert.rejects(submitNext(), /test cut after storage/);
      } finally {
        await pool.query(
          'DROP TRIGGER stop_test_review ON platform.release_activation_preparations',
        );
      }
      const cut = await snapshot(f);
      const generations = 'north_star_internal.module_storage_generations';
      assert.equal(
        cut[generations]!.length,
        beforeCut[generations]!.length + 1,
      );
      for (const table of [
        'platform.transition_preparation_receipts',
        'platform.release_activation_preparations',
        'platform.release_approvals',
        'platform.release_activation_attempts',
        'platform.active_release_pointers',
      ])
        assert.deepEqual(
          cut[table],
          beforeCut[table],
          table + ' changed across a failed submission',
        );
      await assert.rejects(
        submitNext(),
        /interrupted review needs recovery/,
        'interrupted staging was repeated',
      );
      await assert.rejects(
        review.prepare(other.patchId, actor, base),
        /interrupted review needs recovery/,
        'a different field staged over an interrupted generation',
      );
      await assertStagedOnce();
      assert.deepEqual(
        await snapshot(f),
        cut,
        'retry wrote over an interrupted generation',
      );
    },
    { drafts: true },
  );
});

test('a separate passkey reviewer approves one pending field and activation changes the signed-in record', () =>
  publishStaffField('uninterrupted'));

test('the approved field resumes after storage commits and before the verifier swaps releases', () =>
  publishStaffField('interrupted'));

async function publishLinkedDocument(
  f: BrowserStaffFixture,
  handle: string,
  author: string,
  withCost: boolean,
) {
  const { pool, realm, review } = f;
  assert.ok(review);
  const { builder, record } = previewPaths(f);
  const visit = transport(f, handle);
  const itemId = await createMaterial(f, handle);
  const item = 'northstar.app:entity.item';
  const offersItem = (html: string) =>
    html
      .match(/<select name="previewLink">([\s\S]*?)<\/select>/u)?.[1]
      ?.includes('value="' + item + '"') ?? false;
  const itemRead = async (enabled: boolean) => {
    const result = await pool.query(
      `UPDATE platform.current_policy_permission_grants AS g
         SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
         FROM platform.current_policy_roles AS r
        WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
          AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
          AND g.permission_id='northstar.app:permission.item_read'`,
      [realm.tenantId, realm.environmentId, enabled],
    );
    assert.equal(result.rowCount, 1);
  };
  // Read a new preview base after each permission change. A stale base would
  // hide whether the Builder checked the target at all.
  await itemRead(false);
  const denied = await visit(builder);
  assert.equal(denied.status, 200);
  assert.ok(!offersItem(denied.html), 'unreadable Item was offered');
  const form = new URLSearchParams({
    _csrf: csrf(handle),
    previewBase: field(denied.html, 'previewBase'),
    previewLabel: 'Work log',
    previewLink: item,
    previewLinkLabel: 'Material',
    previewLines: 'Entries',
    previewValue: 'Units',
    previewColumn1: 'Resource',
    previewFormat1: 'code',
    previewColumn2: 'Measure',
    previewFormat2: 'shortCode',
    previewColumn3: 'Amount',
    previewFormat3: 'exactDecimal',
    previewType: 'number',
  });
  const unavailable = await visit(builder, form);
  assert.equal(
    unavailable.status,
    422,
    'accepted a link to an unreadable record type',
  );
  assert.doesNotMatch(unavailable.html, /name="previewSave"/u);
  await itemRead(true);
  const opened = await visit(builder);
  assert.equal(opened.status, 200);
  assert.ok(
    offersItem(opened.html),
    'readable Item not offered as a line reference',
  );
  form.set('previewBase', field(opened.html, 'previewBase'));
  const before = await snapshot(f);
  // An unsupported value reaches form validation. Unknown keys fail
  // earlier, when the signed-in transport checks the form allowlist.
  for (const [key, value, status] of [
    ['previewFormat1', 'number', 400],
    ['previewColumn4', 'Extra', 403],
  ] as const) {
    const invalid = new URLSearchParams(form);
    invalid.set(key, value);
    assert.equal(
      (await visit(builder, invalid)).status,
      status,
      'unoffered line option reached the Builder: ' + key,
    );
  }
  const incomplete = new URLSearchParams(form);
  incomplete.delete('previewFormat2');
  assert.equal(
    (await visit(builder, incomplete)).status,
    400,
    'accepted an unpaired column',
  );
  const preview = await visit(builder, form);
  assert.equal(preview.status, 200, 'linked document preview failed');
  assert.equal(field(preview.html, 'previewLink'), item);
  assert.equal(field(preview.html, 'previewLinkLabel'), 'Material');
  // A link alone does not opt into stock. A new preview binds the owner's
  // explicit choice before either save or submission accepts it.
  assert.match(
    preview.html,
    /<select name="previewStock"><option value="off" selected>.*value="take".*value="valued"/u,
  );
  assert.doesNotMatch(preview.html, /type="hidden" name="previewStock"/u);
  const linkOnly = field(preview.html, 'previewSave');
  form.set('previewStock', 'take');
  const stockPreview = await visit(builder, form);
  assert.equal(stockPreview.status, 200, 'stock-enabled line preview failed');
  assert.match(
    stockPreview.html,
    /type="hidden" name="previewStock" value="take"/u,
  );
  const stockSave = field(stockPreview.html, 'previewSave');
  const valued = new URLSearchParams(form);
  valued.set('previewStock', 'valued');
  const valuedPreview = await visit(builder, valued);
  assert.equal(valuedPreview.status, 200, 'valued line preview refused');
  assert.match(
    valuedPreview.html,
    /type="hidden" name="previewStock" value="valued"/u,
  );
  assert.notEqual(
    field(valuedPreview.html, 'previewSave'),
    stockSave,
    'cost method was absent from the signed proposal',
  );
  assert.notEqual(
    stockSave,
    linkOnly,
    'stock choice did not change the reviewed proposal',
  );
  if (withCost) form.set('previewStock', 'valued');
  form.set(
    'previewSave',
    withCost ? field(valuedPreview.html, 'previewSave') : stockSave,
  );
  const withoutStock = async (step: 'save' | 'review') => {
    const changed = new URLSearchParams(form);
    changed.set('previewStock', withCost ? 'take' : 'valued');
    assert.equal(
      (await visit(builder, changed)).status,
      409,
      step + ' accepted a different cost method',
    );
    changed.delete('previewStock');
    assert.equal(
      (await visit(builder, changed)).status,
      409,
      step + ' accepted the removal of stock from the reviewed change',
    );
  };
  await withoutStock('save');
  const forged = new URLSearchParams(form);
  forged.set('previewLink', 'northstar.app:entity.unknown');
  assert.equal(
    (await visit(builder, forged)).status,
    403,
    'saved a line reference to an unoffered target',
  );
  const renamed = new URLSearchParams(form);
  renamed.set('previewLines', 'Details');
  assert.equal(
    (await visit(builder, renamed)).status,
    409,
    'save accepted a different line table',
  );
  assert.deepEqual(await snapshot(f), before, 'preview changed stored data');

  const reformatted = new URLSearchParams(form);
  reformatted.set('previewFormat1', 'shortCode');
  assert.equal(
    (await visit(builder, reformatted)).status,
    409,
    'save accepted a changed line format',
  );
  // Revoke only the linked record read after the host's last form check.
  // The proposal and review writers must both see that the choice is stale.
  const interrupt = async (action: 'save' | 'submit') => {
    const table =
      action === 'save'
        ? 'platform.customization_patches'
        : 'platform.release_activation_preparations';
    const original = (await snapshot(f))[table];
    let called = false;
    review.beforeWriter = async (actual) => {
      assert.equal(actual, action);
      called = true;
      await itemRead(false);
    };
    try {
      const result = await visit(builder, form);
      assert.ok(called, 'the permission change never reached the writer');
      assert.equal(
        result.status,
        409,
        'writer accepted stale line access at ' + action,
      );
      assert.deepEqual(
        (await snapshot(f))[table],
        original,
        'stale line access wrote ' + table,
      );
    } finally {
      delete review.beforeWriter;
      await itemRead(true);
    }
    form.delete('previewReview');
    form.delete('previewSave');
    form.set('previewBase', field((await visit(builder)).html, 'previewBase'));
    const fresh = await visit(builder, form);
    assert.equal(fresh.status, 200);
    form.set('previewSave', field(fresh.html, 'previewSave'));
  };
  await interrupt('save');
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'linked document save failed');
  const token = field(saved.html, 'previewReview');
  const patchId = token.split('.')[0];
  assert.ok(patchId);
  const ids = [realm.tenantId, realm.environmentId, patchId];
  const header = 'northstar.app:entity.custom_work_log';
  const lines = header + '_lines';
  const stock = deriveLineStockIds(lines);
  const expected = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Work log',
        fields: [{ label: 'Name', type: 'text', required: true }],
        companyOwnership: 'entityOwned',
        companyAccessIndex: 'scopeRecordId/v1',
      },
      {
        kind: 'addLink',
        entity: header,
        label: 'Location',
        target: 'northstar.app:entity.location',
        required: true,
      },
      {
        kind: 'addLineTable',
        entity: header,
        label: 'Entries',
        fields: [
          { label: 'Description', type: 'text', required: true },
          { label: 'Units', type: 'number' },
          {
            label: 'Resource',
            type: 'code',
            maximumLength: 80,
            required: true,
          },
          { label: 'Measure', type: 'code', maximumLength: 32, required: true },
          {
            label: 'Amount',
            type: 'exactDecimal',
            precision: 38,
            scale: 18,
            required: true,
          },
        ],
      },
      {
        kind: 'addLink',
        entity: lines,
        target: item,
        label: 'Material',
        required: true,
      },
      {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: header,
        lines: 'northstar.app:relation.custom_work_log_lines_parent',
        item: 'northstar.app:relation.custom_work_log_lines_material',
        quantity: 'northstar.app:field.custom_work_log_lines_units',
        location: {
          on: 'header',
          link: 'northstar.app:relation.custom_work_log_location',
        },
        take: { when: 'button' },
        returnPanel: true,
        costing: withCost ? 'withCost' : 'quantityOnly',
        putBackOn: [],
        ids: stock,
      },
    ],
  };
  const draft = await pool.query(
    `SELECT convert_from(p.payload,'UTF8')::jsonb AS change, p.resulting_release_id AS candidate
       FROM platform.customization_patches p
       JOIN platform.active_release_pointers a USING (tenant_id,environment_id)
       JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id) =
         (a.tenant_id,a.environment_id,a.release_id)
      WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.patch_id=$3
        AND p.channel='visualBuilder' AND p.parent_revision_id=r.app_package_revision_id
        AND p.resulting_release_id<>r.release_id`,
    ids,
  );
  assert.equal(draft.rowCount, 1);
  assert.deepEqual(
    draft.rows[0].change,
    expected,
    'wrong linked document saved',
  );
  const savedOnly = await snapshot(f);
  const preparations = 'platform.release_activation_preparations';
  assert.deepEqual(savedOnly[preparations], before[preparations]);
  form.delete('previewSave');
  form.set('previewReview', token);
  await withoutStock('review');
  const changed = new URLSearchParams(form);
  changed.set('previewValue', 'Count');
  assert.equal(
    (await visit(builder, changed)).status,
    409,
    'review accepted a different line field',
  );
  assert.deepEqual(await snapshot(f), savedOnly, 'refused review wrote rows');

  const relabeled = new URLSearchParams(form);
  relabeled.set('previewLinkLabel', 'Supplies');
  assert.equal(
    (await visit(builder, relabeled)).status,
    409,
    'review accepted a different line reference',
  );
  const reordered = new URLSearchParams(form);
  reordered.set('previewColumn1', 'Measure');
  reordered.set('previewColumn2', 'Resource');
  assert.equal(
    (await visit(builder, reordered)).status,
    409,
    'review accepted different line labels',
  );
  await interrupt('submit');
  const again = await visit(builder, form);
  assert.equal(again.status, 200);
  const newToken = field(again.html, 'previewReview');
  assert.equal(
    newToken.split('.')[0],
    patchId,
    'a fresh permission check created a second draft',
  );
  form.delete('previewSave');
  form.set('previewReview', newToken);
  const sent = await visit(builder, form);
  assert.equal(sent.status, 200, 'linked document submission failed');
  assert.match(sent.html, /Sent for review/u);
  const pending = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    ids,
  );
  assert.equal(pending.rowCount, 1, 'expected one linked document review');
  const terms = pending.rows[0].terms;
  assert.ok(terms);
  assert.equal(terms.candidate, draft.rows[0].candidate);
  assert.equal(terms.patches.length, 1);
  assert.equal(terms.patches[0].patch, patchId);
  assert.deepEqual(terms.patches[0].change, expected);
  const after = await snapshot(f);
  for (const table of [
    'platform.active_release_pointers',
    'platform.release_approvals',
    'platform.release_activation_attempts',
    'platform.release_activation_history',
  ])
    assert.deepEqual(
      after[table],
      before[table],
      'submission changed ' + table,
    );
  const live = await visit(record);
  assert.equal(live.status, 200);
  assert.match(live.html, /Delivery reference/u);
  assert.doesNotMatch(live.html, /Work log/u);

  // Approve the actual submitted proposal with a different staff account.
  assert.equal(terms.patches[0].author, author);
  await assert.rejects(review.activate(patchId), {
    code: 'CUSTOMIZE_NOT_APPROVED',
  });
  const decision = await review.approve(terms.preparation, author);
  assert.notEqual(decision.approver, author);
  const activation = await review.activate(patchId);
  assert.equal(activation.status, 'activated');
  const actor = await staffRequestEntry(review.runtime, () => ({
    tenantId: realm.tenantId,
    environmentId: realm.environmentId,
    digest: digest(handle),
    foreground: false,
  })).enter({});
  const serving = await readVerifiedServing(review.runtime, actor);
  assert.ok(serving);
  assert.equal(serving.releaseId, terms.candidate);
  assert.equal(serving.fence, Number(terms.fence) + 1);
  const released = await pool.query(
    `SELECT convert_from(v.desired_state,'UTF8')::jsonb AS definition
       FROM platform.release_activation_verification_receipts a
       JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id) =
         (a.tenant_id,a.environment_id,a.activated_release_id)
       JOIN platform.app_package_revisions v
         ON (v.tenant_id,v.revision_id) = (r.tenant_id,r.app_package_revision_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.activation_attempt_id=$3
        AND a.activated_release_id=$4 AND a.pointer_id=$5 AND a.fence=$6 AND a.status='SWAPPED_VERIFIED'`,
    [
      realm.tenantId,
      realm.environmentId,
      decision.attempt,
      serving.releaseId,
      serving.pointerId,
      serving.fence,
    ],
  );
  assert.equal(released.rowCount, 1);
  const model = released.rows[0].definition as {
    entities: { entityId: string; lifecycle: string }[];
    operations: {
      operationId: string;
      confirmation: string;
      documentPosting?: {
        effect: string;
        header: { entity: string };
        costing: string;
        issueOperation?: string;
      };
    }[];
    permissions: Parameters<typeof currentPolicyBindingsFromPermissions>[0];
    relations: {
      relationId: string;
      sourceEntity: { targetId: string };
      targetEntity: { targetId: string };
      ownership: string;
      required: boolean;
    }[];
    fields: {
      entity: { targetId: string };
      label: string;
      presence: string;
      fieldType: { kind: string };
    }[];
  };
  // Observe the live release independently of the recorded change. These
  // checks cover the generated documents and their confirmation contracts.
  for (const entityId of [
    stock.slipEntityId,
    stock.slipLineEntityId,
    stock.returnEntityId,
  ]) {
    assert.equal(
      model.entities.filter(
        (e) => e.entityId === entityId && e.lifecycle === 'active',
      ).length,
      1,
      'missing live stock document ' + entityId,
    );
  }
  for (const [operationId, effect, entity] of [
    [stock.issueOperationId, 'issue', stock.slipEntityId],
    [stock.returnOperationId, 'return', stock.returnEntityId],
  ] as const) {
    const operation = model.operations.find(
      (o) => o.operationId === operationId,
    );
    assert.equal(operation?.confirmation, 'humanRequired');
    const block = operation?.documentPosting;
    assert.equal(block?.header.entity, entity);
    assert.equal(block?.effect, effect);
    assert.equal(
      block?.costing,
      withCost ? 'movingAverage' : 'quantityOnly',
      'published action lost the chosen cost method',
    );
    if (effect === 'return')
      assert.equal(block?.issueOperation, stock.issueOperationId);
  }
  for (const [source, target, ownership] of [
    [header, 'northstar.app:entity.location', 'reference'],
    [lines, header, 'parentScopedChild'],
    [lines, item, 'reference'],
  ]) {
    assert.equal(
      model.relations.filter(
        (r) =>
          r.sourceEntity.targetId === source &&
          r.targetEntity.targetId === target &&
          r.required &&
          r.ownership === ownership,
      ).length,
      1,
      'required relation missing from live document',
    );
  }
  for (const [label, format] of [
    ['Resource', { kind: 'textFieldType', maximumLength: 80 }],
    ['Measure', { kind: 'textFieldType', maximumLength: 32 }],
    [
      'Amount',
      {
        kind: 'exactDecimalFieldType',
        precision: 38,
        scale: 18,
        representation: 'canonicalString',
      },
    ],
  ] as const) {
    const fields = model.fields.filter(
      (field) => field.entity.targetId === lines && field.label === label,
    );
    assert.equal(fields.length, 1, 'missing live line column ' + label);
    assert.equal(fields[0]?.presence, 'required');
    assert.deepEqual(
      fields[0]?.fieldType,
      { ...format, schemaVersion: 'v6' },
      'wrong live format for ' + label,
    );
  }
  const units = model.fields.filter(
    (f) => f.entity.targetId === lines && f.label === 'Units',
  );
  assert.equal(units.length, 1);
  assert.equal(units[0]?.presence, 'optional');
  assert.equal(
    units[0]?.fieldType.kind,
    'integerFieldType',
    'published line field lost its type',
  );
  await review.activate(patchId);
  assert.deepEqual(
    await readVerifiedServing(review.runtime, actor),
    serving,
    'a retry published the linked document twice',
  );

  // Publication grants no data access. Enable the specific record and slip
  // permissions, including return read and confirmation, for this owner only.
  const permissions = currentPolicyBindingsFromPermissions(model.permissions);
  const grants = ['custom_work_log', 'custom_work_log_lines'].flatMap((local) =>
    ['read', 'create', 'update'].map(
      (action) => 'northstar.app:permission.' + local + '_' + action,
    ),
  );
  grants.push(
    stock.draftPermissionId,
    stock.issuePermissionId,
    stock.returnPermissionId,
    ...[stock.slipEntityId, stock.slipLineEntityId, stock.returnEntityId].map(
      (id) => id.replace(':entity.', ':permission.') + '_read',
    ),
  );
  for (const id of grants) {
    const permission = permissions.find((p) => p.permissionId === id);
    assert.ok(permission, 'missing permission ' + id);
    const inserted = await pool.query(
      `INSERT INTO platform.current_policy_permission_grants
           (tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
         WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`,
      [
        realm.tenantId,
        realm.environmentId,
        permission.permissionId,
        permission.resourceId,
      ],
    );
    assert.equal(inserted.rowCount, 1);
  }
  const recordId = await enterLinkedDocument(f, handle, itemId);
  const returnLink = (target: string) => {
    const links = model.relations.filter(
      (r) =>
        r.sourceEntity.targetId === stock.returnEntityId &&
        r.targetEntity.targetId === target &&
        r.ownership === 'reference' &&
        r.required,
    );
    assert.equal(
      links.length,
      1,
      'missing required return reference to ' + target,
    );
    return links[0]!.relationId;
  };
  await issueFromStaffDocument(f, handle, recordId, itemId, stock, withCost, {
    host: returnLink(header),
    slip: returnLink(stock.slipEntityId),
  });
}

async function enterLinkedDocument(
  f: BrowserStaffFixture,
  handle: string,
  itemId: string,
) {
  const visit = transport(f, handle);
  const formPath =
    '/?' +
    new URLSearchParams({
      surface: 'northstar.app:surface.custom_work_log_form',
      'northstar.app:parameter.custom_work_log_get_legal_entity_scope':
        f.company,
    });
  const opened = await visit(formPath);
  assert.equal(opened.status, 200, 'linked document editor did not open');
  const input = (id: string) => {
    const name = [...opened.html.matchAll(/name="(draft:[^"]+)"/gu)]
      .map((m) => m[1]!)
      .find((n) => n.endsWith(':northstar.app:' + id));
    assert.ok(name, 'missing linked record input ' + id);
    return name;
  };
  const title = input('field.custom_work_log_name');
  const location = input('relation.custom_work_log_location');
  const description = input('field.custom_work_log_lines_description');
  const units = input('field.custom_work_log_lines_units');
  const material = input('relation.custom_work_log_lines_material');
  const form = new URLSearchParams({
    _csrf: csrf(handle),
    draftSession: field(opened.html, 'draftSession'),
    draftVersion: field(opened.html, 'draftVersion'),
    [material]: '',
    [title]: 'Inspection log',
    [location]: '',
    [description]: 'Checked boxes',
    [units]: '17',
    [input('field.custom_work_log_lines_resource')]: 'Part-AX19',
    [input('field.custom_work_log_lines_measure')]: 'Box',
    [input('field.custom_work_log_lines_amount')]: '7.125',
  });
  // Search and select through both rendered pickers. Each round trip
  // advances the same draft and must preserve the earlier selection.
  for (const [control, term, selected] of [
    [location, 'North depot', f.locationId],
    [material, 'Seal kit', itemId],
  ] as const) {
    const key = control.slice('draft:'.length);
    const search = 'search:' + key;
    assert.ok(
      opened.html.includes('value="' + search + '"'),
      term + ' search missing',
    );
    form.set('draftAction', search);
    form.set('draftSearch:' + key, term);
    const results = await visit(formPath, form);
    assert.equal(results.status, 200, term + ' lookup failed');
    const choice = 'select:' + key + ':' + selected;
    assert.ok(
      results.html.includes('value="' + choice + '"'),
      'missing choice for ' + term,
    );
    form.set('draftVersion', field(results.html, 'draftVersion'));
    form.set('draftAction', choice);
    const chosen = await visit(formPath, form);
    assert.equal(chosen.status, 200, term + ' selection failed');
    assert.equal(
      field(chosen.html, control),
      selected,
      'the editor lost the selection for ' + term,
    );
    assert.equal(
      field(chosen.html, location),
      f.locationId,
      'the editor lost the selected location',
    );
    form.set('draftVersion', field(chosen.html, 'draftVersion'));
    form.set(control, selected);
    form.delete('draftSearch:' + key);
  }
  form.set('draftAction', 'save');
  const saved = await visit(formPath, form);
  assert.equal(
    saved.status,
    303,
    'linked document save returned ' +
      saved.status +
      ' ' +
      saved.html
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .slice(-480),
  );
  const record = title.split(':')[1];
  assert.ok(record);
  const reopened = await visit(
    formPath + '&record=' + encodeURIComponent(record),
  );
  assert.equal(reopened.status, 200, 'saved linked document did not reopen');
  for (const value of [
    'Inspection log',
    'Checked boxes',
    '17',
    'Part-AX19',
    'Box',
  ])
    assert.ok(
      reopened.html.includes('value="' + value + '"'),
      'lost linked record value ' + value,
    );
  // Header links are create-only. Check the saved relation and the exact
  // child of the header in storage, independent of the editor buffer.
  assert.ok(
    !reopened.html.includes('name="' + location + '"'),
    'saved link became editable',
  );
  assert.ok(
    !reopened.html.includes('name="' + material + '"'),
    'saved line reference became editable',
  );
  const table = (local: string) =>
    'north_star_module.' +
    physicalNameFor('table', 'northstar.app:entity.custom_work_log' + local);
  const link = (local: string) =>
    physicalNameFor(
      'column',
      'northstar.app:relation.custom_work_log' + local + '/target-record-id',
    );
  const column = (local: string) =>
    physicalNameFor('column', 'northstar.app:field.custom_work_log' + local);
  const rows = await f.pool.query(
    `SELECT h.${link('_location')} AS location, h.${column('_name')} AS title,
            l.${column('_lines_description')} AS description,l.${column('_lines_units')}::text AS units,
            l.${column('_lines_resource')} AS resource, l.${column('_lines_measure')} AS measure,
            l.${column('_lines_amount')}=7.125::numeric AS exact_amount,
            l.${link('_lines_material')} AS material
       FROM ${table('')} h
       JOIN ${table('_lines')} l ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.${link('_lines_parent')}) =
         (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.legal_entity_id=$3 AND h.record_id=$4`,
    [f.realm.tenantId, f.realm.environmentId, f.company, record],
  );
  assert.deepEqual(
    rows.rows,
    [
      {
        location: f.locationId,
        title: 'Inspection log',
        description: 'Checked boxes',
        units: '17',
        resource: 'Part-AX19',
        measure: 'Box',
        exact_amount: true,
        material: itemId,
      },
    ],
    'expected one persisted line and its selected parent',
  );
  return record;
}

async function publishStaffField(mode: 'uninterrupted' | 'interrupted') {
  let interrupt = false;
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const handle = await ownerSession(f);
      await grantPreview(f);
      const actor = await staffRequestEntry(review.runtime, () => ({
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = await readVerifiedServing(review.runtime, actor);
      assert.ok(base);
      const { record, builder } = previewPaths(f);
      const visit = transport(f, handle);
      // Keep the original text case. The interrupted release also has to
      // preserve a different scalar through publication and recovery.
      const fieldType = mode === 'interrupted' ? 'number' : 'text';
      const opened = await visit(builder);
      const form = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field(opened.html, 'previewBase'),
        previewLabel: 'Delivery reference',
        previewType: fieldType,
      });
      const preview = await visit(builder, form);
      assert.equal(preview.status, 200);
      assert.equal(
        field(preview.html, 'previewType'),
        fieldType,
        'save offer lost the selected type',
      );
      const saveToken = field(preview.html, 'previewSave');
      form.set('previewSave', saveToken);
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200);
      const draft = review.saved();
      assert.ok(draft);
      assert.equal(
        field(saved.html, 'previewType'),
        fieldType,
        'review offer lost the selected type',
      );
      const token = field(saved.html, 'previewReview');
      form.delete('previewSave');
      form.set('previewReview', token);
      const savedOnly = await snapshot(f);
      const forged = new URLSearchParams(form);
      forged.set(
        'previewReview',
        token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'),
      );
      assert.equal(
        (await visit(builder, forged)).status,
        409,
        'review accepted a changed signature',
      );
      const altered = new URLSearchParams(form);
      altered.set('previewLabel', 'Unreviewed change');
      assert.equal(
        (await visit(builder, altered)).status,
        409,
        'review accepted a changed field',
      );
      const changedType = new URLSearchParams(form);
      changedType.set('previewType', 'yesNo');
      assert.equal(
        (await visit(builder, changedType)).status,
        409,
        'review accepted a changed field type',
      );
      const mixed = new URLSearchParams(form);
      mixed.set('previewSave', saveToken);
      const anonymous = new URLSearchParams(form);
      anonymous.delete('_csrf');
      for (const denied of [mixed, anonymous])
        assert.ok(
          [400, 403, 404, 409].includes((await visit(builder, denied)).status),
          'invalid review reached submission',
        );
      assert.deepEqual(
        await snapshot(f),
        savedOnly,
        'refused form changed stored data',
      );
      // Both proposals are valid against the same live table and fence.
      // Changing its generated search key twice before activation would
      // make the first staged catalog disagree with the second candidate.
      const competing = await review.draft(
        locationText('Second delivery note'),
        actor,
        base,
      );
      assert.equal(competing.status, 'drafted');
      assert.notEqual(competing.releaseId, draft.releaseId);
      const refuseCompeting = () =>
        assert.rejects(
          review.prepare(competing.patchId, actor, base),
          { code: 'CUSTOMIZE_DRAFT_STALE' },
          'a competing field reached storage',
        );
      const assertStagedOnce = await observeStaging(f);
      const sent = await visit(builder, form);
      assert.equal(sent.status, 200, 'signed-in submission failed');
      assert.match(sent.html, /Sent for review/u);
      assert.match(sent.html, /Nothing has been published/u);
      assert.doesNotMatch(sent.html, /name="previewReview"/u);
      const once = await snapshot(f);
      await refuseCompeting();
      await refuseCompeting();
      assert.deepEqual(
        await snapshot(f),
        once,
        'competing review changed stored data',
      );
      const again = await visit(builder, form);
      assert.equal(again.status, 200);
      assert.match(again.html, /Sent for review/u);
      assert.notEqual(sent.instance, again.instance);
      assert.deepEqual(
        await snapshot(f),
        once,
        'submission retry changed stored data',
      );
      const pending = await pool.query(
        `SELECT preparation_id AS "preparationId" FROM platform.release_activation_preparations
            WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [realm.tenantId, realm.environmentId, draft.patchId],
      );
      assert.equal(
        pending.rowCount,
        1,
        'submission did not create exactly one review',
      );
      const prepared = pending.rows[0]!;
      await assert.rejects(review.activate(draft.patchId), {
        code: 'CUSTOMIZE_NOT_APPROVED',
      });
      const result = await review.approve(
        prepared.preparationId,
        actor.principalId,
      );
      assert.notEqual(result.approver, actor.principalId);
      // Approval consumes the decision, but storage still awaits activation.
      const approved = await snapshot(f);
      await refuseCompeting();
      await assertStagedOnce();
      assert.deepEqual(
        await snapshot(f),
        approved,
        'competing retry changed approved storage',
      );
      const approvals = await pool.query(
        `SELECT approving_human_id,staff_proof_id,activation_attempt_id,staff_review_target
       FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
        [realm.tenantId, realm.environmentId, prepared.preparationId],
      );
      assert.deepEqual(approvals.rows, [
        {
          approving_human_id: result.approver,
          staff_proof_id: result.proof,
          activation_attempt_id: result.attempt,
          staff_review_target: prepared.preparationId,
        },
      ]);
      assert.equal(
        (await readVerifiedServing(review.runtime, actor))?.releaseId,
        base.releaseId,
      );
      const before = await visit(record);
      assert.equal(before.status, 200);
      assert.match(before.html, /North depot/u);
      assert.doesNotMatch(before.html, /Delivery reference/u);
      // Serving can lag a physical swap. At this cut the verifier kernel has
      // not even been constructed, so neither swap nor verification is due.
      const assertUnswapped = async () => {
        const pointer = await pool.query(
          `SELECT p.xmin::text, p.ctid::text FROM platform.active_release_pointers p
            WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)=($1,$2,$3,$4,$5)
              AND NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
                WHERE (s.tenant_id,s.environment_id,s.activation_attempt_id)=($1,$2,$6))
              AND NOT EXISTS (SELECT FROM platform.release_activation_verification_receipts v
                WHERE (v.tenant_id,v.environment_id,v.activation_attempt_id)=($1,$2,$6))`,
          [
            realm.tenantId,
            realm.environmentId,
            base.pointerId,
            base.releaseId,
            base.fence,
            result.attempt,
          ],
        );
        assert.deepEqual(
          pointer.rows,
          approved['platform.active_release_pointers'],
          'the pointer or decision changed before the approved retry',
        );
      };
      await assertUnswapped();
      const alternate = await insertEquivalentPatch(f, actor, draft.patchId);
      await assert.rejects(
        review.activate(alternate),
        { code: 'CUSTOMIZE_NOT_APPROVED' },
        'a different patch used a signed decision',
      );
      // Cut at the verifier handoff after the approved storage transaction
      // commits. The old release must still serve until that exact attempt
      // resumes, reusing its completed storage receipt.
      const storage = async () =>
        (
          await pool.query(
            `SELECT g.generation_id, c.coordinator_id, r.receipt_id
             FROM north_star_internal.module_storage_generations g
             JOIN north_star_internal.module_storage_attempt_claims c USING (tenant_id,environment_id,generation_id)
             JOIN north_star_internal.module_storage_catalog_receipts r USING (tenant_id,environment_id,generation_id)
            WHERE g.tenant_id=$1 AND g.environment_id=$2 AND g.preparation_id=$3
              AND c.activation_attempt_id=$4 AND c.claim_state='COMPLETED'
              AND r.source_release_id=$5 AND r.target_release_id=$6
              AND r.receipt_state='READY_TO_SWAP' AND r.catalog_verified`,
            [
              realm.tenantId,
              realm.environmentId,
              prepared.preparationId,
              result.attempt,
              base.releaseId,
              draft.releaseId,
            ],
          )
        ).rows;
      let ready: Awaited<ReturnType<typeof storage>> | undefined;
      if (mode === 'interrupted') {
        interrupt = true;
        await assert.rejects(
          review.activate(draft.patchId),
          /test cut before verifier handoff/,
        );
        await assertUnswapped();
        ready = await storage();
        assert.equal(
          ready.length,
          1,
          'approved storage did not commit before the cut',
        );
        assert.deepEqual(
          await readVerifiedServing(review.runtime, actor),
          base,
        );
        const interrupted = await visit(record);
        assert.equal(interrupted.status, 200);
        assert.match(interrupted.html, /North depot/u);
        assert.doesNotMatch(interrupted.html, /Delivery reference/u);
        await assert.rejects(
          review.activate(alternate),
          { code: 'CUSTOMIZE_NOT_APPROVED' },
          'another patch resumed an interrupted approval',
        );
        await assertUnswapped();
      }
      const changed = await review.activate(draft.patchId);
      assert.equal(changed.status, 'activated');
      const live = await readVerifiedServing(review.runtime, actor);
      assert.equal(live?.releaseId, draft.releaseId);
      assert.equal(live?.fence, base.fence + 1);
      const verified = await pool.query(
        `SELECT status FROM platform.release_activation_verification_receipts
          WHERE tenant_id=$1 AND environment_id=$2 AND activation_attempt_id=$3
            AND activated_release_id=$4 AND pointer_id=$5 AND fence=$6`,
        [
          realm.tenantId,
          realm.environmentId,
          result.attempt,
          draft.releaseId,
          base.pointerId,
          base.fence + 1,
        ],
      );
      assert.deepEqual(verified.rows, [{ status: 'SWAPPED_VERIFIED' }]);
      // A field label renders identically for every type. Read the saved
      // patch and the actual live release to distinguish numbers from text.
      const released = await pool.query(
        `SELECT convert_from(p.payload,'UTF8')::jsonb->'field'->>'type' AS requested,
                field->>'presence' AS presence, field->'fieldType'->>'kind' AS kind
           FROM platform.customization_patches p
           JOIN platform.tenant_releases r
             ON (r.tenant_id,r.environment_id,r.release_id) =
                (p.tenant_id,p.environment_id,p.resulting_release_id)
           JOIN platform.app_package_revisions v
             ON (v.tenant_id,v.revision_id) = (r.tenant_id,r.app_package_revision_id)
           CROSS JOIN LATERAL jsonb_array_elements(convert_from(v.desired_state,'UTF8')::jsonb->'fields') field
          WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.patch_id=$3 AND r.release_id=$4
            AND field->>'label'='Delivery reference'
            AND field->'entity'->>'targetId'='northstar.app:entity.location'`,
        [realm.tenantId, realm.environmentId, draft.patchId, live?.releaseId],
      );
      assert.deepEqual(
        released.rows,
        [
          {
            requested: fieldType,
            presence: 'optional',
            kind: fieldType === 'number' ? 'integerFieldType' : 'textFieldType',
          },
        ],
        'the saved and published field must retain its selected type',
      );
      const after = await visit(record);
      assert.equal(after.status, 200);
      assert.match(after.html, /North depot/u);
      assert.doesNotMatch(after.html, /Second delivery note/u);
      assert.match(
        after.html,
        /Delivery reference/u,
        'approved field did not render',
      );
      await assert.rejects(
        review.activate(alternate),
        { code: 'CUSTOMIZE_NOT_APPROVED' },
        'a different patch claimed the live decision',
      );
      await review.activate(draft.patchId);
      assert.deepEqual(
        await readVerifiedServing(review.runtime, actor),
        live,
        'activation replay changed the live release',
      );
      await assertStagedOnce();
      if (mode === 'interrupted')
        assert.deepEqual(
          await storage(),
          ready,
          'retry replaced the completed storage receipt',
        );
      // Reopen Customize against the new live base. Reusing this fixture
      // keeps the complete signed-in journey on a single installation.
      // Both journeys start with a separately approved scalar. The recovered
      // release then exercises the same document path with valuation enabled.
      await publishLinkedDocument(
        f,
        handle,
        actor.principalId,
        mode === 'interrupted',
      );
    },
    {
      drafts: true,
      beforeSwap() {
        if (!interrupt) return;
        interrupt = false;
        throw new Error('test cut before verifier handoff');
      },
    },
  );
}

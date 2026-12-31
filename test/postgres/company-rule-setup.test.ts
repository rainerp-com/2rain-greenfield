// postgres-suite: postgres-275 (estimate 378 s)
/**
 * COMPANY-RULES-1 slice 1, the first thing to prove: how our own setup puts a
 * company rule into the application of a customer whose people sign in. Before
 * the customer's sign-in is opened, the installer's Customize service drafts,
 * approves and makes it live as any change, and the staff server then serves
 * that release. Afterwards the database refuses the same call by design (0055):
 * docs/execution/packets/COMPANY-RULES-1-question.md. A signed-in person can
 * neither write a rule nor take one off, in code and in SQL.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  CLEANING_RULE,
  cleaningRule,
  hireDesign,
  takeOffCleaningRule,
} from '../helpers/company-rule-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

interface Installed {
  readonly compiled: unknown;
  readonly databaseUrl: (user: string) => string;
}

/** One change by our own setup: the installer's service and its login. */
async function setUp(installed: Installed, change: unknown) {
  const authoredPath = 'apps/web/release/app.authored.json';
  const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
    string,
    unknown
  > & { package: { packageId: string } };
  const customize = await openCustomizationService({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      authored.package.packageId,
    ),
    firstPartyAuthored: authored,
    compiledApplication: installed.compiled,
    databaseUrl: installed.databaseUrl('postgres'),
    tenantSlug: 'staff-browser',
    migrationsDirectory: 'db/migrations',
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
  try {
    const draft = await customize.service.draft(change, 'visualBuilder');
    assert.ok(draft.status === 'drafted', JSON.stringify(draft));
    await customize.service.approve(draft.patchId);
    const live = await customize.service.activate(draft.patchId);
    // CHANGE-1: the assistant takes no rule off by ending the change that made it.
    const ends = await customize.service.draft(
      { kind: 'declareLiveChange', of: draft.patchId },
      'conversationalAi',
    );
    assert.ok(ends.status === 'refused', JSON.stringify(ends));
    if ((change as { kind: string }).kind !== 'changeSet')
      assert.match(
        ends.message,
        /company rule cannot be written or taken off here yet/u,
      );
    return { patchId: draft.patchId, releaseId: live.releaseId };
  } finally {
    await customize.close();
  }
}

test(
  'our setup puts a rule into a customer’s application before their sign-in opens, the staff server serves it, and nobody signed in can write one',
  { timeout: 900_000 },
  async () => {
    let installed: Installed | undefined;
    let rule: Awaited<ReturnType<typeof setUp>> | undefined;
    await withStaffBrowser(
      async (f) => {
        const review = f.review!;
        const { tenantId, environmentId } = f.realm;
        const handle = await ownerSession(f);
        const owner = await staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        assert.equal(
          live.releaseId,
          rule!.releaseId,
          'the staff server serves another release than the one with the rule',
        );
        const { rows } = await f.pool.query<{ blocks: unknown[] }>(
          `SELECT platform.document_app($1,$2,$3)->'logicBlocks' AS blocks`,
          [tenantId, environmentId, live.releaseId],
        );
        assert.deepEqual(
          rows[0]!.blocks.map(
            (one) => (one as { logicBlockId: string }).logicBlockId,
          ),
          [CLEANING_RULE],
        );
        // The signed-in owner's own pages come from that release.
        const visit = transport(f, handle);
        const list = await visit(
          '/?surface=northstar.app%3Asurface.custom_hire_list',
        );
        // The page first chooses the owner's company, then answers.
        const page = list.location ? await visit(list.location) : list;
        assert.equal(page.status, 200, page.location);
        assert.match(
          page.html,
          /Hires?\b/u,
          'the customer’s own type is not served',
        );

        const base = {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
        // A signed-in person: neither written nor taken off.
        for (const change of [cleaningRule(), takeOffCleaningRule]) {
          const outcome = await review.drafting.draftStaffPreview(
            change,
            owner,
            base,
          );
          assert.equal(
            outcome.status === 'unsupported' && outcome.missingCapability,
            'company rules here',
            `${change.kind}: ${JSON.stringify(outcome)}`,
          );
        }
        // Nor is the one we wrote sent for review by them.
        await assert.rejects(
          review.drafting.requestStaffReview(rule!.patchId, owner, base),
          /This saved change is unavailable/u,
        );
        // In SQL: a real review of an approval stops being one when the stored
        // change is a rule, or takes one off.
        const saved = await review.drafting.draftStaffPreview(
          {
            kind: 'requireApproval',
            entity: 'northstar.app:entity.purchase_order',
            action: 'Release order',
          },
          owner,
          base,
        );
        assert.ok(saved.status === 'drafted', JSON.stringify(saved));
        const { preparationId } = await review.prepare(
          saved.patchId,
          owner,
          base,
        );
        const termsWith = async (change: unknown) => {
          const client = await f.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SET LOCAL session_replication_role = 'replica'",
            );
            if (change)
              await client.query(
                `UPDATE platform.customization_patches k SET payload=c.bytes, patch_kind=$2::jsonb->>'kind', payload_digest=encode(sha256(c.bytes),'hex')
                   FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`,
                [saved.patchId, JSON.stringify(change)],
              );
            await client.query("SET LOCAL session_replication_role = 'origin'");
            return (
              await client.query<{ terms: unknown }>(
                `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
                [tenantId, environmentId, preparationId],
              )
            ).rows[0]!.terms;
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        assert.ok(await termsWith(null), 'the approval itself is reviewable');
        for (const change of [cleaningRule(), takeOffCleaningRule])
          assert.equal(
            await termsWith(change),
            null,
            `the database shows a reviewer ${change.kind}`,
          );

        // And from now on our own setup is refused by the database.
        await assert.rejects(
          setUp(installed!, takeOffCleaningRule),
          (error: { code?: string; message?: string }) => {
            assert.equal(error.code, '42501', String(error.message));
            assert.match(
              String(error.message),
              /permission denied for table customization_patches/u,
            );
            return true;
          },
        );
      },
      {
        drafts: true,
        afterInstall: async (at) => {
          installed = at;
          await setUp(at, { kind: 'changeSet', patches: hireDesign() });
          rule = await setUp(at, cleaningRule());
        },
      },
    );
  },
);

// postgres-suite: postgres-184 (estimate 150 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  previewPaths,
  withoutSeatAuthor,
} from '../helpers/staff-builder-preview.js';
import {
  field,
  ownerSession,
  transport,
} from '../helpers/staff-preview-client.js';

const surface = (local: string) => 'northstar.app:surface.' + local;
const ORDERS = surface('sales_order_list');
const LOCATIONS = surface('location_list');

// MENU-VISIBILITY-1 slice 3. On an ERP as `staff erp` runs by default
// (STAFF_ERP_DRAFTING=no-storage): the Menu panel refuses a choice in plain
// words, a menu change is sent for review without storage and is reviewable,
// a person who lost the Customize grant can neither save nor send one by a
// direct post, a choice the assistant drafted reopens in the panel, and the
// database's named list admits nothing but the two kinds in their shape.
test('a menu change is reviewed without storage, only for a person who may customize', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = realm;
      const handle = await ownerSession(f);
      const visit = transport(f, handle);
      const { builder } = previewPaths(f);
      const scope = [tenantId, environmentId];
      const count = async (table: string) =>
        (
          await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM platform.${table}
              WHERE tenant_id=$1 AND environment_id=$2`,
            scope,
          )
        ).rows[0]!.n;
      const patches = () => count('customization_patches');
      const requests = () => count('staff_customize_review_requests');

      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      assert.match(opened.html, /<summary>Menu<\/summary>/u);
      assert.match(opened.html, /It does not restrict access/u);
      assert.ok(
        !opened.html.includes(
          `name="previewMenuHide" value="${surface('inventory_today')}"`,
        ),
        'the page the application opens on is offered',
      );
      let base = field(opened.html, 'previewBase');
      const form = (
        hide: readonly string[],
        show: readonly string[] = [],
        extra: Record<string, string> = {},
      ) => {
        const body = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: base,
          previewLabel: 'Menu',
          previewMenu: 'yes',
          ...extra,
        });
        for (const id of hide) body.append('previewMenuHide', id);
        for (const id of show) body.append('previewMenuShow', id);
        return body;
      };

      // Refused in the change's own words; nothing is saved.
      for (const [hide, words] of [
        [[], /Choose at least one list/u],
        [[surface('inventory_today')], /is where the application opens/u],
        [[surface('sales_order_detail')], /is not a list in the menu/u],
        [
          [...opened.html.matchAll(/name="previewMenuHide" value="([^"]+)"/gu)]
            .map((match) => match[1]!)
            .filter((id) => id.endsWith('_list')),
          /At least one list stays in the menu/u,
        ],
      ] as const) {
        const refused = await visit(builder, form(hide));
        assert.equal(refused.status, 422, String(words));
        assert.match(refused.html, words);
        assert.doesNotMatch(refused.html, /name="previewSave"/u);
      }
      // Without its marker the form is malformed, never a new field.
      const unmarked = form([ORDERS]);
      unmarked.delete('previewMenu');
      assert.equal((await visit(builder, unmarked)).status, 400);
      assert.equal(await patches(), 0);

      const hide = [ORDERS, LOCATIONS];
      const previewed = await visit(builder, form(hide));
      assert.equal(previewed.status, 200);
      assert.match(
        previewed.html,
        /<strong>Locations<\/strong>: \d+ records?/u,
        'the preview does not count the records of a list',
      );
      const saved = await visit(
        builder,
        form(hide, [], {
          previewSave: field(previewed.html, 'previewSave'),
        }),
      );
      assert.match(saved.html, /Draft saved for review/u);
      const token = field(saved.html, 'previewMenuReview');
      const patchId = token.split('.')[0]!;
      assert.equal(await patches(), 1);

      // Control 6: without the Customize grant a direct post does nothing,
      // even with the tokens the person was given while they held it.
      await withoutSeatAuthor(f);
      assert.notEqual(
        (await visit(builder)).status,
        200,
        'a person who may not customize opened the Menu panel',
      );
      for (const extra of [
        { previewMenuReview: token },
        { previewSave: field(previewed.html, 'previewSave') },
        {},
      ]) {
        const denied = await visit(builder, form(hide, [], extra));
        assert.notEqual(
          denied.status,
          200,
          'a person who may not customize sent a menu change',
        );
      }
      assert.equal(await requests(), 0);
      assert.equal(await patches(), 1);
      await pool.query(
        `UPDATE platform.current_policy_permission_grants g SET revoked_at=NULL
           FROM platform.current_policy_roles r
          WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
            AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
            AND g.permission_id='northstar.runtime:permission.customize_author'`,
        scope,
      );

      // The saved choice reopens ticked, is previewed again and sent.
      const again = await visit(builder);
      assert.match(again.html, /<summary>Saved menu change<\/summary>/u);
      assert.ok(again.html.includes(`value="${ORDERS}" checked`));
      base = field(again.html, 'previewBase');
      const fresh = await visit(builder, form(hide));
      const reused = await visit(
        builder,
        form(hide, [], { previewSave: field(fresh.html, 'previewSave') }),
      );
      const sent = await visit(
        builder,
        form(hide, [], {
          previewMenuReview: field(reused.html, 'previewMenuReview'),
        }),
      );
      assert.match(
        sent.html,
        /Sent for review/u,
        'a menu change was not sent for review with storage reviews off',
      );
      const prepared = await pool.query<{
        planned: boolean;
        staged: boolean;
        terms: { diff: string } | null;
      }>(
        `SELECT p.transition_plan_digest IS NOT NULL AS planned,
                EXISTS (SELECT FROM north_star_internal.module_storage_generations g
                  WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)) AS staged,
                north_star_internal.staff_release_terms(p.tenant_id,p.environment_id,p.preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations p
          WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.staff_review_patch_id=$3`,
        [...scope, patchId],
      );
      assert.equal(prepared.rows.length, 1, 'the change was not prepared');
      const [ready] = prepared.rows;
      assert.deepEqual([ready!.planned, ready!.staged], [false, false]);
      assert.ok(
        ready!.terms,
        'a menu change without storage is not reviewable',
      );
      for (const label of ['Sales orders', 'Locations'])
        assert.ok(
          ready!.terms.diff.includes(`Hides “${label}” from the menu`),
          'the reviewer does not read that ' + label + ' leaves the menu',
        );

      // The assistant's draft of the same kind reopens in the panel.
      const actor = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const drafted = await review.draftByAi(
        { kind: 'saveMenuVisibility', hide: [LOCATIONS], show: [] },
        actor,
      );
      assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
      const reopened = await visit(builder);
      assert.ok(
        reopened.html.includes(`value="${LOCATIONS}" checked`) &&
          !reopened.html.includes(`value="${ORDERS}" checked`),
        "the assistant's draft does not reopen in the panel",
      );

      // The named list: two kinds, the menu change only in its exact shape.
      const admits = async (change: unknown) =>
        (
          await pool.query<{ yes: boolean }>(
            'SELECT north_star_internal.staff_reviewable_without_storage($1::jsonb) AS yes',
            [change === null ? null : JSON.stringify(change)],
          )
        ).rows[0]!.yes;
      const menu = { kind: 'saveMenuVisibility', hide: [ORDERS], show: [] };
      assert.equal(await admits(menu), true);
      assert.equal(await admits({ kind: 'saveStaffRole', role: {} }), true);
      for (const other of [
        null,
        {},
        { kind: 'requireApproval' },
        { kind: 'changeSet', patches: [menu] },
        { ...menu, role: {} },
        { ...menu, hide: ORDERS },
        { ...menu, show: [{ id: ORDERS }] },
        { kind: 'saveMenuVisibility', hide: [ORDERS] },
      ])
        assert.equal(
          await admits(other),
          false,
          'reviewable without storage: ' + JSON.stringify(other),
        );
    },
    { drafts: true, storageReviews: false },
  );
});

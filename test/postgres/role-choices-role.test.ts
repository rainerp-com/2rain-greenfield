// postgres-suite: postgres-178 (estimate 446 s)
/**
 * ROLE-CHOICES-1: the boxes on the role form, from closed to opened by name,
 * through the preview, the review, the published version and its holders. What
 * a tick brings is in the version and nowhere else; a box taken off is lost by
 * its holders at the go-live, one line for a box, and the others stay.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import {
  ROLE_CHOICES_CLOSED,
  ROLE_CHOICE_LABELS,
} from '../../packages/customization/src/index.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import { inviteReviewer } from '../helpers/staff-passkey-review.js';
import { planningSessionFor } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const LABEL = 'Counter';
const reads = ['customer_invoice', 'sales_order'].map(
  (type) => `${ns}permission.${type}_read`,
);

test('a box on a role waits for its own yes, and gives and takes exactly what it says', async (t) => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const review = f.review;
      const { realm: r, pool } = f;
      const { tenantId, environmentId } = r;
      const browser = await launchStaffBrowser(f);
      try {
        const { context, page: ownerPage } = await ownerPageFor(browser, f);
        const cookie = (await context.cookies(r.erpOrigin)).find(
          (entry) => entry.name === '__Host-erp-session',
        );
        assert.ok(cookie?.value);
        const approve = await inviteReviewer(f, browser, ownerPage, 'browser');
        const session = await planningSessionFor(f, cookie.value);
        const { visit, builder, handle } = session;
        const owner = session.actor.principalId;
        const catalog = async () =>
          (
            await pool.query<{
              label: string;
              role_key: string;
              version: string;
              grants: [string, string][];
            }>(
              `SELECT role_key, label, version::text, grants
                 FROM north_star_internal.staff_role_catalog($1,$2) ORDER BY role_key`,
              [tenantId, environmentId],
            )
          ).rows;
        const form = async (ticks: readonly RoleChoice[]) => {
          const body = new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field((await visit(builder)).html, 'previewBase'),
            previewLabel: LABEL,
          });
          for (const id of reads) body.append('previewRolePermission', id);
          for (const tick of ticks) body.append('previewRoleChoice', tick);
          return body;
        };
        const send = async (ticks: readonly RoleChoice[]) => {
          const body = await form(ticks);
          const previewed = await visit(builder, body);
          assert.equal(previewed.status, 200, previewed.html.slice(0, 2000));
          body.set('previewSave', field(previewed.html, 'previewSave'));
          const saved = await visit(builder, body);
          body.delete('previewSave');
          const token = field(saved.html, 'previewRoleReview');
          body.set('previewRoleReview', token);
          assert.match((await visit(builder, body)).html, /Sent for review/u);
          const patch = token.split('.')[0]! as MintedUuid;
          const { rows } = await pool.query<{
            preparation: MintedUuid;
            terms: { diff: string; roleHolders?: string } | null;
          }>(
            `SELECT preparation_id::text AS preparation,
                    north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
               FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, patch],
          );
          assert.ok(rows[0]?.terms, 'the role is not reviewable');
          return {
            html: previewed.html,
            patch,
            ...rows[0],
            terms: rows[0].terms,
          };
        };
        const live = async () =>
          (
            await pool.query<{ app: Record<string, unknown> }>(
              `SELECT platform.document_app($1, $2, release_id) AS app
                 FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1, $2)`,
              [tenantId, environmentId],
            )
          ).rows[0]!.app;
        const before = await catalog();

        // Closed: a company that never had a box reads nothing about them, and
        // a tick sent all the same is not previewed and is told why.
        const closed = (await visit(builder)).html;
        assert.ok(!closed.includes(ROLE_CHOICES_CLOSED));
        assert.ok(!closed.includes('name="previewRoleChoice"'));
        const sentAnyway = await visit(builder, await form(['customers']));
        assert.ok(!sentAnyway.html.includes('name="previewSave"'));
        assert.ok(sentAnyway.html.includes(ROLE_CHOICES_CLOSED));
        await setStaffPart(f, 'open-kinds', 'roleChoices');
        // A box waits for a name of its own; sent all the same it is not
        // previewed (ROLE-PDF-1, ROLE-SEND-1, ROLE-SHARED-1 and 2), and
        // ONE-SHOP-ROLE-1's box needs a part this company has not.
        const own = [
          ['rolePapers', 'makePapers'],
          ['roleSends', 'sendPapers'],
          ['roleMonthPrepare', 'prepareMonth'],
          ['rolePartiesAdd', 'addParties'],
          // LOT-TRACE-1: with it opens the tick to release.
          ['stockHold', 'holdStock'],
          // DOOR-1: and with it the two boxes beside it.
          ['roleForApps', 'app'],
          ['eraseRules', 'holdErasing'],
          // GOODS-ODD-1: each of the two by a name of its own.
          ['usedBeyond', 'useBeyond'],
          ['workCost', 'setWorkCost'],
        ] as const;
        // LOOK-ONLY-1: each waits for a yes of its own too; the ready roles say
        // which of them they leave out, so their words stand on the form.
        const looks = [
          ['roleBankRead', 'readBank'],
          ['roleCompanyPage', 'seeCompany'],
          ['roleMonthClose', 'closeMonth'],
        ] as const;
        const withHold = 'releaseStock';
        const never = ['ownResult'];
        const first = (await visit(builder)).html;
        for (const [tick, label] of Object.entries(ROLE_CHOICE_LABELS))
          assert.equal(
            first.includes(label),
            !never.includes(tick) &&
              tick !== withHold &&
              !['appAlone', 'appShared'].includes(tick) &&
              !own.some(([, one]) => one === tick),
            label,
          );
        for (const [part, tick] of [...own, ...looks]) {
          const early = await visit(builder, await form(['customers', tick]));
          assert.ok(!early.html.includes('name="previewSave"'), tick);
          // The database waits as well, whoever writes the change.
          const waits = async () =>
            (
              await pool.query<{ waits: boolean }>(
                'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits',
                [
                  tenantId,
                  environmentId,
                  {
                    kind: 'saveStaffRole',
                    role: { choices: ['customers', tick] },
                  },
                ],
              )
            ).rows[0]!.waits;
          assert.equal(await waits(), true, tick + ' came with the others');
          await setStaffPart(f, 'open-kinds', part);
          assert.equal(await waits(), false);
        }
        // BATCH-300: in a set none of them comes in, now that each is open alone.
        for (const [, tick] of [...own, ...looks]) {
          const { rows } = await pool.query<{ admitted: boolean }>(
            "SELECT north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3) AS admitted",
            [
              tenantId,
              environmentId,
              {
                kind: 'changeSet',
                patches: [
                  { kind: 'addField', entity: 'x' },
                  { kind: 'saveStaffRole', role: { choices: [tick] } },
                ],
              },
            ],
          );
          assert.equal(
            rows[0]!.admitted,
            false,
            tick + ' came in with a set of changes',
          );
        }
        const opened = (await visit(builder)).html;
        for (const [tick, label] of Object.entries(ROLE_CHOICE_LABELS))
          assert.equal(opened.includes(label), !never.includes(tick), label);
        for (const tick of ['ownResult'] as const) {
          const shut = await visit(builder, await form(['customers', tick]));
          assert.ok(
            !shut.html.includes('name="previewSave"'),
            'a box with a yes of its own opened with the others',
          );
        }
        assert.doesNotMatch(
          opened,
          /name="previewRoleChoice" value="[^"]*" checked/u,
        );

        // What a right does nothing for is said before the role is saved.
        const both = await visit(
          builder,
          await form(['customers', 'prepareMonth']),
        );
        assert.match(both.html, /data-role-choice="prepareMonth"/u);

        const ticks = ['customers', 'openFiles', 'reportFigures'] as const;
        const on = await send(ticks);
        assert.match(on.html, /data-role-choice="customers"/u);
        assert.match(on.terms.diff, /Access change: Sees every customer/u);
        assert.match(on.terms.diff, /those of your other companies too/u);
        await approve(on.preparation, owner);
        assert.equal((await review.activate(on.patch)).status, 'activated');
        const given = (await catalog()).find((role) => role.label === LABEL)!;
        const brought = roleChoiceGrants(await live(), {
          applicationPermissions: reads,
          choices: ticks,
        });
        assert.ok(brought.length > 10);
        const has = new Set(given.grants.map((pair) => pair.join(' ')));
        for (const pair of brought) assert.ok(has.has(pair.join(' ')));
        // No other role changed by a byte: Admin, with all rights, included.
        assert.deepEqual(
          (await catalog()).filter((role) => role.label !== LABEL),
          before,
        );

        // Given to a person by the rows the assignment consumer (0118) writes.
        const person = randomUUID();
        await pool.query(
          `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
           VALUES ($1,$2,$3,$4,true)`,
          [
            tenantId,
            environmentId,
            given.version,
            `staff-business:${given.role_key}:${given.version}`,
          ],
        );
        await pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT $1,$2,$3,pair->>0,pair->>1 FROM jsonb_array_elements($4::jsonb) pair`,
          [
            tenantId,
            environmentId,
            given.version,
            JSON.stringify(given.grants),
          ],
        );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships
             (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment,staff_assignment_revision,granted_at)
           VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,true,1,now())`,
          [tenantId, environmentId, person, given.version, f.company],
        );

        // One box more, live: the person does not have it, and the page says who
        // and where to give it (reader's point D3).
        await pool.query(
          `INSERT INTO platform.staff_accounts
             (tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES ($1,$2,$3,$4,'Casey Counter','Attended','active')`,
          [tenantId, environmentId, person, randomBytes(32)],
        );
        assert.doesNotMatch((await visit(builder)).html, /data-role-to-give/u);
        const wider = await send([...ticks, 'items']);
        await approve(wider.preparation, owner);
        assert.equal((await review.activate(wider.patch)).status, 'activated');
        assert.match(
          (await visit(builder)).html,
          /data-role-to-give>The role <strong>Counter<\/strong> has a newer version that allows more\..*<strong>Casey Counter<\/strong>\. <a data-staff-decisions href="[^"]*\/decisions">Give the role on Decisions<\/a>/u,
          'nobody is told that the tick waits to be given',
        );

        // One box off: one line for it, nothing about the boxes that stay.
        const taken = await send(['customers', 'items', 'openFiles']);
        // The approver's list works the holders out once, not once for every
        // right a holder has (it took over 17 seconds, and the page gave up).
        const { rows: plan } = await pool.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN (ANALYZE) SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize')`,
          [tenantId, environmentId, taken.preparation],
        );
        const took = Number(
          /Execution Time: ([\d.]+) ms/u.exec(
            plan.map((row) => row['QUERY PLAN']).join('\n'),
          )![1],
        );
        assert.ok(took < 2500, `the terms took ${String(took)} ms`);
        t.diagnostic(`terms with a holder: ${String(took)} ms`);
        assert.match(
          taken.html,
          /1 person who holds this role loses:<\/p><ul><li>Reads figures in reports <code>[^<]*<\/code>: 1 person<\/li><\/ul>/u,
          'the preview does not say in one line what is lost',
        );
        assert.match(taken.terms.diff, /removes “Reads figures in reports”/u);
        assert.equal(
          taken.terms.roleHolders,
          '1 person who holds this role now loses what this change removes when it goes live.',
        );
        await approve(taken.preparation, owner);
        assert.equal((await review.activate(taken.patch)).status, 'activated');
        // The holder has exactly what both versions allow: no figure, and not
        // the items they were never given.
        const now = (
          await pool.query<{ permission: string }>(
            `SELECT g.permission_id AS permission FROM platform.current_policy_memberships m
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
            [tenantId, environmentId, person],
          )
        ).rows.map(({ permission }) => permission);
        assert.ok(now.includes('northstar.roles:permission.sees_party'));
        assert.ok(now.includes('northstar.documents:permission.view'));
        assert.ok(
          !now.some((id) => /custom_report_field_|sees_item/u.test(id)),
          'the holder kept the figures, or got the items',
        );
        // Nobody loses anything when the boxes that stay are sent again with
        // one more; and it is not theirs before it is given.
        const more = await send([
          'customers',
          'items',
          'locations',
          'openFiles',
        ]);
        assert.match(more.html, /Nobody who holds this role now loses/u);
        assert.equal(
          more.terms.roleHolders,
          'Nobody who holds this role now loses anything when this goes live.',
        );
      } finally {
        await browser.close();
      }
    },
    { drafts: true },
  );
});

/**
 * PART-OPEN-1: a signed-in owner puts a part of an engine on a page, by the
 * forms of the real sign-in's Customize page alone: open, fill in, save, send,
 * another person's yes, live.
 */
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { runStaffKindsCommand } from '../../apps/api/src/staff-open-kinds.js';
import { anotherApprover } from './staff-other-approver.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { visibleText } from './visible-text.js';
import { field, ownerSession, transport } from './staff-preview-client.js';

export const CUSTOMIZE = '/?customize';
export const COMPANY_PAGE = 'northstar.app:surface.legal_entity_detail';
export const NOT_OPEN = /data-customize-refusal="CUSTOMIZE_KIND_NOT_OPEN"/u;

export async function signedInOwnerOf(f: BrowserStaffFixture) {
  const review = f.review!;
  const scope = [f.realm.tenantId, f.realm.environmentId];
  let handle = await ownerSession(f);
  const visit = (path: string, form?: Record<string, string>) =>
    transport(f, handle)(
      path,
      form && new URLSearchParams({ _csrf: csrf(handle), ...form }),
    );
  const owner = (
    await f.pool.query<{ id: string }>(
      `SELECT principal_id::text AS id FROM platform.staff_accounts
        WHERE tenant_id=$1 AND display_name='Pilot owner'`,
      [f.realm.tenantId],
    )
  ).rows[0]!.id;
  const liveRelease = async () =>
    (
      await f.pool.query<{ id: string }>(
        'SELECT release_id::text AS id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2',
        scope,
      )
    ).rows[0]!.id;
  let asked = false;
  return {
    visit,
    /** The session of now, for a browser that is this person's. */
    handle: () => handle,
    owner,
    /** After a change of rights or a new version the person signs in anew. */
    signInAgain: async () => {
      handle = await ownerSession(f);
    },
    /** What the installer types, once the owner of the business said yes. */
    installer: (mode: 'open-kinds' | 'close-kinds', ...kinds: string[]) =>
      runStaffKindsCommand(
        mode,
        f.realm,
        ['--ruling', "test ruling: the owner's yes to parts", ...kinds],
        () => Promise.resolve(review.databaseUrl('postgres')),
        () => undefined,
      ),
    /** The page of a saved change: sent, approved by another person, live. */
    async live(draftedHtml: string): Promise<void> {
      if (!asked) {
        asked = true;
        await anotherApprover(f.pool, {
          tenantId: f.realm.tenantId,
          environmentId: f.realm.environmentId,
        });
      }
      const before = await liveRelease();
      const patch = (
        await f.pool.query<{ id: string }>(
          'SELECT patch_id::text AS id FROM platform.customization_patches WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at DESC LIMIT 1',
          scope,
        )
      ).rows[0]!.id;
      assert.ok(draftedHtml.includes('data-customize-result="drafted"'));
      // A second approver changed who may do what: it is read once more.
      const again = await visit(CUSTOMIZE, {
        action: 'reviewChange',
        patchId: patch,
      });
      const withheld = /data-review-withheld>([^<]*)</u.exec(again.html)?.[1];
      assert.equal(withheld, undefined, 'it cannot be sent');
      assert.ok(
        again.html.includes('name="reviewToken"'),
        `it cannot be sent: ${String(again.status)} ${visibleText(again.html).slice(0, 1500)}`,
      );
      const sent = await visit(CUSTOMIZE, {
        action: 'sendReview',
        reviewToken: field(again.html, 'reviewToken'),
      });
      assert.match(sent.html, /data-customize-result="sent"/u, sent.html);
      const outcomes = await review.prepareRequested();
      const preparation = (
        await f.pool.query<{ id: string }>(
          'SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1',
          [patch],
        )
      ).rows[0]?.id;
      // Sending may have prepared it already: then the request says why it ended.
      const { rows: requests } = await f.pool.query<{ request: unknown }>(
        'SELECT to_jsonb(r) AS request FROM platform.staff_customize_review_requests r WHERE r.patch_id=$1',
        [patch],
      );
      assert.ok(preparation, JSON.stringify([outcomes, requests]));
      await review.approve(preparation as never, owner);
      const went = await review.activations();
      assert.notEqual(await liveRelease(), before, JSON.stringify(went));
    },
  };
}

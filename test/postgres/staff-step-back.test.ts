// postgres-suite: postgres-153 (estimate 200 s)
/**
 * ROAD-SIGNED-1: in a store with the real sign-in the owner, who is the only person
 * who can approve, takes the latest change back: asked for on Customize, prepared by
 * the staff worker, read and signed on Decisions with the passkey, live. What was
 * typed under it is there again when the same is added once more.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { expect } from '@playwright/test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  answeringStore,
  readAndConfirm,
} from '../helpers/answers-signed-world.js';
import { bakeryVersions, CRATES, text } from '../helpers/bakery.js';
import { ITEM } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { createMaterial } from '../helpers/staff-preview-client.js';
import { askStepBack, stepBackRequest } from '../helpers/step-back-world.js';

test('a sole owner takes the latest change back with their passkey, and what was typed is there again when it is added once more', async () => {
  const { first } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const { erpOrigin, identityOrigin: origin } = f.realm;
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
      const owner = await store.person(page);
      const customize = () => page.goto(erpOrigin + '/?customize');
      const panel = page.locator('[data-step-back]');

      // The application as we shipped it has nothing to go back to.
      await customize();
      await expect(panel).toHaveCount(0);

      const { preparation, patchId } = await store.sent(
        text('Crate count'),
        owner,
      );
      await readAndConfirm(page, origin, preparation);
      assert.deepEqual((await store.pass()).live, ['SWAPPED_VERIFIED']);
      const cookie = (await page.context().cookies(erpOrigin)).find(
        ({ name }) => name === '__Host-erp-session',
      )!;
      const item = await createMaterial(f, cookie.value);
      const typed = await f.pool.query(
        `UPDATE north_star_module.${physicalNameFor('table', ITEM)}
            SET ${physicalNameFor('column', CRATES)}='Forty-one crates'
          WHERE record_id=$1 RETURNING 1`,
        [item],
      );
      assert.equal(typed.rowCount, 1);
      const record = () =>
        page.goto(
          `${erpOrigin}/?${String(new URLSearchParams({ surface: 'northstar.app:surface.item_detail', record: item }))}`,
        );
      await record();
      await expect(page.getByText('Forty-one crates')).toBeVisible();

      await customize();
      await expect(panel.locator('[data-step-back-of]')).toContainText(
        'Crate count',
      );
      await askStepBack(page);
      // Asked twice is asked once: the page shows the request instead.
      await customize();
      await expect(
        page.getByRole('button', { name: 'Ask to go one step back' }),
      ).toHaveCount(0);
      await store.pass();
      const asked = await stepBackRequest(f.pool);
      assert.deepEqual(
        [asked.status, asked.refusal, asked.detail],
        ['PREPARED', null, null],
      );
      await customize();
      await expect(
        panel.locator('[data-step-back-mine=PREPARED]'),
      ).toContainText('you can approve it yourself');

      // The terms change between the yes and the worker: it ends there, the owner
      // reads why, and nothing is approved. A new yes is a new one.
      await page.clock.install();
      const overtaken = await readAndConfirm(page, origin, asked.preparation!);
      const gone = await anotherApprover(f.pool, f.realm);
      await f.pool.query(
        'SELECT platform.set_release_approver_eligibility($1,$2,false,$3,$4)',
        [f.realm.tenantId, gone, randomUUID(), randomUUID()],
      );
      assert.deepEqual((await store.pass()).live, []);
      assert.deepEqual(
        await store.receipt(overtaken.proof),
        {
          refusal: 'not-applied',
          why: 'reviewed decision changed',
          approvals: 0,
        },
        'a yes to terms that changed was not ended with its reason',
      );
      await page.clock.fastForward(36_000);
      await expect(
        page.getByText(
          /^Not applied, because the terms changed after you reviewed them/u,
        ),
      ).toBeVisible();

      const { read, proof } = await readAndConfirm(
        page,
        origin,
        asked.preparation!,
      );
      assert.equal(read, await store.stored(asked.preparation!));
      for (const words of [
        'One step back: what went live last is taken back',
        'Goes away, and is kept with everything typed in it: “Crate count” on Item.',
        'People given a role with all permissions while it was live lose what it added',
      ])
        assert.ok(read!.includes(words), read!);
      assert.deepEqual((await store.pass()).live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await store.receipt(proof), {
        refusal: null,
        why: null,
        approvals: 1,
      });
      const { rows } = await f.pool.query<{ own: Record<string, unknown> }>(
        'SELECT staff_own_approval AS own FROM platform.release_approvals WHERE preparation_id=$1',
        [asked.preparation],
      );
      assert.equal(rows[0]!.own?.reason, 'sole-owner');
      await record();
      await expect(page.getByText('PART-AX19').first()).toBeVisible();
      await expect(page.getByText('Forty-one crates')).toHaveCount(0);
      await customize();
      await expect(panel.locator('[data-step-back-mine=LIVE]')).toContainText(
        'Done: the version before is live again.',
      );
      await expect(
        page.getByRole('button', { name: 'Ask to go one step back' }),
      ).toHaveCount(0);

      const line = async () =>
        (await f.review!.drafting.staffReviewRequestLines(owner))!.find(
          (one) => one.patchId === patchId,
        );
      assert.equal((await line())?.status, 'TAKEN_BACK');

      // Everybody who may open the drafting screens reads that nobody else checked it.
      await page.goto(erpOrigin + previewPaths(f).builder);
      await expect(
        page.locator('[data-own-approval]', { hasText: 'One step back' }),
      ).toContainText('nobody else checked it');

      // The very same change, by the same person, is the first thing after it.
      const again = await store.sent(text('Crate count'), owner);
      assert.equal(again.patchId, patchId);
      assert.equal((await line())?.status, 'PREPARED');
      const back = await readAndConfirm(page, origin, again.preparation);
      assert.ok(
        back.read!.includes('What was typed before comes back'),
        back.read!,
      );
      assert.deepEqual((await store.pass()).live, ['SWAPPED_VERIFIED']);
      assert.equal((await line())?.status, 'LIVE');
      await record();
      await expect(page.getByText('Forty-one crates')).toBeVisible();
    },
    {
      drafts: true,
      customize: {},
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});

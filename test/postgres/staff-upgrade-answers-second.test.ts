// postgres-suite: postgres-909 (estimate 170 s)
/**
 * ROAD-SIGNED-2: with two people, the owner answers a new version of ours on
 * Customize and the other one approves it. Whoever answered cannot; the colleague
 * reads who did, and is not asked beside them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { expect } from '@playwright/test';

import {
  answeringStore,
  liveBefore,
  readAndConfirm,
} from '../helpers/answers-signed-world.js';
import { bakeryVersions, text } from '../helpers/bakery.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { secondApprover } from '../helpers/step-back-world.js';
import {
  answersRequest,
  pressAnswers,
  questionAbout,
  untilAsked,
  worker,
} from '../helpers/upgrade-answers-world.js';

test('a second person approves what the owner answered, and the owner cannot', async () => {
  const { first, next } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const { erpOrigin, identityOrigin: origin } = f.realm;
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
      const other = await secondApprover(browser, f, page);
      await store.open();
      await store.deploy(next);
      const pass = worker(store, next);
      await pass();
      await untilAsked(f.pool);
      const customize = () => page.goto(erpOrigin + '/?customize');

      // Answered, withdrawn before anybody decided, and answered again.
      const answer = async () => {
        await customize();
        for (const label of ['Crate count', 'Tray count'])
          await questionAbout(page, label).getByLabel('Leave it out').check();
        await pressAnswers(page);
        await pass();
        const sent = await answersRequest(f.pool);
        assert.deepEqual([sent.status, sent.refusal], ['PREPARED', null]);
        return sent;
      };
      const gone = await answer();
      await customize();
      await page.getByRole('button', { name: 'Withdraw them' }).click();
      await page.getByRole('heading', { name: 'Withdrawn' }).waitFor();
      await assert.rejects(
        readAndConfirm(other, origin, gone.preparation!),
        /it is not found on Decisions/u,
        'withdrawn answers could still be approved',
      );
      await pass();
      await untilAsked(f.pool);
      const sent = await answer();
      assert.notEqual(sent.preparation, gone.preparation);
      assert.equal(sent.upgrade, gone.upgrade);

      await customize();
      await expect(page.locator('[data-upgrade-mine=PREPARED]')).toContainText(
        'for somebody else to approve',
      );
      await assert.rejects(
        readAndConfirm(page, origin, sent.preparation!),
        'whoever answered could approve it',
      );
      const { read, proof } = await readAndConfirm(
        other,
        origin,
        sent.preparation!,
      );
      assert.ok(
        read!.includes('- Left out: Adds the field “Tray count”'),
        read!,
      );
      assert.deepEqual((await pass()).live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await store.receipt(proof), {
        refusal: null,
        why: null,
        approvals: 1,
      });
      await customize();
      await expect(page.locator('[data-upgrade-mine=LIVE]')).toContainText(
        'Done: approved, and the new version is live with your answers.',
      );
    },
    {
      drafts: true,
      customize: {},
      afterInstall: ({ databaseUrl }) =>
        liveBefore(
          databaseUrl('postgres'),
          first,
          text('Tray count'),
          text('Crate count'),
        ),
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});

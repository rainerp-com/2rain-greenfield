// postgres-suite: postgres-392 (estimate 160 s)
/**
 * ROAD-SIGNED-1: a new version of ours goes live and is taken back the same way as a
 * change: the owner asks for it, and somebody else reads it and approves it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { expect } from '@playwright/test';

import {
  answeringStore,
  readAndConfirm,
} from '../helpers/answers-signed-world.js';
import { bakeryVersions, text } from '../helpers/bakery.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  askStepBack,
  designReviewerMay,
  secondApprover,
  stepBackRequest,
} from '../helpers/step-back-world.js';

test('a second person approves the way back from a new version of ours', async () => {
  const { first, next } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const { erpOrigin, identityOrigin: origin } = f.realm;
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
      const owner = await store.person(page);
      const other = await secondApprover(browser, f, page);
      const live = async () =>
        (
          await f.pool.query<{ release: string }>(
            'SELECT release_id AS release FROM platform.active_release_pointers WHERE tenant_id=$1',
            [f.realm.tenantId],
          )
        ).rows[0]!.release;
      const signed = async (
        preparation: string,
        version?: typeof next,
      ): Promise<string> => {
        const { read, proof } = await readAndConfirm(
          other,
          origin,
          preparation,
        );
        const { live: outcome } = await store.pass(version);
        assert.deepEqual(await store.receipt(proof), {
          refusal: null,
          why: null,
          approvals: 1,
        });
        assert.deepEqual(outcome, ['SWAPPED_VERIFIED']);
        return read!;
      };
      const customize = async () => {
        await page.goto(erpOrigin + '/?customize');
        return page.locator('[data-step-back]');
      };

      // Our next version goes live, and is taken back the same way.
      await signed((await store.sent(text('Tray note'), owner)).preparation);
      const company = await live();
      await store.boot(next);
      const put = (await store.pass(next)).staged[0]?.preparationId;
      assert.ok(put, 'the new version was not put up');
      await signed(put, next);
      assert.notEqual(await live(), company);
      await expect(
        (await customize()).locator('[data-step-back-of]'),
      ).toContainText('the new version of the application');
      await askStepBack(page);
      await store.pass(next);
      const back = await stepBackRequest(f.pool);
      assert.deepEqual([back.status, back.refusal], ['PREPARED', null]);
      const { principalId: second } = await store.person(other);
      assert.deepEqual(
        await designReviewerMay(f, second, back.preparation!),
        { asked: false, recorded: false },
        'who reviews designs could decide the way back from a version of ours',
      );
      const words = await signed(back.preparation!, next);
      assert.ok(words.startsWith('One step back: '), words);
      assert.equal(await live(), company);
      // It waits for a decision again, as every version of ours does, and is not live
      // before somebody says yes to it once more.
      const again = await store.pass(next);
      assert.deepEqual(
        [again.live, again.staged.map(({ status }) => status)],
        [[], ['prepared']],
      );
      assert.equal(await live(), company);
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

// postgres-suite: postgres-906 (estimate 160 s)
/**
 * ROAD-SIGNED-1: with two people, the owner asks for a step back and the other one
 * approves it. A step back that cannot be is refused, and Customize says why.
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
import { signedDocket } from '../helpers/signed-docket.js';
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

test('a second person approves the way back from a change, and whoever asked cannot', async () => {
  const { first } = bakeryVersions();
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
      const signed = async (preparation: string): Promise<string> => {
        const { read, proof } = await readAndConfirm(
          other,
          origin,
          preparation,
        );
        const { live: outcome } = await store.pass();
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

      await signed((await store.sent(text('Shelf note'), owner)).preparation);
      const before = await live();
      await signed((await store.sent(text('Crate note'), owner)).preparation);
      await customize();
      await askStepBack(page);
      await store.pass();
      const { preparation } = await stepBackRequest(f.pool);
      assert.ok(preparation);
      await expect(
        (await customize()).locator('[data-step-back-mine=PREPARED]'),
      ).toContainText('for somebody else to approve');
      // The owner asked, so the owner cannot read it to say yes.
      await assert.rejects(
        readAndConfirm(page, origin, preparation),
        'whoever asked for it could approve it',
      );
      const { principalId: second } = await store.person(other);
      assert.deepEqual(
        await designReviewerMay(f, second, preparation),
        { asked: true, recorded: true },
        'who reviews designs cannot decide the way back from a change',
      );
      const said = await signed(preparation);
      assert.ok(said.includes('“Crate note” on Item'), said);
      assert.equal(await live(), before);
      await expect(
        (await customize()).locator('[data-step-back-mine=LIVE]'),
      ).toContainText('Done: approved');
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

test('a step back that would bring signed words back is refused, and Customize says why', async () => {
  const { first } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
      const open = () => page.goto(f.realm.erpOrigin + '/?customize');
      await open();
      await askStepBack(page);
      await store.pass();
      const { status, refusal, detail } = await stepBackRequest(f.pool);
      assert.deepEqual(
        [status, refusal, detail],
        ['REFUSED', 'STEP_BACK_REFUSED', 'CUSTOMIZE_SIGNATURE_SLOT_KEPT'],
      );
      await open();
      await expect(page.locator('[data-step-back-mine=REFUSED]')).toContainText(
        'signed words never come back under the same number; make a change instead',
      );
    },
    {
      drafts: true,
      customize: {},
      afterInstall: ({ databaseUrl }) =>
        liveBefore(databaseUrl('postgres'), first, signedDocket),
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});

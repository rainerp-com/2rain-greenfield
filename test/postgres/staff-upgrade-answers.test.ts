// postgres-suite: postgres-907 (estimate 200 s)
/**
 * ROAD-SIGNED-2: in a store with the real sign-in an owner answers a new version of
 * ours on Customize. While it is shut nobody is asked. An answer that does not fit
 * comes back in words. The version goes live by their passkey, and one step back
 * shows again what was put away.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { expect } from '@playwright/test';

import { physicalNameFor } from '../../packages/compiler/src/index.js';
import {
  answeringStore,
  liveBefore,
  readAndConfirm,
} from '../helpers/answers-signed-world.js';
import { bakeryVersions, CRATES, text } from '../helpers/bakery.js';
import { ITEM } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { createMaterial } from '../helpers/staff-preview-client.js';
import { askStepBack, stepBackRequest } from '../helpers/step-back-world.js';
import {
  answersRequest,
  pressAnswers,
  questionAbout,
  untilAsked,
  worker,
} from '../helpers/upgrade-answers-world.js';

test('an owner answers a new version on the page, reads why an answer does not fit, signs it, and takes it back', async () => {
  const { first, next } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const { erpOrigin, identityOrigin: origin } = f.realm;
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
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
      const customize = () => page.goto(erpOrigin + '/?customize');
      const questions = page.locator('[data-customize-upgrade-answers]');
      const mine = (status: string) =>
        page.locator(`[data-upgrade-mine=${status}]`);
      const live = async () =>
        (
          await f.pool.query<{ release: string }>(
            'SELECT release_id AS release FROM platform.active_release_pointers WHERE tenant_id=$1',
            [f.realm.tenantId],
          )
        ).rows[0]!.release;
      const before = await live();

      // Shut: the person reads that a version is there, and is asked nothing.
      await store.shut();
      await store.deploy(next);
      const pass = worker(store, next);
      await pass();
      await customize();
      await expect(
        page.locator('[data-customize-upgrade-stands=asks]'),
      ).toContainText('It cannot be answered on this page yet');
      await expect(questions).toHaveCount(0);

      // Open: the worker works out what is asked, and the page asks it.
      await store.open();
      await pass();
      await untilAsked(f.pool);
      await customize();
      await expect(questions.getByRole('heading')).toHaveText(
        'The new version needs 2 answers from you',
      );
      await expect(questionAbout(page, 'Crate count')).toContainText(
        '1 record has something saved in “Crate count”.',
      );
      await questionAbout(page, 'Crate count')
        .getByLabel('Leave it out')
        .check();
      const tray = questionAbout(page, 'Tray count');
      await tray.getByLabel('Change it to fit').check();
      // A name that the new version brings as well.
      await tray.getByLabel('Name', { exact: true }).fill('Crate count');
      await pressAnswers(page);
      await customize();
      await expect(mine('REQUESTED')).toContainText(
        'The staff worker prepares the new version with your answers',
      );
      await expect(questions).toHaveCount(0);
      await pass();
      const refused = await answersRequest(f.pool);
      assert.deepEqual(
        [refused.status, refused.refusal, refused.preparation],
        ['REFUSED', 'ANSWERS_REFUSED', null],
        JSON.stringify(refused),
      );
      await customize();
      await expect(page.locator('[data-upgrade-problem]')).toContainText(
        'Adds the field “Tray count” (Item): This name is taken in the new version too. Choose another one.',
      );
      // What was sent stands there again.
      await expect(tray.getByLabel('Name', { exact: true })).toHaveValue(
        'Crate count',
      );
      await expect(
        questionAbout(page, 'Crate count').getByLabel('Leave it out'),
      ).toBeChecked();
      await tray.getByLabel('Name', { exact: true }).fill('Trays of ours');
      await pressAnswers(page);
      assert.equal(await live(), before);
      await pass();
      const sent = await answersRequest(f.pool);
      assert.deepEqual(
        [sent.status, sent.refusal, sent.detail],
        ['PREPARED', null, null],
      );
      await customize();
      await expect(mine('PREPARED')).toContainText(
        'you can approve it yourself',
      );

      const { read, proof } = await readAndConfirm(
        page,
        origin,
        sent.preparation!,
      );
      assert.equal(read, await store.stored(sent.preparation!));
      for (const words of [
        '- Changed to fit: Adds the field “Tray count”. In its place: Adds the field “Trays of ours”.',
        '- Left out: Adds the field “Crate count”.',
      ])
        assert.ok(read!.includes(words), read!);
      assert.deepEqual((await pass()).live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await store.receipt(proof), {
        refusal: null,
        why: null,
        approvals: 1,
      });
      await customize();
      await expect(mine('LIVE')).toContainText(
        'the new version is live with your answers',
      );
      await record();
      await expect(page.getByText('Trays of ours').first()).toBeVisible();
      await expect(page.getByText('Forty-one crates')).toHaveCount(0);

      // One step back: the version before, with what was put away.
      await customize();
      await askStepBack(page);
      await pass();
      const back = await stepBackRequest(f.pool);
      assert.deepEqual([back.status, back.refusal], ['PREPARED', null]);
      await readAndConfirm(page, origin, back.preparation!);
      assert.deepEqual((await pass()).live, ['SWAPPED_VERIFIED']);
      assert.equal(await live(), before);
      await record();
      await expect(page.getByText('Forty-one crates')).toBeVisible();

      // It is asked again, with the answers of before filled in, and put up for a
      // decision by nobody but a person.
      await pass();
      await untilAsked(f.pool);
      assert.deepEqual((await pass()).staged, []);
      await customize();
      await expect(tray.getByLabel('Name', { exact: true })).toHaveValue(
        'Trays of ours',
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

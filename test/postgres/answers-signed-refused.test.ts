// postgres-suite: postgres-874 (estimate 240 s)
/**
 * ANSWERS-SIGNED-1: a second approver, who made no change, signs what the owner
 * answered. Before that the text is not the one of the stored answers: one word is
 * another, or the answers of the row are others. That is refused for good, and the
 * person who pressed reads that it was not recorded.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { expect } from '@playwright/test';

import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { renderedDiffDigest } from '../../packages/customization/src/index.js';
import { upgradeIdOf } from '../../packages/postgres-provider/src/upgrade-record.js';
import {
  answeringStore,
  readAndConfirm,
} from '../helpers/answers-signed-world.js';
import { bakeryVersions, text } from '../helpers/bakery.js';
import { answerBoth } from '../helpers/upgrade-answers-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { provisionDecisionMembership } from '../helpers/staff-decision-checks.js';

test('a second approver signs what was answered; other words or other answers are refused, and they read so', async () => {
  const { first, next } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const { pool, realm } = f;
      const origin = realm.identityOrigin;
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page: ownerPage } = await ownerPageFor(browser, f);
      const owner = await store.person(ownerPage);
      for (const label of ['Crate count', 'Tray count']) {
        const { preparation } = await store.sent(text(label), owner);
        await readAndConfirm(ownerPage, origin, preparation);
        assert.deepEqual((await store.pass()).live, ['SWAPPED_VERIFIED']);
      }
      await store.deploy(next);
      await store.open();
      const { preparation, upgradeId } = await answerBoth(
        f,
        store,
        next,
        owner,
        text('Crates of ours'),
      );

      // Somebody who made none of it, at a browser of their own.
      await ownerPage.goto(origin + '/staff');
      await ownerPage
        .getByLabel('Staff name', { exact: true })
        .fill('Second person');
      await ownerPage
        .getByLabel('Verified recovery contact')
        .fill('attended handoff');
      await ownerPage
        .getByRole('button', { name: 'Invite staff member' })
        .click();
      const link = await ownerPage.getByLabel('Enrollment link').inputValue();
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await passkeyDevice(context, page);
      await enroll(page, f, link.split('#invite=')[1]!);
      await signIn(page, f);
      const { principalId: second } = await store.person(page);
      await provisionDecisionMembership(pool, {
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        principal: second,
        company: null,
      });
      await pool.query(
        'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
        [realm.tenantId, second, randomUUID(), randomUUID()],
      );
      await page.clock.install();

      /** The stored rows as somebody could have changed them, and back again. */
      const replaced = async (sql: string, values: unknown[]) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          assert.equal((await client.query(sql, values)).rowCount, 1);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      const refused = async (what: string) => {
        // They press more often here than one address may in a quarter of an hour:
        // that time has passed, as the sign-in itself reckons it.
        await pool.query(
          "UPDATE platform.staff_attempts SET window_start=window_start-interval '16 minutes'",
        );
        const { proof } = await readAndConfirm(page, origin, preparation);
        assert.deepEqual((await store.pass(next)).live, [], what);
        assert.deepEqual(
          await store.receipt(proof),
          {
            refusal: 'not-applied',
            why: 'reviewed text differs',
            approvals: 0,
          },
          'it was refused, and nobody is told',
        );
        await page.clock.fastForward(36_000);
        await expect(
          page.getByText(/^Not recorded, and nothing was approved or changed/u),
        ).toBeVisible();
      };
      const truth = await store.stored(preparation);
      const words = (one: string) =>
        replaced(
          `UPDATE platform.release_activation_preparations
              SET reviewed_diff=$2, rendered_diff_evidence_digest=decode($3,'hex') WHERE preparation_id=$1`,
          [preparation, one, renderedDiffDigest(one)],
        );
      const other = truth.replace('- Left out: Adds', '- Left out: Removes');
      assert.notEqual(other, truth);
      await words(other);
      await refused('a text with another word was approved');
      await words(truth);

      const { rows } = await pool.query<{ id: string; payload: Buffer }>(
        'SELECT upgrade_id AS id, payload FROM platform.customization_upgrades WHERE upgrade_id=$1',
        [upgradeId],
      );
      const { id, payload } = rows[0]!;
      const saved = JSON.parse(payload.toString('utf8')) as {
        answers: { answer: { do: string; to?: unknown } }[];
      };
      const others = Buffer.from(
        canonicalize({
          ...saved,
          answers: saved.answers.map((one) =>
            one.answer.do === 'change'
              ? { ...one, answer: { do: 'leaveOut', with: [] } }
              : one,
          ),
        }),
      );
      const row = (from: string, to: string, bytes: Buffer) =>
        replaced(
          // The request goes with it, so that the words alone are at stake.
          `WITH asked AS (UPDATE platform.staff_customize_review_requests SET upgrade_id=$2 WHERE upgrade_id=$1)
           UPDATE platform.customization_upgrades
              SET upgrade_id=$2, payload=$3, payload_digest=encode(sha256($3),'hex') WHERE upgrade_id=$1`,
          [from, to, bytes],
        );
      await row(id, upgradeIdOf(others), others);
      await refused('a yes to other answers was recorded');
      // The same answers under the ID of the true ones: the row is no upgrade.
      await row(upgradeIdOf(others), id, others);
      await refused('a yes to a row that was altered was recorded');
      await row(id, id, payload);

      // The very review that was put up: read, signed, recorded and live.
      const { read, proof } = await readAndConfirm(page, origin, preparation);
      assert.equal(read, truth);
      assert.deepEqual((await store.pass(next)).live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await store.receipt(proof), {
        refusal: null,
        why: null,
        approvals: 1,
      });
      await page.clock.fastForward(36_000);
      await expect(
        page.getByText(`Confirmed. Decision reference ${proof}`),
      ).toBeVisible();
    },
    {
      drafts: true,
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});

// postgres-suite: postgres-840 (estimate 200 s)
/**
 * BILL-CONTROL-1, clicked: the signed-in owner says how far a line of a supplier
 * bill may be above its agreement, and what becomes of money paid before a bill,
 * on the two forms that are there. Each is closed until it is opened by its own
 * name, on the form and in the database.
 *
 * Disclosed fixture setup: the company starts with its bills, payments, its own
 * agreements, a plain approval of Issue and a role in its release.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  agreements,
  plainApproval,
  roles,
} from '../helpers/bill-control-designs.js';
import {
  booksAuthored,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  COMPILE_WAIT,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import { openBuilder } from '../helpers/owner-clicks-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { setStaffPart } from '../helpers/staff-parts.js';

function company() {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const authored = {
    ...booksAuthored([
      supplierTypes(),
      ...agreements(),
      plainApproval(),
      ...roles(),
    ]),
    package: shipped.package,
  } as Json;
  return {
    authored,
    compiled: nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  };
}

test(
  'BILL-CONTROL-1: an owner sets both by clicking, each once it was opened by its name',
  { timeout: 900_000 },
  async () => {
    let o: OwnerClicks | undefined;
    try {
      await withStaffBrowser(
        async (f) => {
          const { realm } = f;
          const review = f.review!;
          const browser = await launchStaffBrowser(f);
          review.onClose(() => browser.close());
          const { page } = await ownerPageFor(browser, f);
          const owner = (o = ownerClicks(
            page,
            realm.erpOrigin,
            realm.identityOrigin,
          ));
          /** Whether the database still keeps the change that was saved last. */
          const waits = async () =>
            (
              await f.pool.query<{ waits: boolean }>(
                `SELECT north_star_internal.staff_part_waits(tenant_id,environment_id,convert_from(payload,'UTF8')::jsonb) AS waits
                   FROM platform.customization_patches WHERE (tenant_id,environment_id)=($1,$2)
                  ORDER BY created_at DESC LIMIT 1`,
                [realm.tenantId, realm.environmentId],
              )
            ).rows[0]!.waits;
          /** Saved, refused by the database while closed, then sent and live. */
          const goLive = async (
            part: 'approvalLines' | 'supplierMoney',
            why: string,
            words: RegExp,
          ) => {
            await owner.press('Save draft', COMPILE_WAIT);
            assert.match(await owner.text(), /Draft saved for review/u);
            assert.equal(await waits(), false);
            await setStaffPart(f, 'close-kinds', part);
            assert.equal(await waits(), true, why);
            await setStaffPart(f, 'open-kinds', part);
            await owner.press('Send for review', 4 * COMPILE_WAIT);
            assert.match(await owner.text(), /Sent for review/u);
            let ready: { id: string; author: string; diff: string } | undefined;
            for (const deadline = Date.now() + 180_000; !ready;) {
              ready = (
                await f.pool.query<{
                  id: string;
                  author: string;
                  diff: string;
                }>(
                  `SELECT p.preparation_id::text AS id, k.authored_by::text AS author,
                          north_star_internal.staff_release_terms(p.tenant_id,p.environment_id,p.preparation_id,'customize')->>'diff' AS diff
                     FROM platform.release_activation_preparations p
                     JOIN platform.customization_patches k ON k.patch_id = p.staff_review_patch_id
                    WHERE (p.tenant_id,p.environment_id)=($1,$2)
                      AND k.patch_id = (SELECT patch_id FROM platform.customization_patches
                                         WHERE (tenant_id,environment_id)=($1,$2) ORDER BY created_at DESC LIMIT 1)`,
                  [realm.tenantId, realm.environmentId],
                )
              ).rows[0];
              assert.ok(Date.now() < deadline, `${part} was never prepared`);
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            assert.match(
              ready.diff.replaceAll('\\"', '"'),
              words,
              'who approves does not read what changes',
            );
            await review.approve(ready.id as never, ready.author as never);
            await review.activations();
            await openBuilder(owner);
          };

          // ---- how far a line may be above its agreement
          const approval = () => owner.form('Preview approval');
          await openBuilder(owner);
          await owner.reveal('Approval of a move');
          assert.equal(await page.locator('[data-approval-lines]').count(), 0);
          await setStaffPart(f, 'open-kinds', 'approvalLines');
          await openBuilder(owner);
          await owner.reveal('Approval of a move');
          await owner.fill(
            'Move',
            'Office bill: Issue (approved by anyone who may)',
            approval(),
          );
          await owner.fill(
            'Figure of the lines (1)',
            'Lines: Unit price',
            approval(),
          );
          await owner.fill(
            'May not be above (1)',
            'Loom agreement: Agreed price',
            approval(),
          );
          await owner.fill('By more than, in percent (1)', '5', approval());
          await owner.fill(
            'By more than, as an amount (1)',
            '0.50',
            approval(),
          );
          await owner.fill(
            'Figure of the lines (2)',
            'Lines: Quantity',
            approval(),
          );
          await owner.fill(
            'May not be above (2)',
            'Loom agreement: Came',
            approval(),
          );
          await owner.fill('By more than, in percent (2)', '0', approval());
          await owner.fill(
            'Who lets a line through that is above',
            'Checker',
            approval(),
          );
          await owner.press('Preview approval');
          assert.match(await owner.text(), /Unit price[\s\S]*5 % or 0\.5/u);
          await goLive(
            'approvalLines',
            'BILL-CONTROL-1 closed: approval by lines goes live with nothing opened',
            /Unit price[\s\S]*Checker/u,
          );
          await owner.reveal('Approval of a move');
          assert.match(
            await owner.text(),
            /Office bill: Issue/u,
            'the approval form is gone after it went live',
          );

          // ---- money paid before the bill
          assert.doesNotMatch(await owner.text(), /paid in advance/u);
          await setStaffPart(f, 'open-kinds', 'supplierMoney');
          await openBuilder(owner);
          const money = () => owner.form('Preview refund');
          await owner.reveal('Money back, held or paid in advance');
          assert.match(await owner.text(), /accountant’s decision/u);
          await owner.fill('Refund record name', 'Early money', money());
          await owner.fill(
            'Credit of a customer, or money paid to a supplier',
            'Office payment · Party',
            money(),
          );
          await owner.fill(
            'What to do with the credit',
            'Money paid to a supplier: paid in advance, on Prepaid expense',
            money(),
          );
          await owner.fill('Refund number prefix', 'EM', money());
          await owner.fill(
            'Refund application record name',
            'Early use',
            money(),
          );
          await owner.press('Preview refund');
          assert.match(
            await owner.text(),
            /It debits Prepaid expense and credits payables/u,
          );
          await goLive(
            'supplierMoney',
            'BILL-CONTROL-1 closed: a supplier’s money goes live with nothing opened',
            /Prepaid expense account until it is used on a bill[\s\S]*accountant’s decision/u,
          );
          await owner.home();
          await owner.sidebar('Early money');
        },
        {
          drafts: true,
          clientAddresses: true,
          sticky: () => true,
          initial: company(),
        },
      );
    } catch (error) {
      if (error instanceof Error && o)
        error.message += '\nlast steps:\n' + o.trace().slice(-12).join('\n');
      throw error;
    }
  },
);

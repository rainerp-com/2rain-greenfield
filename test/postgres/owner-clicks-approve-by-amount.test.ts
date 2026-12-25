// postgres-suite: postgres-475 (estimate 240 s)
/**
 * APPROVE-BY-AMOUNT-1, clicked: the signed-in owner sets who approves a claim
 * from which amount, on the approval form that is there, after it was opened by
 * its own name. Then exactly 1,000.00 goes through with nobody asked, 1,000.01
 * waits for Sam, and 12,000.00 for Sam and after that for the owner.
 *
 * Disclosed fixture setup: the company starts with the record type, its plain
 * approval and the role Lead in its release; the design's own steps are clicked
 * in owner-clicks-approval-people.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import { parseCustomizationPatch } from '../../packages/customization/src/patch.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  COMPILE_WAIT,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import { openBuilder } from '../helpers/owner-clicks-designs.js';
import { giveRole, inviteStaff } from '../helpers/owner-clicks-repair.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from '../helpers/staff-browser-sign-in.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const CLAIMS = `${NS}:entity.custom_claims`;
const right = (local: string) => `${NS}:permission.${local}`;

/** Claims with an amount, an approval of Agree by anyone, and a role Lead. */
function claims() {
  const patches = [
    {
      kind: 'addRecordType',
      label: 'Claims',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        {
          label: 'Amount',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
          required: true,
        },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: CLAIMS,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Agreed' }],
      transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
    },
    { kind: 'requireApproval', entity: CLAIMS, action: 'Agree' },
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: 'lead',
        label: 'Lead',
        applicationPermissions: [
          right('custom_claims_read'),
          right('custom_claims_approve_agree'),
          right('legal_entity_read'),
        ],
      },
    },
  ].map((patch) => {
    const parsed = parseCustomizationPatch(patch);
    assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return parsed.patch;
  });
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const applied = applyCustomizationPatches(shipped, patches);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = { ...applied.authored, package: shipped.package } as Row;
  return {
    authored,
    compiled: nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  };
}

test('an owner sets who approves from which amount by clicking, and it holds to the cent', async () => {
  const people: Record<string, OwnerClicks> = {};
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm } = f;
        const review = f.review!;
        const browser = await launchStaffBrowser(f);
        review.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (people.owner = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        await o.sidebar('Locations');
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const company = o.record();

        // Closed until it is opened by its own name.
        const form = () => o.form('Preview approval');
        await openBuilder(o);
        await o.reveal('Approval of a move');
        assert.equal(await page.locator('[data-approval-amounts]').count(), 0);
        await setStaffPart(f, 'open-kinds', 'approvalAmount');
        await openBuilder(o);
        await o.reveal('Approval of a move');
        await o.fill(
          'Move',
          'Claims: Agree (approved by anyone who may)',
          form(),
        );
        await o.fill('Amount', 'Claims: Amount (CAD)', form());
        await o.fill('Above (limit 1)', '1,000', form());
        await o.fill('Approved by (limit 1)', 'Lead', form());
        await o.fill('And above (limit 2)', '10,000.00', form());
        await o.fill('Approved by (limit 2)', 'The owner', form());
        await o.press('Preview approval');
        const told =
          /Claims "Agree": decided by amount \("Amount"\): up to 1,000\.00 CAD nobody approves; above 1,000\.00 CAD the staff role "Lead"; above 10,000\.00 CAD the owner, after the one before/u;
        assert.match(await o.text(), told);
        await o.press('Save draft', COMPILE_WAIT);
        assert.match(await o.text(), /Draft saved for review/u);
        // The database's own wall: closed by its name, and the owner's to write.
        const wall = async (author: 'owner' | 'other') =>
          (
            await f.pool.query<{ waits: boolean; kept: boolean }>(
              `SELECT north_star_internal.staff_part_waits(k.tenant_id,k.environment_id,c.change) AS waits,
                      north_star_internal.staff_approvals_kept(k.tenant_id,k.environment_id,p.release_id,c.change,
                        CASE WHEN $3 = 'owner' THEN k.authored_by ELSE gen_random_uuid() END) AS kept
                 FROM platform.customization_patches k
                 JOIN platform.active_release_pointers p USING (tenant_id, environment_id)
                 CROSS JOIN LATERAL (SELECT convert_from(k.payload,'UTF8')::jsonb AS change) c
                WHERE (k.tenant_id,k.environment_id)=($1,$2) AND k.patch_kind='requireApproval'`,
              [realm.tenantId, realm.environmentId, author],
            )
          ).rows;
        assert.deepEqual(await wall('owner'), [{ waits: false, kept: true }]);
        assert.equal(
          (await wall('other'))[0]?.kept,
          false,
          'APPROVE-BY-AMOUNT-1 seat: limits by a person without the owner’s seat were let through',
        );
        await setStaffPart(f, 'close-kinds', 'approvalAmount');
        assert.equal(
          (await wall('owner'))[0]?.waits,
          true,
          'APPROVE-BY-AMOUNT-1 closed: the database lets limits through that nobody opened',
        );
        await setStaffPart(f, 'open-kinds', 'approvalAmount');
        await o.press('Send for review', 4 * COMPILE_WAIT);
        assert.match(await o.text(), /Sent for review/u);
        const title = 'Approval of Agree: who approves, by amount';
        let line: string | undefined;
        for (const deadline = Date.now() + 120_000; ;) {
          line = await o.requestLine(title);
          if (/Ready on Decisions/u.test(line ?? '')) break;
          assert.ok(Date.now() < deadline, 'its request line says: ' + line);
          await new Promise((resolve) => setTimeout(resolve, 2000));
          await openBuilder(o);
        }
        // The reviewer's press on Decisions is clicked in the journey named above.
        const [prepared] = (
          await f.pool.query<{ id: string; author: string; diff: string }>(
            `SELECT p.preparation_id::text AS id, k.authored_by::text AS author,
                    north_star_internal.staff_release_terms(p.tenant_id,p.environment_id,p.preparation_id,'customize')->>'diff' AS diff
               FROM platform.release_activation_preparations p
               JOIN platform.customization_patches k ON k.patch_id = p.staff_review_patch_id
              WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
            [realm.tenantId, realm.environmentId],
          )
        ).rows;
        assert.match(
          (prepared?.diff ?? '').replaceAll('\\"', '"'),
          told,
          'the reviewer does not read the limits',
        );
        await review.approve(prepared!.id as never, prepared!.author as never);
        await review.activations();

        const { token, staffId } = await inviteStaff(page, f, 'Sam Lead');
        const context = await (
          await secondComputer(f, '127.0.0.3')
        ).newContext();
        const theirs = await context.newPage();
        theirs.setDefaultTimeout(15000);
        await passkeyDevice(context, theirs);
        await enroll(theirs, f, token);
        await signIn(theirs, f);
        // The staff worker applies the decision, as it does beside a deployment.
        let given = false;
        await Promise.all([
          giveRole(page, f, {
            staffId,
            person: 'Sam Lead',
            company,
            role: 'Lead',
          }).finally(() => (given = true)),
          (async () => {
            while (!given) {
              await review.activations();
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
          })(),
        ]);
        const sam = (people.sam = ownerClicks(
          theirs,
          realm.erpOrigin,
          realm.identityOrigin,
        ));

        const claim = async (name: string, amount: string) => {
          await o.home();
          await o.sidebar('Claims');
          await o.press('New');
          await o.fill('Name', name);
          await o.fill('Amount CAD', amount);
          await o.press('Save');
          assert.equal(await o.heading(), 'Edit ' + name);
          await o.sidebar('Claims');
          await o.open(name);
          assert.equal(await o.heading(), name);
          return o.address();
        };
        const agree = async (at: string) => {
          await o.visit(at);
          await o.press('Agree');
          assert.equal((await o.preview()).title, 'Confirm Agree');
          await o.press('Confirm Agree');
          assert.match(await o.text(), /Agree complete\./u);
        };
        const ask = async (at: string) => {
          await o.visit(at);
          await o.press('Agree');
          assert.equal(await o.heading(), 'Agree needs an approval');
          await o.press('Ask for approval');
          assert.equal(await o.heading(), 'Approval asked for');
        };
        const samApproves = async (
          at: string,
          amount: RegExp,
          says: RegExp,
        ) => {
          await sam.visit(at);
          assert.match(await sam.text(), amount);
          await sam.fill('Reason', 'Receipts checked');
          await sam.press('Approve');
          assert.match(await sam.text(), says);
        };

        await agree(await claim('Exactly the limit', '1000.00'));

        const cent = await claim('One cent more', '1000.01');
        await ask(cent);
        await samApproves(cent, /1,000\.01 CAD/u, /Decision recorded\./u);
        await agree(cent);

        const large = await claim('Large', '12000');
        await ask(large);
        await samApproves(
          large,
          /12,000\.00 CAD .*1 of 2/u,
          /also needs the next approver/u,
        );
        await o.visit(large);
        await o.press('Agree');
        assert.equal(await o.heading(), 'Agree is waiting for approval');
        await o.visit(large);
        assert.match(await o.text(), /2 of 2/u);
        await o.fill('Reason', 'Within the year’s plan');
        await o.press('Approve');
        assert.match(await o.text(), /Decision recorded\./u);
        await agree(large);
        for (const [who, clicks] of Object.entries(people))
          clicks.assertClean('for ' + who);
      },
      {
        drafts: true,
        clientAddresses: true,
        sticky: () => true,
        initial: claims(),
      },
    );
  } catch (error) {
    if (error instanceof Error)
      error.message += Object.entries(people)
        .map(
          ([who, clicks]) =>
            `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'),
        )
        .join('');
    throw error;
  }
});

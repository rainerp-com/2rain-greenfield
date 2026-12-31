// postgres-suite: postgres-747 (estimate 80 s)
/**
 * STOCK-REASON-1, the opening: in the real sign-in the owner puts "Add" and
 * "Take off" on the page of a product, a second person says yes, and the stock
 * is corrected with a number alone. Nothing of it before the installer opened
 * the two by name; and every other act of an engine is refused there as before,
 * alone, in a set with them, by the page and by the database.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { engineForm, N } from '../helpers/engine-press.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import { notAnOwner } from '../helpers/not-an-owner.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  createMaterial,
  ownerSession,
  sessionFor,
  transport,
} from '../helpers/staff-preview-client.js';
import { visibleText } from '../helpers/visible-text.js';

const ITEM_PAGE = `${N}surface.item_detail`;

test(
  'the two buttons of stock open in the real sign-in, and they alone',
  { timeout: 900_000 },
  async () => {
    const options = allPopupOptions(
      JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as LayoutDefinition,
    ).filter(({ surface }) => surface === ITEM_PAGE);
    const of = (act: string) =>
      options.find(({ engine }) => engine?.kind === act)!;
    const drafted = (option: PopupOption) =>
      popupCommand([option], {
        option: popupOptionId(option),
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry' as const,
        })),
        label: 'A button',
      });
    const [add, takeOff] = [of('addStock'), of('takeOffStock')];
    /** Every other act that this page could have a button of. */
    const others = options.filter(
      ({ engine }) =>
        engine && !['addStock', 'takeOffStock'].includes(engine.kind),
    );
    assert.ok(others.length > 3, 'there is no other act to try');
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const product = await createMaterial(f, await ownerSession(f));
        await who.signInAgain();
        const admitted = async (...members: unknown[]) =>
          (
            await f.pool.query<{ yes: boolean }>(
              "SELECT north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3::jsonb) AS yes",
              [
                f.realm.tenantId,
                f.realm.environmentId,
                JSON.stringify(
                  members.length === 1
                    ? members[0]
                    : { kind: 'changeSet', patches: members },
                ),
              ],
            )
          ).rows[0]!.yes;
        const tick = (...ticked: PopupOption[]) =>
          who.visit(CUSTOMIZE, {
            action: 'draft',
            kind: 'addPopupActionRevision',
            addButtons: 'yes',
            ...Object.fromEntries(
              ticked.map((one) => [`add:${popupOptionId(one)}`, 'yes']),
            ),
          });

        // Closed: no form, refused by the page and by the database.
        assert.doesNotMatch(
          (await who.visit(CUSTOMIZE)).html,
          /data-acts-without-button/u,
        );
        assert.match((await tick(add)).html, NOT_OPEN);
        assert.equal(await admitted(drafted(add)), false);

        await who.installer('open-kinds', 'addStock');
        assert.deepEqual(
          [await admitted(drafted(add)), await admitted(drafted(takeOff))],
          [true, false],
          'STOCK-REASON-1 one name opened the other act',
        );
        await who.installer('open-kinds', 'takeOffStock');
        assert.equal(await admitted(drafted(add), drafted(takeOff)), true);
        for (const other of others) {
          const { kind } = other.engine!;
          assert.equal(
            await admitted(drafted(other)),
            false,
            `STOCK-REASON-1 ${kind} was opened with them`,
          );
          assert.equal(await admitted(drafted(add), drafted(other)), false);
        }
        assert.equal(await admitted({ ...drafted(add), scan: true }), false);
        const offered = (await who.visit(CUSTOMIZE)).html;
        assert.ok(offered.includes(`name="add:${popupOptionId(add)}"`));
        assert.ok(offered.includes(`name="add:${popupOptionId(takeOff)}"`));
        for (const other of others.slice(0, 3)) {
          assert.ok(!offered.includes(`name="add:${popupOptionId(other)}"`));
          assert.doesNotMatch(
            (await tick(other)).html,
            /data-customize-result="drafted"/u,
          );
        }

        // Both in one press, another person's yes, live.
        await who.live((await tick(add, takeOff)).html);
        await who.signInAgain();
        // The page of a product goes on by itself to the one company there is.
        const { location } = await who.visit(
          `/?${new URLSearchParams({ surface: ITEM_PAGE, record: product }).toString()}`,
        );
        const page = location!.slice(location!.indexOf('/?'));
        const correct = async (act: 'add' | 'take_off', quantity: string) => {
          const shown = (await who.visit(page)).html;
          const button = new RegExp(
            `name="stepButton" value="([^"]*custom_${act}_stock[^"]*)"`,
            'u',
          ).exec(shown)?.[1];
          assert.ok(button, `the page has no such button: ${act}`);
          const asked = await who.visit(page, { stepButton: button });
          assert.deepEqual(
            [...asked.html.matchAll(/name="ask:([a-z]+)"/gu)].map(
              ([, id]) => id,
            ),
            ['quantity'],
            visibleText(asked.html).slice(0, 1500),
          );
          const typed = {
            ...engineForm(asked.html, 'ask'),
            stepButton: button,
            stepStage: 'review',
            'ask:quantity': quantity,
          };
          const review = await who.visit(page, typed);
          const yes = engineForm(review.html, 'review');
          assert.ok(yes.stepDigest, visibleText(review.html).slice(0, 1500));
          return visibleText((await who.visit(page, yes)).html);
        };
        assert.match(
          await correct('add', '10'),
          /10 EA of Seal kit .* put in/u,
        );
        assert.match(
          await correct('take_off', '2'),
          /2 EA of Seal kit .* taken off/u,
        );

        // Somebody who signs in without the right to post stock has no button.
        const second = (
          await f.pool.query<{ id: string }>(
            "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE tenant_id=$1 AND display_name='Second approver'",
            [f.realm.tenantId],
          )
        ).rows[0]!.id;
        const { tenantId, environmentId } = f.realm;
        await notAnOwner(f.pool, { tenantId, environmentId }, second);
        // With it, and every other right but the owner's, they have the buttons.
        const may = await transport(f, await sessionFor(f, second))(page);
        assert.match(may.html, /custom_add_stock/u);
        await f.pool.query(
          "UPDATE platform.current_policy_permission_grants g SET revoked_at=now() FROM platform.current_policy_memberships m WHERE m.principal_id=$1 AND (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id) AND g.permission_id LIKE '%inventory_transaction_post' AND g.revoked_at IS NULL",
          [second],
        );
        const session = await sessionFor(f, second);
        const theirs = await transport(f, session)(page);
        assert.equal(theirs.status, 200, 'the page itself is closed to them');
        assert.doesNotMatch(theirs.html, /custom_(?:add|take_off)_stock/u);
      },
      { drafts: true, customize: {} },
    );
  },
);

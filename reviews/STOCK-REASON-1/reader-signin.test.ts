/**
 * READ-STOCK-REASON-1, the reader's own case (copy into test/postgres to run):
 * the real sign-in. What the opening gives that was not there, and to whom; the
 * page of a stock document that the same person has without it.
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
import { CUSTOMIZE, signedInOwnerOf } from '../helpers/staff-engine-part.js';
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

test('the reader: the real sign-in', { timeout: 900_000 }, async () => {
  const all = allPopupOptions(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as LayoutDefinition,
  );
  const of = (act: string, surface = ITEM_PAGE) =>
    all.find((o) => o.surface === surface && o.engine?.kind === act)!;
  const drafted = (option: PopupOption) =>
    popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({
        binding: id,
        source: 'entry' as const,
      })),
      label: 'A button',
    }) as unknown as Record<string, unknown>;
  const pages = all.filter(({ engine }) => engine?.kind === 'addStock');
  console.log('OUT pages for the button', pages.length, pages.filter(({ surface }) => /_list$/u.test(surface)).length, 'lists');
  await withStaffBrowser(
    async (f) => {
      const who = await signedInOwnerOf(f);
      const product = await createMaterial(f, await ownerSession(f));
      await who.signInAgain();
      const admitted = async (channel: string, ...members: unknown[]) =>
        (
          await f.pool.query<{ yes: boolean }>(
            'SELECT north_star_internal.staff_change_admitted($1,$2,$3,$4::jsonb) AS yes',
            [
              f.realm.tenantId,
              f.realm.environmentId,
              channel,
              JSON.stringify(
                members.length === 1
                  ? members[0]
                  : { kind: 'changeSet', patches: members },
              ),
            ],
          )
        ).rows[0]!.yes;
      const add = drafted(of('addStock'));
      const target = add.target as Record<string, unknown>;

      // Before anything is opened: the page of a stock document is there.
      const form = await who.visit(
        `/?${new URLSearchParams({ surface: `${N}surface.inventory_transaction_form` }).toString()}`,
      );
      const at = form.location ? await who.visit(form.location.slice(form.location.indexOf('/?'))) : form;
      console.log('OUT stock page', form.status, at.status, /surface-record-form|name="operationId"/u.test(at.html), visibleText(at.html).replace(/\s+/gu, ' ').slice(500, 2600));
      console.log('OUT stock boxes', JSON.stringify([...new Set([...at.html.matchAll(/name="((?:value|line)[^"]*)"/gu)].map(([, n]) => n))]));
      assert.equal(await admitted('visualBuilder', add), false);

      await who.installer('open-kinds', 'addStock', 'takeOffStock');
      console.log('OUT admitted by channel', await admitted('visualBuilder', add), await admitted('conversationalAi', add));
      // Shapes that are not the one button.
      const field = { kind: 'addField', entity: `${N}entity.item`, field: { type: 'text', label: 'X' } };
      for (const [what, ...members] of [
        ['a field beside it', add, field],
        ['a set in a set', { kind: 'changeSet', patches: [add, field] }, add],
        ['the act as a list', { ...add, target: { ...target, action: ['addStock'] } }],
        ['another act under its name', { ...add, target: { ...target, action: 'countLine', was: 'addStock' } }],
        ['a second target', { ...add, more: { kind: 'engineAction', action: 'countLine' } }],
        ['a second act within', { ...add, target: { ...target, then: { kind: 'engineAction', action: 'countLine' } } }],
        ['another kind', { ...add, kind: 'addButton' }],
        ['a taking off', { kind: 'changePopupAction', target }],
      ] as [string, ...unknown[]][]) {
        const yes = await admitted('visualBuilder', ...members);
        console.log('OUT shape', what, yes);
        assert.equal(yes, false, what);
      }

      // On two pages in one press, one of them not of stock.
      const party = of('addStock', `${N}surface.party_detail`);
      const ticked = [of('addStock'), of('takeOffStock'), ...(party ? [party] : [])];
      const html = (
        await who.visit(CUSTOMIZE, {
          action: 'draft',
          kind: 'addPopupActionRevision',
          addButtons: 'yes',
          ...Object.fromEntries(ticked.map((o) => [`add:${popupOptionId(o)}`, 'yes'])),
        })
      ).html;
      await who.live(html);
      await who.signInAgain();
      const { location } = await who.visit(
        `/?${new URLSearchParams({ surface: ITEM_PAGE, record: product }).toString()}`,
      );
      const page = location!.slice(location!.indexOf('/?'));
      const buttonOf = (shown: string) =>
        /name="stepButton" value="([^"]*custom_add_stock[^"]*)"/u.exec(shown)?.[1];
      const owner = buttonOf((await who.visit(page)).html);
      assert.ok(owner);

      // Somebody who may read products and nothing of stock documents.
      const { tenantId, environmentId } = f.realm;
      const second = (
        await f.pool.query<{ id: string }>(
          "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE tenant_id=$1 AND display_name='Second approver'",
          [tenantId],
        )
      ).rows[0]!.id;
      await notAnOwner(f.pool, { tenantId, environmentId }, second);
      const visit = async (body?: Record<string, string>) => {
        const session = await sessionFor(f, second);
        const { csrf } = await import('../../apps/api/src/staff-protocol.js');
        return transport(f, session)(
          page,
          body && new URLSearchParams({ _csrf: csrf(session), ...body }),
        );
      };
      for (const [right, back] of [
        ['inventory_transaction_create', true],
        ['inventory_transaction_line_create', true],
        ['inventory_transaction_post', true],
      ] as [string, boolean][]) {
        const turn = (off: boolean) =>
          f.pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at=${off ? 'now()' : 'NULL'} FROM platform.current_policy_memberships m WHERE m.principal_id=$1 AND m.revoked_at IS NULL AND (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id) AND g.permission_id=$2`,
            [second, `${N}permission.${right}`],
          );
        const gone = await turn(true);
        console.log('OUT right', right, 'rows', gone.rowCount);
        const shown = await visit();
        assert.equal(buttonOf(shown.html), undefined, right);
        // The button pressed all the same, by its name.
        const forced = await visit({
          stepButton: owner,
          stepStage: 'review',
          'ask:quantity': '5',
        });
        console.log('OUT forced', forced.status, visibleText(forced.html).replace(/\s+/gu, ' ').match(/[^.]*(?:right|not )[^.]*\./u)?.[0]);
        assert.ok(!engineForm(forced.html, 'review').stepDigest, right);
        if (back) await turn(false);
      }
      assert.ok(buttonOf((await visit()).html));

      // The installer closes the name again: what is there stays.
      await who.installer('close-kinds', 'addStock', 'takeOffStock');
      await who.signInAgain();
      console.log('OUT after closing', Boolean(buttonOf((await who.visit(page)).html)), await admitted('visualBuilder', add));
    },
    { drafts: true, customize: {} },
  );
});

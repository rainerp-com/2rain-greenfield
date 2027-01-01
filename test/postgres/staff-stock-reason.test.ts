// postgres-suite: postgres-688 (estimate 65 s)
/**
 * STOCK-REASON-1, in the real sign-in: the owner of a new business opens the
 * settings of stock, reads what changes and for which company, and says yes; and
 * takes it back. Somebody else who signs in there reads it and presses nothing.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { signedInOwnerOf } from '../helpers/staff-engine-part.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import { notAnOwner } from '../helpers/not-an-owner.js';
import { visibleText } from '../helpers/visible-text.js';

const PAGE = '/?customize=stock-tracking';

test(
  'an owner says whether a company asks why, in the real sign-in',
  { timeout: 600_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const stands = async () =>
          (
            await f.pool.query<{ id: string; asked: string }>(
              'SELECT legal_entity_id::text AS id,adjustment_reason_requirement AS asked FROM platform.inventory_posting_configurations WHERE tenant_id=$1',
              [f.realm.tenantId],
            )
          ).rows[0]!;
        const { id, asked } = await stands();
        assert.equal(asked, 'codeOnly', 'how a new one begins');
        assert.match(
          (await who.visit('/?customize')).html,
          /customize=stock-tracking#stock-reason/u,
        );
        const shown = await who.visit(PAGE);
        assert.match(visibleText(shown.html), /: Does not ask/u);

        // The first press asks; nothing is changed by it.
        const first = { stockReasonCompany: id, stockReasonAsks: 'yes' };
        const asks = await who.visit(PAGE, first);
        assert.match(
          visibleText(asks.html),
          /From now on .+ asks everybody who corrects its stock by hand for a reason/u,
        );
        assert.equal((await stands()).asked, 'codeOnly');
        // Something that no form of the page sends.
        for (const wrong of [
          { ...first, stockReasonAsks: 'maybe', stockReasonYes: 'yes' },
          { ...first, stockReasonYes: 'yes', more: '1' },
          { ...first, stockReasonCompany: 'all', stockReasonYes: 'yes' },
        ])
          assert.equal((await who.visit(PAGE, wrong)).status, 400);
        assert.equal((await stands()).asked, 'codeOnly');

        const yes = { ...first, stockReasonYes: 'yes' };
        const done = await who.visit(PAGE, yes);
        assert.match(done.html, /data-stock-reason-changed/u);
        assert.match(visibleText(done.html), /Pilot owner: asks why/u);
        assert.equal((await stands()).asked, 'codeAndNarrative');
        // The other setting of the page was not touched by it.
        assert.equal(
          (
            await f.pool.query(
              'SELECT 1 FROM platform.stock_tracking_switches WHERE tenant_id=$1',
              [f.realm.tenantId],
            )
          ).rows.length,
          0,
        );

        // Somebody else, with every right but the owner's.
        const { tenantId, environmentId } = f.realm;
        await anotherApprover(f.pool, { tenantId, environmentId });
        const second = (
          await f.pool.query<{ id: string }>(
            "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE tenant_id=$1 AND display_name='Second approver'",
            [f.realm.tenantId],
          )
        ).rows[0]!.id;
        await notAnOwner(f.pool, f.realm, second);
        const session = await sessionFor(f, second);
        const theirs = await transport(f, session)(PAGE);
        assert.match(visibleText(theirs.html), /: Asks why/u);
        assert.doesNotMatch(theirs.html, /name="stockReasonCompany"/u);
        const pressed = await transport(f, session)(
          PAGE,
          new URLSearchParams({
            _csrf: csrf(session),
            ...yes,
            stockReasonAsks: 'no',
          }),
        );
        assert.match(
          visibleText(pressed.html),
          /Only the owner can change this\. Nothing was changed/u,
        );
        assert.equal((await stands()).asked, 'codeAndNarrative');

        await who.signInAgain();
        await who.visit(PAGE, { ...yes, stockReasonAsks: 'no' });
        assert.equal((await stands()).asked, 'codeOnly');
      },
      { drafts: true, customize: {} },
    );
  },
);

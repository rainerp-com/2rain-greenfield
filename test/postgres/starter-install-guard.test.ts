// postgres-suite: postgres-190 (estimate 200 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  grantPreview,
  previewPaths,
  withoutSeatAuthor,
} from '../helpers/staff-builder-preview.js';
import {
  field,
  ownerSession,
  transport,
} from '../helpers/staff-preview-client.js';

// STARTER-INSTALL-1. The starter's own refusals, over the two real ERP
// listeners and the production drafting service: who sees the panel, a step
// before its links are live, a request that carries more than names, and the
// same step sent twice or under a second name.
test('a starter step is refused to a non-author, before its links are live, beyond its names, and a second time', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm } = f;
      const session = await ownerSession(f);
      await withoutSeatAuthor(f);
      const visit = transport(f, session);
      const { builder } = previewPaths(f);
      const today = async () => {
        const landing = await visit('/');
        const page = landing.location
          ? await visit(landing.location.replace(realm.erpOrigin, ''))
          : landing;
        assert.equal(page.status, 200, 'Today is unavailable');
        return page.html;
      };
      const stored = async () =>
        (
          await pool.query<{ patches: string; requests: string }>(
            `SELECT (SELECT count(*) FROM platform.customization_patches
                      WHERE tenant_id=$1 AND environment_id=$2)::text AS patches,
                    (SELECT count(*) FROM platform.staff_customize_review_requests
                      WHERE tenant_id=$1 AND environment_id=$2)::text AS requests`,
            [realm.tenantId, realm.environmentId],
          )
        ).rows[0]!;
      const request = (
        base: string,
        step: string,
        name: string,
        more: Readonly<Record<string, string>> = {},
      ) =>
        new URLSearchParams({
          _csrf: csrf(session),
          previewBase: base,
          starterStep: step,
          previewLabel: name,
          ...more,
        });
      const none = { patches: '0', requests: '0' };

      // A person who may not customize: no panel, no link, no direct post.
      const denied = await visit(builder);
      assert.equal(denied.status, 404, 'a non-author opened Customize');
      assert.doesNotMatch(denied.html, /data-starter/u);
      assert.doesNotMatch(
        await today(),
        /data-starter-invite/u,
        'Today offered the starter to a non-author',
      );
      const direct = await visit(
        builder,
        request('a'.repeat(64), 'purchase-orders', 'Purchase orders'),
      );
      assert.ok(
        [403, 404, 409].includes(direct.status),
        'a non-author posted a starter step: ' + String(direct.status),
      );
      assert.deepEqual(await stored(), none);

      await grantPreview(f);
      assert.match(
        await today(),
        /data-starter-invite[\s\S]*location_detail_preview/u,
        'Today does not link the author to the starter',
      );
      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      const states = (html: string) =>
        [
          ...html.matchAll(
            /data-starter-step="([^"]+)" data-starter-state="([^"]+)"/gu,
          ),
        ].map((one) => one.slice(1, 3).join(': '));
      assert.deepEqual(states(opened.html), [
        'purchase-orders: open',
        'goods-receipts: closed',
        'supplier-bills: closed',
        'supplier-payments: closed',
        'sales-orders: open',
        'customer-payments: closed',
      ]);
      const base = field(opened.html, 'previewBase');

      // Control 1: a step whose link is not live is not previewed, saved or
      // sent, whatever tokens ride along.
      const early = { starterStep: 'goods-receipts', name: 'Goods receipts' };
      for (const more of [
        {},
        { previewSave: 'b'.repeat(64) },
        {
          previewReview:
            '00000000-0000-4000-8000-000000000000.' + 'b'.repeat(64),
        },
      ]) {
        const page = await visit(
          builder,
          request(base, early.starterStep, early.name, more),
        );
        assert.ok(
          [403, 409, 422].includes(page.status),
          'a closed step was accepted: ' + String(page.status),
        );
        assert.doesNotMatch(page.html, /Draft saved|Sent for review/u);
      }
      const closed = await visit(
        builder,
        request(base, early.starterStep, early.name),
      );
      assert.equal(closed.status, 422, 'a closed step was previewed');
      assert.match(
        closed.html,
        /Not open yet\. Opens once Purchase orders is live\./u,
      );
      assert.doesNotMatch(closed.html, /name="previewSave"/u);

      // Control 4: only names and the prefix may differ.
      for (const more of [
        // Whole, well-formed choices of the Builder's other forms: only the
        // starter's own rule refuses these two.
        {
          previewLines: 'Other lines',
          previewValue: 'Other',
          previewType: 'exactDecimal',
        },
        {
          previewReceiptTarget: 'northstar.app:entity.party',
          previewReceiptPrefix: 'X',
          previewApplication: 'Other uses',
        },
        { previewStock: 'demand' },
        { previewLines: 'Other lines', previewValue: 'Other' },
        { previewType: 'exactDecimal' },
        { previewLink: 'northstar.app:entity.party', previewLinkLabel: 'X' },
      ]) {
        const page = await visit(
          builder,
          request(base, 'purchase-orders', 'Purchase orders', more as never),
        );
        assert.equal(
          page.status,
          400,
          'a starter step took another choice: ' + JSON.stringify(more),
        );
      }
      for (const [name, more, words] of [
        ['Purchase orders', { starterPrefix: 'PO' }, /Only the names/u],
        ['  ', {}, /between 1 and 80 characters/u],
      ] as const) {
        const page = await visit(
          builder,
          request(base, 'purchase-orders', name, more),
        );
        assert.equal(page.status, 422);
        assert.match(page.html, words);
      }
      const unknown = await visit(builder, request(base, 'nothing', 'X'));
      assert.equal(unknown.status, 422);
      assert.match(unknown.html, /not part of the starter app/u);
      assert.deepEqual(await stored(), none, 'a refused step wrote a change');

      // Control 2: saved and sent twice (each listener once), one change and
      // one request.
      const form = request(base, 'purchase-orders', 'Purchase orders');
      const preview = await visit(builder, form);
      assert.equal(preview.status, 200, 'the open step was refused');
      assert.match(preview.html, /Plan incoming stock|On order/u);
      form.set('previewSave', field(preview.html, 'previewSave'));
      const saved = await visit(builder, form);
      assert.match(saved.html, /Draft saved for review/u);
      const again = await visit(builder, form);
      assert.match(again.html, /Draft already saved/u);
      assert.notEqual(saved.instance, again.instance);
      const draft = await visit(builder);
      assert.equal(states(draft.html)[0], 'purchase-orders: saved');
      const send = request(base, 'purchase-orders', 'Purchase orders', {
        previewReview: field(saved.html, 'previewReview'),
      });
      for (let press = 0; press < 2; press++) {
        const sent = await visit(builder, send);
        assert.equal(sent.status, 200, 'press ' + String(press + 1));
        assert.match(sent.html, /Sent for review/u);
      }
      const once = { patches: '1', requests: '1' };
      assert.deepEqual(
        await stored(),
        once,
        'a step sent twice made two requests',
      );

      // While it waits: shown as waiting, never live; what links to it stays
      // closed; and the step is not taken again under another name.
      const waiting = await visit(builder);
      // The fixture's worker may have prepared it for Decisions already.
      assert.match(
        states(waiting.html).slice(0, 2).join(', '),
        /^purchase-orders: (?:waiting|decision), goods-receipts: closed$/u,
      );
      assert.doesNotMatch(waiting.html, /data-starter-form/u);
      const second = await visit(
        builder,
        request(base, 'purchase-orders', 'Buying orders'),
      );
      assert.equal(second.status, 422, 'a waiting step was opened again');
      assert.match(
        second.html,
        /already sent for review as Purchase orders\. Withdraw that request first/u,
      );

      // Withdrawn: the step says so and is offered again, under its names.
      const patch = /name="withdrawReview" value="([^"]+)"/u.exec(
        waiting.html,
      )?.[1];
      assert.ok(patch);
      await visit(
        '/?customize=withdraw-review',
        new URLSearchParams({ _csrf: csrf(session), withdrawReview: patch }),
      );
      const back = await visit(builder);
      assert.equal(states(back.html)[0], 'purchase-orders: refused');
      assert.match(back.html, /Withdrawn\./u);
      assert.match(back.html, /data-starter-form="purchase-orders"/u);
      assert.deepEqual(await stored(), once);
    },
    { drafts: true },
  );
});

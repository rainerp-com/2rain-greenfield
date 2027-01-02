// postgres-suite: postgres-719 (estimate 100 s)
/**
 * GATE-1 in the real sign-in: what the check of a set-up found stands on the
 * review of a person's own change, without what they may not read; and with the
 * switch off there is no line, no address and no list of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import { withoutSeatAuthor } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

const PAGE = '/?customize';
const LIVE = '/?customize&setup=live';
const ITEM = 'northstar.app:entity.item';
const PARTY = 'northstar.app:entity.party';

async function owner(f: BrowserStaffFixture) {
  const handle = await ownerSession(f);
  const visit = transport(f, handle);
  return {
    open: (path: string) => visit(path),
    reopen: async (html: string) => {
      const patchId = /data-patch-id="([0-9a-f-]{36})"/u.exec(html)?.[1];
      assert.ok(patchId, 'the same saved draft has an identity');
      const opened = await visit(
        PAGE,
        new URLSearchParams({
          _csrf: csrf(handle),
          action: 'reviewChange',
          patchId,
        }),
      );
      assert.equal(
        /data-patch-id="([0-9a-f-]{36})"/u.exec(opened.html)?.[1],
        patchId,
        'only the original saved change is reopened',
      );
      return opened;
    },
    draft: (label: string, entity = ITEM) =>
      visit(
        PAGE,
        new URLSearchParams({
          _csrf: csrf(handle),
          ...{ action: 'draft', kind: 'addField', entity },
          ...{ field_1_label: label, field_1_type: 'text' },
        }),
      ),
  };
}

/** GATE-1 explicitly answers within three seconds, then works on in its
 * own thread (30 s maximum). A busy runner may see that honest intermediate
 * answer. Reopen the very same page as the user is told to do; never accept
 * a broken, missing or indefinitely unfinished check. All content and
 * visibility assertions below still need the real checked answer. */
async function checkedPage<T extends { html: string; status: number }>(
  first: T,
  reopen: () => Promise<T>,
): Promise<T> {
  const until = performance.now() + 35_000;
  let page = first;
  for (;;) {
    assert.equal(
      page.status,
      200,
      'the signed-in page must still be available',
    );
    assert.ok(performance.now() < until, 'the setup check never finished');
    if (/data-setup-findings="checked"/u.test(page.html)) return page;
    assert.match(page.html, /data-setup-findings="notInTime"/u);
    assert.match(
      page.html,
      /That stops nothing\. Open this again in a moment/u,
    );
    await sleep(200);
    page = await reopen();
  }
}

test(
  'a signed-in author reads what was found, and nothing of what they may not read',
  { timeout: 600_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const { open, draft, reopen } = await owner(f);
        const saved = await draft('Shelf mark');
        assert.match(saved.html, /data-customize-result="drafted"/u);
        assert.match(
          saved.html,
          /reviewToken/u,
          'even a pending check must not stop sending',
        );
        const first = await checkedPage(saved, () => reopen(saved.html));
        assert.match(
          first.html,
          /data-setup-findings="checked"/u,
          first.html.slice(0, 2_000),
        );
        assert.match(
          first.html,
          /In what this change brings: Nothing found\./u,
        );
        assert.match(first.html, /reviewToken/u, 'it can be sent all the same');
        const whole = await checkedPage(await open(LIVE), () => open(LIVE));
        assert.match(whole.html, /What is live: does it fit together\?/u);
        assert.doesNotMatch(whole.html, /data-setup-left-out/u);
        assert.match(whole.html, /This check cannot follow “/u);
        assert.match(whole.html, /“Item alias”/u);

        // A type that this person may not read any more, and with it the one that
        // is a part of it.
        const hidden = await f.pool.query(
          `UPDATE platform.current_policy_permission_grants
              SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND revoked_at IS NULL
              AND permission_id ~ ':permission\\.item_read'`,
          [f.realm.tenantId, f.realm.environmentId],
        );
        assert.ok(hidden.rowCount! > 0);
        const rack = await draft('Rack mark', PARTY);
        assert.match(rack.html, /data-customize-result="drafted"/u);
        assert.match(
          rack.html,
          /reviewToken/u,
          'the second draft can be sent all the same',
        );
        for (const { html } of [
          await checkedPage(rack, () => reopen(rack.html)),
          await checkedPage(await open(LIVE), () => open(LIVE)),
        ]) {
          const panel =
            /<section[^>]*data-setup-findings="checked".*?<\/section>/su.exec(
              html,
            )?.[0];
          assert.ok(panel, html.slice(0, 2_000));
          assert.match(panel, /data-setup-left-out="[1-9]/u);
          assert.doesNotMatch(panel, /“Item(?: alias)?”|entity\.item/u);
        }

        await withoutSeatAuthor(f);
        assert.equal((await open(LIVE)).status, 403);
      },
      { drafts: true, customize: {}, setupCheck: true },
    );
  },
);

test(
  'with the switch off nothing of it is there',
  { timeout: 600_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const { open, draft } = await owner(f);
        const drafted = await draft('Shelf mark');
        assert.match(drafted.html, /data-customize-result="drafted"/u);
        assert.doesNotMatch(drafted.html, /data-setup-|fit together/u);
        assert.match(
          (await open(LIVE)).html,
          /data-customize-result="refused"/u,
        );
      },
      { drafts: true, customize: {}, setupCheck: false },
    );
  },
);

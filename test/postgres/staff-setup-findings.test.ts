// postgres-suite: postgres-719 (estimate 100 s)
/**
 * GATE-1 in the real sign-in: what the check of a set-up found stands on the
 * review of a person's own change, without what they may not read; and with the
 * switch off there is no line, no address and no list of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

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

test(
  'a signed-in author reads what was found, and nothing of what they may not read',
  { timeout: 600_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const { open, draft } = await owner(f);
        const first = await draft('Shelf mark');
        assert.match(first.html, /data-customize-result="drafted"/u);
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
        const whole = await open(LIVE);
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
        for (const { html } of [
          await draft('Rack mark', PARTY),
          await open(LIVE),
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

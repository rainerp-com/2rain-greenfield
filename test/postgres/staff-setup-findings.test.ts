// postgres-suite: postgres-348 (estimate 60 s)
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
import { hireBase, hireRelease } from '../helpers/company-rule-fixture.js';
import { WRONG } from '../helpers/config-wrong.js';

const PAGE = '/?customize';
const LIVE = '/?customize&setup=live';
const ITEM = 'northstar.app:entity.item';
const PARTY = 'northstar.app:entity.party';

async function owner(f: BrowserStaffFixture) {
  const handle = await ownerSession(f);
  const visit = transport(f, handle);
  return {
    open: (path: string) => visit(path),
    press: (fields: Readonly<Record<string, string>>) =>
      visit(PAGE, new URLSearchParams({ ...fields, _csrf: csrf(handle) })),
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

/** “Send” waits for the buyer where a quote is for a customer; nobody can fill the
 * buyer in later, and nothing says so beforehand. Made up, and no code names it. */
const quote = () =>
  WRONG.find(({ key }) => key === 'when-then-no-star')!.design();

test(
  'CURE-1: a signed-in author is offered what they may draft here, and nothing else',
  { timeout: 600_000 },
  async () => {
    const authored = { ...quote(), package: hireBase().package };
    await withStaffBrowser(
      async (f) => {
        const { open, press } = await owner(f);
        const live = await open(LIVE);
        const href = /href="([^"]+)" data-look-for-fix/u.exec(live.html)?.[1];
        assert.ok(href, live.html.slice(0, 3_000));
        const url = href.replaceAll('&amp;', '&');
        let html = (await open(url)).html;
        for (let tries = 0; html.includes('="looking"'); tries += 1) {
          assert.ok(tries < 60, 'no fix in time');
          html = (await open(url)).html;
        }
        // A change of this kind is open to whoever may change the application.
        assert.match(html, /may be filled in or changed later/u);
        // The others are not, and that there are more is all that is said.
        assert.equal(html.split('data-setup-cure=').length, 2);
        assert.match(html, /data-cures-cut/u);
        const fields = Object.fromEntries(
          [
            ...html
              .split('data-setup-cure=')[1]!
              .split('</form>')[0]!
              .matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
          ].map(([, name, value]) => [name!, value!]),
        );
        assert.equal(fields.action, 'draftCure');
        const count = async () =>
          Number(
            (
              await f.pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.customization_patches',
              )
            ).rows[0]!.n,
          );
        assert.equal(await count(), 0, 'a look saves nothing');
        const drafted = await press(fields);
        assert.match(drafted.html, /data-customize-result="drafted"/u);
        assert.match(drafted.html, /reviewToken/u, 'somebody else approves it');
        assert.equal(await count(), 1);

        await withoutSeatAuthor(f);
        assert.equal((await open(url)).status, 403);
        assert.equal((await press(fields)).status, 403);
        assert.equal(await count(), 1);
      },
      {
        ...{ drafts: true, customize: {}, setupCheck: true },
        initial: { authored, compiled: hireRelease(authored) as never },
      },
    );
  },
);

test(
  'with the switch off nothing of it is there',
  { timeout: 600_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const { open, press, draft } = await owner(f);
        const fix = { of: 'live', fault: 'marked|x|y|z' };
        for (const { html } of [
          await open(
            `/?${new URLSearchParams({ customize: '', setup: 'fix', ...fix }).toString()}`,
          ),
          await press({ action: 'draftCure', ...fix, cure: 'f'.repeat(64) }),
        ])
          assert.match(html, /data-customize-result="refused"/u);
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

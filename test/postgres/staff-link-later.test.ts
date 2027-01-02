// postgres-suite: postgres-910 (estimate 60 s)
/**
 * OPEN-MORE-1: "May be changed later" in the real sign-in. An owner ticks a link
 * of a type the program has never heard of, with no word of the installer; another
 * person says yes; then whoever may edit the record changes the link by its
 * button, reads old and new first, and the history tells both, who and when. Who
 * may not edit the record, or not change the application, changes nothing. What
 * is billed, paid, booked or posted keeps its link: `link-later-money`,
 * `link-later-stands`.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { releaseOf } from '../helpers/clocks-fixture.js';
import { placedButton, pressOnPage } from '../helpers/engine-press.js';
import { entity, kennelTypes, link } from '../helpers/other-names-types.js';
import { placed } from '../helpers/place-plan-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { colleagueWith, nobody, visitAs } from '../helpers/staff-colleague.js';
import { CUSTOMIZE, signedInOwnerOf } from '../helpers/staff-engine-part.js';
import {
  customizeForm,
  pageOf,
  pageSays,
  saveNew,
} from '../helpers/staff-forms.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor } from '../helpers/staff-preview-client.js';

type Row = Record<string, unknown>;
const KIND = 'declareLinkLater';
const DRAFTED = /data-customize-result="drafted"/u;
const WALKS = link('walk_harness');

const initial = () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored: Row = {
    ...placed(shipped, [
      ...kennelTypes(),
      // Each change is stored; where its page lists them is the company's choice.
      { kind: 'declareChangeHistory', entity: entity('walk'), show: true },
    ]),
    package: shipped.package,
  };
  return { authored, compiled: releaseOf(authored) };
};

test(
  'a signed-in owner lets a link be changed later, and who may edit the record changes it',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const { company } = f;

        // 1. The way is there from the first day; a tick says which link.
        const { html, typed } = await customizeForm(who.visit, KIND, /^Walk$/u);
        assert.ok(html.includes(`name="links:${WALKS}"`), pageSays(html));
        const asked = { ...typed, [`links:${WALKS}`]: 'yes', change: 'yes' };
        const colleague = await anotherApprover(
          f.pool,
          { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId },
          'Colleague',
        );
        const others = [visitAs(f, await sessionFor(f, colleague)), nobody(f)];
        for (const visit of others)
          assert.doesNotMatch(
            (await visit(CUSTOMIZE, asked)).html,
            DRAFTED,
            'a link was let change without the right',
          );
        const drafted = await who.visit(CUSTOMIZE, asked);
        assert.match(drafted.html, DRAFTED, pageSays(drafted.html));
        assert.match(
          pageSays(drafted.html),
          /may be changed on a saved record.*by whoever may edit Walk/u,
        );
        await who.live(drafted.html);
        await who.signInAgain();

        // 2. A walk with one harness, changed to the other.
        const made = (name: string) =>
          saveNew(who.visit, 'custom_harness', { name }, {}, company);
        const [red, blue] = [await made('Red'), await made('Blue')];
        const walk = await saveNew(
          who.visit,
          'custom_walk',
          { name: 'Round' },
          { harness: red },
          company,
        );
        const names = async () =>
          (
            await f.pool.query<{ to: string }>(
              `SELECT ${physicalNameFor('column', `${WALKS}/target-record-id`)}::text AS to
                 FROM north_star_module.${physicalNameFor('table', entity('walk'))} WHERE record_id=$1`,
              [walk],
            )
          ).rows[0]!.to;
        assert.equal(await names(), red);
        const page = pageOf('custom_walk', company, { record: walk });
        const button = placedButton('changeLink', 'custom_walk', 'detail');
        const shown = (await who.visit(page)).html;
        assert.ok(
          shown.includes(`data-action-id="${button}"`),
          `no button: ${pageSays(shown)}`,
        );
        const to = { link: WALKS, to: blue };
        for (const visit of others) {
          const { done } = await pressOnPage(
            (form) => visit(page, form as Record<string, string>),
            button,
            to,
          );
          assert.doesNotMatch(done.html, /data-step-done/u);
          assert.equal(await names(), red, 'changed without the right');
        }
        // Who has every right but to edit a walk reads it and changes nothing.
        const reader = await colleagueWith(f, colleague, {
          without: ['northstar.app:permission.custom_walk_update'],
        });
        assert.match(pageSays((await reader(page)).html), /Round/u);
        const tried = await pressOnPage(
          (form) => reader(page, form as Record<string, string>),
          button,
          to,
        );
        assert.doesNotMatch(tried.done.html, /data-step-done/u);
        assert.equal(await names(), red, 'changed by who may only read it');
        const { asked: review, done } = await pressOnPage(
          (form) => who.visit(page, form as Record<string, string>),
          button,
          to,
        );
        assert.match(pageSays(review.html), /Harness Red Blue/u);
        assert.match(done.html, /data-step-done/u, pageSays(done.html));
        assert.equal(await names(), blue);
        // 3. Old and new, by whom.
        assert.match(
          pageSays((await who.visit(page)).html, 20_000),
          /Pilot owner .*Harness.* Red Blue/u,
        );
      },
      {
        drafts: true,
        customize: {},
        initial: initial(),
        // The yes to a changed link is known to the server that showed it, as
        // every deployment sends a session to one (staff-signin.md).
        sticky: () => true,
      },
    );
  },
);

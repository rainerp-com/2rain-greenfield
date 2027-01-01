// postgres-suite: postgres-917 (estimate 170 s)
/**
 * OPEN-MORE-1: trees of records in the real sign-in. An owner makes a tree of
 * types the program has never heard of, puts it on a page, opens it, moves a
 * branch with all that is in it, is refused to put a record inside itself, and
 * reads a total from below. Another part of a page stays shut, neither a press
 * nor a change made by hand takes off or covers what stands on it, and who may
 * not change the application makes no tree.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import { treeSourceId } from '../../packages/canonical-model/src/record-tree-level-source.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { releaseOf } from '../helpers/clocks-fixture.js';
import { placedButton, pressOnPage } from '../helpers/engine-press.js';
import { placed } from '../helpers/place-plan-fixture.js';
import { treeRows } from '../helpers/record-tree-part.js';
import {
  entity,
  LINKS,
  link,
  shoreTypes,
  TREE,
} from '../helpers/record-tree-types.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import { nobody, visitAs } from '../helpers/staff-colleague.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import {
  asServed,
  customizeForm,
  pageOf,
  pageSays,
  saveNew,
} from '../helpers/staff-forms.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';
import { pageOfType, treesByHand } from '../helpers/tree-by-hand.js';

type Row = Record<string, unknown>;
const KIND = 'declareRecordTree';
const DRAFTED = /data-customize-result="drafted"/u;

const initial = () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored: Row = {
    ...placed(shipped, [
      // Which links may change later the owner says below.
      ...shoreTypes().filter(({ kind }) => kind !== 'declareLinkLater'),
      {
        kind: 'addField',
        entity: entity('nook'),
        field: { label: 'Room', type: 'decimal', scale: 1 },
      },
      // So that a part stands on the page of a cabin by itself.
      { kind: 'declareChangeHistory', entity: entity('cabin'), show: true },
    ]),
    package: shipped.package,
  };
  return { authored, compiled: releaseOf(authored) };
};
const HISTORY = 'northstar.history:source.changes';

/** The design that is live. */
const liveDesign = async ({ pool, realm }: BrowserStaffFixture) =>
  parseNormalizedApplicationPackageJson(
    (
      await pool.query<{ design: Buffer }>(
        `SELECT v.desired_state AS design FROM platform.active_release_pointers p
           JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
           JOIN platform.app_package_revisions v
             ON v.tenant_id=r.tenant_id AND v.revision_id=r.app_package_revision_id
          WHERE p.tenant_id=$1 AND p.environment_id=$2`,
        [realm.tenantId, realm.environmentId],
      )
    ).rows[0]!.design,
  );
/** What the staff worker says to the owner's change that the page never saw. */
const askedOfWorker = async (f: BrowserStaffFixture, change: object) => {
  const review = f.review!;
  const handle = await ownerSession(f);
  const author = await staffRequestEntry(review.runtime, () => ({
    tenantId: f.realm.tenantId,
    environmentId: f.realm.environmentId,
    digest: digest(handle),
    foreground: false,
  })).enter({});
  const live = await readVerifiedServing(review.runtime, author);
  assert.ok(live);
  const base = {
    pointerId: live.pointerId,
    releaseId: live.releaseId,
    fence: live.fence,
  };
  const drafted = await review.drafting.draftStaffPreview(change, author, base);
  assert.ok(
    drafted.status === 'drafted',
    JSON.stringify(drafted).slice(0, 1_500),
  );
  await review.drafting.requestStaffReview(drafted.patchId, author, base);
  await review.prepareRequested();
  return (
    await f.pool.query<{ status: string; code: string | null }>(
      `SELECT status, refusal_code AS code
         FROM platform.staff_customize_review_requests WHERE patch_id=$1`,
      [drafted.patchId],
    )
  ).rows;
};

test(
  'a signed-in owner makes a tree of records, puts it on a page and moves a branch',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const { company } = f;
        const publish = async (form: Record<string, string>) => {
          const drafted = await who.visit(CUSTOMIZE, form);
          assert.match(drafted.html, DRAFTED, pageSays(drafted.html));
          await who.live(drafted.html);
          await who.signInAgain();
          return pageSays(drafted.html);
        };

        // 1. The tree, from the first day, by who may change the application.
        const { typed } = await customizeForm(who.visit, KIND, /^A new tree$/u);
        const tree = {
          ...typed,
          name: 'Where it is',
          ...Object.fromEntries(LINKS.map((id) => [`links:${id}`, 'yes'])),
        };
        const colleague = await anotherApprover(
          f.pool,
          { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId },
          'Colleague',
        );
        const others = [visitAs(f, await sessionFor(f, colleague)), nobody(f)];
        for (const visit of others)
          assert.doesNotMatch(
            (await visit(CUSTOMIZE, tree)).html,
            DRAFTED,
            'a tree was made without the right',
          );
        assert.match(
          await publish(tree),
          /never inside itself.*Nobody gets a new right/u,
        );

        // A branch moves by its link, so a nook's links may be changed later.
        const later = await customizeForm(
          who.visit,
          'declareLinkLater',
          /^Nook$/u,
        );
        await publish({
          ...later.typed,
          [`links:${link('nook_in_nook')}`]: 'yes',
          [`links:${link('nook_in_cabin')}`]: 'yes',
          change: 'yes',
        });

        // 2. The tree on the page of a cabin and of a nook, and no other part.
        const stays = (html: string, way: string) => {
          assert.match(html, NOT_OPEN, `it was let through: ${way}`);
          assert.match(
            pageSays(html),
            /everything else on that page stays as it is/u,
            way,
          );
        };
        /** Each way to lose what stands there, sent as a whole change. */
        const byHand = async (type: string) => {
          const ways = treesByHand(pageOfType(await liveDesign(f), type));
          for (const [way, change] of Object.entries(ways))
            stays(
              (
                await who.visit(CUSTOMIZE, {
                  action: 'draft',
                  suggested: JSON.stringify(change),
                })
              ).html,
              way,
            );
          return ways;
        };
        for (const type of ['cabin', 'nook']) {
          const { html } = await who.visit(CUSTOMIZE);
          const form = new RegExp(
            `<form method="post"[^>]*data-tree-part="[^"]*custom_${type}_detail[^"]*"[\\s\\S]*?</form>`,
            'u',
          ).exec(html)?.[0];
          assert.ok(
            form,
            `no way to put the tree on a page: ${pageSays(html)}`,
          );
          const sent = asServed(form, 'Add to this page');
          assert.equal(sent['entry:0:source'], treeSourceId(TREE));
          const other = await who.visit(CUSTOMIZE, {
            ...sent,
            'entry:0:source': HISTORY,
            'entry:0:show': 'table',
            'entry:0:column:northstar.history:column.who': 'yes',
          });
          assert.doesNotMatch(
            other.html,
            DRAFTED,
            'another part was put on a page with the yes to trees',
          );
          if (type === 'cabin') {
            stays(
              (
                await who.visit(CUSTOMIZE, {
                  ...sent,
                  edit: 'changePart',
                  member: `default/${HISTORY}`,
                })
              ).html,
              'the form of a part that stands there',
            );
            const ways = await byHand(type);
            // The database cannot tell what was left out: the worker does.
            assert.deepEqual(
              await askedOfWorker(f, ways['every other part left out']!),
              [{ status: 'REFUSED', code: 'KIND_NOT_ADMITTED' }],
              'the worker prepared a page with parts left out',
            );
          }
          await publish(sent);
          // The page is arranged now, and keeps what stands on it all the same.
          await byHand(type);
          if (type === 'cabin')
            assert.ok(
              pageOfType(await liveDesign(f), type).body.parts!.some(
                ({ entries }) =>
                  entries.some(({ source }) => source === HISTORY),
              ),
              'the tree took the list of changes off its page',
            );
        }
        assert.match(
          (
            await who.visit(
              `${CUSTOMIZE}=&layout=northstar.app:surface.custom_nook_detail/detail`,
            )
          ).html,
          NOT_OPEN,
        );

        // 3. Hut holds Cellar (2.5) holds Shelf (4); Barn is empty.
        const add = (
          kind: string,
          name: string,
          places: Record<string, string> = {},
          more: Record<string, string> = {},
        ) =>
          saveNew(
            who.visit,
            `custom_${kind}`,
            { name, ...more },
            places,
            company,
          );
        const [hut, barn] = [
          await add('cabin', 'Hut'),
          await add('cabin', 'Barn'),
        ];
        const cellar = await add(
          'nook',
          'Cellar',
          { in_cabin: hut },
          { room: '2.5' },
        );
        const shelf = await add(
          'nook',
          'Shelf',
          { in_nook: cellar },
          { room: '4' },
        );
        await add('trinket', 'Bell', { in_nook: shelf });
        const at = (kind: string, record: string) =>
          pageOf(`custom_${kind}`, company, { record });
        const rows = async (kind: string, record: string) => {
          const { html } = await who.visit(at(kind, record));
          return treeRows(html, TREE);
        };
        assert.deepEqual(
          (await rows('cabin', hut)).map((one) => one.trim().split(' ')[0]),
          ['Cellar'],
        );

        // 4. Moved, with what is in it; never into itself.
        const button = placedButton('changeLink', 'custom_nook', 'detail');
        const move = (record: string, by: string, to: string) =>
          pressOnPage(
            (form) =>
              who.visit(at('nook', record), form as Record<string, string>),
            button,
            { link: link(by), to },
          );
        const inside = await move(cellar, 'nook_in_nook', shelf);
        assert.doesNotMatch(inside.done.html, /data-step-done/u);
        assert.match(
          pageSays(inside.done.html),
          /the place is this record itself or lies under it/u,
        );
        const { asked, done } = await move(shelf, 'nook_in_cabin', barn);
        assert.match(pageSays(asked.html), /goes with it/u);
        assert.match(done.html, /data-step-done/u, pageSays(done.html));
        assert.deepEqual(
          (await rows('cabin', barn)).map((one) => one.trim().split(' ')[0]),
          ['Shelf'],
        );
        assert.deepEqual(
          (await rows('nook', shelf)).map((one) => one.trim().split(' ')[0]),
          ['Bell'],
        );
        assert.deepEqual(await rows('nook', cellar), [
          'Nothing that you may open stands here.',
        ]);

        // 5. A total from below, in a view of the cabins.
        await who.installer('open-kinds', 'saveListView');
        const view = (
          await who.visit(
            `${CUSTOMIZE}=&saveView=northstar.app:surface.custom_cabin_list`,
          )
        ).html;
        const shown =
          /<form[^>]*data-customize-form="savedView"[\s\S]*?<\/form>/u.exec(
            view,
          )?.[0];
        assert.ok(shown, pageSays(view));
        const boxes = asServed(shown);
        const n = Object.entries(boxes).find(
          ([name, value]) =>
            name.startsWith('view_column_label_') &&
            value.includes('Room, with everything under it'),
        )?.[0];
        assert.ok(n, `no total from below to choose: ${pageSays(shown)}`);
        delete boxes[n.replace('column_label', 'hide')];
        await publish({ ...boxes, label: 'With room' });
        const cabins = pageOf('custom_cabin', company);
        const way = [
          ...(await who.visit(cabins)).html.matchAll(
            /<a[^>]* href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu,
          ),
        ].find(([, , words]) => words!.includes('With room'))?.[1];
        assert.ok(way, 'the list has no way to the new view');
        const list = pageSays(
          (await who.visit(way.replaceAll('&amp;', '&'))).html,
          20_000,
        );
        assert.match(list, /Hut.* 2\.5/u, list);
        assert.match(list, /Barn.* 4/u, list);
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

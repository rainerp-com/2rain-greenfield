// postgres-suite: postgres-905 (estimate 90 s)
/**
 * ARRANGE-MENU-1 in the real sign-in: closed until the installer names it; then
 * an owner arranges the menu, a second person says yes, and it is drawn so. The
 * list without a link opens as before, and somebody who may not change the
 * application, or has no sign-in, changes nothing.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  PLACES_CSP_HASH,
  PLACES_SCRIPT,
} from '../../apps/web/src/places-client.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import { visibleText } from '../helpers/visible-text.js';

const FORM = `${CUSTOMIZE}=&changeKind=declareMenu&offer=0`;
const ITEMS = 'northstar.app:surface.item_list';
const linked = (html: string) =>
  [...html.matchAll(/data-nav-id="([^"]+)"/gu)].map(([, id]) => id!);

test(
  'a signed-in owner arranges the menu once the kind is opened, and nobody else does',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        // 1. Closed, as every installation begins.
        assert.doesNotMatch((await who.visit(CUSTOMIZE)).html, /declareMenu/u);
        assert.match((await who.visit(FORM)).html, NOT_OPEN);

        // 2. Opened: the form holds the menu of now.
        await who.installer('open-kinds', 'declareMenu');
        assert.match((await who.visit(CUSTOMIZE)).html, /Arrange the menu/u);
        // Its hidden boxes, but the token of a session: each caller sends its own.
        const boxes = (page: string) =>
          Object.fromEntries(
            [
              ...page.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)"/gu,
              ),
            ]
              .map(([, key, value]) => [key!, value!] as const)
              .filter(([key]) => key !== '_csrf'),
          );
        const { html, policy } = await who.visit(FORM);
        // The form's own script runs behind this sign-in too.
        assert.ok(html.includes(PLACES_SCRIPT));
        assert.ok(policy.includes(PLACES_CSP_HASH), policy);
        const typed = boxes(html);
        const given = JSON.parse(
          /data-places-given="([^"]*)"/u
            .exec(html)![1]!
            .replaceAll('&quot;', '"')
            .replaceAll('&#39;', "'")
            .replaceAll('&amp;', '&'),
        ) as { things: { value: string; stays?: string }[] };
        const all = given.things.map(({ value }) => value);
        assert.ok(all.includes(ITEMS));
        const stated = (off: readonly string[]) => ({
          ...typed,
          menu: JSON.stringify({
            groups: [
              {
                name: 'Our work',
                entries: all.filter((id) => !off.includes(id)),
              },
            ],
            noLink: off,
          }),
        });

        // 3. Who may not change the application, and who has no sign-in.
        const colleague = await anotherApprover(
          f.pool,
          {
            tenantId: f.realm.tenantId,
            environmentId: f.realm.environmentId,
          },
          'Colleague',
        );
        for (const [handle, headers] of [
          [await sessionFor(f, colleague), {}],
          ['x'.repeat(43), { authorization: `Bearer ${'k'.repeat(43)}` }],
        ] as const) {
          const tried = await transport(f, handle)(
            CUSTOMIZE,
            new URLSearchParams({ _csrf: csrf(handle), ...stated([ITEMS]) }),
            headers,
          );
          assert.doesNotMatch(tried.html, /data-customize-result="drafted"/u);
        }

        // 4. The way back is held here as well.
        const ways = given.things
          .filter(({ stays }) => stays)
          .map(({ value }) => value);
        assert.ok(ways.length > 0);
        assert.match(
          visibleText((await who.visit(CUSTOMIZE, stated(ways))).html),
          /how you open Customize\. It keeps its link/u,
        );

        // 5. Sent, approved by another person, live, and drawn.
        const drafted = await who.visit(CUSTOMIZE, stated([ITEMS]));
        assert.match(
          drafted.html,
          /data-customize-result="drafted"/u,
          visibleText(drafted.html).slice(0, 1500),
        );
        await who.live(drafted.html);
        await who.signInAgain();
        const at = `/?surface=${ways[0]!}`;
        const home = (await who.visit(at)).html;
        assert.match(home, /nav-group-label">Our work</u);
        assert.ok(!linked(home).includes(ITEMS));
        assert.ok(linked(home).includes(ways[0]!));
        const list = await who.visit(`/?surface=${ITEMS}`);
        assert.equal(list.status, 200);
        assert.match(visibleText(list.html), /Items/u);

        // 6. Closed again: what stands stays, and no new one is drafted.
        const open = boxes((await who.visit(FORM)).html);
        await who.installer('close-kinds', 'declareMenu');
        assert.match((await who.visit(FORM)).html, NOT_OPEN);
        const late = await who.visit(CUSTOMIZE, {
          ...stated([]),
          ...open,
        });
        assert.match(late.html, NOT_OPEN, `answered ${String(late.status)}`);
        assert.ok(!linked((await who.visit(at)).html).includes(ITEMS));
      },
      { drafts: true, customize: {} },
    );
  },
);

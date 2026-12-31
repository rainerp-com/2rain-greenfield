// postgres-suite: postgres-899 (estimate 90 s)
/**
 * CALENDAR-SET-1, in the real sign-in: the owner of a new business puts the one
 * act that was opened by its own name on the page of the company, a second person
 * says yes, and the owner sets the time zone by it. Nobody else can, and another
 * act of an engine is refused there as before, also in the same set.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  COMPANY_PAGE,
  CUSTOMIZE,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import { booksAuthored } from '../helpers/monthly-books-designs.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import { notAnOwner } from '../helpers/not-an-owner.js';
import { visibleText } from '../helpers/visible-text.js';

const LABEL = 'Set the time zone and the start of the day';
const DRAFTED = /data-customize-result="drafted"/u;

/** The hidden inputs of the form with that mark, as a browser sends them. */
const formOf = (html: string, mark: string) => {
  const form =
    new RegExp(`<form[^>]*${mark}[^>]*>.*?</form>`, 'su').exec(html)?.[0] ?? '';
  return Object.fromEntries(
    [
      ...form.matchAll(/<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu),
    ].map(([, name, value]) => [
      name!,
      value!
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&amp;', '&'),
    ]),
  );
};

test(
  'an owner sets the time zone in the real sign-in, once that one act is opened',
  { timeout: 900_000 },
  async () => {
    /** Another act of an engine on the same page, as a plain button. */
    const other = allPopupOptions(
      booksAuthored([]) as unknown as LayoutDefinition,
    ).find(
      ({ surface, engine }) =>
        surface === COMPANY_PAGE && engine?.kind === 'addAiLimit',
    )!;
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const company = (
          await f.pool.query<{ id: string }>(
            'SELECT legal_entity_id::text AS id FROM platform.inventory_posting_configurations WHERE tenant_id=$1',
            [f.realm.tenantId],
          )
        ).rows[0]!.id;
        const page = `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: company }).toString()}`;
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

        // Closed: no form, and the database takes no such button.
        const mine = {
          kind: 'addPopupActionRevision',
          target: { kind: 'engineAction', action: 'setCalendar' },
        };
        const theirs = popupCommand([other], {
          option: popupOptionId(other),
          inputs: other.fields.map(({ id }) => ({
            binding: id,
            source: 'entry',
          })),
          label: 'Hold the AI back',
        });
        assert.ok(!(await who.visit(CUSTOMIZE)).html.includes(LABEL));
        assert.equal(await admitted(mine), false);

        await who.installer('open-kinds', 'setCalendar');
        assert.deepEqual(
          [
            await admitted(mine),
            await admitted(theirs),
            await admitted(mine, theirs),
            await admitted({ ...mine, target: { kind: 'task' } }),
            await admitted({ ...mine, scan: true }),
            await admitted({ ...mine, more: { kind: 'workflowStart' } }),
          ],
          [true, false, false, false, false, false],
          'more was opened than the one act',
        );
        const offered = (await who.visit(CUSTOMIZE)).html;
        const form = formOf(offered, 'data-acts-without-button');
        assert.deepEqual(
          Object.keys(form).filter((name) => name.startsWith('add:')).length,
          1,
          'the page offers another act of an engine',
        );
        const byHand = await who.visit(CUSTOMIZE, {
          action: 'draft',
          kind: 'addPopupActionRevision',
          addButtons: 'yes',
          [`add:${popupOptionId(other)}`]: 'yes',
        });
        assert.doesNotMatch(byHand.html, DRAFTED, 'another act was drafted');

        const drafted = await who.visit(CUSTOMIZE, form);
        assert.match(
          drafted.html,
          DRAFTED,
          visibleText(drafted.html).slice(0, 1500),
        );
        await who.live(drafted.html);

        // The owner sets it.
        await who.signInAgain();
        const shown = (await who.visit(page)).html;
        assert.ok(shown.includes(LABEL));
        const button =
          /name="stepButton" value="([^"]*set_calendar[^"]*)"/u.exec(
            shown,
          )?.[1];
        assert.ok(button, 'the page has no button of it');
        const asked = await who.visit(page, { stepButton: button });
        const from = /name="ask:from"[^>]*value="(\d{4}-\d\d-\d\d)"/u.exec(
          asked.html,
        )?.[1];
        assert.ok(from, visibleText(asked.html).slice(0, 1500));
        const typed = {
          stepButton: button,
          stepStage: 'review',
          'ask:zone': 'America/Toronto',
          'ask:dayBegins': '04:00',
          'ask:from': from,
        };
        const zones = async () =>
          (
            await f.pool.query<{ zone: string }>(
              'SELECT time_zone AS zone FROM platform.business_calendar_versions WHERE calendar_id=$1 ORDER BY version',
              [f.realm.tenantId],
            )
          ).rows.map(({ zone }) => zone);
        const before = await zones();

        // Somebody else who signs in here, with every right but the owner's, is
        // refused for that alone, with the same form.
        const second = (
          await f.pool.query<{ id: string }>(
            "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE tenant_id=$1 AND display_name='Second approver'",
            [f.realm.tenantId],
          )
        ).rows[0]!.id;
        await notAnOwner(
          f.pool,
          {
            tenantId: f.realm.tenantId,
            environmentId: f.realm.environmentId,
          },
          second,
        );
        const session = await sessionFor(f, second);
        const theirPage = await transport(f, session)(page);
        assert.equal(
          theirPage.status,
          200,
          'the page itself is closed to them',
        );
        assert.ok(!theirPage.html.includes(LABEL));
        const pressed = await transport(f, session)(
          page,
          new URLSearchParams({ _csrf: csrf(session), ...typed }),
        );
        assert.ok(pressed.status >= 403, String(pressed.status));
        assert.match(
          visibleText(pressed.html),
          /Only an owner of the business sets its time zone/u,
        );
        assert.deepEqual(await zones(), before);
        await who.signInAgain();

        const review = await who.visit(page, typed);
        assert.match(
          visibleText(review.html),
          /What is dated already keeps its day/u,
        );
        const done = await who.visit(
          page,
          formOf(review.html, 'data-step-review'),
        );
        assert.match(
          visibleText(done.html),
          /the business lives by America\/Toronto/u,
        );
        assert.deepEqual(await zones(), [...before, 'America/Toronto']);
      },
      { drafts: true, customize: {} },
    );
  },
);

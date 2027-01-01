// postgres-suite: postgres-206 (estimate 190 s)
/**
 * OPEN-MORE-1: a signed-in owner sets up trips from nothing, in an application
 * that has none: two record types the program has never heard of, their times
 * and places, the work plan at a place with the hours each place is open, and the
 * button "Fit in"; then one piece of work is fitted into what goes out. Without a
 * word for trips none of that which is their own is there.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { pressOnPage } from '../helpers/engine-press.js';
import { moment, pinned } from '../helpers/place-plan-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { colleagueWith, nobody, visitAs } from '../helpers/staff-colleague.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import {
  customizeForm,
  optionsOf,
  pageOf,
  pageSays,
  type Visit,
} from '../helpers/staff-forms.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';

const N = 'northstar.app:';
const DRAFTED = /data-customize-result="drafted"/u;
const [FLIM, ZORB] = ['custom_flims', 'custom_zorbs'];
const TRIP_LINK = `${N}relation.${ZORB}_goes_with`;

test(
  'a signed-in owner sets up trips from nothing and fits one piece of work in',
  { timeout: 1_200_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const { company } = f;
        const draft = (
          form: Record<string, string>,
          visit: Visit = who.visit,
        ) => visit(CUSTOMIZE, { action: 'draft', ...form });
        const publish = async (form: Record<string, string>) => {
          const drafted = await draft(form);
          assert.match(drafted.html, DRAFTED, pageSays(drafted.html));
          await who.live(drafted.html);
          await who.signInAgain();
          return pageSays(drafted.html);
        };

        // 1. The everyday kinds are given; the work plan is not.
        await who.installer(
          'open-kinds',
          'addRecordType',
          'addLink',
          'addDateTimeField',
          'addAddressField',
        );
        const field = (n: number, label: string, type: string) => ({
          [`field_${String(n)}_label`]: label,
          [`field_${String(n)}_type`]: type,
        });
        const named = { ...field(1, 'Name', 'text'), field_1_required: 'on' };
        await publish({
          kind: 'addRecordType',
          label: 'Flims',
          companyOwnership: 'entityOwned',
          ...named,
        });
        await publish({
          kind: 'addRecordType',
          label: 'Zorbs',
          companyOwnership: 'entityOwned',
          ...named,
          ...field(2, 'Turn', 'number'),
          ...field(3, 'Takes', 'number'),
          link_1_label: 'Goes with',
          link_1_target: `${N}entity.${FLIM}`,
        });
        for (const [type, label] of [
          [FLIM, 'Leaves'],
          [ZORB, 'Opens'],
          [ZORB, 'Shuts'],
        ] as const)
          await publish({
            kind: 'addDateTimeField',
            entity: `${N}entity.${type}`,
            label,
            zoneSource: 'companyBusinessCalendar',
          });
        for (const [type, label] of [
          [FLIM, 'Base'],
          [ZORB, 'Where'],
        ] as const)
          await publish({
            kind: 'addAddressField',
            entity: `${N}entity.${type}`,
            label,
          });
        const later = await customizeForm(
          who.visit,
          'declareLinkLater',
          /^Zorbs$/u,
        );
        await publish({
          ...later.typed,
          [`links:${TRIP_LINK}`]: 'yes',
          change: 'yes',
        });

        // 2. Without a word for trips there is no work plan, and with one there is.
        const PLAN = `${CUSTOMIZE}=&changeKind=declarePlacePlan&offer=0`;
        assert.match((await who.visit(PLAN)).html, NOT_OPEN);
        await who.installer('open-kinds', 'fitIn');
        const plan = await customizeForm(
          who.visit,
          'declarePlacePlan',
          /^Zorbs, gone to by its “Goes with”$/u,
        );
        // Each box by the words a person reads in it.
        const chosen = (box: string, words: string) => {
          const options = optionsOf(plan.html, box);
          assert.ok(
            options[words],
            `${box} offers ${Object.keys(options).join('; ')}`,
          );
          return { [box]: options[words] };
        };
        const stated: Record<string, string> = {
          ...plan.typed,
          ...chosen('turn', 'Turn'),
          ...chosen('place', 'Where'),
          ...chosen('from', 'Opens'),
          ...chosen('until', 'Shuts'),
          ...chosen('within', 'be finished'),
          ...chosen('minutes', 'Takes'),
          ...chosen('leaves', 'Leaves'),
          ...chosen('start', 'Base'),
          ...chosen('ends', 'where it started'),
          speed: '100',
        };
        const colleague = await anotherApprover(
          f.pool,
          { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId },
          'Colleague',
        );
        for (const visit of [
          visitAs(f, await sessionFor(f, colleague)),
          nobody(f),
        ])
          assert.doesNotMatch(
            (await draft(stated, visit)).html,
            DRAFTED,
            'a work plan was made without the right',
          );
        await publish(stated);

        // 3. The button, from its box on the same page.
        const box =
          /<input type="checkbox" name="(add:[^"]+)" value="yes"> [^<]*? — Fit in \(/u.exec(
            (await who.visit(CUSTOMIZE)).html,
          )?.[1];
        assert.ok(box, 'no box for “Fit in”');
        await publish({
          kind: 'addPopupActionRevision',
          addButtons: 'yes',
          [box]: 'yes',
        });

        // 4. Something goes out with work at 50 and 100 km; one more between.
        const { invoke } = await staffStockCommands(
          f,
          await sessionFor(f, who.owner),
        );
        /** Made by the owner; each box by the ID that the plan goes by. */
        const make = async (
          type: string,
          values: Record<string, unknown>,
          links: Record<string, string> = {},
        ) => {
          const recordId = randomUUID();
          await invoke(`${type}_create`, {
            recordId,
            legalEntityId: company,
            values: { [`${N}field.${type}_name`]: 'x', ...values },
            relations: links,
          } as unknown as ImmutableJsonValue);
          return recordId;
        };
        const { rows: days } = await f.pool.query<{ day: string }>(
          `SELECT to_char((clock_timestamp() AT TIME ZONE v.time_zone)::date + 5, 'YYYY-MM-DD') AS day
             FROM north_star_internal.business_calendar_at($1,$2,$3,clock_timestamp()) c
             JOIN platform.business_calendar_versions v USING (calendar_id, version)`,
          [f.realm.tenantId, f.realm.environmentId, company],
        );
        const day = days[0]!.day;
        const flim = await make(FLIM, {
          [`${N}field.${FLIM}_name`]: 'North',
          [stated.leaves!]: moment(`${day}T07:00`),
          [stated.start!]: pinned(0),
        });
        const zorb = (name: string, km: number, turn: number, in_?: string) =>
          make(
            ZORB,
            {
              [`${N}field.${ZORB}_name`]: name,
              [stated.turn!]: String(turn),
              [stated.minutes!]: '15',
              [stated.place!]: pinned(km),
              [stated.from!]: moment(`${day}T00:30`),
              [stated.until!]: moment(`${day}T23:00`),
            },
            { ...(in_ && { [TRIP_LINK]: in_ }) },
          );
        await zorb('A', 50, 1, flim);
        await zorb('C', 100, 2, flim);
        const between = await zorb('B', 75, 1);
        const tripOf = async (id: string) =>
          (
            await f.pool.query<{ trip: string | null }>(
              `SELECT ${physicalNameFor('column', `${TRIP_LINK}/target-record-id`)}::text AS trip
                 FROM north_star_module.${physicalNameFor('table', `${N}entity.${ZORB}`)} WHERE record_id=$1`,
              [id],
            )
          ).rows[0]!.trip;
        const path = pageOf(ZORB, company, { record: between });
        const button = async (visit: Visit) =>
          /data-action-id="([^"]+)"[^>]*>Fit in</u.exec(
            (await visit(path)).html,
          )?.[1];
        const id = await button(who.visit);
        assert.ok(id, pageSays((await who.visit(path)).html));
        // Who may not change the piece of work has no button.
        assert.equal(
          await button(
            await colleagueWith(f, colleague, {
              without: [`${N}permission.${ZORB}_update`],
            }),
          ),
          undefined,
        );
        const asked = (await who.visit(path, { stepButton: id })).html;
        const place =
          /<option value="([^"]+)"[^>]*>North: /u.exec(asked)?.[1] ??
          /name="ask:place"[^>]*value="([^"]+)"/u.exec(asked)?.[1];
        assert.ok(place, pageSays(asked));
        const { done } = await pressOnPage(
          (form) => who.visit(path, form as Record<string, string>),
          id,
          { place },
        );
        assert.match(pageSays(done.html), /It is in “North” now, as number 2/u);
        assert.equal(await tripOf(between), flim);

        // 5. The word taken back: what stands stays, and no new plan is made.
        await who.installer('close-kinds', 'fitIn');
        assert.match((await who.visit(PLAN)).html, NOT_OPEN);
        const next = await zorb('D', 60, 1);
        assert.match(
          (await who.visit(pageOf(ZORB, company, { record: next }))).html,
          />Fit in</u,
        );
      },
      { drafts: true, customize: {}, sticky: () => true },
    );
  },
);

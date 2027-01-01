// postgres-suite: postgres-469 (estimate 130 s)
/**
 * OPEN-FOUR-1, in the real sign-in: “Fit in”, “Book the new times” and “Plan a
 * day” open each by its own name, by the owner's yes of 31 December 2026. The
 * company adds them itself, a second person says yes, and the owner puts work
 * into what goes out. Who may not change the times of the set, who is in another
 * company only, and a caller with no sign-in cannot; every other act stays shut.
 * The record types are made up.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { staffRoleChoices } from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { releaseOf } from '../helpers/clocks-fixture.js';
import { engineForm, pressOnPage } from '../helpers/engine-press.js';
import {
  changeTimes,
  bookedSet,
  datesFollow,
  DRELL,
  fittedPlan,
  followLink,
  link,
  NORP,
  QUAX,
  SET,
} from '../helpers/place-plan-bookings.js';
import {
  MADE_UP,
  names,
  placed,
  placePlan,
  placeTypes,
  whatFits,
} from '../helpers/place-plan-fixture.js';
import { moment, pinned } from '../helpers/place-plan-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { CUSTOMIZE, signedInOwnerOf } from '../helpers/staff-engine-part.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { visibleText } from '../helpers/visible-text.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
const n = names(MADE_UP);
const [STOP, TRIP] = ['custom_zorbs', 'custom_flims'];
const ACTS = {
  fitIn: 'Fit in',
  bookNewTimes: 'Book the new times',
  planDay: 'Plan a day',
} as const;
type Act = keyof typeof ACTS;
const DRAFTED = /data-customize-result="drafted"/u;
const CHANGE_TIMES = SET.permissions.changeInterval!;

const initial = () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored: Row = {
    ...placed(shipped, [
      ...placeTypes(MADE_UP),
      placePlan(MADE_UP),
      ...whatFits(MADE_UP),
      ...bookedSet,
      changeTimes(true),
      followLink(QUAX, link('Quax')),
      followLink(DRELL, link('Drell'), true),
      datesFollow(QUAX),
      datesFollow(NORP),
      // The plan says what is booked; no button of the three is there.
      ...fittedPlan,
      // What a piece of work rides on is suggested from what goes out, and the
      // two make a tree: a change of its link asks for both inside the press.
      {
        kind: 'addLink',
        entity: n.stopType,
        label: 'Rides on',
        target: `${N}entity.custom_${n.things}`,
        required: false,
      },
      {
        kind: 'declareLinkLater',
        entity: n.stopType,
        links: [`${N}relation.${STOP}_rides_on`],
        change: 'yes',
      },
      {
        kind: 'declareStartingValue',
        entity: n.stopType,
        fieldId: `${N}relation.${STOP}_rides_on`,
        from: `${n.tripLink} ${link('Quax')}`,
        suggest: 'yes',
      },
      {
        kind: 'declareRecordTree',
        stands: 'yes',
        name: 'What goes out',
        links: [n.tripLink],
      },
    ]),
    package: shipped.package,
  };
  return { authored, compiled: releaseOf(authored) };
};

/** What a page says, without its scripts. */
const said = (html: string) =>
  visibleText(html.replaceAll(/<script[\s\S]*?<\/script>/gu, ' '))
    .replaceAll(/\s+/gu, ' ')
    .slice(0, 4000);
/** The boxes of the forms “Actions without a button”, by the act's label. */
const boxes = (html: string) =>
  Object.fromEntries(
    [
      ...html.matchAll(
        /<input type="checkbox" name="(add:[^"]+)" value="yes"> [^<]*? — ([^<(]+) \(/gu,
      ),
    ].map(([, name, label]) => [label!, name!]),
  );

test(
  'the three trip buttons, each opened by its own name, work in the real sign-in for who may, and for nobody else',
  { timeout: 900_000 },
  async () => {
    const design = initial();
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const scope = [f.realm.tenantId, f.realm.environmentId];
        const admitted = async (...members: unknown[]) =>
          (
            await f.pool.query<{ yes: boolean }>(
              "SELECT north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3::jsonb) AS yes",
              [
                ...scope,
                JSON.stringify(
                  members.length === 1
                    ? members[0]
                    : { kind: 'changeSet', patches: members },
                ),
              ],
            )
          ).rows[0]!.yes;
        const button = (action: string, more: object = {}) => ({
          kind: 'addPopupActionRevision',
          target: { kind: 'engineAction', action },
          ...more,
        });
        const all = Object.keys(ACTS) as Act[];
        const each = () => Promise.all(all.map((act) => admitted(button(act))));
        const add = (...marks: string[]) => ({
          action: 'draft',
          kind: 'addPopupActionRevision',
          addButtons: 'yes',
          ...Object.fromEntries(marks.map((mark) => [mark, 'yes'])),
        });

        // 1. Closed, as every installation begins; then one, and it alone.
        assert.deepEqual(await each(), [false, false, false]);
        assert.deepEqual(boxes((await who.visit(CUSTOMIZE)).html), {});
        const marks: Record<string, string> = {};
        const opened: Act[] = [];
        for (const act of all) {
          await who.installer('open-kinds', act);
          opened.push(act);
          assert.deepEqual(
            await each(),
            all.map((one) => opened.includes(one)),
            'more was opened than the one act',
          );
          const offered = boxes((await who.visit(CUSTOMIZE)).html);
          assert.deepEqual(
            Object.keys(offered).sort(),
            opened.map((one) => ACTS[one]).sort(),
            'the page offers another act of an engine',
          );
          Object.assign(marks, offered);
          await who.installer('close-kinds', act);
          assert.equal(await admitted(button(act)), false);
          await who.installer('open-kinds', act);
        }
        // What stands beside them is as shut as before, alone and in one set.
        for (const other of [
          button('setCalendar'),
          button('addAiLimit'),
          button('fitIn', { scan: true }),
          button('fitIn', { more: { kind: 'workflowStart' } }),
          { kind: 'declareLoadLimits' },
          { kind: 'guardMove', requires: { kind: 'planHolds' } },
        ]) {
          assert.equal(await admitted(other), false, JSON.stringify(other));
          assert.equal(await admitted(button('fitIn'), other), false);
        }
        // OPEN-MORE-1: and what the buttons stand on is open with any of them.
        const under = [
          placePlan(MADE_UP),
          { kind: 'declareBookableResource' },
          { kind: 'declareBookingSlot' },
          { kind: 'declareBookingSet', choices: { times: true, links: [{}] } },
        ];
        const stands = () => Promise.all(under.map((one) => admitted(one)));
        const most = all.slice(1);
        await who.installer('close-kinds', ...most);
        assert.deepEqual(await stands(), [true, true, true, true]);
        await who.installer('close-kinds', all[0]!);
        assert.deepEqual(
          await stands(),
          [false, false, false, false],
          'open without a word for trips',
        );
        await who.installer('open-kinds', ...all);
        // By hand, with one of them closed again: the whole press is refused.
        await who.installer('close-kinds', 'planDay');
        assert.doesNotMatch(
          (await who.visit(CUSTOMIZE, add(...Object.values(marks)))).html,
          DRAFTED,
          'a closed act was drafted',
        );
        await who.installer('open-kinds', 'planDay');

        // 2. The company adds all three itself; a second person says yes.
        const drafted = await who.visit(
          CUSTOMIZE,
          add(...Object.values(marks)),
        );
        assert.match(drafted.html, DRAFTED, said(drafted.html));
        await who.live(drafted.html);
        await who.signInAgain();

        // 3. Its records, made by the owner through the ordinary operations.
        const handle = await sessionFor(f, who.owner);
        const { create, invoke } = await staffStockCommands(f, handle);
        const { entry, queryGateway } = await staffDocumentGateway(f, handle);
        const make = (type: string, values: Row, links = {}) =>
          create(type, values as Record<string, string>, links);
        const read = async (type: string, recordId: string) =>
          (
            await entry.run({}, (view) =>
              queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${N}query.${type}_get`,
                arguments: {
                  recordId,
                  [`${N}parameter.${type}_get_legal_entity_scope`]: f.company,
                },
              }),
            )
          ).records[0]!;
        const { rows: calendars } = await f.pool.query<{
          id: string;
          version: number;
          zone: string;
          day: string;
        }>(
          `SELECT c.calendar_id AS id, c.version, v.time_zone AS zone,
                  to_char((clock_timestamp() AT TIME ZONE v.time_zone)::date + 5, 'YYYY-MM-DD') AS day
             FROM north_star_internal.business_calendar_at($1,$2,$3,clock_timestamp()) c
             JOIN platform.business_calendar_versions v USING (calendar_id, version)`,
          [...scope, f.company],
        );
        const { id: calendarId, version, zone, day } = calendars[0]!;
        const at = (clock: string) => {
          const found = resolveTypedEntry(`${day}T${clock}`, zone);
          assert.equal(found.status, 'resolved');
          return (found as { instant: string }).instant;
        };
        const plonk = await make('custom_plonks', {
          name: 'Plonk',
          own_weight: '1',
        });
        const zorb = async (
          name: string,
          km: number,
          trip?: string,
          turn = 1,
          opens = '00:30',
        ) => {
          const id = await make(
            STOP,
            {
              name,
              turn: String(turn),
              takes: '15',
              what: n.does('Wib'),
              up_front: true,
              where: pinned(km),
              ...(!trip && {
                opens: moment(`${day}T${opens}`),
                shuts: moment(`${day}T23:00`),
              }),
            },
            { ...(trip && { goes_with: trip }), thing: plonk },
          );
          await make(
            `${STOP}_lines`,
            { what_it_is: 'x', heft: '1', line_number: '1' },
            { parent: id },
          );
          return id;
        };
        /** What goes out, with what goes along held for its hours. */
        const flim = async (name: string, from: string, until: string) => {
          const quax = await make('custom_flims_things', {
            name: `Quax of ${name}`,
            carries: '10',
            empty: '1',
            pulls: '1000',
            whole: '1000',
          });
          const norp = await make('custom_norps', { name: `Norp of ${name}` });
          const id = await make(
            TRIP,
            {
              name,
              leaves: moment(`${day}T${from}`),
              home_by: moment(`${day}T${until}`),
              base: pinned(0),
            },
            { quax },
          );
          const { revision } = await read(TRIP, id);
          await invoke(SET.operationIds.hold!.split(':operation.')[1]!, {
            recordId: id,
            expectedRevision: revision,
            arguments: {
              companyId: f.company,
              calendar: { id: calendarId, version },
              members: [
                [QUAX, quax],
                [NORP, norp],
              ].map(([slot, resourceId]) => ({
                operationId: `${slot!.replace(':slot.', ':operation.')}_hold`,
                recordId: id,
                expectedOwnerRevision: revision,
                resourceId,
                quantity: '1',
                interval: {
                  kind: 'time',
                  start: `${day}T${from}`,
                  end: `${day}T${until}`,
                },
                reviewed: { start: at(from), end: at(until) },
              })),
            },
          } as unknown as ImmutableJsonValue);
          return id;
        };
        const hoursOf = async (trip: string) =>
          (
            await f.pool.query<{ hours: string }>(
              `SELECT DISTINCT to_char(lower(c.agreed_interval) AT TIME ZONE $2, 'HH24:MI') || '-' || to_char(upper(c.agreed_interval) AT TIME ZONE $2, 'HH24:MI') AS hours
                 FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key)
                WHERE o.record_id=$1 AND c.state IN ('hold','confirmed') ORDER BY 1`,
              [trip, zone],
            )
          ).rows.map(({ hours }) => hours);
        /** In which trip each one is, as it is stored. */
        const tripsOf = async (...ids: string[]) =>
          (
            await f.pool.query<{ trip: string | null }>(
              `SELECT r.${physicalNameFor('column', `${n.tripLink}/target-record-id`)}::text AS trip
                 FROM unnest($1::uuid[]) WITH ORDINALITY i(id, at)
                 JOIN north_star_module.${physicalNameFor('table', n.stopType)} r ON r.record_id=i.id ORDER BY i.at`,
              [ids],
            )
          ).rows.map(({ trip }) => trip);
        const page = (type: string, record?: string) =>
          `/?${new URLSearchParams({
            surface: `${N}surface.${type}_${record ? 'detail' : 'list'}`,
            ...(record && { record }),
            [`${N}parameter.${type}_${record ? 'get' : 'list'}_legal_entity_scope`]:
              f.company,
          }).toString()}`;
        type Visit = typeof who.visit;
        const buttonOn = async (visit: Visit, path: string, act: Act) => {
          const { html } = await visit(path);
          return new RegExp(
            `data-action-id="([^"]+)"[^>]*>${ACTS[act]}<`,
            'u',
          ).exec(html)?.[1];
        };
        /** Pressed as a person does: the choice, the review, the yes. */
        const press = async (
          path: string,
          act: Act,
          answers: (asked: string) => Record<string, string>,
          visit: Visit = who.visit,
        ) => {
          const id = await buttonOn(visit, path, act);
          assert.ok(id, `no button ${ACTS[act]}`);
          const asked = await visit(path, { stepButton: id });
          const typed = answers(asked.html);
          const { asked: review, done } = await pressOnPage(
            (form) => visit(path, form as Record<string, string>),
            id,
            typed,
          );
          assert.notEqual(review, done, `${ACTS[act]}: ${said(review.html)}`);
          assert.equal(done.status, 200, said(done.html));
          return { id, typed, review: visibleText(review.html) };
        };

        // 4. “Fit in”: 50 and 100 km out, and one more between them.
        const north = await flim('North', '07:00', '09:30');
        await zorb('A', 50, north, 1);
        await zorb('C', 100, north, 2);
        const between = await zorb('B', 75);
        const into = (trip: string) => (html: string) => {
          const place =
            new RegExp(`<option value="([^"]+)"[^>]*>${trip}: `, 'u').exec(
              html,
            )?.[1] ?? /name="ask:place"[^>]*value="([^"]+)"/u.exec(html)?.[1];
          assert.ok(place, said(html));
          return { place };
        };
        const at7 = page(STOP, between);
        const pressed = await press(at7, 'fitIn', into('North'));
        assert.match(pressed.review, /09:45/u);
        assert.deepEqual(await tripsOf(between), [north]);
        assert.deepEqual(await hoursOf(north), ['07:00-09:45']);

        // 5. “Book the new times”, after an ordinary edit made it longer.
        const { revision } = await read(STOP, between);
        await invoke(`${STOP}_update`, {
          recordId: between,
          expectedRevision: revision,
          patch: { [n.stop('Takes')]: '45' },
        });
        await press(page(TRIP, north), 'bookNewTimes', () => ({}));
        assert.deepEqual(await hoursOf(north), ['07:00-10:15']);

        // 6. “Plan a day”, from the list of the pieces of work.
        const late = await flim('Late', '12:00', '16:00');
        const loose = [await zorb('D', 30), await zorb('E', 40)];
        await press(page(STOP), 'planDay', () => ({ day }));
        assert.ok((await tripsOf(...loose)).every((trip) => trip !== null));
        assert.deepEqual(await hoursOf(late), ['12:00-16:00']);
        assert.deepEqual(await hoursOf(north), ['07:00-10:15']);

        // 7. Who may not. The new right is in no role of the company.
        const { rows: givers } = await f.pool.query<{ key: string }>(
          `SELECT DISTINCT r.role_key AS key FROM platform.current_policy_permission_grants g
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            WHERE g.tenant_id=$1 AND g.permission_id=$2 AND g.revoked_at IS NULL AND r.revoked_at IS NULL`,
          [f.realm.tenantId, CHANGE_TIMES],
        );
        assert.deepEqual(
          givers.map(({ key }) => key),
          ['staff-owner'],
          'somebody else may change the times without being given it',
        );
        const colleague = (
          await f.pool.query<{ id: string }>(
            "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE tenant_id=$1 AND display_name='Second approver'",
            [f.realm.tenantId],
          )
        ).rows[0]!.id;
        /** Every right the owner's seat has but these, in one company or all. */
        const hold = async (without: readonly string[], company?: string) => {
          const role = randomUUID();
          await f.pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
            [colleague],
          );
          await f.pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [...scope, role, `test-${role}`],
          );
          await f.pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT DISTINCT g.tenant_id,g.environment_id,$3::uuid,g.permission_id,g.resource_id
               FROM platform.current_policy_permission_grants g JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
              WHERE (g.tenant_id,g.environment_id)=($1,$2) AND r.role_key='staff-owner' AND g.revoked_at IS NULL
                AND g.permission_id<>ALL($4)`,
            [
              ...scope,
              role,
              ['northstar.runtime:permission.ai_employee_manage', ...without],
            ],
          );
          await f.pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
            [...scope, colleague, role, company ?? null],
          );
          const session = await sessionFor(f, colleague);
          const go = transport(f, session);
          return ((path, form) =>
            go(
              path,
              form && new URLSearchParams({ _csrf: csrf(session), ...form }),
            )) as Visit;
        };
        // One that goes out late, and a piece of work for which it has to come
        // back later than it is booked for.
        const tight = await flim('Tight', '17:00', '19:15');
        await zorb('G', 100, tight, 1);
        const more = await zorb('F', 80, undefined, 2, '17:30');
        const path = page(STOP, more);
        const typed = into('Tight')(
          (await who.visit(path, { stepButton: pressed.id })).html,
        );
        // The very yes that the owner's page would send for it, kept back.
        const { _csrf: _own, ...ownYes } = engineForm(
          (
            await who.visit(path, {
              stepButton: pressed.id,
              stepStage: 'review',
              'ask:place': typed.place,
            })
          ).html,
          'review',
        );
        void _own;
        assert.ok(ownYes.stepDigest, 'the owner reads no plan of it');
        const shut = async (visit: Visit, what: string) => {
          const before = [await tripsOf(more), await hoursOf(tight)];
          const { done } = await pressOnPage(
            (form) => visit(path, form as Record<string, string>),
            pressed.id,
            typed,
          );
          await visit(path, ownYes);
          assert.deepEqual(
            [await tripsOf(more), await hoursOf(tight)],
            before,
            what,
          );
          return done;
        };
        // Without the right to change the times nothing is offered that needs
        // longer bookings, and sent by hand nothing is written.
        const stiff = await hold([CHANGE_TIMES]);
        const id = await buttonOn(stiff, path, 'fitIn');
        if (id) {
          const { html } = await stiff(path, { stepButton: id });
          assert.doesNotMatch(
            html,
            /<option value="[^"]+"[^>]*>Tight: /u,
            `offered without the right to change the times: ${said(html)}`,
          );
        }
        await shut(stiff, 'times were changed without the right');
        // Without the right to change the piece of work there is no button.
        const looks = await hold([`${N}permission.${STOP}_update`]);
        assert.equal(await buttonOn(looks, path, 'fitIn'), undefined);
        assert.ok(
          (await shut(looks, 'fitted in by who may not')).status >= 400,
        );
        // In another company of the business only: the page tells nothing.
        const second = randomUUID();
        await invoke('legal_entity_create', {
          recordId: second,
          values: {
            [`${N}field.legal_entity_code`]: 'TWO',
            [`${N}field.legal_entity_name`]: 'Second company',
            [`${N}field.legal_entity_is_default`]: false,
            [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
          },
        });
        const elsewhere = await hold([], second);
        assert.equal(await buttonOn(elsewhere, path, 'fitIn'), undefined);
        assert.ok(
          (await shut(elsewhere, 'another company reached it')).status >= 400,
        );
        // A caller with no sign-in, as an app with a key of its own is here.
        const nobody = ((to, form) =>
          transport(f, 'x'.repeat(43))(
            to,
            form &&
              new URLSearchParams({ _csrf: csrf('x'.repeat(43)), ...form }),
            { authorization: `Bearer ${'k'.repeat(43)}` },
          )) as Visit;
        assert.notEqual((await shut(nobody, 'an app reached it')).status, 200);
        // The owner may tick the right in a role of the company; and with it,
        // the same colleague fits the same piece of work in.
        assert.ok(
          staffRoleChoices(
            normalizeApplicationPackage(design.authored),
            new Set([CHANGE_TIMES]),
          ).some(({ label }) => /^Change times of/iu.test(label)),
          'the right cannot be given to a role',
        );
        await press(path, 'fitIn', into('Tight'), await hold([]));
        assert.deepEqual(await tripsOf(more), [tight]);
        assert.deepEqual(await hoursOf(tight), ['17:00-19:30']);
      },
      { drafts: true, customize: {}, initial: design },
    );
  },
);

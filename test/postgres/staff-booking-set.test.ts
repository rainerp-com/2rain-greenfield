// postgres-suite: postgres-879 (estimate 200 s)
/**
 * BOOKING-SET-FORM-1, in the real sign-in and by forms alone: an owner lets one
 * record book another, for a type nothing booked before, makes the set of what
 * is booked together with the calendar it chooses on, says that its times can be
 * changed, puts “Book the new times” on the page and presses it. Who may not
 * change the application makes no set. The record types are made up.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import { bookingSetIds } from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { releaseOf } from '../helpers/clocks-fixture.js';
import { pressOnPage } from '../helpers/engine-press.js';
import {
  bookedSet,
  FLIM,
  link,
  NORP,
  QUAX,
} from '../helpers/place-plan-bookings.js';
import {
  MADE_UP,
  names,
  placed,
  placePlan,
  placeTypes,
} from '../helpers/place-plan-fixture.js';
import { moment, pinned } from '../helpers/place-plan-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { colleagueWith, nobody, visitAs } from '../helpers/staff-colleague.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import {
  asServed,
  customizeForm,
  hiddenOf,
  optionsOf,
  pageOf,
  pageSays,
  type Visit,
} from '../helpers/staff-forms.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
const n = names(MADE_UP);
const [STOP, TRIP, THING, WHO] = [
  'custom_zorbs',
  'custom_flims',
  'custom_flims_things',
  'custom_norps',
] as const;
const DRAFTED = /data-customize-result="drafted"/u;
const KIND = 'declareBookingSet';
// A name unique to this set lets us check the entire page. "Whole" also
// appears in the ordinary "Whole number" option, even before any set exists.
const SET_NAME = 'Plivox';
const SET = bookingSetIds(FLIM, SET_NAME.toLowerCase(), true);
// Keep each match short enough to identify it even on a large page.
const told = (html: string) =>
  html.match(new RegExp(`.{0,60}(?:norp|${SET_NAME}).{0,40}`, 'giu')) ?? [];

/** What goes out and who goes along, with a work plan; nothing is booked yet. */
const initial = () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored: Row = {
    ...placed(shipped, [
      ...placeTypes(MADE_UP),
      bookedSet[0],
      placePlan(MADE_UP),
    ]),
    package: shipped.package,
  };
  return { authored, compiled: releaseOf(authored) };
};

test(
  'a signed-in owner makes a set of bookings by its form, and books it for new times',
  { timeout: 900_000 },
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
          return pageSays(drafted.html, 20_000);
        };
        await who.installer(
          'open-kinds',
          'bookNewTimes',
          'addCalendarResourceRowsRevision',
        );

        // 1. One record may book another, made bookable in the same press; and
        // the work plan says which link names what is booked.
        for (const [roleLabel, type] of [
          ['Quax', THING],
          ['Norp', WHO],
        ] as const)
          await publish({
            kind: 'declareBookingSlot',
            bookOwner: FLIM,
            bookResource: `${N}entity.${type}`,
            roleLabel,
            lateDays: '0',
          });
        const plan = await customizeForm(
          who.visit,
          'declarePlacePlan',
          /^Zorbs, gone to by its “Goes with”/u,
        );
        const books = `books:${link('Quax')} ${QUAX}`;
        assert.ok(plan.html.includes(`name="${books}"`), pageSays(plan.html));
        await publish({ ...asServed(plan.html), [books]: 'yes' });

        // 2. The set, by its form: as many places as there are roles.
        const form = await customizeForm(who.visit, KIND, /^Flims: /u);
        const roles = optionsOf(form.html, 'roles:2');
        assert.deepEqual(Object.keys(roles).sort(), [
          'Norp',
          'Nothing',
          'Quax',
        ]);
        assert.doesNotMatch(form.html, /name="roles:3"/u);
        const says = optionsOf(form.html, 'say');
        const typed = {
          ...form.typed,
          say: says['A new set: book several together']!,
          setName: SET_NAME,
          'roles:1': roles.Quax!,
          'roles:2': roles.Norp!,
        };
        assert.ok(typed.say, Object.keys(says).join('; '));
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
            (await draft(typed, visit)).html,
            DRAFTED,
            'a set was made without the right',
          );
        // Its calendar has a word of its own: without it the press is refused.
        await who.installer('close-kinds', 'addCalendarResourceRowsRevision');
        assert.match((await draft(typed)).html, NOT_OPEN);
        await who.installer('open-kinds', 'addCalendarResourceRowsRevision');
        assert.ok((await publish(typed)).includes(SET_NAME));

        // 3. All it books can be moved together.
        const now = await customizeForm(who.visit, KIND, /^Flims: /u);
        assert.ok(now.html.includes(SET_NAME), 'the owner sees the new set');
        const times = Object.entries(optionsOf(now.html, 'say')).find(
          ([label]) => /times of all it books can be changed/u.test(label),
        );
        assert.ok(times, pageSays(now.html));
        await publish({ ...now.typed, say: times[1] });

        // Who may not read what is booked along is told nothing of it: neither
        // the booking nor its set is offered, though a calendar shows both, and
        // an act written in by hand is answered as for a type that is not there.
        const blind = await colleagueWith(f, colleague, {
          without: ['read', 'list', 'get'].map(
            (act) => `${N}permission.${WHO}_${act}`,
          ),
        });
        const { html: seen } = await blind(CUSTOMIZE);
        assert.match(seen, /data-customize-screen/u);
        assert.deepEqual(told(seen), []);
        const own = await blind(`${CUSTOMIZE}=&changeKind=${KIND}&offer=0`);
        assert.match(own.html, /name="say"/u, pageSays(own.html));
        assert.deepEqual(told(own.html), []);
        const asks = async (say: unknown, more = {}) => {
          const { html } = await draft(
            {
              ...hiddenOf(own.html),
              say: typeof say === 'string' ? say : JSON.stringify(say),
              ...more,
            },
            blind,
          );
          assert.doesNotMatch(html, DRAFTED);
          return pageSays(html);
        };
        const declares = (type: string) => ({
          action: 'declare',
          ownerEntityId: `${N}entity.${type}`,
          setKey: 'x',
          setLabel: 'x',
          slotIds: [QUAX, NORP],
        });
        const answers = [
          await asks(declares(WHO)),
          await asks(declares('custom_not_there')),
          await asks({ action: 'retire', setId: SET.setId }),
          await asks('new', {
            setName: 'Mine',
            'roles:1': QUAX,
            'roles:2': NORP,
          }),
        ];
        for (const said of answers) assert.deepEqual(told(said), []);
        assert.equal(answers[0], answers[1], 'it tells which types there are');
        // And the same change, whole and by hand, with no form at all.
        const byHand = await draft(
          {
            suggested: JSON.stringify({
              kind: KIND,
              setId: SET.setId,
              setRevision: `${N}revision.x`,
              predecessor: `${N}revision.x`,
              choices: null,
            }),
          },
          blind,
        );
        assert.match(
          pageSays(byHand.html),
          /There is no such record type here/u,
        );
        assert.deepEqual(told(pageSays(byHand.html)), []);

        // 4. The button, from its box on the same page.
        const box =
          /<input type="checkbox" name="(add:[^"]+)" value="yes"> [^<]*? — Book the new times \(/u.exec(
            (await who.visit(CUSTOMIZE)).html,
          )?.[1];
        assert.ok(box, 'no box for “Book the new times”');
        await publish({
          kind: 'addPopupActionRevision',
          addButtons: 'yes',
          [box]: 'yes',
        });

        // 5. What goes out is held with who goes along; its work takes longer.
        const handle = await sessionFor(f, who.owner);
        const { create, invoke } = await staffStockCommands(f, handle);
        const { entry, queryGateway } = await staffDocumentGateway(f, handle);
        const make = (type: string, values: Row, links = {}) =>
          create(type, values as Record<string, string>, links);
        const revisionOf = async (type: string, recordId: string) =>
          (
            await entry.run({}, (view) =>
              queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${N}query.${type}_get`,
                arguments: {
                  recordId,
                  [`${N}parameter.${type}_get_legal_entity_scope`]: company,
                },
              }),
            )
          ).records[0]!.revision;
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
          [f.realm.tenantId, f.realm.environmentId, company],
        );
        const { id, version, zone, day } = calendars[0]!;
        const at = (clock: string) => {
          const found = resolveTypedEntry(`${day}T${clock}`, zone);
          assert.equal(found.status, 'resolved');
          return (found as { instant: string }).instant;
        };
        const quax = await make(THING, {
          name: 'Q',
          carries: '10',
          empty: '1',
          pulls: '1000',
          whole: '1000',
        });
        const norp = await make(WHO, { name: 'Ann' });
        const flim = await make(
          TRIP,
          {
            name: 'North',
            leaves: moment(`${day}T07:00`),
            home_by: moment(`${day}T09:30`),
            base: pinned(0),
          },
          { quax },
        );
        const plonk = await make('custom_plonks', {
          name: 'Plonk',
          own_weight: '1',
        });
        const zorb = await make(
          STOP,
          {
            name: 'A',
            turn: '1',
            takes: '15',
            what: n.does('Wib'),
            up_front: true,
            where: pinned(100),
          },
          { goes_with: flim, thing: plonk },
        );
        const revision = await revisionOf(TRIP, flim);
        await invoke(SET.operationIds.hold!.split(':operation.')[1]!, {
          recordId: flim,
          expectedRevision: revision,
          arguments: {
            companyId: company,
            calendar: { id, version },
            members: [
              [QUAX, quax],
              [NORP, norp],
            ].map(([slot, resourceId]) => ({
              operationId: `${slot!.replace(':slot.', ':operation.')}_hold`,
              recordId: flim,
              expectedOwnerRevision: revision,
              resourceId,
              quantity: '1',
              interval: {
                kind: 'time',
                start: `${day}T07:00`,
                end: `${day}T09:30`,
              },
              reviewed: { start: at('07:00'), end: at('09:30') },
            })),
          },
        } as unknown as ImmutableJsonValue);
        const hours = async () =>
          (
            await f.pool.query<{ hours: string }>(
              `SELECT to_char(lower(c.agreed_interval) AT TIME ZONE $2, 'HH24:MI') || '-' || to_char(upper(c.agreed_interval) AT TIME ZONE $2, 'HH24:MI') AS hours
                 FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key)
                WHERE o.record_id=$1 AND c.state IN ('hold','confirmed') ORDER BY 1`,
              [flim, zone],
            )
          ).rows.map((one) => one.hours);
        assert.deepEqual(await hours(), ['07:00-09:30', '07:00-09:30']);
        await invoke(`${STOP}_update`, {
          recordId: zorb,
          expectedRevision: await revisionOf(STOP, zorb),
          patch: { [n.stop('Takes')]: '45' },
        });

        // 6. Pressed by a person who reads it first: an hour there, 45 minutes
        // and an hour back. Who goes along is named by no link of the plan, so
        // that booking keeps its hours, and the person is told before the yes.
        const page = pageOf(TRIP, company, { record: flim });
        const button =
          /data-action-id="([^"]+)"[^>]*>Book the new times</u.exec(
            (await who.visit(page)).html,
          )?.[1];
        assert.ok(button, pageSays((await who.visit(page)).html));
        const { asked, done } = await pressOnPage(
          (sent) => who.visit(page, sent as Record<string, string>),
          button,
          {},
        );
        assert.match(
          pageSays(asked.html),
          /“Norp” is not named by the plan and stays booked/u,
        );
        assert.deepEqual(
          await hours(),
          ['07:00-09:30', '07:00-09:45'],
          pageSays(done.html),
        );
      },
      { drafts: true, customize: {}, sticky: () => true, initial: initial() },
    );
  },
);

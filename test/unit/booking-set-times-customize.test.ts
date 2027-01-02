/**
 * ROUTES-3B: a company says that all it books together can be moved together,
 * and which link names what a role books; changes it, and takes it off, by the
 * form and through the assistant. The record types are made up.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import {
  BOOKING_SET_TIMES_OPERATION_READER,
  hasBookingSetTimes,
} from '../../packages/canonical-model/src/booking.js';
import {
  BookingOperationBinding,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  bookingSet,
  placePlanKind,
} from '../../packages/customization/src/change-kinds/index.js';
import {
  bindPlacePlans,
  planRests,
} from '../../packages/canonical-model/src/place-plan.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  MADE_UP,
  names,
  placed,
  placePlan,
  placeTypes,
} from '../helpers/place-plan-fixture.js';
import {
  bookedSet,
  changeTimes,
  DRELL,
  followLink,
  link,
  NORP,
  QUAX,
  SET,
  setAct,
  setNow,
} from '../helpers/place-plan-bookings.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const plain = placed(base, [...placeTypes(MADE_UP), ...bookedSet]);
const roots = (design: Json) =>
  (design.operations as Json[]).filter(
    (op) =>
      (op.booking as Json | undefined)?.setId === SET.setId &&
      op.lifecycle !== 'retired',
  );
const booking = (op: Json) => op.booking as Json;
const verbs = (design: Json) =>
  roots(design).map((op) => booking(op).operation);
const text = (from: Json, to: Json) =>
  customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(from) as never,
    to: normalizeApplicationPackage(to) as never,
    storage: [],
  }).text;
const says = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return (error as Error).message;
  }
  return 'no refusal';
};

test('its times can be changed: a fourth act with a right of its own', () => {
  assert.deepEqual(verbs(plain), ['hold', 'confirm', 'cancel']);
  assert.equal(hasBookingSetTimes(plain), false);
  const timed = placed(plain, [changeTimes(true)]);
  assert.deepEqual(verbs(timed), [
    'hold',
    'confirm',
    'cancel',
    'changeInterval',
  ]);
  assert.equal(hasBookingSetTimes(timed), true);
  assert.ok(BOOKING_SET_TIMES_OPERATION_READER > 0);
  const act = roots(timed).at(-1)!;
  assert.equal(act.label, 'Change times of Whole flim');
  assert.equal(act.confirmation, 'humanRequired');
  assert.equal(BookingOperationBinding.safeParse(act.booking).success, true);
  // Each member is moved by the act and the right it has today.
  assert.deepEqual(
    (booking(act).memberOperations as string[]).map((id) =>
      id.split('_').slice(-2).join('_'),
    ),
    ['change_interval', 'change_interval', 'change_interval'],
  );
  const right = (timed.permissions as Json[]).find(
    ({ permissionId }) => permissionId === SET.permissions.changeInterval,
  )!;
  assert.equal(right.byNameOnly, true);
  const words = text(plain, timed);
  assert.match(
    words,
    /The times of all that “Whole flim” books can be changed together/u,
  );
  assert.match(
    words,
    /New permission: Change times of Whole flim\. It is given by name only/u,
  );
  // Taken off: the act is gone, the rest is as before, and it comes back.
  const off = placed(timed, [changeTimes(false)]);
  assert.deepEqual(verbs(off), ['hold', 'confirm', 'cancel']);
  assert.match(text(timed, off), /can no longer be changed/u);
  assert.deepEqual(verbs(placed(off, [changeTimes(true)])), verbs(timed));
  assert.match(
    says(() => changeTimes(true)(timed)),
    /this changes nothing/u,
  );
});

test('a role books what a link names, and may be left out while it is empty', () => {
  const linked = placed(plain, [
    changeTimes(true),
    followLink(DRELL, link('Drell'), true),
    followLink(QUAX, link('Quax')),
  ]);
  const links = [
    { slotId: QUAX, relationId: link('Quax'), mayBeEmpty: false },
    { slotId: DRELL, relationId: link('Drell'), mayBeEmpty: true },
  ];
  // Said on every act, and what was said before stays.
  assert.equal(roots(linked).length, 4);
  for (const op of roots(linked)) assert.deepEqual(booking(op).links, links);
  assert.deepEqual(setNow(linked).links, links);
  assert.equal(setNow(linked).times, true);
  const words = text(plain, linked);
  assert.match(
    words,
    /When all are booked together, Drell is what “Drell” of the Flims names\. While that is empty it is left out\. The role’s own Hold can still book another one\./u,
  );
  assert.match(
    words,
    /Quax is what “Quax” of the Flims names\. While that is empty they cannot be held together\./u,
  );
  const byHand = placed(linked, [
    followLink(DRELL, null),
    followLink(QUAX, null),
  ]);
  assert.equal(setNow(byHand).links, undefined);
  assert.match(text(linked, byHand), /Drell is chosen by hand again\./u);
});

test('what does not fit is refused in words', () => {
  const at = (act: (design: Json) => unknown) => says(() => act(plain));
  assert.match(
    at(followLink(NORP, link('Quax'))),
    /Choose a role of “Whole flim” and a link/u,
  );
  assert.match(
    at(followLink(QUAX, null)),
    /That is how “Quax” of “Whole flim” is booked today/u,
  );
  // A member made by hand meets the same.
  const patch = followLink(QUAX, link('Quax'))(plain) as Json;
  const choices = {
    ...(patch.choices as Json),
    links: [{ slotId: NORP, relationId: link('Quax'), mayBeEmpty: true }],
  };
  const forged = {
    ...patch,
    choices,
    setRevision: customization.bookingSetRevision(
      SET.setId,
      patch.predecessor as string,
      choices as never,
    ),
  };
  const answer = customization.applyCustomizationPatches(plain, [
    forged,
  ] as never);
  assert.equal(answer.status, 'refused');
  assert.match(
    JSON.stringify(answer),
    /Choose a role of “Whole flim” and a link/u,
  );
});

test('the form and the assistant propose the same member', () => {
  const targets = customization.customizationTargets(plain as never);
  const offer = targets.bookingSets!.find(({ sets }) =>
    sets.some(({ setId }) => setId === SET.setId),
  )!;
  const listed = customization.bookingSetSays(offer);
  // One for the times; two for each link of a role to what it books.
  assert.equal(listed.length, 1 + 2 * 2 * 2);
  const byForm = (label: RegExp) => {
    const choice = listed.find((one) => label.test(one.label))!;
    assert.ok(choice, JSON.stringify(listed));
    return customization.changeKindMembers(
      bookingSet,
      customization.changeKindFormInput(bookingSet, offer, {
        say: choice.value,
      }),
      targets,
    );
  };
  const byAssistant = (act: Json) =>
    customization.changeKindMembers(
      bookingSet,
      { kind: 'declareBookingSet', bookingSet: act },
      targets,
      () => plain,
    );
  const setId = SET.setId;
  assert.deepEqual(
    byForm(/times of all it books/u),
    byAssistant({ action: 'changeTimes', setId, allowed: true }),
  );
  assert.deepEqual(
    byForm(/Drell is what “Drell” names, and is left out/u),
    byAssistant({
      action: 'followLink',
      setId,
      slotId: DRELL,
      relationId: link('Drell'),
      mayBeEmpty: true,
    }),
  );
  assert.deepEqual(byForm(/times of all it books/u), [
    changeTimes(true)(plain),
  ]);
});

// BOOKING-SET-FORM-1: one press makes the set, and the calendar it chooses on.
test('a new set is made by its form, with the calendar that shows it', () => {
  const untilRoles = bookedSet.slice(0, 6);
  const roles = placed(base, [...placeTypes(MADE_UP), ...untilRoles]);
  const made = (design: Json, form: Record<string, string>) => {
    const targets = customization.customizationTargets(design as never);
    const at = targets.bookingSets!.findIndex(({ roles: has }) =>
      has.some(({ slotId }) => slotId === QUAX),
    );
    const html = renderChangeKindForm(bookingSet, targets as never, at);
    const offer = targets.bookingSets![at];
    return {
      html,
      members: () =>
        customization.changeKindMembers(
          bookingSet,
          customization.changeKindFormInput(bookingSet, offer, {
            say: 'new',
            ...form,
          }),
          targets,
          () => design,
        ) as Json[],
    };
  };
  const two = { setName: 'Whole', 'roles:1': NORP, 'roles:2': QUAX };
  const first = made(roles, two);
  // As many places as there are roles, and no more.
  assert.match(first.html, /name="roles:3"/u);
  assert.doesNotMatch(first.html, /name="roles:4"/u);
  const members = first.members();
  assert.deepEqual(
    members.map(({ kind }) => kind),
    ['addCalendarResourceRowsRevision', 'declareBookingSet'],
  );
  // The set is the one that the assistant proposes, its roles in their order.
  const declare = {
    action: 'declare',
    ownerEntityId: names(MADE_UP).tripType,
    setKey: 'whole',
    setLabel: 'Whole',
    slotIds: [NORP, QUAX],
  };
  assert.deepEqual(members[1], setAct(declare)(roles));
  const live = placed(roles, members);
  assert.deepEqual(verbs(live), ['hold', 'confirm', 'cancel']);
  assert.deepEqual(booking(roots(live)[0]!).slots, [NORP, QUAX]);
  // Where a calendar shows all of them already no other one is made.
  const more = made(live, { ...two, setName: 'Both' });
  assert.deepEqual(
    more.members().map(({ kind }) => kind),
    ['declareBookingSet'],
  );
  assert.equal(
    made(live, { ...two, setName: 'All', 'roles:3': DRELL }).members().length,
    2,
  );
  // A name in letters that give no key of their own gets one all the same.
  const other = made(roles, { ...two, setName: 'الكل' }).members();
  assert.match(String(other[1]!.setId), /_set_[0-9a-f]{12}$/u);
  const both = placed(roles, other);
  placed(both, made(both, { ...two, setName: 'معا' }).members());
  placed(both, made(both, { ...two, setName: '2 at once' }).members());
  for (const [form, why] of [
    [{ ...two, setName: ' ' }, /Give the set a name/u],
    [{ setName: 'x', 'roles:1': NORP }, /two or more/u],
    [{ ...two, 'roles:2': 'northstar.app:slot.another' }, /listed roles/u],
    [{ ...two, 'roles:2': NORP }, /listed twice/u],
  ] as const)
    assert.match(says(made(roles, form).members), why);
  // Another act, written into the form by hand, never reaches the design.
  const setId = String(members[1]!.setId);
  for (const act of [
    declare,
    { ...declare, ownerEntityId: 'northstar.app:entity.location' },
    { action: 'retire', setId },
    { action: 'addRoles', setId, slotIds: [DRELL] },
  ])
    assert.match(
      says(made(live, { say: JSON.stringify(act) }).members),
      /Choose one of the listed changes/u,
    );
  const again = customization.applyCustomizationPatches(
    live as never,
    made(live, two).members() as never,
  );
  assert.match(JSON.stringify(again), /choose a new name/u);
});

test('a role joins later and what was said stays; retired, only Cancel is left', () => {
  const said = placed(plain, [
    changeTimes(true),
    followLink(QUAX, link('Quax')),
  ]);
  const retired = placed(said, [
    (design: Json) =>
      customization.draftBookingSet(design, {
        kind: 'declareBookingSet',
        bookingSet: { action: 'retire', setId: SET.setId },
      }),
  ]);
  assert.deepEqual(verbs(retired), ['cancel']);
  assert.deepEqual(
    customization.bookingSetSays(
      customization
        .bookingSetTargets(retired as never)
        .find(({ sets }) => sets.some(({ setId }) => setId === SET.setId))!,
    ),
    [],
  );
});

test('a plan says which link goes with which role, by form and assistant alike', () => {
  const books = [`${link('Drell')} ${DRELL}`, `${link('Quax')} ${QUAX}`];
  const wanted = placePlan(MADE_UP, { books }) as Json;
  const planned = placed(plain, [wanted]);
  const [plan] = bindPlacePlans(planned);
  assert.deepEqual(
    plan!.books!.map(({ slotId, label }) => [slotId, label]),
    [
      [DRELL, 'Drell'],
      [QUAX, 'Quax'],
    ],
  );
  // Until when it is booked is told to who may read its bookings.
  assert.deepEqual(planRests(plan!).readQueryIds, [plan!.bookingsQueryId]);
  assert.match(
    text(plain, planned),
    /What is booked is compared with it: “Drell”, “Quax” of the Flims\..*It books nothing by itself\./u,
  );
  const targets = customization.customizationTargets(plain as never);
  const offer = targets.placePlanOffers!.find(
    ({ trip }) => trip === names(MADE_UP).tripLink,
  )!;
  // Each role with each link to what it books: two links, two roles.
  assert.equal(offer.books.length, 4);
  const form = Object.fromEntries(
    Object.entries(wanted).flatMap(([key, value]) =>
      typeof value === 'string' && !['kind', 'entity', 'trip'].includes(key)
        ? [[key, value]]
        : [],
    ),
  );
  assert.deepEqual(
    customization
      .changeKindMembers(
        placePlanKind,
        customization.changeKindFormInput(placePlanKind, offer, {
          ...form,
          [`leftOut:${names(MADE_UP).gone}`]: 'yes',
          ...Object.fromEntries(books.map((one) => [`books:${one}`, 'yes'])),
        }),
        targets,
      )
      .map((one) => ({
        ...(one as Json),
        books: [...((one as Json).books as string[])].sort(),
      })),
    [wanted],
  );
  // A role that books something else, and one that is named twice.
  for (const [bad, why] of [
    [[`${link('Quax')} ${NORP}`], /Choose a role of Flims and a link/u],
    [
      [`${link('Quax')} ${QUAX}`, `${link('Drell')} ${QUAX}`],
      /Name each role of Flims once/u,
    ],
  ] as const) {
    const answer = customization.applyCustomizationPatches(plain, [
      placePlan(MADE_UP, { books: bad }),
    ] as never);
    assert.match(JSON.stringify(answer), why);
  }
  // Said again without them: no longer compared.
  const off = placed(planned, [placePlan(MADE_UP)]);
  assert.equal(bindPlacePlans(off)[0]!.books, undefined);
});

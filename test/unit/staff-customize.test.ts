import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import {
  changeIsOpen,
  hiddenIds,
  namesUnavailable,
  openReviewKinds,
  questionsFor,
  refusedWithoutNames,
  speakingPlainly,
  staffAssistantSetting,
  staffCustomizeSetting,
  withoutHidden,
  workedWithoutNames,
} from '../../apps/api/src/staff-customize.js';
import {
  renderCustomizeScreen,
  SIGNED_IN_FORMS,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { STAFF_ACTS_OPENABLE } from '../../packages/postgres-provider/src/staff-review-kinds.js';

const actor = { principalId: 'a person' } as never;
const field = {
  kind: 'addField',
  entity: 'northstar.app:entity.location',
  field: { label: 'Dock', type: 'text' },
} as unknown as CustomizationPatch;

test('every setting is off when absent and an unknown value stops the start', () => {
  assert.equal(
    staffCustomizeSetting(undefined, true),
    false,
    'the page is on without the setting',
  );
  assert.equal(staffCustomizeSetting('off', true), false);
  assert.equal(staffCustomizeSetting('on', true), true);
  for (const value of ['', 'yes', 'ON', 'true'])
    assert.throws(() => staffCustomizeSetting(value, true), value);
  assert.throws(() => staffCustomizeSetting('on', false));
  const none = { model: false, changes: false };
  assert.deepEqual(staffAssistantSetting(undefined, true), none);
  assert.deepEqual(staffAssistantSetting('off', true), none);
  // `on` means what it meant before, whether or not the page is served.
  for (const page of [true, false])
    assert.deepEqual(staffAssistantSetting('on', page), {
      model: true,
      changes: false,
    });
  assert.deepEqual(staffAssistantSetting('changes', true), {
    model: true,
    changes: true,
  });
  assert.throws(() => staffAssistantSetting('changes', false));
  assert.throws(() => staffAssistantSetting('all', true));
});

test("the open kinds are today's, and a set is never open on this page", () => {
  const open = openReviewKinds();
  assert.deepEqual(open, {
    byPerson: ['addField', 'requireApproval'],
    byAssistant: ['requireApproval'],
    inSet: [],
  });
  const set = (...patches: unknown[]) =>
    ({ kind: 'changeSet', patches }) as unknown as CustomizationPatch;
  assert.equal(changeIsOpen(field, open, 'byPerson'), true);
  assert.equal(changeIsOpen(field, open, 'byAssistant'), false);
  assert.equal(changeIsOpen(set(field), open, 'byPerson'), false);
  const wider = { ...open, inSet: ['addField'] };
  assert.equal(changeIsOpen(set(field, field), wider, 'byPerson'), true);
  assert.equal(
    changeIsOpen(set(field, { kind: 'addRecordType' }), wider, 'byPerson'),
    false,
    'one closed member did not close the set',
  );
  assert.equal(
    changeIsOpen(
      { ...set(field), reuse: [] } as unknown as CustomizationPatch,
      wider,
      'byPerson',
    ),
    false,
  );
});

// OPEN-FOUR-1: two boxes ticked in one press are two buttons in one set.
test('ticked buttons of acts that were opened go in one set, and with nothing else in it', () => {
  const act = (action: string) => ({
    kind: 'addPopupActionRevision',
    target: { kind: 'engineAction', action },
  });
  const set = (...patches: unknown[]) =>
    ({ kind: 'changeSet', patches }) as unknown as CustomizationPatch;
  const open = openReviewKinds(new Set(['fitIn', 'addField']));
  const may = (...patches: unknown[]) =>
    changeIsOpen(set(...patches), open, 'byPerson');
  assert.equal(may(act('fitIn'), act('fitIn')), true);
  for (const other of [act('planDay'), act('addAiLimit'), field])
    assert.equal(may(act('fitIn'), other), false, JSON.stringify(other));
});

// BOOKING-SET-FORM-1: a new set of bookings comes with the calendar that shows it.
test('a new set of bookings goes with its calendar where both are open, and says no more', () => {
  const calendar = { kind: 'addCalendarResourceRowsRevision' };
  const booked = (choices: object = {}) => ({
    kind: 'declareBookingSet',
    choices,
  });
  const may = (words: string[], ...patches: unknown[]) =>
    changeIsOpen(
      { kind: 'changeSet', patches } as unknown as CustomizationPatch,
      openReviewKinds(new Set(words)),
      'byPerson',
    );
  const both = [calendar.kind, 'declareBookingSet', 'bookNewTimes'];
  assert.equal(may(both, calendar, booked()), true);
  for (const word of both.slice(0, 2))
    assert.equal(
      may(
        both.filter((one) => one !== word),
        calendar,
        booked(),
      ),
      false,
      `open without ${word}`,
    );
  // That its times change is said alone, and nothing else goes along.
  assert.equal(may(both, calendar, booked({ times: true })), false);
  assert.equal(may([...both, 'addField'], calendar, booked(), field), false);
});

// PART-OPEN-1: "Keep these buttons" adds every part a page has, in one set.
test('a set of parts of engines is open once that kind is, and with nothing else in it', () => {
  const part = (more: object = {}) => ({
    kind: 'declareEnginePart',
    part: 'northstar.ledger:part.bank',
    page: 'northstar.app:surface.seen',
    show: true,
    ...more,
  });
  const set = (...patches: unknown[]) =>
    ({ kind: 'changeSet', patches }) as unknown as CustomizationPatch;
  const opened = openReviewKinds(new Set(['declareEnginePart', 'addField']));
  assert.deepEqual(opened.inSet, ['declareEnginePart']);
  assert.equal(changeIsOpen(set(part(), part()), opened, 'byPerson'), true);
  assert.equal(changeIsOpen(set(part(), field), opened, 'byPerson'), false);
  assert.equal(
    changeIsOpen(set(part(), part()), openReviewKinds(), 'byPerson'),
    false,
  );
  // What comes with a part is no secret; what the person named, and what a part
  // takes off, is asked as ever.
  const known = {
    entities: new Set<string>(),
    hidden: new Set(['northstar.app:surface.secret']),
  };
  const writes = (things: string[]) => ({
    writes: { buttons: [], lists: [], things },
  });
  const secret = ['northstar.app:surface.secret'];
  for (const [change, unavailable] of [
    [part(writes(secret)), false],
    [part({ ...writes([]), page: secret[0] }), true],
    [part({ ...writes(secret), show: false }), true],
  ] as const) {
    assert.equal(
      namesUnavailable(change as unknown as CustomizationPatch, known),
      unavailable,
    );
    assert.equal(namesUnavailable(set(change, part()), known), unavailable);
  }
  // What a set says of itself is asked too.
  assert.equal(
    namesUnavailable(
      { ...set(part()), reuseReport: [{ entity: secret[0] }] } as never,
      known,
    ),
    true,
  );
});

test('what the installer opened is added, and an automation stays closed', () => {
  const open = openReviewKinds(new Set(['addPopupActionRevision', 'addField']));
  assert.deepEqual(open, {
    byPerson: ['addField', 'requireApproval', 'addPopupActionRevision'],
    byAssistant: ['requireApproval', 'addPopupActionRevision', 'addField'],
    inSet: [],
  });
  const button = (kind: string) =>
    changeIsOpen(
      {
        kind: 'addPopupActionRevision',
        target: { kind },
      } as unknown as CustomizationPatch,
      open,
      'byPerson',
    );
  assert.equal(button('operation'), true);
  assert.equal(button('workflowStart'), false);
});

test('no migration, starter or release switches the page or a kind on', () => {
  const found = spawnSync(
    'git',
    [
      'grep',
      '-lE',
      'STAFF_ERP_CUSTOMIZE|STAFF_ERP_ASSISTANT|openReviewKinds',
      '--',
      'db',
      'packages',
      'scripts',
      'apps/web/release',
      'apps/web/scripts',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(found.stderr, '');
  assert.equal(found.stdout, '', 'something installed switches the page on');
});

test('a type that may not be read answers like one that is not there', () => {
  const known = {
    entities: new Set(['a:entity.open', 'a:entity.shut']),
    hidden: new Set(['a:entity.shut', 'a:field.shut']),
  };
  const asks = (change: object) =>
    namesUnavailable(change as CustomizationPatch, known);
  assert.equal(asks({ kind: 'addField', entity: 'a:entity.open' }), false);
  for (const entity of ['a:entity.shut', 'a:entity.none'])
    assert.equal(asks({ kind: 'addField', entity }), true, entity);
  assert.equal(
    asks({
      kind: 'addField',
      entity: 'a:entity.open',
      pickFrom: 'a:entity.shut',
    }),
    true,
  );
  assert.equal(
    asks({ kind: 'requireApproval', argumentFields: ['a:field.shut'] }),
    true,
  );
  const set = (entity: string) =>
    asks({ kind: 'changeSet', patches: [{ kind: 'addField', entity }] });
  assert.equal(set('a:entity.shut'), true);
  assert.equal(set('a:entity.added_by_the_set'), false);
});

test('a refusal in words never names a record type the person may not read', () => {
  const read = {
    hidden: new Set(['a:entity.pay']),
    hiddenLabels: ['Pay (net)'],
  };
  const answer = (message: string, more: object = {}) =>
    refusedWithoutNames({ status: 'rejected', message, ...more }, read);
  const general = {
    status: 'refused',
    code: 'CUSTOMIZE_CHANGE_DOES_NOT_FIT',
    message:
      'This change does not fit the rest of the application. Nothing was saved. Ask the owner to make it.',
  };
  // The sentence of a step: it names the other record as well.
  assert.deepEqual(
    answer('“Agree” on Orders also presses “Settle” on Pay (net).'),
    general,
  );
  assert.deepEqual(
    answer('It does not fit.', { issues: ['a:entity.pay is used'] }),
    general,
  );
  for (const said of [
    '“Agree” on Orders needs an approval.',
    'Repay (network) is not Pay.',
    'a:entity.pay_day is used',
  ])
    assert.deepEqual(answer(said), { status: 'rejected', message: said });
});

// BOOKING-SET-FORM-1: a form may be worked out of the whole design.
test('a booking of a type nobody here may read is hidden with its sets, and no error names it', () => {
  const books = (
    slotId: string,
    ownerEntity: string,
    resourceEntity: string,
  ) => ({
    booking: { slotId, ownerEntity, resourceEntity },
  });
  const set = (setId: string, ownerEntity: string, ...slots: string[]) => ({
    booking: { setId, ownerEntity, slots },
  });
  const ids = hiddenIds(
    {
      operations: [
        set('a:set.both', 'a:entity.job', 'a:slot.seen', 'a:slot.shut'),
        set('a:set.plain', 'a:entity.job', 'a:slot.seen', 'a:slot.seen_too'),
        set('a:set.of_it', 'a:entity.shut', 'a:slot.own'),
        books('a:slot.seen', 'a:entity.job', 'a:entity.van'),
        books('a:slot.seen_too', 'a:entity.job', 'a:entity.van'),
        books('a:slot.shut', 'a:entity.job', 'a:entity.shut'),
        books('a:slot.own', 'a:entity.shut', 'a:entity.van'),
      ],
    } as never,
    new Set(['a:entity.shut']),
  );
  assert.deepEqual([...ids].sort(), [
    'a:entity.shut',
    'a:set.both',
    'a:set.of_it',
    'a:slot.own',
    'a:slot.shut',
  ]);
  const read = { hidden: ids, hiddenLabels: ['Oven'] };
  const thrown = (message: string) => () =>
    workedWithoutNames(() => {
      throw new Error(message);
    }, read);
  for (const told of ['It belongs to Oven.', 'No such one (a:slot.shut)'])
    assert.throws(thrown(told), /^Error: This change does not fit the rest/u);
  assert.throws(thrown('Give the set a name.'), /Give the set a name/u);
  assert.equal(
    workedWithoutNames(() => 7, read),
    7,
  );
});

test('nobody is asked about a record type that they may not read', () => {
  const read = {
    hidden: new Set(['northstar.app:entity.custom_oven']),
    hiddenLabels: ['Oven'],
  };
  const about = (title: string) => ({ asks: [{ title }] });
  const seen = about('Adds the field “Crate count” (Item)');
  assert.equal(questionsFor(seen, read), seen);
  assert.equal(questionsFor(null, read), null);
  const kept = questionsFor(about('Adds the field “Heat” (Oven)'), read);
  assert.ok(kept && 'withheld' in kept, 'the question names it all the same');
  assert.doesNotMatch(kept.withheld, /Oven|Heat/u);
});

test('only a refusal written for the person reaches the page', async () => {
  const failing = (error: Error) =>
    speakingPlainly({ review: { send: () => Promise.reject(error) } }, () =>
      Promise.resolve('plain words'),
    ).review.send();
  await assert.rejects(failing(new Error('relation "x" does not exist')), {
    message: 'plain words',
  });
  await assert.rejects(
    failing(Object.assign(new Error('said'), { code: 'CUSTOMIZE_X' })),
    { message: 'said' },
  );
});

test('an unreadable record type is dropped wherever it is named', () => {
  assert.deepEqual(
    withoutHidden(
      {
        lists: [
          { surfaceId: 's1', columns: [{ fieldId: 'f1' }, { fieldId: 'x' }] },
          { surfaceId: 'x' },
        ],
        types: [{ entityId: 'e1', parent: { entityId: 'x' } }],
        ids: ['x', 'y'],
      },
      new Set(['x']),
    ),
    {
      lists: [{ surfaceId: 's1', columns: [{ fieldId: 'f1' }] }],
      types: [],
      ids: ['y'],
    },
  );
});

/** A service that records who each draft names. */
function recording(targets: object, seen: unknown[]): CustomizeScreenService {
  return {
    draft: (_input, _channel, _signal, who) => {
      seen.push(who);
      return Promise.resolve({
        status: 'refused',
        message: 'recorded',
      });
    },
    status: () => Promise.reject(new Error('not read')),
    targets: () =>
      Promise.resolve({
        choiceFields: [],
        lists: [],
        recordTypes: [],
        ...targets,
      } as never),
  };
}

test('every draft of the page names the person who made it', async () => {
  const seen: unknown[] = [];
  const service = recording(
    {
      timeEntries: [
        {
          entityId: 'northstar.app:entity.custom_job',
          label: 'Job',
          change: { kind: 'addTimeEntries' },
        },
      ],
      guardMoves: [
        {
          entityId: 'e',
          label: 'Job',
          booked: true,
          linkedLifecycles: [],
          moves: [{ operationId: 'o', label: 'Start', to: 's' }],
        },
      ],
    },
    seen,
  );
  for (const form of [
    { kind: 'setTimeClockRules', flagOpenAfterHours: '12' },
    { kind: 'addTimeEntries', entityId: 'northstar.app:entity.custom_job' },
    { kind: 'guardMove', entityId: 'e', operationId: 'o', notBooked: '1' },
    { kind: 'addField', entity: 'e', field_1_label: 'Dock' },
  ])
    await renderCustomizeScreen(
      service,
      '/?customize',
      { action: 'draft', ...form },
      '',
      actor,
    );
  assert.equal(seen.length, 4, 'a form was not drafted');
  for (const who of seen)
    assert.equal(who, actor, 'a draft was saved without its person');
  // The rest by their text: each call passes the page's own person last.
  const source = await readFile('apps/web/src/customize-screen.ts', 'utf8');
  const calls = source.split('service.draft(').slice(1);
  assert.ok(calls.length >= 40);
  for (const call of calls) {
    let depth = 1;
    let end = 0;
    for (; depth; end += 1)
      depth += '([{'.includes(call[end]!)
        ? 1
        : ')]}'.includes(call[end]!)
          ? -1
          : 0;
    assert.match(
      call.slice(0, end - 1),
      /undefined,\s*actor,?\s*$/u,
      'a draft call names no person',
    );
  }
});

test('each form offered to a signed-in person drafts the kind it stands for', () => {
  const targets = {
    recordTypes: [
      { entityId: 'e', label: 'Location', tenantAuthored: false },
      { entityId: 'x:entity.custom_z', label: 'Zorb', tenantAuthored: true },
    ],
    lists: [
      {
        surfaceId: 's',
        label: 'Locations',
        columns: [],
        savedView: { columns: [], filters: [] },
      },
    ],
    metricLists: [{ surfaceId: 's', label: 'L', views: [], measures: [] }],
    reports: [{ source: { listSurfaceId: 's' }, label: 'L' }],
    choiceFields: [],
    enginePartOffers: [
      {
        part: 'x.y:part.z',
        page: 's',
        show: true,
        label: 'Books on “Company” (add it)',
        about: 'It keeps books.',
        make: [],
      },
    ],
    menuOffers: [{ entries: [] }],
    linkLaterOffers: [
      { entityId: 'e', label: 'Walk', links: [], stages: [], roles: [] },
    ],
    changeHistoryOffers: [{ entityId: 'e', label: 'Walk', shown: false }],
    recordTreeOffers: [
      { tree: null, name: '', stands: 'yes', links: [], now: [] },
    ],
    placePlanOffers: [
      { entityId: 'e', label: 'Zorb', trip: 't', tripLabel: 'Goes', now: null },
    ],
    bookingSets: [
      {
        entityId: 'e',
        ownerLabel: 'Flim',
        roles: [],
        sets: [
          {
            setId: 's',
            label: 'Whole',
            slotIds: [],
            lifecycle: 'active',
            revision: 'r',
          },
        ],
      },
    ],
    bookableResources: [{ entityId: 'e', label: 'Van' }],
    bookingOwners: [{ entityId: 'o', label: 'Flim', recordPage: true }],
    linkTargets: [{ entityId: 'e', label: 'Van' }],
    otherNamesOffers: [{ label: 'Words', names: 'on', from: [] }],
  } as never;
  const editors: Readonly<Record<string, string>> = {
    addMetricCard: 'metric',
    addReportRevision: 'report',
    arrangeLayout: 'arrange',
    saveListView: 'saveView',
  };
  const LISTED = [
    'declareMenu',
    'declareOtherNames',
    'declareLinkLater',
    'declareChangeHistory',
    'declareRecordTree',
    'declarePlacePlan',
    'declareBookingSet',
  ];
  for (const [kind, draw] of Object.entries(SIGNED_IN_FORMS)) {
    const html = draw(targets);
    const kinds = [...html.matchAll(/name="kind" value="([^"]+)"/gu)].map(
      (match) => match[1],
    );
    if (editors[kind]) {
      assert.deepEqual(kinds, []);
      assert.match(
        html,
        new RegExp(`<select[^>]* name="${editors[kind]}"`, 'u'),
      );
      // CALENDAR-SET-1: named by its act; what it drafts is a button.
    } else if ((STAFF_ACTS_OPENABLE as readonly string[]).includes(kind))
      assert.equal(html, '');
    else if (kind === 'declareEnginePart') {
      // PART-OPEN-1: the way to its form; and, where a page has its buttons as
      // Tasks, the one press a new version waits for.
      assert.match(html, /name="changeKind" value="declareEnginePart"/u);
      assert.match(html, /Books on “Company” \(add it\)/u);
      assert.doesNotMatch(html, /data-keep-buttons/u);
      const { enginePartOffers } = targets as {
        enginePartOffers: readonly object[];
      };
      const kept = draw({
        ...(targets as object),
        enginePartOffers: [{ ...enginePartOffers[0], keeps: true }],
      } as never);
      assert.match(kept, /data-keep-buttons.*Keep these buttons/su);
      // ARRANGE-MENU-1 and OPEN-MORE-1: the way to its form.
    } else if (LISTED.includes(kind)) {
      assert.deepEqual(kinds, []);
      assert.match(html, new RegExp(`name="changeKind" value="${kind}"`, 'u'));
    } else assert.deepEqual(kinds, [kind]);
  }
});

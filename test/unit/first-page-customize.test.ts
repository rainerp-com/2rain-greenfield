/**
 * FIRST-PAGE-1: the first page of a role, and the day a stage must be done by,
 * as the form, the assistant, the approver and the compiler see them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FIRST_PAGE_SURFACE_READER,
  STEP_DEADLINE_SURFACE_READER,
  firstPageChoices,
  firstPageProblem,
  normalizeApplicationPackage,
  stepDeadlineProblem,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  firstPageKind,
  stepDeadlineKind,
} from '../../packages/customization/src/change-kinds/index.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import {
  CLOSED,
  OFFICE,
  OPEN,
  PART,
  PROMISED,
  ROUND,
  TRADES,
  TWO_DAYS,
  byPromise,
  deadline,
  lateList,
  officePage,
  officePageWithReport,
  officeRole,
  page,
  pageManifest,
  reportPart,
  roundsInTwo,
  roundsReport,
  surface,
  technicianPage,
} from '../helpers/first-page-fixture.js';
import {
  JOB,
  TECHNICIAN,
  entity,
  field,
  hide,
  ownJobs,
  shop,
} from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const BASE = [...TRADES, officeRole];
const made = (...changes: readonly unknown[]) => {
  const { authored, said } = shop(...BASE, ...changes);
  assert.equal(said, null);
  return authored as Json;
};
const refused = (...changes: readonly unknown[]) => {
  const { said } = shop(...BASE, ...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );

test('both choices stand beside the design and leave the same bytes when taken off', () => {
  const plain = made();
  const chosen = made(
    byPromise,
    roundsInTwo,
    page(TECHNICIAN, PART.jobs),
    page(OFFICE, PART.newRound),
  );
  const { firstPages, stepDeadlines, ...rest } = chosen;
  assert.equal((firstPages as Json[]).length, 2);
  assert.equal((stepDeadlines as Json[]).length, 2);
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  const off = made(
    byPromise,
    page(TECHNICIAN, PART.jobs),
    page(TECHNICIAN),
    deadline(JOB, 'open', { remove: 'yes' }),
  );
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('a page offers a role only what it has the right to', () => {
  const offers = targetsOf(
    made(byPromise, lateList, technicianPage),
  ).firstPageOffers!;
  const of = (roleKey: string) =>
    offers.find((one) => one.roleKey === roleKey)!;
  const technician = of(TECHNICIAN).parts.map(({ value }) => value);
  assert.ok(technician.includes(PART.jobs));
  assert.ok(technician.includes(PART.late));
  assert.ok(!technician.some((value) => value.includes(`${ROUND}_`)));
  assert.deepEqual(of(TECHNICIAN).now, technicianPage.parts);
  assert.ok(
    of(OFFICE)
      .parts.map(({ value }) => value)
      .includes(PART.newRound),
  );
  // The owner's own role has one as well.
  assert.ok(of('admin').parts.length > of(OFFICE).parts.length);
  assert.ok(
    !targetsOf(made()).firstPageOffers!.some(({ parts }) =>
      parts.some(({ value }) => value === PART.late),
    ),
    'Late is offered although nothing can be late',
  );
});

test('a list its first view narrows is offered by its views alone', () => {
  const offered = firstPageChoices(made()).map(({ label }) => label);
  const plain = (list: string) => [
    offered.includes(`Number of records: ${list}`),
    offered.includes(`List: ${list}`),
  ];
  // Counter sales reads every sales order, and is one only through its view.
  for (const list of ['Counter sales', 'Expected receipts', 'Buying worklist'])
    assert.deepEqual(plain(list), [false, false], list);
  for (const view of [
    'Counter sales, All',
    'Expected receipts, To receive',
    'Buying worklist, To buy',
    'Sales orders',
    'Jobs',
  ])
    assert.deepEqual(plain(view), [true, true], view);
});

test('a report stands on a page of whoever may open its list', () => {
  const design = made(roundsReport, byPromise, lateList, officePageWithReport);
  const offers = targetsOf(design).firstPageOffers!;
  const report = reportPart(design);
  const has = (roleKey: string) =>
    offers
      .find((one) => one.roleKey === roleKey)!
      .parts.some(({ value }) => value === report);
  assert.ok(has(OFFICE));
  assert.ok(!has(TECHNICIAN));
});

test('what cannot be said is refused in words', () => {
  assert.match(refused(page(TECHNICIAN, PART.late)), /Choose a listed part/u);
  assert.match(refused(page('nobody', PART.jobs)), /Choose a listed role/u);
  assert.match(
    refused(page(TECHNICIAN, `card ${surface('custom_none_list')}`)),
    /Choose a listed part/u,
  );
  assert.match(
    refused(page(TECHNICIAN, PART.jobs, PART.jobs)),
    /Choose each part once/u,
  );
  assert.match(refused(page(TECHNICIAN)), /has no first page to take off/u);
  assert.match(
    refused(page(TECHNICIAN, PART.jobs), page(TECHNICIAN, PART.jobs)),
    /is exactly this already/u,
  );
  assert.match(refused(deadline(JOB, 'open', {})), /one of the two/u);
  assert.match(
    refused(deadline(JOB, 'open', { dayField: PROMISED, days: '2' })),
    /one of the two/u,
  );
  assert.match(
    refused(
      deadline(JOB, 'open', { days: '2', closedFrom: field(`${CLOSED}_from`) }),
    ),
    /Tick the days you work/u,
  );
  assert.match(
    refused(deadline(JOB, 'open', { ...TWO_DAYS, days: '0' })),
    /1 working day or more/u,
  );
  assert.match(
    refused(deadline(JOB, 'open', { days: '367' })),
    /366 days at most/u,
  );
  assert.match(
    refused(
      deadline(JOB, 'open', {
        ...TWO_DAYS,
        closedTo: field(`${ROUND}_leaves`),
      }),
    ),
    /another date of the same type/u,
  );
  assert.match(refused(byPromise, byPromise), /exactly that day already/u);
  assert.match(
    refused(deadline(JOB, 'open', { remove: 'yes' })),
    /no day it must be done by to take off/u,
  );
});

test('any stage may have a day: none is held to be the last by its shape', () => {
  // No action leads on from Back, and nothing in the design marks it.
  const design = made(
    deadline(ROUND, 'back', { days: '2' }),
    deadline(ROUND, 'on_the_road', { days: '1' }),
  );
  assert.equal(stepDeadlineProblem(design), null);
  const { states } = targetsOf(design).stepDeadlineOffers!.find(
    ({ entityId }) => entityId === entity(ROUND),
  )!;
  assert.deepEqual(
    states.map(({ label }) => label),
    ['Loading', 'On the road', 'Back'],
  );
});

test('what a page or Late still needs cannot be taken away', () => {
  assert.match(
    refused(
      byPromise,
      lateList,
      technicianPage,
      deadline(JOB, 'open', { remove: 'yes' }),
    ),
    /The first page of “Technician” shows “Late” in a way that would no longer be there\. Take that part off the page first/u,
  );
  // And the compiler says the same of a design written by hand.
  const design = made(byPromise, lateList, technicianPage);
  const without = (section: string, key: string, id: string) => {
    const copy = structuredClone(design);
    for (const row of copy[section] as Json[])
      if (row[key] === id) row.lifecycle = 'retired';
    return copy;
  };
  assert.match(
    firstPageProblem(without('surfaces', 'surfaceId', surface(`${JOB}_list`)))
      ?.rule ?? '',
    /shows “Jobs” in a way that would no longer be there/u,
  );
  assert.match(
    stepDeadlineProblem(without('fields', 'fieldId', PROMISED))?.message ?? '',
    /Choose a date of Jobs/u,
  );
  assert.match(
    firstPageProblem({ ...design, staffRoles: [] })?.rule ?? '',
    /Nobody has the role/u,
  );
});

test('a date hidden from a role and own records may stand beside Late', () => {
  made(byPromise, hide(JOB, PROMISED));
  made(byPromise, lateList, technicianPage, ownJobs);
  made(ownJobs, byPromise, lateList, technicianPage);
});

test('both stay closed in the real sign-in', () => {
  for (const kind of ['declareFirstPage', 'declareStepDeadline']) {
    assert.ok(!STAFF_KINDS_OPENABLE.includes(kind), `${kind} can be opened`);
    assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes(kind), kind);
  }
});

test('the approver reads the rule, the page in its order, and that it gives no right', () => {
  const plain = made();
  const chosen = made(byPromise, roundsInTwo, lateList, officePage);
  const lines = firstPageSentences(plain, chosen);
  assert.ok(
    lines.some((line) =>
      line.includes(
        'Jobs is late when a stage is not done in time. Open: by “Promised”.',
      ),
    ),
    lines.join('\n'),
  );
  assert.ok(
    lines.some((line) =>
      line.includes(
        'Loading: 2 working days after it began (Monday, Tuesday, Wednesday, Thursday, Friday, not counting the days in Closed days).',
      ),
    ),
    lines.join('\n'),
  );
  assert.ok(
    lines.some((line) =>
      /Who has the role “Office” first meets this page, in this order: 1\. Button: new rounds; 2\. Number of records: Machines; 3\. List: Rounds; 4\. Number of records: Late, Late\..*gives nobody a right/u.test(
        line,
      ),
    ),
    lines.join('\n'),
  );
  assert.deepEqual(firstPageSentences(plain, plain), []);
  const back = firstPageSentences(chosen, plain);
  assert.ok(back.some((line) => /opens Today first again/u.test(line)));
  assert.ok(back.some((line) => /no longer late by this/u.test(line)));
});

test('only a release with the choice carries it and asks for the new reader', () => {
  const surfaceOf = (...changes: readonly unknown[]) =>
    pageManifest(...BASE, ...changes);
  const plain = surfaceOf();
  const chosen = surfaceOf(byPromise, page(TECHNICIAN, PART.jobs));
  for (const key of ['firstPages', 'firstPageRoles', 'stepDeadlines'])
    assert.ok(!(key in plain.payload), key);
  assert.ok(plain.floor < FIRST_PAGE_SURFACE_READER);
  assert.equal(chosen.floor, STEP_DEADLINE_SURFACE_READER);
  assert.equal(
    surfaceOf(page(TECHNICIAN, PART.jobs)).floor,
    FIRST_PAGE_SURFACE_READER,
  );
  assert.deepEqual(chosen.payload.firstPageRoles, { technician: 'Technician' });
  const [rule] = chosen.payload.stepDeadlines as Json[];
  assert.equal(rule!.stateId, OPEN);
  assert.equal(rule!.fieldLabel, 'Promised');
  // Everything else of the page manifest is the same to the byte.
  const { firstPages, firstPageRoles, stepDeadlines, ...rest } = chosen.payload;
  assert.ok(firstPages && firstPageRoles && stepDeadlines);
  assert.equal(JSON.stringify(rest), JSON.stringify(plain.payload));
});

for (const [kind, design, pick, form, member] of [
  [
    firstPageKind,
    () => made(byPromise, lateList),
    (offer: Json) => offer.roleKey === TECHNICIAN,
    // An empty place is left out and the order stays.
    {
      'parts:1': PART.late,
      'parts:3': PART.jobsList,
      'parts:2': '',
      'parts:12': PART.newJob,
    },
    page(TECHNICIAN, PART.late, PART.jobsList, PART.newJob),
  ],
  [
    stepDeadlineKind,
    () => made(),
    (offer: Json) => offer.entityId === entity(ROUND),
    {
      state: roundsInTwo.state,
      dayField: '',
      days: '2',
      ...Object.fromEntries(
        TWO_DAYS.weekdays.map((day) => [`weekdays:${day}`, 'yes']),
      ),
      closedFrom: TWO_DAYS.closedFrom,
      closedTo: TWO_DAYS.closedTo,
      remove: '',
    },
    roundsInTwo,
  ],
] as const)
  test(`${kind.kind}: the form and the assistant propose the same member`, async () => {
    const targets = targetsOf(design());
    const offer = customization
      .changeKindOffers(kind, targets)
      .find((one) => pick(one as Json));
    assert.ok(offer, 'the form offers it');
    const input = customization.changeKindFormInput(
      kind,
      offer,
      form as Record<string, string>,
    );
    assert.deepEqual(input, member);
    const [built] = customization.changeKindMembers(kind, input, targets);
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: [kind.kind] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let asked = 0;
    const result = await customization.draftPatchFromRequest(
      {
        modelId: 'scripted',
        next: () => {
          const answer = answers[asked++];
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
          });
        },
      },
      'What the workshop sees first, and what is late',
      targets,
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in result && result.status === 'parsed',
      JSON.stringify(result).slice(0, 400),
    );
    assert.deepEqual(result.patch, built);
  });

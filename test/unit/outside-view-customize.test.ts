/**
 * OUTSIDE-1: what of a record type somebody outside the company may be shown,
 * as the form, the assistant, the approver and the compiler see it. Every type
 * here is made up in the test; the code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  costPartsOf,
  costsAfter,
  formerCostsShown,
  leftOutNote,
  LINES_NOBODY_TELLS,
  newFormerCostProblem,
  NO_FORMER_COSTS,
  OTHERS_LINES_LEFT_OUT,
  OUTSIDE_VIEW_SURFACE_READER,
  normalizeApplicationPackage,
  TOTAL_COUNTS_ALL,
  outsideTypes,
  outsideViewProblem,
  outsideViewsOf,
} from '../../packages/canonical-model/src/index.js';
import { bindOutsideViews } from '../../packages/canonical-model/src/outside-binding.js';
import { outsideViewKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  outsideViewOffers,
  type OutsideViewOffer,
} from '../../packages/customization/src/change-kinds/declare-outside-view.js';
import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import * as customization from '../../packages/customization/src/index.js';
import { outsideNoteOf } from '../../packages/canonical-model/src/outside-door.js';
import {
  addressFieldMember,
  documentFieldMembers,
} from '../../packages/customization/src/field-member-draft.js';
import { outsideViewSentences } from '../../packages/customization/src/outside-view-words.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { pageManifest } from '../helpers/first-page-fixture.js';
import {
  clockedJobs,
  COST_LINES,
  madeCostDesign,
  SETUP,
} from '../helpers/made-cost-designs.js';
import {
  ESTIMATE,
  JOB,
  MACHINE,
  PRICE,
  SHOP,
  TASK,
  entity,
  field,
  hide,
  ownJobs,
  permission,
  relation,
  shop,
  shopOf,
  technicianRole,
} from '../helpers/role-reads-fixture.js';
import { withoutFreshIds } from '../helpers/without-fresh-ids.js';

import {
  AGREEMENT,
  CUSTOMER as AGREEMENT_CUSTOMER,
  HEADER_PLAN,
  LINE_PLAN,
  roleBindingAuthored,
} from '../helpers/role-binding-fixture.js';

type Json = Record<string, unknown>;
const ITEM = 'northstar.app:entity.item';
const NAME = field(`${MACHINE}_name`);
const SELL = field(`${MACHINE}_sell_price`);
const VALUE = field(`${JOB}_value`);
const CUSTOMER = relation(`${JOB}_technician`);
const SITE = field(`${MACHINE}_show_on_the_site`);
const onTheSite = {
  kind: 'addField',
  entity: entity(MACHINE),
  field: { label: 'Show on the site', type: 'yesNo' },
};
const machines = {
  kind: 'declareOutsideView',
  entity: entity(MACHINE),
  audience: 'everyone',
  title: 'What we rent',
  onlyWhen: SITE,
  fields: [NAME, SELL],
};
const stage = (authored: Json, label: string) =>
  outsideTypes(authored)
    .find((t) => t.entityId === entity(JOB))!
    .stages.find((s) => s.label === label)!.id;
const jobs = (authored: Json) => ({
  kind: 'declareOutsideView',
  entity: entity(JOB),
  audience: 'customer',
  title: 'Your jobs',
  ownBy: CUSTOMER,
  fields: [field(`${JOB}_name`), VALUE],
  stages: [stage(authored, 'Done')],
});
const made = (...changes: readonly unknown[]) => {
  const { authored, said } = shop(...changes);
  assert.equal(said, null);
  return authored as Json;
};
const refused = (...changes: readonly unknown[]) => {
  const { said } = shop(...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
const viewId = (design: Json, title: string) =>
  outsideViewsOf(design).find((one) => one.title === title)!.viewId;

test('it stands beside the design, and leaves the same bytes when taken off', () => {
  const plain = made(onTheSite);
  const chosen = made(onTheSite, machines, jobs);
  const { outsideViews, ...rest } = chosen;
  assert.equal((outsideViews as Json[]).length, 2);
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  const off = made(onTheSite, machines, (now: Json) => ({
    ...machines,
    view: viewId(now, 'What we rent'),
    title: undefined,
    onlyWhen: undefined,
    fields: [],
  }));
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('everyone never sees every record there is', () => {
  // A type without stages asks which ones; one with stages asks in which.
  const { onlyWhen: _, ...all } = machines;
  void _;
  assert.match(refused(onTheSite, all), /would show every “Machines”/u);
  assert.match(
    refused((now: Json) => ({ ...jobs(now), stages: [] })),
    /has stages/u,
  );
  // The catalogue of the platform has neither: it needs a field of its own.
  const name = outsideTypes(made()).find((t) => t.entityId === ITEM)!;
  assert.deepEqual(name.stages, []);
  assert.match(
    refused({
      kind: 'declareOutsideView',
      entity: ITEM,
      audience: 'everyone',
      fields: [name.fields[0]!.id],
    }),
    /would show every/u,
  );
});

test('what an item costs, and what tells it, is never offered', () => {
  const item = outsideTypes(made()).find((t) => t.entityId === ITEM)!;
  assert.ok(item.fields.length > 0);
  assert.deepEqual(
    item.fields.filter(({ id }) => id.includes('standard_cost')),
    [],
  );
  assert.match(
    refused({
      kind: 'declareOutsideView',
      entity: ITEM,
      audience: 'everyone',
      fields: ['northstar.app:field.item_standard_cost_cad'],
    }),
    /Choose a listed field/u,
  );
});

test('lines are no view of their own, and a customer needs the link', () => {
  assert.ok(!outsideTypes(made()).some((t) => t.entityId === entity(TASK)));
  assert.match(
    refused((now: Json) => ({ ...jobs(now), ownBy: undefined })),
    /Choose the link that says which customer/u,
  );
  assert.match(
    refused(onTheSite, (now: Json) => ({
      ...jobs(now),
      audience: 'everyone',
    })),
    /belongs to no customer/u,
  );
});

test('the customer is one kind of record in every view', () => {
  assert.match(
    refused(jobs, (now: Json) => ({
      ...jobs(now),
      title: 'Jobs of a machine',
      ownBy: relation(`${JOB}_machine`),
    })),
    /The customer who signs in is one kind of record/u,
  );
});

test('a type can be shown in two ways, and a name only once', () => {
  const two = made(onTheSite, machines, { ...machines, title: 'For sale' });
  assert.equal(outsideViewsOf(two).length, 2);
  assert.match(
    refused(onTheSite, machines, machines),
    /shows “Machines” already/u,
  );
  assert.match(
    refused(onTheSite, machines, (now: Json) => ({
      ...machines,
      view: viewId(now, 'What we rent'),
    })),
    /is exactly this already/u,
  );
  // Another name keeps the view: what points at it still finds it.
  const renamed = made(onTheSite, machines, (now: Json) => ({
    ...machines,
    view: viewId(now, 'What we rent'),
    title: 'Our fleet',
  }));
  assert.equal(
    viewId(renamed, 'Our fleet'),
    viewId(made(onTheSite, machines), 'What we rent'),
  );
});

test('what a role does not see may still be shown to a customer, and the reverse', () => {
  const withEstimate = (now: Json) => ({
    ...jobs(now),
    fields: [ESTIMATE],
  });
  made(withEstimate, hide(JOB, ESTIMATE));
  made(hide(JOB, ESTIMATE), withEstimate);
  made(jobs, ownJobs);
  made(ownJobs, jobs);
});

test('a design that lost what is shown does not compile, and says what to do', () => {
  const design = made(onTheSite, machines, jobs);
  assert.equal(outsideViewProblem(design), null);
  const without = (section: string, key: string, id: string) => {
    const copy = structuredClone(design);
    (copy[section] as Json[]).find((row) => row[key] === id)!.lifecycle =
      'retired';
    return outsideViewProblem(copy);
  };
  assert.equal(without('fields', 'fieldId', SELL)?.subject, SELL);
  assert.equal(without('fields', 'fieldId', SITE)?.subject, SITE);
  assert.equal(without('relations', 'relationId', CUSTOMER)?.subject, CUSTOMER);
  assert.equal(
    without('entities', 'entityId', entity(MACHINE))?.subject,
    entity(MACHINE),
  );
  const copy = structuredClone(design);
  const [first] = copy.outsideViews as { stateIds?: string[] }[];
  void first;
  for (const view of copy.outsideViews as { stateIds?: string[] }[])
    if (view.stateIds) view.stateIds = ['northstar.app:state.custom_gone'];
  assert.equal(
    outsideViewProblem(copy)?.subject,
    'northstar.app:state.custom_gone',
  );
});

test('the approver reads every field, who sees it, and that nothing opens', () => {
  const plain = made(onTheSite);
  const chosen = made(onTheSite, machines, jobs);
  const said = outsideViewSentences(plain, chosen).join('\n');
  assert.match(
    said,
    /“What we rent” may show Machines outside the company to everyone, also people nobody knows: Name, Sell price; only records that say yes in “Show on the site”\./u,
  );
  assert.match(
    said,
    /“Your jobs” may show Jobs .* by its link “.+”: Name, Value; only in the stages Done\./u,
  );
  assert.match(said, /No site or portal opens by it, nobody gets a right/u);
  assert.deepEqual(outsideViewSentences(chosen, chosen), []);
  assert.deepEqual(outsideViewSentences(chosen, plain), [
    '“What we rent” is not shown outside the company any more.',
    '“Your jobs” is not shown outside the company any more.',
  ]);
});

const SIZE = field(`${MACHINE}_size`);
const sizes = {
  kind: 'addField',
  entity: entity(MACHINE),
  field: { label: 'Size', type: 'choice', options: ['Small', 'Large'] },
};
const looking = {
  ...machines,
  fields: [NAME, SELL, SIZE, SITE],
  orderBy: SELL,
  orderDown: 'yes',
  narrowBy: [SITE, SIZE],
  search: 'yes',
};

test('people outside look further by what a view shows and by nothing else', () => {
  const design = made(onTheSite, sizes, looking);
  const [view] = outsideViewsOf(design);
  assert.deepEqual(
    [view!.order, view!.narrowBy, view!.search],
    [{ fieldId: SELL, direction: 'descending' }, [SITE, SIZE].sort(), true],
  );
  const said = outsideViewSentences(made(onTheSite, sizes), design)[0]!;
  assert.match(
    said,
    /; in the order of “Sell price”, the last first; people may narrow it by “(?:Size”, “Show on the site|Show on the site”, “Size)”; people may search the texts it shows\.$/u,
  );
  // In the order of the parts, whatever the order they were named in.
  assert.deepEqual(
    bindOutsideViews(design)[0]!.seek!.narrow.map(({ label }) => label),
    ['Size', 'Show on the site'],
  );
  for (const [change, why] of [
    [
      { fields: [NAME, SIZE, SITE] },
      /ordered by “Sell price”, which it does not show/u,
    ],
    [
      { fields: [NAME, SELL, SITE] },
      /narrow it by “Size”, which it does not show/u,
    ],
    [{ orderBy: SIZE }, /ordered by “Size”\. Choose a text, a number/u],
    [
      { narrowBy: [NAME] },
      /narrow it by “Name”\. Choose a choice or a yes-or-no/u,
    ],
    [{ fields: [SELL, SIZE, SITE] }, /shows no text of its own/u],
    [
      { orderBy: field(`${MACHINE}_nothing`) },
      /Choose a listed field to order by/u,
    ],
    [{ orderBy: undefined }, /Choose the field the records are ordered by/u],
    [{ narrowBy: [SIZE, SIZE] }, /Choose each field to narrow by once/u],
  ] as const)
    assert.match(refused(onTheSite, sizes, { ...looking, ...change }), why);
  // The pages of a customer: an order, and no more than that.
  const theirs = (more: Json) => (now: Json) => ({ ...jobs(now), ...more });
  assert.equal(
    outsideViewsOf(made(theirs({ orderBy: VALUE })))[0]!.order!.fieldId,
    VALUE,
  );
  assert.match(
    refused(theirs({ search: 'yes' })),
    /are for what everyone sees/u,
  );
  // A field that people look further by cannot be taken away unseen, and the
  // same view again is refused as nothing new.
  const same = (now: Json) => ({
    ...looking,
    narrowBy: [SIZE, SITE],
    view: viewId(now, 'What we rent'),
  });
  assert.match(
    refused(onTheSite, sizes, looking, same),
    /exactly this already/u,
  );
  const less = made(onTheSite, sizes, looking, (now: Json) => ({
    ...machines,
    view: viewId(now, 'What we rent'),
  }));
  assert.equal(
    JSON.stringify(less),
    JSON.stringify(made(onTheSite, sizes, machines)),
  );
});

test('people may keep records of a view for everyone, which changes nothing an owner signed', () => {
  const kept = { ...machines, basket: 'yes' };
  const design = made(onTheSite, kept);
  assert.equal(outsideViewsOf(design)[0]!.basket, true);
  assert.match(
    outsideViewSentences(made(onTheSite, machines), design)[0]!,
    /; people may keep these in a basket\. Before: /u,
  );
  const page = (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Page',
    parts: [`cards ${viewId(now, 'What we rent')}`],
  });
  const [with_, without] = [
    made(onTheSite, kept, page),
    made(onTheSite, machines, page),
  ];
  const noted = (of: Json) =>
    Object.entries(outsideNoteOf(of, NO_FORMER_COSTS).everyone);
  const digests = (of: Json) =>
    noted(of).map(([key, { digest }]) => [key, digest]);
  assert.ok(digests(with_).length > 3);
  assert.deepEqual(digests(with_), digests(without));
  assert.equal(noted(with_).filter(([, one]) => one.basket).length, 1);
  assert.match(
    refused((now: Json) => ({ ...jobs(now), basket: 'yes' })),
    /A basket is for what everyone sees/u,
  );
  const again = (now: Json) => ({
    ...machines,
    view: viewId(now, 'What we rent'),
  });
  assert.match(
    refused(onTheSite, kept, (now: Json) => ({ ...again(now), basket: 'yes' })),
    /exactly this already/u,
  );
  // Taken off by saving the view without it; the form starts from what stands.
  assert.equal(
    outsideViewsOf(made(onTheSite, kept, again))[0]!.basket,
    undefined,
  );
  assert.equal(
    outsideViewOffers(design).find(({ now }) => now)!.now!.basket,
    true,
  );
});

test('how people look further changes nothing an owner signed, and the form offers what fits', () => {
  const plain = made(onTheSite, sizes, { ...machines, fields: looking.fields });
  const page = (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Page',
    parts: [`cards ${viewId(now, 'What we rent')}`],
  });
  const digests = (design: Json) =>
    Object.entries(outsideNoteOf(design, NO_FORMER_COSTS).everyone).map(
      ([key, { digest }]) => [key, digest],
    );
  assert.deepEqual(
    digests(made(onTheSite, sizes, looking, page)),
    digests(
      made(onTheSite, sizes, { ...machines, fields: looking.fields }, page),
    ),
  );
  const offers = outsideViewOffers(plain).filter(
    (one) => one.entity === entity(MACHINE),
  );
  const [offer] = offers;
  assert.ok(offer!.orders.some(({ id }) => id === NAME));
  assert.ok(!offer!.orders.some(({ id }) => id === SIZE || id === SITE));
  assert.deepEqual(
    offer!.narrows
      .map(({ id }) => id)
      .filter((id) => [NAME, SELL, SIZE, SITE].includes(id))
      .sort(),
    [SITE, SIZE].sort(),
  );
  assert.equal(offer!.search, true);
  const own = outsideViewOffers(made(jobs)).find(
    (one) => one.audience === 'customer' && one.entity === entity(JOB),
  )!;
  assert.deepEqual([own.narrows, own.search], [[], false]);
  assert.ok(own.orders.length > 0);
  const standing = outsideViewOffers(made(onTheSite, sizes, looking)).find(
    ({ now }) => now,
  )!;
  assert.deepEqual(
    customization.changeKindFormInput(outsideViewKind, standing, {
      title: 'What we rent',
      onlyWhen: SITE,
      orderBy: SELL,
      orderDown: 'yes',
      search: 'yes',
      ...Object.fromEntries(
        looking.fields.map((id, n) => [`fields:${String(n + 1)}`, id]),
      ),
      [`narrowBy:${SIZE}`]: SIZE,
    } as never) && standing.now!.orderDown,
    true,
  );
});

test('the form starts from what stands, and proposes what the assistant does', async () => {
  const design = made(onTheSite, machines);
  const targets = targetsOf(design);
  const offers = customization.changeKindOffers(
    outsideViewKind,
    targets,
  ) as readonly OutsideViewOffer[];
  const standing = offers.find((one) => one.now?.title === 'What we rent')!;
  assert.deepEqual(standing.now, {
    view: viewId(design, 'What we rent'),
    title: 'What we rent',
    fields: [NAME, SELL],
    lines: [],
    stages: [],
    onlyWhen: SITE,
  });
  // Drawn as well: what stands is written, chosen and ticked in the form.
  const drawn = (
    all: ReturnType<typeof targetsOf>,
    title: string | undefined,
  ) =>
    renderChangeKindForm(
      outsideViewKind,
      all as never,
      (
        customization.changeKindOffers(
          outsideViewKind,
          all,
        ) as readonly OutsideViewOffer[]
      ).findIndex(
        (one) =>
          one.now?.title === title &&
          one.entity === (title === 'Your jobs' ? entity(JOB) : one.entity),
      ),
    );
  const own = targetsOf(made(jobs));
  const page = drawn(own, 'Your jobs');
  assert.match(page, /name="title" value="Your jobs"/u);
  assert.match(page, new RegExp(`value="${CUSTOMER}" selected`, 'u'));
  assert.equal(page.match(/ checked>/gu)?.length, 1);
  assert.doesNotMatch(
    drawn(own, undefined),
    / checked>| selected>| value="Your/u,
  );
  const input = customization.changeKindFormInput(outsideViewKind, standing, {
    title: 'What we rent',
    onlyWhen: SITE,
    'fields:1': SELL,
    'fields:3': NAME,
  });
  assert.deepEqual(input, {
    ...machines,
    view: standing.now!.view,
    fields: [SELL, NAME],
    lines: [],
    stages: [],
    narrowBy: [],
  });
  const [built] = customization.changeKindMembers(
    outsideViewKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOutsideView'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'outside-view',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Show the price before the name on our site',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('a release carries it for a reader that knows it, and it stays closed in the sign-in', () => {
  const plain = pageManifest(onTheSite);
  assert.equal('outsideViews' in plain.payload, false);
  const chosen = pageManifest(onTheSite, machines);
  assert.equal((chosen.payload.outsideViews as Json[]).length, 1);
  assert.ok(plain.floor < OUTSIDE_VIEW_SURFACE_READER);
  assert.equal(chosen.floor, OUTSIDE_VIEW_SURFACE_READER);
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareOutsideView'));
});

test('a picture is shown from a field that keeps one, and never alone', () => {
  const files = (label: string, maxCount: number, contentTypes?: string[]) => ({
    kind: 'changeSet',
    patches: documentFieldMembers(entity(MACHINE), label, {
      maxCount,
      accepted: 'images',
    }).map((one) =>
      contentTypes && one.kind === 'addUploadCategory'
        ? { ...one, contentTypes }
        : one,
    ),
  });
  const kept = [
    onTheSite,
    files('Site picture', 1),
    files('Photos', 5),
    files('Manual', 1, ['application/pdf']),
  ];
  const plain = made(...kept);
  const { fields, pictures } = outsideTypes(plain).find(
    (t) => t.entityId === entity(MACHINE),
  )!;
  // Of several nobody has said which one is meant, and a PDF is no picture.
  assert.deepEqual(
    pictures.map(({ label }) => label),
    ['Site picture'],
  );
  assert.ok(!fields.some(({ label }) => /Photos|Manual|picture/u.test(label)));
  const PICTURE = pictures[0]!.id;
  const design = made(...kept, { ...machines, fields: [PICTURE, NAME] });
  assert.deepEqual(outsideViewsOf(design)[0]!.parts, [
    { kind: 'picture', fieldId: PICTURE },
    { kind: 'field', fieldId: NAME },
  ]);
  assert.match(
    outsideViewSentences(plain, design).join(' '),
    /the picture “Site picture”, Name/u,
  );
  assert.match(
    refused(...kept, { ...machines, fields: [PICTURE] }),
    /shows only pictures\. Choose a field too/u,
  );
  assert.match(
    refused(...kept, {
      ...machines,
      fields: [NAME, field(`${MACHINE}_photos`)],
    }),
    /Choose a listed field/u,
  );
  // The field that starts to keep several is refused by the design itself.
  const several = structuredClone(design);
  (several.documentFields as Json[]).find(
    (f) => f.fieldId === PICTURE,
  )!.maxCount = 2;
  assert.match(outsideViewProblem(several)!.rule, /no field for one picture/u);
});

test('a picture that holds or held what an item costs is offered no more than a field is', () => {
  const photo = {
    kind: 'changeSet',
    patches: documentFieldMembers(entity(MACHINE), 'Site picture', {
      maxCount: 1,
      accepted: 'images',
    }),
  };
  const off = made(photo);
  const of = (design: Json, ...before: readonly Json[]) =>
    outsideTypes(
      design,
      before.length ? lived(...before, design) : undefined,
    ).find((t) => t.entityId === entity(MACHINE))!;
  const [picture] = of(off).pictures;
  const COST = field('item_standard_cost_cad');
  const on = {
    ...off,
    ownCompanyBills: [{ copies: [{ from: COST, to: picture!.id }] }],
  };
  assert.deepEqual(of(on).pictures, []);
  // Nor when that is off again, and what put it there is said.
  const later = of(off, off, on);
  assert.deepEqual(later.pictures, []);
  assert.equal(
    later.once.find(({ id }) => id === picture!.id)?.by,
    'the bill to an own company',
  );
  assert.deepEqual(of(off, off).pictures, [picture]);
});

const [WHAT, HOURS, RATE] = ['what', 'hours', 'rate'].map((one) =>
  field(`${TASK}_${one}`),
) as [string, string, string];
const withLines = (authored: Json) => ({
  ...jobs(authored),
  lines: [HOURS, WHAT],
});
/** A second kind of lines on the same made-up type. */
const costs = {
  kind: 'addLineTable',
  entity: entity(JOB),
  label: 'Costs',
  fields: [{ label: 'Of what', type: 'text', required: true }],
};
const linesOf = (design: Json) =>
  outsideTypes(design).find((t) => t.entityId === entity(JOB))!.lines;

test('the lines of a record are chosen by their fields, and stand last', () => {
  const plain = made(jobs);
  const design = made(withLines);
  assert.deepEqual(outsideViewsOf(design)[0]!.parts, [
    { kind: 'field', fieldId: field(`${JOB}_name`) },
    { kind: 'field', fieldId: VALUE },
    {
      kind: 'lines',
      relationId: relation(`${TASK}_parent`),
      parts: [
        { kind: 'field', fieldId: HOURS },
        { kind: 'field', fieldId: WHAT },
      ],
    },
  ]);
  const { outsideViews: _, ...rest } = design;
  const { outsideViews: __, ...before } = plain;
  void [_, __];
  assert.equal(JSON.stringify(rest), JSON.stringify(before));
  // Without them again, the design has the same bytes as without ever.
  const change = (more: Json) => (now: Json) => ({
    ...jobs(now),
    view: viewId(now, 'Your jobs'),
    ...more,
  });
  assert.equal(
    JSON.stringify(made(withLines, change({}))),
    JSON.stringify(plain),
  );
  assert.equal(
    JSON.stringify(made(withLines, change({ lines: [] }))),
    JSON.stringify(plain),
  );
  assert.match(
    refused(withLines, change({ lines: [HOURS, WHAT] })),
    /is exactly this already/u,
  );
  made(withLines, change({ lines: [WHAT, HOURS] }));
  // Taking a view off says nothing else beside it.
  assert.match(
    refused(withLines, (now: Json) => ({
      kind: 'declareOutsideView',
      entity: entity(JOB),
      audience: 'customer',
      view: viewId(now, 'Your jobs'),
      fields: [],
      lines: [WHAT],
    })),
    /leave everything empty to take it off/u,
  );
});

test('one view shows one kind of lines, and only what is listed', () => {
  const both = made(costs);
  assert.deepEqual(
    linesOf(both).map(({ label, fields }) => [
      label,
      fields.map((f) => f.label),
    ]),
    [
      ['Tasks', ['Line number', 'What', 'Hours', 'Rate']],
      ['Costs', ['Line number', 'Of what']],
    ],
  );
  const other = linesOf(both)[1]!.fields[1]!.id;
  const chosen = (lines: readonly string[]) => (now: Json) => ({
    ...jobs(now),
    lines,
  });
  assert.match(
    refused(costs, chosen([WHAT, other])),
    /shows one kind of lines: “Tasks”, or “Costs”/u,
  );
  made(costs, chosen([other]));
  assert.match(
    refused(chosen([VALUE])),
    /Choose a listed line field of “Jobs”/u,
  );
  assert.match(refused(chosen([WHAT, WHAT])), /Choose each line field once/u);
  // The lines of another type are not lines of this one.
  assert.match(
    refused(onTheSite, { ...machines, lines: [WHAT] }),
    /Choose a listed line field of “Machines”/u,
  );
});

test('what tells an item’s cost is never offered of a line either', () => {
  const WORTH = field(`${TASK}_worth`);
  const steps = [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: entity(TASK),
          label: 'Item',
          target: ITEM,
          required: false,
        },
        {
          kind: 'addField',
          entity: entity(TASK),
          field: {
            label: 'Worth',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        },
      ],
    },
    {
      kind: 'declareStartingValue',
      entity: entity(TASK),
      fieldId: WORTH,
      from: `${relation(`${TASK}_item`)} ${field('item_standard_cost_cad')}`,
    },
  ];
  // Whoever reads the lines has to read the item the value starts from.
  const drawn = (...changes: readonly unknown[]) =>
    shopOf(
      SHOP,
      (now: Json) => technicianRole(now, [permission('item_read')]),
      ...changes,
    );
  const offered = (design: Json) => linesOf(design)[0]!.fields.map((f) => f.id);
  assert.ok(offered(drawn(steps[0]).authored).includes(WORTH));
  const told = drawn(...steps);
  assert.equal(told.said, null);
  assert.ok(!offered(told.authored).includes(WORTH));
  const worth = (now: Json) => ({ ...jobs(now), lines: [WHAT, WORTH] });
  assert.equal(drawn(steps[0], worth).said, null);
  assert.match(drawn(...steps, worth).said!, /Choose a listed line field/u);
  // A line shown first does not start to tell it afterwards.
  assert.match(
    drawn(steps[0], worth, steps[1]).said!,
    /shows “Worth” of the lines “Tasks”.*tells what an item costs.*Take it off there first/u,
  );
});

test('a files field of a line is not offered', () => {
  const design = structuredClone(made(withLines));
  design.documentFields = [
    ...((design.documentFields ?? []) as Json[]),
    { fieldId: WHAT, entityId: entity(TASK), type: 'files', label: 'What' },
  ];
  assert.ok(!linesOf(design)[0]!.fields.some((f) => f.id === WHAT));
  assert.equal(outsideViewProblem(design)?.subject, WHAT);
});

test('a line or a field of it that is shown cannot go first', () => {
  const design = made(withLines);
  const without = (section: string, key: string, id: string) => {
    const copy = structuredClone(design);
    (copy[section] as Json[]).find((row) => row[key] === id)!.lifecycle =
      'retired';
    return outsideViewProblem(copy);
  };
  assert.match(
    without('fields', 'fieldId', HOURS)!.rule,
    /shows “Hours” of the lines “Tasks”.*is not on the lines any more\. Take it off there first/u,
  );
  for (const [section, key, id] of [
    ['relations', 'relationId', relation(`${TASK}_parent`)],
    ['entities', 'entityId', entity(TASK)],
  ] as const)
    assert.match(
      without(section, key, id)!.rule,
      /shows lines of “Jobs” that would not be there any more\. Take the lines off that view first/u,
    );
  // A field of the record itself is needed beside them.
  const alone = structuredClone(design);
  const [view] = alone.outsideViews as { parts: Json[] }[];
  view!.parts = view!.parts.filter(({ kind }) => kind === 'lines');
  assert.match(outsideViewProblem(alone)!.rule, /Choose a field too/u);
  // A list that leaves some lines out by itself is no list of the lines.
  const narrowed = structuredClone(design);
  for (const query of narrowed.queries as Json[])
    if (query.queryId === `northstar.app:query.${TASK}_list`)
      query.filter = { kind: 'some' };
  assert.deepEqual(linesOf(narrowed), []);
});

test('the design refuses lines that stand twice or in between', () => {
  const design = made(withLines);
  const [view] = outsideViewsOf(design);
  const accepted = (parts: readonly unknown[]) => {
    const copy = structuredClone(design);
    (copy.outsideViews as Json[])[0]!.parts = parts;
    try {
      normalizeApplicationPackage(copy as never);
      return true;
    } catch {
      return false;
    }
  };
  const [name, value, lines] = view!.parts;
  assert.ok(accepted([name, value, lines]));
  assert.ok(!accepted([name, lines, value]));
  assert.ok(!accepted([name, lines, lines]));
  assert.ok(!accepted([name, name]));
});

test('what a role does not see of a line may be shown to a customer', () => {
  const rates = (now: Json) => ({ ...jobs(now), lines: [WHAT, RATE] });
  made(rates, hide(TASK, RATE));
  made(hide(TASK, RATE), rates);
  made(withLines, ownJobs);
  made(ownJobs, withLines);
});

test('the approver reads every field of the lines', () => {
  const plain = made(jobs);
  const design = made(withLines);
  assert.match(
    outsideViewSentences(plain, design).join(' '),
    /: Name, Value; of its lines “Tasks”: Hours, What; only in the stages Done\. Before: .*: Name, Value; only in the stages Done\./u,
  );
});

test('the form of the lines proposes what the assistant does', async () => {
  const design = made(costs, withLines);
  const targets = targetsOf(design);
  const offers = customization.changeKindOffers(
    outsideViewKind,
    targets,
  ) as readonly OutsideViewOffer[];
  const at = offers.findIndex((one) => one.now?.title === 'Your jobs');
  const standing = offers[at]!;
  assert.deepEqual(standing.now!.lines, [HOURS, WHAT]);
  assert.deepEqual(standing.now!.fields, [field(`${JOB}_name`), VALUE]);
  // Which kind of lines a field is of stands before its name.
  const page = renderChangeKindForm(outsideViewKind, targets as never, at);
  assert.match(
    page,
    new RegExp(`value="${HOURS}" selected[^>]*>Tasks: Hours<`, 'u'),
  );
  assert.match(page, />Costs: Of what</u);
  const input = customization.changeKindFormInput(outsideViewKind, standing, {
    title: 'Your jobs',
    ownBy: CUSTOMER,
    'fields:1': field(`${JOB}_name`),
    'lines:1': WHAT,
    'lines:2': RATE,
    [`stages:${stage(design, 'Done')}`]: 'yes',
  }) as Json;
  assert.deepEqual(input.lines, [WHAT, RATE]);
  const spoken = { ...input, stages: [stage(design, 'Done')] };
  const [built] = customization.changeKindMembers(
    outsideViewKind,
    spoken,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOutsideView'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: spoken },
  ];
  let asked = 0;
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'outside-view-lines',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Customers see what was done on their jobs',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('a release tells a reader of the lines all it needs, and nothing without them', () => {
  const view = (...changes: readonly unknown[]) =>
    (pageManifest(...changes).payload.outsideViews as Json[])[0]!;
  assert.deepEqual(view(withLines).lines, {
    label: 'Tasks',
    relationId: relation(`${TASK}_parent`),
    queryId: `northstar.app:query.${TASK}_list`,
    numberFieldId: field(`${TASK}_line_number`),
    parts: [
      { kind: 'field', fieldId: HOURS },
      { kind: 'field', fieldId: WHAT },
    ],
  });
  assert.deepEqual((view(withLines).labels as Json)[HOURS], 'Hours');
  assert.equal('lines' in view(jobs), false);
});

/** The place of a field of the record that a link names, as one word. */
const through = (link: string, fieldId: string) =>
  `${relation(link)}>${fieldId}`;
const REMARK = field(`${MACHINE}_remark`);
const MACHINE_OF_JOB = `${JOB}_machine`;
const MACHINE_OF_TASK = `${TASK}_used_machine`;
const usedMachine = {
  kind: 'addLink',
  entity: entity(TASK),
  label: 'Used machine',
  target: entity(MACHINE),
  required: false,
};
const withLinks = (now: Json) => ({
  ...jobs(now),
  fields: [
    field(`${JOB}_name`),
    through(MACHINE_OF_JOB, NAME),
    VALUE,
    through(MACHINE_OF_JOB, REMARK),
  ],
  lines: [WHAT, through(MACHINE_OF_TASK, NAME)],
});
const jobsOf = (design: Json) =>
  outsideTypes(design).find((t) => t.entityId === entity(JOB))!;

/** A money field of a line, with the item it can start from. */
const WORTH = field(`${TASK}_worth`);
const worthOfItem = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addLink',
      entity: entity(TASK),
      label: 'Item',
      target: ITEM,
      required: false,
    },
    {
      kind: 'addField',
      entity: entity(TASK),
      field: {
        label: 'Worth',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    },
  ],
};
const worthStarts = {
  kind: 'declareStartingValue',
  entity: entity(TASK),
  fieldId: WORTH,
  from: `${relation(`${TASK}_item`)} ${field('item_standard_cost_cad')}`,
};
/** Whoever reads the lines has to read the item the value starts from. */
const withItems = (...changes: readonly unknown[]) =>
  shopOf(
    SHOP,
    (now: Json) => technicianRole(now, [permission('item_read')]),
    worthOfItem,
    ...changes,
  );
const offeredIn = (design: Json) =>
  outsideTypes(design).flatMap((t) =>
    [...t.fields, ...t.lines.flatMap((l) => l.fields)].map(({ id }) => id),
  );

test('a cost that an exchange writes down, or a bill to an own company takes over, is not offered', () => {
  const { authored, said } = withItems(worthStarts);
  assert.equal(said, null);
  const copy = [{ from: WORTH, to: ESTIMATE }];
  assert.ok(offeredIn(authored as Json).includes(ESTIMATE));
  const exchange = (more: Json) => ({
    ...authored,
    operations: [
      ...(authored.operations as Json[]),
      { booking: { asks: { record: { header: copy } } }, ...more },
    ],
  });
  assert.ok(!offeredIn(exchange({})).includes(ESTIMATE));
  assert.ok(offeredIn(exchange({ lifecycle: 'retired' })).includes(ESTIMATE));
  assert.ok(
    !offeredIn({ ...authored, ownCompanyBills: [{ copies: copy }] }).includes(
      ESTIMATE,
    ),
  );
});

test('a cost that goes straight into a bill is left out only where a customer pays the bill', () => {
  const { authored, said } = withItems(worthStarts);
  assert.equal(said, null);
  const copied = (direction?: string) =>
    offeredIn({
      ...authored,
      documentGenerations: [
        { target: { lines: { map: [{ from: WORTH, to: ESTIMATE }] } } },
      ],
      ...(direction && {
        openItems: [{ direction, lines: { amountFieldId: ESTIMATE } }],
      }),
    }).includes(ESTIMATE);
  assert.ok(copied('receivable'), 'what a customer pays');
  // A supplier's bill, or a credit from one: it is what the company pays.
  assert.ok(!copied('payable'), 'what the company pays');
  assert.ok(!copied(), 'no bill at all');
});

test('a price of a cost and one percentage for all may be shown, and what says of what it was made may not', () => {
  const { authored, said } = withItems({ ...worthStarts, percent: '25' });
  assert.equal(said, null);
  const offered = offeredIn(authored as Json);
  assert.ok(offered.includes(WORTH));
  const rule = (authored.resolvedValues as Json[]).find(
    (one) => one.fieldId === WORTH,
  )!;
  for (const id of [rule.basisFieldId, rule.referenceValueFieldId]) {
    assert.equal(typeof id, 'string');
    assert.ok(!offered.includes(id as string), String(id));
  }
  // Without anything on top it is the cost.
  assert.ok(!offeredIn(withItems(worthStarts).authored).includes(WORTH));
});

test('the approver and the form name every amount that goes out, by its type', () => {
  const plain = made(onTheSite);
  const total = (plain.rollups as Json[]).find(
    (one) => one.label === 'Worth of jobs',
  )!;
  const chosen = made(onTheSite, {
    ...machines,
    fields: [NAME, SELL, field(`${MACHINE}_margin`)],
  });
  // A total that the read of the record gives, as one that is stored is.
  const shown = structuredClone(chosen);
  const fieldId = String(total.fieldId);
  (
    (shown.queries as Json[]).find(
      (one) => one.queryId === `northstar.app:query.${MACHINE}_get`,
    )!.selections as Json[]
  ).push({ field: { targetId: fieldId } });
  ((shown.outsideViews as Json[])[0]!.parts as Json[]).push({
    kind: 'field',
    fieldId,
  });
  const said = (from: Json, to: Json) => outsideViewSentences(from, to);
  const sentence =
    'Amounts that go out by “What we rent”: “Sell price”, “Margin”, “Worth of jobs”. Check that none of them is a cost.';
  assert.ok(said(plain, shown).includes(sentence), said(plain, shown).join());
  // How many jobs there are is no amount.
  const counted = {
    ...shown,
    rollups: (shown.rollups as Json[]).map((one) => {
      const { aggregandFieldId: _, ...rest } = one;
      void _;
      return one.fieldId === total.fieldId
        ? { ...rest, operator: 'count' }
        : one;
    }),
  };
  assert.ok(
    said(plain, counted).includes(sentence.replace(', “Worth of jobs”', '')),
  );
  // For a customer too, and of the lines; without any there is no such word.
  assert.ok(
    said(made(jobs), made(withLines)).includes(
      'Amounts that go out by “Your jobs”: “Value”, “Tasks: Hours”. Check that none of them is a cost.',
    ),
  );
  const none = made(onTheSite, { ...machines, fields: [NAME] });
  assert.doesNotMatch(said(plain, none).join(' '), /Amounts/u);
  // The form says it of what stands, and of what can be chosen.
  const page = (design: Json, title: string | undefined) => {
    const targets = targetsOf(design);
    const at = (
      customization.changeKindOffers(
        outsideViewKind,
        targets,
      ) as readonly OutsideViewOffer[]
    ).findIndex(
      (one) =>
        one.now?.title === title &&
        one.entity === entity(MACHINE) &&
        one.audience === 'everyone',
    );
    return renderChangeKindForm(outsideViewKind, targets as never, at);
  };
  assert.match(
    page(chosen, 'What we rent'),
    /<p data-offer-note>Amounts that go out: “Sell price”, “Margin”\. Check that none of them is a cost\. Amounts you can choose: “Purchase price”\./u,
  );
  assert.match(
    page(plain, undefined),
    /<p data-offer-note>Amounts you can choose: [^<]*“Sell price”[^<]*choose none that is a cost/u,
  );
  // Where fields are chosen it says which text of them stays in.
  for (const form of [page(chosen, 'What we rent'), page(plain, undefined)])
    assert.match(
      form,
      /A text that looks like an internal ID, such as “shop\.north:gate”, is left out for people outside\./u,
    );
  // And that a linked record needs no yes of its own, with the ways out; only
  // where one can be chosen.
  const anyway =
    /A field of a linked record is shown there also when that record is not on the site itself\. To stop that, take the field off this view, or empty the link on the record\./u;
  const offers = customization.changeKindOffers(
    outsideViewKind,
    targetsOf(chosen),
  ) as readonly OutsideViewOffer[];
  for (const [at, { audience, fields, lines }] of offers.entries())
    assert.equal(
      anyway.test(
        renderChangeKindForm(outsideViewKind, targetsOf(chosen) as never, at),
      ),
      audience === 'everyone' &&
        [...fields, ...lines].some(({ id }) => id.includes('>')),
    );
  assert.ok(
    offers.some(
      ({ audience, fields }) =>
        audience === 'everyone' && fields.some(({ id }) => id.includes('>')),
    ),
  );
  // And the assistant is told to say it.
  assert.match(
    outsideViewKind.drafter.guidance,
    /is an amount, name each and ask the owner to check/u,
  );
});

test('a design alone does not know what a field once held, and names it as an amount', () => {
  const worth = (now: Json) => ({ ...jobs(now), lines: [WHAT, WORTH] });
  assert.match(withItems(worthStarts, worth).said!, /Choose a listed line/u);
  const off = {
    kind: 'declareStartingValue',
    entity: entity(TASK),
    fieldId: WORTH,
    remove: 'yes',
  };
  const before = withItems(worthStarts, off).authored;
  const { authored, said } = withItems(worthStarts, off, worth);
  assert.equal(said, null);
  assert.ok(
    outsideViewSentences(before, authored).includes(
      'Amounts that go out by “Your jobs”: “Value”, “Tasks: Worth”. Check that none of them is a cost.',
    ),
  );
});

/** What held a cost once these designs were live, one after the other. */
const lived = (...designs: readonly unknown[]) =>
  designs.reduce<ReturnType<typeof costsAfter>>(
    (held, design) => costsAfter(costPartsOf(design), held),
    NO_FORMER_COSTS,
  );
const offeredAfter = (design: unknown, ...before: readonly unknown[]) =>
  outsideTypes(design, lived(...before)).flatMap((t) =>
    [t, ...t.lines].flatMap((one) =>
      [...one.fields, ...one.linked].map(({ id }) => id),
    ),
  );
const once = (design: unknown, ...before: readonly unknown[]) =>
  outsideTypes(design, lived(...before)).flatMap((t) => [
    ...t.once,
    ...t.lines.flatMap((l) => l.once),
  ]);
const design = (...changes: readonly unknown[]) => {
  const { authored, said } = withItems(...changes);
  assert.equal(said, null);
  return authored as Json;
};
const worthOff = {
  kind: 'declareStartingValue',
  entity: entity(TASK),
  fieldId: WORTH,
  remove: 'yes',
};

test('a field that a rule filled with a cost is not offered after the rule is off', () => {
  const [on, off] = [design(worthStarts), design(worthStarts, worthOff)];
  assert.ok(offeredAfter(off).includes(WORTH));
  assert.ok(!offeredAfter(off, on, off).includes(WORTH));
  const [told] = once(off, on, off).filter(({ id }) => id === WORTH);
  assert.equal(told!.label, 'Worth');
  assert.match(told!.by, /^the starting value from “.*Standard cost/u);
  // Nor is what the rule wrote beside it, which says where it came from.
  const rule = (on.resolvedValues as Json[]).find(
    (one) => one.fieldId === WORTH,
  )!;
  for (const id of [rule.basisFieldId, rule.referenceValueFieldId])
    assert.ok(!offeredAfter(off, on, off).includes(id as string), String(id));
  // A formula made of it later tells it too, by that formula.
  const later = {
    ...off,
    calculatedDisplayFields: [
      ...((off.calculatedDisplayFields ?? []) as Json[]),
      {
        fieldId: ESTIMATE,
        entityId: entity(JOB),
        label: 'Estimate',
        resultType: {},
        of: WORTH,
      },
    ],
  };
  assert.ok(offeredAfter(later).includes(ESTIMATE));
  assert.ok(!offeredAfter(later, on, off).includes(ESTIMATE));
});

test('what a cost was copied into is not offered after the copy is off', () => {
  const [on, off] = [design(worthStarts), design(worthStarts, worthOff)];
  const map = [{ from: WORTH, to: ESTIMATE }];
  const operations = on.operations as Json[];
  for (const [by, part] of [
    [
      'the button “Pass on”',
      { documentGenerations: [{ label: 'Pass on', target: { header: map } }] },
    ],
    ['the fill “Pass on”', { lineFills: [{ label: 'Pass on', amounts: map }] }],
    [
      'the step “Pass on”',
      {
        operations: [
          ...operations,
          { label: 'Pass on', opens: { header: map } },
        ],
      },
    ],
    [
      'the exchange “Pass on”',
      {
        operations: [
          ...operations,
          { label: 'Pass on', booking: { asks: { record: { header: map } } } },
        ],
      },
    ],
    ['the bill to an own company', { ownCompanyBills: [{ copies: map }] }],
    [
      'the button “Pass on”',
      {
        documentGenerations: [
          {
            label: 'Pass on',
            target: {
              lines: { words: { ownFieldId: WORTH, toFieldId: ESTIMATE } },
            },
          },
        ],
      },
    ],
    [
      'the button “Pass on”',
      {
        surfaces: [
          ...(on.surfaces as Json[]),
          {
            popupActions: [
              {
                status: 'active',
                label: { text: 'Pass on' },
                inputs: [
                  {
                    binding: ESTIMATE,
                    source: { kind: 'recordField', fieldId: WORTH },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  ] as const) {
    const copied = { ...on, ...part };
    assert.ok(offeredAfter(off, on, off).includes(ESTIMATE), by);
    assert.ok(!offeredAfter(off, copied, off).includes(ESTIMATE), by);
    assert.equal(
      once(off, copied, off).find(({ id }) => id === ESTIMATE)?.by,
      by,
    );
  }
});

test('a cost that a step puts on a line is offered neither there nor in a total of it', () => {
  // A machine is worth what its item costs; an action adds a line for it.
  const change = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addLink',
        entity: entity(MACHINE),
        label: 'Item',
        target: ITEM,
        required: false,
      },
      {
        kind: 'addField',
        entity: entity(MACHINE),
        field: {
          label: 'Worth',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      },
    ],
  };
  const worth = field(`${MACHINE}_worth`);
  const off = design(
    change,
    {
      kind: 'declareStartingValue',
      entity: entity(MACHINE),
      fieldId: worth,
      from: `${relation(`${MACHINE}_item`)} ${field('item_standard_cost_cad')}`,
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(JOB),
      value: {
        kind: 'total',
        label: 'Charged',
        relationId: relation(`${TASK}_parent`),
        aggregandFieldId: RATE,
      },
    },
  );
  const CHARGED = (off.rollups as Json[]).find(
    ({ label }) => label === 'Charged',
  )!.fieldId as string;
  // Customize offers no total that is worked out when it is read; a design whose
  // read gives one shows it all the same.
  for (const query of off.queries as Json[])
    if (query.queryId === `northstar.app:query.${JOB}_get`)
      (query.selections as Json[]).push({ field: { targetId: CHARGED } });
  const on = structuredClone(off);
  const [action] = (on.stateMachines as { transitions: Json[] }[]).flatMap(
    ({ transitions }) => transitions,
  );
  action!.linkedSteps = [
    {
      addLine: { values: { [RATE]: { kind: 'bookedField', fieldId: worth } } },
    },
  ];
  const by = {
    [RATE]: `the step “${String(action!.label)}”`,
    [CHARGED]: 'the calculation “Charged”',
  };
  for (const [id, what] of Object.entries(by)) {
    assert.ok(offeredAfter(off, off).includes(id), id);
    assert.ok(!offeredAfter(on).includes(id), `${id} is offered`);
    // Nor after the step is off, and what put it there is said.
    assert.ok(!offeredAfter(off, on, off).includes(id), id);
    assert.equal(once(off, on, off).find((one) => one.id === id)?.by, what);
  }
});

test('a number that goes into the cost of what is made is offered neither itself, nor copied on, nor after that is off', () => {
  // The company names which number of its record goes into that cost.
  const [before, after] = [clockedJobs(), madeCostDesign()] as Json[];
  assert.ok(offeredIn(before!).includes(SETUP));
  assert.ok(!offeredIn(after!).includes(SETUP), 'the cost line is offered');
  // What is copied from it tells it as well.
  const number = offeredIn(after!).find((id) => id.endsWith('_unit_rate'))!;
  assert.equal(typeof number, 'string');
  const copied = {
    ...after,
    lineFills: [
      { label: 'Pass on', amounts: [{ from: SETUP, to: number }] },
      ...((after!.lineFills ?? []) as Json[]),
    ],
  };
  assert.ok(!offeredIn(copied).includes(number));
  // Its records keep what was put there while it counted.
  const off = customization.applyCustomizationPatches(after!, [
    { ...COST_LINES, fields: [] } as never,
  ]) as { status: string; authored: Json };
  assert.equal(off.status, 'applied', JSON.stringify(off).slice(0, 300));
  assert.ok(offeredAfter(off.authored).includes(SETUP));
  assert.ok(!offeredAfter(off.authored, after, off.authored).includes(SETUP));
  assert.equal(
    once(off.authored, after, off.authored).find(({ id }) => id === SETUP)?.by,
    'the cost line “Setup cost”',
  );
  // An operation that is retired counts nothing.
  const retired = {
    ...after,
    operations: (after!.operations as Json[]).map((one) =>
      (one.documentPosting as Json | undefined)?.gathers
        ? { ...one, lifecycle: 'retired' }
        : one,
    ),
  };
  assert.ok(offeredIn(retired).includes(SETUP));
});

test('a number that goes into the cost of what is made is kept from lines, links, totals and pictures alike', () => {
  const plain = made(usedMachine, {
    kind: 'changeSet',
    patches: documentFieldMembers(entity(MACHINE), 'Site picture', {
      maxCount: 1,
      accepted: 'images',
    }),
  });
  // A design whose read gives a total that is worked out when it is read.
  const TOTAL = field(`${JOB}_hours_done`);
  for (const query of plain.queries as Json[])
    if (query.queryId === `northstar.app:query.${JOB}_get`)
      (query.selections as Json[]).push({ field: { targetId: TOTAL } });
  const PICTURE = outsideTypes(plain).find(
    (t) => t.entityId === entity(MACHINE),
  )!.pictures[0]!.id;
  const counts = (fieldId: string, more: Json = {}): Json => ({
    ...plain,
    operations: [
      ...(plain.operations as Json[]),
      {
        documentPosting: {
          gathers: { lines: [{ kind: 'field', fieldId, label: 'Setup' }] },
        },
      },
    ],
    ...more,
  });
  const offered = (design: Json, former?: ReturnType<typeof lived>) =>
    outsideTypes(design, former).flatMap((t) => [
      ...t.pictures.map(({ id }) => id),
      ...[t, ...t.lines].flatMap((one) =>
        [...one.fields, ...one.linked].map(({ id }) => id),
      ),
    ]);
  for (const [what, id, design] of [
    ['a line', HOURS, counts(HOURS)],
    ['a total of it', TOTAL, counts(HOURS)],
    ['a link of the record', through(MACHINE_OF_JOB, REMARK), counts(REMARK)],
    ['a link of a line', through(MACHINE_OF_TASK, REMARK), counts(REMARK)],
    [
      'a picture',
      PICTURE,
      counts(REMARK, {
        ownCompanyBills: [{ copies: [{ from: REMARK, to: PICTURE }] }],
      }),
    ],
  ] as const) {
    assert.ok(offered(plain).includes(id), `${what} is offered without it`);
    assert.ok(!offered(design).includes(id), what);
    // Nor after it counts no more.
    assert.ok(!offered(plain, lived(plain, design)).includes(id), what);
  }
});

test('a cost passed on by a later rule is known, and only in the order it happened', () => {
  // The later rule names no cost: the field it reads only held one.
  const [on, off] = [design(worthStarts), design(worthStarts, worthOff)];
  const passes = {
    ...off,
    resolvedValues: [
      ...((off.resolvedValues ?? []) as Json[]),
      {
        kind: 'start',
        entityId: entity(JOB),
        fieldId: ESTIMATE,
        sourceFieldId: WORTH,
        basisFieldId: field(`${JOB}_estimate_basis`),
        names: { source: 'Worth of the line' },
      },
    ],
  };
  assert.ok(!offeredAfter(off, on, passes, off).includes(ESTIMATE));
  assert.equal(
    once(off, on, passes, off).find(({ id }) => id === ESTIMATE)?.by,
    'the starting value from “Worth of the line”',
  );
  assert.ok(offeredAfter(off, passes, off, on, off).includes(ESTIMATE));
});

test('a price with a mark-up stays offered, unless its field once held the bare cost', () => {
  const [bare, price] = [
    design(worthStarts),
    design({ ...worthStarts, percent: '25' }),
  ];
  const off = design(worthStarts, worthOff);
  assert.ok(offeredAfter(price, price).includes(WORTH));
  assert.ok(offeredAfter(off, price, off).includes(WORTH));
  assert.ok(!offeredAfter(price, bare, price).includes(WORTH));
  assert.ok(!offeredAfter(off, price, bare, off).includes(WORTH));
});

test('a design without former costs offers exactly what it did', () => {
  for (const one of [
    made(jobs),
    design(),
    design({ ...worthStarts, percent: '25' }),
  ]) {
    assert.deepEqual(outsideTypes(one, lived(one, one)), outsideTypes(one));
    const plain = normalizeApplicationPackage(structuredClone(one) as never);
    assert.deepEqual(
      withoutFreshIds(
        customization.customizationTargets(plain as never, {
          costs: lived(one),
        }),
      ),
      withoutFreshIds(customization.customizationTargets(plain as never)),
    );
  }
});

test('a former cost is refused in a view, also of a linked record, and a standing one is told', () => {
  const [on, off] = [
    design(usedMachine, worthStarts),
    design(usedMachine, worthStarts, worthOff),
  ];
  const copied = {
    ...on,
    lineFills: [{ label: 'Fill in', map: [{ from: WORTH, to: REMARK }] }],
  };
  const held = lived(copied, off);
  const far = through(MACHINE_OF_JOB, REMARK);
  assert.ok(offeredAfter(off).includes(far));
  assert.ok(!offeredAfter(off, copied, off).includes(far));
  const showing = (view: (now: Json) => Json) =>
    design(usedMachine, worthStarts, worthOff, view);
  const line = showing((now) => ({ ...jobs(now), lines: [WHAT, WORTH] }));
  const linked = showing(withLinks);
  assert.match(
    newFormerCostProblem(off, line, held)!.rule,
    /“Your jobs” under “Show outside” shows “Worth”, which once held what an item costs, or a value made of it \(by the starting value from “.+”\)/u,
  );
  assert.match(
    newFormerCostProblem(off, linked, held)!.rule,
    /shows “Remark”.*\(by the fill “Fill in”\)/u,
  );
  assert.equal(newFormerCostProblem(off, showing(jobs), held), null);
  assert.equal(newFormerCostProblem(off, line, NO_FORMER_COSTS), null);
  // What stood like this before stops no other change, but cannot be saved.
  assert.equal(newFormerCostProblem(line, line, held), null);
  const again = structuredClone(line);
  (again.outsideViews as Json[])[0]!.title = 'Your work';
  assert.equal(newFormerCostProblem(line, again, held)?.subject, WORTH);
  assert.deepEqual(
    formerCostsShown(outsideViewsOf(line), held).map(({ place }) => place),
    [WORTH],
  );
  // The form says it of what stands and of what is not offered.
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(line) as never) as never,
    { costs: held },
  );
  const offers = customization.changeKindOffers(
    outsideViewKind,
    targets,
  ) as readonly OutsideViewOffer[];
  const page = (title: string | undefined) =>
    renderChangeKindForm(
      outsideViewKind,
      targets as never,
      offers.findIndex(
        (one) =>
          one.now?.title === title &&
          one.entity === entity(JOB) &&
          one.audience === 'customer',
      ),
    );
  const standing = page('Your jobs');
  assert.match(
    standing,
    /This view shows what once held what an item costs, or a value made of it: “Tasks: Worth” \(by the starting value/u,
  );
  assert.doesNotMatch(standing, new RegExp(`value="${WORTH}"`, 'u'));
  assert.match(
    page(undefined),
    /Not offered, for records may still hold[^<]*“Tasks: Worth”/u,
  );
});

test('a view for the customer says whose the records are that its links name', () => {
  const earlier = {
    ...usedMachine,
    entity: entity(JOB),
    label: 'Earlier job',
    target: entity(JOB),
  };
  const shown = (now: Json) => ({
    ...withLinks(now),
    fields: [
      field(`${JOB}_name`),
      through(`${JOB}_earlier_job`, field(`${JOB}_name`)),
      `${CUSTOMER}>${field('party_name')}`,
      through(MACHINE_OF_JOB, NAME),
    ],
  });
  const steps = [usedMachine, earlier, shown];
  const [view] = pageManifest(...steps).payload.outsideViews as {
    links: { whose: Json };
    lines: { links: object };
  }[];
  // A machine names no customer, so nothing is asked of it.
  assert.deepEqual(view!.links.whose, {
    [relation(`${JOB}_earlier_job`)]: {
      [CUSTOMER]: 'northstar.app:query.party_list',
    },
    [CUSTOMER]: 'itself',
  });
  assert.ok(!('whose' in view!.lines.links));
  assert.match(
    outsideViewSentences(made(usedMachine, earlier), made(...steps)).join(' '),
    /; only in the stages Done; a linked record of another customer is not shown\./u,
  );
});

test('that a line of another customer is left out is said in the form and to the approver, and only where a line can name one', () => {
  const askedBy = {
    ...usedMachine,
    entity: entity(TASK),
    label: 'Asked by',
    target: 'northstar.app:entity.party',
  };
  const asked = relation(`${TASK}_asked_by`);
  const withTasks = (now: Json) => ({
    ...jobs(now),
    lines: [field(`${TASK}_what`)],
  });
  const lines = (...steps: Parameters<typeof made>) =>
    (
      pageManifest(...steps).payload.outsideViews as {
        lines: { whose?: Json };
      }[]
    )[0]!.lines;
  const said = (design: Json) =>
    outsideViewSentences({}, design).join(' ') +
    outsideViewOffers(design)
      .filter((one) => one.entity === entity(JOB))
      .map((one) => outsideViewKind.builder.offerNote!(one))
      .join(' ');
  const names = (text: string) => [
    text.split(OTHERS_LINES_LEFT_OUT).length - 1,
    text.split(LINES_NOBODY_TELLS).length - 1,
  ];
  assert.ok(!('whose' in lines(withTasks)));
  assert.deepEqual(names(said(made(withTasks))), [0, 0]);
  assert.deepEqual(lines(askedBy, withTasks).whose, {
    [asked]: 'northstar.app:query.party_list',
  });
  const design = made(askedBy, withTasks);
  // Once to the approver, and in the form of a new view and of this one; for
  // everyone there is no such word.
  assert.deepEqual(names(said(design)), [3, 0]);
  for (const one of outsideViewOffers(design))
    assert.equal(
      one.leftOut !== undefined,
      one.entity === entity(JOB) && one.audience === 'customer',
    );
  // No list says it: the lines do not go out at all, and that is said.
  for (const query of design.queries as Json[])
    if (query.queryId === 'northstar.app:query.party_list')
      query.lifecycle = 'retired';
  assert.deepEqual(names(said(design)), [0, 3]);
});

test('that a chosen field is an address is said by its kind, and who can read it', () => {
  // By their kind: one is called as no address is, and a text as one is.
  const members = [
    addressFieldMember(entity(JOB), 'Where'),
    addressFieldMember(entity(MACHINE), 'Home'),
  ];
  const [at, home] = members.map(({ fieldId }) => fieldId) as [string, string];
  const kept = [
    usedMachine,
    { kind: 'changeSet', patches: members },
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'Address', type: 'text' },
    },
  ];
  const linked = `${relation(`${TASK}_used_machine`)}>${home}`;
  const text = field(`${JOB}_address`);
  // Customize puts no address on a line; a design that has one says it too.
  const asAddress = (design: Json) => {
    const copy = structuredClone(design);
    (copy.fields as Json[]).find(({ fieldId }) => fieldId === WHAT)!.fieldType =
      (copy.fields as Json[]).find(({ fieldId }) => fieldId === at)!.fieldType;
    return copy;
  };
  const view =
    (more: Json, fields: readonly string[], lines?: readonly string[]) =>
    (now: Json) => ({ ...jobs(now), fields, ...(lines && { lines }), ...more });
  const plain = asAddress(made(...kept));
  const said = (design: Json) => outsideViewSentences(plain, design).join(' ');
  const note = (design: Json, audience: string, stands: boolean) =>
    String(
      outsideViewKind.builder.offerNote!(
        outsideViewOffers(design).find(
          (one) =>
            one.entity === entity(JOB) &&
            one.audience === audience &&
            (one.now !== undefined) === stands,
        )!,
      ),
    );
  const all = [at, text];
  const customer = asAddress(made(...kept, view({}, all, [WHAT, linked])));
  const told = [
    '“Where” is an address. The customer can read it.',
    '“Tasks: What” is an address. The customer can read it.',
    '“Tasks: Used machine · Home” is an address. The customer can read it.',
  ];
  const count = (words: string) => words.split(' is an address.').length - 1;
  for (const one of told)
    assert.ok(note(customer, 'customer', true).includes(one), one);
  assert.equal(count(note(customer, 'customer', true)), 3);
  assert.equal(count(said(customer)), 3);
  assert.match(said(customer), /“Where” is an address\. The customer can/u);
  // Before they are chosen the form names them, for they can be.
  assert.match(
    note(plain, 'customer', false),
    /Addresses you can choose: “Where”, “Machine · Home”, “Tasks: What”, “Tasks: Used machine · Home”\./u,
  );
  const everyone = made(
    ...kept,
    view({ audience: 'everyone', ownBy: undefined }, all),
  );
  assert.ok(
    note(everyone, 'everyone', true).includes(
      '“Where” is an address. Everybody who opens the page can read it.',
    ),
  );
  assert.equal(count(said(everyone)), 1);
  // Without one there is no such word; a text that is called so is none.
  const without = made(...kept, view({}, [text], [WHAT]));
  assert.equal(count(said(without)), 0);
  assert.equal(count(note(without, 'customer', true)), 0);
  // What an owner signs knows it too, and it is no other item by that.
  const shown = Object.values(
    outsideNoteOf(
      asAddress(
        made(...kept, view({}, all, [WHAT, linked]), (now: Json) => ({
          kind: 'declareOutsidePage',
          audience: 'customer',
          title: 'Yours',
          parts: [`cards ${viewId(now, 'Your jobs')}`],
        })),
      ),
      new Map(),
    ).customer,
  );
  assert.deepEqual(
    shown.filter(({ isAddress }) => isAddress).map(({ label }) => label),
    ['Where', 'What', 'Used machine · Home'],
  );
  assert.match(
    outsideViewKind.drafter!.guidance,
    /a name of staff or an address/u,
  );
});

test('that a total counts lines that are left out is said only where both are so', () => {
  const asked = {
    ...usedMachine,
    entity: entity(TASK),
    label: 'Asked by',
    target: 'northstar.app:entity.party',
  };
  const view = (fields: readonly string[], lines: readonly string[]) => {
    return (now: Json) => ({ ...jobs(now), fields, lines });
  };
  const name = field(`${JOB}_name`);
  const what = field(`${TASK}_what`);
  /** Hours of the tasks, worked out; and a button that keeps them in a field. */
  const HOURS_DONE = field(`${JOB}_hours_done`);
  const button = (from: string) => ({
    popupActions: [
      {
        status: 'active',
        label: { text: 'Bill' },
        inputs: [
          { binding: VALUE, source: { kind: 'recordField', fieldId: from } },
        ],
      },
    ],
  });
  const told = (design: Json, from: string | null = HOURS_DONE) => {
    const of = structuredClone(design);
    if (from) (of.surfaces as Json[]).push(button(from));
    const times = (text: string) => text.split(TOTAL_COUNTS_ALL).length - 1;
    return [
      times(outsideViewSentences({}, of).join(' ')),
      ...outsideViewOffers(of)
        .filter((one) => one.entity === entity(JOB))
        .map((one) => times(String(outsideViewKind.builder.offerNote!(one)))),
      bindOutsideViews(of)[0]!.lines?.totals ?? null,
    ];
  };
  const both = made(asked, view([name, VALUE], [what]));
  // The approver; everyone, a new view and this one in the form; the reader.
  assert.deepEqual(told(both), [1, 0, 1, 1, [VALUE]]);
  // What staff read beside the lines of the preview, by what is bound.
  const by = { [relation(`${TASK}_asked_by`)]: 'a list' };
  assert.equal(
    leftOutNote(by, [VALUE]),
    `${OTHERS_LINES_LEFT_OUT} ${TOTAL_COUNTS_ALL}`,
  );
  assert.equal(leftOutNote(by, undefined), OTHERS_LINES_LEFT_OUT);
  // A number that people type, or that is filled from another number.
  assert.deepEqual(told(both, null), [0, 0, 0, 0, null]);
  assert.deepEqual(told(both, field(`${JOB}_estimate`)), [0, 0, 0, 0, null]);
  // The view does not show it: the form alone names it, for it can be chosen.
  const without = made(asked, view([name], [what]));
  assert.deepEqual(told(without), [0, 0, 1, 1, null]);
  // No line can name a customer, so none is left out.
  assert.deepEqual(told(made(view([name, VALUE], [what]))), [0, 0, 0, 0, null]);
  // Worked out from such a total and passed on once more it is one as well.
  const passed = structuredClone(both);
  (passed.surfaces as Json[]).push(button(ESTIMATE));
  passed.documentGenerations = [
    { target: { header: [{ from: HOURS_DONE, to: ESTIMATE }] } },
  ];
  assert.deepEqual(told(passed, null), [1, 0, 1, 1, [VALUE]]);
  assert.match(
    String(
      outsideViewKind.builder.offerNote!(
        outsideViewOffers(passed).find(
          (one) => one.entity === entity(JOB) && one.audience === 'customer',
        )!,
      ),
    ),
    /When “Value”, “Estimate” is shown beside them: The total also counts/u,
  );
});

test('a cost that is copied on is offered nowhere, however often it is passed on', () => {
  // A cost starts a value of a line; a step copies that onto a record, a button
  // from there into a line, and a fill once more. They stand in the order that
  // needs asking again after each.
  const WORTH = field(`${TASK}_worth`);
  const { authored, said } = shopOf(
    SHOP,
    (now: Json) => technicianRole(now, [permission('item_read')]),
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: entity(TASK),
          label: 'Item',
          target: ITEM,
          required: false,
        },
        {
          kind: 'addField',
          entity: entity(TASK),
          field: {
            label: 'Worth',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        },
      ],
    },
    costs,
    {
      kind: 'addField',
      entity: entity(`${JOB}_costs`),
      field: { label: 'Spent', type: 'decimal', scale: 2 },
    },
    {
      kind: 'declareStartingValue',
      entity: entity(TASK),
      fieldId: WORTH,
      from: `${relation(`${TASK}_item`)} ${field('item_standard_cost_cad')}`,
    },
  );
  assert.equal(said, null);
  const SPENT = field(`${JOB}_costs_spent`);
  const passed = (from: string, to: string) => [{ from, to }];
  const copies = {
    lineFills: [{ map: [], amounts: passed(SELL, RATE) }],
    documentGenerations: [
      { target: { header: [], lines: { map: passed(SPENT, SELL) } } },
      { target: { ownLine: { map: passed(ESTIMATE, SPENT) } } },
    ],
    operations: [
      ...(authored.operations as Json[]),
      { opens: { header: passed(WORTH, ESTIMATE) } },
    ],
  };
  const offered = (design: Json) =>
    outsideTypes(design).flatMap((t) =>
      [...t.fields, ...t.lines.flatMap((l) => l.fields)].map(({ id }) => id),
    );
  const told = [ESTIMATE, SPENT, SELL, RATE];
  const before = offered(authored as Json);
  assert.deepEqual(
    told.filter((id) => !before.includes(id)),
    [],
  );
  const after = offered({ ...authored, ...copies });
  assert.deepEqual(
    told.filter((id) => after.includes(id)),
    [],
  );
  // Nothing else went with them, but for what is worked out of the sell price.
  assert.deepEqual(
    before.filter((id) => !told.includes(id) && !after.includes(id)),
    [field(`${MACHINE}_margin`)],
  );
  // A button that went copies nothing any more.
  assert.ok(
    offered({
      ...authored,
      ...copies,
      documentGenerations: copies.documentGenerations.map((one) => ({
        ...one,
        lifecycle: 'retired',
      })),
    }).includes(SPENT),
  );
});

test('where a price rule keeps its prices is offered nowhere, and a view that shows it is refused', () => {
  const { authored } = roleBindingAuthored();
  const kept = [HEADER_PLAN, LINE_PLAN].map((planId) => {
    const { bindings } = (authored.billingPlans as Json[]).find(
      (one) => one.id === planId,
    ) as { bindings: { termsFieldId: string } };
    return bindings.termsFieldId;
  });
  const offered = (def: Json) => {
    const type = outsideTypes(def).find((t) => t.entityId === AGREEMENT)!;
    return [...type.fields, ...type.lines.flatMap((l) => l.fields)].map(
      ({ id }) => id,
    );
  };
  // Nothing but the rule tells it: without the rules it is a text as any other.
  const { billingPlans, ...without } = authored;
  assert.ok(billingPlans);
  const usual = offered(without);
  assert.ok(
    kept.some((id) => usual.includes(id)),
    kept.join(),
  );
  assert.deepEqual(
    offered(authored),
    usual.filter((id) => !kept.includes(id)),
  );
  const shows = kept.find((id) => usual.includes(id))!;
  const view = (def: Json) => ({
    ...def,
    outsideViews: [
      {
        schemaVersion: 'v6',
        viewId: 'northstar.app:outside_view.hire',
        title: 'Hire',
        entityId: AGREEMENT,
        audience: { kind: 'customer', relationId: AGREEMENT_CUSTOMER },
        parts: [
          { kind: 'field', fieldId: field('custom_agreement_name') },
          { kind: 'field', fieldId: shows },
        ],
      },
    ],
  });
  assert.equal(outsideViewProblem(view(without)), null);
  const problem = outsideViewProblem(view(authored));
  assert.equal(problem?.subject, shows);
  assert.match(problem.rule, /is where a price rule keeps its prices/u);

  // The text stays in the field when the rule is taken off, and in each field
  // it was copied into: both stay kept off, by what they held.
  const copied = usual.find(
    (id) => !kept.includes(id) && id.endsWith('_name'),
  )!;
  const fills = {
    lineFills: [{ label: 'Copy over', map: [{ from: shows, to: copied }] }],
  };
  const former = lived(authored, { ...without, ...fills });
  assert.equal(
    former.get(shows),
    'the price rule that kept its proposal there',
  );
  const later = outsideTypes(without, former).find(
    (t) => t.entityId === AGREEMENT,
  )!;
  const still = [...later.fields, ...later.lines.flatMap((l) => l.fields)].map(
    ({ id }) => id,
  );
  for (const id of [shows, copied]) assert.ok(!still.includes(id), id);
  assert.equal(
    newFormerCostProblem(without, view(without), former)?.subject,
    copied === field('custom_agreement_name') ? copied : shows,
  );
  // The door reads the same of each release that goes live.
  assert.deepEqual(
    Object.keys(outsideNoteOf(onAPage(view(without)), former).costs).sort(),
    [...new Set([shows, copied])]
      .filter((id) => [field('custom_agreement_name'), shows].includes(id))
      .sort(),
  );
  // Where no rule ever kept a proposal nothing is held back.
  assert.ok(
    outsideTypes(without, lived(without, without))
      .find((t) => t.entityId === AGREEMENT)!
      .fields.some(({ id }) => id === shows || id === copied),
  );
});
/** The views of a design on a page for whom they are. */
const onAPage = (def: Json): Json => ({
  ...def,
  outsidePages: [
    {
      schemaVersion: 'v6',
      pageId: 'northstar.app:outside_page.all',
      address: 'all',
      title: 'All',
      audience: 'customer',
      parts: (def.outsideViews as Json[]).map(({ viewId }) => ({
        kind: 'records',
        viewId,
        as: 'cards',
      })),
    },
  ],
});

test('a field that holds the number of another record is offered nowhere', () => {
  const design = made(usedMachine);
  const says = (id: string) =>
    outsideTypes(design).some(
      (t) =>
        [...t.fields, ...t.linked].some((f) => f.id.endsWith(id)) ||
        t.lines.some((l) =>
          [...l.fields, ...l.linked].some((f) => f.id.endsWith(id)),
        ),
    );
  // As a page says it of a text field: read the name of it from that list.
  for (const id of [WHAT, REMARK]) assert.ok(says(id));
  (design.surfaces as Json[]).push({
    columns: [WHAT, REMARK].map((one) => ({ field: one, reference: {} })),
  });
  for (const id of [WHAT, REMARK]) assert.ok(!says(id), id);
  // Those of the shipped types, and what a price rule writes beside a price:
  // here of lines that a company prices from its price lists itself.
  const priced = made({
    kind: 'addRecordType',
    label: 'Priced sheets',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
    pricedLines: { label: 'Entries', quantityLabel: 'Count' },
  });
  const all = outsideTypes(priced).flatMap((t) => [
    ...t.fields,
    ...t.lines.flatMap((l) => l.fields),
  ]);
  const [rule] = priced.resolvedValues as [Json];
  for (const evidence of [
    rule.basisFieldId,
    rule.actorFieldId,
    rule.sourceRowFieldId,
    rule.tableFieldId,
    (rule.selectionPolicy as Json).sourceRevisionFieldId,
  ]) {
    assert.ok((priced.fields as Json[]).some((f) => f.fieldId === evidence));
    assert.ok(!all.some(({ id }) => id === evidence), String(evidence));
  }
  assert.deepEqual(
    all.filter(
      ({ id }) =>
        /(?<!unit)_id$/u.test(id) || /source_row|override_actor/u.test(id),
    ),
    [],
  );
  // The unit of a line is a word, and the list price is an amount as others.
  assert.ok(all.some(({ id }) => id.endsWith('_line_unit_id')));
  assert.ok(all.some(({ id }) => id === rule.referenceValueFieldId));
});

test('a field of a linked record is a part of its own, beside the fields and on a line', () => {
  const design = made(usedMachine, withLinks);
  assert.deepEqual(outsideViewsOf(design)[0]!.parts, [
    { kind: 'field', fieldId: field(`${JOB}_name`) },
    { kind: 'linked', relationId: relation(MACHINE_OF_JOB), fieldId: NAME },
    { kind: 'field', fieldId: VALUE },
    { kind: 'linked', relationId: relation(MACHINE_OF_JOB), fieldId: REMARK },
    {
      kind: 'lines',
      relationId: relation(`${TASK}_parent`),
      parts: [
        { kind: 'field', fieldId: WHAT },
        {
          kind: 'linked',
          relationId: relation(MACHINE_OF_TASK),
          fieldId: NAME,
        },
      ],
    },
  ]);
  // Taken off again, the design has the same bytes as without ever.
  assert.equal(
    JSON.stringify(
      made(usedMachine, withLinks, (now: Json) => ({
        ...jobs(now),
        view: viewId(now, 'Your jobs'),
      })),
    ),
    JSON.stringify(made(usedMachine, jobs)),
  );
  assert.match(
    refused(usedMachine, withLinks, (now: Json) => ({
      ...withLinks(now),
      view: viewId(now, 'Your jobs'),
    })),
    /is exactly this already/u,
  );
  const lone = (now: Json) => ({
    ...jobs(now),
    fields: [through(MACHINE_OF_JOB, NAME)],
  });
  assert.match(refused(lone), /Choose a field too/u);
  const twice = (now: Json) => ({
    ...withLinks(now),
    lines: [through(MACHINE_OF_TASK, NAME), through(MACHINE_OF_TASK, NAME)],
  });
  assert.match(refused(usedMachine, twice), /Choose each line field once/u);
  // What a release tells a reader, and nothing of it without such a part.
  const bound = (...changes: readonly unknown[]) =>
    (pageManifest(...changes).payload.outsideViews as Json[])[0]!;
  const list = `northstar.app:query.${MACHINE}_list`;
  const view = bound(usedMachine, withLinks);
  assert.deepEqual(view.links, {
    queryId: `northstar.app:query.${JOB}_list`,
    lists: { [relation(MACHINE_OF_JOB)]: list },
  });
  assert.deepEqual((view.lines as Json).links, {
    queryId: `northstar.app:query.${TASK}_list`,
    lists: { [relation(MACHINE_OF_TASK)]: list },
  });
  assert.equal(
    (view.labels as Json)[through(MACHINE_OF_TASK, NAME)],
    'Used machine · Name',
  );
  const plain = bound(usedMachine, withLines);
  assert.ok(!('links' in plain) && !('links' in (plain.lines as Json)));
});

test('of a linked record no amount, no cost and nothing further away is offered', () => {
  const design = made(usedMachine);
  const { linked, lines } = jobsOf(design);
  const labels = (all: readonly { readonly label: string }[]) =>
    all.map(({ label }) => label);
  // Purchase price, sell price and margin of the machine are left out.
  assert.deepEqual(
    labels(linked).filter((label) => label.startsWith('Machine')),
    ['Machine · Name', 'Machine · Remark'],
  );
  assert.deepEqual(labels(lines[0]!.linked), [
    'Used machine · Name',
    'Used machine · Remark',
  ]);
  assert.ok(linked.every(({ id }) => id.split('>').length === 2));
  const lineWith = (place: string) => (now: Json) => ({
    ...jobs(now),
    lines: [place],
  });
  assert.match(
    refused(usedMachine, lineWith(through(MACHINE_OF_TASK, PRICE))),
    /Choose a listed line field/u,
  );
  // What tells a cost is none of its fields either, though it is a text.
  const told = {
    ...design,
    fields: (design.fields as Json[]).map((one) =>
      one.fieldId === REMARK
        ? { ...one, tellsFieldId: field('item_standard_cost_cad') }
        : one,
    ),
  };
  assert.deepEqual(labels(jobsOf(told).lines[0]!.linked), [
    'Used machine · Name',
  ]);
});

test('the approver reads which link, and which field of what it names', () => {
  const plain = made(usedMachine);
  const told = outsideViewSentences(plain, made(usedMachine, withLinks)).join(
    ' ',
  );
  assert.ok(
    told.includes(
      ': Name, “Name” of the record its link “Machine” names, Value, “Remark” of the record its link “Machine” names; of its lines “Tasks”: What, “Name” of the record its link “Used machine” names;',
    ),
    told,
  );
});

test('a link, a field or a record type that is shown through a link cannot go first', () => {
  const design = made(usedMachine, withLinks);
  assert.equal(outsideViewProblem(design), null);
  const without = (section: string, key: string, id: string) => {
    const copy = structuredClone(design);
    (copy[section] as Json[]).find((row) => row[key] === id)!.lifecycle =
      'retired';
    return outsideViewProblem(copy);
  };
  for (const [section, key, id, says] of [
    [
      'fields',
      'fieldId',
      NAME,
      /“Name” of the record that the link “Machine”/u,
    ],
    [
      'relations',
      'relationId',
      relation(MACHINE_OF_JOB),
      /link “Machine” of “Jobs”/u,
    ],
    ['entities', 'entityId', entity(MACHINE), /link “Machine” of “Jobs”/u],
    [
      'relations',
      'relationId',
      relation(MACHINE_OF_TASK),
      /link “Used machine” of the lines “Tasks”/u,
    ],
  ] as const) {
    const problem = without(section, key, id);
    assert.match(problem!.rule, says);
    assert.match(problem!.rule, /Take it off there first/u);
  }
  // A role that does not see the name of a machine changes nothing outside.
  made(usedMachine, withLinks, hide(MACHINE, REMARK));
  made(usedMachine, hide(MACHINE, REMARK), withLinks);
  // Nor does a role that sees only its own records of the linked type.
  const ownMachines = [
    {
      kind: 'addLink',
      entity: entity(MACHINE),
      label: 'Keeper',
      target: entity('party'),
      required: false,
    },
    { ...hide(MACHINE), ownBy: relation(`${MACHINE}_keeper`) },
  ];
  made(usedMachine, withLinks, ...ownMachines);
  made(usedMachine, ...ownMachines, withLinks);
});

test('the form offers a field of a linked record, and proposes what the assistant does', () => {
  const design = made(usedMachine, withLinks);
  const targets = targetsOf(design);
  const offers = customization.changeKindOffers(
    outsideViewKind,
    targets,
  ) as readonly OutsideViewOffer[];
  const at = offers.findIndex((one) => one.now?.title === 'Your jobs');
  const now = offers[at]!.now!;
  const spoken = withLinks(design);
  assert.deepEqual(now.fields, spoken.fields);
  assert.deepEqual(now.lines, spoken.lines);
  const page = renderChangeKindForm(outsideViewKind, targets as never, at);
  assert.match(page, / selected[^>]*>Machine · Name</u);
  assert.match(page, / selected[^>]*>Tasks: Used machine · Name</u);
  const input = customization.changeKindFormInput(
    outsideViewKind,
    offers[at],
    Object.fromEntries([
      ['title', 'Your jobs'],
      ['ownBy', CUSTOMER],
      ...spoken.fields.map((id, n) => [`fields:${String(n + 1)}`, id]),
      ...spoken.lines.map((id, n) => [`lines:${String(n + 1)}`, id]),
      [`stages:${stage(design, 'Done')}`, 'yes'],
    ]) as Record<string, string>,
  );
  assert.deepEqual(
    customization.changeKindMembers(outsideViewKind, input, targets),
    customization.changeKindMembers(
      outsideViewKind,
      { ...spoken, view: now.view },
      targets,
    ),
  );
});

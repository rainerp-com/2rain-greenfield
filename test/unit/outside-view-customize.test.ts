/**
 * OUTSIDE-1: what of a record type somebody outside the company may be shown,
 * as the form, the assistant, the approver and the compiler see it. Every type
 * here is made up in the test; the code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OUTSIDE_VIEW_SURFACE_READER,
  normalizeApplicationPackage,
  outsideTypes,
  outsideViewProblem,
  outsideViewsOf,
} from '../../packages/canonical-model/src/index.js';
import { outsideViewKind } from '../../packages/customization/src/change-kinds/index.js';
import type { OutsideViewOffer } from '../../packages/customization/src/change-kinds/declare-outside-view.js';
import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import * as customization from '../../packages/customization/src/index.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { outsideViewSentences } from '../../packages/customization/src/outside-view-words.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { pageManifest } from '../helpers/first-page-fixture.js';
import {
  ESTIMATE,
  JOB,
  MACHINE,
  TASK,
  entity,
  field,
  hide,
  ownJobs,
  relation,
  shop,
} from '../helpers/role-reads-fixture.js';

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
    stages: [],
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

/**
 * READ-SCOPE-1: what a company may keep from one of its roles, what goes with
 * it, and what is refused because it would still show it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { VersionedNormalizedApplicationPackageSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  ACTION_KEYS,
  compiledRoleReads,
  companyRoleKey,
  declaresRoleReads,
  hiddenWith,
  restrictableRoles,
  roleReadsProblem,
  STAGE_CHANGE_KEYS,
} from '../../packages/canonical-model/src/role-reads.js';
import {
  RoleReadsPatch,
  roleReadsKind,
  roleReadsOffers,
} from '../../packages/customization/src/change-kinds/declare-role-reads.js';
import { startsIn } from '../../packages/postgres-provider/src/former-starting-values.js';
import {
  everyHeldRoleKept,
  rolesShowPrice,
} from '../../packages/runtime/src/role-reads.js';
import { roleReadLines } from '../../packages/customization/src/role-read-words.js';
import {
  bookMachines,
  entity,
  ESTIMATE,
  FEE,
  field,
  hide,
  JOB,
  jobApprovals,
  MACHINE,
  MARGIN,
  ownJobs,
  PRICE,
  relation,
  shop,
  TASK,
  VISIT,
  visitCalendar,
} from '../helpers/role-reads-fixture.js';
import {
  BUDGET,
  budgetField,
  budgetType,
  isBudget,
} from '../helpers/company-budget-fixture.js';
import {
  COMES_FROM,
  LOOKED_UP,
  PERCENT,
  priceShop,
  showItemPrice,
  UP_TO,
} from '../helpers/shown-prices-fixture.js';
import {
  BANDS,
  ITEM_PRICE,
  itemRule,
  JOBS,
  MATERIALS,
  PARTS,
  SELLING,
} from '../helpers/starting-values-fixture.js';

type Row = Record<string, unknown>;
const normal = (authored: Row) =>
  normalizeApplicationPackage(structuredClone(authored) as never);

test('a design without the choice holds nothing new, and taking it off gives the same bytes', () => {
  const plain = shop();
  assert.equal(declaresRoleReads(plain.authored), false);
  assert.equal(compiledRoleReads(normal(plain.authored)), null);
  const off = shop(hide(MACHINE, PRICE), hide(MACHINE));
  assert.equal(off.said, null);
  assert.equal(JSON.stringify(off.authored), JSON.stringify(plain.authored));
});

test('what is worked out from a hidden field is hidden with it', () => {
  const { authored, said } = shop(hide(MACHINE, PRICE));
  assert.equal(said, null);
  assert.deepEqual([...hiddenWith(authored, [PRICE])].sort(), [MARGIN, PRICE]);
  assert.deepEqual(compiledRoleReads(normal(authored)), [
    {
      roleKey: 'technician',
      entityId: entity(MACHINE),
      own: null,
      hiddenFieldIds: [MARGIN, PRICE],
    },
  ]);
});

test('a wide choice follows exact quoted names in the same order as a direct scan', () => {
  const roots = Array.from({ length: 40 }, (_, i) =>
    field('held_' + String(i)),
  );
  const first = roots[0]!;
  const quoted = 'left","right';
  const rows = [
    { fieldId: 'last', from: { expression: { fieldId: 'next' } } },
    { fieldId: 'next', from: ['start', 'last'] },
    { fieldId: 'start', from: { nested: [{ fieldId: first }] } },
    { fieldId: 'key', from: { [first]: 1 } },
    { fieldId: 'longer', from: first + '_part' },
    { fieldId: 'shorter', from: first.slice(0, -1) },
    { fieldId: 'words', from: 'Read "' + first + '" here' },
    { fieldId: 'encoded', from: JSON.stringify({ fieldId: first }) },
    { fieldId: 'other', from: 'free' },
    { fieldId: 'free', from: 'other' },
    { fieldId: 'span', from: ['left', 'right'] },
    { fieldId: 'nothing', from: undefined },
  ];
  const direct = (initial: string[], references: typeof rows) => {
    const hidden = new Set(initial);
    for (let prior = -1; prior !== hidden.size;) {
      prior = hidden.size;
      for (const { fieldId, from } of references) {
        const text = JSON.stringify(from) ?? '';
        if ([...hidden].some((id) => text.includes('"' + id + '"')))
          hidden.add(fieldId);
      }
    }
    return [...hidden];
  };
  const wide = hiddenWith({}, [...roots, quoted], [], rows);
  assert.ok(
    wide.has('last') && wide.has('key'),
    'a dependency or a key was missed',
  );
  assert.ok(
    !wide.has('longer') && !wide.has('shorter'),
    'a partial name counted',
  );
  assert.ok(
    !wide.has('words') && !wide.has('encoded'),
    'escaped quotes changed the answer',
  );
  assert.ok(wide.has('span'), 'a literal name spanning quotes was missed');
  assert.ok(
    !wide.has('other') && !wide.has('free'),
    'an unrelated cycle was hidden',
  );
  // Run on both sides of the small-choice boundary, including crossing
  // it mid-chain, and on different declaration orders.
  for (const length of [0, 1, 7, 8, 9, roots.length]) {
    for (let i = 0; i < rows.length; i++) {
      const order = [...rows.slice(i), ...rows.slice(0, i)];
      const initial = [...roots.slice(0, length), ...(length ? [quoted] : [])];
      assert.deepEqual(
        [...hiddenWith({}, initial, [], order)],
        direct(initial, order),
      );
    }
  }
});

test('own records take the lines of the record with them', () => {
  const { authored, said } = shop(ownJobs);
  assert.equal(said, null);
  const link = relation(`${JOB}_technician`);
  assert.deepEqual(
    compiledRoleReads(normal(authored))!.map(({ own }) => own),
    [
      { kind: 'ownRecordsPlan', relationId: link, entityId: entity(JOB) },
      {
        kind: 'ownRecordsPlan',
        relationId: link,
        entityId: entity(TASK),
        parentRelationId: relation(`${TASK}_parent`),
      },
    ],
  );
});

test('a role with every permission, a built-in field and a link to no person are refused in words', () => {
  assert.deepEqual(
    restrictableRoles(shop().authored).map(({ roleKey }) => roleKey),
    ['mechanic-driver', 'technician'],
  );
  assert.match(
    shop({ ...hide(MACHINE, PRICE), roleKey: 'admin' }).said!,
    /A role with every permission, and the owner, cannot be kept from anything/u,
  );
  assert.match(
    shop(hide('item', field('item_sku'))).said!,
    /Only a field you added to Items? can be hidden/u,
  );
  // BATCH-281: nor the stage of a record, so a report that leaves void papers
  // out (REPORT-OPENS-1) asks nobody for a right to see it.
  assert.match(
    shop(hide(JOB, `northstar.app:derived_state_field.machine.${JOB}`)).said!,
    /Only a field you added to .* can be hidden/u,
  );
  assert.match(
    shop({ ...hide(JOB), ownBy: relation(`${JOB}_machine`) }).said!,
    /Choose a link from Jobs, a record type you built, to a person who can sign in/u,
  );
  assert.match(
    shop(hide(MACHINE)).said!,
    /is kept from nothing on Machines now/u,
  );
});

test('a field a role must fill in cannot be hidden from it', () => {
  assert.match(
    shop(hide(TASK, field(`${TASK}_hours`))).said!,
    /“Hours” cannot be hidden from “Technician”: it must be filled in when a record is added, and this role may add one/u,
  );
});

const button = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make visit',
  source: entity(JOB),
  target: {
    kind: 'create',
    entity: entity(VISIT),
    backLink: relation(`${VISIT}_job`),
    header: [{ from: field(`${JOB}_name`), to: field(`${VISIT}_name`) }],
    repeat: 'once',
  },
};

test('a part that would still show it is named, whichever came last', () => {
  // The record's own name is what every link to it shows.
  assert.match(
    shop(hide(JOB, field(`${JOB}_name`))).said!,
    /“Name” cannot be hidden from “Technician”: the search for records of Jobs would still show it/u,
  );
  // A button that reads the jobs of everybody.
  const first = shop(button, ownJobs);
  assert.match(
    first.said!,
    /“Technician” cannot be kept to its own records of Jobs: a button that makes another record or an invoice \(“Make visit”\) would still show, or use, those of others/u,
  );
  const last = shop(ownJobs, button);
  assert.equal(last.said, first.said);
});

test('a value worked out from another record of the type is refused beside own records', () => {
  const copy = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addField',
        entity: entity(VISIT),
        field: { label: 'Job estimate', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(VISIT),
        value: {
          kind: 'derived',
          fieldId: field(`${VISIT}_job_estimate`),
          expression: {
            kind: 'path',
            relationIds: [relation(`${VISIT}_job`)],
            fieldId: field(`${JOB}_estimate`),
          },
        },
      },
    ],
  };
  assert.match(
    shop(copy, ownJobs).said!,
    /cannot be kept to its own records of Jobs/u,
  );
  // A hidden field only takes such a copy along.
  const { authored, said } = shop(copy, hide(JOB, field(`${JOB}_estimate`)));
  assert.equal(said, null);
  assert.ok(
    hiddenWith(authored, [field(`${JOB}_estimate`)]).has(
      field(`${VISIT}_job_estimate`),
    ),
  );
});

test('a part of a kind nobody has ruled on counts as one that shows it', () => {
  const { authored } = shop(hide(MACHINE, PRICE));
  const later = { ...authored, tomorrow: [{ label: 'New', fieldId: PRICE }] };
  assert.match(
    roleReadsProblem(later)!.rule,
    /another part of the application \(“New”\) would still show it/u,
  );
});

test('an automatic step that may read the record is refused beside a hidden field', () => {
  const { authored } = shop(hide(MACHINE, PRICE));
  const workflow = {
    workflowId: 'tell-somebody',
    grants: {
      operations: [],
      queries: [`northstar.app:query.${MACHINE}_get`],
    },
  };
  assert.match(
    roleReadsProblem({ ...authored, workflows: [workflow] })!.rule,
    /“Purchase price” cannot be hidden from “Technician”: an automatic step may read it and pass it on\. Take that step off first, or leave “Purchase price” visible/u,
  );
});

test('rights add up, company by company; what is not known counts as kept', () => {
  const role = (roleKey: string, legalEntityId: string | null) => ({
    roleKey: `staff-business:${roleKey}:0b0f1c1e-1111-4111-8111-111111111111`,
    legalEntityId,
  });
  const [one, two] = ['company-1', 'company-2'];
  const kept = (
    groups: Parameters<typeof everyHeldRoleKept>[0],
    ...at: string[]
  ) => everyHeldRoleKept(groups, at, (key) => key === 'technician');
  const both = [role('technician', two), role('manager', one)];
  assert.equal(kept([both], two), true, 'a technician where they are one');
  assert.equal(kept([both], one), false, 'a manager where they are one');
  assert.equal(kept([both], one, two), true, 'both at once: the stricter');
  assert.equal(kept([both]), true, 'no company named: the stricter');
  assert.equal(
    kept([[...both, role('foreman', two)]], two),
    false,
    'a second role in the same company lifts it',
  );
  assert.equal(
    kept([[role('technician', null), role('foreman', two)]], one),
    true,
  );
  assert.equal(kept([[]], one), true, 'no role that reads it');
  // An AI employee: its own role and the person's must both be free of it.
  assert.equal(
    kept([[role('manager', one)], [role('technician', one)]], one),
    true,
  );
  assert.equal(kept([], one), false, 'the verifier is nobody');
});

test('the approver reads who no longer sees what, and when it is given back', () => {
  const plain = shop().authored;
  const kept = shop(hide(MACHINE, PRICE), ownJobs).authored;
  const [hidden, own, ...more] = roleReadLines(plain, kept);
  assert.equal(more.length, 0);
  assert.equal(
    hidden,
    'Access change: “Technician” no longer sees “Purchase price” of Machines, nor what is worked out from it: “Margin”. It is gone from pages, lists, search, reports, exports and the assistant, and people with this role cannot fill it in or change it. This holds in the companies where somebody has this role, as soon as it goes live. Nobody has to be given the role again. Rights add up: somebody who has a second role there that reads Machines without this restriction goes on seeing it (a foreman who is also a technician sees everything the foreman sees). Papers and files made earlier stay as they are.',
  );
  assert.match(
    own!,
    /^Access change: “Technician” sees only those records of Jobs, with their lines, that name the signed-in person as “[^”]*Technician[^”]*”\./u,
  );
  assert.deepEqual(roleReadLines(kept, kept), []);
  assert.match(
    roleReadLines(kept, plain).join('\n'),
    /sees “Purchase price”, “Margin” of Machines again[\s\S]*sees all records of Jobs again/u,
  );
});

test('taking off a formula of a hidden field says that its values stay to be seen', () => {
  const { authored } = shop(hide(MACHINE, PRICE));
  const formulas = (authored.derivedDecimals as Row[]).filter(
    ({ fieldId }) => fieldId !== MARGIN,
  );
  assert.match(
    roleReadLines(authored, { ...authored, derivedDecimals: formulas }).join(),
    /“Technician” sees “Margin” of Machines again.* “Margin” keeps the values that were worked out from “Purchase price”, which stays hidden: hide it as well if they are not to be seen\./u,
  );
});

test('the form and the assistant give the same change over listed choices', () => {
  const { authored } = shop(hide(MACHINE, PRICE));
  const offer = roleReadsOffers(authored).find(
    (one) => one.roleKey === 'technician' && one.entity === entity(MACHINE),
  )!;
  assert.deepEqual(offer.hidden, [PRICE]);
  assert.ok(offer.fields.some(({ id }) => id === PRICE));
  const { builder, drafter } = roleReadsKind;
  const fromForm = {
    kind: 'declareRoleReads',
    ...builder.offerInput!(offer),
    hiddenFields: [PRICE],
  };
  assert.deepEqual(RoleReadsPatch.parse(fromForm), hide(MACHINE, PRICE));
  assert.deepEqual(drafter.input.parse(fromForm), hide(MACHINE, PRICE));
  const jobs = roleReadsOffers(authored).find(
    (one) => one.roleKey === 'technician' && one.entity === entity(JOB),
  )!;
  assert.deepEqual(
    jobs.people.map(({ id }) => id),
    [relation(`${JOB}_technician`)],
  );
});

test('a stored role names its version; the company’s own key is read out of it', () => {
  assert.equal(
    companyRoleKey(
      'staff-business:technician:0b0f1c1e-1111-4111-8111-111111111111',
    ),
    'technician',
  );
  assert.equal(companyRoleKey('staff-owner'), 'staff-owner');
});

const costOfMaterial = field(`${MATERIALS}_cost`);
const readsOf = (authored: Row, type: string) =>
  compiledRoleReads(normal(authored))!.find(
    (one) => one.entityId === entity(type),
  );

test('a price made of a cost is shown by a tick, and the mark-up is hidden with the same change', () => {
  const before = priceShop();
  assert.equal(before.said, null);
  const { authored, said } = priceShop(showItemPrice);
  assert.equal(said, null);
  assert.deepEqual(readsOf(authored, PARTS), {
    roleKey: 'technician',
    entityId: entity(PARTS),
    own: null,
    // What starts from the mark-up tells it, but for the price that is shown.
    hiddenFieldIds: [
      ...[COMES_FROM, LOOKED_UP],
      ...[
        SELLING,
        `${SELLING}_comes_from`,
        `${SELLING}_looked_up`,
        field(`${PARTS}_amount`),
      ],
    ].sort(),
    shownFieldIds: [ITEM_PRICE],
  });
  assert.deepEqual(readsOf(authored, BANDS)!.hiddenFieldIds, [UP_TO, PERCENT]);
  const words = roleReadLines(before.authored, authored).join('\n');
  assert.match(
    words,
    /Access change: “Technician” sees “Item price” of [^ ]+ and what is worked out from it \(“Item amount”, “Items total”\), also without the right to see what it is made of\. The cost, the mark-up and the note of where the price came from stay hidden from this role\..* Who sees the mark-up, through another role or once it is given back, does not see the price this way.* If the price ever started from the cost itself, with no mark-up between, it stays hidden\. If it was once made with another mark-up table that this role reads, hide the fields of that table from the role too: until then the price stays hidden\./u,
  );
  assert.match(
    words,
    /“Technician” no longer sees “Cost up to”, “Percent” of Markups/u,
  );
  // Taken back: the price goes, the mark-up stays hidden until it is given back.
  const off = priceShop(showItemPrice, hide(PARTS));
  assert.equal(off.said, null);
  assert.equal(readsOf(off.authored, PARTS)?.shownFieldIds, undefined);
  assert.match(
    roleReadLines(authored, off.authored).join('\n'),
    /“Technician” sees “Item price” of [^ ]+ only with the right to see what it is made of again/u,
  );
});

test('only a price with a mark-up between can be shown, and only while the mark-up is hidden', () => {
  // The evidence, and a price that is made of no mark-up, are not offered.
  const { authored } = priceShop(showItemPrice);
  const offer = roleReadsOffers(authored).find(
    (one) => one.roleKey === 'technician' && one.entity === entity(PARTS),
  )!;
  assert.deepEqual(offer.prices.map(({ id }) => id).sort(), [
    ITEM_PRICE,
    SELLING,
  ]);
  assert.deepEqual(offer.shown, [ITEM_PRICE]);
  for (const id of [COMES_FROM, field(`${PARTS}_quantity`)])
    assert.match(
      priceShop({ ...hide(PARTS), shownPrices: [id] }).said!,
      /Only a price that starts from a cost with a mark-up can be shown without the cost/u,
    );
  assert.match(
    priceShop({ ...showItemPrice, hiddenFields: [ITEM_PRICE] }).said!,
    /it is hidden from this role as well\. Choose one of the two/u,
  );
  // The cost of a material is one this role sees.
  assert.match(
    priceShop({ ...hide(PARTS), shownPrices: [SELLING] }).said!,
    /it starts from “Cost”, which this role sees, and with both the mark-up could be worked out/u,
  );
  // The mark-up given back while the price is shown.
  assert.match(
    priceShop(showItemPrice, hide(BANDS)).said!,
    /“Item price” cannot be shown to “Technician” without the cost: with “Cost up to” of Markups the role could work the cost out\. Hide that from the role too, or take the price from the role first/u,
  );
  // The rule changed so that the price is the cost itself, or may be it.
  const { markUp, atLeast, ...plain } = itemRule;
  assert.match(
    priceShop(showItemPrice, plain).said!,
    /“Item price” cannot be shown to “Technician” without the cost: it may be exactly “Standard cost[^”]*”, with no mark-up between/u,
  );
  assert.match(
    priceShop(showItemPrice, {
      ...plain,
      markUp,
      atLeast: itemRule.from,
    }).said!,
    /it may be exactly “Standard cost/u,
  );
  assert.ok(atLeast);
  // Taken off: the price stays shown, and what was hidden stays hidden.
  const off = priceShop(showItemPrice, {
    kind: 'declareStartingValue',
    entity: entity(PARTS),
    fieldId: ITEM_PRICE,
    remove: 'yes',
  });
  assert.equal(off.said, null);
  assert.deepEqual(readsOf(off.authored, PARTS)!.shownFieldIds, [ITEM_PRICE]);
});

test('a hidden field that a price starts from takes the price and its evidence with it', () => {
  const { authored, said } = priceShop(hide(MATERIALS, costOfMaterial));
  assert.equal(said, null);
  assert.deepEqual(
    readsOf(authored, PARTS)!.hiddenFieldIds,
    [
      SELLING,
      `${SELLING}_comes_from`,
      `${SELLING}_looked_up`,
      field(`${PARTS}_amount`),
    ].sort(),
  );
  assert.deepEqual(readsOf(authored, JOBS)!.hiddenFieldIds, [
    field(`${JOBS}_parts_total`),
  ]);
  // With the tick the price is back, its evidence and the cost are not.
  const shown = priceShop(hide(MATERIALS, costOfMaterial), {
    ...hide(PARTS),
    shownPrices: [SELLING],
  });
  assert.equal(shown.said, null);
  const now = readsOf(shown.authored, PARTS)!;
  assert.ok(!now.hiddenFieldIds.includes(SELLING));
  assert.ok(!now.hiddenFieldIds.includes(field(`${PARTS}_amount`)));
  assert.ok(now.hiddenFieldIds.includes(`${SELLING}_comes_from`));
  assert.deepEqual(readsOf(shown.authored, JOBS)!.hiddenFieldIds, [
    field(`${JOBS}_items_total`),
  ]);
  // A rule of an older release says what its price may be a plain copy of.
  const [former] = startsIn(
    JSON.parse(JSON.stringify(normal(authored))) as never,
  ).filter(({ fieldId }) => fieldId === SELLING);
  assert.ok(former!.from.includes(costOfMaterial));
  assert.ok(!former!.copies.includes(costOfMaterial));
});

test('every key of an action and of a stage change is ruled on, and a new one is refused', () => {
  // The language itself says which keys there are.
  type Node = { readonly def: Record<string, unknown>; readonly shape?: Row };
  const bare = (node: Node): Node => {
    const { type, innerType, in: into } = node.def;
    return innerType && type !== 'array'
      ? bare(innerType as Node)
      : type === 'pipe'
        ? bare(into as Node)
        : node;
  };
  const shapes = (node: Node): Row[] => {
    const one = bare(node);
    return one.def.type === 'union'
      ? (one.def.options as Node[]).flatMap(shapes)
      : [one.shape!];
  };
  const element = (node: unknown) => bare(node as Node).def.element as Node;
  const keys = (node: Node) =>
    [...new Set(shapes(node).flatMap((shape) => Object.keys(shape)))].sort();
  const language = VersionedNormalizedApplicationPackageSchema.options.at(-1)!
    .shape as unknown as Row;
  assert.deepEqual(
    Object.keys(ACTION_KEYS).sort(),
    keys(element(language.operations)),
  );
  assert.deepEqual(
    Object.keys(STAGE_CHANGE_KEYS).sort(),
    [
      ...new Set(
        shapes(element(language.stateMachines)).flatMap((shape) =>
          keys(element(shape.transitions)),
        ),
      ),
    ].sort(),
  );
  // One written tomorrow, which names nothing.
  const { authored } = shop(ownJobs, hide(MACHINE, PRICE));
  const withKey = (local: string) => ({
    ...authored,
    operations: (authored.operations as Row[]).map((one) =>
      one.operationId === `northstar.app:operation.${local}_update`
        ? { ...one, tomorrow: { kind: 'new' } }
        : one,
    ),
  });
  assert.match(roleReadsProblem(withKey(JOB))!.rule, /to its own records/u);
  assert.match(roleReadsProblem(withKey(MACHINE))!.rule, /may still show it/u);
  assert.equal(roleReadsProblem(authored), null);
});

test('approvals stand beside both choices; what reaches further is refused by its place', () => {
  assert.equal(
    shop(...jobApprovals, { ...ownJobs, hiddenFields: [ESTIMATE] }).said,
    null,
  );
  assert.equal(shop(ownJobs, ...jobApprovals).said, null);
  assert.equal(shop(...visitCalendar, hide(VISIT, FEE)).said, null);
  assert.match(
    shop(bookMachines, {
      ...hide(VISIT),
      ownBy: relation(`${VISIT}_job`),
    }).said!,
    /Choose a link from Visits/u,
  );
});

test('an automatic step that reads a total worked out from a hidden field is refused too', () => {
  const total = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(MACHINE),
    value: {
      kind: 'total',
      label: 'Estimates',
      relationId: relation(`${JOB}_machine`),
      aggregandFieldId: ESTIMATE,
    },
  };
  const { authored, said } = shop(total, hide(JOB, ESTIMATE));
  assert.equal(said, null);
  const workflow = {
    workflowId: 'tell-somebody',
    grants: { operations: [], queries: [`northstar.app:query.${MACHINE}_get`] },
  };
  assert.match(
    roleReadsProblem({ ...authored, workflows: [workflow] })!.rule,
    /“Estimate” cannot be hidden from “Technician”: an automatic step may read it and pass it on/u,
  );
});

test('a role that something is kept from is taken off only after that is given back', () => {
  const { authored } = shop(hide(MACHINE, PRICE));
  const all = (authored.staffRoles as Row[]).map((role) =>
    role.roleKey === 'technician'
      ? { ...role, applicationPermissions: 'all' }
      : role,
  );
  assert.match(
    roleReadsProblem({ ...authored, staffRoles: all })!.rule,
    /Something of Machines is kept from the role “Technician”, or shown to it alone\. Give that back first/u,
  );
});

test('a price shown on the own records of one role is not shown on everybody’s through another', () => {
  const own = {
    kind: 'ownRecordsPlan',
    entityId: entity(PARTS),
    relationId: relation(`${JOBS}_technician`),
  } as const;
  const entry = (roleKey: string, more: object) => ({
    roleKey,
    entityId: entity(PARTS),
    hiddenFieldIds: [],
    own: null,
    ...more,
  });
  const ofType = [
    entry('technician', { own, shownFieldIds: [ITEM_PRICE] }),
    entry('helper', { own }),
    entry('planner', {
      own: { ...own, relationId: relation(`${JOBS}_planner`) },
    }),
    entry('foreman', { shownFieldIds: [ITEM_PRICE] }),
  ];
  const shows = (...roles: string[]) =>
    rolesShowPrice(ofType, ITEM_PRICE, roles);
  assert.equal(shows('technician'), true);
  assert.equal(shows('technician', 'helper'), true);
  assert.equal(
    shows('technician', 'planner'),
    false,
    'the jobs they plan are other jobs',
  );
  assert.equal(shows('technician', 'clerk'), false, 'a clerk reads them all');
  assert.equal(shows('clerk'), false);
  assert.equal(shows('clerk', 'foreman'), true);
  assert.equal(shows(), false);
});

test('a budget: an amount may be hidden from a role, its own rows alone may not stand beside it', () => {
  const amount = budgetType();
  // An amount a role must fill in cannot be hidden from it.
  (amount.fields as { required?: boolean }[])[2]!.required = false;
  const hidden = shop(amount, isBudget, {
    ...hide('custom_budget_row', budgetField('amount')),
  });
  assert.equal(hidden.said, null);
  const planner = {
    kind: 'addLink',
    entity: BUDGET,
    label: 'Planner',
    target: entity('party'),
    required: false,
  };
  const own = {
    ...hide('custom_budget_row'),
    ownBy: relation('custom_budget_row_planner'),
  };
  assert.equal(shop(amount, planner, own).said, null);
  // In either order: a part of a budget would read as all of it.
  assert.ok(shop(amount, planner, isBudget, own).said);
});

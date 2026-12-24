/**
 * READ-SCOPE-1: what a company may keep from one of its roles, what goes with
 * it, and what is refused because it would still show it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledRoleReads,
  companyRoleKey,
  declaresRoleReads,
  hiddenWith,
  restrictableRoles,
  roleReadsProblem,
} from '../../packages/canonical-model/src/role-reads.js';
import {
  RoleReadsPatch,
  roleReadsKind,
  roleReadsOffers,
} from '../../packages/customization/src/change-kinds/declare-role-reads.js';
import { everyHeldRoleKept } from '../../packages/runtime/src/role-reads.js';
import { roleReadLines } from '../../packages/customization/src/role-read-words.js';
import {
  entity,
  field,
  hide,
  JOB,
  MACHINE,
  MARGIN,
  ownJobs,
  PRICE,
  relation,
  shop,
  TASK,
  VISIT,
} from '../helpers/role-reads-fixture.js';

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

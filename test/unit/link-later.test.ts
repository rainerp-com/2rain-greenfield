/**
 * LINK-SET-LATER S3: "May be changed later" in Customize, the kinds of thing
 * that rest on a link, and what closes one. A distributor's order and a repair
 * shop's job (test words only, rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  laterLinkOf,
  laterLinks,
  LINK_LATER_OPERATION_READER,
  LINK_RESTS,
} from '../../packages/canonical-model/src/link-later.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { linkLaterSentences } from '../../packages/customization/src/apply/declare-link-later.js';
import * as customization from '../../packages/customization/src/index.js';
import { linkLaterKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  BILL,
  JOB,
  NS,
  ORDER,
  relation,
  state,
} from '../helpers/part-pairs-company.js';
import { partOf, tryParts } from '../helpers/part-pairs-run.js';
import { mayChange } from '../helpers/link-later-world.js';

type Json = Record<string, unknown>;
const parts = tryParts(
  ['stage.plain', 'books.bill', 'raise.bill', 'raise.once', 'role.new'].map(
    partOf,
  ),
);
assert.equal(parts.stage, 'worked', parts.said);
const base = parts.authored!;
const apply = (...patches: unknown[]) =>
  customization.applyCustomizationPatches(
    base,
    patches as customization.CustomizationPatch[],
  );
const done = (...patches: unknown[]): Json => {
  const applied = apply(...patches);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const refused = (...patches: unknown[]): string => {
  const applied = apply(...patches);
  assert.equal(
    applied.status,
    'refused',
    JSON.stringify(applied).slice(0, 300),
  );
  return (applied as { message: string }).message;
};
const action = (design: Json, link: string) =>
  (design.operations as Json[]).find(
    (one) => one.operationId === `${NS}:operation.${link}`,
  );

test('several links in one change, with stages, by the right to edit', () => {
  const design = done(
    mayChange(JOB, ['customer', 'worker'], {
      stages: [state(`${JOB}_open`)],
    }),
  );
  assert.deepEqual(
    laterLinks(design).map((one) => one.relationId),
    [relation(`${JOB}_customer`), relation(`${JOB}_worker`)],
  );
  const set = action(design, `${JOB}_set_customer`)!;
  assert.equal(set.confirmation, 'humanRequired');
  assert.deepEqual(
    set.permission,
    action(design, `${JOB}_update`)!.permission,
    'the right to edit, and no other',
  );
  assert.ok(JSON.stringify(set.precondition).includes(state(`${JOB}_open`)));
  assert.match(
    refused(
      mayChange(JOB, ['worker'], { stages: [state(`${JOB}_under_way`)] }),
    ),
    /Choose stages of Jobs in which it can be edited: Open\./u,
  );
});

test('off keeps the records and retires the action; on brings it back', () => {
  const on = mayChange(ORDER, ['customer']);
  const off = { ...on, change: 'no' };
  const design = done(on, off);
  assert.deepEqual(laterLinks(design), []);
  assert.equal(action(design, `${ORDER}_set_customer`)!.lifecycle, 'retired');
  assert.deepEqual(
    laterLinks(done(on, off, on)).map((one) => one.operationId),
    [`${NS}:operation.${ORDER}_set_customer`],
  );
  assert.match(refused(off), /nothing to take off/u);
  assert.match(refused(on, on), /already/u);
});

test('the kinds come from what the design says of the link', () => {
  const design = done(mayChange(ORDER, ['customer']));
  assert.deepEqual(
    laterLinkOf(design, relation(`${ORDER}_customer`)).asks,
    LINK_RESTS,
    'whoever is billed: everything done for him',
  );
  // The worker of a job is only shown: nothing is asked for it.
  assert.deepEqual(laterLinkOf(design, relation(`${JOB}_worker`)).asks, []);
});

test('a link of posted papers, and one a button writes, never change', () => {
  assert.match(
    refused(mayChange(BILL, ['customer'])),
    /cannot change on a saved record: what is posted in the books names it/u,
  );
  assert.match(
    refused(mayChange(JOB, ['order'])),
    /a button writes it, and it says where the record came from/u,
  );
  assert.match(
    refused(mayChange(`${ORDER}_lines`, ['product'])),
    /not one of its lines/u,
  );
});

test('a use nobody has ruled on closes the link', () => {
  const design = structuredClone(base) as Json;
  design.futureThings = [{ goesBy: relation(`${ORDER}_customer`) }];
  const { classification, mayChange: may } = laterLinkOf(
    design,
    relation(`${ORDER}_customer`),
  );
  assert.equal(classification.decision, 'unclassified');
  assert.equal(may, false);
});

test('a part that comes later and fixes the link is refused by name', () => {
  const on = mayChange(JOB, ['order']);
  // The button that writes the order of a job is not there yet.
  const before = tryParts(['stage.plain'].map(partOf)).authored!;
  const chain = [on] as unknown as customization.CustomizationPatch[];
  const applied = customization.applyCustomizationPatches(before, chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const raise = tryParts(['raise.once'].map(partOf)).chain.at(-1)!;
  const said = customization.applyCustomizationPatches(before, [
    ...chain,
    raise,
  ]);
  assert.equal(said.status, 'refused');
  assert.match(
    (said as { message: string }).message,
    /“Order” may be changed on saved records now, and with this change it could not: a button writes it/u,
  );
});

test('the approver reads who, when, what follows and what refuses', () => {
  const design = done(
    mayChange(ORDER, ['customer'], { stages: [state(`${ORDER}_draft`)] }),
  );
  const said = linkLaterSentences(base, design).join('\n');
  assert.match(said, /“Customer” of Orders may be changed on a saved record/u);
  assert.match(said, /by whoever may edit Orders, while it is Draft/u);
  assert.match(said, /it goes to another record and is never left empty/u);
  assert.match(
    said,
    /The assistant, an import, an automation and a company rule cannot/u,
  );
  assert.match(
    said,
    /once a button made it out of another record .*, it is billed/u,
  );
  assert.deepEqual(linkLaterSentences(base, base), []);
});

test('an older runtime refuses the release, and other designs keep their bytes', () => {
  const floor = (design: Json) =>
    Math.max(
      ...postingOperationReaderFloors(
        normalizeApplicationPackage(structuredClone(design) as never),
      ),
    );
  assert.ok(
    floor(done(mayChange(ORDER, ['customer']))) >= LINK_LATER_OPERATION_READER,
  );
  assert.ok(floor(base) < LINK_LATER_OPERATION_READER);
  assert.ok(!JSON.stringify(base).includes('"later"'));
});

test('the form and the assistant propose the same change', () => {
  const definition = normalizeApplicationPackage(
    structuredClone(base) as never,
  );
  const targets = customization.customizationTargets(definition as never);
  const offers = customization.changeKindOffers(linkLaterKind, targets);
  const offer = offers.find(
    (one) => (one as { entityId: string }).entityId === `${NS}:entity.${JOB}`,
  );
  assert.ok(offer, 'jobs are offered');
  assert.deepEqual(
    (offer as { links: { label: string }[] }).links
      .map((one) => one.label)
      .sort(),
    ['Customer', 'Unit', 'Worker'],
    'the order is written by a button and is not offered',
  );
  const input = customization.changeKindFormInput(linkLaterKind, offer, {
    [`links:${relation(`${JOB}_customer`)}`]: 'yes',
    change: 'yes',
  });
  const members = customization.changeKindMembers(
    linkLaterKind,
    input,
    targets,
  );
  assert.deepEqual(members, [
    { ...mayChange(JOB, ['customer']), stages: [], notFor: [] },
  ]);
  done(...members);
});

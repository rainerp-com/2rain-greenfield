/**
 * OTHER-NAMES-1: rows of a type are other names of a record, or words that mean
 * the same, as Customize, the compiler and the drafter see it. Without the part
 * a design is what it was. The types are a made-up kennel's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindOtherNames,
  MOST_OTHER_TEXTS,
  OTHER_NAMES_OPERATION_READER,
  otherNameProblem,
  otherTexts,
} from '../../packages/canonical-model/src/other-names.js';
import {
  otherNamesKind,
  otherNamesOffers,
  otherNamesSentences,
} from '../../packages/customization/src/change-kinds/declare-other-names.js';
import * as customization from '../../packages/customization/src/index.js';
import { applyChain, authoredWith } from '../helpers/change-history-fixture.js';
import {
  entity,
  field,
  HARNESS,
  HARNESS_NAMES,
  kennelTypes,
  link,
  named,
  SAME_WORDS,
  TRAIL,
  WORDS,
} from '../helpers/other-names-types.js';

type Json = Record<string, unknown>;
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...kennelTypes(), ...chain]);
  assert.equal(
    outcome.status,
    'refused',
    JSON.stringify(outcome).slice(0, 200),
  );
  return outcome as { code: string; message: string };
};
const local = HARNESS_NAMES.replace('custom_', '');

test('turned on it makes an ordinary list of names; off and on, the same one', () => {
  const before = authoredWith(kennelTypes());
  const on = authoredWith([...kennelTypes(), named(HARNESS)]);
  const entry = {
    entityId: entity(local),
    thingRelationId: link(`${local}_harness`),
    nameFieldId: field(`${local}_other_name`),
  };
  assert.deepEqual(on.otherNames, [entry]);
  const none = { ...named(HARNESS), names: 'none' };
  const off = authoredWith([...kennelTypes(), named(HARNESS), none]);
  assert.equal(off.otherNames, undefined);
  assert.equal(
    (off.entities as Json[]).length,
    (before.entities as Json[]).length + 1,
    'the names that were written stay',
  );
  assert.deepEqual(
    authoredWith([...kennelTypes(), named(HARNESS), none, named(HARNESS)]),
    on,
  );
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(!floors(before).includes(OTHER_NAMES_OPERATION_READER));
  assert.ok(floors(on).includes(OTHER_NAMES_OPERATION_READER));
});

test('a type that is called something else later keeps its names', () => {
  const written = otherNamesKind.writes!(
    named(HARNESS) as never,
    authoredWith(kennelTypes()) as never,
  );
  const authored = authoredWith(kennelTypes());
  for (const one of authored.entities as Json[])
    if (one.entityId === HARNESS) one.label = 'Straps';
  const at = applyChain([written as never], authored as never);
  assert.ok(at.status === 'applied', JSON.stringify(at).slice(0, 300));
  assert.deepEqual(
    at.authored.otherNames,
    authoredWith([...kennelTypes(), named(HARNESS)]).otherNames,
  );
});

test('names stand in the companies their records do', () => {
  const on = authoredWith([
    ...kennelTypes(),
    named(HARNESS),
    named(TRAIL),
    SAME_WORDS,
  ]);
  const ownership = Object.fromEntries(
    (on.entities as Json[]).map((one) => [one.entityId, one.companyOwnership]),
  );
  assert.equal(ownership[entity(local)], 'entityOwned');
  assert.notEqual(ownership[entity('other_names_of_trail')], 'entityOwned');
  assert.notEqual(ownership[`northstar.app:entity.${WORDS}`], 'entityOwned');
  const words = bindOtherNames(on).filter(({ thing }) => thing === null);
  assert.deepEqual(
    words.map(({ entityId }) => entityId),
    [`northstar.app:entity.${WORDS}`],
  );
  // A name of one company on a record of all would tell the others of it.
  const crossed = structuredClone(on);
  for (const one of crossed.relations as Json[])
    if (one.relationId === link(`${local}_harness`))
      (one.targetEntity as Json).targetId = TRAIL;
  assert.equal(otherNameProblem(on), null);
  assert.equal(otherNameProblem(crossed)?.entityId, entity(local));
});

test('a list the company has already can hold them', () => {
  const from = link('nickname_harness');
  const on = authoredWith([...kennelTypes(), named(HARNESS, { from })]);
  assert.deepEqual(on.otherNames, [
    {
      entityId: entity('nickname'),
      thingRelationId: from,
      nameFieldId: field('nickname_name'),
    },
  ]);
  assert.match(
    refused(named(TRAIL, { from })).message,
    /Choose a listed list of names/u,
  );
  // A walk may be without a harness, so it is no name of one.
  assert.match(
    refused(named(HARNESS, { from: link('walk_harness') })).message,
    /a link that every one of its records must have/u,
  );
});

test('what would change nothing, or cannot be, is refused in words', () => {
  assert.match(
    refused(named(HARNESS), named(HARNESS)).message,
    /other names already/u,
  );
  assert.match(refused(SAME_WORDS, SAME_WORDS).message, /already/u);
  assert.match(
    refused({ ...named(HARNESS), names: 'none' }).message,
    /no other names/u,
  );
  // The aliases of an item are its other names already.
  const item = refused(named('northstar.app:entity.item'));
  assert.equal(item.code, 'CUSTOMIZE_OTHER_NAMES_INVALID');
  assert.match(item.message, /other names already/u);
  assert.match(
    refused(named(HARNESS), named(entity(local))).message,
    /its own records are names/u,
  );
});

test('every type is offered, ours too, and what is on can be taken off', () => {
  const offers = otherNamesOffers(
    authoredWith([...kennelTypes(), named(TRAIL)]),
  );
  const of = (entityId: string | undefined) =>
    offers.find((one) => one.entityId === entityId);
  assert.equal(of(undefined)?.names, 'on');
  assert.equal(of(TRAIL)?.names, 'none');
  assert.equal(of('northstar.app:entity.party')?.names, 'on');
  assert.equal(of('northstar.app:entity.item'), undefined);
  assert.deepEqual(of(HARNESS)?.from, [
    { id: link('nickname_harness'), label: 'Nickname, by its Name' },
  ]);
});

test('the approver reads who finds what, and who does not', () => {
  const from = authoredWith(kennelTypes());
  const to = authoredWith([...kennelTypes(), named(HARNESS), SAME_WORDS]);
  const said = otherNamesSentences(from, to).join('\n');
  assert.match(said, /another name of one record of “Harness”/u);
  assert.match(said, /asked which one is meant/u);
  assert.match(said, /learns nothing by them/u);
  assert.match(said, /skid steer = compact loader/u);
  assert.match(otherNamesSentences(to, from).join('\n'), /no longer found/u);
  assert.deepEqual(otherNamesSentences(to, to), []);
});

test('whole words are changed for others that mean the same', () => {
  const list = ['skid steer = skidsteer = compact loader', 'Pick-up; ute'];
  assert.deepEqual(otherTexts('SkidSteer', list), ['compact loader']);
  assert.deepEqual(otherTexts('skid steer bucket', list), [
    'compact loader bucket',
  ]);
  assert.deepEqual(otherTexts('pick-up', list), ['ute']);
  assert.deepEqual(otherTexts('skid', list), [], 'half a word is no word');
  assert.deepEqual(otherTexts('computer', list), []);
  assert.deepEqual(otherTexts('ute skidsteer', list), [
    'Pick-up skidsteer',
    'ute compact loader',
    'Pick-up compact loader',
  ]);
  assert.deepEqual(otherTexts('alone', ['alone', '= alone =']), []);
  // A long text beside a long list: each word is folded once (seconds before).
  const long = Array.from({ length: 40 }, (_, at) => `in${String(at)}`).join(
    ' ',
  );
  const rows = Array.from(
    { length: 200 },
    (_, at) => `alpha${String(at)} = beta${String(at)} = gamma ${String(at)}`,
  );
  const from = process.cpuUsage().user;
  for (let look = 0; look < 20; look += 1)
    assert.deepEqual(otherTexts(`${long} beta7`, rows).length, 2);
  assert.ok(process.cpuUsage().user - from < 2_000_000);
  const many = Array.from({ length: 40 }, (_, at) => `word${String(at)}`);
  assert.equal(otherTexts('word1', [many.join('=')]).length, MOST_OTHER_TEXTS);
});

test('the form and the drafter give the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      structuredClone(authoredWith(kennelTypes())) as never,
    ) as never,
  );
  const offer = customization
    .changeKindOffers(otherNamesKind, targets)
    .find((one) => (one as { entityId?: string }).entityId === HARNESS);
  const input = customization.changeKindFormInput(otherNamesKind, offer, {
    from: '',
  });
  assert.deepEqual(input, named(HARNESS));
  const [built] = customization.changeKindMembers(
    otherNamesKind,
    input,
    targets,
  );
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOtherNames'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-other-names',
      next() {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'People call our harnesses by many names',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

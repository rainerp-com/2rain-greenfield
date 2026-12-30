/**
 * PARTNER-CODES-1: rows of a type are the codes of a partner, as Customize, the
 * compiler and the drafter see it. Without the part a design is what it was.
 * The types are a made-up garden's; the block knows none by name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindPartnerCodes,
  PARTNER_CODE_OPERATION_READER,
  partnerCodeKey,
  partnerCodeProblem,
} from '../../packages/canonical-model/src/partner-codes.js';
import {
  partnerCodesKind,
  partnerCodesOffers,
  partnerCodesSentences,
} from '../../packages/customization/src/change-kinds/declare-partner-codes.js';
import * as customization from '../../packages/customization/src/index.js';
import { applyChain, authoredWith } from '../helpers/change-history-fixture.js';
import {
  entity,
  field,
  gardenTypes,
  link,
  NO_CODES,
  TAGS_ARE_CODES,
} from '../helpers/partner-codes-types.js';

type Json = Record<string, unknown>;
const TAG = entity('tag');
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...gardenTypes(), ...chain]);
  assert.equal(
    outcome.status,
    'refused',
    JSON.stringify(outcome).slice(0, 200),
  );
  return outcome as { code: string; message: string };
};

test('rows become codes, change, and are ordinary rows again without a trace', () => {
  const before = authoredWith(gardenTypes());
  const on = authoredWith([...gardenTypes(), TAGS_ARE_CODES]);
  assert.deepEqual(on.partnerCodes, [
    {
      entityId: TAG,
      partnerRelationId: link('tag_grower'),
      thingRelationId: link('tag_bulb'),
      codeFieldId: field('tag_mark'),
      wordsFieldId: field('tag_their_words'),
    },
  ]);
  const rest = { ...on };
  delete rest.partnerCodes;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  const { words: _words, ...bare } = TAGS_ARE_CODES;
  void _words;
  const [changed] = authoredWith([...gardenTypes(), TAGS_ARE_CODES, bare])
    .partnerCodes as Json[];
  assert.equal(changed!.wordsFieldId, undefined);
  assert.deepEqual(
    authoredWith([...gardenTypes(), TAGS_ARE_CODES, NO_CODES]),
    before,
  );
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(!floors(before).includes(PARTNER_CODE_OPERATION_READER));
  assert.equal(Math.max(...floors(on)), PARTNER_CODE_OPERATION_READER);
});

test('what cannot be codes, or would change nothing, is refused in words', () => {
  assert.match(
    refused(TAGS_ARE_CODES, TAGS_ARE_CODES).message,
    /in this way already/u,
  );
  assert.match(refused(NO_CODES).message, /no codes of a partner/u);
  const same = refused({ ...TAGS_ARE_CODES, thing: TAGS_ARE_CODES.partner });
  assert.equal(same.code, 'CUSTOMIZE_PARTNER_CODES_INVALID');
  assert.match(same.message, /are two links/u);
  // A bed may be without a grower, so not every row would say whose it is.
  assert.match(
    refused({
      ...TAGS_ARE_CODES,
      entity: entity('bed'),
      partner: link('bed_grower'),
      thing: link('bed_bulb'),
      code: field('bed_name'),
      words: undefined,
    }).message,
    /two links that every one/u,
  );
  assert.match(
    refused({
      ...TAGS_ARE_CODES,
      code: field('tag_their_words'),
      words: undefined,
    }).message,
    /a text for the code that every one/u,
  );
  // The compiler asks the same question of a design written by hand.
  const base = authoredWith([...gardenTypes(), TAGS_ARE_CODES]);
  const [one] = base.partnerCodes as Json[];
  assert.equal(partnerCodeProblem(base), null);
  assert.equal(
    partnerCodeProblem({
      ...base,
      partnerCodes: [{ ...one, thingRelationId: link('bed_bulb') }],
    })?.entityId,
    TAG,
  );
});

test('only types that can be codes are offered, and one that is can be taken off', () => {
  const ways = (def: Json) =>
    partnerCodesOffers(def)
      .filter(({ entityId }) => entityId.includes('custom_'))
      .map(({ entityId, codes }) => [entityId, codes]);
  assert.deepEqual(ways(authoredWith(gardenTypes())), [[TAG, 'on']]);
  assert.deepEqual(ways(authoredWith([...gardenTypes(), TAGS_ARE_CODES])), [
    [TAG, 'on'],
    [TAG, 'none'],
  ]);
});

test('where a record names the partner is known for every type', () => {
  const [bound] = bindPartnerCodes(
    authoredWith([...gardenTypes(), TAGS_ARE_CODES]),
  );
  assert.equal(bound!.partner.entityId, entity('grower'));
  assert.equal(bound!.thing.fieldId, field('bulb_name'));
  assert.equal(bound!.asksMore, false);
  assert.deepEqual(
    bound!.names.filter(({ kind }) => kind === 'link').map(({ id }) => id),
    [link('bed_grower'), link('crate_grower'), link('tag_grower')],
  );
});

test('capitals, spaces and signs nobody sees make no other code; a dash does', () => {
  assert.equal(partnerCodeKey(' hx-9\u200b '), partnerCodeKey('HX - 9'));
  assert.equal(partnerCodeKey('ＨＸ-9'), partnerCodeKey('hx-9'));
  assert.notEqual(partnerCodeKey('HX-9'), partnerCodeKey('HX9'));
});

test('the approver reads what is found, what is refused and that no right is given', () => {
  const from = authoredWith(gardenTypes());
  const to = authoredWith([...gardenTypes(), TAGS_ARE_CODES]);
  const [sentence, ...more] = partnerCodesSentences(from, to);
  assert.deepEqual(more, []);
  assert.match(sentence!, /One code of one Grower stands for one Bulb/u);
  assert.match(sentence!, /learns of neither/u);
  assert.match(sentence!, /Nobody gets a new right/u);
  assert.match(partnerCodesSentences(to, from)[0]!, /ordinary records again/u);
  assert.deepEqual(partnerCodesSentences(to, to), []);
});

test('the form and the drafter give the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      structuredClone(authoredWith(gardenTypes())) as never,
    ) as never,
  );
  const offer = customization
    .changeKindOffers(partnerCodesKind, targets)
    .find((one) => (one as { entityId: string }).entityId === TAG);
  const {
    kind: _kind,
    entity: _entity,
    codes: _codes,
    ...chosen
  } = TAGS_ARE_CODES;
  void [_kind, _entity, _codes];
  const input = customization.changeKindFormInput(
    partnerCodesKind,
    offer,
    chosen,
  );
  assert.deepEqual(input, TAGS_ARE_CODES);
  const [built] = customization.changeKindMembers(
    partnerCodesKind,
    input,
    targets,
  );
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declarePartnerCodes'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-partner-codes',
      next() {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Find bulbs by the numbers a grower has for them',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

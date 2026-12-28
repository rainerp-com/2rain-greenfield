/**
 * SCAN-1: which record types have codes to scan, as Customize, the compiler
 * and the drafter see it. Without the part a design is what it was. "Plain" is
 * a type made up for the test: the block knows no type by name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindRecordCodes,
  RECORD_CODE_OPERATION_READER,
  recordCodeProblem,
} from '../../packages/canonical-model/src/record-codes.js';
import {
  recordCodesKind,
  recordCodesOffers,
  recordCodesSentences,
} from '../../packages/customization/src/change-kinds/declare-record-codes.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  applyChain,
  authoredWith,
  LINES,
  NS,
  ORDER,
  orderTypes,
  PLAIN,
} from '../helpers/change-history-fixture.js';

type Json = Record<string, unknown>;
const has = (entity: string, codes = 'addAndMake'): Json => ({
  kind: 'declareRecordCodes',
  entity,
  codes,
});
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...orderTypes(), ...chain]);
  assert.equal(
    outcome.status,
    'refused',
    JSON.stringify(outcome).slice(0, 200),
  );
  return outcome as { code: string; message: string };
};

test('a type has codes, in one way or the other, and none again without a trace', () => {
  const before = authoredWith(orderTypes());
  const on = authoredWith([...orderTypes(), has(PLAIN)]);
  assert.deepEqual(on.recordCodes, [{ entityId: PLAIN, makes: true }]);
  const rest = { ...on };
  delete rest.recordCodes;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  assert.deepEqual(
    authoredWith([...orderTypes(), has(PLAIN), has(PLAIN, 'add')]).recordCodes,
    [{ entityId: PLAIN, makes: false }],
  );
  assert.deepEqual(
    authoredWith([...orderTypes(), has(PLAIN), has(PLAIN, 'none')]),
    before,
  );
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(!floors(before).includes(RECORD_CODE_OPERATION_READER));
  assert.equal(Math.max(...floors(on)), RECORD_CODE_OPERATION_READER);
});

test('what cannot have codes, or would change nothing, is refused in words', () => {
  assert.match(refused(has(PLAIN), has(PLAIN)).message, /already have codes/u);
  assert.match(refused(has(PLAIN, 'none')).message, /have no codes/u);
  const lines = refused(has(LINES));
  assert.equal(lines.code, 'CUSTOMIZE_RECORD_CODES_INVALID');
  assert.match(lines.message, /no page of its own/u);
  // The compiler asks the same question of a design written by hand.
  const base = authoredWith(orderTypes());
  assert.equal(
    recordCodeProblem({
      ...base,
      recordCodes: [{ entityId: LINES, makes: true }],
    })?.entityId,
    LINES,
  );
});

test('every type with a page and an edit is offered, built in or made up', () => {
  const offered = recordCodesOffers(authoredWith(orderTypes()));
  const types = new Set(offered.map((one) => one.entityId));
  for (const entity of [
    PLAIN,
    ORDER,
    ...['item', 'party', 'location'].map((name) => `${NS}:entity.${name}`),
  ])
    assert.ok(types.has(entity), entity);
  assert.ok(!types.has(LINES));
  const now = recordCodesOffers(authoredWith([...orderTypes(), has(PLAIN)]));
  assert.deepEqual(
    now
      .filter((one) => one.entityId === PLAIN)
      .map(({ codes, camera }) => [codes, camera]),
    [
      ['add', undefined],
      ['none', undefined],
      ['addAndMake', 'on'],
    ],
  );
});

test('the rights are those of the type itself', () => {
  const [bound] = bindRecordCodes(authoredWith([...orderTypes(), has(PLAIN)]));
  assert.deepEqual(bound, {
    entityId: PLAIN,
    makes: true,
    readPermissionId: `${NS}:permission.custom_plain_read`,
    editOperationId: `${NS}:operation.custom_plain_update`,
    editPermissionId: `${NS}:permission.custom_plain_update`,
  });
});

test('the approver reads who may use codes and that they give no right', () => {
  const from = authoredWith(orderTypes());
  const to = authoredWith([...orderTypes(), has(PLAIN)]);
  const [sentence, ...more] = recordCodesSentences(from, to);
  assert.deepEqual(more, []);
  assert.match(sentence!, /and codes made here/u);
  assert.match(sentence!, /Whoever may edit the record/u);
  assert.match(sentence!, /gives nobody a right/u);
  const only = authoredWith([...orderTypes(), has(PLAIN, 'add')]);
  assert.match(recordCodesSentences(to, only)[0]!, /no codes are made here/u);
  assert.match(recordCodesSentences(to, from)[0]!, /no longer have codes/u);
  assert.deepEqual(recordCodesSentences(to, to), []);
});

test('the camera is turned on by itself, stays when the codes change, and is told in words', () => {
  const eye = { ...has(PLAIN), camera: 'on' };
  const codes = authoredWith([...orderTypes(), has(PLAIN)]);
  const on = authoredWith([...orderTypes(), has(PLAIN), eye]);
  assert.deepEqual(on.recordCodes, [
    { entityId: PLAIN, makes: true, camera: true },
  ]);
  assert.deepEqual(
    authoredWith([...orderTypes(), eye, has(PLAIN, 'add')]).recordCodes,
    [{ entityId: PLAIN, makes: false, camera: true }],
  );
  assert.deepEqual(
    authoredWith([...orderTypes(), eye, { ...has(PLAIN), camera: 'off' }]),
    codes,
  );
  assert.match(refused(eye, eye).message, /already/u);
  const said = recordCodesSentences(codes, on).join(' ');
  assert.match(said, /The pictures stay on the phone/u);
  assert.match(said, /iPhones among them, are told so/u);
  assert.match(
    recordCodesSentences(on, codes).join(' '),
    /no longer lets the camera of a phone read codes/u,
  );
});

test('the form and the drafter give the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      structuredClone(authoredWith(orderTypes())) as never,
    ) as never,
  );
  const offer = customization
    .changeKindOffers(recordCodesKind, targets)
    .find((one) => {
      const { entityId, codes } = one as { entityId: string; codes: string };
      return entityId === PLAIN && codes === 'addAndMake';
    });
  assert.ok(offer);
  const input = customization.changeKindFormInput(recordCodesKind, offer, {});
  assert.deepEqual(input, has(PLAIN));
  const [built] = customization.changeKindMembers(
    recordCodesKind,
    input,
    targets,
  );
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareRecordCodes'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-record-codes',
      next() {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Let me scan a barcode on plain records',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

/**
 * HISTORY-1: a record type's page lists its changes, as Customize, the
 * assistant and the approver see it; a type that did not ask for it, and a
 * company that did not, keep the bytes they had.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindChangeHistories,
  CHANGE_HISTORY_OPERATION_READER,
  changeHistoryProblem,
} from '../../packages/canonical-model/src/change-history.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  changeHistoryKind,
  changeHistorySentences,
} from '../../packages/customization/src/change-kinds/declare-change-history.js';
import {
  applyChain,
  authoredWith,
  LINES,
  ORDER,
  orderTypes,
  PLAIN,
  shows,
} from '../helpers/change-history-fixture.js';

type Request = Parameters<customization.DraftingModel['next']>[0];
type Json = Record<string, unknown>;
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never) as never;
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...orderTypes(), ...chain]);
  assert.equal(outcome.status, 'refused');
  return outcome as { code: string; message: string };
};

test('the list is put on a page and taken off again, and leaves no trace', () => {
  const before = authoredWith(orderTypes());
  const on = authoredWith([...orderTypes(), shows(ORDER)]);
  assert.deepEqual(on.changeHistories, [{ entityId: ORDER }]);
  const rest = { ...on };
  delete rest.changeHistories;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  assert.deepEqual(
    authoredWith([...orderTypes(), shows(ORDER), shows(ORDER, false)]),
    before,
  );
  assert.ok(
    !postingOperationReaderFloors(normal(before)).includes(
      CHANGE_HISTORY_OPERATION_READER,
    ),
  );
  assert.equal(
    Math.max(...postingOperationReaderFloors(normal(on))),
    CHANGE_HISTORY_OPERATION_READER,
  );
});

test('what changes nothing, lines and a type without a page are refused in words', () => {
  assert.match(refused(shows(ORDER), shows(ORDER)).message, /already lists/u);
  assert.match(refused(shows(ORDER, false)).message, /does not list/u);
  for (const entity of [LINES, `${ORDER}_unknown`]) {
    const { code, message } = refused(shows(entity));
    assert.equal(code, 'CUSTOMIZE_CHANGE_HISTORY_INVALID');
    assert.match(message, /has a page of its own/u);
  }
  // The compiler asks the same question of a design written by hand.
  const forged = authoredWith(orderTypes());
  forged.changeHistories = [{ entityId: LINES }];
  assert.equal(changeHistoryProblem(forged)?.entityId, LINES);
});

test('the binding names the fields, the stage and the lines, each with its own read', () => {
  const [bound] = bindChangeHistories(
    normal(authoredWith([...orderTypes(), shows(ORDER)])),
  );
  assert.equal(bound!.label, 'Order');
  assert.match(bound!.permissionId, /custom_order_read$/u);
  assert.ok(bound!.fields.some(({ label }) => label === 'Price'));
  assert.deepEqual(
    bound!.lines.map(({ entityId }) => entityId),
    [LINES],
  );
  assert.ok(bound!.lines[0]!.fields.some((f) => f.label === 'Unit price'));
});

test('the approver reads what will be shown and to whom', () => {
  const from = authoredWith(orderTypes());
  const to = authoredWith([...orderTypes(), shows(ORDER)]);
  const [sentence, ...more] = changeHistorySentences(from, to);
  assert.equal(more.length, 0);
  assert.match(sentence!, /page of “Order” lists its changes: who changed/u);
  assert.match(sentence!, /Whoever may open the record sees the list/u);
  assert.match(sentence!, /names of the people/u);
  assert.match(sentence!, /also changes made before today/u);
  assert.match(
    sentence!,
    /also a field that was taken off the page but may still be read/u,
  );
  assert.match(changeHistorySentences(to, from)[0]!, /no longer lists/u);
  assert.deepEqual(changeHistorySentences(to, to), []);
});

test('the form and the assistant propose the same change', async () => {
  const targets = customization.customizationTargets(
    normal(authoredWith([...orderTypes(), shows(PLAIN)])),
  );
  const offers = customization.changeKindOffers(changeHistoryKind, targets);
  const offer = offers.find(
    (o) => (o as { entityId: string }).entityId === ORDER,
  );
  assert.ok(offer, 'the builder offers the record type');
  assert.ok(
    !offers.some((o) => (o as { entityId: string }).entityId === LINES),
  );
  const input = customization.changeKindFormInput(changeHistoryKind, offer, {});
  assert.deepEqual(input, shows(ORDER));
  // Where the list stands already, the same form takes it off.
  const on = offers.find((o) => (o as { entityId: string }).entityId === PLAIN);
  assert.deepEqual(
    customization.changeKindFormInput(changeHistoryKind, on, {}),
    shows(PLAIN, false),
  );
  const [built] = customization.changeKindMembers(
    changeHistoryKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareChangeHistory'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-change-history',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Show who changed an order',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

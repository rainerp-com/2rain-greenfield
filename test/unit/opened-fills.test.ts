/**
 * OPENED-FILLS-1, without a database: which steps may open a record that names
 * what is booked, the words of it, and what is refused. The presses are in
 * test/postgres/opened-fills.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openedRecordForms } from '../../apps/web/src/customize-screen.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { OPENING_CONFIRM_OPERATION_READER } from '../../packages/canonical-model/src/opened-record-schema.js';
import {
  openedRecordsProblem,
  SET_AND_OPENED_RECORD,
} from '../../packages/canonical-model/src/opened-record.js';
import { openedRecordTargets } from '../../packages/customization/src/index.js';
import { openedRecordLines } from '../../packages/customization/src/opened-record.js';
import { CONFIRM_OPENS } from '../helpers/opened-fills-steps.js';
import { CHECK, CHECK_STEPS, HIRE } from '../helpers/proof-hire-stock-steps.js';
import { N, entity } from '../helpers/proof-names.js';
import { opening } from '../helpers/returned-unit-setup.js';
import { composeSteps, normalized } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const composed = (...more: Parameters<typeof composeSteps>[0]) =>
  normalized(composeSteps([...CHECK_STEPS, ...more]).authored);
const before = composed();
const after = composed(CONFIRM_OPENS);
const CONFIRM = `${N}operation.${HIRE}_pump_confirm`;
const readers = (design: unknown) =>
  postingOperationReaderFloors(design as never);
const offerOf = (design: unknown) =>
  openedRecordTargets(design).find(
    (t) => t.operation === CONFIRM && t.opens.id === entity(CHECK),
  );

test('Confirm of a booked unit is offered, and its form speaks of what is booked', () => {
  const offer = offerOf(before);
  assert.ok(offer?.confirms);
  assert.deepEqual(
    offer.bookedLinks.map((link) => link.label),
    ['Pump'],
  );
  assert.match(openedRecordForms([offer]), /Pumps that is booked/u);
  // A Hold lapses by itself and opens nothing; the ways back stay as they were.
  assert.ok(
    !openedRecordTargets(before).some((t) => /_pump_hold$/u.test(t.operation)),
  );
  assert.ok(
    openedRecordTargets(before).every(
      (t) => t.confirms === undefined || t.operation === CONFIRM,
    ),
  );
});

test('the approver reads what it opens, and what that record does not follow', () => {
  const [said, ...more] = openedRecordLines(before, after);
  assert.equal(more.length, 0);
  assert.match(
    said!,
    /confirms Confirm Pump on a Hires, the same confirmation also opens one Checks record linked to it and to the Pumps that is booked\./u,
  );
  assert.match(
    said!,
    /The Checks record stays as it is when the booking is cancelled later, and when Exchange Pump puts another Pumps in its place: before the hand-over that opens no Checks record for the other one\./u,
  );
  assert.doesNotMatch(said!, /came back/u);
});

test('a move that opens one says that its link to what is booked stays empty, and which action fills it', () => {
  const agreed = composed(
    opening({
      from: HIRE,
      action: 'Agree',
      opens: CHECK,
      copies: { Name: 'Name' },
    }),
  );
  assert.match(
    openedRecordLines(before, agreed).join(' '),
    /The Pump of the Checks record stays empty: this action does not know what is booked\. Opened by Confirm Pump instead, it names what was booked\./u,
  );
  assert.ok(!readers(agreed).includes(OPENING_CONFIRM_OPERATION_READER));
});

test('only a Confirm that opens a record asks for the new reader', () => {
  assert.ok(!readers(before).includes(OPENING_CONFIRM_OPERATION_READER));
  assert.ok(readers(after).includes(OPENING_CONFIRM_OPERATION_READER));
});

test('a Confirm that a set presses for its members opens nothing, so it is refused and not offered', () => {
  const inSet = (design: unknown) => {
    const copy = structuredClone(design) as { operations: Row[] };
    copy.operations.push({
      operationId: `${N}operation.set_confirm`,
      lifecycle: 'active',
      booking: {
        bindingVersion: 'booking.exactSet/v1',
        operation: 'confirm',
        memberOperations: [CONFIRM],
      },
    });
    return copy;
  };
  assert.equal(openedRecordsProblem(after as never), null);
  assert.deepEqual(openedRecordsProblem(inSet(after) as never), {
    subject: CONFIRM,
    rule: SET_AND_OPENED_RECORD,
  });
  assert.equal(offerOf(inSet(before)), undefined);
});

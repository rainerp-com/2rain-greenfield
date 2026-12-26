/**
 * MADE-UNIT-1: the choice "a finished piece becomes a record of its own" as a
 * design: what is offered, what is refused, and what people read.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { FINISHED_PIECE_OPERATION_READER } from '../../packages/canonical-model/src/opened-record-schema.js';
import { openedRecordsProblem } from '../../packages/canonical-model/src/opened-record.js';
import {
  draftOpenedRecordRemoval,
  openedRecordRemovals,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import { openedRecordLines } from '../../packages/customization/src/opened-record.js';
import { openedRecordForms } from '../../apps/web/src/customize-screen.js';
import { FINISHED, finishDesign, IDS } from '../helpers/finish-designs.js';
import {
  COPIES,
  pieceTarget,
  UNIT,
  unitsBase,
  unitsChange,
} from '../helpers/made-unit-world.js';
import {
  changed,
  entity,
  field,
  JOB,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { normalized } from '../helpers/three-in-one-setup.js';

const base = unitsBase();
const change = unitsChange(base);
const made = changed(base, change);
const floor = (a: Json) =>
  Math.max(...postingOperationReaderFloors(a as never));
const finishOf = (a: Json) =>
  (a.operations as Json[]).find((o) => o.operationId === IDS.finish)!;
/** The design with other copies, put past the form: the compiler's own rule. */
const problem = (
  header: readonly { to: string; from: string }[],
  more: Json = {},
) => {
  const forged = structuredClone(made);
  const { opens } = finishOf(forged) as { opens: Json };
  Object.assign(opens, { header }, more);
  return openedRecordsProblem(normalized(forged))?.rule ?? null;
};
const all = Object.entries(COPIES).map(([to, from]) => ({ to, from }));
const without = (to: string) => all.filter((pair) => pair.to !== to);

test('the form offers it, with what the unit is in stock already chosen', () => {
  const target = pieceTarget(base)!;
  assert.equal(target.piece, true);
  assert.equal(target.action, 'Put into stock');
  assert.deepEqual(
    target.lines,
    [],
    'its own lines would keep it from leaving',
  );
  const suggested = Object.fromEntries(
    target.header.flatMap((fill) =>
      fill.suggested ? [[fill.id, fill.suggested]] : [],
    ),
  );
  assert.deepEqual(
    suggested,
    Object.fromEntries(all.slice(0, 3).map(({ to, from }) => [to, from])),
  );
  const page = openedRecordForms([target]);
  assert.match(page, /of the finished piece, for an item followed by unit/u);
  for (const { from } of all.slice(0, 3))
    assert.ok(page.includes(`value="${from}" selected`), from);
  assert.match(page, /Colour of the Job/u);
  // Without finished goods nothing of it is offered.
  assert.equal(
    openedRecordTargets(normalized(finishDesign())).some((t) => t.piece),
    false,
  );
});

test('only a design with it needs a newer server, and nothing else changes', () => {
  assert.ok(floor(base) < FINISHED_PIECE_OPERATION_READER);
  assert.equal(floor(made), FINISHED_PIECE_OPERATION_READER);
  const { opens, ...rest } = finishOf(made);
  assert.ok(opens);
  assert.deepEqual(rest, finishOf(base));
  const [removal] = openedRecordRemovals(normalized(made));
  assert.deepEqual(
    changed(made, draftOpenedRecordRemoval([removal!], IDS.finish)),
    base,
  );
});

test('a unit that is stock is the finished piece: number, item and place', () => {
  assert.equal(problem(all), null);
  assert.match(
    problem(without(field(`${UNIT}_name`)))!,
    /needs its Name, and nothing fills it/u,
  );
  assert.match(
    problem([
      ...without(field(`${UNIT}_name`)),
      { to: field(`${UNIT}_name`), from: field(`${FINISHED}_name`) },
    ])!,
    /Say which field of Equipment the lot or serial number of the finished piece is copied into/u,
  );
  assert.match(
    problem([
      ...without(relation(`${UNIT}_available_at`)),
      {
        to: relation(`${UNIT}_available_at`),
        from: relation(`${JOB}_rents_out_at`),
      },
    ])!,
    /its link to Location is the stock location of the finished line/u,
  );
  // The job's own item would be another thing after the job was edited.
  assert.match(
    problem([
      ...without(relation(`${UNIT}_stock_item`)),
      { to: relation(`${UNIT}_stock_item`), from: relation(`${JOB}_makes`) },
    ])!,
    /its link to Item is the item of the finished line/u,
  );
  // The number in another field than the one its bookings read.
  const elsewhere = field(`${UNIT}_colour`);
  assert.match(
    problem([
      ...without(field(`${UNIT}_name`)).filter(({ to }) => to !== elsewhere),
      { to: field(`${UNIT}_name`), from: field(`${FINISHED}_name`) },
      { to: elsewhere, from: field(`${FINISHED}_lines_lot_or_serial_number`) },
    ])!,
    /its Name is the lot or serial number of the finished line/u,
  );
  // Its own lines would keep it from being archived.
  assert.match(
    problem(all, {
      lines: {
        toRelationId: relation(`${FINISHED}_lines_parent`),
        fromRelationId: relation(`${FINISHED}_lines_parent`),
        of: 'record',
        map: [{ to: 'x.y:field.a', from: 'x.y:field.b' }],
      },
    })!,
    /starts without lines/u,
  );
});

test('the approver reads who, what and how it is undone', () => {
  const text = openedRecordLines(normalized(base), normalized(made)).join(' ');
  assert.match(
    text,
    /When a person confirms Put into stock on a Finished goods, the same confirmation also makes one Equipment record of the finished piece/u,
  );
  assert.match(text, /for an item followed by unit/u);
  assert.match(text, /Colour of the Jobs into Colour/u);
  assert.match(
    text,
    /taken out of stock again, the record is archived with them\. While it is booked or another record names it, they stay in stock/u,
  );
  assert.match(text, /their own permission for every part/u);
  assert.match(text, /Nothing is posted for the record/u);
  assert.equal(entity(UNIT), 'northstar.app:entity.custom_equipment');
});

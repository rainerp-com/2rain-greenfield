/**
 * BILL-LINES-STAGE-1, review round 2: what Issue says of a draft, button by
 * button, where the PostgreSQL journeys do not go: stages that suit no two
 * parts, collected records, a record that is not shown, and what a refusal
 * names first. The design is a plain one: Open leads to Approved and Closed,
 * Approved back to Open; Cancel ends it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { stoppedSources } from '../../apps/web/src/bill-stage-words.js';
import type { DraftSource } from '../../packages/canonical-model/src/bill-stages.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { cancellingBookingRelease } from '../helpers/cancel-effects-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const record = `${NS}:entity.custom_visit`;
const invoice = `${NS}:entity.custom_bill`;
const state = (name: string) => `${NS}:state.custom_visit_${name}`;
const [lines, time, collect] = ['lines', 'time', 'collect'].map(
  (name) => `${NS}:operation.${name}`,
) as [string, string, string];

/** A released catalog whose moves of the record are these, and its buttons. */
const view = (() => {
  const payload = (
    cancellingBookingRelease() as unknown as {
      applications: { artifacts: { canonicalBytesBase64: string }[] }[];
    }
  ).applications
    .at(-1)!
    .artifacts.map(({ canonicalBytesBase64 }) =>
      Buffer.from(canonicalBytesBase64, 'base64').toString('utf8'),
    )
    .filter((text) => text.startsWith('{"kind":"operationCatalogPayload'))
    .map((text) => JSON.parse(text) as Row)[0]!;
  const move = (payload.operations as Row[]).find((o) =>
    String(o.operationId).endsWith('custom_visit_action_reopen'),
  )!;
  const operations = [
    ['Approve', 'open', 'approved'],
    ['Take back', 'approved', 'open'],
    ['Close', 'open', 'closed'],
    ['Cancel', 'open', 'cancelled'],
  ].map(([label, from, to]) => ({
    ...structuredClone(move),
    operationId: `${NS}:operation.move_${from!}_${to!}`,
    label,
    effect: {
      ...(move.effect as Row),
      fromStateId: state(from!),
      toStateId: state(to!),
      ...(to === 'cancelled' ? { cancels: true } : {}),
    },
  }));
  const bill = (operationId: string, label: string, kind: string) => ({
    operationId,
    label,
    sourceEntityId: record,
    target: { kind: 'bill', documentEntityId: invoice, lines: { kind } },
  });
  return {
    projections: {
      operation: { payload: { ...payload, operations } },
      surface: {
        payload: {
          surfaces: [],
          documentGenerations: [
            bill(lines, 'Bill lines', 'relation'),
            bill(time, 'Bill time', 'time'),
            {
              operationId: collect,
              label: 'Collect',
              sourceEntityId: invoice,
              target: { kind: 'collect', sources: [{ entityId: record }] },
            },
          ],
        },
      },
    },
  };
})();
const open = [state('open')];
const approved = [state('approved')];
type Part = DraftSource['parts'][number];
const part = (
  operationId: string | null,
  states: readonly string[] | null,
  changed = false,
): Part => ({ operationId, states, changed });
const said = (
  records: readonly {
    readonly stage: string;
    readonly parts: readonly Part[];
    readonly name?: string | null;
  }[],
  { refused = false, typed = false, readdressed = false } = {},
) =>
  stoppedSources(
    view as unknown as RequestRuntimeView,
    invoice,
    {
      typed,
      readdressed,
      records: records.map(({ stage, parts, name = 'R1' }, at) => ({
        entityId: record,
        recordId: String(at),
        stage: state(stage),
        parts,
        name,
      })),
    },
    refused,
  );
const DEAD =
  'This draft can no longer be issued. To bill what is still owed, type an invoice for its customer by hand.';

test('no stage suits both parts: the one that waits goes off, the other is issued', () => {
  const both = [part(lines, open), part(time, approved)];
  // In Open the lines can be issued now; the time is billed later.
  assert.equal(
    said([{ stage: 'open', parts: both }]),
    'R1 is Open: its time can be issued only once R1 is Approved, not on one draft with the rest. Press “Bill time” on R1 to take it off this draft. The rest can then be issued.',
  );
  assert.equal(
    said([{ stage: 'approved', parts: both }]),
    'R1 is Approved: its lines can be issued only once R1 is Open, not on one draft with the rest. Press “Bill lines” on R1 to take them off this draft. The rest can then be issued.',
  );
  // In Closed no action leads anywhere: nothing frees it.
  assert.equal(
    said([{ stage: 'closed', parts: both }]),
    `R1 is Closed. ${DEAD}`,
  );
  // Neither suits now, one does after a move: first off, then the move.
  assert.equal(
    said([
      {
        stage: 'approved',
        parts: [part(lines, open), part(time, [state('closed')])],
      },
    ]),
    'R1 is Approved: its time can be issued only once R1 is Closed, not on one draft with the rest. Press “Bill time” on R1 to take it off this draft. The rest of R1 can be issued once it is Open. Press “Take back” first.',
  );
});

test('a part whose button is gone, or that nobody may see, promises no press', () => {
  assert.equal(
    said([{ stage: 'closed', parts: [part(lines, null), part(null, open)] }]),
    `R1 is Closed. ${DEAD}`,
  );
  assert.equal(
    said([{ stage: 'closed', name: null, parts: [part(lines, open)] }]),
    'A record this bills, which is not shown to you, is not in a stage in which this draft can be issued. This draft cannot be issued before that.',
  );
});

test('a collected record that is lost is taken off by the button of the draft', () => {
  const lost = { stage: 'closed', parts: [part(collect, open)] };
  const fine = { stage: 'open', name: 'R2', parts: [part(collect, open)] };
  assert.equal(
    said([lost, fine]),
    'R1 is Closed: it can no longer be billed by a button. Press “Collect” on this draft to take it off this draft. To bill it all the same, type an invoice for its customer by hand. The rest can then be issued.',
  );
  assert.equal(said([lost]), `R1 is Closed. ${DEAD}`);
});

test('beside a lost record, one that only has to be moved is moved before the press', () => {
  // “Collect” takes off every record that is not in its stage at that moment.
  const words = said([
    { stage: 'closed', parts: [part(collect, open)] },
    { stage: 'approved', name: 'R2', parts: [part(collect, open)] },
  ])!;
  assert.equal(
    words,
    'R2 is Approved; bill it once it is Open. Press “Take back” first. R1 is Closed: it can no longer be billed by a button. Press “Collect” on this draft to take it off this draft. To bill it all the same, type an invoice for its customer by hand. This draft cannot be issued before that.',
  );
});

test('a cancelled record whose only line was taken off is not told to issue an empty draft', () => {
  const gone = { stage: 'cancelled', parts: [part(lines, null, true)] };
  const taken = (name: string) =>
    `Something this draft bills for ${name} was changed or taken off after it was drafted.`;
  assert.equal(
    said([gone], { refused: true }),
    `${taken('R1')} Nothing is left on this draft to issue. To bill what is still owed, type an invoice for its customer by hand. R1 is Cancelled.`,
  );
  // Something else stays on the draft: then the press and Issue are the way.
  const after = `${taken('R1')} Press “Bill lines” on R1 first, then issue this draft. R1 is Cancelled. This draft was made before that. Issue it only if the customer still owes it.`;
  assert.equal(said([gone], { refused: true, typed: true }), after);
  assert.equal(
    said([{ ...gone, parts: [part(lines, null, true), part(lines, null)] }], {
      refused: true,
    }),
    after,
  );
  // A line changed on a record that is still billed is drafted again.
  assert.match(
    said([{ stage: 'open', parts: [part(lines, null, true)] }], {
      refused: true,
    })!,
    /first, then issue this draft\.$/u,
  );
});

test('a refusal names what stopped it and the button of that line', () => {
  const refused = { refused: true };
  assert.equal(
    said(
      [{ stage: 'open', parts: [part(lines, null), part(time, null, true)] }],
      refused,
    ),
    'Something this draft bills for R1 was changed or taken off after it was drafted. Press “Bill time” on R1 first, then issue this draft.',
  );
  assert.match(
    said(
      [{ stage: 'open', name: null, parts: [part(lines, null, true)] }],
      refused,
    )!,
    /a record which is not shown to you was changed .*Ask someone who may open that record/u,
  );
  assert.equal(
    said([{ stage: 'open', parts: [part(lines, null)] }], {
      refused: true,
      readdressed: true,
    }),
    'The customer or currency of this draft is not the one its lines were billed for. Set it back, then issue this draft.',
  );
  // Never silent, and nothing at all is said before Issue.
  assert.match(
    said([{ stage: 'open', parts: [part(lines, null)] }], refused)!,
    /Press the button that billed it again/u,
  );
  assert.equal(
    said([{ stage: 'open', parts: [part(lines, null)] }]),
    undefined,
  );
});

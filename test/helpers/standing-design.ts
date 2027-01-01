/**
 * STANDING-YES-1: a design with a made-up type that no code names, and parts of it
 * changed by hand, for whoever asks what an owner may sign beforehand.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';

export type Row = Record<string, unknown>;
export const ZARF = 'northstar.app:entity.custom_zarf';
export const zarfField = (name: string) =>
  `northstar.app:field.custom_zarf_${name}`;
export const zarfAct = (name: string) =>
  `northstar.app:operation.custom_zarf_${name}`;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
export const designOf = (...changes: readonly object[]) => {
  const made = applyCustomizationPatches(
    shipped,
    changes.map((change) => {
      const read = parseCustomizationPatch(change);
      assert.ok(read.status === 'parsed', JSON.stringify(read));
      return read.patch;
    }),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  return normalizeApplicationPackage(made.authored as never) as unknown as Row;
};
export const TYPE = {
  kind: 'addRecordType',
  label: 'Zarf',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text' },
    { label: 'Currency', type: 'currency' },
    {
      label: 'Fee',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
    { label: 'Leave alone', type: 'yesNo' },
  ],
};
export const STAGES = {
  kind: 'declareLifecycle',
  entity: ZARF,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Agreed' }, { label: 'Closed' }],
  transitions: [
    { from: 'Open', to: 'Agreed', label: 'Agree' },
    { from: 'Agreed', to: 'Closed', label: 'Close' },
  ],
};
const rows = (design: Row, section: string) => (design[section] ?? []) as Row[];
/** The operation, the move and the stages of the act with this name. */
export function partsOf(design: Row, name: string) {
  const operation = rows(design, 'operations').find(
    ({ operationId }) => operationId === zarfAct(name),
  )!;
  const { transition } = operation.effect as {
    transition?: { targetId: string };
  };
  const move = rows(design, 'stateMachines')
    .flatMap(({ transitions }) => transitions as Row[])
    .find(({ transitionId }) => transitionId === transition?.targetId);
  const stage = (key: string) =>
    (move?.[key] as { targetId: string } | undefined)?.targetId;
  return { operation, move, from: stage('fromState'), to: stage('toState') };
}
/** The same design with more keys on one operation, or on its move. */
export function withKeys(
  design: Row,
  name: string,
  { act = {}, move = {} }: { readonly act?: Row; readonly move?: Row },
): Row {
  const copy = structuredClone(design);
  const found = partsOf(copy, name);
  Object.assign(found.operation, act);
  if (found.move) Object.assign(found.move, move);
  return copy;
}
/** The same design with one more row in a section, or with a section that is one thing. */
export const withPart = (design: Row, section: string, row: Row): Row => ({
  ...design,
  [section]: Array.isArray(design[section])
    ? [...rows(design, section), row]
    : [row],
});
/** What closes an act though its own move and operation say nothing of it, or by one
 * word of theirs. */
export const CLOSES: readonly (readonly [
  string,
  RegExp,
  (design: Row) => Row,
])[] = [
  [
    'a hold is placed at it, by the name of the operation',
    /places or frees stock/u,
    (design) =>
      withPart(design, 'operations', {
        operationId: 'northstar.app:operation.custom_vorpal_take',
        lineStock: {
          host: { lineEntity: 'northstar.app:entity.custom_vorpal' },
          hold: { placeMoves: [zarfAct('action_agree')], releaseMoves: [] },
        },
      }),
  ],
  [
    'a hold is freed at it, by the name of the move',
    /places or frees stock/u,
    (design) =>
      withPart(design, 'operations', {
        operationId: 'northstar.app:operation.custom_vorpal_take',
        lineStock: {
          host: { lineEntity: 'northstar.app:entity.custom_vorpal' },
          hold: {
            placeMoves: [],
            releaseMoves: [
              partsOf(design, 'action_agree').move!.transitionId as string,
            ],
          },
        },
      }),
  ],
  [
    'something is booked for as long as the record stands in the stage it leaves',
    /booked for a record may be freed/u,
    (design) =>
      withPart(design, 'operations', {
        operationId: 'northstar.app:operation.custom_vorpal_hold',
        booking: { operation: 'hold', releaseOutsideStates: true },
        precondition: {
          terms: [{ value: { value: partsOf(design, 'action_agree').from } }],
        },
      }),
  ],
  [
    'the move calls the record off',
    /calls the record off/u,
    (design) =>
      withKeys(design, 'action_agree', { move: { meaning: 'cancels' } }),
  ],
  [
    'a word on the move that nobody has looked at',
    /does more than move the record/u,
    (design) =>
      withKeys(design, 'action_agree', { move: { somethingNew: true } }),
  ],
  [
    'a word on the operation that nobody has looked at',
    /books, sends or moves something/u,
    (design) => withKeys(design, 'action_agree', { act: { workLog: {} } }),
  ],
  [
    'a word on what the operation does that nobody has looked at',
    /books, sends or moves something/u,
    (design) =>
      withKeys(design, 'action_agree', {
        act: {
          effect: {
            ...(partsOf(design, 'action_agree').operation.effect as Row),
            besides: 'something new',
          },
        },
      }),
  ],
  [
    'a rule books at it',
    /does something at this step/u,
    (design) =>
      withPart(design, 'postingRules', {
        postStepId: partsOf(design, 'action_agree').move!.transitionId,
      }),
  ],
  [
    'a part that is one thing and no list names it',
    /does something at this step/u,
    (design) => ({
      ...design,
      somethingNew: { at: zarfAct('action_agree') },
    }),
  ],
  [
    'another record follows this one',
    /another record follows/u,
    (design) =>
      withPart(
        withPart(design, 'recordFollowers', {
          operationId: 'northstar.app:operation.custom_vorpal_make',
          withoutRight: 'stop',
        }),
        'documentGenerations',
        {
          operationId: 'northstar.app:operation.custom_vorpal_make',
          sourceEntityId: ZARF,
          target: {
            kind: 'create',
            entityId: 'northstar.app:entity.custom_vorpal',
          },
        },
      ),
  ],
];

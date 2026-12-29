/**
 * LAST-RULES-1: a workshop for puppets, by the forms of Customize alone. A wish
 * (what a customer agrees to pay for) has a price of its own; its steps are
 * typed once, on a bench that names the wish, and each step names it too. Once
 * the wish is agreed, “Move chosen lines” takes its steps to a bench that is
 * open already. No code knows a word of it, and nothing here is new.
 */
import assert from 'node:assert/strict';

import {
  clockedLines,
  draftLineBilling,
  draftLineHours,
  lineBillingKey,
  shareBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  draftLineMove,
  lineMoveTargets,
} from '../../packages/customization/src/line-move-draft.js';
import { lineMoveSubmission } from '../../apps/web/src/customize-line-move-form.js';
import { entity, field, N, relation } from './proof-names.js';
import {
  link,
  normalized,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

export const WISH = 'custom_puppet_wishes';
export const WISH_PRICE = `${WISH}_lines`;
export const BENCH = 'custom_benches';
export const STEP = `${BENCH}_lines`;
export const BILL = 'custom_puppet_bills';
const named = { label: 'Name', type: 'text', required: true };
const stages = (
  type: string,
  labels: readonly (readonly [string, string?])[],
  moves: readonly (readonly [string, string, string])[],
  editableIn: readonly string[],
) => [
  {
    kind: 'declareLifecycle',
    entity: entity(type),
    initial: labels[0]![0],
    states: labels.map(([label, role]) => ({ label, ...(role && { role }) })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
  },
  {
    kind: 'extendLifecycle',
    entity: entity(type),
    states: [],
    transitions: [],
    editableIn,
  },
];
const total = (label: string, of: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(WISH),
  value: {
    kind: 'total',
    label,
    relationId: relation(`${STEP}_for_the_wish`),
    operator: 'sum',
    aggregandFieldId: of,
    showOn: ['page'],
  },
});
const waits = (type: string, action: string, requires: object): Step => ({
  name: `${action} waits`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(type),
    action,
    requires,
  }),
});
const stateOf = (type: string, one: string) =>
  `${N}state.${type}_${one.toLowerCase().replaceAll(' ', '_')}`;

export const JOINED_STEPS: readonly Step[] = [
  {
    name: 'Wishes with a price of their own',
    draft: () =>
      set([
        recordType('Puppet wishes', [
          named,
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(WISH), 'Customer', entity('party')),
        {
          kind: 'addLineTable',
          entity: entity(WISH),
          label: 'Price',
          fields: [
            { label: 'What', type: 'text' },
            {
              label: 'Agreed',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
              required: true,
            },
          ],
        },
        ...stages(
          WISH,
          [
            ['Asked', 'attention'],
            ['Agreed', 'success'],
            ['In hand', 'inProgress'],
            ['Refused', 'blocked'],
          ],
          [
            ['Agree', 'Asked', 'Agreed'],
            ['Refuse', 'Asked', 'Refused'],
            ['Take in hand', 'Agreed', 'In hand'],
          ],
          ['Asked', 'Agreed'],
        ),
      ]),
  },
  {
    name: 'Benches and their steps',
    draft: () =>
      set([
        recordType('Benches', [named]),
        link(entity(BENCH), 'Customer', entity('party')),
        link(entity(BENCH), 'Wish', entity(WISH), false),
        {
          kind: 'addLineTable',
          entity: entity(BENCH),
          label: 'Steps',
          fields: [
            { label: 'Step', type: 'text', required: true },
            { label: 'Planned', type: 'decimal', scale: 2, required: true },
          ],
        },
        ...stages(
          BENCH,
          [
            ['Waiting', 'attention'],
            ['Open', 'inProgress'],
            ['Joined', 'success'],
          ],
          [
            ['Open the bench', 'Waiting', 'Open'],
            ['Close as joined', 'Open', 'Joined'],
            ['Open it again', 'Joined', 'Open'],
          ],
          ['Waiting', 'Open'],
        ),
      ]),
  },
  {
    name: 'Each step names its wish',
    draft: () => link(entity(STEP), 'For the wish', entity(WISH), false),
  },
  {
    name: 'People clock in on a step',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(STEP) }),
  },
  {
    name: 'A bench shows the hours of its steps',
    draft: (authored) =>
      draftLineHours(
        clockedLines(authored as never).find(
          (one) => one.entityId === entity(STEP),
        )!,
        'Hours so far',
        { showOn: ['page'] },
      ),
  },
  {
    name: 'A wish shows its hours: planned, used and left',
    draft: (authored) =>
      set([
        total('Hours planned', field(`${STEP}_planned`)),
        total(
          'Hours used',
          clockedLines(authored as never).find(
            (one) => one.entityId === entity(STEP),
          )!.hoursFieldId!,
        ),
      ]),
  },
  {
    name: 'What is left',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(WISH),
      value: {
        kind: 'derivedTotal',
        label: 'Hours left',
        expression: {
          kind: 'arithmetic',
          operator: 'subtract',
          left: { kind: 'value', label: 'Hours planned' },
          right: { kind: 'value', label: 'Hours used' },
        },
        scale: 2,
        showOn: ['page'],
      },
    }),
  },
  waits(BENCH, 'Open the bench', {
    kind: 'linkedIn',
    link: relation(`${BENCH}_wish`),
    states: ['Agreed', 'In hand'],
  }),
  waits(WISH, 'Take in hand', {
    kind: 'linkedHereIn',
    link: relation(`${BENCH}_wish`),
    states: ['Joined'],
  }),
  // The emptied bench is closed, then its wish is taken in hand, and only then
  // it can be billed. No action leads back out of there, and the bench opens
  // again only before it: so nothing is taken back once it can be billed.
  waits(BENCH, 'Open it again', {
    kind: 'linkedIn',
    link: relation(`${BENCH}_wish`),
    states: ['Agreed'],
  }),
  {
    name: 'Puppet bills',
    draft: () =>
      set(openDocument(entity(BILL), 'Puppet bills', entity('party'), 'PB')),
  },
  {
    name: 'A wish in hand is billed at its own price',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(WISH) &&
          one.document === entity(BILL) &&
          !one.share?.deposit,
      );
      assert.equal(offers.length, 1);
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill the wish',
        {},
        undefined,
        [stateOf(WISH, 'In hand')],
      ).member;
    },
  },
  {
    name: 'Chosen steps go to another open bench',
    draft: (authored) => {
      const targets = lineMoveTargets(normalized(authored));
      const steps = targets.find((one) => one.entity === entity(BENCH));
      assert.ok(steps, 'the form is not offered');
      // As the form sends it: only while both are Open.
      return draftLineMove(
        targets,
        'Join an open bench',
        lineMoveSubmission({
          moveLines: steps.lines,
          [`moveIn:${stateOf(BENCH, 'Open')}`]: '1',
        }),
      );
    },
  },
];

/**
 * CHANGE-1: what hurts when an earlier change ends, or is given another
 * form, with others live behind it. On a record type that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  standingMembers,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import {
  onLive,
  type LiveEdit,
} from '../../packages/customization/src/live-edits.js';
import {
  DeclareDocumentGenerationSchema,
  recordGenerationIds,
} from '../../packages/customization/src/document-generation.js';
import { liveChangeWords } from '../../packages/customization/src/live-change-words.js';
import {
  forms,
  calculation,
  lookup,
  button,
  box,
} from '../helpers/live-values.js';
import { technicianRole } from '../helpers/role-reads-fixture.js';
import { DESIGN, same } from '../helpers/live-chance.js';
import {
  asSeen,
  company,
  endsTogether,
  type LiveCompany,
} from '../helpers/live-company.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  basePatches,
  endedTotalPatches,
  forfeitMember,
} from '../helpers/posting-rule-fixture.js';
import {
  entity,
  id,
  type Json,
  life,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const NOTE = id('field', 'zorble_note');
/** After every test: what a person says stands, and our next version. */
const holds = (one: LiveCompany) => {
  const simply = one.simply();
  same(
    'a person would say',
    asSeen(one.design(), simply),
    asSeen(simply, one.design()),
  );
  same('our next version', text(one.upgraded()), text(one.stored()));
};
const text = (stored: Uint8Array) => new TextDecoder().decode(stored);

const field = (label: string): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text' },
});
const finish = (label = 'Finish', asks?: readonly string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [{ label, from: 'Open', to: 'Done', ...(asks && { asks }) }],
});
const rule = (design: Json, limit: string, fieldId = NOTE) =>
  literalValidationDraft(
    customizationTargets(
      normalizeApplicationPackage(design) as never,
    ).validationTargets!.find(({ entityId }) => entityId === ZORBLE)!,
    { fieldId, check: 'maximumLength', limit, message: 'Too long.' },
  );
function zorbles(base: Json = DESIGN) {
  const one = company(base);
  one.ship(type('Zorble', []));
  one.ship(
    life(
      'zorble',
      [{ label: 'Open' }, { label: 'Closed' }, { label: 'Done' }],
      [{ label: 'Close', from: 'Open', to: 'Closed' }],
    ),
  );
  return one;
}

test('an action ends with its later check or after the check ends', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const action = one.ship(finish());
  const check = one.ship({
    kind: 'guardMove',
    entity: ZORBLE,
    action: 'Finish',
    requires: { kind: 'textGiven', field: NOTE },
  });
  endsTogether(one, action, [check]);
  assert.equal(one.ends(check), 'live');
  assert.equal(one.ends(action), 'live');
  assert.ok(!JSON.stringify(one.design()).includes('action_finish'));
});

test('a field ends with its rule or after it and can come back', () => {
  const one = zorbles();
  const note = one.ship(field('Note'));
  const checks = one.ship(rule(one.design(), '3'));
  endsTogether(one, note, [checks]);
  assert.equal(one.ends(checks), 'live');
  assert.equal(one.ends(note), 'live');
  const is = () =>
    one.rows('fields').find(({ fieldId }) => fieldId === NOTE)?.lifecycle;
  assert.equal(is(), 'retired');
  one.ship(field('Later'));
  assert.equal(one.ends(one.chain.at(-2)!.id), 'live');
  assert.equal(is() ?? 'active', 'active');
});

test('what was changed ends whole, and what a later change wrote stands', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const before = one.stored();
  const action = one.ship(finish());
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  assert.match(JSON.stringify(one.rows('stateMachines')), /argumentFields/u);
  assert.equal(one.ends(action), 'live');
  assert.equal(text(one.stored()), text(before));
  holds(one);
});

test('on a newer version of ours an ended change is one that was left out', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const checks = one.ship(rule(one.design(), '3'));
  const action = one.ship(finish());
  one.ship(field('Later'));
  assert.equal(one.ends(checks), 'live');
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  holds(one);
});

const ticketField = (label: string): Json => ({
  kind: 'addField',
  entity: entity('job_ticket'),
  field: { label, type: 'text' },
});
test('what holds money or stock is not ended until it says what stays of it', () => {
  const one = company(firstPartyAuthored as Json);
  // A type with lines, their sum, and a total that is stored of it.
  const made = endedTotalPatches.slice(0, 5).map((patch) => one.ship(patch));
  const total = made.at(-1)!;
  const refused = /holds money, stock or a signature\. What stays of it/u;
  assert.match(one.ends(total), refused);
  assert.match(one.ends(total, { instead: endedTotalPatches[4] }), refused);
  // What was added beside it ends all the same.
  const set = one.ship({
    kind: 'changeSet',
    patches: [ticketField('Seen'), ticketField('Read')],
  });
  assert.equal(one.ends(set, { member: 1 }), 'live');
});

test('another form may name what came later, on our next version too', () => {
  const one = zorbles();
  const action = one.ship(finish());
  one.ship(field('Note'));
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  assert.match(JSON.stringify(one.rows('stateMachines')), /argumentFields/u);
  holds(one);
  one.ship({
    kind: 'guardMove',
    entity: ZORBLE,
    action: 'Finish',
    requires: { kind: 'textGiven', field: NOTE },
  });
  one.ship(field('Later'));
  holds(one);
  const note = one.chain.find(({ change }) => change.kind === 'addField')!.id;
  const check = one.chain.find(({ change }) => change.kind === 'guardMove')!.id;
  endsTogether(one, note, [action, check]);
});

const look = (accent: string): Json => ({
  kind: 'declareCompanyLook',
  accent,
  ground: 'white',
  corners: 'soft',
  rows: 'comfortable',
  mode: 'device',
});
const accent = (one: LiveCompany) =>
  (one.design().companyLook as Json | undefined)?.accent;

test('an ending of an ending: what it was about can be ended again, and stands in our next version', () => {
  const one = zorbles();
  const a = one.ship(look('teal'));
  assert.equal(one.ends(a), 'live');
  assert.equal(accent(one), undefined);
  const first = one.chain.at(-1)!.id;
  assert.equal(one.ends(first), 'live');
  assert.equal(accent(one), 'teal');
  holds(one);
  assert.equal(one.ends(a), 'live');
  assert.equal(accent(one), undefined);
  holds(one);
  // Ended already, by the last of them.
  assert.match(one.ends(a), /not in your live design any more/u);
});

test('a must, no must again, and a must once more', () => {
  const one = zorbles();
  const optional = one.ship({
    kind: 'addField',
    entity: ZORBLE,
    field: { label: 'Tint', type: 'text' },
  });
  const other = {
    kind: 'addField',
    entity: ZORBLE,
    field: { label: 'Tint', type: 'text', required: true },
  };
  const tint = () =>
    one
      .rows('fields')
      .find(({ fieldId }) => fieldId === id('field', 'zorble_tint'))!;
  assert.match(
    one.ends(optional, { instead: other }),
    /may have nothing in “Tint”\. Say what is asked of them/u,
  );
  assert.equal(
    one.ends(optional, { instead: other, old: 'whenEdited' }),
    'live',
  );
  const asked = one.chain.at(-1)!.id;
  // Older records may lack it: who counts on every record having it sees that.
  assert.equal(tint().presence, 'optional');
  assert.equal(tint().olderMayLack, 'whenEdited');
  holds(one);
  assert.equal(one.ends(asked), 'live');
  assert.equal(tint().presence, 'optional');
  assert.equal(tint().olderMayLack, undefined);
  holds(one);
  // The must comes back by an ending: with the answer that was given for it.
  assert.equal(one.ends(one.chain.at(-1)!.id), 'live');
  assert.equal(tint().olderMayLack, 'whenEdited');
  holds(one);
  assert.equal(one.ends(asked), 'live');
  assert.equal(one.ends(optional, { instead: other, old: 'newOnly' }), 'live');
  assert.equal(tint().olderMayLack, 'newOnly');
  holds(one);
  // Another answer for the same must; then every record has it.
  assert.equal(
    one.ends(optional, { instead: other, old: 'whenEdited' }),
    'live',
  );
  assert.equal(tint().olderMayLack, 'whenEdited');
  holds(one);
  assert.equal(one.ends(optional, { instead: other, old: 'every' }), 'live');
  assert.equal(tint().olderMayLack, undefined);
  assert.equal(tint().presence, 'required');
  holds(one);
  assert.match(
    one.ends(optional, { instead: other, old: 'every' }),
    /does what it does today/u,
  );
});

test('what ended does not come back through a later one', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const a = one.ship(look('teal'));
  const b = one.ship(look('plum'));
  assert.equal(one.ends(a), 'live');
  assert.equal(accent(one), 'plum');
  holds(one);
  assert.equal(one.ends(b), 'live');
  assert.equal(accent(one), undefined);
  holds(one);
  // A comes back under B, which is ended: A stands.
  assert.equal(one.ends(one.chain.at(-2)!.id), 'live');
  assert.equal(accent(one), 'teal');
  holds(one);
});

test('a later change that says what stood before the first one still counts', () => {
  const one = zorbles();
  one.ship(look('teal'));
  const a = one.ship(look('plum'));
  one.ship(look('teal'));
  one.ship(look('plum'));
  assert.equal(one.ends(a), 'live');
  assert.equal(accent(one), 'plum');
  holds(one);
});

const READ = 'northstar.app:permission.custom_zorble_read';
const CREATE = 'northstar.app:permission.custom_zorble_create';
const role = (permissions: readonly string[]): Json => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'desk',
    label: 'Desk',
    applicationPermissions: permissions,
  },
});
const rights = (one: LiveCompany) =>
  (one.rows('staffRoles').find(({ roleKey }) => roleKey === 'desk') ?? {})
    .applicationPermissions;

test('no right comes back by an ending, whatever kind it is about', () => {
  const one = zorbles();
  one.ship(role([READ]));
  const wide = one.ship(role([READ, CREATE]));
  const narrow = one.ship(role([READ]));
  // The small role ends: the wide one would be there again.
  assert.match(one.ends(narrow), /the role “Desk” may do more/u);
  assert.equal(one.ends(wide), 'live');
  assert.deepEqual(rights(one), [READ]);
  holds(one);
  // And with the wide one gone the small one has nothing to give back.
  assert.match(one.ends(narrow), /wrote nothing into your design/u);
  // The ending of the wide one ends: it stands again, under the small one.
  assert.equal(one.ends(one.chain.at(-1)!.id), 'live');
  assert.deepEqual(rights(one), [READ]);
  assert.match(one.ends(narrow), /the role “Desk” may do more/u);
});

test('an approval neither goes nor changes by an ending, and an ended one does not come back', () => {
  const one = zorbles();
  one.ship(role([READ]));
  one.ship({
    ...role([READ]),
    role: { ...(role([READ]).role as Json), roleKey: 'back', label: 'Back' },
  });
  const asks = (roleKey: string): Json => ({
    kind: 'requireApproval',
    entity: ZORBLE,
    action: 'Close',
    approver: { kind: 'role', roleKey },
  });
  const first = one.ship(asks('desk'));
  const second = one.ship(asks('back'));
  const yes = /a yes that is asked for today/u;
  // Without the second the first would be asked again: others than today.
  assert.match(one.ends(second), yes);
  assert.equal(one.ends(first), 'live');
  assert.match(JSON.stringify(one.rows('stateMachines')), /"back"/u);
  holds(one);
  assert.match(one.ends(second), yes);
  // Worked out it is no approval at all, and not the one that ended.
  const made = one.drafted({ kind: 'declareLiveChange', of: second }) as {
    difference: LiveEdit[];
  };
  assert.doesNotMatch(
    JSON.stringify(onLive(one.design(), made.difference)),
    /"approver"/u,
  );
});

test('a whole set ends in all its parts, and stays ended', () => {
  const one = company(DESIGN);
  one.ship(type('Quint', []));
  const set = one.ship({
    kind: 'changeSet',
    patches: [
      type('Zorble', []),
      life(
        'zorble',
        [{ label: 'Open' }, { label: 'Closed' }],
        [{ label: 'Close', from: 'Open', to: 'Closed' }],
      ),
      field('Note'),
    ],
  });
  const later = one.ship(field('Later'));
  endsTogether(one, set, [later]);
  assert.equal(one.ends(one.chain.at(-1)!.id), 'live');
  assert.equal(one.ends(set, { member: 2 }), 'live');
  assert.equal(one.ends(set), 'live');
  assert.ok(
    one
      .rows('entities')
      .every(
        ({ entityId, lifecycle }) =>
          entityId !== ZORBLE || lifecycle === 'retired',
      ),
  );
  holds(one);
  assert.match(
    one.ends(set, { member: 0 }),
    /not in your live design any more/u,
  );
  // The whole of it comes back but the part that ended before.
  assert.equal(one.ends(one.chain.at(-1)!.id), 'live');
  holds(one);
  assert.equal(
    one.rows('fields').find(({ fieldId }) => fieldId === NOTE)!.lifecycle,
    'retired',
  );
});

test('no set takes an ending, and no change brings a difference of its own', () => {
  const of = '00000000-0000-4000-8000-000000000001';
  const said = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [
      field('Note'),
      {
        kind: 'declareLiveChange',
        of,
        difference: [{ at: ['staffRoles'], now: [] }],
      },
    ],
  });
  assert.equal(said.status, 'unsupported');
  assert.match((said as { message: string }).message, /needs its own draft/u);
  assert.ok(
    !CustomizationPatchSchema.safeParse({
      kind: 'changeSet',
      patches: [field('Note'), { kind: 'declareLiveChange', of }],
    }).success,
  );
});

test('a difference is put on the design it was worked out on, and on no other', () => {
  const one = zorbles();
  const note = one.ship(field('Note'));
  const made = one.drafted({ kind: 'declareLiveChange', of: note }) as {
    difference: LiveEdit[];
  };
  assert.ok(onLive(one.design(), made.difference));
  one.ship(field('Later'));
  assert.equal(one.ends(note), 'live');
  assert.equal(onLive(one.design(), made.difference), null);
});

test('a stage keeps its way on, and nothing leads into it any more', () => {
  const one = zorbles();
  const stage = one.ship({
    kind: 'extendLifecycle',
    entity: ZORBLE,
    states: [{ label: 'Paused' }],
    transitions: [
      { label: 'Pause', from: 'Open', to: 'Paused' },
      { label: 'Go on', from: 'Paused', to: 'Open' },
    ],
  });
  assert.equal(one.ends(stage), 'live');
  const machine = one.rows('stateMachines')[0]!;
  assert.ok(JSON.stringify(machine.states).includes('Paused'));
  assert.deepEqual(
    (machine.transitions as Json[]).map(({ label }) => label).toSorted(),
    ['Close', 'Go on'],
  );
  holds(one);
});

test('a choice that a record can have stays, and the words say so', () => {
  const one = zorbles();
  one.ship({
    kind: 'addField',
    entity: ZORBLE,
    field: { label: 'Tint', type: 'choice', options: ['Blue', 'Red'] },
  });
  const choice = one.ship({
    kind: 'addChoice',
    enumField: id('field', 'zorble_tint'),
    option: 'Grey',
  });
  assert.match(one.ends(choice), /A record can have what this added/u);
  holds(one);
});

const number = (prefix: string, more: Json = {}): Json => ({
  kind: 'declareNumbering',
  entity: ZORBLE,
  prefix,
  start: '0101',
  ...more,
});
test('a numbering ends by its own way: the numbers stay in their field', () => {
  const one = zorbles();
  const first = one.ship(number('J', { label: 'Number' }));
  const counted = () =>
    one
      .rows('fields')
      .find(({ fieldId }) => fieldId === id('field', 'zorble_number'))!;
  const later = one.ship(number('K'));
  assert.match(one.ends(first), /came later and stands in the place of/u);
  // The letters of before count again.
  assert.equal(one.ends(later), 'live');
  assert.equal((counted().numbering as Json).prefix, 'J');
  holds(one);
  assert.equal(one.ends(first), 'live');
  assert.equal(counted().numbering, undefined);
  assert.notEqual(counted().lifecycle, 'retired');
  holds(one);
});

test('an ordinary workflow can change the destination of an action', () => {
  const one = company(DESIGN);
  one.ship(type('Parcel', []));
  const route = (destination: string) =>
    life(
      'parcel',
      [{ label: 'Packed' }, { label: 'On the way' }, { label: 'Delivered' }],
      [{ label: 'Send', from: 'Packed', to: destination }],
    );
  const stages = one.ship(route('On the way'));
  assert.equal(one.ends(stages, { instead: route('Delivered') }), 'live');
  const parcel = one
    .rows('stateMachines')
    .find((machine) => (machine.entity as Json).targetId === entity('parcel'))!;
  const send = (parcel.transitions as Json[]).find(
    (step) => step.label === 'Send',
  )!;
  assert.equal(
    (send.toState as Json).targetId,
    id('state', 'parcel_delivered'),
  );
  holds(one);
});

test('another form of the stages keeps the steps of a posting rule', () => {
  const one = company(DESIGN);
  one.ship(basePatches[1]);
  const life = basePatches[2]!;
  const stages = one.ship(life);
  const rule = one.ship(forfeitMember);
  // Both labels, hence both step IDs, survive. Changing their ends could
  // leave what was posted at Forfeited without a way back.
  const moved = {
    ...life,
    transitions: life.transitions!.map((step) =>
      step.label === 'Forfeit'
        ? { ...step, to: 'Returned' }
        : step.label === 'Restore'
          ? { ...step, from: 'Returned' }
          : step.label === 'Return'
            ? { ...step, to: 'Forfeited' }
            : step,
    ),
  };
  const held = /Keep the same stages for the step that posts/u;
  assert.match(
    one.ends(stages, { instead: moved }),
    held,
    'existing names let a posting step move to another stage',
  );
  assert.equal(one.ends(rule), 'live');
  assert.match(
    one.ends(stages, { instead: moved }),
    held,
    'an ended rule lost its reverse path',
  );
  assert.match(
    one.ends(stages, {
      instead: {
        ...life,
        transitions: life.transitions!.map((step) =>
          step.label === 'Restore' ? { ...step, from: 'Returned' } : step,
        ),
      },
    }),
    held,
    'the reverse action no longer started at the posted stage',
  );
  assert.equal(
    one.ends(stages, {
      instead: {
        ...life,
        transitions: life.transitions!.map((step) =>
          step.label === 'Recheck' ? { ...step, to: 'Returned' } : step,
        ),
      },
    }),
    'live',
  );
});

test('a posting rule ends only where it is the one that stands', () => {
  const one = company(firstPartyAuthored as Json);
  for (const patch of basePatches)
    one.ship(patch.kind === 'addLink' ? { ...patch, required: false } : patch);
  const a = one.ship(forfeitMember);
  const b = one.ship({ ...forfeitMember, replace: true });
  const rules = () => (one.design().postingRules ?? []) as Json[];
  assert.match(one.ends(a), /came later and stands in the place of/u);
  assert.notEqual(rules()[0]!.retired, true);
  assert.equal(one.ends(b), 'live');
  assert.equal(rules()[0]!.retired, true);
  // It ends once; and what it left behind is money, so it stays.
  assert.match(one.ends(b), /not in your live design any more/u);
  assert.match(
    one.ends(one.chain.at(-1)!.id),
    /holds money, stock or a signature/u,
  );
  assert.equal(text(one.upgraded()), text(one.stored()));
});

test('ending a posting rule offers only the reverse step that it has', () => {
  const design = {
    entities: [{ entityId: ZORBLE, label: 'Zorbles' }],
    stateMachines: [
      {
        entity: { targetId: ZORBLE },
        transitions: [
          { transitionId: 'pay', label: 'Pay' },
          { transitionId: 'undo', label: 'Undo' },
        ],
      },
      {
        entity: { targetId: entity('parcel') },
        transitions: [{ transitionId: 'recall', label: 'Recall' }],
      },
    ],
  };
  const review = (reverseStepId?: string) => {
    const rule = {
      ruleId: 'booking',
      sourceTypeId: ZORBLE,
      postStepId: 'pay',
      ...(reverseStepId && { reverseStepId }),
    };
    return liveChangeWords(
      {
        kind: 'declareLiveChange',
        of: '00000000-0000-4000-8000-000000000018',
        names: { of: 'Adds a posting rule', does: 'ends' },
      },
      { ...design, postingRules: [rule] },
      { ...design, postingRules: [{ ...rule, retired: true }] },
    )[1];
  };
  const words =
    '“Pay” on Zorbles stops posting new entries today. Existing entries stay in the books. ';
  assert.equal(
    review(),
    words + 'This rule has no reverse step.',
    'a rule without a reverse step promised one',
  );
  assert.equal(
    review('undo'),
    words + 'You can still use “Undo” to reverse an individual entry.',
    'the review lost the actual way back',
  );
  assert.equal(
    review('recall'),
    words + 'This rule has no reverse step.',
    'an action on another record type was offered as a reversal',
  );
});

test('one that wrote nothing is refused, never called ended', () => {
  const one = zorbles();
  const twice = one.ship(look('teal'));
  assert.match(
    one.ends(twice, { instead: look('teal') }),
    /does what it does today/u,
  );
});

test('a place to sign, and a credit for corrected time, are refused as money is', () => {
  const holdsWhat = (kind: string, more: Json) => {
    const one = zorbles();
    const of = '00000000-0000-4000-8000-000000000009';
    one.chain.push({
      ...one.chain.at(-1)!,
      id: of,
      change: { kind, ...more } as never,
    });
    return one.ends(of);
  };
  const refused = /holds money, stock or a signature/u;
  assert.match(
    holdsWhat('addDocumentField', { type: 'signature', label: 'Sign' }),
    refused,
  );
  assert.match(
    holdsWhat('declareTimeCorrections', { entity: ZORBLE, credit: ZORBLE }),
    refused,
  );
});

test('a record type with many boxes and lines comes back in one change', () => {
  const one = company(DESIGN);
  one.ship(type('Quint', []));
  const many = (count: number, name: string): Json[] =>
    Array.from({ length: count }, (_, index) => ({
      label: `${name} ${String(index)}`,
      type: 'choice',
      options: ['Blue', 'Red', 'Green'],
    }));
  const set = one.ship({
    kind: 'changeSet',
    patches: [
      type('Zorble', many(20, 'Box')),
      {
        kind: 'addLineTable',
        entity: ZORBLE,
        label: 'Part',
        fields: [
          { label: 'Name', type: 'text', required: true },
          ...many(12, 'Mark'),
        ],
      },
    ],
  });
  const before = one.stored();
  assert.equal(one.ends(set), 'live');
  assert.equal(one.ends(one.chain.at(-1)!.id), 'live');
  assert.equal(text(one.stored()), text(before));
  // One change holds at most 64 KiB (0029).
  const bytes = JSON.stringify(one.chain.at(-1)!.change).length;
  assert.ok(bytes < 40_000, String(bytes));
});

// What a change like this does is never taken from anybody: the service refuses
// it in words (`live-change-stands`, on PostgreSQL).
test('the assistant may name an earlier change', async () => {
  const one = zorbles();
  const of = one.ship(field('Note'));
  const drafted = async (input: unknown) => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareLiveChange'] },
      },
      { name: DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    return draftPatchFromRequest(
      {
        modelId: 'declare-live-change',
        next() {
          const answer = answers.shift();
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer ? [{ id: 'c', ...answer }] : [],
          });
        },
      },
      'We do not need the note any more',
      customizationTargets(normalizeApplicationPackage(one.design()) as never),
      { maximumRepairs: 0 },
    );
  };
  const asked = { kind: 'declareLiveChange', of };
  const made = await drafted(asked);
  assert.ok('status' in made && made.status === 'parsed', JSON.stringify(made));
  assert.deepEqual(made.patch, asked);
  assert.equal(one.save(made.patch), 'live');
});

test('a live design in older words of ours loses only what ends', () => {
  const one = zorbles();
  const note = one.ship(field('Note'));
  const action = one.ship(finish());
  const said = 'Zorble detail';
  assert.ok(text(one.stored()).includes(said));
  one.inOldWords(said, 'Everything about one Zorble');
  assert.equal(one.ends(note), 'live');
  assert.equal(one.ends(action), 'live');
  assert.ok(!text(one.stored()).includes(said));
  assert.ok(text(one.stored()).includes('Everything about one Zorble'));
  assert.ok(!JSON.stringify(one.design()).includes('action_finish'));
});

test('a link that had to be chosen does not come back as a must in silence', () => {
  const one = company(DESIGN);
  const set = one.ship({
    kind: 'changeSet',
    patches: [
      type('Zorble', []),
      type('Quint', []),
      {
        kind: 'addLink',
        entity: ZORBLE,
        label: 'Belongs to',
        target: entity('quint'),
        required: true,
      },
    ],
  });
  assert.equal(one.ends(set, { member: 2 }), 'live');
  holds(one);
  const gone = one.chain.at(-1)!.id;
  assert.match(one.ends(gone), /may have nothing in “[^”]+”\. Say what/u);
  assert.equal(one.ends(gone, { old: 'newOnly' }), 'live');
  assert.ok(
    one.rows('relations').some((row) => row.olderMayLack === 'newOnly'),
  );
  holds(one);
});

test('the answer about older records is asked for each box by itself', () => {
  const one = zorbles();
  const boxes = ['Tint', 'Weight'].map((label) => ({
    label,
    of: one.ship(field(label)),
  }));
  const must = (label: string): Json => ({
    ...field(label),
    field: { label, type: 'text', required: true },
  });
  const [tint, weight] = boxes as [(typeof boxes)[0], (typeof boxes)[0]];
  assert.equal(
    one.ends(tint.of, { instead: must('Tint'), old: 'whenEdited' }),
    'live',
  );
  // What was said about the one says nothing about the other.
  assert.match(
    one.ends(weight.of, { instead: must('Weight') }),
    /may have nothing in “Weight”/u,
  );
  holds(one);
});

test('what a company answered to a version of ours and what it ended since are one list', () => {
  const [a, b, e] = ['1', '2', '3'].map(
    (end) => `00000000-0000-4000-8000-00000000000${end}`,
  ) as [string, string, string];
  const changes = [look('teal'), look('plum')].map((change) =>
    CustomizationPatchSchema.parse(change),
  );
  const answer = (patchId: string, to: Json | null) => ({
    patchId,
    member: 0,
    findings: [{ code: 'ASKED', subject: 'ASKED' }],
    from: '0'.repeat(64),
    changes: 2,
    answer: to
      ? { do: 'change' as const, to }
      : { do: 'leaveOut' as const, with: [] },
  });
  const given = [answer(a, look('rust')), answer(b, null)];
  const ending = CustomizationPatchSchema.parse({
    kind: 'declareLiveChange',
    of: a,
  });
  const stands = (chain: typeof changes, ids: readonly string[]) =>
    standingMembers(chain, ids, given).map(([one]) => one && accentOf(one));
  const accentOf = (one: object) => (one as { accent?: string }).accent ?? null;
  assert.deepEqual(stands(changes, [a, b]), ['rust', null]);
  assert.deepEqual(stands([...changes, ending], [a, b, e]), [null, null, null]);
  // The ending ends: the answer that was given stands again.
  const back = CustomizationPatchSchema.parse({
    kind: 'declareLiveChange',
    of: e,
  });
  assert.deepEqual(
    stands(
      [...changes, ending, back],
      [a, b, e, '00000000-0000-4000-8000-000000000004'],
    ),
    ['rust', null, null, null],
  );
});

test('a retained field and a create button end on the actual design, one at a time', () => {
  const one = company(DESIGN);
  one.ship({ kind: 'changeSet', patches: forms });
  const formula = one.ship(calculation);
  const start = one.ship(lookup);
  const press = one.ship(
    recordGenerationIds(DeclareDocumentGenerationSchema.parse(button)),
  );
  const binding = bindLineTotals(normalizeApplicationPackage(one.design()));
  assert.ok(binding.status === 'bound', JSON.stringify(binding));
  assert.ok(binding.binding.derived.has(entity('zorble')));
  const end = (of: string) => {
    const before = one.design();
    const change = one.drafted({ kind: 'declareLiveChange', of });
    assert.ok(
      typeof change !== 'string' && change.kind === 'declareLiveChange',
      JSON.stringify(change).slice(0, 180),
    );
    assert.equal(one.ends(of), 'live');
    const words = liveChangeWords(change, before, one.design()).join(' ');
    assert.doesNotMatch(words, /take this back/u);
    assert.match(words, /review it/u);
    same('ending survives upgrade', text(one.upgraded()), text(one.stored()));
    assert.match(
      one.ends(one.chain.at(-1)!.id),
      /holds money, stock or a signature/u,
    );
    return words;
  };
  assert.match(end(press), /including drafts, keep their values and links/u);
  assert.match(end(start), /keeps its saved value/u);
  assert.match(one.ends(formula), /by hand again/u);
  assert.match(
    one.ends(formula, { instead: calculation }),
    /holds money, stock or a signature/u,
  );
  assert.equal(
    one
      .rows('derivedDecimals')
      .filter((r) => r.fieldId === calculation.value.fieldId).length,
    1,
  );
});

test('a previous source cannot silently return when a newer starting value ends', () => {
  const one = company(DESIGN);
  one.ship({ kind: 'changeSet', patches: forms });
  one.ship(lookup);
  one.ship({
    kind: 'addField',
    entity: entity('nimble'),
    field: { label: 'Spare', type: 'decimal', scale: 0 },
  });
  const later = one.ship({
    ...lookup,
    from: lookup.from.replace('nimble_normal', 'nimble_spare'),
  });
  assert.match(
    one.ends(later),
    /different rule would take its place/u,
    'an earlier writer returned',
  );
});

test('ending a rule cannot expose a saved answer from a hidden input', () => {
  const hidden = (type: string, ...hiddenFields: string[]) => ({
    kind: 'declareRoleReads',
    roleKey: 'technician',
    entity: entity(type),
    hiddenFields,
  });
  const answer = company(DESIGN);
  answer.ship({ kind: 'changeSet', patches: forms });
  answer.ship(technicianRole(answer.design()));
  const formula = answer.ship(calculation);
  answer.ship(hidden('zorble', box('zorble_price')));
  assert.match(
    answer.ends(formula),
    /reveal a hidden field/u,
    'a hidden calculation became visible',
  );
  answer.ship(hidden('zorble', box('zorble_price'), box('zorble_amount')));
  // The distinct approval for restoring manual entry still stands.
  assert.match(answer.ends(formula), /by hand again/u);

  const copy = company(DESIGN);
  copy.ship({ kind: 'changeSet', patches: forms });
  copy.ship(technicianRole(copy.design()));
  const start = copy.ship(lookup);
  copy.ship(hidden('nimble', box('nimble_normal')));
  assert.match(
    copy.ends(start),
    /reveal a hidden field/u,
    'a hidden lookup became visible',
  );
  copy.ship(hidden('zorble', box('zorble_usual')));
  assert.equal(copy.ends(start), 'live');
});

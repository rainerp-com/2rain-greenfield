/**
 * APPROVAL-FORM-1: the Customize form for the approval of a move. The form is
 * read as a person reads it (options and boxes by their words), posted as a
 * browser posts it, and the change composed from that post is what is shown.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  approvalForm,
  renderApprovalSlot,
} from '../../apps/web/src/component-registry.js';
import {
  previewApproval,
  sameApproval,
  type StaffApprovalScreen,
} from '../../apps/web/src/staff-approval-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  composeMoveApproval,
  customizationTargets,
  draftingSystemPrompt,
  matchesMoveApproval,
  moveApprovalTargets,
  recordedApprovals,
  savedMoveApproval,
  storedAs,
} from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const quote = `${NS}:entity.custom_quote`;
const line = `${NS}:entity.custom_quote_lines`;
const approveRight = `${NS}:permission.custom_quote_approve_open`;
const readRight = `${NS}:permission.custom_quote_read`;
type Json = Record<string, unknown>;
const released = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;

const role = (roleKey: string, label: string, held: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: { roleKey, label, applicationPermissions: held },
});
const on = { kind: 'requireApproval', entity: quote, action: 'Open' };
const named = (roleKey: string) => ({
  ...on,
  approver: { kind: 'role', roleKey },
});
const DESIGN = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Quote',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    {
      kind: 'declareLifecycle',
      entity: quote,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Live' }, { label: 'Done' }],
      transitions: [
        { label: 'Open', from: 'Draft', to: 'Live' },
        { label: 'Close', from: 'Live', to: 'Done' },
      ],
    },
  ],
};
const ROLES = [
  role('quote-desk', 'Quote desk', [approveRight, readRight]),
  role('quote-lead', 'Quote lead', [approveRight, readRight]),
  role('blind', 'Blind desk', [approveRight]),
  role('reader', 'Quote reader', [readRight]),
];

function world(...patches: readonly unknown[]) {
  const applied = applyCustomizationPatches(released, [
    DESIGN,
    ...patches,
  ] as never);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 400),
  );
  const authored = (applied as { authored: Json }).authored;
  const definition = normalizeApplicationPackage(authored as never);
  const screen: StaffApprovalScreen = {
    types: moveApprovalTargets(definition),
    roles: (definition as { staffRoles?: { roleKey: string; label: string }[] })
      .staffRoles!,
  };
  return { authored, definition, screen };
}
type World = ReturnType<typeof world>;

const unescaped = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** The options of one select, by their words. */
function options(html: string, name: string) {
  const select = new RegExp(
    `<select name="${name}"[^>]*>([\\s\\S]*?)</select>`,
  ).exec(html)?.[1];
  assert.ok(select, 'the form has no ' + name);
  return [...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</gu)].map(
    ([, value, words]) => ({
      value: unescaped(value!),
      words: unescaped(words!),
    }),
  );
}
/** What a browser posts for the hidden controls of the save form. */
function hidden(html: string) {
  const form = [...html.matchAll(/<form method="post">([\s\S]*?)<\/form>/gu)]
    .map(([, body]) => body!)
    .find((body) => body.includes('Save draft'));
  assert.ok(form, 'nothing to save is offered');
  return Object.fromEntries(
    [...form.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/gu)].map(
      ([, name, value]) => [name!, unescaped(value!)],
    ),
  );
}
/** A person fills the form by its words and previews it. */
function preview(
  { screen, definition, authored }: World,
  picked: {
    move: RegExp;
    needed?: false;
    who?: string;
    asker?: true;
  },
) {
  const html = approvalForm('base', screen);
  const pick = (name: string, words: RegExp) => {
    const found = options(html, name).filter((one) => words.test(one.words));
    assert.equal(found.length, 1, `${name}: ${String(words)}`);
    return found[0]!.value;
  };
  const request = previewApproval({
    previewBase: 'base',
    previewLabel: 'Approval of a move',
    previewApprovalMove: pick('previewApprovalMove', picked.move),
    previewApprovalNeed: picked.needed === false ? 'no' : 'yes',
    previewApprovalRole: pick(
      'previewApprovalRole',
      new RegExp(`^${picked.who ?? 'Anyone who may approve it'}$`, 'u'),
    ),
    ...(picked.asker && { previewApprovalAsker: 'yes' }),
  });
  assert.ok(request, 'the posted form was not read');
  return {
    request,
    composed: composeMoveApproval(definition, authored, request),
  };
}

test('the form offers each move of a record type and says what it needs now', () => {
  const plain = world(on, ...ROLES, named('quote-desk'));
  const moves = options(
    approvalForm('base', plain.screen),
    'previewApprovalMove',
  ).map(({ words }) => words);
  assert.ok(moves.includes('Quote: Open (approved by Quote desk)'));
  assert.ok(moves.includes('Quote: Close'));
  // Two moves that read the same cannot be told apart by their label.
  const twice = structuredClone(plain.definition) as unknown as {
    stateMachines: {
      entity: { targetId: string };
      transitions: { label: string }[];
    }[];
  };
  twice.stateMachines.find(
    ({ entity }) => entity.targetId === quote,
  )!.transitions[1]!.label = 'Open';
  assert.ok(
    !moveApprovalTargets(twice as never).some(({ entity }) => entity === quote),
    'a move that shares its label with another was offered',
  );
});

test('a line table’s own moves are not offered: approvals are asked on the record', () => {
  const { definition } = world(
    {
      kind: 'addLineTable',
      entity: quote,
      label: 'Lines',
      fields: [{ label: 'Description', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: line,
      initial: 'Waiting',
      states: [{ label: 'Waiting' }, { label: 'Packed' }],
      transitions: [{ label: 'Pack', from: 'Waiting', to: 'Packed' }],
    },
  );
  const offered = moveApprovalTargets(definition).map(({ entity }) => entity);
  assert.ok(offered.includes(quote));
  assert.ok(!offered.includes(line));
});

test('the role a person picks by name is the role the change stores, on the preview and on the save', () => {
  const made = world(on, ...ROLES);
  for (const [who, roleKey] of [
    ['Quote desk', 'quote-desk'],
    ['Quote lead', 'quote-lead'],
  ] as const) {
    const { request, composed } = preview(made, { move: /^Quote: Open/u, who });
    assert.ok(composed.status === 'proposed', JSON.stringify(composed));
    assert.deepEqual(
      composed.change,
      { ...named(roleKey) },
      'APPROVAL-FORM-1 role: the change stores another role than the one picked',
    );
    assert.ok(sameApproval(composed.stored, request));
    assert.match(
      composed.sentences.join(' '),
      new RegExp(`decided by the staff role "${who}"`, 'u'),
      'APPROVAL-FORM-1 role: the page shows another role than the one picked',
    );
    const page = renderApprovalSlot('properties', 'base', {
      ...made.screen,
      request,
      sentences: composed.sentences,
      offer: 'f'.repeat(64),
    })!;
    assert.match(page, new RegExp(`decided by the staff role &quot;${who}`));
    const again = previewApproval(hidden(page));
    assert.deepEqual(
      again,
      request,
      'APPROVAL-FORM-1 role: Save draft posts another choice than the one shown',
    );
    const saved = composeMoveApproval(made.definition, made.authored, again);
    assert.ok(saved.status === 'proposed');
    assert.deepEqual(
      saved.change,
      composed.change,
      'APPROVAL-FORM-1 role: Save draft saves another change than the one shown',
    );
  }
});

test('put on, let the asker decide, change only who approves, take off', () => {
  const bare = world(...[]);
  const put = preview(bare, { move: /^Quote: Open$/u }).composed;
  assert.ok(put.status === 'proposed');
  assert.deepEqual(put.change, on);
  assert.match(put.sentences.join(' '), /now needs an approval/u);
  const asker = preview(bare, { move: /^Quote: Open$/u, asker: true }).composed;
  assert.ok(asker.status === 'proposed');
  assert.deepEqual(asker.change, { ...on, requesterMayDecide: true });
  const live = world(on, ...ROLES, named('quote-desk'));
  const lead = preview(live, { move: /^Quote: Open/u, who: 'Quote lead' });
  assert.ok(lead.composed.status === 'proposed');
  assert.match(
    lead.composed.sentences.join(' '),
    /"Quote lead" \(was the staff role "Quote desk"\)/u,
  );
  // The role left in the list says nothing about a move that needs none.
  const off = preview(live, {
    move: /^Quote: Open/u,
    needed: false,
    who: 'Quote desk',
  }).composed;
  assert.ok(off.status === 'proposed');
  assert.deepEqual(off.change, { ...on, required: false });
  assert.match(off.sentences.join(' '), /no longer needs an approval/u);
  assert.deepEqual(savedMoveApproval(off.change), off.stored);
});

test('a refusal is the engine’s own sentence, beside the field it is about', () => {
  const live = world(on, ...ROLES);
  const wanted = (
    made: World,
    picked: Parameters<typeof preview>[1],
    field: 'move' | 'approver',
    message: RegExp,
  ) => {
    const { request, composed } = preview(made, picked);
    assert.ok(composed.status === 'refused', JSON.stringify(composed));
    assert.equal(composed.field, field, composed.message);
    assert.match(composed.message, message);
    const html = approvalForm('base', {
      ...made.screen,
      request,
      refusal: composed,
    });
    const name =
      field === 'move' ? 'previewApprovalMove' : 'previewApprovalRole';
    assert.match(
      html,
      new RegExp(
        `name="${name}"[^>]*aria-describedby="approval-refusal"[\\s\\S]*?</select></label><p role="alert" id="approval-refusal"`,
        'u',
      ),
    );
  };
  const open = /^Quote: Open/u;
  wanted(
    live,
    { move: open, who: 'Quote reader' },
    'approver',
    /“Quote reader” is named as the approver of “Quote” but may not “Approve Open”/u,
  );
  wanted(
    live,
    { move: open, who: 'Blind desk' },
    'approver',
    /“Blind desk” .* may not .*custom_quote_read/u,
  );
  const desk = world(on, ...ROLES, named('quote-desk'));
  wanted(
    desk,
    { move: open, who: 'Quote desk' },
    'approver',
    /“Quote desk” is already the approver/u,
  );
  wanted(
    desk,
    { move: open, who: 'Quote lead', asker: true },
    'move',
    /take it off first to change it/u,
  );
  wanted(
    desk,
    { move: /^Quote: Close$/u, needed: false },
    'move',
    /does not need an approval/u,
  );
});

test('only a post of this form is read, and names are escaped', () => {
  const good = {
    previewApprovalMove: `${quote}|Open`,
    previewApprovalNeed: 'yes',
    previewApprovalRole: '',
  };
  assert.ok(previewApproval(good));
  assert.equal(previewApproval({ previewLabel: 'x' }), undefined);
  for (const bad of [
    { ...good, previewApprovalMove: 'Open' },
    { ...good, previewApprovalMove: `${NS}:permission.x|Open` },
    { ...good, previewApprovalNeed: 'maybe' },
    { ...good, previewApprovalAsker: 'on' },
    { previewApprovalMove: good.previewApprovalMove },
  ])
    assert.equal(previewApproval(bad), null, JSON.stringify(bad));
  const html = approvalForm('base', {
    types: [{ entity: quote, label: '<b>', moves: [{ action: '"Go"' }] }],
    roles: [{ roleKey: 'a', label: '<i>' }],
  });
  assert.doesNotMatch(html, /<b>|<i>|"Go"/u);
});

test('the assistant is told the settings a change of approver must repeat', () => {
  const { definition } = world(on, ...ROLES, named('quote-desk'));
  const prompt = draftingSystemPrompt(
    customizationTargets(definition as never),
  );
  assert.ok(
    prompt.includes(
      `- ${quote} "Open" — Quote: approver quote-desk, requesterMayDecide false`,
    ),
  );
});

// APPROVAL-FORM-2: what the staff worker asks before it prepares a review.
test('only the change this form would build is one it recognises', () => {
  const live = world(on, ...ROLES);
  const same = (made: World, change: unknown) =>
    matchesMoveApproval(made.definition, made.authored, change);
  assert.ok(same(live, named('quote-desk')));
  assert.ok(same(live, { ...on, required: false }));
  assert.ok(same(live, { ...on, action: 'Close' }));
  for (const [change, why] of [
    [on, 'an approval that is already on'],
    [{ ...on, action: 'Close', required: true }, 'other bytes'],
    [{ ...on, action: 'close' }, 'a move by another spelling'],
    [named('quote-reader'), 'a role that may not approve'],
    [
      {
        ...on,
        action: 'Close',
        argumentFields: [`${NS}:field.custom_quote_name`],
      },
      'values the asker enters',
    ],
    [
      { kind: on.kind, entity: quote, changes: true, whileIn: ['Live'] },
      'edits',
    ],
    [{ kind: 'saveStaffRole' }, 'another kind'],
  ] as const)
    assert.ok(!same(live, change), why);
  // A line's own moves are not on the form, so not in the review either.
  const lines = world(
    {
      kind: 'addLineTable',
      entity: quote,
      label: 'Lines',
      fields: [{ label: 'Description', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: line,
      initial: 'Waiting',
      states: [{ label: 'Waiting' }, { label: 'Packed' }],
      transitions: [{ label: 'Pack', from: 'Waiting', to: 'Packed' }],
    },
  );
  assert.ok(!same(lines, { ...on, entity: line, action: 'Pack' }));
});

// APPROVAL-FORM-2, review findings S1 and S2.
test('taking an approval off, and naming a role, say who must be given the role again', () => {
  const live = world(on, ...ROLES, named('quote-desk'));
  const off = preview(live, { move: /^Quote: Open/u, needed: false }).composed;
  assert.ok(off.status === 'proposed');
  assert.match(
    off.sentences.join(' '),
    /no longer needs an approval \(was decided by the staff role "Quote desk"\)\. When this goes live, everyone but the owner loses the right to approve it\. If the approval is put back later, the people who approve must be given the staff role "Quote desk" again\./u,
    'the reviewer is not told who loses the right to approve',
  );
  const name = preview(world(on, ...ROLES), {
    move: /^Quote: Open/u,
    who: 'Quote desk',
  }).composed;
  assert.ok(name.status === 'proposed');
  assert.match(
    name.sentences.join(' '),
    /Anyone given that role before it could approve, or before this approval was last taken off, must be given it again/u,
  );
  const html = approvalForm('base', live.screen);
  assert.match(
    html,
    /Last, on the Decisions page, give the role again to everyone who already had it/u,
  );
  assert.match(html, /If the person who asks may decide there now, tick that/u);
});

test('one approval is recorded in one spelling, whoever wrote it', () => {
  const spelled = { ...on, required: true, requesterMayDecide: false };
  assert.deepEqual(recordedApprovals(spelled as never), on);
  assert.deepEqual(
    recordedApprovals({
      kind: 'changeSet',
      patches: [spelled, ROLES[0]],
    } as never),
    { kind: 'changeSet', patches: [on, ROLES[0]] },
  );
  for (const kept of [
    { ...on, requesterMayDecide: true },
    { ...on, required: false },
    named('quote-desk'),
  ])
    assert.deepEqual(recordedApprovals(kept as never), kept);
  // A draft from before is the same change to the form and to the worker.
  const live = world(on, ...ROLES);
  const older = { ...named('quote-desk'), requesterMayDecide: false };
  assert.ok(matchesMoveApproval(live.definition, live.authored, older));
  assert.ok(storedAs(named('quote-desk') as never, older));
  assert.ok(!storedAs(named('quote-lead') as never, older));
  assert.ok(
    !storedAs({ ...on, requesterMayDecide: true } as never, {
      ...on,
      requesterMayDecide: false,
    }),
    'an approval the asker may decide passes for one they may not',
  );
});

test('an approval that also collects values is not taken off here', () => {
  const made = world({
    ...on,
    argumentFields: [`${NS}:field.custom_quote_name`],
  });
  const { composed } = preview(made, { move: /^Quote: Open/u, needed: false });
  assert.ok(
    composed.status === 'refused',
    'taking it off would leave the move writing the values with no approval',
  );
  assert.equal(
    composed.message,
    'This approval also collects values, so it cannot be taken off here.',
  );
  assert.ok(
    !matchesMoveApproval(made.definition, made.authored, {
      ...on,
      required: false,
    }),
  );
});

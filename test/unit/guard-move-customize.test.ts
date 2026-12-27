/**
 * CROSS-RECORD-RULES S1 (docs/design-notes/CROSS-RECORD-RULES.md §2): the
 * `guardMove` Customize member, `linkedIn` only. It compiles to one X3
 * guard bound to every move into the action's target state; the screen form
 * and the drafter choose from the same catalog; the preview and the refusals
 * are one sentence each. Assembly and Fabrication are test cases only.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CUSTOMIZATION_PATCH_KINDS,
  DRAFTER_KIND_NAMES,
  DRAFT_CUSTOMIZATION_TOOL,
  GUARD_MOVE_RULE_LOCAL_PREFIX,
  applyCustomizationPatches,
  compileInSandbox,
  customizationTargets,
  draftPatchFromRequest,
  guardMoveDefaultMessage,
  guardMoveTargets,
  linkedInGuardShape,
  parseCustomizationPatch,
  renderReleaseDiff,
  type DiffDefinition,
  serializeRelease,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const at = (local: string) => `${NS}:${local}`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);

const assembly = at('entity.custom_assembly');
const fabrication = at('entity.custom_fabrication');
const link = at('relation.custom_assembly_fabrication');
const types = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Fabrication',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Number', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Assembly',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Number', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: assembly,
      label: 'Fabrication',
      target: fabrication,
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: fabrication,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'In progress' }, { label: 'Done' }],
      transitions: [
        { label: 'Begin', from: 'Open', to: 'In progress' },
        { label: 'Finish', from: 'In progress', to: 'Done' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: assembly,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Started' }, { label: 'Held' }],
      transitions: [
        { label: 'Start', from: 'Planned', to: 'Started' },
        // A second action into Started: the guard covers the state (X3 A3).
        { label: 'Resume', from: 'Held', to: 'Started' },
        { label: 'Hold', from: 'Planned', to: 'Held' },
      ],
    },
  ],
} as unknown as CustomizationPatch;
const guard = {
  kind: 'guardMove',
  entity: assembly,
  action: 'Start',
  requires: { kind: 'linkedIn', link, states: ['Done'] },
} as unknown as CustomizationPatch;

function apply(chain: readonly CustomizationPatch[]) {
  return applyCustomizationPatches(base, chain);
}
function authored(chain: readonly CustomizationPatch[]): Row {
  const result = apply(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}
function refusalOf(change: unknown): string {
  const result = apply([types, change as CustomizationPatch]);
  assert.equal(result.status, 'refused', JSON.stringify(result));
  const { code, message } = result as { code: string; message: string };
  assert.equal(code, 'CUSTOMIZE_GUARD_MOVE_INVALID', message);
  return message;
}
const rulesOf = (d: Row) => (d.formulaRules ?? []) as Row[];

test('guardMove is a patch kind the drafter emits, in its own draft', () => {
  assert.ok(CUSTOMIZATION_PATCH_KINDS.includes('guardMove'));
  assert.ok(DRAFTER_KIND_NAMES.includes('guardMove'));
  assert.equal(parseCustomizationPatch(guard).status, 'parsed');
  assert.equal(
    parseCustomizationPatch({ ...guard, extra: true }).status,
    'invalid',
  );
  // S1 has linkedIn only (everyIn / noneIn / ownIn are S2).
  assert.equal(
    parseCustomizationPatch({
      ...guard,
      requires: { kind: 'everyIn', via: link, states: ['Done'] },
    }).status,
    'invalid',
  );
  const grouped = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [guard, guard],
  });
  assert.equal(grouped.status, 'unsupported');
  assert.equal(
    (grouped as { missingCapability: string }).missingCapability,
    'move rules in a grouped draft',
  );
});

test('the catalog lists the moves and the links to record types with stages', () => {
  const targets = guardMoveTargets(authored([types]) as never);
  assert.deepEqual(
    targets.filter((t) => t.linkedLifecycles.length).map((t) => t.entityId),
    [assembly],
    'Fabrication links nothing, so no rule on a link is offered',
  );
  // FACTS-1: Assembly links to Fabrication, and only that is offered there.
  const linkedTo = targets.filter((t) => t.entityId !== assembly);
  assert.deepEqual(
    linkedTo.map((t) => [
      t.label,
      t.linkedLifecycles,
      t.linkedHere?.map((from) => [from.relationId, from.label]),
      t.booked ?? t.lineAnswers ?? t.parts ?? t.clocks ?? t.signatures ?? null,
    ]),
    [['Fabrication', [], [[link, 'Assembly']], null]],
  );
  const target = targets.find((t) => t.entityId === assembly);
  assert.deepEqual(
    target!.moves.map((m) => [m.label, m.to]),
    [
      ['Start', 'Started'],
      ['Resume', 'Started'],
      ['Hold', 'Held'],
    ],
  );
  assert.deepEqual(
    target!.linkedLifecycles.map((l) => [
      l.link,
      l.targetLabel,
      l.states.map((s) => s.label),
    ]),
    [[link, 'Fabrication', ['Open', 'In progress', 'Done']]],
  );
  assert.deepEqual(
    customizationTargets(authored([types]) as never).guardMoves,
    targets,
  );
});

test('apply writes one TRUE-only X3 guard over the linked state, bound to every move into Started', () => {
  const before = authored([types]);
  const d = authored([types, guard]);
  const added = rulesOf(d).filter(
    (r) => !rulesOf(before).some((old) => old.ruleId === r.ruleId),
  );
  assert.equal(added.length, 1);
  const [rule] = added as [Row];
  assert.equal(
    rule.ruleId,
    at(`${GUARD_MOVE_RULE_LOCAL_PREFIX.slice(0, -1)}_assembly_start_1`),
  );
  assert.deepEqual(rule.boundOperationIds, [
    at('operation.custom_assembly_action_start'),
    at('operation.custom_assembly_action_resume'),
  ]);
  assert.deepEqual(rule.fieldAnchors, [link]);
  assert.equal(
    rule.message,
    'Assembly cannot start yet: it needs the linked Fabrication to be Done.',
  );
  assert.equal(
    rule.message,
    guardMoveDefaultMessage('Assembly', 'Start', 'Fabrication', ['Done']),
  );
  assert.deepEqual(linkedInGuardShape(rule as never), {
    relationId: link,
    fieldId: at('derived_state_field.machine.custom_fabrication'),
    stateIds: [at('state.custom_fabrication_done')],
  });
  // Two stages are "any"; the owner's sentence replaces the default.
  const two = rulesOf(
    authored([
      types,
      {
        ...guard,
        requires: { kind: 'linkedIn', link, states: ['done', 'In progress'] },
        message: 'Finish the fabrication first.',
      } as unknown as CustomizationPatch,
    ]),
  ).at(-1)!;
  assert.equal((two.predicate as Row).kind, 'any');
  assert.equal(two.message, 'Finish the fabrication first.');
  assert.deepEqual(linkedInGuardShape(two as never)?.stateIds, [
    at('state.custom_fabrication_done'),
    at('state.custom_fabrication_in_progress'),
  ]);
});

test('each refusal is one sentence that names what is offered (note §2.3, A10)', () => {
  assert.equal(
    refusalOf({ ...guard, action: 'Launch' }),
    '"Assembly" has no action "Launch". Its actions are: Start, Resume, Hold.',
  );
  assert.equal(
    refusalOf({
      ...guard,
      requires: { kind: 'linkedIn', link, states: ['Finished'] },
    }),
    'Fabrication has no stage "Finished". Its stages are: Open, In progress, Done.',
  );
  assert.equal(
    refusalOf({
      ...guard,
      requires: {
        kind: 'linkedIn',
        link: at('relation.custom_assembly_nothing'),
        states: ['Done'],
      },
    }),
    `Assembly has no link "${at('relation.custom_assembly_nothing')}" to a record type with stages.`,
  );
  // A machine a capability or the kernel moves cannot wait (X3 A2).
  const orders = guardMoveTargets(base as never).map((t) => t.entityId);
  assert.ok(!orders.includes(at('entity.purchase_order')));
  // A10: a move a customer decides runs in SQL with no guard.
  const decided = authored([types]);
  (decided as { customerLinks?: unknown[] }).customerLinks = [
    {
      definitionId: at('link.custom_assembly_ok'),
      entityId: assembly,
      label: 'OK',
      purpose: {
        kind: 'decide',
        approveOperationId: at('operation.custom_assembly_action_resume'),
        declineOperationId: at('operation.custom_assembly_action_hold'),
      },
    },
  ];
  const refused = applyCustomizationPatches(decided, [guard]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { message: string }).message,
    '"Start" on Assembly is decided by the customer, so it cannot wait for other records. Remove the customer decision first.',
  );
});

test('the preview says what is refused and that an empty link refuses (A9)', () => {
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(
      authored([types]),
    ) as unknown as DiffDefinition,
    to: normalizeApplicationPackage(
      authored([types, guard]),
    ) as unknown as DiffDefinition,
    storage: [],
  });
  assert.ok(
    text.includes(
      'Start and Resume on Assembly will be refused unless the linked Fabrication is Done. If no Fabrication is linked, start is refused.',
    ),
    text,
  );
});

test('the release compiles: the X3 binder admits the guard', async () => {
  const compiled = await compileInSandbox({
    acknowledgement,
    base,
    chain: [types, guard],
    tip: serializeRelease(tip),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 600),
  );
});

function scripted(answers: readonly { tool: string; input: unknown }[]) {
  let index = 0;
  const model: DraftingModel = {
    modelId: 'guard-move-scripted',
    next() {
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: 'c' + String(index),
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
  return model;
}

test('the drafter chooses listed IDs and drafts the same member the form does', async () => {
  const offers = customizationTargets(authored([types]) as never);
  const target = offers.guardMoves!.find((t) => t.entityId === assembly);
  const choice = {
    kind: 'guardMove',
    entity: assembly,
    action: target!.moves[0]!.operationId,
    link,
    states: [target!.linkedLifecycles[0]!.states.at(-1)!.stateId],
  };
  const draft = (input: unknown) =>
    draftPatchFromRequest(
      scripted([
        {
          tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
          input: { kinds: ['guardMove'] },
        },
        { tool: DRAFT_CUSTOMIZATION_TOOL, input },
      ]),
      'Make Start on Assembly wait for its Fabrication to be done',
      offers,
    );
  const proposal = await draft(choice);
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.deepEqual((proposal as { patch: unknown }).patch, guard);
  // An unknown stage or an unlisted link is never turned into a member.
  for (const wrong of [
    { ...choice, states: [at('state.custom_fabrication_finished')] },
    { ...choice, link: at('relation.custom_other') },
  ])
    assert.notEqual((await draft(wrong)).status, 'parsed');
});

test('the screen form offers "Rule on an action" and drafts with its preview', async () => {
  const offers = customizationTargets(authored([types]) as never);
  const drafts: unknown[] = [];
  const service = {
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        patches: [],
      }),
    targets: () => Promise.resolve(offers),
    draft: (patch: unknown) => {
      drafts.push(patch);
      return Promise.resolve({ status: 'refused', message: 'stop here' });
    },
  } as unknown as Parameters<typeof renderCustomizeScreen>[0];
  const overview = await renderCustomizeScreen(service, '/?customize', null);
  assert.match(
    overview.html,
    /Rule on an action: Assembly waits for the linked Fabrication/u,
  );
  assert.match(
    overview.html,
    /If no Fabrication is linked, the action is refused\./u,
  );
  const response = await renderCustomizeScreen(service, '/?customize', {
    action: 'draft',
    kind: 'guardMove',
    entityId: assembly,
    link,
    operationId: at('operation.custom_assembly_action_start'),
    [`stage:${at('state.custom_fabrication_done')}`]: 'on',
    message: '',
  });
  assert.deepEqual(drafts, [guard], response.html.slice(0, 400));
});

test('review FIX 1: a refused move shows the guard sentence as text, with the code as reference', async () => {
  const { moveRefusalOf } =
    await import('../../apps/web/src/validation-refusal.js');
  const { moveRefusalHtml } =
    await import('../../apps/web/src/component-registry.js');
  const { ModuleRuntimeInterpreterError } =
    await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
  const sentence = 'A-1 cannot start yet: Fabrication F-1 is Open, not Done.';
  const refusal = moveRefusalOf(
    new ModuleRuntimeInterpreterError(
      'MODULE_TRANSITION_GUARD_REFUSED',
      sentence,
    ),
  );
  assert.deepEqual(refusal, {
    code: 'MODULE_TRANSITION_GUARD_REFUSED',
    message: sentence,
  });
  const html = moveRefusalHtml({ refusal: refusal! });
  assert.ok(html.includes(`<p data-move-refusal-sentence>${sentence}</p>`));
  assert.match(
    html,
    /Reference: <code>MODULE_TRANSITION_GUARD_REFUSED<\/code>/u,
  );
  // Other refusals keep their catalog page (the sentence is the guard's only).
  assert.equal(
    moveRefusalOf(
      new ModuleRuntimeInterpreterError('MODULE_VALIDATION_REFUSED', 'x'),
    ),
    undefined,
  );
  assert.equal(
    moveRefusalOf(new Error('MODULE_TRANSITION_GUARD_REFUSED')),
    undefined,
  );
});

test('review FIX 1: a blocking title that contains HTML is escaped, never markup', async () => {
  const { moveRefusalOf } =
    await import('../../apps/web/src/validation-refusal.js');
  const { moveRefusalHtml } =
    await import('../../apps/web/src/component-registry.js');
  const { ModuleRuntimeInterpreterError } =
    await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
  const html = moveRefusalHtml({
    refusal: moveRefusalOf(
      new ModuleRuntimeInterpreterError(
        'MODULE_TRANSITION_GUARD_REFUSED',
        'A-1 cannot start yet: Fabrication <img src=x onerror="alert(1)"> & co is Open, not Done.',
      ),
    )!,
  });
  assert.ok(!html.includes('<img'), html);
  assert.ok(
    html.includes(
      'Fabrication &lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; co is Open',
    ),
    html,
  );
});

/**
 * DRAFT-BUDGET-1: two-stage drafting. The first call reads only the compact
 * catalog and chooses kinds; the second reads the full description and schema
 * of those kinds alone. Scripted models only (no key, no spend).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  DRAFTER_CATALOG_KINDS,
  DRAFTER_KINDS,
  DRAFTING_TOOL,
  KIND_CHOICE_TOOL,
  MAX_CHOSEN_DRAFTER_KINDS,
  customizationTargets,
  describeDrafterSpec,
  draftPatchFromRequest,
  drafterCatalogLines,
  draftingSystemPrompt,
  kindChoiceSystemPrompt,
  kindChoiceTool,
  type DrafterKind,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { estimateInputTokens } from '../../packages/operations-agent/src/index.js';

const application = normalizeApplicationPackage(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
);
const targets = customizationTargets(
  application as unknown as Parameters<typeof customizationTargets>[0],
);

type Request = Parameters<DraftingModel['next']>[0];
type Answer = { readonly tool: string; readonly input: unknown } | null;

/** A model that answers each call from the script and records the request. */
function scripted(answers: readonly Answer[], seen: Request[] = []) {
  let index = 0;
  const model: DraftingModel = {
    modelId: 'two-stage',
    next(request) {
      seen.push(request);
      const answer = answers[index] ?? null;
      index += 1;
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: `c${String(index)}`,
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
  return { model, seen };
}
const choose = (...kinds: unknown[]): Answer => ({
  tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  input: { kinds },
});
const draft = (input: unknown): Answer => ({
  tool: DRAFT_CUSTOMIZATION_TOOL,
  input,
});
const offeredKinds = (request: Request) =>
  (
    request.tools[0]!.inputSchema as {
      properties: { kind: { enum: string[] } };
    }
  ).properties.kind.enum;

const equipment = {
  kind: 'addRecordType',
  label: 'Equipment',
  fields: [
    { label: 'Name', type: 'text' },
    { label: 'Serial number', type: 'text' },
  ],
};

test('stage 1 reads the catalog only; stage 2 is offered exactly the chosen kinds', async () => {
  const { model, seen } = scripted([choose('addRecordType'), draft(equipment)]);
  const result = await draftPatchFromRequest(
    model,
    'Add an Equipment record with a name and a serial number',
    targets,
  );
  assert.equal(result.status, 'parsed');
  assert.equal(seen.length, 2);
  const [first, second] = seen;
  assert.deepEqual(
    first!.tools.map((tool) => tool.name),
    [CHOOSE_CUSTOMIZATION_KINDS_TOOL],
  );
  // The catalog names every kind but describes none of their keys.
  for (const kind of DRAFTER_CATALOG_KINDS)
    assert.match(first!.system, new RegExp(`- ${kind}: `, 'u'), kind);
  assert.doesNotMatch(first!.system, /companyOwnership/u);
  assert.ok(!first!.system.includes(draftingSystemPrompt(targets)));
  // Stage 2: the full targets, the chosen kind and changeSet, no other kind.
  assert.ok(second!.system.startsWith(draftingSystemPrompt(targets)));
  assert.deepEqual(
    second!.tools.map((tool) => tool.name),
    [DRAFT_CUSTOMIZATION_TOOL],
  );
  assert.deepEqual(offeredKinds(second!), [
    'addRecordType',
    'changeSet',
    'unsupported',
    'needKinds',
  ]);
  assert.match(second!.tools[0]!.description, /- addRecordType \{kind, /u);
  assert.doesNotMatch(second!.tools[0]!.description, /- addReportRevision \{/u);
  assert.ok(
    JSON.stringify(second!.tools[0]).length <
      JSON.stringify(DRAFTING_TOOL).length / 4,
  );
});

test('several chosen kinds load each schema, and a change set may use only them', async () => {
  const change = {
    kind: 'changeSet',
    patches: [
      equipment,
      {
        kind: 'declareLifecycle',
        entity: 'northstar.app:entity.custom_equipment',
        initial: 'In service',
        states: [
          { label: 'In service', role: 'success' },
          { label: 'Retired', role: 'blocked' },
        ],
        actions: [{ label: 'Retire', from: ['In service'], to: 'Retired' }],
      },
    ],
  };
  const { model, seen } = scripted([
    choose('declareLifecycle', 'addRecordType', 'changeSet'),
    draft(change),
  ]);
  await draftPatchFromRequest(model, 'Equipment that can be retired', targets);
  const offered = offeredKinds(seen[1]!);
  assert.deepEqual(offered.slice(0, 3), [
    'addRecordType',
    'declareLifecycle',
    'changeSet',
  ]);
  const members = (
    seen[1]!.tools[0]!.inputSchema as {
      properties: {
        patches: { items: { properties: { kind: { enum: string[] } } } };
      };
    }
  ).properties.patches.items.properties.kind.enum;
  assert.deepEqual(members, ['addRecordType', 'declareLifecycle']);
});

test('an unknown kind in stage 1 is refused, repaired once, and never reaches stage 2', async () => {
  const { model, seen } = scripted([
    choose('addSpaceship'),
    choose('addSpaceship', 'addField'),
  ]);
  const result = await draftPatchFromRequest(model, 'Add a spaceship', targets);
  assert.deepEqual(result, {
    status: 'invalid',
    issues: ['unknown kind "addSpaceship"; choose only kinds from the list'],
  });
  assert.equal(seen.length, 2);
  assert.ok(
    seen.every(
      (request) => request.tools[0]!.name === CHOOSE_CUSTOMIZATION_KINDS_TOOL,
    ),
  );
  const feedback = seen[1]!.conversation.at(-1);
  assert.ok(feedback?.role === 'tool' && feedback.results[0]!.isError);
  // An empty choice and one over the cap are refused too.
  for (const kinds of [
    [],
    DRAFTER_CATALOG_KINDS.slice(0, MAX_CHOSEN_DRAFTER_KINDS + 1),
  ]) {
    const refused = await draftPatchFromRequest(
      scripted([choose(...kinds)]).model,
      'Anything',
      targets,
      { maximumRepairs: 0 },
    );
    assert.equal(refused.status, 'invalid');
  }
  // Text instead of a choice is never taken as one.
  const text = await draftPatchFromRequest(
    scripted([null, null]).model,
    'Add a field',
    targets,
  );
  assert.deepEqual(text, {
    status: 'invalid',
    issues: ['the model answered in text instead of choosing kinds'],
  });
});

test('a kind the first stage did not choose cannot be used in the second', async () => {
  const field = {
    kind: 'addField',
    entity: 'northstar.app:entity.party',
    field: { label: 'Region', type: 'text' },
  };
  const { model, seen } = scripted([
    choose('addRecordType'),
    draft(field),
    draft(field),
    draft({ kind: 'changeSet', patches: [equipment, field] }),
  ]);
  const result = await draftPatchFromRequest(
    model,
    'Add a region to parties',
    targets,
  );
  assert.equal(result.status, 'invalid');
  assert.ok(
    result.status === 'invalid' &&
      result.issues[0]!.startsWith(
        '"addField" is not offered for this request',
      ),
    JSON.stringify(result),
  );
  // Each refusal went back as a repair, and no turn was offered addField.
  assert.equal(seen.length, 4);
  for (const request of seen.slice(1))
    assert.ok(!offeredKinds(request).includes('addField'));
});

test('stage 2 may ask once for further kinds by name and is then offered them', async () => {
  const field = {
    kind: 'addField',
    entity: 'northstar.app:entity.party',
    field: { label: 'Region', type: 'text' },
  };
  const { model, seen } = scripted([
    choose('addRecordType'),
    draft({ kind: 'needKinds', needKinds: ['addField'] }),
    draft(field),
  ]);
  const result = await draftPatchFromRequest(model, 'Add a region', targets);
  assert.equal(result.status, 'parsed');
  assert.deepEqual(offeredKinds(seen[2]!), [
    'addRecordType',
    'addField',
    'changeSet',
    'unsupported',
  ]);
  // A second widening is not offered, and an unknown name is never granted.
  const again = await draftPatchFromRequest(
    scripted([
      choose('addRecordType'),
      draft({ kind: 'needKinds', needKinds: ['addField'] }),
      draft({ kind: 'needKinds', needKinds: ['addChoice'] }),
    ]).model,
    'Add a region',
    targets,
    { maximumRepairs: 0 },
  );
  assert.equal(again.status, 'invalid');
  const unknown = await draftPatchFromRequest(
    scripted([
      choose('addRecordType'),
      draft({ kind: 'needKinds', needKinds: ['addSpaceship'] }),
    ]).model,
    'Add a spaceship',
    targets,
    { maximumRepairs: 0 },
  );
  assert.equal(unknown.status, 'invalid');
});

test('refusals are unchanged: unsupported in stage 2 is returned, never repaired', async () => {
  const { model, seen } = scripted([
    choose('saveWorkflow'),
    draft({ kind: 'unsupported', missingCapability: 'email sending' }),
  ]);
  const result = await draftPatchFromRequest(
    model,
    'Email the customer',
    targets,
  );
  assert.equal(result.status, 'unsupported');
  assert.equal(seen.length, 2);
});

/** The bytes of a request as the provider receives it, before any reply. */
const requestBytes = (system: string, tools: readonly object[]) =>
  Buffer.byteLength(JSON.stringify({ system, tools }));

test('size: stage 1 grows by at most 2 kB when a member is added; the single call would grow by its whole schema', () => {
  // A simulated new member larger than the largest today: the keys of the
  // two largest members together.
  const bySize = (
    Object.entries(DRAFTER_KINDS) as [string, DrafterKind][]
  ).sort(
    (a, b) =>
      describeDrafterSpec(...b).length - describeDrafterSpec(...a).length,
  );
  const [largestKind, largest] = bySize[0]!;
  const second = bySize[1]![1];
  type Extensible = { extend(shape: unknown): DrafterKind['input'] };
  const simulated: DrafterKind = {
    input: (largest.input as unknown as Extensible).extend(
      (second.input as unknown as { shape: unknown }).shape,
    ),
    guidance: `A simulated member drafted like ${largestKind}. ${largest.guidance}`,
  };
  const table = { ...DRAFTER_KINDS, addSimulatedMember: simulated };
  const stage1 = (names: readonly string[], catalog: readonly string[]) =>
    requestBytes(kindChoiceSystemPrompt(targets, catalog), [
      kindChoiceTool(names),
    ]);
  const before = stage1(DRAFTER_CATALOG_KINDS, drafterCatalogLines());
  const after = stage1(
    [...DRAFTER_CATALOG_KINDS, 'addSimulatedMember'],
    drafterCatalogLines(table),
  );
  const fullGrowth = Buffer.byteLength(
    describeDrafterSpec('addSimulatedMember', simulated),
  );
  assert.ok(after - before <= 2_048, `stage 1 grew ${String(after - before)}`);
  assert.ok(
    fullGrowth > 2_048,
    `the simulated member is realistic (${String(fullGrowth)} B)`,
  );
  // Stage 1 is small in absolute terms too, and the real tool matches it.
  assert.ok(before < 16_384, `stage 1 is ${String(before)} B`);
  assert.deepEqual(KIND_CHOICE_TOOL, kindChoiceTool());
});

test('budget: the estimate is an upper bound at the measured ratio, not one token a byte', () => {
  const request = {
    system: draftingSystemPrompt(targets),
    tools: [DRAFTING_TOOL] as never,
    conversation: [{ role: 'user' as const, text: 'Add a custom workflow' }],
  };
  const bytes = Buffer.byteLength(
    JSON.stringify({ system: request.system, tools: request.tools }),
  );
  const tokens = estimateInputTokens(request);
  // Measured on this content: ~2.2 bytes a token (ASCII_BYTES_PER_TOKEN).
  assert.ok(
    tokens >= bytes / 2.2,
    `${String(tokens)} under ${String(bytes)} B`,
  );
  assert.ok(tokens <= bytes / 1.4, `${String(tokens)} for ${String(bytes)} B`);
  // Non-ASCII still counts a token a byte.
  const accented = estimateInputTokens({
    ...request,
    system: 'é'.repeat(10_000),
  });
  const plain = estimateInputTokens({ ...request, system: 'e'.repeat(10_000) });
  assert.ok(accented - plain >= 20_000 - 10_000 / 1.5 - 1);
  // Stage 1 leaves almost the whole USD 1.50 cap at USD 5/M in, 20/M out.
  const one = estimateInputTokens({
    system: kindChoiceSystemPrompt(targets),
    tools: [KIND_CHOICE_TOOL] as never,
    conversation: request.conversation,
  });
  assert.ok(1.5 - (one * 5) / 1e6 - (1_024 * 20) / 1e6 > 1.4, String(one));
});

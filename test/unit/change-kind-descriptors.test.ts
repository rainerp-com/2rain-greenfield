/**
 * CHANGE-KIND-SCAFFOLD-1: the descriptor parity rows. Every change kind in
 * CHANGE_KINDS gets its rows from its descriptor, so a new kind is checked
 * here without editing this file: the persisted member is registered, each
 * derived registry holds exactly the descriptor's entry, apply dispatches to
 * the descriptor's own apply, and the builder's declarative form proposes
 * the same patch the AI drafter does through draftPatchFromRequest (scripted
 * model: no key, no spend). The fix round adds the merge gate for a
 * scaffolded kind: a descriptor whose apply is still the scaffold's
 * do-nothing stub, or whose drafter text still says TODO, fails here, and
 * each kind's AI-COVERAGE row must state what the registries say.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  CHANGE_KINDS,
  boardView,
  changeKindDescriptor,
  unfinishedApply,
  unfinishedChangeKind,
  type ChangeKindDescriptor,
} from '../../packages/customization/src/change-kinds/index.js';
import {
  DRAFTER_KINDS,
  DRAFTER_SELECTION_SCHEMAS,
  DRAFTER_KIND_NAMES,
} from '../../packages/customization/src/ai-draft-kinds.js';
import { AUTHORING_RULES } from '../../packages/customization/src/authoring-rules.js';
import {
  CUSTOMIZATION_MEMBER_SCHEMAS,
  CUSTOMIZATION_PATCH_KINDS,
} from '../../packages/customization/src/patch.js';
import { UPGRADE_PATCH_KINDS } from '../../packages/customization/src/upgrade-diagnostics.js';
import { applyOne } from '../../packages/customization/src/apply.js';
import { REPAIRABLE_REFUSAL_CODES } from '../../packages/postgres-provider/src/customization-service.js';
import {
  changeKindSubmission,
  renderChangeKindForm,
} from '../../apps/web/src/customize-screen.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const { authored } = applicationBeforeStockCountWorkflow();
const definition = normalizeApplicationPackage(authored) as unknown as Json;
const targets = customization.customizationTargets(
  definition as unknown as Parameters<
    typeof customization.customizationTargets
  >[0],
);

const AUDIT_ROWS = new Map(
  readFileSync(resolve('docs/execution/audits/AI-COVERAGE.md'), 'utf8')
    .split('\n')
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .filter((cells) => cells.length === 6 && cells[1])
    .map((cells) => [cells[1]!, cells.slice(2, 5)]),
);

const outcome = (run: () => unknown) => {
  try {
    return { returned: run() };
  } catch (error) {
    return { threw: (error as Error).message };
  }
};

for (const descriptor of CHANGE_KINDS as readonly ChangeKindDescriptor[]) {
  const { kind } = descriptor;
  test(`${kind}: the persisted member and patch kind are registered`, () => {
    assert.ok((CUSTOMIZATION_PATCH_KINDS as readonly string[]).includes(kind));
    assert.ok(CUSTOMIZATION_MEMBER_SCHEMAS[kind], 'a change-set member schema');
    assert.equal(changeKindDescriptor(kind), descriptor);
  });

  test(`${kind}: each derived registry holds the descriptor's entry`, () => {
    const drafted = (DRAFTER_KINDS as Record<string, unknown>)[kind] as {
      input: unknown;
      guidance: string;
      hidden?: readonly string[];
    };
    assert.equal(drafted.input, descriptor.drafter.input);
    assert.equal(drafted.guidance, descriptor.drafter.guidance);
    assert.deepEqual(drafted.hidden, descriptor.drafter.hidden);
    assert.equal(
      (DRAFTER_SELECTION_SCHEMAS as Record<string, unknown>)[kind],
      descriptor.drafter.selection ? descriptor.drafter.input : undefined,
    );
    assert.deepEqual(
      AUTHORING_RULES[descriptor.refusal.code],
      descriptor.refusal.rules,
    );
    assert.equal(
      REPAIRABLE_REFUSAL_CODES.has(descriptor.refusal.code),
      descriptor.refusal.repairable,
      'the AI drafter repairs exactly what the descriptor allows',
    );
    assert.equal(UPGRADE_PATCH_KINDS.has(kind), descriptor.upgrade);
  });

  test(`${kind}: the descriptor is finished (no scaffold stub apply, no TODO in the drafter's text)`, () => {
    assert.deepEqual(unfinishedChangeKind(descriptor), []);
  });

  test(`${kind}: its AI-COVERAGE row states what the registries say`, () => {
    assert.deepEqual(AUDIT_ROWS.get(kind), [
      (DRAFTER_KIND_NAMES as readonly string[]).includes(kind)
        ? `yes (${descriptor.drafter.selection ? 'choice' : 'schema'})`
        : 'no',
      CUSTOMIZATION_MEMBER_SCHEMAS[kind] ? 'yes' : 'no',
      '-',
    ]);
  });

  test(`${kind}: the builder offers are the descriptor's offers`, () => {
    if (!descriptor.targets) return;
    assert.deepEqual(
      JSON.parse(JSON.stringify(targets[descriptor.targets.key] ?? null)),
      JSON.parse(
        JSON.stringify(
          descriptor.targets.offers(
            definition,
            undefined,
            engineCatalogue(definition),
          ),
        ),
      ),
    );
  });

  test(`${kind}: apply dispatches to the descriptor's own apply`, () => {
    // Two probes: a member with only its kind, and one repeating a revision
    // ID already in the chain. The dispatched apply and the descriptor's own
    // apply must give the same refusal or the same failure on each.
    const probes = [
      { patch: { kind }, previous: [] },
      {
        patch: { kind, revisionId: 'probe' },
        previous: [{ kind, revisionId: 'probe' }],
      },
    ];
    const context = (previous: unknown[]) => ({
      previous: previous as never,
      board: { check: 'authoring' as const },
      identityOnly: false,
      changeSetBefore: [],
      addField: () => assert.fail('a refused member adds no field'),
      make: () => assert.fail('a refused member makes nothing'),
    });
    for (const { patch, previous } of probes) {
      const viaRegistry = outcome(() =>
        applyOne(
          structuredClone(authored) as Json,
          patch as never,
          previous as never,
          undefined,
          { check: 'authoring' },
        ),
      );
      const direct = outcome(() =>
        descriptor.apply(
          structuredClone(authored) as Json,
          patch as never,
          context(previous),
        ),
      );
      assert.deepEqual(viaRegistry, direct, JSON.stringify(patch));
    }
  });
}

test('migrated kinds keep their historical place in every ordered registry', () => {
  const within = (names: readonly string[], kinds: readonly string[]) =>
    names.filter((name) => kinds.includes(name));
  const five = [
    'addBoardViewRevision',
    'addCalendarViewRevision',
    'addCalendarResourceRowsRevision',
    'addTimelineViewRevision',
    'declareBookingSet',
  ];
  // Kinds scaffolded after these five land after them; leave them out.
  const appended = (CHANGE_KINDS as readonly ChangeKindDescriptor[]).filter(
    (d) => !five.includes(d.kind),
  );
  const later = new Set<string>(
    appended.flatMap((d) => [
      d.kind,
      d.refusal.code,
      ...(d.targets ? [d.targets.key] : []),
    ]),
  );
  // The drafter prompt lists them after the record button kind, in this order.
  const drafter = (DRAFTER_KIND_NAMES as readonly string[]).filter(
    (name) => !later.has(name),
  );
  const start = drafter.indexOf('addCalendarViewRevision');
  assert.equal(drafter[start - 1], 'addPopupActionRevision');
  assert.deepEqual(drafter.slice(start, start + 6), [
    'addCalendarViewRevision',
    'addCalendarResourceRowsRevision',
    'addTimelineViewRevision',
    'declareBookingSet',
    'addBoardViewRevision',
    'addLayoutRevision',
  ]);
  assert.deepEqual(within(Object.keys(DRAFTER_SELECTION_SCHEMAS), five), [
    'addCalendarViewRevision',
    'addBoardViewRevision',
  ]);
  assert.deepEqual(within(CUSTOMIZATION_PATCH_KINDS, five), five);
  assert.deepEqual(
    within(Object.keys(AUTHORING_RULES), [
      'CUSTOMIZE_RESOURCE_ROWS_CONFLICT',
      'CUSTOMIZE_BOOKING_SET_CONFLICT',
      'CUSTOMIZE_TIMELINE_VIEW_CONFLICT',
      'CUSTOMIZE_CALENDAR_CONFLICT',
      'CUSTOMIZE_BOARD_CONFLICT',
    ]),
    [
      'CUSTOMIZE_RESOURCE_ROWS_CONFLICT',
      'CUSTOMIZE_BOOKING_SET_CONFLICT',
      'CUSTOMIZE_TIMELINE_VIEW_CONFLICT',
      'CUSTOMIZE_CALENDAR_CONFLICT',
      'CUSTOMIZE_BOARD_CONFLICT',
    ],
  );
  const keys = Object.keys(targets).filter((key) => !later.has(key));
  const at = keys.indexOf('boards');
  assert.deepEqual(keys.slice(at - 1, at + 6), [
    'popupActions',
    'boards',
    'calendars',
    'resourceRows',
    'timelines',
    'bookingSets',
    'reports',
  ]);
});

/**
 * The board kind, given a declarative form as a scaffolded kind starts
 * with. The form and the scripted AI drafter must propose the same member.
 */
const formBoard: ChangeKindDescriptor = {
  ...(boardView as unknown as ChangeKindDescriptor),
  builder: {
    ...boardView.builder,
    fields: [
      { name: 'label', label: 'View name', control: 'text', required: true },
      {
        name: 'stageIds',
        label: 'Stages',
        control: 'checkboxes',
        options: (offer) =>
          (offer as customization.BoardTarget).stages.map((s) => ({
            value: s.stateId,
            label: s.label,
          })),
      },
    ],
    offerInput: (offer) => ({
      surface: (offer as customization.BoardTarget).frame.listSurfaceId,
    }),
    offerLabel: (offer) =>
      (offer as customization.BoardTarget).frame.listSurfaceId,
  },
};

test('a declarative builder form proposes the member the AI drafter proposes', async () => {
  const offers = customization.changeKindOffers(formBoard, targets);
  const index = offers.findIndex(
    (o) => !(o as customization.BoardTarget).retireOnly,
  );
  assert.ok(index >= 0, 'a board offer');
  const offer = offers[index] as customization.BoardTarget;
  const chosen = offer.stages.slice(0, 2).map((s) => s.stateId);

  const html = renderChangeKindForm(formBoard, targets, index);
  for (const control of [
    'name="kind" value="addBoardViewRevision"',
    'name="label"',
    ...chosen.map((id) => `name="stageIds:${id}"`),
  ])
    assert.ok(html.includes(control), control);
  const source = /name="source" value="([^"]+)"/u.exec(html)![1]!;
  const form = {
    action: 'draft',
    kind: 'addBoardViewRevision',
    offer: String(index),
    source,
    label: 'Pipeline',
    ...Object.fromEntries(chosen.map((id) => [`stageIds:${id}`, 'yes'])),
  };
  const input = changeKindSubmission(formBoard, targets, form);
  assert.deepEqual(input, {
    kind: 'addBoardViewRevision',
    surface: offer.frame.listSurfaceId,
    label: 'Pipeline',
    stageIds: chosen,
  });
  const [built] = customization.changeKindMembers(formBoard, input, targets);

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addBoardViewRevision'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'change-kind-parity',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Show the counter sales as a board',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  const ai = result.patch as Json;
  // Each draft mints its own surface and revision IDs; all else is the same.
  assert.deepEqual(
    { ...ai, surfaceId: '', revisionId: '' },
    { ...(built as Json), surfaceId: '', revisionId: '' },
  );
  assert.throws(
    () => changeKindSubmission(formBoard, targets, { ...form, source: 'x' }),
    /The record type changed/u,
  );
});

test('an unfinished descriptor fails the gate: the scaffold stub apply, or TODO in what the drafter reads', () => {
  const board = boardView as unknown as ChangeKindDescriptor;
  assert.deepEqual(unfinishedChangeKind(board), []);
  assert.deepEqual(
    unfinishedChangeKind({
      ...board,
      apply: unfinishedApply((...args: Parameters<typeof board.apply>) =>
        board.apply(...args),
      ),
    }),
    ['apply is the scaffolded stub that changes nothing'],
  );
  assert.deepEqual(
    unfinishedChangeKind({
      ...board,
      drafter: { ...board.drafter, guidance: 'TODO: when to use it.' },
    }),
    ['drafter guidance contains a to-do marker'],
  );
  assert.deepEqual(
    unfinishedChangeKind({
      ...board,
      refusal: { ...board.refusal, rules: ['A rule. TODO: every refusal.'] },
    }),
    ['authoring rule 1 contains a to-do marker'],
  );
});

test('no change-kind descriptor or apply source carries a TODO', () => {
  const root = resolve('packages/customization/src');
  const sources = ['change-kinds', 'apply'].flatMap((dir) =>
    readdirSync(resolve(root, dir))
      .filter((file) => file.endsWith('.ts'))
      .map((file) => `${dir}/${file}`),
  );
  assert.ok(sources.length > 10, 'the change-kind and apply sources are read');
  assert.deepEqual(
    sources.filter((file) =>
      /\bTODO\b/u.test(readFileSync(resolve(root, file), 'utf8')),
    ),
    [],
    'finish the scaffolded kind before it merges',
  );
});

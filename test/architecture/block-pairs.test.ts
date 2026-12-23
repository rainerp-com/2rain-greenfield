/**
 * BLOCK-GAPS-1: a new block is finished only when it says how it goes with
 * every other block. The matrix is data (`test/helpers/block-pairs.ts`):
 * - a change kind of Customize, or an engine of the engines manifest, that no
 *   block names fails here;
 * - a block without an answer for every other block fails here;
 * - an answer whose code or test is gone fails here, so it is answered again;
 * - a new choice inside a kind that connects blocks (what an action waits for,
 *   what a step does, what starts an automation, what a button makes, what a
 *   total reads) fails here until it names the pairs it answers.
 *
 * To add a kind to an existing block, name it there and read that block's
 * answers again. To add a block, add it and answer it for every other one.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import {
  ReviewedLinkedAction,
  ReviewedLinkedMove,
  ReviewedLinkedStep,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  VersionedNormalizedApplicationPackageSchema,
  WORKFLOW_TRIGGER_MEMBERS,
} from '../../packages/canonical-model/src/schemas.js';
import { MeterReadingPatch } from '../../packages/customization/src/change-kinds/add-meter-reading.js';
import { DuePatch } from '../../packages/customization/src/change-kinds/declare-due.js';
import { AddDerivedValueSchema } from '../../packages/customization/src/derived-value.js';
import { DeclareDocumentGenerationSchema } from '../../packages/customization/src/document-generation.js';
import { GuardMovePatch } from '../../packages/customization/src/guard-move.js';
import { CUSTOMIZATION_PATCH_KINDS } from '../../packages/customization/src/index.js';
import {
  BLOCKS,
  CARRIER_KINDS,
  CAUSES,
  CHOICES,
  PAIRS,
  type Block,
  type Pair,
} from '../helpers/block-pairs.js';

const ANSWERS = ['together', 'refused', 'silent', 'breaks'];

interface Matrix {
  readonly blocks: Readonly<Record<string, Block>>;
  readonly carriers: readonly string[];
  readonly pairs: readonly (Omit<Pair, 'a' | 'b'> & {
    readonly a: string;
    readonly b: string;
  })[];
}

/** Names in `have` that are missing from, or twice in, `named`. */
function unclaimed(what: string, have: readonly string[], named: string[]) {
  return [
    ...have
      .filter((name) => !named.includes(name))
      .map((name) => `${what} ${name} belongs to no block`),
    ...[...new Set(named)]
      .filter((name) => !have.includes(name))
      .map((name) => `${what} ${name} is named by a block and does not exist`),
    ...[...new Set(named.filter((name, i) => named.indexOf(name) !== i))].map(
      (name) => `${what} ${name} belongs to two blocks`,
    ),
  ];
}

function problems(
  kinds: readonly string[],
  engines: readonly string[],
  { blocks, carriers, pairs }: Matrix,
): string[] {
  const ids = Object.keys(blocks);
  const answered = pairs.map(({ a, b }) => [a, b].sort().join(' + '));
  const wanted = ids.flatMap((a, i) =>
    ids.slice(i + 1).map((b) => [a, b].sort().join(' + ')),
  );
  return [
    ...unclaimed('change kind', kinds, [
      ...carriers,
      ...Object.values(blocks).flatMap((block) => block.kinds),
    ]),
    ...unclaimed(
      'engine',
      engines,
      Object.values(blocks).flatMap((block) => block.engines),
    ),
    ...wanted
      .filter((pair) => !answered.includes(pair))
      .map((pair) => `${pair} has no answer`),
    ...answered
      .filter((pair, i) => answered.indexOf(pair) !== i)
      .map((pair) => `${pair} is answered twice`),
    ...answered
      .filter((pair) => !wanted.includes(pair))
      .map((pair) => `${pair} is no pair of two blocks`),
    ...pairs
      .filter(({ answer, says }) => !ANSWERS.includes(answer) || !says.trim())
      .map(({ a, b }) => `${a} + ${b} has no answer in words`),
  ];
}

const engines = (
  JSON.parse(
    readFileSync('test/architecture/engines.manifest.json', 'utf8'),
  ) as {
    engines: { id: string }[];
  }
).engines.map(({ id }) => id);
const matrix: Matrix = {
  blocks: BLOCKS,
  carriers: CARRIER_KINDS,
  pairs: PAIRS,
};

test('every change kind and engine belongs to one block, and every pair of blocks has an answer', () => {
  assert.deepEqual(problems(CUSTOMIZATION_PATCH_KINDS, engines, matrix), []);
});

test('the code or test each answer names still says it', () => {
  // A word that stands in any file proves nothing.
  assert.deepEqual(
    PAIRS.filter(({ text }) => text.length < 14).map(
      ({ a, b, text }) => `${a} + ${b}: “${text}” is too short to prove it`,
    ),
    [],
  );
  const files = new Map<string, string>();
  const stale = PAIRS.filter(({ file, text }) => {
    if (!files.has(file))
      files.set(file, existsSync(file) ? readFileSync(file, 'utf8') : '');
    return !files.get(file)!.includes(text);
  });
  assert.deepEqual(
    stale.map(
      ({ a, b, file, text }) =>
        `${a} + ${b}: ${file} no longer holds “${text}”; answer this pair again`,
    ),
    [],
  );
});

test('every pair that is not together names one cause', () => {
  assert.deepEqual(
    Object.values(CAUSES)
      .flatMap(({ pairs }) => pairs as readonly string[])
      .sort(),
    PAIRS.filter(({ answer }) => answer !== 'together')
      .map(({ a, b }) => `${a}+${b}`)
      .sort(),
  );
});

test('a new kind, a new engine and a new block without answers each fail', () => {
  assert.deepEqual(
    problems([...CUSTOMIZATION_PATCH_KINDS, 'addTolls'], engines, matrix),
    ['change kind addTolls belongs to no block'],
  );
  assert.deepEqual(
    problems(CUSTOMIZATION_PATCH_KINDS, [...engines, 'tolls'], matrix),
    ['engine tolls belongs to no block'],
  );
  const tolls: Matrix = {
    ...matrix,
    blocks: {
      ...BLOCKS,
      tolls: { label: 'Tolls', kinds: ['addTolls'], engines: [] },
    },
  };
  const missing = problems(
    [...CUSTOMIZATION_PATCH_KINDS, 'addTolls'],
    engines,
    tolls,
  );
  assert.equal(missing.length, Object.keys(BLOCKS).length);
  assert.ok(missing.every((line) => /tolls.* has no answer$/u.test(line)));
  assert.deepEqual(
    problems(CUSTOMIZATION_PATCH_KINDS, engines, {
      ...matrix,
      pairs: PAIRS.slice(1),
    }),
    ['link + record has no answer'],
  );
});

/**
 * The parts of a zod schema this reads: a union's options, an array's element,
 * an optional's inner type, an object's members and a literal's value. A shape
 * it does not know yields nothing, and then a choice named in `CHOICES` is
 * reported as gone: it fails, never passes.
 */
interface Schema {
  readonly shape?: Readonly<Record<string, Schema>>;
  readonly options?: readonly (Schema | string)[];
  readonly element?: Schema;
  readonly values?: ReadonlySet<unknown>;
  unwrap?(): Schema;
}
function kindsOf(schema: Schema | undefined): string[] {
  if (!schema) return [];
  if (schema.element) return kindsOf(schema.element);
  if (schema.shape)
    return [...(schema.shape.kind?.values ?? [])].map((kind) => String(kind));
  if (schema.options)
    return schema.options.flatMap((option) =>
      typeof option === 'string' ? [option] : kindsOf(option),
    );
  return schema.unwrap ? kindsOf(schema.unwrap()) : [];
}
const of = (schema: unknown) => schema as Schema;

/** An action of a lifecycle, as the newest compiled language holds it. */
const action = of(VersionedNormalizedApplicationPackageSchema)
  .options!.map((version) => of(version).shape!.stateMachines!)
  .at(-1)!.element!.shape!.transitions!.element!.shape!;
/** What every action has: its name, its two stages and its permission. */
const ACTION_ITSELF = [
  'fromState',
  'kind',
  'label',
  'orderKey',
  'permission',
  'schemaVersion',
  'toState',
  'transitionId',
];
const total = of(AddDerivedValueSchema)
  .shape!.value!.options!.map(of)
  .find((form) => kindsOf(form).includes('total'))!.shape!;
const MODEL = 'packages/canonical-model/src/';

/** What a change names, beside its own kind. */
const named = (patch: unknown) =>
  Object.keys(of(patch).shape!).filter((member) => member !== 'kind');

const FOUND: Readonly<Record<string, readonly string[]>> = {
  'guardMove.requires': kindsOf(of(GuardMovePatch).shape!.requires),
  'action carries': Object.keys(action).filter(
    // `conditions` is read choice by choice, below.
    (member) => !ACTION_ITSELF.includes(member) && member !== 'conditions',
  ),
  'action checks': kindsOf(action.conditions),
  'linked step does': [
    ReviewedLinkedStep,
    ReviewedLinkedMove,
    ReviewedLinkedAction,
  ].flatMap((step) => {
    const expect = of(step).shape!.expect;
    return expect?.values
      ? [...expect.values].map((outcome) => String(outcome))
      : kindsOf(expect);
  }),
  'automation starts on': Object.keys(WORKFLOW_TRIGGER_MEMBERS),
  'engine says': readdirSync(MODEL)
    .filter((file) => file.endsWith('.ts'))
    .map((file) => MODEL + file)
    .filter((file) =>
      /^registerEngineFactProvider\(/mu.test(readFileSync(file, 'utf8')),
    ),
  'button makes': kindsOf(of(DeclareDocumentGenerationSchema).shape!.target),
  'total reads': [
    ...('relationId' in total ? ['relationId'] : []),
    ...kindsOf(total.source),
  ],
  // SERVICE-DUE-1: both kinds name fields, links and stages, no kinds.
  'a reading names': named(MeterReadingPatch),
  'due again says': named(DuePatch),
};

type Named = Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
>;
/** Choices nobody named, choices that are gone, and pairs that are not so. */
function choiceProblems(
  found: Readonly<Record<string, readonly string[]>>,
  named: Named,
  pairs: Matrix['pairs'],
): string[] {
  const answers = new Map(
    pairs.map(({ a, b, answer }) => [`${a}+${b}`, answer]),
  );
  return [...new Set([...Object.keys(found), ...Object.keys(named)])].flatMap(
    (place) => {
      const has = found[place] ?? [];
      const says = named[place] ?? {};
      return [
        ...has
          .filter((choice) => !(choice in says))
          .map(
            (choice) =>
              `${place}: ${choice} names no pair; read the answers it changes again`,
          ),
        ...Object.keys(says)
          .filter((choice) => !has.includes(choice))
          .map((choice) => `${place}: ${choice} is named and does not exist`),
        ...Object.entries(says).flatMap(([choice, ids]) => [
          ...(ids.length ? [] : [`${place}: ${choice} names no pair`]),
          ...ids
            .filter((id) => !answers.has(id))
            .map((id) => `${place}: ${choice} names ${id}, which is no pair`),
          ...ids
            .filter((id) => answers.get(id) === 'silent')
            .map((id) => `${place}: ${choice} connects ${id}, called silent`),
        ]),
      ];
    },
  );
}

test('every choice inside a connecting kind names the pairs it answers', () => {
  assert.deepEqual(choiceProblems(FOUND, CHOICES, PAIRS), []);
});

test('a widened kind asks for its answers again', () => {
  // What GREEN-TAG-1 did: one more thing an action can wait for.
  const requires = [...FOUND['guardMove.requires']!, 'costBelow'];
  const widened = { ...FOUND, 'guardMove.requires': requires };
  assert.deepEqual(choiceProblems(widened, CHOICES, PAIRS), [
    'guardMove.requires: costBelow names no pair; read the answers it changes again',
  ]);
  // Naming it is not enough while the pair is still called silent.
  const named = (choice: readonly string[]): Named => ({
    ...CHOICES,
    'guardMove.requires': {
      ...CHOICES['guardMove.requires'],
      costBelow: choice,
    },
  });
  assert.deepEqual(choiceProblems(widened, named(['rule+cost']), PAIRS), [
    'guardMove.requires: costBelow connects rule+cost, called silent',
  ]);
  assert.deepEqual(choiceProblems(widened, named([]), PAIRS), [
    'guardMove.requires: costBelow names no pair',
  ]);
  assert.deepEqual(choiceProblems(FOUND, named(['rule+tolls']), PAIRS), [
    'guardMove.requires: costBelow is named and does not exist',
    'guardMove.requires: costBelow names rule+tolls, which is no pair',
  ]);
  // What an action checks by itself is watched too.
  assert.deepEqual(
    choiceProblems(
      {
        ...FOUND,
        'action checks': [...FOUND['action checks']!, 'costBelow'],
      },
      CHOICES,
      PAIRS,
    ),
    [
      'action checks: costBelow names no pair; read the answers it changes again',
    ],
  );
});

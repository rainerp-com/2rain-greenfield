/**
 * OUTSIDE-1-A2 without a database: no kind of thing an action asks can be left
 * out of the page's reader, what a stranger may bring, which steps a company can
 * choose, and what a page says of what somebody may not see.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { needsAnswer } from '../../apps/web/src/engine-answers/needs.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { CompiledMoveCondition } from '../../packages/canonical-model/src/move-condition.js';
import {
  askingSteps,
  isStepNeeds,
  stepNeedsSource,
  stepOfSource,
} from '../../packages/canonical-model/src/step-needs-source.js';
import {
  broughtByOutside,
  guardNeedKind,
  NEED_KINDS,
  type NeedKind,
  type StepNeed,
} from '../../packages/canonical-model/src/step-needs.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { GuardMovePatch } from '../../packages/customization/src/guard-move.js';
import {
  judgeNeeds,
  restsOf,
  type AskedThing,
  type JudgeAt,
} from '../../packages/postgres-provider/src/step-needs.js';
import {
  asks,
  field,
  NOTE,
  operation,
  PLONK_AGREED,
  PLONK_NAMED,
  TOTAL_ABOVE,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { PLAIN_KINDS } from '../helpers/step-needs-design.js';

const design = (...patches: readonly unknown[]) => {
  const done = applyCustomizationPatches(
    readApp() as never,
    [...ZIBBET_DESIGN, ...patches].map((patch) => {
      const read = parseCustomizationPatch(patch);
      assert.ok(read.status === 'parsed', JSON.stringify(read));
      return read.patch;
    }),
  );
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
  return done.authored as unknown as Record<string, unknown>;
};

/** What a rule in Customize becomes, where that is another kind here. */
const BECOMES: Readonly<Record<string, readonly NeedKind[]>> = {
  numberGiven: ['textGiven'],
  linkedIn: ['linkedIn', 'linkedStage'],
  whenThen: ['filledWhen', 'whenThen'],
};

test('every kind an action can ask has its place in the reader, and is compared with the press', () => {
  const stored = CompiledMoveCondition.options.map(
    (one) => one.shape.kind.value,
  );
  const said = GuardMovePatch.shape.requires.options.flatMap(
    (one): readonly string[] => {
      const kind: string = one.shape.kind.value;
      return BECOMES[kind] ?? [kind];
    },
  );
  assert.deepEqual(
    [...new Set<string>([...stored, ...said])].sort(),
    Object.keys(NEED_KINDS).sort(),
  );
  // `needs-beside.ts` refuses a file in which a kind it names never stood in
  // the way, or always did.
  const beside = globSync('test/postgres/*.test.ts').flatMap((path) => {
    const [, kinds = ''] =
      /^needsBeside\(\[([^\]]*)\]/mu.exec(readFileSync(path, 'utf8')) ?? [];
    return [...kinds.matchAll(/'(\w+)'/gu)].map(([, kind]) => kind!);
  });
  assert.deepEqual(
    Object.keys(NEED_KINDS).filter(
      (kind) =>
        !beside.includes(kind) && !PLAIN_KINDS.includes(kind as NeedKind),
    ),
    [],
    'a kind no test compares with the action itself: add it to PLAIN in step-needs-design.ts, or call needsBeside in a test that presses it',
  );
});

test('a stranger may bring only what is filled in, a file, a line or words', () => {
  assert.deepEqual(
    Object.keys(NEED_KINDS).flatMap((kind) => {
      const brought = broughtByOutside(kind);
      return brought ? [[kind, brought]] : [];
    }),
    [
      ['textGiven', 'filledIn'],
      ['filledWhen', 'filledIn'],
      ['filesGiven', 'file'],
      ['hasLine', 'line'],
      ['wordsAgreed', 'words'],
    ],
    'OUTSIDE-1-A2 outside',
  );
  for (const unknown of ['later', 'toString', '__proto__'])
    assert.equal(broughtByOutside(unknown), null);
});

test('a guard rule is told apart by what it wants, and a certain answer is never something filled in', () => {
  const operand = { kind: 'field', fieldId: 'a.b:field.c' };
  const filled = { kind: 'required', operand };
  const yes = {
    kind: 'comparison',
    operator: 'equal',
    left: operand,
    right: { kind: 'literal', scalar: { kind: 'boolean', value: true } },
  };
  const kindOf = (predicate: object, evidence?: readonly object[]) =>
    guardNeedKind({ rule: { predicate: predicate as never }, evidence });
  assert.equal(kindOf(filled), 'filledWhen');
  assert.equal(
    kindOf({ kind: 'any', terms: [{ kind: 'not', term: yes }, filled] }),
    'filledWhen',
  );
  assert.equal(
    kindOf({ kind: 'any', terms: [{ kind: 'not', term: filled }, yes] }),
    'whenThen',
  );
  assert.equal(kindOf({ kind: 'any', terms: [yes, filled] }), 'whenThen');
  assert.equal(kindOf({ kind: 'all', terms: [filled, yes] }), 'whenThen');
  assert.equal(kindOf({ kind: 'not', term: filled }), 'whenThen');
  assert.equal(
    kindOf(filled, [{ fieldId: 'x', definition: {} }]),
    'filesGiven',
  );
  assert.equal(kindOf(filled, [{ fieldId: 'x', kind: 'signature' }]), 'signed');
  assert.equal(kindOf(yes, [{ fieldId: 'x', kind: 'signature' }]), 'whenThen');
});

test('a company chooses one of its own actions, and only one that asks something', () => {
  const mine = (authored: unknown) =>
    askingSteps(authored).filter(({ entityId }) => entityId === ZIBBET);
  assert.deepEqual(mine(design()), []);
  // A warning is no need.
  const warned = design(
    asks({ ...PLONK_AGREED, whenEmpty: 'allow' }, undefined, {
      otherwise: 'warn',
    }),
  );
  assert.deepEqual(mine(warned), []);
  const authored = design(
    asks(NOTE),
    asks(PLONK_NAMED, TOTAL_ABOVE('1000'), { action: 'Finish' }),
  );
  assert.deepEqual(
    mine(authored).map(({ action, from }) => [action, from]),
    [
      ['Send', 'Draft'],
      ['Finish', 'Sent'],
    ],
  );
  const { sources, problems } = engineCatalogue(authored);
  assert.deepEqual(problems, []);
  const send = sources.get(
    stepNeedsSource(operation('custom_zibbet_action_send')),
  )!;
  assert.equal(send.label, 'What “Send” still needs');
  assert.equal(send.ofOneRecord, true);
  assert.equal(stepOfSource(send), operation('custom_zibbet_action_send'));
  assert.ok(isStepNeeds(send.sourceId));
  // An action with the longest names there are still has an ID of its own.
  const long = (last: string) =>
    stepNeedsSource(`a.b:operation.${'x'.repeat(170)}${last}`);
  assert.ok(long('a').length <= 180);
  assert.notEqual(long('a'), long('b'));
});

const KEY = { key: '0', kind: 'textGiven', asked: 'yes' } as const;
const step = (needs: readonly StepNeed[], stands: 'here' | 'over' = 'here') =>
  needsAnswer('northstar.needs:source.x', {
    operationId: 'a.b:operation.c',
    action: 'Send',
    from: 'Draft',
    stands,
    needs,
  });

test('the page says one sentence for all that somebody may not see', () => {
  const met = step([{ ...KEY, what: '“Note” is filled in', state: 'met' }])!;
  assert.deepEqual(met.say, ['Nothing is missing.']);
  const looked = (many: number) =>
    step(
      Array.from({ length: many }, (_, at) => ({
        ...KEY,
        key: String(at),
        kind: 'creditLimit' as const,
        state: 'looked' as const,
      })),
    )!;
  assert.deepEqual(looked(1), looked(3));
  assert.deepEqual(looked(1).rows, []);
  assert.deepEqual(looked(1).say, ['Somebody of the company looks at this.']);
  assert.equal(step([], 'over'), null);
});

test('what rests on a field that is kept from somebody is not even asked', async () => {
  const thing: AskedThing = {
    key: '0',
    kind: 'textGiven',
    condition: {
      kind: 'textGiven',
      fieldId: field('custom_zibbet_note'),
      fieldLabel: 'Note',
      otherwise: 'refuse',
    },
  };
  const view = {
    projections: {
      operation: { payload: { operations: [] } },
      query: { payload: { queries: [] } },
    },
  };
  const rested = restsOf(
    {
      view: view as never,
      storage: { relations: [], entities: [] } as never,
      entityId: ZIBBET,
      titleField: () => undefined,
    },
    thing,
  );
  const judged = (
    hidden: readonly string[],
    argumentFieldIds?: string[],
    linkedSteps?: readonly object[],
  ) =>
    judgeNeeds(
      {
        client: {
          query: () => {
            assert.equal(hidden.length, 0, 'OUTSIDE-1-A2 asked');
            return Promise.resolve({ rows: [{ given: null }] });
          },
        },
        storage: {
          entities: [
            {
              entityId: ZIBBET,
              physicalTableName: 'z',
              columns: [
                {
                  canonicalFieldId: field('custom_zibbet_note'),
                  physicalName: 'note',
                },
              ],
              recordIdentity: { column: 'record_id' },
            },
          ],
          relations: [],
        },
        given: { entityId: ZIBBET, recordId: 'r', subject: 'Z' },
        names: {},
        definition: {
          effect: {
            ...(argumentFieldIds && { argumentFieldIds }),
            ...(linkedSteps && { linkedSteps }),
          },
        },
        allowed: {
          granted: new Set(),
          whole: new Set(),
          hidden: new Set(hidden),
          creditAmounts: false,
          documents: false,
          unrestricted: true,
          placesKept: new Set(),
        },
        unnamed: false,
        notAsked: () => Promise.resolve(new Set()),
        undecided: () => false,
        words: () => ({
          about: field('custom_zibbet_note'),
          what: '“Note” is filled in',
        }),
      } as unknown as JudgeAt,
      [rested],
    );
  const [open] = await judged([]);
  assert.equal(open!.state, 'missing');
  assert.match(open!.sentence!, /“Note” on Z is empty/u);
  assert.deepEqual(await judged([field('custom_zibbet_note')]), [
    { key: '0', kind: 'textGiven', asked: 'yes', state: 'looked' },
  ]);
  // What the action itself asks for is typed in with it.
  const [pressed] = await judged([], [field('custom_zibbet_note')]);
  assert.equal(pressed!.state, 'press');
  // A step of its own fills it in before the action is judged; a step on a
  // linked record does not.
  const setField = { fieldId: field('custom_zibbet_note') };
  const [filled] = await judged([], undefined, [
    { targetEntityId: ZIBBET, setField },
  ]);
  assert.equal(filled!.state, 'press', 'BATCH-302 filled in by a step');
  const [elsewhere] = await judged([], undefined, [
    { targetEntityId: ZIBBET, relationId: 'a.b:relation.c', setField },
  ]);
  assert.equal(elsewhere!.state, 'missing');
});

test('what the action writes itself makes "asked only when" a matter of the press', async () => {
  const when = (from: object) =>
    ({
      when: {},
      words: 'x',
      ofCompany: true,
      known: [{ key: 'k', label: 'K', kind: 'money', from }],
    }) as never;
  const TOTAL = when({
    kind: 'total',
    amount: { kind: 'total', fieldId: field('t'), queryId: 'a.b:query.z' },
  });
  const FEE = when({ kind: 'own', fieldId: field('fee') });
  const asked = async (askedWhen: never, effect: object) => {
    const thing = {
      key: '0',
      kind: 'textGiven',
      askedWhen,
      condition: { kind: 'textGiven' },
    } as unknown as AskedThing;
    const rests = { whole: [], own: [], names: [], known: false };
    const [need] = await judgeNeeds(
      {
        definition: { effect },
        allowed: { hidden: new Set() },
        notAsked: () => Promise.resolve(new Set()),
      } as unknown as JudgeAt,
      [{ thing, of: rests, when: { ...rests, known: true } }],
    );
    return need!.asked;
  };
  const step = (more: object) => ({
    linkedSteps: [{ targetEntityId: ZIBBET, ...more }],
  });
  const sets = (local: string) => step({ setField: { fieldId: field(local) } });
  assert.equal(await asked(FEE, {}), 'yes');
  assert.equal(await asked(FEE, sets('note')), 'yes');
  assert.equal(await asked(FEE, sets('fee')), 'press', 'OUTSIDE-1-A2 sets');
  assert.equal(await asked(TOTAL, step({})), 'yes');
  // A total says neither which values nor which lines it is worked out from.
  assert.equal(await asked(TOTAL, sets('fee')), 'press');
  assert.equal(
    await asked(TOTAL, step({ addLine: {} })),
    'press',
    'OUTSIDE-1-A2 adds',
  );
  for (const typed of [
    { argumentFieldIds: [field('fee')] },
    { approval: { argumentFieldIds: [field('fee')] } },
  ])
    for (const one of [FEE, TOTAL])
      assert.equal(await asked(one, typed), 'press', 'OUTSIDE-1-A2 typed in');
});

test('what the bank showed of a record of another company is told to nobody here', () => {
  const rests = (here: boolean, held: boolean) => {
    const link = 'a.b:relation.of';
    const other = 'a.b:entity.paid';
    return restsOf(
      {
        view: {
          projections: {
            operation: { payload: { operations: [] } },
            query: {
              familyId: REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
              payloadSchemaVersion:
                'northstar.query-catalog-payload/v0-provisional',
              payload: {
                kind: 'queryCatalogPayload',
                schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
                queries: [],
              },
            },
          },
        } as never,
        storage: {
          entities: [ZIBBET, other].map((entityId) => ({
            entityId,
            legalEntity: { column: 'company_id' },
          })),
          relations: [
            {
              relationId: link,
              sourceEntityId: other,
              targetEntityId: ZIBBET,
              foreignKey: {
                sourceColumns: held ? ['of', 'company_id'] : ['of'],
                targetColumns: held ? ['id', 'company_id'] : ['id'],
              },
            },
          ],
        } as never,
        entityId: ZIBBET,
        titleField: () => undefined,
      },
      {
        key: '0',
        kind: 'bankMatched',
        condition: {
          kind: 'bankMatched',
          relationId: link,
          entityId: other,
          label: 'Paid',
          here,
          readQueryId: 'a.b:query.paid_get',
          otherwise: 'refuse',
        },
      },
    ).of.known;
  };
  assert.equal(rests(true, true), true);
  assert.equal(rests(true, false), false, 'BATCH-302 another company');
  assert.equal(rests(false, false), true);
});

test('an own step that makes the record which has to name this one is a matter of the press', async () => {
  const made = 'a.b:entity.permit';
  const thing = {
    key: '0',
    kind: 'textGiven',
    askedWhen: { known: [], namers: [{ sourceEntityId: made }] },
    condition: { kind: 'textGiven' },
  } as unknown as AskedThing;
  const rests = { whole: [], own: [], names: [], known: false };
  const asked = async (makes?: string) =>
    (
      await judgeNeeds(
        {
          definition: {
            effect: { linkedSteps: [{ targetEntityId: ZIBBET, makes }] },
          },
          allowed: { hidden: new Set() },
          notAsked: () => Promise.resolve(new Set()),
        } as unknown as JudgeAt,
        [{ thing, of: rests, when: { ...rests, known: true } }],
      )
    )[0]!.asked;
  assert.equal(await asked(), 'yes');
  assert.equal(await asked(made), 'press', 'BATCH-302 made by a step');
});

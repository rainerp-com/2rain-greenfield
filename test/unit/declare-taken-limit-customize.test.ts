/**
 * TOTALS-RULE-1: a limit on what other records take from a record, on made-up
 * types: it is set, changed and taken off; what Customize refuses, in words;
 * and the builder form and the scripted AI drafter propose the same member.
 * What it stops is proved on a database in totals-rule.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { declaresTakenLimits } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { takenLimitKind } from '../../packages/customization/src/change-kinds/index.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { takenLimitRule } from '../../packages/customization/src/apply/declare-taken-limit.js';
import { actionRuleSentence } from '../../packages/customization/src/render.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { takenFigure } from '../../packages/postgres-provider/src/taken-limits.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const id = (local: string) => `northstar.app:${local}`;
const POOL = id('entity.custom_pool');
const decimal = (label: string, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const total = (entity: string, value: Json) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: id(`entity.${entity}`),
  value: { kind: 'total', operator: 'sum', ...value },
});
const link = (from: string, to: string) => ({
  kind: 'addLink',
  entity: id(`entity.custom_${from}`),
  target: id(`entity.custom_${to}`),
  label: to[0]!.toUpperCase() + to.slice(1),
});
/** A pool with an amount, and draws that take from it. */
const TYPES = [
  type('Pool', [
    decimal('Agreed'),
    decimal('Spare'),
    { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  ]),
  type('Draw', [decimal('Amount')]),
  link('draw', 'pool'),
  total('custom_pool', {
    label: 'Drawn',
    relationId: id('relation.custom_draw_pool'),
    aggregandFieldId: id('field.custom_draw_amount'),
  }),
];
const limit = {
  kind: 'declareTakenLimit',
  entity: POOL,
  total: id('field.custom_pool_drawn'),
  atMost: id('field.custom_pool_agreed'),
};
const off = { kind: limit.kind, entity: limit.entity, total: limit.total };
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: readonly unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
const authored = (chain: readonly unknown[]) => {
  const applied = apply(chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const refused = (chain: readonly unknown[]) => {
  const { code, message } = apply(chain) as { code?: string; message?: string };
  assert.equal(code, 'CUSTOMIZE_TAKEN_LIMIT_INVALID', message);
  return message ?? '';
};

test('a limit is set, changed and taken off, and the approver reads each', () => {
  const plain = authored(TYPES);
  const set = authored([...TYPES, limit]);
  assert.equal(declaresTakenLimits(normalizeApplicationPackage(set)), true);
  assert.equal(declaresTakenLimits(normalizeApplicationPackage(plain)), false);
  const [said, ...more] = customization.takenLimitSentences(plain, set);
  assert.deepEqual(more, []);
  assert.match(
    said!,
    /^“Drawn” of Pool may not go above “Agreed”\. .*The refusal says ““Drawn” cannot go above “Agreed”\.”/u,
  );
  const changed = authored([
    ...TYPES,
    limit,
    { ...limit, atMost: id('field.custom_pool_spare'), message: 'Too much.' },
  ]);
  assert.match(
    customization.takenLimitSentences(set, changed).join(),
    /may not go above “Spare”; before, not above “Agreed”.*“Too much\.”/u,
  );
  const gone = authored([...TYPES, limit, off]);
  // What the total counts stays: records are stored under it by now.
  const [drawn] = plain.rollups as Json[];
  assert.deepEqual(gone, {
    ...plain,
    rollups: [{ ...drawn, maximumLines: 100_000 }],
  });
  // TOTALS-FREE-1: records that link to it have no most, and none is named.
  const off_ = customization.takenLimitSentences(set, gone).join();
  assert.match(off_, /may go above “Agreed” again.*is taken off\.$/u);
  assert.doesNotMatch(`${said!}${off_}`, /at most/u);
  assert.deepEqual(customization.takenLimitSentences(set, set), []);
});

test('the card of a rule on an action says that a total is asked again', () => {
  const design = normalizeApplicationPackage(
    authored([
      ...TYPES,
      {
        kind: 'declareLifecycle',
        entity: POOL,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      },
    ]),
  ) as unknown as Json;
  const target = customization
    .customizationTargets(design as never)
    .validationTargets?.find(({ entityId }) => entityId === POOL);
  const action = target?.actions?.[0]?.operationIds[0];
  assert.ok(target && action);
  const card = (fieldId: string, check: string) => {
    const { rule } = literalValidationDraft(target, {
      fieldId: id(`field.custom_pool_${fieldId}`),
      check,
      limit: '1',
      message: 'Not yet.',
      action,
    }) as unknown as { rule: Json };
    return actionRuleSentence(design, rule) ?? '';
  };
  const again = /and again, .* when the action's own steps are done\./u;
  assert.match(card('drawn', 'minimum'), again);
  assert.match(
    card('drawn', 'minimum'),
    /at least so much of “Drawn” after those steps, too: if they use it up themselves, “Finish” can never be done\./u,
  );
  assert.match(card('drawn', 'maximum'), again);
  assert.doesNotMatch(card('drawn', 'maximum'), /at least/u);
  // A number of the record itself is asked before the action alone.
  assert.doesNotMatch(card('spare', 'minimum'), /again|at least/u);
});

test('Customize refuses, in words, what would not hold', () => {
  assert.match(refused([...TYPES, off]), /has no limit to take off/u);
  assert.match(refused([...TYPES, limit, limit]), /has this limit already/u);
  assert.match(
    refused([...TYPES, { ...limit, total: id('field.custom_pool_none') }]),
    /has no such total/u,
  );
  // Money is not a plain number, and the total is not its own limit.
  assert.match(
    refused([...TYPES, { ...limit, atMost: id('field.custom_pool_fee') }]),
    /same type, currency and unit/u,
  );
  assert.match(
    refused([...TYPES, { ...limit, atMost: limit.total }]),
    /names a total that adds up or counts/u,
  );
  // Draws that are drawn from by pools: each would wait for the other.
  assert.match(
    refused([
      ...TYPES,
      link('pool', 'draw'),
      total('custom_draw', {
        label: 'Back',
        relationId: id('relation.custom_pool_draw'),
        aggregandFieldId: id('field.custom_pool_agreed'),
      }),
      limit,
    ]),
    /add each other up/u,
  );
});

test('a limit nobody could keep is refused, also when an engine comes later', () => {
  const design = normalizeApplicationPackage(
    authored([
      ...TYPES,
      {
        kind: 'declareLifecycle',
        entity: id('entity.custom_draw'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Called off' }],
        transitions: [{ label: 'Call off', from: 'Open', to: 'Called off' }],
      },
      total('custom_pool', {
        label: 'Open draws',
        relationId: id('relation.custom_draw_pool'),
        aggregandFieldId: id('field.custom_draw_amount'),
        stages: ['Open'],
      }),
    ]),
  );
  const asked = (more: Json, of = id('field.custom_pool_drawn')) => {
    const revision = { ...design, ...more } as never;
    return takenLimitRule(
      revision,
      id('rule.custom_taken'),
      { ...limit, total: of },
      guardableMachineIds(revision),
    ).problem;
  };
  const open = id('field.custom_pool_open_draws');
  assert.equal(asked({}), null);
  assert.equal(asked({}, open), null);
  // The customer calls a draw off by a link, and no limit is asked there.
  const byLink = {
    customerLinks: [
      { entityId: id('entity.custom_draw'), purpose: { kind: 'decide' } },
    ],
  };
  assert.match(asked(byLink, open)!, /the platform or a customer moves/u);
  assert.equal(asked(byLink), null, 'without a stage the answer takes nothing');
  // An engine writes one of the two numbers past the actions of people.
  const written = (fieldId: string) => ({
    engine: { closed: fieldId, no: 'a', yes: 'b' },
  });
  assert.match(asked(written(limit.atMost))!, /writes this number itself/u);
  assert.match(
    asked(written(id('field.custom_draw_amount')))!,
    /writes the number this total adds up itself/u,
  );
  assert.match(
    asked({ engine: { limitFieldId: limit.atMost } })!,
    /writes this number itself/u,
  );
});

test('a figure reads as a person writes it', () => {
  const one = 10n ** 36n;
  assert.equal(takenFigure(480n * one, null), '480');
  assert.equal(takenFigure((3n * one) / 2n, null), '1.5');
  assert.equal(takenFigure(-1250n * one, 'CAD'), '-1,250.00 CAD');
  assert.equal(takenFigure(0n, null), '0');
});

test('the builder form and the AI drafter propose the same limit', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(authored(TYPES)) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(
    takenLimitKind,
    targets,
  ) as readonly {
    entityId: string;
    choices: readonly { label: string }[];
  }[];
  const offer = offers.find(({ entityId }) => entityId === POOL);
  assert.deepEqual(
    offer?.choices.map(({ label }) => label),
    ['Agreed', 'Spare'],
    'only numbers of the same kind are offered',
  );
  const input = customization.changeKindFormInput(takenLimitKind, offer, {
    atMost: limit.atMost,
    message: '',
  });
  assert.deepEqual(input, limit);
  assert.deepEqual(
    customization.changeKindFormInput(takenLimitKind, offer, {
      atMost: '',
      message: '',
    }),
    off,
  );
  const [built] = customization.changeKindMembers(
    takenLimitKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareTakenLimit'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-taken-limit',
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
    'Draws may not take more than the pool has',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

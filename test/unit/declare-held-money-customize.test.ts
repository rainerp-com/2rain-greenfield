/**
 * MONEY-ASKS-1: "held money is a part of the price" in Customize. It is offered
 * for the kinds of held money the owner built and for nothing else, put on and
 * taken off again to the byte, read in words by the approver, and the form and
 * the scripted AI drafter propose the same member.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HELD_PRICE_OPERATION_READER,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  heldMoneyKind,
  heldMoneySentences,
} from '../../packages/customization/src/change-kinds/index.js';
import { BILL, HELD, MONEY_STEPS } from '../helpers/money-asks-design.js';
import { entity } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = composeSteps(MONEY_STEPS).authored as Json;
const member = {
  kind: 'declareHeldMoney',
  entity: entity(HELD),
  partOfPrice: true,
};
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (from: Json, ...chain: unknown[]) =>
  customization.applyCustomizationPatches(from, chain.map(parse));
const applied = (from: Json, ...chain: unknown[]) => {
  const outcome = apply(from, ...chain);
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 400),
  );
  return (outcome as { authored: Json }).authored;
};

test('held money is marked as a part of the price, and unmarked again to the byte', () => {
  const marked = applied(base, member);
  const item = (marked.openItems as Json[]).find(
    (one) => one.entityId === entity(HELD),
  )!;
  assert.equal(item.heldAs, 'partOfPrice');
  // Any change makes the package the company's own; all the rest is as it was.
  const off = applied(marked, { ...member, partOfPrice: false });
  assert.deepEqual({ ...off, package: base.package }, base);
  assert.match(
    heldMoneySentences(base, marked).join(),
    /more than that record bills is refused/u,
  );
  assert.match(heldMoneySentences(marked, base).join(), /nothing is refused/u);
  assert.deepEqual(heldMoneySentences(base, base), []);
  assert.ok(HELD_PRICE_OPERATION_READER > 226);
});

test('only a kind of held money can be marked, and not twice', () => {
  for (const [from, patch] of [
    [base, { ...member, entity: entity(BILL) }],
    [base, { ...member, partOfPrice: false }],
    [applied(base, member), member],
  ] as const) {
    const refused = apply(from, patch);
    assert.equal(refused.status, 'refused', 'the change was accepted');
    assert.equal(
      (refused as { code: string }).code,
      'CUSTOMIZE_HELD_MONEY_INVALID',
    );
  }
});

test('declareHeldMoney: the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(base);
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(heldMoneyKind, targets);
  const index = offers.findIndex(
    (o) => (o as { entityId: string }).entityId === entity(HELD),
  );
  assert.ok(index >= 0, 'the builder offers the held money');
  const input = customization.changeKindFormInput(
    heldMoneyKind,
    offers[index],
    {},
  );
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(
    heldMoneyKind,
    input,
    targets,
  );

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareHeldMoney'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-held-money',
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
    'A deposit is never more than the order',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

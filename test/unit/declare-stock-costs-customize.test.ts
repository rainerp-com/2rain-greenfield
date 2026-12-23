/**
 * declareStockCosts (scaffolded by scripts/new-change-kind.mjs): the member parses,
 * applies to a record type the owner built, is refused on a first-party
 * record type, and the builder form and the scripted AI drafter propose the
 * same member. The descriptor parity rows (change-kind-descriptors.test.ts)
 * cover its registries.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { stockCostsKind } from '../../packages/customization/src/change-kinds/index.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const EXAMPLE = 'northstar.app:entity.custom_example';
const recordType = {
  kind: 'addRecordType',
  label: 'Example',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
};
const member = { kind: 'declareStockCosts', entity: EXAMPLE, label: 'Example' };
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
function withExample() {
  const applied = apply([recordType]);
  assert.equal(applied.status, 'applied');
  return (applied as { authored: Json }).authored;
}

test('declareStockCosts applies to a record type the owner built', () => {
  assert.equal(apply([recordType, member]).status, 'applied');
});

test('declareStockCosts refuses a record type the owner did not build', () => {
  const firstParty = String(
    (base.entities as Json[]).find(
      (e) => !customization.isTenantId(String(e.entityId)),
    )!.entityId,
  );
  const refused = apply([{ ...member, entity: firstParty }]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { code: string }).code,
    'CUSTOMIZE_STOCK_COSTS_INVALID',
  );
});

test('declareStockCosts: the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(withExample());
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(stockCostsKind, targets);
  const index = offers.findIndex(
    (o) => (o as { entityId: string }).entityId === EXAMPLE,
  );
  assert.ok(index >= 0, 'the builder offers the record type');
  const input = customization.changeKindFormInput(
    stockCostsKind,
    offers[index],
    { label: 'Example' },
  );
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(
    stockCostsKind,
    input,
    targets,
  );

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareStockCosts'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-stock-costs',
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
    'Add an example bill costs into stock',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

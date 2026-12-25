/**
 * SALES-TAX-T7A, declareJournalTax: the journal posted by hand gets two
 * optional line fields, in its editor and its reads; a record type that is no
 * journal is refused; and the builder form and the scripted AI drafter propose
 * the same member.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { journalTaxKind } from '../../packages/customization/src/change-kinds/index.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const JOURNAL = 'northstar.app:entity.bookkeeping_draft';
const TAX = 'northstar.app:field.custom_bookkeeping_draft_line_tax';
const member = { kind: 'declareJournalTax', entity: JOURNAL };
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));

test('the journal gets two optional line fields a person sees and the books read', () => {
  const applied = apply([member]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Json;
  const added = (authored.fields as Json[]).slice(
    (base.fields as Json[]).length,
  );
  assert.deepEqual(
    added.map((f) => [f.fieldId, f.label, f.presence]),
    [
      [TAX, 'Tax', 'optional'],
      [`${TAX}_use`, 'Tax is', 'optional'],
    ],
  );
  const editors = (authored.surfaces as Json[]).flatMap((surface) => {
    const editor = surface.documentEditor as Json | undefined;
    return editor?.headerLabel === 'Journal draft'
      ? [(editor.lineFields as Json[]).map((f) => f.label)]
      : [];
  });
  assert.ok(editors.length > 0);
  for (const labels of editors)
    assert.deepEqual(labels, [
      'Account code',
      'Side',
      'Amount',
      'Tax',
      'Tax is',
    ]);
  for (const query of (authored.queries as Json[]).filter((q) =>
    String(q.queryId).includes('bookkeeping_draft_line_'),
  ))
    assert.equal((query.selections as Json[]).length, 6, String(query.queryId));
  normalizeApplicationPackage(structuredClone(authored));
});

test('declareJournalTax refuses what is no journal, and a second time', () => {
  for (const chain of [
    [{ ...member, entity: 'northstar.app:entity.item' }],
    [member, member],
  ]) {
    const refused = apply(chain);
    assert.equal(refused.status, 'refused');
    assert.equal(
      (refused as { code: string }).code,
      'CUSTOMIZE_JOURNAL_TAX_INVALID',
    );
  }
});

test('declareJournalTax: the builder form and the AI drafter propose the same member', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(base)) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(journalTaxKind, targets);
  assert.deepEqual(offers, [{ entityId: JOURNAL, label: 'Journal draft' }]);
  const input = customization.changeKindFormInput(
    journalTaxKind,
    offers[0],
    {},
  );
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(
    journalTaxKind,
    input,
    targets,
  );

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareJournalTax'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-journal-tax',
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
    'Let me post a payment of sales tax by hand and say which tax it is',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

// JOB-PROFITABILITY-2: an owner chooses, in Customize or through the drafter
// (one shared choice schema), which link of an invoice's or bill's lines
// names the job; the compiled release then requires the reader rung that
// carries the record onto journal lines.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as customization from '../../packages/customization/src/index.js';
import { LINE_COST_OBJECT_OPERATION_READER } from '../../packages/canonical-model/src/open-item.js';
import { OpenItemPostingChoiceSchema } from '../../packages/customization/src/patch.js';
import { postingCostObjectLinks } from '../../packages/customization/src/open-item-posting.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { UNIT, UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import {
  compileOpenItems,
  NOTE,
  NOTE_LINES,
  openItemAuthored,
  type Authored,
} from '../helpers/open-item-fixture.js';

const ns = 'northstar.app:';
const NOTE_UNIT = `${ns}relation.custom_fee_note_lines_unit`;
const NOTE_HEADER_UNIT = `${ns}relation.custom_fee_note_unit`;
const role = (name: string) => 'northstar.ledger:role.' + name;
const parse = customization.CustomizationPatchSchema.parse;

function withUnit(): { authored: Authored; bindings: readonly unknown[] } {
  return openItemAuthored({
    posting: [],
    extraPatches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope: 'line',
        relationId: UNIT_LINK,
        operationId: `${ns}operation.bookkeeping_draft_post`,
      },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Unit', target: UNIT },
      { kind: 'addLink', entity: NOTE, label: 'Unit', target: UNIT },
    ],
  });
}
const posting = (costObjectLink?: string) => ({
  kind: 'declareOpenItemPosting',
  entity: NOTE,
  defaultRoleId: role('revenue'),
  allowedRoleIds: [role('revenue')],
  ...(costObjectLink ? { costObjectLink } : {}),
});

test('the line link to a cost object is offered, applied and compiled at its rung', () => {
  const { authored, bindings } = withUnit();
  const lineEntity = NOTE_LINES;
  assert.deepEqual(
    postingCostObjectLinks(authored, lineEntity).map((l) => l.relationId),
    [NOTE_UNIT],
    'only the lines’ own link to a cost-object type is offered',
  );
  const applied = customization.applyCustomizationPatches(authored, [
    parse(posting(NOTE_UNIT)),
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const rule = (
    applied.authored.openItemPostings as {
      id: string;
      openItemEntityId: string;
      counterRole: Record<string, unknown>;
    }[]
  ).find((r) => r.openItemEntityId === NOTE)!;
  assert.equal(rule.counterRole.costObjectLink, NOTE_UNIT);
  const plain = customization.applyCustomizationPatches(authored, [
    parse(posting()),
  ]);
  assert.equal(plain.status, 'applied');
  const plainRule = (
    plain.authored.openItemPostings as {
      id: string;
      openItemEntityId: string;
    }[]
  ).find((r) => r.openItemEntityId === NOTE)!;
  assert.notEqual(rule.id, plainRule.id, 'the link is part of the rule');
  const compiled = compileOpenItems(applied.authored as Authored, bindings);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'failed' && compiled.diagnostics),
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find((r) =>
      r.familyId.endsWith('.operation-catalog'),
    )?.requiredRuntimeCapability.minimumVersion,
    LINE_COST_OBJECT_OPERATION_READER,
    'a runtime that drops the line link could serve this release',
  );
});

test('a link that is not the lines’ own is refused', () => {
  const { authored, bindings } = withUnit();
  const refused = customization.applyCustomizationPatches(authored, [
    parse(posting(NOTE_HEADER_UNIT)),
  ]);
  assert.equal(refused.status, 'refused');
  // As data, past Customize: the compiler refuses it too.
  const forged = structuredClone(authored);
  forged.openItemPostings = [
    {
      id: `${ns}posting.custom_forged`,
      version: 1,
      openItemEntityId: NOTE,
      counterRole: {
        defaultRoleId: role('revenue'),
        allowedRoleIds: [role('revenue')],
        costObjectLink: NOTE_HEADER_UNIT,
      },
    },
  ];
  const result = compileOpenItems(forged, bindings);
  assert.equal(result.status, 'failed');
  assert.match(
    JSON.stringify(result.status === 'failed' && result.diagnostics),
    /record link is a to-one link from the item/u,
  );
});

test('the drafter and the builder form share the choice', () => {
  assert.equal(
    OpenItemPostingChoiceSchema.safeParse(posting(NOTE_UNIT)).success,
    true,
  );
  assert.deepEqual(
    patchFromForm({
      kind: 'declareOpenItemPosting',
      entity: NOTE,
      defaultRoleId: role('revenue'),
      costObjectLink: NOTE_UNIT,
    }),
    { ...posting(NOTE_UNIT), lineChoosesAccount: false },
  );
});

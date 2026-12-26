/**
 * BATCH-275, the general rule: a new refusal is asked of the change that is
 * being saved, never of a design that is live. MARKUP-1 refuses a price shown
 * without its cost where the role sees all that the cost is worked out from.
 * A company may have shown one before: it saves its next change, and only a
 * price shown like that from now on is refused.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { hide, technicianRole } from '../helpers/role-reads-fixture.js';
import {
  BANDS,
  entity,
  field,
  MATERIALS,
  PARTS,
  sellingRule,
  startingPatches,
} from '../helpers/starting-values-fixture.js';

type Json = Record<string, unknown>;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const parse = (input: unknown): CustomizationPatch => {
  const parsed = parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: CustomizationPatch }).patch;
};
const saved = (chain: readonly CustomizationPatch[], recorded = false) =>
  applyCustomizationPatches(
    shipped,
    chain,
    undefined,
    true,
    undefined,
    undefined,
    undefined,
    recorded,
  );
const authoredBy = (chain: readonly CustomizationPatch[], recorded = false) => {
  const outcome = saved(chain, recorded);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return (outcome as { authored: Json }).authored;
};
const SELLING = field(`${PARTS}_selling_price`);
const COST = field(`${MATERIALS}_cost`);
/** What a material costs is worked out from its list price, which stays seen. */
const workedOut = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(MATERIALS),
  value: {
    kind: 'derived',
    fieldId: COST,
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: field(`${MATERIALS}_list_price`) },
      right: { kind: 'decimalLiteral', value: '2' },
    },
  },
};
const shows = { ...hide(PARTS), shownPrices: [SELLING] };
const note = (label: string) => ({
  kind: 'addField',
  entity: entity(MATERIALS),
  field: { label, type: 'text' },
});

test('a price shown before the new question stays, and the next change is saved', () => {
  const types = startingPatches().map(parse);
  const before = [
    ...types,
    parse(sellingRule),
    parse(technicianRole(authoredBy(types))),
    parse(hide(BANDS, field(`${BANDS}_cost_up_to`), field(`${BANDS}_percent`))),
    parse(hide(MATERIALS, COST)),
  ];
  // Live before: nobody asked what the cost is worked out from.
  const live = [...before, parse(workedOut), parse(shows)];
  const authored = { ...authoredBy(live, true), package: shipped.package };
  assert.doesNotThrow(() =>
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled') as Json,
      authored,
      customPermissionBindings(authored),
    ),
  );
  // An unrelated change is saved, and the one after it.
  authoredBy([...live, parse(note('Remark'))]);
  authoredBy([...live, parse(note('Remark')), parse(note('Shelf'))]);
  // Shown like that from now on, it is refused, whichever change came last.
  for (const chain of [live, [...before, parse(shows), parse(workedOut)]]) {
    const refused = saved(chain);
    assert.equal(refused.status, 'refused', JSON.stringify(refused));
    assert.match(
      (refused as { message: string }).message,
      /which is worked out from “List price”, and this role sees that/u,
    );
  }
});

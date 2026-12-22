/**
 * STARTER-INSTALL-1: the six steps of the first starter, drafted by the
 * Builder's own functions one after another on one application, and each
 * recorded change read back as the step it is.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  createdRecordTypes,
  draftLinkedDocument,
  draftReceiptPayable,
  draftSettlement,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  savedStarterStep,
  starterChoices,
  starterLinks,
  starterNames,
  type StarterChoices,
  type StarterDefinition,
  type StarterNames,
} from '../../packages/customization/src/index.js';

const starter: StarterDefinition = DISTRIBUTION_STARTER;
const NS = 'northstar.app';
const app = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;

/** What the Builder drafts for one form's choices. */
function draft(authored: unknown, choices: StarterChoices) {
  const { label, charge, receipt, document } = choices;
  return charge
    ? draftReceiptPayable(authored, label, {
        ...charge,
        prefix: charge.prefix!,
        product: charge.product!,
      })
    : receipt
      ? draftSettlement(authored, label, receipt)
      : draftLinkedDocument(
          authored,
          `${NS}:entity.${starter.on}`,
          label,
          'exactDecimal',
          document!,
        );
}

function installAll(names: Readonly<Record<string, StarterNames>> = {}) {
  let authored = app();
  const live = new Map<string, readonly string[]>();
  const saved: { id: string; base: unknown; change: unknown }[] = [];
  for (const step of starter.steps) {
    const chosen = names[step.id] ?? starterNames(step);
    const choices = starterChoices(NS, step, chosen, live);
    assert.ok(choices, step.id + ' is not open');
    const parsed = parseCustomizationPatch(draft(authored, choices));
    assert.equal(parsed.status, 'parsed', step.id + JSON.stringify(parsed));
    assert.ok(parsed.status === 'parsed');
    const applied = applyCustomizationPatches(
      authored,
      [parsed.patch],
      undefined,
      true,
    );
    assert.ok(
      applied.status === 'applied',
      step.id + ': ' + JSON.stringify(applied),
    );
    const change = pinCompiledPostings(
      preparePatchForRecording(parsed.patch),
      normalizeApplicationPackage(applied.authored),
    );
    assert.ok(change, step.id + ' has no recorded change');
    assert.ok(
      matchesLinkedDocument(authored, change),
      step.id + ' is not a shape the staff worker admits',
    );
    assert.deepEqual(savedStarterStep(NS, step, change, live), chosen);
    saved.push({ id: step.id, base: authored, change });
    live.set(
      step.id,
      createdRecordTypes(NS, change).map((one) => one.entityId),
    );
    authored = applied.authored as Record<string, unknown>;
  }
  return { live, saved };
}

test('all six steps fit one application, in shapes the Builder clicks', () => {
  const { saved } = installAll();
  assert.equal(saved.length, 6);
});

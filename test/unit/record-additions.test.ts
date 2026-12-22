/**
 * BUILDER-EXISTING-1: the boxes of "New record with lines", added to a record
 * type that already exists. The form offers only what is missing and says why
 * a choice is not possible; the reviewer's replay rebuilds the whole change
 * from the choices; nothing the type already stores is touched. A job is an
 * example only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  draftLinkedDocument,
  draftRecordAdditions,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  recordAdditionOffers,
  savedRecordAdditions,
  storageElements,
  type CustomizationPatch,
  type LinkedDocumentChoice,
  type RecordAdditions,
} from '../../packages/customization/src/index.js';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

type Row = Record<string, unknown>;
const ns = 'northstar.app:';
const JOBS = ns + 'entity.custom_jobs';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const parsed = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
/** A type with lines made without any box. */
const plain = (name: string, over: Partial<LinkedDocumentChoice> = {}) =>
  draftLinkedDocument(base, ns + 'entity.location', name, 'exactDecimal', {
    linesLabel: 'Work lines',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { target: ns + 'entity.party', label: 'Customer' },
    reference: { target: ns + 'entity.item', label: 'Product' },
    stock: 'demandAndTakeWithCost',
    ...over,
  });
const grown = (...changes: unknown[]) => {
  const result = applyCustomizationPatches(
    base,
    changes.map((c) => preparePatchForRecording(parsed(c))),
    undefined,
    true,
  );
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as unknown as { authored: Row }).authored;
};
const existing = grown(plain('Jobs'));
const INVOICE = {
  label: 'Customer bill',
  prefix: 'CB',
  amount: ns + 'field.custom_jobs_lines_charge',
  customer: ns + 'relation.custom_jobs_customer',
} as const;
const PAID = {
  ...INVOICE,
  receipt: {
    label: 'Customer receipt',
    prefix: 'RC',
    applicationLabel: 'Payment allocation',
  },
} as const;
const ALL: RecordAdditions = {
  timeEntries: true,
  recordCost: true,
  invoice: PAID,
};
const draft = (choice: unknown, on = existing, entity = JOBS) =>
  draftRecordAdditions(on, entity, choice as RecordAdditions) as {
    kind: string;
    patches: Row[];
  } | null;

let release: ReturnType<typeof compiledParent> | undefined;
/** The live release that has Jobs without boxes, compiled once. */
const live = () => (release ??= compiledParent());
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const sandbox = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;
function compiledParent() {
  const tip = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).application;
  const made = preparePatchForRecording(parsed(plain('Jobs')));
  const result = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [made],
    parent: tip,
    sandbox,
  });
  assert.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 600));
  const parent = result as Extract<typeof result, { status: 'compiled' }>;
  return {
    made,
    parent,
    authored: canonicalAuthoredProjection(
      parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
    ) as unknown as Row,
  };
}
/** What the drafting service stores for a choice, and its candidate. */
function stored(choice: RecordAdditions) {
  const { made, parent, authored } = live();
  const change = draft(choice, authored);
  assert.ok(change, 'not drafted: ' + JSON.stringify(choice));
  const candidate = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [made, preparePatchForRecording(parsed(change))],
    parent,
    sandbox,
  });
  assert.equal(
    candidate.status,
    'compiled',
    JSON.stringify(candidate).slice(0, 600),
  );
  const { normalizedDefinitionBytes, compiled } = candidate as Extract<
    typeof candidate,
    { status: 'compiled' }
  >;
  const definition = parseNormalizedApplicationPackageJson(
    normalizedDefinitionBytes,
  );
  return {
    authored,
    definition,
    storage: storageElements(compiled),
    saved: JSON.parse(
      JSON.stringify(
        pinCompiledPostings(
          preparePatchForRecording(parsed(change)),
          definition,
        ),
      ),
    ) as { kind: string; patches: Row[] },
  };
}

test('probe', () => {
  console.log(JSON.stringify(recordAdditionOffers(existing, JOBS), null, 1));
  for (const c of [
    { timeEntries: true },
    { recordCost: true },
    { invoice: INVOICE },
    ALL,
  ] as RecordAdditions[]) {
    const s = stored(c);
    console.log(
      Object.keys(c),
      s.saved.patches.map((m) => m.kind),
      JSON.stringify(s.storage),
      !!savedRecordAdditions(s.authored, s.saved),
      matchesLinkedDocument(s.authored, s.saved),
    );
  }
});

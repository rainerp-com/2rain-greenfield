/**
 * ROLE-SEND-1: which parts that send may stand beside a role of its own
 * records, what the tick needs, and what an email by the tick names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  RoleChoicesSchema,
  ROLE_SENDS_OPERATION_READER,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  DocumentEmailArguments,
  DocumentPaperEmailArguments,
  emailSaidDigest,
} from '../../packages/canonical-model/src/document-email.js';
import { sendsBesideOwnRecords } from '../../packages/canonical-model/src/role-reads.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { pdfLayout } from '../helpers/document-email-changes.js';

type Authored = Parameters<typeof applyCustomizationPatches>[0];
const N = 'northstar.app:';
const VISIT = `${N}entity.custom_visit`;
const relation = (local: string) => `${N}relation.custom_visit_${local}`;
const change = (from: Authored, ...patches: readonly unknown[]) => {
  let at = from;
  for (const patch of patches) {
    const parsed = parseCustomizationPatch(patch);
    assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const applied = applyCustomizationPatches(
      at,
      [parsed.patch],
      undefined,
      true,
    );
    if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
    at = applied.authored as Authored;
  }
  return at;
};
const typed = change(
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored,
  {
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  ...['Customer', 'Technician'].map((label) => ({
    kind: 'addLink',
    entity: VISIT,
    label,
    target: `${N}entity.party`,
    required: false,
  })),
  {
    kind: 'declareLifecycle',
    entity: VISIT,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
  pdfLayout(
    'custom_visit',
    'custom_visit_pdf',
    'Visit sheet',
    'quote',
    [{ fieldId: `${N}field.custom_visit_name`, label: 'Visit' }],
    'custom_visit_name',
  ),
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'technician',
      label: 'Technician',
      applicationPermissions: [`${N}permission.custom_visit_read`],
    },
  },
);
const own = {
  kind: 'declareRoleReads',
  roleKey: 'technician',
  entity: VISIT,
  hiddenFields: [],
  ownBy: relation('technician'),
};
const email = {
  kind: 'declareDocumentEmail',
  entity: VISIT,
  template: `${N}template.custom_visit_pdf`,
  customer: relation('customer'),
  finalAction: `${N}operation.custom_visit_action_finish`,
  stages: [`${N}state.custom_visit_done`],
  subject: 'Visit {number}',
  words: 'Hello {customer}.',
};
const reader = (authored: Authored) =>
  postingOperationReaderFloors(
    normalizeApplicationPackage(authored as never),
  )[0] ?? 0;

test('an email of its paper stands beside a role of its own records, in both orders, and an older runtime does not send it', () => {
  for (const both of [
    [own, email],
    [email, own],
  ]) {
    const made = change(typed, ...both);
    assert.equal(sendsBesideOwnRecords(made), true);
    assert.equal(reader(made), ROLE_SENDS_OPERATION_READER);
  }
  assert.ok(reader(change(typed, own)) < ROLE_SENDS_OPERATION_READER);
  assert.ok(reader(change(typed, email)) < ROLE_SENDS_OPERATION_READER);
});

test('who may send papers may make and open them', () => {
  assert.equal(RoleChoicesSchema.safeParse(['sendPapers']).success, false);
  assert.equal(
    RoleChoicesSchema.safeParse(['makePapers', 'sendPapers']).success,
    true,
  );
});

test('an address that is not shown is named by nobody', () => {
  const said = {
    to: null,
    toFieldId: `${N}field.custom_party_email`,
    subject: 'Visit 7',
    words: 'Attached.',
    versionId: '6a0f4f0e-3f1c-4c1e-9d5e-0a4b7c1d2e3f',
    digest: 'a'.repeat(64),
    earlier: 0,
    earlierGone: 0,
    standingSend: 0,
    reminder: null,
    owed: null,
    sender: 'none',
    customerRevision: 3,
  };
  assert.ok(DocumentPaperEmailArguments.safeParse(said).success);
  // Nor is an address typed: its field on the customer's record is named.
  assert.ok(
    !DocumentPaperEmailArguments.safeParse({ ...said, toFieldId: null })
      .success,
  );
  assert.ok(!DocumentEmailArguments.safeParse(said).success);
  assert.equal(emailSaidDigest(said), emailSaidDigest({ ...said, to: null }));
});

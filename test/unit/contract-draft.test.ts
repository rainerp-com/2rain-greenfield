/**
 * CONTRACT-DRAFT-1: a printed document the customer signs and the move that
 * waits for it, drafted as members of the one change set that also makes the
 * record type. The record type, its stages and its names are test cases only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  CONTRACT_CONTROLS,
  contractFields,
  staffContractChoice,
  staffContractControls,
} from '../../apps/web/src/staff-contract-fields.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  CONTRACT_PARTS,
  contractChoice,
  contractConsentId,
  contractConsentRevision,
  contractMembers,
  contractSentences,
  draftBookedRecord,
  matchesContract,
  parseCustomizationPatch,
  preparePatchForRecording,
  serializeRelease,
  type ContractChoice,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

type Row = Record<string, unknown>;
const at = (local: string) => `northstar.app:${local}`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const JOB = at('entity.custom_field_jobs');

const set = (patches: readonly unknown[]) =>
  ({ kind: 'changeSet', patches }) as unknown as CustomizationPatch;
function authored(patches: readonly unknown[]): Row {
  const parsed = parseCustomizationPatch(set(patches));
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
  const result = applyCustomizationPatches(
    base,
    [(parsed as { patch: CustomizationPatch }).patch],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Row;
}

/** A record type with an amount, a customer and stages, not yet live. */
const type: readonly unknown[] = [
  {
    kind: 'addRecordType',
    label: 'Field jobs',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      {
        label: 'Agreed price',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  },
  {
    kind: 'addLink',
    entity: JOB,
    target: at('entity.party'),
    label: 'Customer',
    recipientScope: 'tenantShared',
    required: true,
  },
  {
    kind: 'declareLifecycle',
    entity: JOB,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Ready' }, { label: 'Agreed' }],
    transitions: [
      { label: 'Prepare', from: 'Draft', to: 'Ready' },
      { label: 'Rework', from: 'Ready', to: 'Draft' },
      { label: 'Agree', from: 'Ready', to: 'Agreed' },
    ],
  },
];
const choice: ContractChoice = {
  title: 'Service agreement',
  text: 'We do the work named here for the price named here.',
  fields: ['Name', 'Agreed price', 'Currency'],
  consentTitle: 'Service agreement consent',
  consentText: 'I agree to the terms of this service agreement.',
  slotName: 'Customer signature',
  action: 'Agree',
};
const definition = authored(type);
const contract = contractMembers(definition, JOB, choice, 1);
const edited = (edit: (members: Row[]) => void): Row[] => {
  const copy = structuredClone(contract) as unknown as Row[];
  edit(copy);
  return copy;
};
const why = (over: Partial<ContractChoice>, on = definition) => {
  try {
    contractMembers(on, JOB, { ...choice, ...over }, 1);
  } catch (error) {
    return (error as Error).message;
  }
  return 'drafted';
};

async function compiledAlone(patches: readonly unknown[]) {
  const parsed = parseCustomizationPatch(set(patches));
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
  const tip = parseCompiledApplication(
    readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
  ).application;
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [
      preparePatchForRecording((parsed as { patch: CustomizationPatch }).patch),
    ],
    tip: serializeRelease(tip),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 800),
  );
}

test('a record type, its document, signature, sign link and guard compile in one change set', async () => {
  assert.deepEqual(
    contract.map((m) => m.kind),
    CONTRACT_PARTS,
  );
  await compiledAlone([...type, ...contract]);
});

test('the same contract compiles in one change set with a record that books a period', async () => {
  const booked = draftBookedRecord(base, {
    label: 'Field jobs',
    customer: { target: at('entity.party'), label: 'Customer' },
    booked: { newLabel: 'Vehicles' },
  }) as Extract<CustomizationPatch, { kind: 'changeSet' }>;
  const members = [
    ...booked.patches.map((m) =>
      m.kind === 'addLink' && m.entity === JOB
        ? { ...m, recipientScope: 'tenantShared' }
        : m,
    ),
    type[2]!,
  ];
  const dated = {
    ...choice,
    fields: ['Name', 'Currency', 'Starts at', 'Ends at'],
  };
  const drafted = contractMembers(authored(members), JOB, dated, 1);
  assert.deepEqual(contractChoice([...members, ...drafted]), dated);
  await compiledAlone([...members, ...drafted]);
});

test('a contract design always guards the action it names', () => {
  const slot = contract[1] as unknown as Row;
  assert.deepEqual(contract.at(-1), {
    kind: 'guardMove',
    entity: JOB,
    action: 'Agree',
    requires: { kind: 'signed', field: slot.fieldId },
  });
  const whole = authored([...type, ...contract]);
  const rules = (whole.formulaRules as Row[]).filter((r) => r.targetId === JOB);
  assert.deepEqual(
    rules.map((r) => r.boundOperationIds),
    [[at('operation.custom_field_jobs_action_agree')]],
  );
  assert.match(
    why({ action: 'Sign off' }) === 'drafted'
      ? refusedWhole({ action: 'Sign off' })
      : why({ action: 'Sign off' }),
    /Sign off/u,
  );
});
/** An action the stages do not have is refused when the change is applied. */
function refusedWhole(over: Partial<ContractChoice>): string {
  const members = contractMembers(definition, JOB, { ...choice, ...over }, 1);
  const parsed = parseCustomizationPatch(set([...type, ...members]));
  assert.ok(parsed.status === 'parsed');
  const result = applyCustomizationPatches(base, [parsed.patch]);
  assert.ok(result.status === 'refused');
  return result.message;
}

test('the choices read back from the change draft the same members again', () => {
  assert.deepEqual(contractChoice([...type, ...contract]), choice);
  assert.equal(contractConsentRevision(contract), 1);
  assert.ok(matchesContract(definition, JOB, contract));
  // Drafted twice, the same bytes: no random ID.
  assert.equal(
    JSON.stringify(contractMembers(definition, JOB, choice, 1)),
    JSON.stringify(contract),
  );
  assert.equal(
    contractConsentId(definition, JOB, choice),
    ((contract[1] as unknown as Row).consent as Row).consentId,
  );
  const french = { ...choice, text: '', locale: 'fr-CA' as const };
  const other = contractMembers(definition, JOB, french, 7);
  assert.deepEqual(contractChoice(other), french);
  assert.equal(contractConsentRevision(other), 7);
  assert.ok(matchesContract(definition, JOB, other));
  // A change without all four parts holds no contract.
  assert.equal(contractChoice(type), null);
  for (let at = 0; at < contract.length; at += 1)
    assert.equal(contractChoice(contract.filter((_, i) => i !== at)), null);
});

test('other consent words are not admitted', () => {
  const words = edited((m) => {
    (m[1]!.consent as Row).text =
      'I agree to the terms and to any later change of them.';
  });
  assert.equal(
    matchesContract(definition, JOB, words, choice),
    false,
    'other consent words',
  );
  const title = edited((m) => {
    (m[1]!.consent as Row).title = 'Something else';
  });
  assert.equal(matchesContract(definition, JOB, title, choice), false);
});

test('a contract changed after it was drafted is not admitted', () => {
  const edits: Record<string, (m: Row[]) => void> = {
    'a field the reviewer is not told about': (m) => {
      (m[2]!.purpose as Row).disclosedFieldIds = [
        at('field.custom_field_jobs_name'),
      ];
    },
    'a longer invitation': (m) => {
      m[2]!.maximumLifetimeHours = 24;
    },
    'another label for a printed field': (m) => {
      const layout = m[0]!.layout as Row[];
      layout.find((b) => b.kind === 'field')!.label = 'Reference';
    },
    'a sentence of its own on the guard': (m) => {
      m[3]!.message = 'Ask the office.';
    },
    'another signer capacity': (m) => {
      (m[1]!.signers as Row[])[0]!.capacityLabel = 'Witness';
    },
  };
  for (const [name, edit] of Object.entries(edits))
    assert.equal(matchesContract(definition, JOB, edited(edit)), false, name);
});

test('each refusal is one sentence', () => {
  assert.match(
    why({ fields: ['Name', 'Colour'] }),
    /^Field jobs has no field named Colour to print\. It has: .*Name.*\.$/u,
  );
  assert.equal(why({ fields: ['Name', 'name'] }), 'Print each field once.');
  assert.match(why({ fields: [] }), /^Choose 1 to 22 fields to print\.$/u);
  assert.match(why({ title: ' ' }), /^Give the document a name/u);
  assert.match(why({ text: 'x'.repeat(501) }), /at most 500 characters/u);
  assert.equal(
    why({ consentText: ' ' }),
    'Write the words the customer agrees to when signing.',
  );
  assert.match(why({ consentText: 'I agree.' }), /20 to 4000 characters/u);
  assert.equal(
    why({}, authored([type[0]!, type[2]!])),
    'Signing needs a link from this record type to the customer who signs.',
  );
  assert.equal(
    why({}, authored([...type, ...contract])),
    'Field jobs already has a document named Service agreement; choose another name.',
  );
});

test('an amount never prints without its currency, nor a time without its zone', () => {
  assert.equal(
    why({ fields: ['Name', 'Agreed price'] }),
    'Print Currency too, so that Agreed price says which currency it is in.',
    'bare amount',
  );
  let refused = 'zoneless time printed';
  try {
    contractMembers(
      base,
      at('entity.purchase_order'),
      { ...choice, fields: ['Expected date'] },
      1,
    );
  } catch (error) {
    refused = (error as Error).message;
  }
  assert.equal(
    refused,
    'Expected date is kept without a time zone, so it cannot be printed on a contract.',
    'zoneless time',
  );
});

test('the words a person confirms name the document, the consent, the wait and the typed amounts', () => {
  const words = contractSentences('Field jobs', choice).join('\n');
  assert.match(words, /printed as Service agreement/u);
  assert.ok(words.includes(choice.consentText));
  assert.match(words, /Agree is refused until Customer signature is signed/u);
  assert.match(words, /not compared with the published prices/u);
});

test('the form fragment posts the choice, posts it again unchanged, and has no consent words of its own', () => {
  const blank = contractFields('Agree', ['Name', 'Currency'], {});
  assert.deepEqual(
    [...blank.matchAll(/ name="([^"]+)"/gu)].map((m) => m[1]).sort(),
    [...CONTRACT_CONTROLS].sort(),
  );
  assert.match(
    blank,
    /<textarea name="designContractConsent"[^>]*><\/textarea>/u,
    'the owner writes the consent words',
  );
  assert.match(blank, /not compared with the published prices/u);
  const posted = Object.fromEntries(staffContractControls(choice));
  assert.deepEqual(staffContractChoice(posted, 'Agree'), choice);
  // A browser ends each line of a text box with CRLF.
  assert.deepEqual(
    staffContractChoice(
      {
        ...posted,
        designContractFields: 'Name\r\n\r\nAgreed price\r\nCurrency\r\n',
      },
      'Agree',
    ),
    choice,
  );
  assert.equal(staffContractChoice({}, 'Agree'), null);
  assert.equal(
    staffContractChoice({ ...posted, designContract: '' }, 'Agree'),
    null,
  );
  assert.equal(
    staffContractChoice({ ...posted, designContract: 'no' }, 'Agree'),
    'invalid',
  );
  assert.equal(
    staffContractChoice(
      { ...posted, designContractTitle: 'x'.repeat(61) },
      'Agree',
    ),
    'invalid',
  );
  const drawn = contractFields('Agree', ['Name'], {
    ...posted,
    designContractTitle: '"><script>',
  });
  assert.ok(!drawn.includes('<script>'));
  assert.ok(drawn.includes(choice.consentText));
});

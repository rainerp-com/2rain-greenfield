/**
 * CONTRACT-DRAFT-1: a printed document the customer signs and the move that
 * waits for it, drafted as members of the one change set that also makes the
 * record type. The record type, its stages and its names are test cases only.
 */
import '../helpers/use-orders-design.js';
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
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { compileDocumentTemplates } from '../../packages/compiler/src/document-templates.js';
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
  renderReleaseDiff,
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
  number: 'Name',
  signsAs: 'Customer',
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
    'the contract lacks a part',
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
    // No name and no number: neither is ever chosen for the owner.
    fields: ['Currency', 'Starts at', 'Ends at'],
    number: null,
  };
  const drafted = contractMembers(authored(members), JOB, dated, 1);
  assert.ok(contractChoice(drafted), 'nothing waits for the signature');
  assert.deepEqual(contractChoice([...members, ...drafted]), dated);
  assert.ok(matchesContract(authored(members), JOB, drafted));
  await compiledAlone([...members, ...drafted]);
});

test('a contract design always guards the action it names', () => {
  const slot = contract[1] as unknown as Row;
  assert.ok(contractChoice(contract), 'nothing waits for the signature');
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
  assert.ok(contractChoice(contract), 'nothing waits for the signature');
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
  assert.ok(contractChoice(contract), 'nothing waits for the signature');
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
    'another field as its number': (m) => {
      m[0]!.identityFieldId = at('field.custom_field_jobs_currency');
    },
  };
  for (const [name, edit] of Object.entries(edits))
    assert.equal(
      matchesContract(definition, JOB, edited(edit), choice),
      false,
      name,
    );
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

/** The fields the customer's link shows, by label. */
const disclosed = (members: readonly unknown[], on: Row) => {
  const link = (members as Row[]).find((m) => m.kind === 'declareCustomerLink');
  return ((link!.purpose as Row).disclosedFieldIds as string[])
    .map((id) => (on.fields as Row[]).find((f) => f.fieldId === id)!.label)
    .sort();
};

test('the customer is shown only the fields the owner chose', () => {
  const fields = ['Agreed price', 'Currency'];
  const nameless = contractMembers(
    definition,
    JOB,
    { ...choice, fields, number: null },
    1,
  );
  assert.deepEqual(
    disclosed(nameless, definition),
    fields,
    'a field nobody chose is shown',
  );
  assert.equal((nameless[0] as unknown as Row).identityFieldId, null);
  // A number is one of the printed fields, so the list a person confirms is
  // all the customer reads.
  assert.equal(
    why({ fields, number: 'Name' }),
    'Name is not among the fields to print. Add it, or choose another number for the document, or no number.',
  );
  assert.equal(
    why({ number: 'Agreed price' }),
    'Agreed price cannot be the document’s number. Choose a printed field that holds text or a whole number, or no number.',
  );
  assert.equal(
    why({ number: '' }),
    'Choose which printed field is the document’s number, or no number.',
  );
  assert.deepEqual(disclosed(contract, definition), [
    'Agreed price',
    'Currency',
    'Name',
  ]);
});

test('only a contract may go without a number', () => {
  const whole = authored([
    ...type,
    ...contractMembers(definition, JOB, { ...choice, number: null }, 1),
  ]);
  const refusal = (edit: (revision: Row) => void) => {
    const copy = structuredClone(whole);
    edit(
      (copy.documentTemplateRevisions as Row[]).find((r) =>
        String(r.templateId).endsWith('_service_agreement'),
      )!,
    );
    return compileDocumentTemplates(normalizeApplicationPackage(copy) as never)
      .message;
  };
  assert.equal(
    refusal(() => {}),
    undefined,
  );
  assert.equal(
    refusal((r) => {
      r.documentKind = 'invoice';
    }),
    'The issued identity must bind to a selected text or integer field.',
    'an invoice without a number',
  );
});

test('what the customer signs as is chosen, told and read back', () => {
  assert.ok(contractChoice(contract), 'nothing waits for the signature');
  const signer = (members: readonly unknown[]) =>
    ((members[1] as Row).signers as Row[])[0]!.capacityLabel;
  assert.equal(signer(contract), 'Customer', 'signs as words nobody chose');
  const company = { ...choice, signsAs: 'Authorized representative' };
  const other = contractMembers(definition, JOB, company, 1);
  assert.equal(signer(other), 'Authorized representative');
  assert.deepEqual(contractChoice(other), company);
  assert.ok(matchesContract(definition, JOB, other));
  assert.equal(
    why({ signsAs: ' ' }),
    'Say what the customer signs as, in at most 60 characters: such as “Customer” for a private person, or “Authorized representative” for a company.',
  );
  assert.match(
    contractSentences('Field jobs', choice).join('\n'),
    /The customer signs as “Customer”\./u,
    'the author is not told what the customer signs as',
  );
});

/** A record type with amounts whose currency is fixed, and one of its own. */
const fixedType = [
  {
    ...(type[0] as Row),
    fields: [
      ...((type[0] as Row).fields as Row[]),
      {
        label: 'Security deposit',
        type: 'money',
        currency: { kind: 'fixed', code: 'USD' },
      },
    ],
  },
  ...type.slice(1),
];
const fixedChoice = { ...choice, fields: ['Name', 'Security deposit'] };

test('an amount in a fixed currency prints with that currency', () => {
  const on = authored(fixedType);
  const members = contractMembers(on, JOB, fixedChoice, 1);
  assert.ok(contractChoice(members), 'nothing waits for the signature');
  const template = members[0] as unknown as Row;
  assert.deepEqual(
    (template.layout as Row[])
      .filter((b) => b.kind === 'field')
      .map((b) => b.label),
    ['Name', 'Security deposit (USD)'],
    'bare fixed amount',
  );
  assert.equal((template.format as Row).currency, 'USD');
  // Read back with its currency, and still the same bytes.
  assert.deepEqual(contractChoice(members)?.fields, [
    'Name',
    'Security deposit (USD)',
  ]);
  assert.ok(matchesContract(on, JOB, members));
});

test('the approver’s text names all a contract does', () => {
  const members = contractMembers(authored(fixedType), JOB, fixedChoice, 1);
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(structuredClone(base)) as never,
    storage: [],
    to: normalizeApplicationPackage(
      authored([...fixedType, ...members]),
    ) as never,
  });
  for (const words of [
    'for up to 8 hours.',
    'The PDF shows the company name and Name, Security deposit.',
    'Prints “Name” at the top as the document’s number.',
    'Shows “Security deposit (USD)” from',
    choice.consentText,
    'signs, shown as “Customer”, and signs as “Customer”.',
    'Agree on Field jobs will be refused until “Customer signature” is signed by the customer',
    'Field jobs cannot be edited while it is “Agreed”.',
  ])
    assert.ok(text.includes(words), `${words} not in:\n${text}`);
  assert.ok(
    text.includes(RECEIPT_WORDS),
    'the approver is not told what the receipt names',
  );
});

/** What the signed receipt gives the customer besides the chosen fields. */
const RECEIPT_WORDS =
  'After signing, the customer can download a signed receipt. The receipt names your company, the kind of record, the customer as your staff wrote them in the record, and the name typed at signing. It names the record by its title only if that field is one the customer is shown, and by its ID otherwise. If the signature is voided, the customer can read who voided it and why.';

test('a printed field name the PDF cannot show is refused at the draft', () => {
  const on = authored([
    {
      ...(type[0] as Row),
      fields: [
        ...((type[0] as Row).fields as Row[]),
        { label: 'Miejsce us\u0142ugi', type: 'text' },
      ],
    },
    ...type.slice(1),
  ]);
  assert.equal(
    why({ fields: ['Name', 'Miejsce us\u0142ugi'] }, on),
    'The printed document cannot show the character “\u0142” in “Miejsce us\u0142ugi”. Rename it, or leave it out.',
    'an unprintable field name is saved',
  );
  // Only a printed name matters.
  assert.equal(why({}, on), 'drafted');
});

test('a name or text the PDF cannot print, or that makes no name of its own, is refused at the draft', () => {
  assert.equal(
    why({ text: 'Za\u017c\u00f3\u0142\u0107' }),
    'The printed document cannot show the character “\u017c”. Write it another way.',
  );
  assert.match(
    why({ title: '\u0414\u043e\u0433\u043e\u0432\u043e\u0440' }),
    /cannot show the character/u,
  );
  const long = 'Agreement for the work we do at your place';
  assert.equal(
    why(
      { title: `${long} two` },
      authored([
        ...type,
        ...contractMembers(
          definition,
          JOB,
          { ...choice, title: `${long} one` },
          1,
        ),
      ]),
    ),
    `Field jobs already has a document whose name starts like ${long} two; choose a name that differs earlier.`,
  );
});

test('the words a person confirms name the document, the consent, the wait and the typed amounts', () => {
  const words = contractSentences('Field jobs', choice).join('\n');
  assert.match(
    words,
    /leaves your company.* through a link that works from outside, for up to 8 hours/u,
    'the author is not told the document leaves the company',
  );
  assert.match(
    words,
    /It prints: Name, Agreed price, Currency\. Name also stands at the top, as its number\./u,
  );
  assert.match(
    contractSentences('Field jobs', { ...choice, number: null }).join('\n'),
    /It has no number\./u,
  );
  assert.match(words, /printed as Service agreement/u);
  assert.ok(words.includes(choice.consentText));
  assert.match(words, /Agree is refused until Customer signature is signed/u);
  assert.match(words, /not compared with the published prices/u);
  assert.ok(
    words.includes(RECEIPT_WORDS),
    'the author is not told what the receipt names',
  );
  assert.match(
    words,
    /Once Agree is done, the fields of the Field jobs can no longer be edited, unless a later action takes the record back to a stage before it or fills in fields itself\./u,
  );
  assert.ok(!words.includes('only in the first stage'), 'the older limit');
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
  // No silent default for the number or for what the customer signs as.
  assert.match(blank, /<option value="" selected>Choose<\/option>/u);
  assert.match(blank, /<input name="designContractSignsAs"[^>]* value="">/u);
  const none = { ...choice, number: null };
  assert.deepEqual(
    staffContractChoice(
      Object.fromEntries(staffContractControls(none)),
      'Agree',
    ),
    none,
  );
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

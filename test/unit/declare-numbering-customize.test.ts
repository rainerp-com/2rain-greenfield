/**
 * NUMBER-OWN-1 in Customize: what "Number by itself" writes, what it refuses
 * and in which words, what the approver reads, that an app without it keeps
 * its bytes, that an older server refuses a release with it, and that the form
 * and the scripted AI drafter propose the same member.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  canonicalize,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import { calledByNumber } from '../../packages/canonical-model/src/called-by-number.js';
import {
  declaresOwnNumbering,
  OWN_NUMBERING_OPERATION_READER,
} from '../../packages/canonical-model/src/field-numbering.js';
import {
  nameKeys,
  numberingChangeSentences,
  startProblem,
  withNotCounted,
} from '../../packages/customization/src/own-numbering.js';
import * as customization from '../../packages/customization/src/index.js';
import { numberingKind } from '../../packages/customization/src/change-kinds/index.js';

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
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Old number', type: 'text' },
  ],
};
const member = {
  kind: 'declareNumbering',
  entity: EXAMPLE,
  label: 'Example number',
  prefix: 'EX',
  start: '0101',
  earlier: 'inOrder',
  name: 'yes',
};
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

const FIELD = 'northstar.app:field.custom_example_example_number';
const OLD = 'northstar.app:field.custom_example_old_number';
const authoredOf = (chain: unknown[]): Json => {
  const applied = apply(chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const sentence = (chain: unknown[]): string => {
  const refused = apply(chain);
  assert.equal(
    refused.status,
    'refused',
    JSON.stringify(refused).slice(0, 300),
  );
  assert.equal(
    (refused as { code: string }).code,
    'CUSTOMIZE_NUMBERING_INVALID',
  );
  return (refused as { message: string }).message;
};
const fieldOf = (authored: Json, id: string) =>
  (authored.fields as Json[]).find((f) => f.fieldId === id)!;

test('it numbers a new field, counted per company, that no form asks for', () => {
  const authored = authoredOf([recordType, member]);
  assert.deepEqual(fieldOf(authored, FIELD).numbering, {
    kind: 'documentSequence',
    sequenceId: 'northstar.app:sequence.custom_example_example_number',
    prefix: 'EX',
    minimumDigits: 4,
    start: 101,
    scope: 'legalEntity',
    earlier: 'inOrder',
  });
  assert.deepEqual(fieldOf(authored, FIELD).businessKey, { scope: 'company' });
  const form = (authored.surfaces as Json[]).find(
    (s) => s.surfaceId === 'northstar.app:surface.custom_example_form',
  )!;
  assert.doesNotMatch(JSON.stringify(form), /example_number/u);
  // Called by its number: the first name key, the first column of its list.
  assert.deepEqual(nameKeys(authored, EXAMPLE), [
    FIELD,
    'northstar.app:field.custom_example_name',
  ]);
  const { columns } = (authored.surfaces as Json[]).find(
    (s) => s.surfaceId === 'northstar.app:surface.custom_example_list',
  )!.list as { columns: { field: string; role: string }[] };
  assert.deepEqual(
    columns.filter((c) => c.role === 'title').map((c) => c.field),
    [FIELD],
  );
  assert.equal(columns[0]!.field, FIELD);
});

test('no built-in type is called by a number because it is found by one', () => {
  for (const { entityId } of base.entities as { entityId: string }[])
    assert.equal(calledByNumber(base, entityId), undefined, entityId);
  assert.ok(
    (base.queries as Json[]).some((query) =>
      ((query.resolveMatchKeys ?? []) as Json[]).some((key) =>
        String(key.matchKeyId).endsWith('_number'),
      ),
    ),
    'the application has a type found by its number',
  );
  assert.equal(
    calledByNumber(authoredOf([recordType]), EXAMPLE),
    undefined,
    'a type nobody asked this for is called by a number',
  );
  assert.deepEqual(calledByNumber(authoredOf([recordType, member]), EXAMPLE), {
    numberFieldId: FIELD,
    nameFieldId: 'northstar.app:field.custom_example_name',
  });
});

test('a field people typed in keeps its shape, and a shared type has one series', () => {
  const typed = {
    kind: 'declareNumbering',
    entity: EXAMPLE,
    numberField: OLD,
    prefix: 'J',
    start: '1',
  };
  const authored = authoredOf([recordType, typed]);
  const { numbering, ...field } = fieldOf(authored, OLD);
  assert.deepEqual(field, fieldOf(authoredOf([recordType]), OLD));
  assert.equal((numbering as Json).scope, 'legalEntity');
  assert.equal((numbering as Json).earlier, undefined);
  const shared = authoredOf([
    { ...recordType, companyOwnership: 'tenantShared' },
    typed,
  ]);
  assert.equal((fieldOf(shared, OLD).numbering as Json).scope, 'tenant');
});

test('taking it off gives the field back to people and keeps the name; an app without it keeps its bytes', () => {
  const off = authoredOf([
    recordType,
    member,
    { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' },
  ]);
  assert.equal(fieldOf(off, FIELD).numbering, undefined);
  const plain = authoredOf([recordType]);
  assert.doesNotMatch(canonicalize(plain as never), /"scope":"legalEntity"/u);
  assert.equal(declaresOwnNumbering(plain), false);
  // The orders and receipts of the application number as they always did.
  assert.equal(declaresOwnNumbering(base), false);
  assert.ok(
    !postingOperationReaderFloors(
      normalizeApplicationPackage(plain) as never,
    ).includes(OWN_NUMBERING_OPERATION_READER),
  );
  assert.ok(
    postingOperationReaderFloors(
      normalizeApplicationPackage(authoredOf([recordType, member])) as never,
    ).includes(OWN_NUMBERING_OPERATION_READER),
  );
});

test('it refuses in words what it cannot do', () => {
  const one = (more: Json) => sentence([recordType, { ...member, ...more }]);
  assert.match(
    one({ prefix: undefined }),
    /Give the letters the number starts with and the first number/u,
  );
  assert.match(one({ start: '0000' }), /The first number is 1 or higher/u);
  assert.match(one({ numberField: OLD }), /or name a new one, not both/u);
  assert.match(
    one({
      label: undefined,
      numberField: 'northstar.app:field.custom_example_gone',
    }),
    /Choose one of the listed text fields of Example/u,
  );
  assert.match(
    one({ label: 'Old number' }),
    /Example already has a field called “Old number”/u,
  );
  assert.match(
    one({ earlier: 'keep' }),
    /the ones that are there already need one too/u,
  );
  assert.match(
    sentence([
      recordType,
      { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' },
    ]),
    /Example is not numbered by itself/u,
  );
  assert.match(
    sentence([recordType, member, { ...member, name: undefined }]),
    /already numbered by itself from EX-0101/u,
  );
  assert.match(
    sentence([
      recordType,
      member,
      { ...member, label: undefined, numberField: OLD },
    ]),
    /already numbered in “Example number”/u,
  );
  for (const prefix of ['j', '1A', 'V', 'TOOLONGXX'])
    assert.equal(
      customization.parseCustomizationPatch({ ...member, prefix }).status,
      'invalid',
      prefix,
    );
});

test('lines and a field that a button fills are not numbered', () => {
  const lines = {
    kind: 'addLineTable',
    entity: EXAMPLE,
    label: 'Lines',
    fields: [{ label: 'Task', type: 'text', required: true }],
  };
  assert.match(
    sentence([recordType, lines, { ...member, entity: `${EXAMPLE}_lines` }]),
    /are lines of another record/u,
  );
  const button = [
    { ...recordType, label: 'Source' },
    {
      kind: 'addLink',
      entity: EXAMPLE,
      target: 'northstar.app:entity.custom_source',
      label: 'Source',
      required: false,
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make example',
      source: 'northstar.app:entity.custom_source',
      target: {
        kind: 'create',
        entity: EXAMPLE,
        backLink: 'northstar.app:relation.custom_example_source',
        header: [
          {
            from: 'northstar.app:field.custom_source_name',
            to: 'northstar.app:field.custom_example_name',
          },
          {
            from: 'northstar.app:field.custom_source_old_number',
            to: OLD,
          },
        ],
        repeat: 'once',
      },
    },
  ];
  assert.match(
    sentence([
      recordType,
      ...button,
      { ...member, label: undefined, name: undefined, numberField: OLD },
    ]),
    /“Make example” fills “Old number” or asks for it, so the number cannot stand there/u,
  );
});

test('the approver reads which numbers come, what old records get, and what taking it off means', () => {
  const words = (before: unknown[], after: unknown[]) =>
    numberingChangeSentences(authoredOf(before), authoredOf(after)).join('\n');
  const added = words([recordType], [recordType, member]);
  assert.match(added, /the next record gets EX-0101, then EX-0102\./u);
  assert.match(added, /two companies may have the same one/u);
  assert.match(
    added,
    /keep none until somebody who may edit them presses “Give numbers” on their list, for one company at a time\./u,
  );
  assert.match(added, /an older record can get a higher number than a newer/u);
  assert.match(added, /Bring in old Example records with their numbers/u);
  assert.match(added, /“Name” stays on the page, still finds them/u);
  const typed = words(
    [recordType],
    [
      recordType,
      {
        ...member,
        label: undefined,
        name: undefined,
        earlier: 'keep',
        numberField: OLD,
      },
    ],
  );
  assert.match(typed, /stays as it is, also when two records have the same/u);
  assert.match(typed, /have no number stay without one/u);
  const off = words(
    [recordType, member],
    [
      recordType,
      member,
      { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' },
    ],
  );
  assert.match(off, /Every number already given stays in “Example number”/u);
  assert.match(off, /can be given a second time/u);
  // Nothing is said where nothing changes.
  assert.equal(words([recordType, member], [recordType, member]), '');
  assert.equal(words([], [recordType]), '');
});

test('a first number that is taken is refused, with the next free one', () => {
  const numbering = {
    kind: 'documentSequence',
    sequenceId: 'x',
    prefix: 'J',
    minimumDigits: 4,
    start: 101,
    scope: 'legalEntity',
  } as const;
  assert.equal(startProblem('No', numbering, []), null);
  assert.equal(startProblem('No', numbering, [100n, 7n]), null);
  assert.match(
    startProblem('No', numbering, [3n, 150n])!,
    /J-0150 is already in “No”.*cannot start at J-0101\. Start at 0151 or higher/u,
  );
  assert.match(
    startProblem('No', numbering, [12345678901234567890n])!,
    /no number can follow it\. Choose other letters than J/u,
  );
  // Whoever drafts it may know one company and not the other.
  const several = startProblem('No', numbering, [3n, 150n], true)!;
  assert.match(
    several,
    /A number from J-0101 on is already in “No” in one of your companies.*Choose a higher first number or other letters than J\./u,
  );
  assert.doesNotMatch(several, /15[01]/u, 'it tells another company’s number');
  assert.match(
    startProblem('No', { ...numbering, scope: 'tenant' }, [150n], true)!,
    /J-0150 is already/u,
  );
  // Given by an action and written over since: no record shows it any more.
  assert.match(
    startProblem('No', numbering, [3n], false, [150n])!,
    /J-0150 was given in “No” before, and no number is given a second time.*Start at 0151 or higher, or choose other letters\./u,
  );
  assert.match(
    startProblem('No', numbering, [160n], false, [150n])!,
    /J-0160 is already in “No”/u,
  );
  assert.match(
    startProblem('No', numbering, [3n], true, [150n])!,
    /^A number from J-0101 on was given in “No” in one of your companies/u,
  );
});

test('the approver reads what does not count and what only the digits change', () => {
  const typed = {
    kind: 'declareNumbering',
    entity: EXAMPLE,
    numberField: OLD,
    prefix: 'J',
    start: '0101',
  };
  // Written by the service, at the member it belongs to; never by its author.
  const sent = { ...typed, notCounted: 99 };
  assert.deepEqual(withNotCounted(sent, new Map()), typed);
  const set = { kind: 'changeSet', patches: [recordType, sent] };
  assert.deepEqual(withNotCounted(set, new Map([[EXAMPLE, 12]])).patches, [
    recordType,
    { ...typed, notCounted: 12 },
  ]);
  assert.equal(
    withNotCounted(recordType, new Map([[EXAMPLE, 12]])),
    recordType,
  );
  const words = (before: unknown[], after: unknown[]) =>
    numberingChangeSentences(authoredOf(before), authoredOf(after)).join('\n');
  assert.match(
    words([recordType], [recordType, { ...typed, notCounted: 12 }]),
    /12 records have something else in “Old number” than J-, then digits \(for example J0101 or J 0101\)\. They stay as they are and do not count/u,
  );
  assert.doesNotMatch(words([recordType], [recordType, typed]), /not count/u);
  assert.match(
    words([recordType, typed], [recordType, typed, { ...typed, start: '101' }]),
    /written with at least 3 digits from now on, for example J-101 and not J-0101\. The numbers already given stay/u,
  );
  // Numbered alike with another count is not a change.
  assert.match(
    sentence([recordType, typed, { ...typed, notCounted: 3 }]),
    /already numbered by itself from J-0101/u,
  );
});

test('another field is numbered later, and the type is called by that one', () => {
  const off = { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' };
  const again = {
    ...member,
    label: 'New number',
    prefix: 'N',
  };
  const authored = authoredOf([recordType, member, off, again]);
  const next = 'northstar.app:field.custom_example_new_number';
  assert.deepEqual(nameKeys(authored, EXAMPLE), [
    next,
    FIELD,
    'northstar.app:field.custom_example_name',
  ]);
  assert.deepEqual(calledByNumber(authored, EXAMPLE), {
    numberFieldId: next,
    nameFieldId: 'northstar.app:field.custom_example_name',
  });
  // The whole design is read as a release reads it.
  normalizeApplicationPackage(authored);
  assert.match(
    numberingChangeSentences(
      authoredOf([recordType, member, off]),
      authored,
    ).join('\n'),
    /called by their number from now on.*“Name” stays on the page/u,
  );
});

test('a field a move asks for is not numbered', () => {
  const lifecycle = {
    kind: 'declareLifecycle',
    entity: EXAMPLE,
    initial: 'New',
    states: [{ label: 'New' }, { label: 'Accepted', role: 'success' }],
    transitions: [{ label: 'Accept', from: 'New', to: 'Accepted' }],
  };
  const approval = {
    kind: 'requireApproval',
    entity: EXAMPLE,
    action: 'Accept',
    argumentFields: [OLD],
  };
  const typed = {
    kind: 'declareNumbering',
    entity: EXAMPLE,
    numberField: OLD,
    prefix: 'J',
    start: '1',
  };
  assert.match(
    sentence([recordType, lifecycle, approval, typed]),
    /“Accept” fills “Old number” or asks for it, so the number cannot stand there/u,
  );
  // The other way round the move is refused.
  const after = apply([recordType, lifecycle, typed, approval]);
  assert.equal(after.status, 'refused');
  assert.match(
    (after as { message: string }).message,
    /“Old number” is numbered by itself, so “Accept” cannot ask for it\./u,
  );
});

test('an older server refuses the release instead of counting two companies as one', () => {
  // What a runtime without this packet accepts in an assigned field.
  const known = [
    'classification',
    'fieldId',
    'kind',
    'minimumDigits',
    'prefix',
    'sequenceId',
    'start',
  ];
  const written = Object.keys(
    fieldOf(authoredOf([recordType, member]), FIELD).numbering as Json,
  );
  assert.ok(written.some((key) => !known.includes(key)));
});

test('declareNumbering refuses a record type the owner did not build', () => {
  const firstParty = String(
    (base.entities as Json[]).find(
      (e) => !customization.isTenantId(String(e.entityId)),
    )!.entityId,
  );
  const refused = apply([{ ...member, entity: firstParty }]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { code: string }).code,
    'CUSTOMIZE_NUMBERING_INVALID',
  );
});

test('declareNumbering: the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(withExample());
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(numberingKind, targets);
  const index = offers.findIndex(
    (o) => (o as { entityId: string }).entityId === EXAMPLE,
  );
  assert.ok(index >= 0, 'the builder offers the record type');
  const input = customization.changeKindFormInput(
    numberingKind,
    offers[index],
    {
      label: 'Example number',
      prefix: 'EX',
      start: '0101',
      earlier: 'inOrder',
      name: 'yes',
      numberField: '',
      remove: '',
    },
  );
  // SMALL-GAPS-275: no action ticked, so its first save gives the number.
  assert.deepEqual(input, { ...member, onMoves: [] });
  const [built] = customization.changeKindMembers(
    numberingKind,
    input,
    targets,
  );

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareNumbering'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-numbering',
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
    'Add an example number by itself',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

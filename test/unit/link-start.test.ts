/**
 * LINK-START-1: every kind of field a person fills in may start from a linked
 * record, as Customize and the compiler see it. What it does on PostgreSQL is
 * in test/postgres/link-start.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import {
  linkIsMoreThanAName,
  startedLinkProblem,
} from '../../packages/canonical-model/src/link-start.js';
import { CUSTOM_FIELD_TYPES } from '../../packages/canonical-model/src/record-members.js';
import { FieldTypeSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  START_PLACES_OPERATION_READER,
  type CompiledStartingValue,
} from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  chosenByPerson,
  couldNotFollow,
  LEFT_EMPTY,
  nothingInPlaces,
  samePlaceValue,
  saysChosen,
  saysStays,
  staysFilled,
  staysUntold,
} from '../../packages/canonical-model/src/starting-value.js';
import { recordWithoutFields } from '../../packages/runtime/src/item-costs.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  changeKindFormInput,
  startingValueKind,
} from '../../packages/customization/src/change-kinds/index.js';
import {
  startingValueChangeSentences,
  startingValueOffers,
} from '../../packages/customization/src/starting-value-offers.js';
import {
  changeSet,
  CONTRACTS,
  CUSTOMER_FIELD,
  entity,
  EVERY_LOCAL,
  field,
  fromSite,
  JOBS,
  LEAD,
  leadRule,
  link,
  LINK_START_TYPES,
  PEOPLE,
  relation,
  SALESPERSON,
  salesRule,
  SITES,
} from '../helpers/link-start-fixture.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
let typed: Json | undefined;
const apply = (...changes: unknown[]) => {
  if (!typed) {
    const made = customization.applyCustomizationPatches(base, [
      parse(CUSTOMER_FIELD),
      parse(LINK_START_TYPES),
    ]);
    assert.equal(made.status, 'applied', JSON.stringify(made).slice(0, 500));
    typed = (made as unknown as { authored: Json }).authored;
  }
  const from = typed;
  return changes.length
    ? customization.applyCustomizationPatches(from, changes.map(parse))
    : { status: 'applied' as const, authored: from };
};
const authored = (...changes: unknown[]) => {
  const applied = apply(...changes);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 500),
  );
  return (applied as { authored: Json }).authored;
};
const refused = (...changes: unknown[]) => {
  const outcome = apply(...changes);
  assert.equal(outcome.status, 'refused', 'nothing was refused');
  return (outcome as { message: string }).message;
};
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never);
const rulesOf = (source: Json, of: string) => {
  const bound = bindLineTotals(normal(source) as never);
  assert.equal(bound.status, 'bound', JSON.stringify(bound).slice(0, 400));
  const { binding } = bound as unknown as {
    binding: { resolved: ReadonlyMap<string, CompiledStartingValue[]> };
  };
  return binding.resolved.get(entity(of)) ?? [];
};
const offerOf = (source: Json, fieldId: string) =>
  startingValueOffers(source).find((one) => one.fieldId === fieldId);

/** What each kind of change adds: a field a person fills in, a value nobody
 * types, or no field at all. A new kind is in none of them, and fails here
 * until somebody says which. */
const FILLED = [
  'addField',
  'addRecordType',
  'addLineTable',
  'addLink',
  'addDateTimeField',
  'addAddressField',
];
const NEVER: Readonly<Record<string, string>> = {
  addDerivedValue: 'a total or a formula',
  addCalculatedDisplayField: 'a formula',
  declareNumbering: 'an automatic number',
  declareLifecycle: 'a stage',
  extendLifecycle: 'a stage',
  addDocumentField: 'a file, or a signature a person gives',
  addUploadCategory: 'files and photos',
  declareStartingValue: 'the evidence of a value that starts',
  addMeterReading: 'a reading of the day it is taken',
  addTimeEntries: 'clocked time',
  addWorkLog: 'the log of one day',
  declareOpenItem: 'a bill, written from what is billed',
  declareOpenItemApplication: 'a payment, written to the books',
  declareOpenItemCarryIn: 'an opening bill',
  declareDocumentTax: 'a tax amount',
  declareLineStock: 'stock',
  bindRatePlan: 'what is billed for a rate',
  declareDueTerms: 'the day a bill is due',
  declareOpenItemPosting: 'the books',
  declareBookingSlot: 'a booking',
};

test('every kind of field Customize knows starts, or is on the list of never', () => {
  const kinds = JSON.parse(
    readFileSync(resolve('test/helpers/kinds-without-fields.json'), 'utf8'),
  ) as string[];
  const ruled = new Set([...FILLED, ...Object.keys(NEVER), ...kinds]);
  assert.deepEqual(
    customization.CUSTOMIZATION_PATCH_KINDS.filter((kind) => !ruled.has(kind)),
    [],
    'a kind of change nobody has ruled on: does it add a field a person fills in?',
  );
  // Each kind of field, in a design that has all of them on two linked types.
  const design = authored();
  const held = new Set(
    (design.fields as { fieldId: string; fieldType: { kind: string } }[])
      .filter(({ fieldId }) => fieldId.includes(`${CONTRACTS}_`))
      .map(({ fieldType }) => fieldType.kind),
  );
  assert.deepEqual(
    FieldTypeSchema.options
      .map((one) => one.shape.kind.value)
      .filter((kind) => !held.has(kind)),
    // The language has them; Customize cannot add them.
    ['moneyFieldType', 'timeFieldType'],
  );
  assert.equal(EVERY_LOCAL.length, CUSTOM_FIELD_TYPES.length + 2);
  for (const local of EVERY_LOCAL) {
    const rule = fromSite(local);
    const offer = offerOf(design, rule.fieldId);
    assert.ok(
      offer?.sources.some(({ value }) => value === rule.from),
      `${local} is not offered: ${JSON.stringify(offer)}`,
    );
  }
  const all = authored(changeSet([...EVERY_LOCAL.map(fromSite), salesRule]));
  assert.equal(rulesOf(all, CONTRACTS).length, EVERY_LOCAL.length + 1);
});

test('a link starts from a link to the same record type', () => {
  const offer = offerOf(authored(), SALESPERSON)!;
  assert.deepEqual(
    offer.sources.map(({ label }) => label),
    [
      'Salesperson of the Customer',
      'Keyholder of the Site',
      'Salesperson of the Owner of the Site',
    ],
  );
  assert.deepEqual(
    changeKindFormInput(startingValueKind, offer, { from: salesRule.from }),
    salesRule,
  );
  const [rule] = rulesOf(authored(salesRule), CONTRACTS);
  assert.equal(rule!.linkTo, entity(PEOPLE));
  assert.equal(rule!.referenceValueFieldId, undefined);
  assert.deepEqual(
    rule!.places!.map(({ name }) => name),
    ['Salesperson of Customer'],
  );
  assert.match(
    refused({
      ...salesRule,
      from: `${relation(`${CONTRACTS}_site`)} ${relation(`${SITES}_owner`)}`,
    }),
    /does not point to the same record type as Salesperson|does not point to the same record type/u,
  );
});

test('several places in the owner’s order, one of them two links away', () => {
  const design = authored(leadRule);
  const [rule] = rulesOf(design, JOBS);
  assert.deepEqual(
    rule!.places!.map(({ name, through }) => [name, through ?? null]),
    [
      ['Salesperson of Customer', null],
      ['Keyholder of Site', null],
      ['Salesperson of Owner of Site', relation(`${SITES}_owner`)],
    ],
  );
  assert.match(
    refused({ ...leadRule, otherwise: leadRule.from }),
    /is named twice/u,
  );
  const { otherwise: _left, ...without } = leadRule;
  void _left;
  assert.match(refused(without), /Say first what it starts as/u);
});

test('a choice fits when the list has every word of the other one', () => {
  const [rule] = rulesOf(authored(fromSite('terms')), CONTRACTS);
  const option = (of: string, words: string) =>
    `northstar.app:option.${of}_terms_${words}`;
  assert.deepEqual(rule!.places![0]!.options, {
    [option(SITES, 'weekly')]: option(CONTRACTS, 'weekly'),
    [option(SITES, 'monthly')]: option(CONTRACTS, 'monthly'),
  });
  const more = {
    kind: 'addChoice',
    enumField: field(`${SITES}_terms`),
    option: 'Never',
  };
  const wider = customization.applyCustomizationPatches(authored(), [
    parse(more),
    parse(fromSite('terms')),
  ]);
  assert.equal(wider.status, 'refused');
  assert.match(
    (wider as { message: string }).message,
    /Terms does not have the choice “Never” of “Terms of Site”\. Add it to Terms first/u,
  );
});

test('a link that is more than a name is closed, and says why', () => {
  const customer = relation(`${JOBS}_customer`);
  const fromOwner = {
    kind: 'declareStartingValue',
    entity: entity(JOBS),
    fieldId: customer,
    from: `${relation(`${JOBS}_site`)} ${relation(`${SITES}_owner`)}`,
  };
  assert.equal(offerOf(authored(), customer)!.closed, undefined);
  authored(fromOwner);
  // Whose records a role sees.
  const design = structuredClone(authored());
  design.roleReads = [
    {
      schemaVersion: 'v6',
      roleKey: 'x',
      entityId: entity(JOBS),
      ownRelationId: LEAD,
    },
  ];
  const offer = offerOf(design, LEAD)!;
  assert.equal(offer.onlySuggested, 'it decides whose records a role sees');
  assert.match(
    startingValueKind.builder.offerLabel!(offer),
    /^Lead of Jobs: only suggested on the form, because it decides whose/u,
  );
  // The form drafts it as a suggestion, and only so it is taken.
  const drafted = changeKindFormInput(startingValueKind, offer, {
    from: leadRule.from,
  });
  assert.equal(drafted.suggest, 'yes');
  const [rule] = rulesOf(authored(drafted), JOBS);
  assert.equal(rule!.suggest, true);
  const kept = structuredClone(authored(drafted)) as Json;
  kept.dueRules = [{ aboutRelationId: LEAD }];
  assert.equal(
    startedLinkProblem(kept, () => 'Lead'),
    null,
  );
  const text = startingValueChangeSentences(
    normal(authored()) as unknown as Json,
    normal(authored(drafted)) as unknown as Json,
  ).join('\n');
  assert.match(
    text,
    /the form of a new record suggests “Salesperson of Customer”/u,
  );
  assert.match(text, /Nothing is filled in without a person/u);
  assert.match(
    refused({ ...fromSite('terms'), suggest: 'yes' }),
    /only a link is suggested on the form/u,
  );
});

test('each use of a link: only a name, or more than one, and why', () => {
  const relations = [{ relationId: LEAD }, { relationId: 'other' }];
  const why = (definition: Json) =>
    linkIsMoreThanAName({ relations, ...definition }, LEAD);
  const list = (body: Json) => ({ surfaces: [{ list: body }] });
  const move = (kind: string) => ({
    stateMachines: [
      { transitions: [{ conditions: [{ kind, relationId: LEAD }] }] },
    ],
  });
  const OPEN: Readonly<Record<string, Json>> = {
    'a list column': list({ columns: [{ field: LEAD }] }),
    'a saved view, "mine" too': list({
      views: [{ filters: [{ field: LEAD, op: 'mine' }] }],
    }),
    'a report grouped by it': {
      surfaces: [{ report: { body: { links: [{ via: [LEAD] }] } } }],
    },
    'the filter of another picker': {
      surfaces: [
        {
          documentEditor: {
            headerFields: [{ reference: { within: { relationId: LEAD } } }],
          },
        },
      ],
    },
    'a printed paper': { documentTemplateRevisions: [{ rows: [LEAD] }] },
    'a total': { rollups: [{ relationId: LEAD }] },
    'a check that refuses': {
      formulaRules: [{ predicate: { left: { relationIds: [LEAD] } } }],
    },
    'two links agree': move('linksAgree'),
    'a button copies it to a plain link': {
      documentGenerations: [
        { target: { header: [{ from: LEAD, to: 'other' }] } },
      ],
    },
    'another value starts through it': {
      resolvedValues: [{ relationId: LEAD }],
    },
  };
  for (const [use, definition] of Object.entries(OPEN))
    assert.equal(why(definition), null, use);
  const CLOSED: Readonly<Record<string, readonly [Json, RegExp]>> = {
    'own records': [
      { roleReads: [{ ownRelationId: LEAD }] },
      /whose records a role sees/u,
    ],
    'own work': [move('ownWork'), /what a person may see or do/u],
    'who a sign-in is linked to, also by a filter': [
      { staffRoles: [{ eligibility: { relationId: LEAD } }] },
      /what a person may see or do/u,
    ],
    'an approval': [
      { operations: [{ approval: { byRelationId: LEAD } }] },
      /who approves/u,
    ],
    'who signs': [
      { customerLinks: [{ contactRelationId: LEAD }] },
      /who is sent something/u,
    ],
    'who is mailed': [
      { documentEmails: [{ customerRelationId: LEAD }] },
      /who is sent something/u,
    ],
    'a booking': [
      { operations: [{ booking: { of: LEAD } }] },
      /bookings are made/u,
    ],
    stock: [{ operations: [{ lineStock: { from: LEAD } }] }, /stock/u],
    'the billed customer': [
      { openItems: [{ counterpartyRelationId: LEAD }] },
      /bills or the books/u,
    ],
    'a shop that marks the books': [
      { ledgerDimensions: [{ goodsLinks: [LEAD] }] },
      /bills or the books/u,
    ],
    'an ordered cost': [
      { orderedCosts: [{ relationId: LEAD }] },
      /costs, limits/u,
    ],
    'a follower': [
      { recordFollowers: [{ above: { relationId: LEAD } }] },
      /costs, limits or what is due/u,
    ],
    'a due rule': [{ dueRules: [{ aboutRelationId: LEAD }] }, /what is due/u],
    'a stored formula': [
      { derivedDecimals: [{ expression: { relationId: LEAD } }] },
      /a calculation reads through it/u,
    ],
    'an hour rate of a bill button': [
      {
        documentGenerations: [
          { target: { lines: { rate: { relationId: LEAD } } } },
        ],
      },
      /prices and bills are made by it/u,
    ],
    'a button copies it to the billed customer': [
      {
        documentGenerations: [
          { target: { header: [{ from: LEAD, to: 'other' }] } },
        ],
        openItems: [{ counterpartyRelationId: 'other' }],
      },
      /copies it into a link of which this holds: bills or the books/u,
    ],
    'a credit limit': [move('creditLimit'), /another part|costs, limits/u],
    'something new': [
      { somethingNew: [{ by: LEAD }] },
      /another part of the application works by it/u,
    ],
  };
  for (const [use, [definition, words]] of Object.entries(CLOSED))
    assert.match(why(definition) ?? 'open', words, use);
});

test('a use added after the rule is refused, and both ways out are named', () => {
  const design = structuredClone(authored(leadRule));
  design.customerLinks = [{ contactRelationId: LEAD }];
  const said = startedLinkProblem(design, () => 'Lead')!;
  assert.match(said, /“Lead” cannot be filled in by itself/u);
  assert.match(said, /because it decides who is sent something/u);
  assert.match(said, /Take that rule off .* or let it only suggest a value/u);
  assert.match(said, /or leave this change out/u);
  // The compiler says the same of a design that holds both.
  delete design.customerLinks;
  const both = normal(design) as unknown as Json;
  const bound = bindLineTotals({
    ...both,
    dueRules: [{ aboutRelationId: LEAD }],
  } as never);
  assert.equal(bound.status, 'refused');
  assert.match(JSON.stringify(bound), /what is due are worked out by it/u);
});

test('a use of a field added after the rule names the ways out too', () => {
  const NOTE = fromSite('access_note');
  const both = normal(authored(NOTE)) as unknown as Json;
  const bound = bindLineTotals({
    ...both,
    meterReadings: [{ readsFieldId: NOTE.fieldId }],
  } as never);
  assert.equal(bound.status, 'refused');
  assert.match(
    JSON.stringify(bound),
    /Access note, which starts as Access note of Site, .*Take that rule off .*or leave this change out/u,
  );
});

test('a line starts from the record it stands on, and from one link further', () => {
  const LINES = `${CONTRACTS}_lines`;
  const lines = {
    kind: 'addLineTable',
    entity: entity(CONTRACTS),
    label: 'Units',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Discount', type: 'decimal', scale: 2 },
    ],
  };
  const parent = relation(`${LINES}_parent`);
  const design = authored(lines);
  const what = offerOf(design, field(`${LINES}_what`))!;
  assert.ok(
    what.sources.some(
      ({ value }) => value === `${parent} ${field(`${CONTRACTS}_access_note`)}`,
    ),
    JSON.stringify(what),
  );
  const discount = {
    kind: 'declareStartingValue',
    entity: entity(LINES),
    fieldId: field(`${LINES}_discount`),
    from: `${parent} ${field(`${CONTRACTS}_discount`)}`,
  };
  const far = {
    ...discount,
    fieldId: field(`${LINES}_what`),
    from: `${parent} ${relation(`${CONTRACTS}_site`)} ${field(`${SITES}_access_note`)}`,
  };
  assert.equal(
    rulesOf(authored(lines, discount), LINES)[0]!.places,
    undefined,
    'an amount from the record of the line needs no new reader',
  );
  assert.equal(rulesOf(authored(lines, far), LINES).length, 1);
});

test('a circle of links, a unique text and a picked record are refused in words', () => {
  const site = {
    kind: 'declareStartingValue',
    entity: entity(JOBS),
    fieldId: relation(`${JOBS}_site`),
    from: `${relation(`${JOBS}_customer`)} ${relation('custom_party_main_site')}`,
  };
  const customer = {
    ...site,
    fieldId: relation(`${JOBS}_customer`),
    from: `${relation(`${JOBS}_site`)} ${relation(`${SITES}_owner`)}`,
  };
  const shop = changeSet([
    { ...type('Shops'), companyOwnership: 'tenantShared' },
    link('custom_shops', 'party', 'Runs for'),
    link('party', 'custom_shops', 'Main site'),
    link(JOBS, 'custom_shops', 'Shop'),
  ]);
  const shopRule = {
    ...site,
    fieldId: relation(`${JOBS}_shop`),
  };
  authored(shop, shopRule);
  assert.match(
    refused(shop, shopRule, {
      ...customer,
      from: `${relation(`${JOBS}_shop`)} ${relation('custom_shops_runs_for')}`,
    }),
    /round in a circle/u,
  );
  const unique = {
    kind: 'addField',
    entity: entity(CONTRACTS),
    field: { label: 'Reference', type: 'text', unique: 'company' },
  };
  assert.match(
    refused(unique, {
      ...fromSite('access_note'),
      fieldId: field(`${CONTRACTS}_reference`),
    }),
    /must be different on every record/u,
  );
});
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  fields: [{ label: 'Name', type: 'text', required: true }],
});

test('the rule asks for its own reader; one that existed keeps its own', () => {
  const reader = (...changes: unknown[]) =>
    Math.max(0, ...postingOperationReaderFloors(normal(authored(...changes))));
  assert.ok(reader(salesRule) >= START_PLACES_OPERATION_READER);
  assert.ok(reader(fromSite('access_note')) >= START_PLACES_OPERATION_READER);
  assert.ok(reader(fromSite('day_price')) < START_PLACES_OPERATION_READER);
  assert.equal(
    rulesOf(authored(fromSite('day_price')), CONTRACTS)[0]!.places,
    undefined,
  );
});

test('a currency is looked up once, when the record is made', () => {
  const [rule] = rulesOf(authored(fromSite('paid_in')), CONTRACTS);
  assert.equal(rule!.once, true);
});

test('the approver reads the places, what stays and what a link may not become', () => {
  const text = startingValueChangeSentences(
    normal(authored()) as unknown as Json,
    normal(authored(leadRule)) as unknown as Json,
  ).join('\n');
  assert.match(
    text,
    /“Lead” on Jobs starts as “Salesperson of Customer”; where there is none, “Keyholder of Site”; where there is none, “Salesperson of Owner of Site”\. It is filled in/u,
  );
  // Only an amount is filled in on a record that was saved before.
  assert.match(
    text,
    /when a record is made with it empty\. A record saved before this change gets nothing\./u,
  );
  assert.match(text, /what they chose stays/u);
  assert.match(text, /the page says so without naming the record/u);
  assert.match(text, /it cannot be made to decide what somebody sees/u);
});

test('what the evidence says decides who chose it, and names no record', () => {
  const names = ['Salesperson of Customer'];
  const chosen = chosenByPerson(names[0]!, names);
  assert.equal(chosen, 'Chosen by a person, not “Salesperson of Customer”');
  for (const said of [chosen, chosenByPerson(null, []), LEFT_EMPTY])
    assert.ok(saysChosen(said), said);
  for (const said of [names[0], 'Nothing in “Salesperson of Customer”', null])
    assert.ok(!saysChosen(said), String(said));
  assert.equal(
    nothingInPlaces([{ name: names[0]!, why: 'unseen' }], names),
    'Not filled in: “Salesperson of Customer” is not shown to you',
  );
  assert.equal(
    nothingInPlaces([{ name: 'A' }, { name: 'B' }], []),
    'Nothing in “A” or “B”',
  );
  assert.ok(
    nothingInPlaces(
      [{ name: 'x'.repeat(170) }, { name: 'y'.repeat(170) }],
      ['x'.repeat(170), 'y'.repeat(170)],
    ).length <= 240,
  );
  assert.ok(
    samePlaceValue(
      { revision: '1', a: { b: 1, c: 2 } },
      { a: { c: 2, b: 1 }, revision: '2' },
    ),
  );
  assert.ok(!samePlaceValue({ a: 1 }, { a: 2 }));
  assert.ok(!samePlaceValue({ a: 1 }, null));
});

test('the assistant makes the same rule from one sentence, a suggestion included', async () => {
  const draft = async (design: Json, sentence: string, wanted: Json) => {
    const targets = customization.customizationTargets(normal(design) as never);
    const offers = customization.changeKindOffers(startingValueKind, targets);
    const offer = offers.find(
      (one) => (one as { fieldId: string }).fieldId === wanted.fieldId,
    );
    assert.ok(offer, 'the form offers it');
    const {
      kind: _kind,
      entity: _entity,
      fieldId: _field,
      ...typedIn
    } = wanted;
    void [_kind, _entity, _field];
    const input = customization.changeKindFormInput(
      startingValueKind,
      offer,
      typedIn as Record<string, string>,
    );
    assert.deepEqual(input, wanted);
    const [built] = customization.changeKindMembers(
      startingValueKind,
      input,
      targets,
    );
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareStartingValue'] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let turn = 0;
    const model: customization.DraftingModel = {
      modelId: 'link-start',
      next() {
        const answer = answers[turn];
        turn += 1;
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
        });
      },
    };
    const result = await customization.draftPatchFromRequest(
      model,
      sentence,
      targets,
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in result && result.status === 'parsed',
      JSON.stringify(result).slice(0, 400),
    );
    assert.deepEqual(result.patch, built);
  };
  await draft(
    authored(),
    'A contract gets the salesperson of its customer',
    salesRule,
  );
  await draft(
    authored(),
    'The lead of a job is the salesperson of its customer, otherwise the keyholder of the site, otherwise the salesperson of the owner of the site',
    leadRule,
  );
  await draft(
    authored(),
    'Suggest the salesperson of the customer as the lead of a job, but let a person save it',
    { ...leadRule, suggest: 'yes' },
  );
});

test('two further links to one record type keep their own names', () => {
  const more = changeSet(
    ['First help', 'Second help'].map((label) =>
      link(CONTRACTS, PEOPLE, label),
    ),
  );
  const labels = startingValueOffers(authored(more))
    .map(({ label }) => label)
    .filter((label) => /help of Contracts/u.test(label));
  assert.deepEqual(labels, [
    'First help of Contracts',
    'Second help of Contracts',
  ]);
});

test('a value that could not follow, or has to be filled in, says that it stays', () => {
  const [refused, required] = [
    couldNotFollow('Gate of Site', []),
    staysFilled('Nothing in “Salesperson of Customer”', []),
  ];
  assert.equal(
    refused,
    'Stays as it was: “Gate of Site” could not be filled in here',
  );
  assert.equal(
    required,
    'Stays as it was: it must be filled in. Nothing in “Salesperson of Customer”',
  );
  // An amount is named, and left out for who may not see it.
  const amount = staysFilled(
    'Nothing in “Day price of Site”',
    [],
    { decimal: { precision: 12, scale: 2 } },
    '85',
  );
  assert.equal(
    amount,
    'Stays at 85.00: it must be filled in. Nothing in “Day price of Site”',
  );
  const FIELD = 'northstar.app:field.custom_contracts_day_price_comes_from';
  assert.equal(
    staysUntold(FIELD, amount),
    'Stays as it was: it must be filled in. Nothing in “Day price of Site”',
  );
  for (const [id, words] of [
    [FIELD, 'Day price of Site'],
    [FIELD, 85],
    ['northstar.app:field.custom_contracts_note', amount],
  ])
    assert.equal(staysUntold(id as string, words), null);
  // Nobody chose it, so with the next link it follows again.
  for (const one of [refused, required, amount])
    assert.deepEqual([saysStays(one), saysChosen(one)], [true, false]);
  assert.ok(couldNotFollow('x'.repeat(300), ['x'.repeat(300)]).length <= 240);
});

test('who may not see the amount reads that it stays and why, and nothing else', () => {
  const [price, words] = ['day_price', 'day_price_comes_from'].map(
    (local) => `northstar.app:field.custom_contracts_${local}`,
  );
  const record = (said: string) =>
    recordWithoutFields(
      { values: { [price!]: '85.00', [words!]: said } } as never,
      new Set([price!, words!]),
    );
  const stays = record(
    'Stays at 85.00: it must be filled in. Nothing in “Day price of Site”',
  );
  assert.doesNotMatch(JSON.stringify(stays), /85/u);
  assert.deepEqual(stays.values, {
    [words!]:
      'Stays as it was: it must be filled in. Nothing in “Day price of Site”',
  });
  assert.deepEqual(stays.withheldFieldIds, [price]);
  // Where it came from is hidden with the amount, as before.
  const from = record('Cost of Item 20.00 plus 60 %');
  assert.deepEqual(from.values, {});
  assert.deepEqual(from.withheldFieldIds, [price, words]);
});

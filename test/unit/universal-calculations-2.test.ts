/**
 * UNIVERSAL-CALCULATIONS-2: the one derived-value language reaches beyond
 * the record and its header. (a) a formula reads a number of the record a
 * link of its record points to: `[Client].[Discount percent]`, typed in the
 * Customize formula editor, placed through `addDerivedValue`, drafted by the
 * AI through the same member. Silent-harm claims carry expected-red
 * controls (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  compileOpenItems,
  NOTE,
  NOTE_LINES,
  NOTE_LINES_PARENT,
  NS,
  openItemAuthored,
  RECEIPT,
} from '../helpers/open-item-fixture.js';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  declaresLinkReads,
  declaresStoredTotalReads,
  LINK_READ_OPERATION_READER,
} from '../../packages/canonical-model/src/header-reads.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  derivedOperandsChanged,
  evaluateDerivedChain,
  pathOperandKey,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  classifyLinkDependents,
  linkSetMayBeEmitted,
} from '../../packages/canonical-model/src/link-set-dependents.js';
import {
  isPostedState,
  postedAmountRules,
} from '../../packages/canonical-model/src/posted-amounts.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  formulaSampleKey,
  previewFormula,
  type FormulaField,
  formulaText,
  parseFormula,
  renderReleaseDiff,
  type DerivedValueTerm,
  type FormulaAggregate,
} from '../../packages/customization/src/index.js';
import {
  formulaFields,
  NEW_VALUE,
} from '../../apps/web/src/customize-formula.js';
import { formulaSubmission } from '../../apps/web/src/customize-screen.js';
import type { Authored } from '../helpers/line-totals-fixture.js';
import {
  CURRENCY_CREATE_ONLY,
  FORMULAS,
  HEADER_LIFECYCLE,
  l,
  PARENT,
  applyCalculations,
} from '../helpers/universal-calculations-fixture.js';
import {
  applyLinked,
  c,
  CLIENT,
  CLIENT_LINK,
  CONTRACT,
  h,
  HEADER_PICKER_2,
  linkedAuthored,
  linkedPatched,
  linkFormulaMember,
  j,
  JOB_LINES,
  JOB_PARENT,
  jl,
  multiLinkAuthored,
  storedTotalAuthored,
  ORIGINAL,
  PARENT_CLIENT,
  SHIP_TO,
} from '../helpers/universal-calculations-2-fixture.js';

type Json = Record<string, unknown>;
const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const authored = linkedAuthored();
const bound = (() => {
  const result = bind(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
})();

// -------------------------------------------------- (a) linked record reads

test('(a) the editor reads [Link].[Field] into a path through the link and prints it back', () => {
  const parsed = parseFormula(
    'round([Revenue] * [Client].[Rebate rate], 2, half_even)',
    HEADER_PICKER_2,
  );
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  const term = (parsed as { term: DerivedValueTerm }).term;
  assert.deepEqual((term as { operand: { right: unknown } }).operand.right, {
    kind: 'path',
    relationIds: [CLIENT_LINK],
    fieldId: c('rebate_rate'),
  });
  assert.equal(
    formulaText(term, HEADER_PICKER_2),
    'round([Revenue] * [Client].[Rebate rate], 2, half_even)',
  );
  const unknownLink = parseFormula('[Supplier].[Rebate rate]', HEADER_PICKER_2);
  assert.equal(unknownLink.status, 'refused');
  assert.match(
    (unknownLink as { message: string }).message,
    /There is no link named “Supplier”\. You can read through \[Client\]\./u,
  );
  const unknownField = parseFormula('[Client].[Credit]', HEADER_PICKER_2);
  assert.match(
    (unknownField as { message: string }).message,
    /The record \[Client\] points to has no number or date named “Credit”/u,
  );
});

test('(a) a formula reading a linked record takes rung 135 and binds; the chain evaluates', () => {
  assert.equal(declaresLinkReads(authored), true);
  assert.ok(
    postingOperationReaderFloors(authored).includes(LINK_READ_OPERATION_READER),
  );
  assert.ok(LINK_READ_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const values = evaluateDerivedChain([...bound.derived.get(CONTRACT)!], {
    [h('revenue')]: '1000.5',
    [pathOperandKey(CLIENT_LINK, c('discount_percent'))]: '10',
    [pathOperandKey(CLIENT_LINK, c('rebate_rate'))]: '0.0125',
  }).values;
  assert.equal(values[h('linked_discount')], '10');
  assert.equal(values[h('client_rebate')], '12.51');
});

test('(a) the link a formula reads gets no set-later operation: the read cannot go stale by relinking', () => {
  const classification = classifyLinkDependents(
    normalizeApplicationPackage(authored),
    CLIENT_LINK,
  );
  assert.equal(
    linkSetMayBeEmitted(classification),
    false,
    'a link a formula reads could be changed after create',
  );
});

test('(a) a path through a link to a field of another record type is refused by name', () => {
  const members = [
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    linkFormulaMember([
      CONTRACT,
      'Linked discount',
      '[Client].[Discount percent]',
    ]),
  ];
  const applied = applyLinked(members);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  // A path through a link to a field of another record type is refused.
  const wrong = applyLinked([
    CURRENCY_CREATE_ONLY,
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: CONTRACT,
      value: {
        kind: 'derived',
        fieldId: h('linked_discount'),
        expression: {
          kind: 'path',
          relationIds: [CLIENT_LINK],
          fieldId: h('hours'),
        },
      },
    },
  ]);
  const refused =
    wrong.status === 'applied'
      ? bind((wrong as { authored: Authored }).authored)
      : wrong;
  assert.equal(refused.status, 'refused', JSON.stringify(refused));
  assert.match(
    (refused as { message: string }).message,
    /Hours is not a field of the record this link points to\./u,
  );
});

test('(a) Customize offers the linked numbers to the editor and the AI drafter, and the review names the link', () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(linkedPatched()) as never,
  );
  const contract = targets.validationTargets!.find(
    (target) => target.entityId === CONTRACT,
  )!;
  assert.deepEqual(
    contract.linkFields?.map(({ link, label }) => `${link}.${label}`),
    ['Client.Discount percent', 'Client.Rebate rate'],
  );
  const picker = formulaFields(contract).picker;
  assert.ok(
    picker.some(
      (entry) => entry.link === 'Client' && entry.label === 'Discount percent',
    ),
  );
  const before = applyLinked([HEADER_LIFECYCLE, CURRENCY_CREATE_ONLY]);
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: (before as { authored: Json }).authored as never,
    storage: [],
    to: authored as never,
  }).text;
  assert.match(
    text,
    /the “Discount percent” of the linked Client \(read when this record is saved\)/u,
  );
});

// ------------------------------------------- (b) totals inside a formula

const contractTarget = () =>
  customizationTargets(
    normalizeApplicationPackage(linkedPatched()) as never,
  ).validationTargets!.find((target) => target.entityId === CONTRACT)!;
const clientTarget = () =>
  customizationTargets(
    normalizeApplicationPackage(linkedPatched()) as never,
  ).validationTargets!.find((target) => target.entityId === CLIENT)!;

/** Draft a formula through the editor's own submission, then apply it. */
const draftFormula = (
  target: ReturnType<typeof contractTarget>,
  fields: Record<string, string>,
) => {
  const result = formulaSubmission(target, { step: 'draft', ...fields });
  assert.equal(result.status, 'draft', JSON.stringify(result).slice(0, 600));
  return (result as { member: unknown }).member;
};

test('(b) the editor totals a collection inside a formula: one changeSet of a total and a derived total, sampled by the total', () => {
  const target = contractTarget();
  assert.ok(
    target.collections?.some(
      (entry) => entry.collection === 'Lines' && entry.label === 'Rental net',
    ),
  );
  const formula =
    'round(sum([Lines].[Rental net]) * (1 - [Commission rate]), 2, half_even)';
  const check = formulaSubmission(target, {
    step: 'check',
    fieldId: NEW_VALUE,
    newLabel: 'Net of commission',
    newScale: '2',
    formula,
    'sample:total:Sum of Rental net (Lines)': '300.05',
    [`sample:${h('commission_rate')}`]: '0.1',
  });
  assert.equal(check.status, 'form');
  // 300.05 x 0.9 = 270.045 -> half even 270.04
  assert.match(
    (check as { html: string }).html,
    /data-formula-sample="270\.04"/u,
  );
  const member = draftFormula(target, {
    fieldId: NEW_VALUE,
    newLabel: 'Net of commission',
    newScale: '2',
    formula,
  }) as { kind: string; patches: { value: Json }[] };
  assert.equal(member.kind, 'changeSet');
  assert.deepEqual(
    member.patches[0]!.value,
    {
      kind: 'total',
      label: 'Sum of Rental net (Lines)',
      relationId: PARENT,
      operator: 'sum',
      aggregandFieldId: l('rental_net'),
    },
    'the formula totals another column than the one named',
  );
  assert.equal(member.patches[1]!.value.kind, 'derivedTotal');
  const applied = applyLinked([
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    ...FORMULAS.map(linkFormulaMember),
    member,
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const result = bind((applied as { authored: Authored }).authored);
  assert.equal(result.status, 'bound', JSON.stringify(result));
  // Orchestrator ruling 3 (this assertion used to be the refusal): a
  // stored field can hold a formula over a total of the lines: the total
  // and a stored derived value of that field, in one changeSet.
  const stored = formulaSubmission(target, {
    step: 'draft',
    fieldId: h('hours'),
    formula: 'sum([Lines].[Rental net])',
  });
  assert.equal(stored.status, 'draft', JSON.stringify(stored));
  const storedPatches = (stored as { member: { patches: { value: Json }[] } })
    .member.patches;
  assert.deepEqual(
    storedPatches.map((patch) => patch.value.kind),
    ['total', 'derived'],
  );
  assert.equal(storedPatches[1]!.value.fieldId, h('hours'));
});

test('(b) a total over the records linking to this one: count and sum on the client', () => {
  const target = clientTarget();
  const member = draftFormula(target, {
    fieldId: NEW_VALUE,
    newLabel: 'Hours per contract',
    newScale: '2',
    formula:
      'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
  }) as { kind: string; patches: { value: Json }[] };
  assert.deepEqual(
    member.patches.map(
      ({ value }) => `${String(value.kind)}:${String(value.label)}`,
    ),
    [
      'total:Count of Rental contract',
      'total:Sum of Regular hours (Rental contract)',
      'derivedTotal:Hours per contract',
    ],
  );
  const applied = applyLinked([
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    ...FORMULAS.map(linkFormulaMember),
    member,
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const result = bind((applied as { authored: Authored }).authored);
  assert.equal(result.status, 'bound', JSON.stringify(result));
  const text = formulaText(
    (member.patches[2]!.value as { expression: DerivedValueTerm }).expression,
    [],
    (
      parseFormula(
        'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
        formulaFields(target).picker,
      ) as unknown as { aggregates: FormulaAggregate[] }
    ).aggregates,
  );
  assert.equal(
    text,
    'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
  );
});

// ----------------------------- (d) posted amounts are a platform rule

test('(d) the platform reads each posted or issued document, and its lines, from the compiled operation catalog', () => {
  // S2 (review): built from catalogs the compiler really emits, so a shape
  // drift between the compiled bindings and the rule reds here.
  const items = compiledCatalog(openItemAuthored({ posting: true }));
  const note = postedAmountRules(items, NOTE).filter(
    (rule) => rule.relationId === null,
  );
  assert.equal(note.length, 1, 'an issued open item has no rule');
  assert.equal(
    isPostedState(note[0]!, `${NS}:state.custom_fee_note_open`),
    true,
    'an issued open item would be recalculated',
  );
  for (const later of ['partially_settled', 'settled', 'void'])
    assert.equal(
      isPostedState(note[0]!, `${NS}:state.custom_fee_note_${later}`),
      true,
      `a ${later} open item would be recalculated`,
    );
  assert.equal(
    isPostedState(note[0]!, `${NS}:state.custom_fee_note_draft`),
    false,
  );
  assert.equal(isPostedState(note[0]!, null), false);
  // Its lines follow it through their parent link.
  assert.deepEqual(
    postedAmountRules(items, NOTE_LINES).filter(
      (rule) => rule.relationId === NOTE_LINES_PARENT,
    ),
    [
      {
        relationId: NOTE_LINES_PARENT,
        stateFieldId: `${NS}:derived_state_field.machine.custom_fee_note`,
        draft: `${NS}:state.custom_fee_note_draft`,
      },
    ],
  );
  // The source of an application (a receipt, read only through apply's
  // \`source\`) is covered too.
  assert.ok(
    postedAmountRules(items, RECEIPT).some((rule) => rule.relationId === null),
    'an issued receipt has no rule',
  );
  // A document posting: the first-party posting document, posted in its
  // terminal state; its lines follow it.
  const documents = firstPartyCatalog();
  const posting = documents.find(
    (op) => (op as Json).documentPosting !== undefined,
  ) as { documentPosting: Json } | undefined;
  assert.ok(posting, 'the first-party release has no document posting');
  const block = posting.documentPosting as {
    header: { entity: string };
    lines: { relation: string };
    state: { field: string; from: string; to: string };
  };
  const [header] = postedAmountRules(documents, block.header.entity).filter(
    (rule) => rule.relationId === null,
  );
  assert.ok(header, 'a posted document has no rule');
  assert.equal(isPostedState(header, block.state.to), true);
  assert.equal(isPostedState(header, block.state.from), false);
  assert.ok(
    postedAmountRules(documents, 'x:entity.any_line').some(
      (rule) => rule.relationId === block.lines.relation,
    ),
  );
  assert.deepEqual(
    postedAmountRules(items, 'x:entity.unrelated').filter(
      (rule) => rule.relationId === null,
    ),
    [],
  );
  // A binding in a shape the compiler does not emit is refused, never
  // silently skipped.
  assert.throws(() =>
    postedAmountRules(
      [{ openItem: { entityId: NOTE, states: { draft: 'x' } } }],
      NOTE,
    ),
  );
});

function compiledCatalog(fixture: ReturnType<typeof openItemAuthored>) {
  const compiled = compileOpenItems(fixture.authored, fixture.bindings);
  assert.ok(compiled.status === 'compiled');
  return parsePinnedOperationCatalog(
    projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog),
  ) as readonly unknown[];
}

function firstPartyCatalog() {
  const { application } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  return parsePinnedOperationCatalog(
    projectionPayload(
      application.compiled as never,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
  ) as readonly unknown[];
}

// ------------------------------------ S1 (review): a read is keyed by link

const multi = (() => {
  const result = bind(multiLinkAuthored());
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
})();
const chainOf = (entity: string, values: Record<string, unknown>) =>
  evaluateDerivedChain([...multi.derived.get(entity)!], values).values;

test('S1: two links to one record type each read their own record (Client and Ship to)', () => {
  const values = chainOf(CONTRACT, {
    [h('revenue')]: '100',
    [pathOperandKey(CLIENT_LINK, c('discount_percent'))]: '10',
    [pathOperandKey(SHIP_TO, c('discount_percent'))]: '25',
    [pathOperandKey(CLIENT_LINK, c('rebate_rate'))]: '0.01',
  });
  assert.equal(
    values[h('linked_discount')],
    '10',
    "a formula read another link's record",
  );
  assert.equal(
    values[h('ship_discount')],
    '25',
    "a formula read another link's record",
  );
});

test("S1: a line's link to its header's own type reads that record, not its header", () => {
  const values = chainOf(JOB_LINES, {
    [jl('hours')]: '2',
    [pathOperandKey(JOB_PARENT, j('rate'))]: '40',
    [pathOperandKey(ORIGINAL, j('rate'))]: '55',
  });
  assert.equal(
    values[jl('header_rate')],
    '40',
    "a formula read another link's record",
  );
  assert.equal(
    values[jl('original_rate')],
    '55',
    "a formula read another link's record",
  );
});

test("S1: a record's link to its own type reads the linked record, never the record's own field", () => {
  const values = chainOf(CLIENT, {
    [c('discount_percent')]: '10',
    [pathOperandKey(PARENT_CLIENT, c('discount_percent'))]: '30',
  });
  assert.equal(
    values[c('parent_discount')],
    '30',
    'a self-link read the record’s own field',
  );
  assert.equal(
    values[c('own_share')],
    '0.1',
    'a self-link read overwrote the record’s own field',
  );
  // Editing the record's own field is not a change of the linked read, and
  // a linked read's change is not a change of the record's own field.
  const [parent, own] = [c('parent_discount'), c('own_share')].map((fieldId) =>
    multi.derived.get(CLIENT)!.find((entry) => entry.fieldId === fieldId)!,
  );
  assert.equal(
    derivedOperandsChanged(parent!, new Set([c('discount_percent')])),
    false,
    'an own-field edit marked the linked read changed',
  );
  assert.equal(
    derivedOperandsChanged(
      own!,
      new Set([pathOperandKey(PARENT_CLIENT, c('discount_percent'))]),
    ),
    false,
    'an own-field edit marked the linked read changed',
  );
  assert.equal(
    derivedOperandsChanged(
      parent!,
      new Set([pathOperandKey(PARENT_CLIENT, c('discount_percent'))]),
    ),
    true,
  );
});

test('S1: the editor samples two links to one record type in two boxes, each read by its own term', () => {
  const picker: readonly FormulaField[] = [
    ...HEADER_PICKER_2,
    {
      label: 'Discount percent',
      fieldId: c('discount_percent'),
      relationId: SHIP_TO,
      link: 'Ship to',
    },
  ];
  const parsed = parseFormula(
    '[Ship to].[Discount percent] - [Client].[Discount percent]',
    picker,
  );
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  const keys = picker
    .filter((entry) => entry.link !== undefined)
    .map(formulaSampleKey);
  assert.equal(new Set(keys).size, keys.length, 'two links share a sample');
  const samples = Object.fromEntries(
    picker
      .filter((entry) => entry.link !== undefined)
      .map((entry) => [
        formulaSampleKey(entry),
        entry.relationId === SHIP_TO ? '25' : '10',
      ]),
  );
  assert.deepEqual(
    previewFormula(parsed.term, { precision: 18, scale: 2 }, samples),
    { status: 'value', value: '15' },
    'the preview read one link for both',
  );
});

test('L3: a formula never reads a link that already has a set-later operation (either order)', () => {
  const withSet = linkedAuthored();
  const update = (withSet.operations as Json[]).find(
    (operation) =>
      operation.operationId ===
      `${CONTRACT.replace(':entity.', ':operation.')}_update`,
  ) as Json & { effect: Json };
  assert.ok(update, 'the contract update operation');
  const rest: Json = { ...update };
  delete rest.precondition;
  (withSet.operations as Json[]).push({
    ...rest,
    operationId: `${CONTRACT.replace(':entity.', ':operation.')}_set_client`,
    label: 'Change client',
    confirmation: 'humanRequired',
    effect: {
      entity: update.effect.entity,
      kind: 'setRelationEffect',
      relationId: CLIENT_LINK,
      schemaVersion: update.effect.schemaVersion,
    },
  });
  const result = bind(withSet);
  assert.equal(
    result.status,
    'refused',
    'a formula read a link that can be changed after create',
  );
  assert.match(
    (result as { message: string }).message,
    /read through a link that can be changed after the record is created/u,
  );
});

test('L4: a total named like a value the record already has is refused by name, never reused silently', () => {
  const picker: readonly FormulaField[] = [
    ...HEADER_PICKER_2,
    {
      label: 'Rental net',
      fieldId: l('rental_net'),
      relationId: PARENT,
      collection: 'Lines',
    },
    // An owner's own (perhaps filtered) total of that name.
    { label: 'Sum of Rental net (Lines)', fieldId: h('x_total'), total: true },
  ];
  const parsed = parseFormula('sum([Lines].[Rental net]) * 2', picker);
  assert.equal(
    parsed.status,
    'refused',
    'a formula reused a total of the same name without checking it',
  );
  assert.match(
    (parsed as { message: string }).message,
    /already has a value named “Sum of Rental net \(Lines\)”/u,
  );
});

test('B1: an absence default on a field read through more than one route is refused at bind, never applied to the other route', () => {
  const withDefault = (fieldIdForDefault: string) => {
    const authoredCopy = structuredClone(multiLinkAuthored()) as Json & {
      derivedDecimals: Json[];
    };
    const declaration = authoredCopy.derivedDecimals.find(
      (entry) => entry.fieldId === c('parent_discount'),
    )!;
    // [Discount percent] - [Parent client].[Discount percent]: one field ID,
    // two routes (the record's own field and the self-link).
    declaration.expression = {
      kind: 'arithmetic',
      operator: 'subtract',
      left: { kind: 'field', fieldId: c('discount_percent') },
      right: declaration.expression,
    };
    declaration.absentAs = [{ fieldId: fieldIdForDefault, value: '0' }];
    return bind(authoredCopy as unknown as Authored);
  };
  const refused = withDefault(c('discount_percent'));
  assert.equal(
    refused.status,
    'refused',
    'an absence default declared for one route applied silently to another',
  );
  assert.match(JSON.stringify(refused), /more than one link/u);
});

test('A4: no stored formula can sit on a document-posted record today, so the document-posting rule has no runtime case to run', () => {
  // The only document posting in any release is the first-party journal
  // (owner-built records declare open items, not document postings).
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as { operations: Json[] };
  const postings = base.operations.filter(
    (op) => op.documentPosting !== undefined,
  );
  assert.equal(postings.length, 1);
  const block = postings[0]!.documentPosting as {
    header: { entity: string };
    lines: { relation: string };
  };
  const lineEntity = (
    (base as unknown as { relations: Json[] }).relations.find(
      (relation) => relation.relationId === block.lines.relation,
    )!.sourceEntity as { targetId: string }
  ).targetId;
  // Neither its header nor its lines can be given a field, so no formula.
  for (const entity of [block.header.entity, lineEntity]) {
    const result = applyCustomizationPatches(base, [
      {
        kind: 'addField',
        entity,
        field: { label: 'Hours', type: 'decimal', scale: 2 },
      } as never,
    ]);
    assert.equal(
      result.status,
      'refused',
      `${entity} took a field: a stored formula on a posted document now needs its PostgreSQL case`,
    );
  }
  // And the first-party release declares no stored formula of its own.
  assert.doesNotMatch(
    JSON.stringify(readCompiledRelease('apps/web/release/app.compiled')),
    /derivedFields/u,
  );
});

test('ruling 3: a stored formula over a total of the lines binds, carries the total it reads, takes rung 128 and rounds exactly', () => {
  const withTotal = storedTotalAuthored();
  assert.equal(declaresStoredTotalReads(withTotal), true);
  assert.equal(declaresStoredTotalReads(multiLinkAuthored()), false);
  assert.ok(
    postingOperationReaderFloors(withTotal).includes(
      LINK_READ_OPERATION_READER,
    ),
  );
  const result = bind(withTotal);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const field = result.binding.derived
    .get(CONTRACT)!
    .find((entry) => entry.fieldId === h('lines_eighth'))!;
  assert.deepEqual(
    field.totals?.map((total) => [total.relationId, total.aggregandFieldId]),
    [[PARENT, l('rental_net')]],
    'a stored formula over a total does not carry the total it reads',
  );
  // 307.88 / 8 = 38.485: half even, exactly once.
  const totalId = field.totals![0]!.fieldId;
  assert.equal(
    evaluateDerivedChain([field], { [totalId]: '307.88' }).values[
      h('lines_eighth')
    ],
    '38.48',
  );
  // Every save while a draft re-reads the total (the runtime marks it
  // changed); the formula reads it as an operand.
  assert.equal(derivedOperandsChanged(field, new Set([totalId])), true);
});

test('ruling 3: a line never reads, through its header, a value computed from its own lines', () => {
  const counted = applyCalculations(
    [
      {
        kind: 'addField',
        entity: CONTRACT,
        field: { label: 'Line count', type: 'decimal', scale: 0 },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: CONTRACT,
        value: {
          kind: 'total',
          label: 'Count of Lines',
          relationId: PARENT,
          operator: 'count',
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: CONTRACT,
        value: {
          kind: 'derived',
          fieldId: h('line_count'),
          expression: { kind: 'value', label: 'Count of Lines' },
        },
      },
    ],
    storedTotalAuthored(),
  );
  assert.ok(counted.status === 'applied', JSON.stringify(counted));
  const base = counted.authored as Json & { derivedDecimals: Json[] };
  assert.equal(bind(base as unknown as Authored).status, 'bound');
  const lineRead = structuredClone(base);
  const target = lineRead.derivedDecimals.find(
    (entry) =>
      typeof entry.entityId === 'string' &&
      entry.entityId.endsWith('custom_rental_contract_lines') &&
      JSON.stringify(entry.expression).includes('"path"'),
  );
  assert.ok(target, 'the fixture has a line reading its header');
  target.expression = {
    kind: 'path',
    relationIds: [PARENT],
    fieldId: h('line_count'),
  };
  const refused = bind(lineRead as unknown as Authored);
  assert.equal(
    refused.status,
    'refused',
    'a line read a header value computed from its own lines',
  );
  assert.match(JSON.stringify(refused), /computed from its own lines/u);
});

// ------------------------------- fix round 3: a stored total never goes stale
// (re-review of a2fb4b2e8, section 1 and 2b; orchestrator ruling 1 of this
// round). Each shape either refreshes the stored total in the same write or
// is refused here by name.
const normalizedStoredTotal = () =>
  structuredClone(normalizeApplicationPackage(storedTotalAuthored())) as Json &
    ReturnType<typeof normalizeApplicationPackage>;
const refusalOf = (revision: ReturnType<typeof normalizeApplicationPackage>) =>
  JSON.stringify(bindLineTotals(revision));

test('fix round 3 (1b): a stored total over the source lines of a progress measure is refused by name', () => {
  const revision = normalizedStoredTotal();
  assert.equal(bindLineTotals(revision).status, 'bound');
  (revision as Json).progressMeasures = [
    {
      id: `${NS}:measure.rental_lines_billed`,
      sourceLineType: `${NS}:entity.custom_rental_contract_lines`,
      sourceParentRelation: PARENT,
      unitField: l('item'),
      cap: { kind: 'storedField', fieldId: l('minimum_days') },
    },
  ];
  assert.match(
    refusalOf(revision),
    /cannot read a total of lines a progress measure counts/u,
    'a stored total over progress source lines, written after the refresh, was admitted',
  );
});

test('fix round 3 (1c): a line never reads a header value derived, through any chain, from a total of its lines', () => {
  const chained = applyCalculations(
    [
      {
        kind: 'addField',
        entity: CONTRACT,
        field: { label: 'Line count', type: 'decimal', scale: 0 },
      },
      {
        kind: 'addField',
        entity: CONTRACT,
        field: { label: 'Double count', type: 'decimal', scale: 0 },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: CONTRACT,
        value: {
          kind: 'total',
          label: 'Count of Lines',
          relationId: PARENT,
          operator: 'count',
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: CONTRACT,
        value: {
          kind: 'derived',
          fieldId: h('line_count'),
          expression: { kind: 'value', label: 'Count of Lines' },
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: CONTRACT,
        value: {
          kind: 'derived',
          fieldId: h('double_count'),
          expression: (
            parseFormula('[Line count] * 2', [
              { label: 'Line count', fieldId: h('line_count') },
            ]) as { term: unknown }
          ).term,
        },
      },
    ],
    storedTotalAuthored(),
  );
  assert.ok(chained.status === 'applied', JSON.stringify(chained));
  const base = chained.authored as Json & { derivedDecimals: Json[] };
  assert.equal(bind(base as unknown as Authored).status, 'bound');
  const lineRead = structuredClone(base);
  const target = lineRead.derivedDecimals.find(
    (entry) =>
      typeof entry.entityId === 'string' &&
      entry.entityId.endsWith('custom_rental_contract_lines') &&
      JSON.stringify(entry.expression).includes('"path"'),
  );
  assert.ok(target, 'the fixture has a line reading its header');
  target.expression = {
    kind: 'path',
    relationIds: [PARENT],
    fieldId: h('double_count'),
  };
  const refused = bind(lineRead as unknown as Authored);
  assert.equal(
    refused.status,
    'refused',
    'a line read a header value derived from a total of its own lines',
  );
  assert.match(JSON.stringify(refused), /computed from its own lines/u);
});

test("fix round 3 (1d): a stored total over a line value computed from a total of the line's own lines is refused", () => {
  // Customize refuses a line table on a line table, so the shape is built
  // as a package may state it: job lines as lines of a rental line, the
  // rental line storing their count, the contract storing the highest one.
  const revision = normalizedStoredTotal() as unknown as {
    relations: Json[];
    rollups: Json[];
    derivedDecimals: Json[];
  };
  const parent = revision.relations.find(
    (relation) => relation.relationId === PARENT,
  )!;
  const subLines = `${NS}:relation.custom_job_lines_rental_line`;
  revision.relations.push({
    ...parent,
    relationId: subLines,
    required: false,
    sourceEntity: { ...(parent.sourceEntity as Json), targetId: JOB_LINES },
    targetEntity: {
      ...(parent.targetEntity as Json),
      targetId: `${NS}:entity.custom_rental_contract_lines`,
    },
  });
  const count = `${NS}:field.custom_rental_contract_lines_count_of_job_lines`;
  revision.rollups.push({
    schemaVersion: 'v6',
    fieldId: count,
    entityId: `${NS}:entity.custom_rental_contract_lines`,
    label: 'Count of Job lines',
    relationId: subLines,
    operator: 'count',
    maximumLines: 1000,
    materialize: 'onRead',
  });
  revision.derivedDecimals.push({
    schemaVersion: 'v6',
    fieldId: l('days'),
    entityId: `${NS}:entity.custom_rental_contract_lines`,
    expression: { kind: 'field', fieldId: count },
    rounding: 'halfAwayFromZero',
  });
  const asRevision = revision as unknown as ReturnType<
    typeof normalizeApplicationPackage
  >;
  assert.equal(
    bindLineTotals(asRevision).status,
    'bound',
    refusalOf(asRevision),
  );
  const highest = `${NS}:field.custom_rental_contract_highest_days_lines`;
  revision.rollups.push({
    schemaVersion: 'v6',
    fieldId: highest,
    entityId: CONTRACT,
    label: 'Highest Days (Lines)',
    relationId: PARENT,
    operator: 'max',
    aggregandFieldId: l('days'),
    maximumLines: 1000,
    materialize: 'onRead',
  });
  revision.derivedDecimals.push({
    schemaVersion: 'v6',
    fieldId: h('hours'),
    entityId: CONTRACT,
    expression: { kind: 'field', fieldId: highest },
    rounding: 'halfAwayFromZero',
  });
  assert.match(
    refusalOf(asRevision),
    /cannot total a value its lines compute from a total of their own lines/u,
    "a stored total over a line value computed from the line's own lines was admitted; the line's refresh never refreshes its header",
  );
});

test('fix round 3 (2b): a stored total on a record with no edit action is refused by name', () => {
  const revision = normalizedStoredTotal();
  const operations = (revision as unknown as { operations: Json[] }).operations;
  (revision as unknown as { operations: Json[] }).operations =
    operations.filter(
      (operation) =>
        operation.operationId !==
        `${NS}:operation.custom_rental_contract_update`,
    );
  assert.match(
    refusalOf(revision),
    /reads a total of its lines needs an edit action/u,
    'a stored total that no line write can refresh was admitted',
  );
});

for (const [arm, change] of [
  [
    'the server',
    (revision: Json) => {
      revision.openItemApplications = [
        { entityId: `${NS}:entity.custom_rental_contract_lines` },
      ];
      // The line's header read answers first otherwise (G16 amendment 3).
      const share = (revision.derivedDecimals as Json[]).find(
        (entry) => entry.fieldId === l('discount_share'),
      )!;
      share.expression = { kind: 'field', fieldId: l('discount') };
    },
  ],
  [
    'a line fill',
    (revision: Json) => {
      revision.lineFills = [{ targetLines: PARENT }];
    },
  ],
  [
    'a record template',
    (revision: Json) => {
      (revision.surfaces as Json[]).push({
        recordTemplateBinding: { body: { parentRelationId: PARENT } },
      });
    },
  ],
  [
    'a generation',
    (revision: Json) => {
      revision.documentGenerations = [
        { target: { kind: 'invoice', lines: { toRelationId: PARENT } } },
      ];
    },
  ],
] as const)
  test(`fix round 3 (section 3): a stored total over lines ${arm} writes is refused (deny by default)`, () => {
    const revision = normalizedStoredTotal();
    change(revision as Json);
    assert.match(
      refusalOf(revision),
      /cannot read a total of lines the server, a line fill, a record template or a generation writes/u,
      `a stored total over lines ${arm} writes, never refreshed, was admitted`,
    );
  });

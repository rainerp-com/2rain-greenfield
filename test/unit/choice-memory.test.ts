/**
 * CHOICE-MEMORY-1 as Customize and the compiler see it. What it does on
 * PostgreSQL is in test/postgres/choice-memory*.test.ts. Slips are made here;
 * no code names them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import {
  CHOICE_MEMORY_OPERATION_READER,
  startingValueCopies,
  startingValueReads,
  type CompiledStartingValue,
} from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  chosenWords,
  FILLED_UNCHECKED,
  NOT_FILLED,
  saysChosen,
} from '../../packages/canonical-model/src/starting-value.js';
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
  inPortions,
  writerOf,
} from '../../packages/postgres-provider/src/choice-memory.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  changeSet,
  entity,
  field,
  link,
  relation,
} from '../helpers/link-start-fixture.js';

type Json = Record<string, unknown>;
const SLIPS = 'custom_slips';
const ENTRIES = `${SLIPS}_lines`;
const REASON = field(`${SLIPS}_reason`);
const CUSTOMER = relation(`${SLIPS}_customer`);
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const types = changeSet([
  {
    kind: 'addRecordType',
    label: 'Slips',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Reason', type: 'text' },
      { label: 'Place', type: 'text' },
      { label: 'Story', type: 'longText' },
      { label: 'Bay', type: 'choice', options: ['North', 'South'] },
      { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    ],
  },
  link(SLIPS, 'party', 'Customer'),
  {
    kind: 'addLineTable',
    entity: entity(SLIPS),
    label: 'Entries',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Code', type: 'text' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity(SLIPS),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Dropped' }],
    transitions: [{ label: 'Drop', from: 'Open', to: 'Dropped' }],
  },
]);
let typed: Json | undefined;
const applied = (from: Json, ...changes: unknown[]) =>
  customization.applyCustomizationPatches(from, changes.map(parse));
const design = (...changes: unknown[]): Json => {
  if (!typed) {
    const made = applied(base, types);
    assert.equal(made.status, 'applied', JSON.stringify(made).slice(0, 500));
    typed = (made as unknown as { authored: Json }).authored;
  }
  if (!changes.length) return typed;
  const done = applied(typed, ...changes);
  assert.equal(done.status, 'applied', JSON.stringify(done).slice(0, 500));
  return (done as unknown as { authored: Json }).authored;
};
const refused = (...changes: unknown[]) => {
  const done = applied(design(), ...changes);
  assert.equal(done.status, 'refused', 'nothing was refused');
  return (done as { message: string }).message;
};
const rule = (more: Json = {}) => ({
  kind: 'declareStartingValue',
  entity: entity(SLIPS),
  fieldId: REASON,
  from: 'chosenBefore',
  same: [CUSTOMER],
  ...more,
});
const offerOf = (def: Json, fieldId = REASON) =>
  startingValueOffers(def).find((one) => one.fieldId === fieldId)!;
const compiled = (def: Json, of: string) => {
  const bound = bindLineTotals(
    normalizeApplicationPackage(structuredClone(def) as never) as never,
  );
  assert.equal(bound.status, 'bound', JSON.stringify(bound).slice(0, 400));
  return (
    bound as unknown as {
      binding: { resolved: ReadonlyMap<string, CompiledStartingValue[]> };
    }
  ).binding.resolved.get(entity(of))!;
};

test('any field of a type is offered by its own fields and, on a line, by those of its record', () => {
  const memory = offerOf(design()).memory!;
  const values = memory.same.map(({ value }) => value);
  assert.ok(values.includes(CUSTOMER));
  assert.ok(values.includes(field(`${SLIPS}_fee`)));
  assert.ok(!values.includes(REASON), 'the field itself');
  assert.ok(!values.includes(field(`${SLIPS}_story`)), 'a long text');
  assert.deepEqual(
    memory.stages.map(({ label }) => label),
    ['Open', 'Dropped'],
  );
  const line = offerOf(design(), field(`${ENTRIES}_code`)).memory!;
  assert.ok(
    line.same.some(
      ({ value, label }) =>
        value === `${relation(`${ENTRIES}_parent`)} ${CUSTOMER}` &&
        label === 'Customer of the Slips',
    ),
    JSON.stringify(line.same),
  );
});

test('the form of Customize and the draft of the assistant are one change', () => {
  const stage = offerOf(design()).memory!.stages[1]!.value;
  const change = changeKindFormInput(startingValueKind, offerOf(design()), {
    from: 'chosenBefore',
    [`same:${CUSTOMER}`]: 'yes',
    [`notIn:${stage}`]: 'yes',
  });
  assert.deepEqual(change, rule({ notIn: [stage] }));
  const def = design(change);
  const [one] = compiled(def, SLIPS);
  assert.deepEqual(one!.remembers, {
    same: [
      {
        entityId: entity(SLIPS),
        fieldId: CUSTOMER,
        name: 'Customer',
        kind: 'link',
        linkTo: entity('party'),
      },
    ],
    notIn: { fieldId: one!.remembers!.notIn!.fieldId, stateIds: [stage] },
  });
  // What it goes by is asked of the person at each press; no other field of
  // the design is read, so no role loses sight of the field.
  assert.deepEqual(
    [startingValueReads(one!), startingValueCopies(one!)],
    [[], []],
  );
  assert.ok(
    postingOperationReaderFloors(def as never).includes(
      CHOICE_MEMORY_OPERATION_READER,
    ),
  );
  assert.ok(
    !postingOperationReaderFloors(design() as never).includes(
      CHOICE_MEMORY_OPERATION_READER,
    ),
  );
  const [first, second, third] = startingValueChangeSentences(design(), def);
  assert.match(
    first!,
    /what a person chose last when “Customer” was the same\..*nor those in “Dropped”/u,
  );
  assert.match(second!, /nobody checked it yet/u);
  assert.match(third!, /in the same company/u);
});

test('taken off, the design is as it was but for the words that are kept', () => {
  const off = design(rule(), {
    kind: 'declareStartingValue',
    entity: entity(SLIPS),
    fieldId: REASON,
    remove: 'yes',
  });
  assert.equal(off.resolvedValues, undefined);
  assert.equal(
    JSON.stringify(off.surfaces),
    JSON.stringify(design(rule()).surfaces),
  );
});

test('what does not hold together is refused in words', () => {
  assert.match(refused(rule({ same: [] })), /Choose what has to be the same/u);
  assert.match(
    refused(rule({ same: [REASON] })),
    /cannot be what has to be the same/u,
  );
  assert.match(refused(rule({ same: [CUSTOMER, CUSTOMER] })), /each once/u);
  assert.match(
    refused(rule({ same: [field(`${SLIPS}_story`)] })),
    /cannot be compared here/u,
  );
  assert.match(
    refused(rule({ otherwiseAmount: '5' })),
    /leave the mark-up, the lowest value and the set amount empty/u,
  );
  assert.match(
    refused(
      rule({
        from: `${CUSTOMER} northstar.app:field.party_name`,
      }),
    ),
    /belong to “what was chosen before”/u,
  );
});

test('the words that stay on a record tell nothing of the others', () => {
  for (const words of [FILLED_UNCHECKED, NOT_FILLED]) {
    assert.doesNotMatch(words, /before|earlier|chosen|\d/iu);
    assert.equal(saysChosen(words), false);
  }
  assert.equal(
    chosenWords({ times: 1, last: null, by: null }),
    'chosen once before',
  );
  assert.equal(
    chosenWords({ times: 40, more: true, last: '2027-05-03', by: 'A. Person' }),
    'chosen at least 40 times before, last on 2027-05-03 by A. Person',
  );
});

test('one rule says who gives a value: by the way in, and by who signs', async () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`;
  const signed = (agent?: object) =>
    new AuthenticatedRequestEntryAdapter(() =>
      Promise.resolve({
        tenantId: id(1),
        environmentId: id(2),
        principalId: id(3),
        ...(agent && { agent }),
      } as never),
    ).enter({ headers: {} } as never);
  const person = await signed();
  for (const channel of ['UI', 'API', 'IMPORT'] as const)
    assert.equal(writerOf(person, channel), 'person');
  // A chat signs in the name of whoever talks to it.
  for (const channel of ['AGENT', 'SYSTEM', 'WORKFLOW', null] as const)
    assert.equal(writerOf(person, channel), 'program');
  const employee = (approvingHumanId: string | null) =>
    signed({
      issuanceId: id(4),
      humanId: id(5),
      companyId: id(6),
      approvingHumanId,
    });
  assert.equal(writerOf(await employee(null), 'UI'), 'program');
  assert.equal(writerOf(await employee(id(5)), 'AGENT'), 'checked');
});

test('the list of what was chosen comes ready with "Forget", over every type that remembers', () => {
  const SOURCE = 'northstar.choices:source.remembered';
  const listOf = (def: Json) =>
    customization
      .customizationTargets(
        normalizeApplicationPackage(structuredClone(def) as never) as never,
      )
      .lists.find(({ surfaceId }) => surfaceId === SOURCE)?.ofSource;
  assert.equal(listOf(design()), undefined, 'nothing remembers, no list');
  // A customer is a type that every company shares: alone it is no page.
  const shared = {
    ...rule(),
    entity: entity('party'),
    fieldId: field('custom_party_remark'),
    same: [field('party_name')],
  };
  const remark = {
    kind: 'addField',
    entity: entity('party'),
    field: { label: 'Remark', type: 'text' },
  };
  const alone = listOf(design(remark, shared));
  assert.ok(alone);
  // A page of its own has to say in which company it stands.
  assert.equal(alone.ready?.length ?? 0, 0);
  for (const changes of [[rule()], [remark, shared, rule()]]) {
    const def = design(...changes);
    const ready = listOf(def)?.ready?.[0];
    assert.ok(ready, 'no ready list');
    const done = customization.applyCustomizationPatches(
      def,
      ready.patches as never,
    );
    assert.equal(done.status, 'applied', JSON.stringify(done).slice(0, 500));
    const { authored } = done as unknown as { authored: Json };
    assert.match(JSON.stringify(authored.surfaces), /forgetChoice/u);
    normalizeApplicationPackage(structuredClone(authored) as never);
  }
});

test('a list asks in portions of 50,000 records, and one of very many alone', () => {
  const sizes = (all: readonly number[]) =>
    inPortions(all.map((n) => ({ n }))).map((portion) =>
      portion.map(({ n }) => n),
    );
  assert.deepEqual(sizes([]), []);
  assert.deepEqual(sizes([3, 2, 1]), [[3, 2, 1]]);
  assert.deepEqual(sizes([5, 2_001, 7]), [[5], [2_001], [7]]);
  const many = sizes(Array.from({ length: 60 }, () => 2_000));
  assert.deepEqual(
    many.map((one) => one.length),
    [25, 25, 10],
  );
});

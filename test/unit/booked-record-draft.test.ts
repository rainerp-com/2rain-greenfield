/**
 * RENTAL-FORMS-1: the two signed-in Builder forms (a record type with a
 * booked period, and a price rule on a record type the owner built) as pure
 * drafting: what each writes, the refusals in words, the AI drafter's same
 * bytes, and the rebuild the staff worker admits a saved change by.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  staffDesignChoice,
  staffDesignControls,
} from '../../apps/web/src/staff-design-screen.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  bookedApproverRoles,
  bookedConsentId,
  bookedRecordSentences,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  compileInSandbox,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftBookedRecord,
  drafterKindsOf,
  draftPatchFromRequest,
  draftPriceRule,
  draftRatePlanBinding,
  ratePlanBindingTargets,
  matchesBookedRecord,
  matchesPriceRule,
  parseCustomizationPatch,
  pinCompiledPostings,
  planPriceUnit,
  preparePatchForRecording,
  PRICE_SCHEDULES,
  PRICE_UNITS,
  pricePlan,
  priceRuleSentences,
  priceRuleTargets,
  serializeRelease,
  usualPriceSchedule,
  type BookedRecordChoice,
  type CustomizationPatch,
  type DraftingModel,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import {
  chargeStagesOf,
  declaresChargeStages,
  isGenerateCharges,
} from '../../packages/canonical-model/src/charge-stages.js';
import { LOCKED_STAGE_OPERATION_READER } from '../../packages/canonical-model/src/locked-stages.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { bookingStatesChangeSentences } from '../../packages/customization/src/booking-states.js';
import { editLimitChanges } from '../../packages/customization/src/signed-terms.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const ORDERS = NS + 'entity.custom_service_visits';
const ROOMS = NS + 'entity.custom_rooms';
const NOTE = NS + 'entity.custom_visit_invoice';
const PARTY = NS + 'entity.party';
const RENTAL_FORMS_DIGEST =
  '1134fa0518a16bcfc7b77508d050433407290ef813342cddd01be49f7251695c';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;

const booked: BookedRecordChoice = {
  label: 'Service visits',
  customer: { target: PARTY, label: 'Customer' },
  booked: { newLabel: 'Rooms' },
};
/** As the service stores it: recorded IDs and pinned postings. */
const stored = (authored: Row, change: CustomizationPatch) => {
  const recorded = preparePatchForRecording(change);
  const result = applyCustomizationPatches(
    authored,
    [recorded],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
  const pinned = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(result.authored) as never,
  );
  assert.ok(pinned);
  return { patch: pinned, authored: result.authored as Row };
};
const first = stored(base, draftBookedRecord(base, booked));
const rule = (over: Partial<PriceRuleChoice> = {}): PriceRuleChoice => ({
  record: ORDERS,
  name: 'Daily rate',
  unit: 'day',
  schedule: 'end',
  currency: 'CAD',
  customer: NS + 'relation.custom_service_visits_customer',
  currencyField: NS + 'field.custom_service_visits_currency',
  start: NS + 'field.custom_service_visits_starts_at',
  end: NS + 'field.custom_service_visits_ends_at',
  zone: 'America/Edmonton',
  slot: NS + 'slot.custom_service_visits_rooms',
  early: 'actualEnd',
  invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
  ...over,
});
const second = stored(first.authored, draftPriceRule(first.authored, rule()));
const fee = (over: Partial<PriceRuleChoice> = {}) =>
  rule({
    name: 'Cleaning fee',
    unit: 'atEnd',
    invoice: { target: NOTE },
    ...over,
  });
const third = stored(second.authored, draftPriceRule(second.authored, fee()));

const members = (patch: CustomizationPatch) =>
  (patch as Extract<CustomizationPatch, { kind: 'changeSet' }>).patches;
const kinds = (patch: CustomizationPatch) => members(patch).map((m) => m.kind);

test('a booked record is ordinary members: two record types, a customer, two dates and one tracked booking', () => {
  assert.deepEqual(kinds(first.patch), [
    'addRecordType',
    'addRecordType',
    'addLink',
    'addDateTimeField',
    'addDateTimeField',
    'declareBookableResource',
    'declareBookingSlot',
  ]);
  const sentences = bookedRecordSentences(base, booked).join(' ');
  assert.match(sentences, /Create Service visits\./u);
  assert.match(sentences, /does not set a price/u);
});

test('an existing record type can be booked by a second one', () => {
  const again = preparePatchForRecording(
    draftBookedRecord(first.authored, {
      label: 'Inspections',
      customer: { target: PARTY, label: 'Customer' },
      booked: { target: ROOMS },
    }),
  );
  assert.deepEqual(kinds(again), [
    'addRecordType',
    'addLink',
    'addDateTimeField',
    'addDateTimeField',
    'declareBookingSlot',
  ]);
  // The first change made it bookable: the whole chain applies.
  assert.equal(
    applyCustomizationPatches(base, [first.patch, again], undefined, true)
      .status,
    'applied',
  );
  assert.ok(matchesBookedRecord(first.authored, again));
});

test('a price rule adds its plan and its named binding, and a new invoice only when asked', () => {
  assert.deepEqual(kinds(second.patch).slice(-2), [
    'addRatePlanVersion',
    'bindRatePlan',
  ]);
  assert.equal(members(second.patch).length, 8);
  assert.deepEqual(kinds(third.patch), ['addRatePlanVersion', 'bindRatePlan']);
  const target = priceRuleTargets(
    third.authored,
    new Set([ORDERS, PARTY, ROOMS, NOTE]),
  );
  assert.equal(target.length, 1);
  assert.deepEqual(target[0]!.rules, ['Cleaning fee', 'Daily rate']);
  assert.deepEqual(
    target[0]!.invoices.map((i) => i.target),
    [NOTE],
  );
});

test('a record type, customer or invoice the person cannot read is not offered', () => {
  assert.deepEqual(priceRuleTargets(third.authored, new Set([PARTY])), []);
  assert.deepEqual(priceRuleTargets(third.authored, new Set([ORDERS])), []);
});

test('every price unit and schedule becomes a valid plan with one price, and the unit reads back', () => {
  for (const [unit, schedule] of [
    ...PRICE_UNITS.map((unit) => [unit, 'end'] as const),
    // One price has no cheapest combination to reach (BILL-AT-CAP-1).
    // Time has bills of its own to go with (FEE-AT-28-1).
    ...PRICE_SCHEDULES.filter(
      (s) => s !== 'days28Reached' && s !== 'withTime',
    ).map((schedule) => ['day', schedule] as const),
    ['atStart', 'withTime'] as const,
  ]) {
    const choice = rule({
      unit,
      schedule,
      ...(unit === 'hourBlock' && { blockHours: 4 }),
    });
    const drafted = stored(
      first.authored,
      draftPriceRule(first.authored, choice),
    );
    assert.ok(matchesPriceRule(first.authored, drafted.patch), unit);
    assert.equal(
      planPriceUnit(pricePlan(choice) as never),
      unit,
      'the unit shown beside the amount is the unit the plan charges',
    );
  }
});

test('the preview says what is charged, for which time and when, and that it sets no price', () => {
  const words = priceRuleSentences(first.authored, rule()).join('\n');
  assert.match(words, /one CAD price per day on each of the Service visits/u);
  assert.match(words, /each hand-over to its return of Rooms/u);
  assert.match(words, /charge only until it is returned/u);
  assert.match(words, /This sets no price\. .* on one of the records\.$/u);
  assert.match(
    priceRuleSentences(first.authored, rule({ early: 'agreedEnd' })).join('\n'),
    /charge until the agreed end/u,
  );
});

test('refusals are the engine’s own words', () => {
  const refused = (over: Partial<PriceRuleChoice>) => {
    try {
      draftPriceRule(second.authored, fee(over));
    } catch (error) {
      return (error as Error).message;
    }
    return 'drafted';
  };
  assert.match(
    refused({ name: 'Weekly rate', unit: 'week' }),
    /Service visits's time is already billed by rate plan Daily rate; a second time charge would bill the same days twice/u,
  );
  assert.match(refused({ name: 'daily rate' }), /exists already/u);
  assert.match(
    refused({ name: 'A name far too long for one rule' }),
    /at most 23 letters/u,
  );
  assert.match(
    refused({ currency: 'USD' }),
    /one invoice in one currency; its other binding charges in CAD/u,
  );
  assert.match(refused({ zone: 'Edmonton' }), /full name/u);
  assert.match(
    refused({ end: NS + 'field.custom_service_visits_starts_at' }),
    /different start and end/u,
  );
  assert.match(
    refused({ slot: NS + 'slot.custom_service_visits_other' }),
    /tracked booking role/u,
  );
  assert.throws(
    () =>
      draftPriceRule(
        first.authored,
        rule({ invoice: { newLabel: 'Visit invoice', prefix: 'vi' } }),
      ),
    /number prefix/u,
  );
  assert.throws(
    () => draftBookedRecord(first.authored, booked),
    /already|exists/iu,
  );
});

test('the staff worker’s rebuild admits what the forms produce and nothing else', () => {
  assert.ok(matchesBookedRecord(base, first.patch));
  assert.ok(matchesPriceRule(first.authored, second.patch));
  assert.ok(matchesPriceRule(second.authored, third.patch));
  const edited = (patch: CustomizationPatch, change: (set: Row[]) => void) => {
    const copy = structuredClone(patch) as unknown as { patches: Row[] };
    change(copy.patches);
    return copy;
  };
  const cases: [string, Row, unknown][] = [
    [
      'a member the form never adds',
      first.authored,
      edited(second.patch, (set) =>
        set.unshift({
          kind: 'addField',
          entity: PARTY,
          field: { label: 'Extra', type: 'text' },
          screens: 'record',
        }),
      ),
    ],
    [
      'a second price component',
      second.authored,
      edited(third.patch, (set) => {
        const plan = set[0]!.ratePlan as { components: Row[] };
        plan.components.push({ ...plan.components[0]!, id: 'more' });
      }),
    ],
    [
      'an invoice posted to another role',
      first.authored,
      edited(second.patch, (set) => {
        const posting = set.find((m) => m.kind === 'declareOpenItemPosting')!;
        posting.defaultRoleId = 'northstar.ledger:role.expense';
        posting.allowedRoleIds = ['northstar.ledger:role.expense'];
      }),
    ],
    [
      'permission IDs of another record type',
      second.authored,
      edited(third.patch, (set) => {
        (set[1]!.ids as Row).termsPermissionId =
          NS + 'permission.custom_service_visits_update';
      }),
    ],
  ];
  for (const [name, authored, change] of cases)
    assert.equal(matchesPriceRule(authored, change), false, name);
  assert.equal(
    matchesBookedRecord(
      base,
      edited(first.patch, (set) => {
        set[0]!.companyOwnership = 'tenantShared';
      }),
    ),
    false,
  );
  // These parse, so only the rebuild can refuse them.
  for (const [name, change] of [
    [
      'an agreed start that may be left blank',
      (set: Row[]) => {
        set.find((m) => m.kind === 'addDateTimeField')!.required = false;
      },
    ],
    [
      'a second link the form never adds',
      (set: Row[]) => {
        const at = set.findIndex((m) => m.kind === 'addLink');
        set.splice(at + 1, 0, { ...set[at]!, label: 'Other party' });
      },
    ],
  ] as const) {
    const altered = edited(first.patch, change);
    assert.equal(parseCustomizationPatch(altered).status, 'parsed', name);
    assert.equal(
      matchesBookedRecord(base, altered),
      false,
      `a booked record the form never makes was admitted: ${name}`,
    );
  }
  // The form offers only a record type the owner built; a built-in one that
  // drafts and applies all the same is refused by the worker too.
  const builtIn = preparePatchForRecording(
    draftBookedRecord(base, {
      ...booked,
      booked: { target: NS + 'entity.item' },
    }),
  );
  assert.equal(
    matchesBookedRecord(base, builtIn),
    false,
    'a built-in record type was admitted as booked',
  );
  assert.equal(matchesPriceRule(base, first.patch), false);
  assert.equal(matchesBookedRecord(first.authored, second.patch), false);
});

test('the posted controls round-trip, and a form with any other control is refused', () => {
  for (const choice of [
    { kind: 'bookedRecord' as const, ...booked },
    { kind: 'priceRule' as const, ...rule() },
    { kind: 'priceRule' as const, ...fee({ early: 'agreedEnd' }) },
  ]) {
    const form = {
      previewBase: 'a'.repeat(64),
      ...Object.fromEntries(staffDesignControls(choice)),
    };
    assert.deepEqual(staffDesignChoice(form), choice);
    assert.equal(staffDesignChoice({ ...form, previewType: 'text' }), null);
    assert.equal(staffDesignChoice({ ...form, previewLabel: ' ' }), null);
  }
});

// ------------------------------------ BOOKED-STAGES-1: stock, stages, amounts

const full: BookedRecordChoice = {
  ...booked,
  stock: { itemLink: 'Stock item', homeLink: 'Kept at', outLink: 'Out at' },
  stages: true,
  amounts: ['Agreed price', 'Fee', 'Deposit'],
};
const staged = stored(base, draftBookedRecord(base, full));

test('a design without the new boxes is the same members as before, and an empty stages part is never written', () => {
  assert.deepEqual(kinds(draftBookedRecord(base, booked)), kinds(first.patch));
  assert.deepEqual(
    preparePatchForRecording(
      draftBookedRecord(base, { ...booked, amounts: [] }),
    ),
    preparePatchForRecording(draftBookedRecord(base, booked)),
  );
  // The bytes RENTAL-FORMS-1 wrote for this design, before this packet.
  assert.equal(
    createHash('sha256')
      .update(
        canonicalize(preparePatchForRecording(draftBookedRecord(base, booked))),
      )
      .digest('hex'),
    RENTAL_FORMS_DIGEST,
  );
});

test('one design carries stock, stages, an approval, the booking limit and amounts, in ordinary members', () => {
  assert.deepEqual(kinds(staged.patch), [
    'addRecordType',
    'addLink',
    'addLink',
    'addLink',
    'addRecordType',
    'addLink',
    'addDateTimeField',
    'addDateTimeField',
    'declareBookableResource',
    'declareBookingSlot',
    'addBookingSlotTasks',
    'declareLifecycle',
    'requireApproval',
    'limitBookingStates',
  ]);
  const operations = staged.authored.operations as Row[];
  const limited = operations.filter(
    (o) =>
      (o.booking as Row | undefined)?.bindingVersion ===
        'booking.commitment/v1' &&
      (o.booking as Row).ownerEntity === ORDERS &&
      JSON.stringify(o.precondition ?? null).includes('_contracted'),
  );
  assert.deepEqual(limited.map((o) => (o.booking as Row).operation).sort(), [
    'changeInterval',
    'confirm',
    'hold',
  ]);
  const hold = limited.find((o) => (o.booking as Row).operation === 'hold')!;
  assert.equal((hold.booking as Row).releaseOutsideStates, true);
  const words = bookedRecordSentences(base, full).join('\n');
  assert.match(words, /only while the record is Contracted/u);
  assert.match(
    words,
    /can be edited only while it is a Quote\. .* press Revise/u,
  );
  assert.doesNotMatch(words, /can still be edited/u);
  assert.match(
    words,
    /To change a contracted one, press Change the contract: .* refused while Rooms is held, confirmed or out\./u,
  );
  assert.match(
    words,
    /while time is not billed yet or a deposit is still held/u,
  );
  // A price is published only where the record can be edited.
  assert.match(
    priceRuleSentences(staged.authored, rule()).join('\n'),
    /publish the price on one of the records that is still “Quote”; in its other stages no price can be published from it\./u,
  );
  assert.match(words, /Hand over moves one from the first place/u);
  // BATCH-258 (LOT-SERIAL-2): the form draws the Name as the unit's number.
  assert.match(
    words,
    /followed by lot or serial number moves under the Name of the Rooms/u,
  );
  assert.match(words, /Agreed price, Fee, Deposit/u);
  assert.doesNotMatch(words, /does not move stock/u);
});

const generateOf = (d: Row) =>
  (d.operations as Row[]).filter((o) => isGenerateCharges(o));

test('review B2: charges are generated only where the unit is booked, and once it is closed', () => {
  const billed = stored(
    staged.authored,
    draftPriceRule(staged.authored, rule()),
  );
  const [generate, ...others] = generateOf(billed.authored);
  assert.ok(generate && !others.length);
  assert.deepEqual(
    chargeStagesOf(generate.precondition)?.states.map(
      (s) => s.split('service_visits_')[1],
    ),
    ['contracted', 'closed'],
    'charges can be generated in other stages',
  );
  // An older program would ignore the limit, so it refuses the release, also
  // when no stage is locked.
  const unlocked = structuredClone(
    normalizeApplicationPackage(billed.authored),
  ) as unknown as Row;
  for (const machine of unlocked.stateMachines as Row[])
    for (const state of machine.states as Row[]) delete state.editing;
  assert.ok(
    postingOperationReaderFloors(unlocked as never).includes(
      LOCKED_STAGE_OPERATION_READER,
    ),
    'an older program would charge in every stage',
  );
  const said =
    /“Generate charges” works only while a Service visits is “Contracted” or “Closed”; while it is “Quote” or “Approved” or “Cancelled” it is refused\./u;
  assert.match(
    priceRuleSentences(staged.authored, rule()).join('\n'),
    said,
    'the author is not told',
  );
  assert.match(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(staged.authored) as never,
      to: normalizeApplicationPackage(billed.authored) as never,
      storage: [],
    }).text,
    said,
    'the approver is not told',
  );
  // The staff worker refuses the same rule with the limit left out, or
  // with another stage in it.
  assert.ok(matchesPriceRule(staged.authored, billed.patch));
  for (const change of [
    (m: Row) => delete m.stages,
    (m: Row) => (m.stages as { states: string[] }).states.pop(),
  ]) {
    const open = structuredClone(billed.patch);
    change(members(open).at(-1) as unknown as Row);
    assert.ok(
      !matchesPriceRule(staged.authored, open),
      'a rule without the limit is admitted',
    );
  }
  // A second rule joins the one Generate and leaves its limit.
  const joined = stored(
    billed.authored,
    draftPriceRule(billed.authored, fee()),
  );
  assert.deepEqual(
    generateOf(joined.authored)[0]?.precondition,
    generate.precondition,
  );
  assert.equal(generateOf(joined.authored).length, 1);
});

test('a booking limit set after a price rule says that the charges do not follow it', () => {
  const [limit, lifecycle] = ['limitBookingStates', 'declareLifecycle'].map(
    (kind) => members(staged.patch).find((m) => m.kind === kind)!,
  );
  const limited = applyCustomizationPatches(
    second.authored,
    [{ kind: 'changeSet', patches: [lifecycle!, limit!] }],
    undefined,
    true,
  );
  assert.ok(limited.status === 'applied', JSON.stringify(limited));
  const said = (from: Row, to: Row) =>
    bookingStatesChangeSentences(from, to).join('\n');
  assert.match(
    said(second.authored, limited.authored),
    /“Generate charges” keeps working in every stage until a price rule is drafted again\./u,
  );
  // A new price rule brings the limit; then there is nothing to say.
  const again = stored(
    limited.authored as Row,
    draftPriceRule(limited.authored, fee()),
  );
  assert.equal(
    chargeStagesOf(generateOf(again.authored)[0]!.precondition)?.states.length,
    2,
  );
  assert.doesNotMatch(
    said(second.authored, again.authored),
    /until a price rule is drafted again/u,
  );
  assert.doesNotMatch(said(base, staged.authored), /Generate charges/u);
});

test('without stages a price rule limits nothing and keeps its bytes', () => {
  const [generate] = generateOf(second.authored);
  assert.ok(
    generate && !('precondition' in generate),
    'a rule on a record without stages is limited',
  );
  assert.equal(declaresChargeStages(second.authored), false);
  assert.ok(!('stages' in members(second.patch).at(-1)!));
  assert.doesNotMatch(
    priceRuleSentences(first.authored, rule()).join('\n'),
    /works only while/u,
  );
});

test('each choice stands alone and in every combination, and is admitted by the rebuild', () => {
  for (const stock of [undefined, full.stock])
    for (const stages of [undefined, true as const])
      for (const amounts of [undefined, ['Deposit']]) {
        const choice: BookedRecordChoice = {
          ...booked,
          ...(stock && { stock }),
          ...(stages && { stages }),
          ...(amounts && { amounts }),
        };
        const { patch } = stored(base, draftBookedRecord(base, choice));
        assert.ok(matchesBookedRecord(base, patch), JSON.stringify(choice));
      }
  // Stages and amounts also go on a record type made bookable earlier.
  const again = preparePatchForRecording(
    draftBookedRecord(first.authored, {
      label: 'Inspections',
      customer: { target: PARTY, label: 'Customer' },
      booked: { target: ROOMS },
      stages: true,
      amounts: ['Fee'],
    }),
  );
  assert.equal(
    applyCustomizationPatches(base, [first.patch, again], undefined, true)
      .status,
    'applied',
  );
  assert.ok(matchesBookedRecord(first.authored, again));
});

test('the rebuild refuses a design whose stages, approval, limit, stock or amounts were changed', () => {
  assert.ok(matchesBookedRecord(base, staged.patch));
  const changed = (kind: string, change: (member: Row, set: Row[]) => void) => {
    const copy = structuredClone(staged.patch) as unknown as { patches: Row[] };
    change(
      copy.patches.find((m) => m.kind === kind)!,
      copy.patches,
    );
    return matchesBookedRecord(base, copy);
  };
  const drop = (member: Row, set: Row[]) => set.splice(set.indexOf(member), 1);
  assert.equal(
    changed('declareLifecycle', (m) => {
      (m.transitions as Row[]).push({
        label: 'Skip',
        from: 'Quote',
        to: 'Contracted',
      });
    }),
    false,
    'a changed stage list is not admitted',
  );
  assert.equal(changed('requireApproval', drop), false, 'no approval');
  assert.equal(
    changed('requireApproval', (m) => {
      m.approver = { kind: 'role', roleKey: 'nobody-made-this' };
    }),
    false,
    'an approver this design cannot name',
  );
  assert.equal(
    changed('requireApproval', (m) => {
      m.action = 'Close';
    }),
    false,
    'an approval of another action',
  );
  assert.equal(changed('limitBookingStates', drop), false, 'no booking limit');
  assert.equal(changed('addBookingSlotTasks', drop), false, 'no stock');
  assert.equal(
    changed('addRecordType', (_, set) => {
      const owner = set.filter((m) => m.kind === 'addRecordType')[1]!;
      (owner.fields as Row[]).at(-1)!.currency = {
        kind: 'fixed',
        code: 'USD',
      };
    }),
    false,
    'an amount in another currency',
  );
});

test('the new choices are refused in words', () => {
  const refused = (
    authored: Row,
    over: Partial<BookedRecordChoice>,
    from: BookedRecordChoice = full,
  ) => {
    try {
      draftBookedRecord(authored, { ...from, ...over });
    } catch (error) {
      return (error as Error).message;
    }
    return 'drafted';
  };
  const other = { label: 'Inspections', booked: { target: ROOMS } };
  assert.match(refused(first.authored, other), /only with a new record type/u);
  assert.match(refused(staged.authored, other, booked), /already moves stock/u);
  assert.match(
    refused(base, {
      stock: { itemLink: 'Stock item', homeLink: 'Depot', outLink: 'Depot' },
    }),
    /already has a link with that name/u,
  );
  assert.match(refused(base, { amounts: ['a', 'b', 'c', 'd'] }), /at most 3/u);
  assert.match(
    refused(base, { amounts: ['Currency'] }),
    /name|label|distinct/iu,
  );
});

test('who approves the quote is the owner’s choice, and by default never the person who asks', () => {
  const approvalOf = (choice: BookedRecordChoice) =>
    members(draftBookedRecord(base, choice)).find(
      (m) => m.kind === 'requireApproval',
    );
  const plain = {
    kind: 'requireApproval',
    entity: ORDERS,
    action: 'Approve',
  };
  const approver = { kind: 'role', roleKey: 'admin' };
  const words = (choice: BookedRecordChoice) =>
    bookedRecordSentences(base, choice).join('\n');
  for (const [approval, member, says] of [
    [undefined, plain, /asked for by one person and given by another/u],
    [
      { roleKey: 'admin' },
      { ...plain, approver },
      /given by somebody in the staff role “Admin”\. The person who asks cannot give it\..*unless the owner is the only person who may approve/u,
    ],
    [
      { requesterMayDecide: true as const },
      { ...plain, requesterMayDecide: true },
      /The person who asks may give it to themself, so no second person/u,
    ],
    [
      { roleKey: 'admin', requesterMayDecide: true as const },
      { ...plain, approver, requesterMayDecide: true },
      /may give it to themself, if they hold that role/u,
    ],
  ] as const) {
    const choice: BookedRecordChoice = {
      ...full,
      ...(approval && { approval }),
    };
    assert.deepEqual(approvalOf(choice), member);
    assert.match(words(choice), says);
    // The staff worker rebuilds the same choice and admits it.
    const { patch } = stored(base, draftBookedRecord(base, choice));
    assert.ok(matchesBookedRecord(base, patch));
    const form = {
      previewBase: 'a'.repeat(64),
      ...Object.fromEntries(
        staffDesignControls({ kind: 'bookedRecord', ...choice }),
      ),
    };
    assert.deepEqual(staffDesignChoice(form), {
      kind: 'bookedRecord',
      ...choice,
    });
    assert.equal(staffDesignChoice({ ...form, designAsker: 'maybe' }), null);
  }
  // A role that lists its permissions cannot hold those of a new type: the
  // compiler would refuse the design, so it is not offered or drafted.
  assert.deepEqual(bookedApproverRoles(base), [
    { roleKey: 'admin', label: 'Admin' },
  ]);
  for (const roleKey of ['mechanic-driver', 'another'])
    assert.throws(
      () => draftBookedRecord(base, { ...full, approval: { roleKey } }),
      /Choose a listed staff role.*“Approval of a move”/u,
    );
  assert.throws(
    () =>
      draftBookedRecord(base, {
        ...booked,
        approval: { requesterMayDecide: true },
      }),
    /part of the stages/u,
  );
});

test('the new controls round-trip, and a form drawn before them still reads', () => {
  const choice = { kind: 'bookedRecord' as const, ...full };
  const form = {
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(staffDesignControls(choice)),
  };
  assert.deepEqual(staffDesignChoice(form), choice);
  assert.equal(staffDesignChoice({ ...form, designStages: 'maybe' }), null);
  assert.equal(staffDesignChoice({ ...form, designStock: 'maybe' }), null);
  assert.equal(staffDesignChoice({ ...form, designAmount4: 'More' }), null);
});

// ------------------------------------------------ the contract to sign

const signed: BookedRecordChoice = {
  ...full,
  contract: {
    title: 'Service agreement',
    text: 'We provide what is named here.\nIt stays ours.',
    fields: ['Name', 'Currency', 'Starts at', 'Ends at', 'Agreed price'],
    number: 'Name',
    signsAs: 'Customer',
    slotName: 'Customer signature',
    consentTitle: 'Service agreement consent',
    consentText: 'I agree to the terms of this service agreement.',
    action: 'Contract',
  },
};
const agreement = stored(base, draftBookedRecord(base, signed, 3));
const named = stored(
  base,
  draftBookedRecord(base, { ...signed, approval: { roleKey: 'admin' } }, 3),
);

test('a contract joins the same change: the customer signs it, and Contract waits', () => {
  assert.deepEqual(kinds(agreement.patch), [
    ...kinds(staged.patch),
    'addDocumentTemplateRevision',
    'addDocumentField',
    'declareCustomerLink',
    'guardMove',
  ]);
  const guard = members(agreement.patch).at(-1) as unknown as Row;
  assert.equal(guard.action, 'Contract');
  const customer = members(agreement.patch).find(
    (m) => m.kind === 'addLink' && m.entity === ORDERS,
  ) as unknown as Row;
  assert.equal(customer.recipientScope, 'tenantShared');
  // What was approved cannot be edited: only a Quote can.
  const update = (agreement.authored.operations as Row[]).find(
    (o) => o.operationId === `${NS}operation.custom_service_visits_update`,
  )!;
  assert.deepEqual(
    JSON.stringify(update.precondition).match(/state\.[a-z_]+/gu),
    ['state.custom_service_visits_quote'],
  );
  const words = bookedRecordSentences(base, signed).join('\n');
  assert.match(words, /Once Contract is done, the fields .* no longer be/u);
  assert.doesNotMatch(words, /can still be edited/u);
  assert.match(
    words,
    /Service agreement can be made and sent only while the record is Approved\./u,
  );
  assert.match(words, /not compared with the published prices/u);
  // The approver reads the same from the compiled change.
  const told = editLimitChanges(base as never, agreement.authored as never);
  assert.deepEqual(told, [
    'Service visits cannot be edited while it is “Approved”, “Contracted”, “Closed” or “Cancelled”. To edit it again a person takes it back: “Revise” from “Approved” to “Quote”, “Change the contract” from “Contracted” to “Quote”.',
    'The document for “Customer signature” can be made and sent only while Service visits is “Approved”.',
  ]);
});

test('the whole design, with stock, stages, a named approver, amounts and contract, compiles in one change set', async () => {
  const path = resolve('apps/web/release/app.authored.json');
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      path,
      'northstar.app:package.application',
    ),
    base,
    chain: [named.patch],
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease(
          resolve('apps/web/release/app.compiled'),
        ) as unknown,
      ).application,
    ),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 800),
  );
});

test('a contract is admitted only as drafted, and needs its stages and a consent revision', () => {
  assert.ok(matchesBookedRecord(base, agreement.patch));
  const changed = (kind: string, change: (member: Row, set: Row[]) => void) => {
    const copy = structuredClone(agreement.patch) as unknown as {
      patches: Row[];
    };
    change(
      copy.patches.find((m) => m.kind === kind)!,
      copy.patches,
    );
    return matchesBookedRecord(base, copy);
  };
  assert.equal(
    changed('guardMove', (m, set) => set.splice(set.indexOf(m), 1)),
    false,
    'a contract nobody has to sign',
  );
  assert.equal(
    changed('guardMove', (m) => {
      m.action = 'Close';
    }),
    false,
    'another action waits',
  );
  assert.equal(
    changed('declareCustomerLink', (m) => {
      m.maximumLifetimeHours = 24;
    }),
    false,
    'a longer invitation',
  );
  assert.equal(
    changed('addDocumentField', (m) => {
      (m.consent as Row).text = ` ${String((m.consent as Row).text)}`;
    }),
    false,
    'consent words the form cannot write',
  );
  assert.equal(
    changed('addDocumentField', (m) => {
      (m.consent as Row).consentId = `${NS}consent.custom_other_words`;
    }),
    false,
    'words kept under another consent',
  );
  assert.match(
    bookedConsentId(base, signed)!,
    /:consent\.custom_custom_service_visits_/u,
  );
  assert.equal(bookedConsentId(base, full), null);
  assert.throws(() => draftBookedRecord(base, signed), /consent revision/u);
  assert.throws(
    () => draftBookedRecord(base, { ...booked, contract: signed.contract! }, 1),
    /needs the stages/u,
  );
});

test('the contract controls round-trip, with line breaks as a browser posts them', () => {
  const choice = { kind: 'bookedRecord' as const, ...signed };
  const form = {
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(staffDesignControls(choice)),
  };
  assert.deepEqual(staffDesignChoice(form), choice);
  const posted = Object.fromEntries(
    Object.entries(form).map(([k, v]) => [k, v.replaceAll('\n', '\r\n')]),
  );
  assert.deepEqual(staffDesignChoice(posted), choice);
  assert.equal(staffDesignChoice({ ...form, designContract: 'no' }), null);
});

// ------------------------------------------------------- the AI drafter

function scripted(input: { patches: Row[] }): DraftingModel {
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: {
        kinds: [...new Set(drafterKindsOf(input))].filter(
          (kind) => kind !== 'changeSet',
        ),
      },
    },
    { name: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let index = 0;
  return {
    modelId: 'rental-forms-scripted',
    next(request) {
      const answer = answers[index++];
      // A third question means the drafter refused the change: say why.
      if (!answer) throw new Error(JSON.stringify(request.conversation.at(-1)));
      return Promise.resolve({
        text: '',
        toolCalls: [{ id: `c${String(index)}`, ...answer }],
      });
    },
  };
}
/** What a model writes for a member: no hidden key, no assigned version. */
const asDrafted = (member: Row): Row => {
  const shown = { ...member };
  delete shown.companyAccessIndex;
  if (member.kind === 'bindRatePlan') {
    delete shown.schemaVersion;
    // Worked out from the record's booking limit, never typed.
    delete shown.stages;
  }
  return shown;
};
/** Both as they are stored: the hidden key and the IDs assigned on Save. */
const asRecorded = (change: CustomizationPatch) =>
  preparePatchForRecording(change);
const drafted = async (authored: Row, patches: Row[]) => {
  const result = await draftPatchFromRequest(
    scripted({ kind: 'changeSet', patches } as never),
    'Make the change the owner asked for',
    customizationTargets(normalizeApplicationPackage(authored) as never),
    // One answer, as it is: how its screens read is asked elsewhere.
    { definition: authored, maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 900),
  );
  return result.patch;
};

test('parity: the AI drafter drafts the same booked record', async () => {
  const form = draftBookedRecord(base, booked);
  const ai = await drafted(base, [
    ...(members(form).slice(0, 5) as unknown as Row[]).map(asDrafted),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: ROOMS },
    },
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: ORDERS,
        resourceEntityId: ROOMS,
        role: 'rooms',
        roleLabel: 'Rooms',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
  ]);
  assert.deepEqual(asRecorded(ai), asRecorded(form));
});

test('parity: the AI drafter drafts the same booked record with stock, stages, its approver and amounts', async () => {
  const form = draftBookedRecord(base, {
    ...full,
    approval: { roleKey: 'admin', requesterMayDecide: true },
  });
  const relation = (name: string) => `${NS}relation.custom_rooms_${name}`;
  const slotId = `${NS}slot.custom_service_visits_rooms`;
  // Each member after the booking is the drafter's own input for its kind.
  const own: Record<string, Row> = {
    declareBookableResource: {
      bookableResource: { action: 'declare', entityId: ROOMS },
    },
    declareBookingSlot: {
      bookingSlot: {
        action: 'declare',
        ownerEntityId: ORDERS,
        resourceEntityId: ROOMS,
        role: 'rooms',
        roleLabel: 'Rooms',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    addBookingSlotTasks: {
      bookingSlotTasks: {
        action: 'linkStock',
        slotId,
        item: relation('stock_item'),
        location: relation('kept_at'),
        outLocation: relation('out_at'),
      },
    },
    limitBookingStates: {
      bookingStates: {
        action: 'limit',
        slotId,
        states: ['Contracted'],
        release: true,
      },
    },
  };
  const ai = await drafted(
    base,
    (members(form) as unknown as Row[]).map((member) => {
      const input = own[String(member.kind)];
      return input ? { kind: member.kind, ...input } : asDrafted(member);
    }),
  );
  assert.deepEqual(asRecorded(ai), asRecorded(form));
});

test('parity: the AI drafter drafts the same price rules, with the same settings', async () => {
  for (const [authored, choice] of [
    [first.authored, rule()],
    [first.authored, rule({ unit: 'hour', also: ['day', 'week', 'month'] })],
    [second.authored, fee()],
    [second.authored, fee({ early: 'agreedEnd', schedule: 'days28' })],
    [staged.authored, rule()],
  ] as const) {
    const form = draftPriceRule(authored, choice);
    const ai = await drafted(
      authored,
      (members(form) as unknown as Row[]).map(asDrafted),
    );
    assert.deepEqual(asRecorded(ai), asRecorded(form));
  }
});

test('BILL-AT-CAP-1: a 4-week price beside others is billed as soon as it is reached, and only then', () => {
  const { authored } = first;
  assert.throws(
    () => draftPriceRule(authored, rule({ schedule: 'days28Reached' })),
    /beside another time price/u,
  );
  // Several prices without one for 28 days: no such price can be reached.
  assert.throws(
    () =>
      draftPriceRule(
        authored,
        rule({ also: ['week', 'month'], schedule: 'days28Reached' }),
      ),
    /needs a price per 4 weeks \(28 days\)/u,
  );
  const several = rule({
    also: ['week', 'fourWeek'],
    schedule: 'days28Reached',
  });
  assert.throws(
    () => draftPriceRule(authored, { ...several, eachPeriod: true }),
    /priced as one stretch/u,
  );
  const drafted = draftPriceRule(authored, several);
  assert.ok(matchesPriceRule(authored, stored(authored, drafted).patch));
  assert.match(JSON.stringify(drafted), /"days":28,"orWhen":"priceReached"/u);
  const words = priceRuleSentences(authored, several).join('\n');
  assert.match(
    words,
    /at least every 28 days, and as soon as the 28-day price/u,
  );
  assert.match(words, /gives nothing back/u);
  assert.match(
    words,
    /billed then instead of at its end, also before an agreed end/u,
  );
  assert.match(words, /a late hand-over does not hold its price back/u);
  assert.equal(usualPriceSchedule(several), 'days28Reached');
  assert.equal(usualPriceSchedule({ ...several, eachPeriod: true }), 'end');
  assert.equal(usualPriceSchedule(rule({ also: ['week', 'month'] })), 'end');
  assert.equal(usualPriceSchedule(rule()), 'end');
});

const WITH_PERCENTAGES = {
  also: ['week', 'fourWeek'],
  schedule: 'days28Reached',
  percentages: ['Waiver', 'Eco fee'],
} as const;

test('FEE-28-1: the form takes percentages of the time, reads them back and says them', () => {
  const { authored } = first;
  const choice = rule(WITH_PERCENTAGES);
  const drafted = draftPriceRule(authored, choice);
  assert.ok(matchesPriceRule(authored, stored(authored, drafted).patch));
  const words = priceRuleSentences(authored, choice).join('\n');
  assert.match(
    words,
    /Beside the time it charges percentages of it: Waiver, Eco fee\. Each is charged on the time this rule charges, on the same invoice, and on nothing else on it\./u,
  );
  assert.match(words, /It counts as income in the same place as the time\./u);
  // Also when it is made again without any.
  for (const said of [
    words,
    priceRuleSentences(
      authored,
      rule({ ...WITH_PERCENTAGES, percentages: [] }),
    ).join('\n'),
  ])
    assert.match(said, /void those invoices first, or bill the rest/u);
  assert.match(words, /The same words are written into/u);
  const form = {
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(
      staffDesignControls({ kind: 'priceRule', ...choice }),
    ),
  };
  assert.deepEqual(staffDesignChoice(form), { kind: 'priceRule', ...choice });
  // An empty name is none, and a form drawn before them is read as before.
  assert.deepEqual(
    staffDesignChoice({
      ...form,
      designPercentage1: '',
      designPercentage2: ' ',
      designPercentage3: '',
    }),
    {
      kind: 'priceRule',
      ...rule({ also: ['week', 'fourWeek'], schedule: 'days28Reached' }),
    },
  );
  assert.equal(staffDesignChoice({ ...form, designPercentage4: 'x' }), null);
});

test('FEE-28-1: percentages the form cannot hold are refused in words', () => {
  const { authored } = first;
  for (const [over, why] of [
    [
      { schedule: 'end' },
      /only for prices that are billed at least every 28 days/u,
    ],
    [{ percentages: ['a', 'b', 'c', 'd'] }, /at most 3 percentages/u],
    [{ percentages: ['Waiver', 'waiver'] }, /different names/u],
    [{ percentages: [rule().name] }, /different names/u],
    [{ percentages: ['12 percent'] }, /starting with a letter/u],
    [{ percentages: ['Caf\u00e9'] }, /letters from A to Z/u],
  ] as const)
    assert.throws(
      () => draftPriceRule(authored, rule({ ...WITH_PERCENTAGES, ...over })),
      why,
    );
  // Another rule is what it was before they existed.
  assert.deepEqual(
    draftPriceRule(authored, rule({ percentages: [] })),
    draftPriceRule(authored, rule()),
  );
});

test('FEE-28-1: parity: the AI drafter drafts the same rule with percentages, and is refused in words', async () => {
  const { authored } = first;
  const form = draftPriceRule(authored, rule(WITH_PERCENTAGES));
  const asked = (members(form) as unknown as Row[]).map(asDrafted);
  assert.deepEqual(
    asRecorded(await drafted(authored, asked)),
    asRecorded(form),
  );
  const plan = asked.find((m) => m.kind === 'addRatePlanVersion')!;
  const ratePlan = plan.ratePlan as Row & { components: Row[] };
  for (const [over, why] of [
    [
      { minimumMoney: 'day' },
      /holds no minimumMoney: a minimum could bill it/u,
    ],
    [
      { base: { componentId: 'waiver', stage: 'gross' } },
      /names one non-percentage component as its base/u,
    ],
  ] as const) {
    await assert.rejects(
      drafted(
        authored,
        asked.map((member) =>
          member === plan
            ? {
                ...plan,
                ratePlan: {
                  ...ratePlan,
                  components: ratePlan.components.map((c) =>
                    c.id === 'eco_fee' ? { ...c, ...over } : c,
                  ),
                },
              }
            : member,
        ),
      ),
      why,
    );
  }
});

test('FEE-28-1: on a taxed invoice a percentage needs a tax code of its own, never the one of the time', () => {
  const { authored } = first;
  const drafted = members(draftPriceRule(authored, rule(WITH_PERCENTAGES)));
  const made = stored(authored, {
    kind: 'changeSet',
    patches: drafted.slice(0, -1),
  } as never).authored;
  const bind = drafted.at(-1) as unknown as Row & { drafts: Row };
  const targets = ratePlanBindingTargets(made);
  const { schemaVersion: _version, stages: _stages, ...choice } = bind;
  void [_version, _stages];
  const componentIds = ['time', 'waiver', 'eco_fee'].map((id) =>
    id === 'time' ? targets.plans[0]!.components[0]! : id,
  );
  const withCodes = (count: number) =>
    draftRatePlanBinding(
      {
        ...targets,
        invoices: targets.invoices.map((i) => ({ ...i, taxed: true })),
      },
      {
        ...choice,
        drafts: {
          ...bind.drafts,
          lines: componentIds
            .slice(0, count)
            .map((componentId) => ({ componentId, taxCode: { code: 'GST' } })),
        },
      },
    );
  // SALES-TAX-T3A: it is left without one, which Issue asks for by the line.
  assert.deepEqual(
    withCodes(1).drafts?.lines?.map((line) => line.componentId),
    [componentIds[0]],
    'a percentage takes the tax code of its time',
  );
  assert.equal(withCodes(3).drafts?.lines?.length, 3);
});

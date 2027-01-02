/**
 * AI-RELY-1 slice 1: coverage gates that need no model. Each fails when its
 * check is removed (rule 8; the record names the mutations).
 *   (a) every drafted kind has a scored eval case or a dated, named exception;
 *   (b) `classifyDraftOutcome`, one test per branch, with the allowlist pinned;
 *   (d) every repairable refusal tells the model what to change.
 * Gate (c), capability coverage, needs the compiled release:
 * `test/agent/capability-coverage.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AUTHORING_RULES,
  DRAFT_SHAPE_CAPABILITIES,
  DRAFTER_KIND_NAMES,
} from '../../packages/customization/src/index.js';
import {
  classifyDraftOutcome,
  REPAIRABLE_REFUSAL_CODES,
  type DraftOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import {
  BUILD_CASES,
  EVAL_CASE_EXCEPTIONS,
  scoredKinds,
} from '../agent/build-eval-cases.js';
import { ratePlanCharges } from '../agent/rate-plan-pricing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';

// ------------------------------------------------------------ (a) eval cases

test('(a) every drafted kind has a scored eval case or a dated, named exception', () => {
  const scored = new Set(BUILD_CASES.flatMap((c) => scoredKinds(c)));
  const missing = DRAFTER_KIND_NAMES.filter(
    (kind) => !scored.has(kind) && !(kind in EVAL_CASE_EXCEPTIONS),
  );
  assert.deepEqual(missing, [], 'drafted kinds no eval case scores');
  for (const [kind, exception] of Object.entries(EVAL_CASE_EXCEPTIONS)) {
    assert.ok(
      (DRAFTER_KIND_NAMES as readonly string[]).includes(kind),
      `${kind}: an exception for a kind the drafter does not emit`,
    );
    assert.ok(!scored.has(kind), `${kind} is scored now: remove its exception`);
    assert.match(exception.since, /^\d{4}-\d{2}-\d{2}$/u, kind);
    assert.ok(exception.owner.trim() && exception.reason.trim(), kind);
  }
});

test('(a) scored kinds are read from the expectation, one case per shape', () => {
  const kinds = (id: string) =>
    [...scoredKinds(BUILD_CASES.find((c) => c.id === id)!)].sort();
  assert.deepEqual(kinds('JC01'), ['declareJournalCostObject']);
  assert.deepEqual(kinds('M01'), ['addRecordType']);
  assert.deepEqual(kinds('M06'), [
    'addLineTable',
    'addLink',
    'addRecordType',
    'changeSet',
    'declareLifecycle',
  ]);
  for (const id of ['RB01', 'RB02'])
    assert.deepEqual(kinds(id), ['declareResourceBlock']);
  for (const id of ['RE01', 'RE02'])
    assert.deepEqual(kinds(id), ['declareResourceEligibility']);
  for (const id of ['BC01', 'BC02'])
    assert.deepEqual(kinds(id), ['declareBookingClass']);
  assert.deepEqual(kinds('F01'), ['addField']);
  assert.deepEqual(kinds('W01'), ['saveWorkflow']);
  assert.deepEqual(kinds('F06'), ['addBoardViewRevision']);
  assert.deepEqual(kinds('F08'), ['addCalendarViewRevision']);
  for (const id of ['B01', 'B02', 'B03', 'B04', 'B05', 'B06'])
    assert.deepEqual(kinds(id), ['addRatePlanVersion'], id);
  assert.deepEqual(kinds('U02'), [], 'an unsupported case scores no kind');
});

// ------------------------------------------------------------ (b) classifier

const refused = (code?: string): DraftOutcome => ({
  status: 'refused',
  message: 'refused',
  ...(code ? { code } : {}),
});

/** Every patch-application refusal code and whether the model may repair it. */
const EXPECTED_REPAIRABLE: Readonly<
  Record<keyof typeof AUTHORING_RULES, boolean>
> = {
  CUSTOMIZE_LIVE_CHANGE_INVALID: false,
  CUSTOMIZE_CHOICE_PLATFORM_OWNED: true,
  // SHOP-PLAN-1: every refusal names a listed choice to correct.
  CUSTOMIZE_WORK_PLAN_INVALID: true,
  CUSTOMIZE_POSTING_CONFLICT: true,
  CUSTOMIZE_ROLE_READS_INVALID: true,
  // LOOKUP-KEEP-1: every refusal names a listed choice to correct.
  CUSTOMIZE_STARTING_VALUE_INVALID: true,
  CUSTOMIZE_DUE_TERMS_INVALID: true,
  CUSTOMIZE_KEPT_WHILE_INVALID: true,
  CUSTOMIZE_CLOCK_STAGES_INVALID: true,
  CUSTOMIZE_CLOCK_START_INVALID: true,
  CUSTOMIZE_CLOCK_ASKS_INVALID: true,
  CUSTOMIZE_COST_LINES_INVALID: true,
  CUSTOMIZE_TIME_CORRECTIONS_INVALID: true,
  CUSTOMIZE_DAY_CLOCK_INVALID: true,
  CUSTOMIZE_HELD_MONEY_INVALID: true,
  CUSTOMIZE_KEPT_LINKS_INVALID: true,
  CUSTOMIZE_LINK_LATER_INVALID: true,
  CUSTOMIZE_CHANGE_HISTORY_INVALID: true,
  // GOING-OUT-1: another record type or number is all it takes.
  CUSTOMIZE_FAR_DATES_INVALID: true,
  CUSTOMIZE_EXPECTED_NEED_INVALID: false,
  // TOTALS-RULE-1: another listed total or number is all it takes.
  CUSTOMIZE_TAKEN_LIMIT_INVALID: true,
  CUSTOMIZE_MATCHING_INVALID: true,
  // BANK-RULES-1: every refusal names what to say instead.
  CUSTOMIZE_ROW_RULE_INVALID: true,
  CUSTOMIZE_FILE_IMPORT_INVALID: true,
  CUSTOMIZE_RECORD_CODES_INVALID: true,
  CUSTOMIZE_ODD_RULE_INVALID: true,
  CUSTOMIZE_RECORD_COPY_INVALID: true,
  CUSTOMIZE_PARTNER_CODES_INVALID: true,
  CUSTOMIZE_OTHER_NAMES_INVALID: true,
  CUSTOMIZE_RECORD_TREE_INVALID: true,
  CUSTOMIZE_READY_BEFORE_INVALID: true,
  CUSTOMIZE_BUDGET_INVALID: true,
  // FIRST-PAGE-1: every refusal names what to choose instead.
  CUSTOMIZE_FIRST_PAGE_INVALID: true,
  CUSTOMIZE_OUTSIDE_VIEW_INVALID: true,
  CUSTOMIZE_OUTSIDE_PAGE_INVALID: true,
  CUSTOMIZE_OUTSIDE_FORM_INVALID: true,
  // MENU-COUNT-1: every refusal names what to choose instead.
  CUSTOMIZE_MENU_COUNT_INVALID: true,
  // ARRANGE-MENU-1: and here.
  CUSTOMIZE_MENU_INVALID: true,
  CUSTOMIZE_ERASING_INVALID: true,
  CUSTOMIZE_COMPANY_LOOK_INVALID: true,
  CUSTOMIZE_NEW_BESIDE_INVALID: true,
  CUSTOMIZE_STEP_DEADLINE_INVALID: true,
  CUSTOMIZE_PLACE_PLAN_INVALID: true,
  CUSTOMIZE_LOAD_LIMITS_INVALID: true,
  CUSTOMIZE_FOLLOWER_INVALID: false,
  // NUMBER-OWN-1: every refusal names what to correct.
  CUSTOMIZE_NUMBERING_INVALID: true,
  CUSTOMIZE_DUPLICATE_LABEL: true,
  CUSTOMIZE_RECORD_TYPE_EXISTS: true,
  // SHARED-RECORD-TYPE-1: the owner's choice; a refusal is final (the
  // drafter may propose a reuse entry, never repair one away).
  CUSTOMIZE_REUSE_CHOICE_NEEDED: false,
  CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: true,
  CUSTOMIZE_TARGET_NOT_CHOICE: true,
  CUSTOMIZE_TARGET_NOT_FOUND: true,
  CUSTOMIZE_LIST_VIEW_INVALID: true,
  CUSTOMIZE_FIELD_NOT_ON_LIST: true,
  CUSTOMIZE_BOARD_CONFLICT: true,
  CUSTOMIZE_CALENDAR_CONFLICT: true,
  CUSTOMIZE_RESOURCE_ROWS_CONFLICT: true,
  CUSTOMIZE_TIMELINE_VIEW_CONFLICT: true,
  CUSTOMIZE_BOOKING_SET_CONFLICT: true,
  CUSTOMIZE_LAYOUT_CONFLICT: true,
  CUSTOMIZE_RECORD_TEMPLATE_CONFLICT: true,
  CUSTOMIZE_PRESENTATION_CONFLICT: true,
  CUSTOMIZE_OPEN_ITEM_CONFLICT: true,
  CUSTOMIZE_BOOKING_RULE_CONFLICT: true,
  CUSTOMIZE_BOOKING_CLASS_CONFLICT: true,
  CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT: true,
  CUSTOMIZE_BOOKING_SLOT_CONFLICT: true,
  CUSTOMIZE_BOOKING_STATES_CONFLICT: true,
  // A button bound to a Task the person may not run: final (filed).
  CUSTOMIZE_POPUP_CONFLICT: false,
  // REPORTS (merged 2026-11-22): final on main, not in the allowlist (filed).
  CUSTOMIZE_REPORT_CONFLICT: false,
  // PLANNER-1 Map: final, not in the allowlist (a slice 2 task, filed).
  CUSTOMIZE_MAP_CONFLICT: false,
  // SIGN-SLOT-CUSTOMIZE S1: a stale or unchanged consent edit is final; the
  // person reopens the form (C6, C7, C8, C17, C19).
  CUSTOMIZE_SIGNATURE_CONFLICT: false,
  // BILLING-BINDINGS: the drafter offers only listed choices (CUSTOMIZE-FORMS-1); a refusal is final.
  CUSTOMIZE_BILLING_BINDING_INVALID: false,
  // PARTS-FROM-STOCK: the drafter offers only listed choices (CUSTOMIZE-FORMS-1); a refusal is final.
  CUSTOMIZE_LINE_STOCK_INVALID: false,
  // BOM-1: the drafter emits declareLineFill as a choice over listed offers.
  CUSTOMIZE_LINE_FILL_INVALID: true,
  // SANDBOXED-LOGIC-2: the drafter rebinds a use to a field it can meet.
  CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: true,
  // BOM-3a: the drafter emits declareStructure directly (design §8).
  CUSTOMIZE_STRUCTURE_INVALID: true,
  // BOM-5: the drafter does not emit declareItemFlow yet (BOM-6b).
  CUSTOMIZE_ITEM_FLOW_INVALID: false,
  // X5-DOCGEN slice 1: the drafter does not emit declareDocumentGeneration yet (slice 4).
  CUSTOMIZE_DOCUMENT_GENERATION_INVALID: false,
  // TIME-CLOCK slice 1: the drafter does not emit addTimeEntries yet (slice 3).
  CUSTOMIZE_TIME_CLOCK_INVALID: false,
  // WORK-LOG slice 1: the drafter does not emit addWorkLog yet (slice 4).
  CUSTOMIZE_WORK_LOG_INVALID: false,
  // CROSS-RECORD-RULES S1: the drafter emits guardMove from listed choices.
  CUSTOMIZE_GUARD_MOVE_INVALID: true,
  // LABOUR-COST-1: not repairable; the drafter chooses a listed permission
  // and a mark, and a refusal means the choice itself is wrong.
  CUSTOMIZE_PERMISSION_BY_NAME_INVALID: false,
  CUSTOMIZE_LABOUR_COST_INVALID: false,
  CUSTOMIZE_METER_READING_INVALID: false,
  CUSTOMIZE_DUE_INVALID: false,
  CUSTOMIZE_DOCUMENT_EMAIL_INVALID: false,
  // FREIGHT-COST-1: only a listed supplier bill can be named.
  CUSTOMIZE_STOCK_COSTS_INVALID: false,
  CUSTOMIZE_PREPARED_BILLS_INVALID: false,
  // BUY-FROM-LIST-1: only a listed record type and its listed fields.
  CUSTOMIZE_BUYING_ORDERS_INVALID: false,
  CUSTOMIZE_JOURNAL_TAX_INVALID: false,
  CUSTOMIZE_RESULT_MARK_INVALID: false,
  CUSTOMIZE_OPEN_BILLS_INVALID: false,
  // BOOKS-MONTH-1: another listed pair, or the other choice, can be right.
  CUSTOMIZE_MONTHLY_BOOKS_INVALID: true,
  CUSTOMIZE_NO_BILL_YET_INVALID: true,
  // INTERCO-BILL-1: another listed pair or other listed cells can be right.
  CUSTOMIZE_OWN_COMPANY_BILLS_INVALID: true,
  // BOOKS-PARTS-1: another listed page, or the other choice, can be right.
  CUSTOMIZE_ENGINE_PART_INVALID: true,
  CUSTOMIZE_READY_SET_INVALID: true,
  // SMALL-GAPS-271: only a listed link, amount and stages.
  CUSTOMIZE_ORDERED_COST_INVALID: false,
  CUSTOMIZE_MADE_PLAN_INVALID: false,
  CUSTOMIZE_COST_PLAN_INVALID: false,
  CUSTOMIZE_OPENED_STAGES_CONFLICT: false,
};

test('(b) a drafted outcome is accepted', () => {
  const drafted = {
    status: 'drafted',
    patchId: 'p',
  } as unknown as DraftOutcome;
  assert.equal(classifyDraftOutcome(drafted).status, 'accepted');
});

test('(b) a schema-invalid draft is repaired with its issues', () => {
  const result = classifyDraftOutcome({
    status: 'invalid',
    message: 'invalid draft',
    issues: ['label: required'],
  });
  assert.equal(result.status, 'repair');
  assert.ok(
    result.status === 'repair' &&
      result.diagnostics.includes('label: required'),
  );
});

test('(b) a compiler rejection is repaired; a replay rejection is final', () => {
  assert.equal(
    classifyDraftOutcome({ status: 'rejected', message: 'compile' }).status,
    'repair',
  );
  assert.equal(
    classifyDraftOutcome({
      status: 'rejected',
      message: 'replay',
      replayDiagnostics: {} as never,
    }).status,
    'final',
  );
});

test('(b) each refusal code is repaired exactly when the allowlist names it', () => {
  assert.deepEqual(
    Object.keys(EXPECTED_REPAIRABLE).sort(),
    Object.keys(AUTHORING_RULES).sort(),
    'every refusal code is classified here',
  );
  for (const [code, repairable] of Object.entries(EXPECTED_REPAIRABLE))
    assert.equal(
      classifyDraftOutcome(refused(code)).status,
      repairable ? 'repair' : 'final',
      code,
    );
  assert.deepEqual(
    [...REPAIRABLE_REFUSAL_CODES].sort(),
    Object.entries(EXPECTED_REPAIRABLE)
      .filter(([, repairable]) => repairable)
      .map(([code]) => code)
      .sort(),
  );
});

test('(b) authority, staleness and uncoded refusals are final', () => {
  for (const code of [
    'CUSTOMIZE_DRAFT_STALE',
    'CUSTOMIZE_AUTHOR_REQUIRED',
    'CUSTOMIZE_POPUP_OPERATION_DENIED',
    'CUSTOMIZE_APPROVAL_RECONCILIATION_REQUIRED',
  ])
    assert.equal(classifyDraftOutcome(refused(code)).status, 'final', code);
  assert.equal(classifyDraftOutcome(refused()).status, 'final');
});

test('(b) only a draft-shape unsupported outcome is repaired', () => {
  for (const capability of DRAFT_SHAPE_CAPABILITIES)
    assert.equal(
      classifyDraftOutcome({
        status: 'unsupported',
        message: 'shape',
        missingCapability: capability,
      }).status,
      'repair',
      capability,
    );
  assert.equal(
    classifyDraftOutcome({
      status: 'unsupported',
      message: 'limit',
      missingCapability: 'booking',
    }).status,
    'final',
  );
  assert.equal(
    classifyDraftOutcome({ status: 'unsupported', message: 'none' }).status,
    'final',
  );
});

// ------------------------------------------------- (d) what to change

test('(d) every repairable refusal carries its code, message and the rule it broke', () => {
  assert.ok(REPAIRABLE_REFUSAL_CODES.size > 0);
  for (const code of REPAIRABLE_REFUSAL_CODES) {
    const rules = AUTHORING_RULES[code as keyof typeof AUTHORING_RULES];
    assert.ok(rules.length > 0, `${code} has no rule`);
    for (const rule of rules)
      assert.ok(
        rule.trim().split(/\s+/u).length >= 6,
        `${code}: rule too thin`,
      );
    const result = classifyDraftOutcome({
      status: 'refused',
      code,
      message: 'Use a tenant field ID.',
    });
    assert.ok(result.status === 'repair', code);
    assert.equal(result.diagnostics[0], `${code}: Use a tenant field ID.`);
    for (const rule of rules)
      assert.ok(
        result.diagnostics.includes(`rule: ${rule}`),
        `${code}: ${rule}`,
      );
  }
});

test('(d) a final refusal is not given rules to argue with', () => {
  const result = classifyDraftOutcome(refused('CUSTOMIZE_DRAFT_STALE'));
  assert.equal(result.status, 'final');
});

// BILLING-1 s3a-i (rule 12): the priced rate-plan cases score what a drafted
// plan charges. These are the drafts a fake model would return: the right
// rule passes, the engine's default or a missing per-seat flag fails by cents.
test('(a) priced rate-plan cases score the amounts the drafted plan charges', () => {
  const prices = (id: string) => {
    const expect = BUILD_CASES.find((c) => c.id === id)!.expect;
    assert.ok(expect.outcome === 'ratePlan' && expect.prices, id);
    return expect.prices;
  };
  const hire = (combination?: object) =>
    compileRatePlan({
      schemaVersion: 'v6',
      id: 'hire',
      version: '1',
      currency: 'CAD',
      serviceUnit: 'each',
      schedule: { kind: 'onServiceEnd' },
      slots: ['daily', 'weekly'].map((id) => ({
        id,
        kind: 'money',
        currency: 'CAD',
        scale: 2,
      })),
      components: [
        {
          kind: 'time',
          id: 'time',
          base: 'serviceInterval',
          stage: 'beforeMinimum',
          taxClassification: 'untaxed',
          rates: { day: 'daily', week: 'weekly' },
          ...(combination ? { combination } : {}),
        },
      ],
    }).plan;
  const seats = (perQuantity: boolean) =>
    compileRatePlan({
      schemaVersion: 'v6',
      id: 'seats',
      version: '1',
      currency: 'CAD',
      serviceUnit: 'seat',
      schedule: { kind: 'anniversary', months: 1 },
      slots: [{ id: 'fee', kind: 'money', currency: 'CAD', scale: 2 }],
      components: [
        {
          kind: 'fixed',
          id: 'fee',
          base: 'enrollment',
          stage: 'afterCapBeforeTax',
          taxClassification: 'untaxed',
          amount: 'fee',
          ...(perQuantity ? { perQuantity: true } : {}),
          occurrence: {
            kind: 'recurring',
            cadence: { kind: 'anniversary', months: 1 },
            feeProration: 'activeCoverage',
          },
        },
      ],
    }).plan;
  assert.deepEqual(ratePlanCharges(hire({ rule: 'prorate' }), prices('B04')), [
    '6000',
    '14286',
  ]);
  assert.deepEqual(ratePlanCharges(hire(), prices('B04')), ['6000', '16000']);
  assert.deepEqual(
    ratePlanCharges(
      hire({ rule: 'ladder', capAtNextTier: false }),
      prices('B05'),
    ),
    ['16000', '22000'],
  );
  assert.deepEqual(ratePlanCharges(hire(), prices('B05')), ['16000', '20000']);
  assert.deepEqual(ratePlanCharges(seats(true), prices('B06')), ['7500']);
  assert.deepEqual(ratePlanCharges(seats(false), prices('B06')), ['1500']);
  // A rate the request never named cannot be priced.
  assert.match(String(ratePlanCharges(hire(), prices('B06'))), /unrequested/u);
});

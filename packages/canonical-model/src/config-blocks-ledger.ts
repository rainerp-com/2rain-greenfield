/**
 * SAY-LEDGER: what the books ask of whatever a design lets reach them, as they
 * work today. First a posting rule: an action of any record type that books.
 * Every need stands in the code of the engine; the place is beside it. `step` is
 * `platform.posting_rule_step` (0210), `writer` the one writer of the journal,
 * `north_star_internal.ledger_write_entry`, `P` is
 * `packages/postgres-provider/src/posting-rule-step.ts`.
 *
 * What is stated was pressed on PostgreSQL (`config-ledger.proof.ts`). A rule
 * with a part that was not is “not known”, and `gapOf` says which part.
 */
import { ACCOUNT_KINDS } from './account-kinds.js';
import { keptTo } from './config-blocks-bills.js';
import {
  MATCHED,
  onceBegun,
  PAPER_LINE,
  REGISTERED,
  statedBooksAct,
  switchedOff,
} from './config-blocks-books.js';
import type { StatedAct } from './config-blocks-papers.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Need,
  type Statement,
  type Value,
  type Want,
  type Where,
} from './config-contract.js';
import { VALIDATION_NODE_VERSION } from './formula-validation.js';
import { guardRefusesState } from './document-posting.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const LEDGER = 'northstar.ledger';
const KIND = 'northstar.ledger:role.';
const effectOf = (op: Json) => op.effect as Json;
const nameOf = (design: unknown, id: string) =>
  `“${String(live(design, 'fields').find(({ fieldId }) => fieldId === id)?.label ?? id)}”`;
const linkName = (design: unknown, id: string) =>
  String(
    live(design, 'relations').find(({ relationId }) => relationId === id)
      ?.label ??
      live(design, 'entities').find(
        ({ entityId }) => entityId === linkedType(design, id),
      )?.label,
  );
/** The operation that runs this act of the ledger; none: no page has it. */
const operationOf = (design: unknown, act: string) =>
  live(design, 'operations').find(
    (op) =>
      target(effectOf(op).capability) === `${LEDGER}:capability.ledger_${act}`,
  );
const kindName = (roleId: string): string => {
  const names: Readonly<Record<string, string>> = ACCOUNT_KINDS;
  return `“${names[roleId.slice(KIND.length)] ?? roleId}”`;
};

/** The existing set-up key also covers an unambiguous choice. The writer
 * takes the named account first, otherwise the sole usable account. */
export const namedAccount = (roleId: string) => `account named for ${roleId}`;
const namedValue = (design: unknown, roleId: string): Value => {
  const page = operationOf(design, 'account_put');
  return {
    id: namedAccount(roleId),
    label: `an active account for ${kindName(roleId)}, either the one named or the only one available for this currency`,
    is: 'setUp',
    ...(page
      ? { page: String(page.label), permissionId: target(page.permission) }
      : {}),
  };
};

interface Rule {
  readonly rule: Json;
  /** It ended: it books nothing more, and what it booked stays held. */
  readonly ended: boolean;
  readonly entityId: string;
  /** Where a record stands that has been booked. */
  readonly posted: string;
  readonly machine: Json;
  readonly post: Json;
  readonly reverse: Json | undefined;
  /** The link of its lines to it, where the rule reads them. */
  readonly parent: string | undefined;
  /** The amounts it reads, on the record and on each line of it. */
  readonly own: readonly string[];
  readonly lines: readonly string[];
  readonly roles: readonly string[];
  /** The links to a record that an amount is booked for: a job. */
  readonly marks: readonly {
    readonly relationId: string;
    readonly entityId: string;
    readonly line: boolean;
  }[];
}
const linkedType = (design: unknown, id: unknown) =>
  target(
    live(design, 'relations').find(({ relationId }) => relationId === id)
      ?.targetEntity,
  );
const rulesOf = (design: unknown): readonly Rule[] =>
  rows(design, 'postingRules').flatMap((rule): Rule[] => {
    const entityId = String(rule.sourceTypeId);
    const machine = live(design, 'stateMachines').find(
      (one) => target(one.entity) === entityId,
    );
    const move = (id: unknown) =>
      rows(machine, 'transitions').find((one) => one.transitionId === id);
    const post = move(rule.postStepId);
    if (!machine || !post) return [];
    const legs = rows(rule, 'legs');
    const fields = (line: boolean) => [
      ...new Set(
        legs.flatMap(({ scope, amount }) => {
          const { kind, fieldId } = amount as Json;
          return kind !== 'balance' &&
            (kind === 'lineSum' || scope === 'line') === line
            ? [String(fieldId)]
            : [];
        }),
      ),
    ];
    return [
      {
        ...{ rule, entityId, machine, post, ended: rule.retired === true },
        posted: target(post.toState),
        reverse: move(rule.reverseStepId),
        ...{ own: fields(false), lines: fields(true) },
        parent:
          rule.lineRelationId === undefined
            ? undefined
            : String(rule.lineRelationId),
        roles: [...new Set(legs.map(({ roleId }) => String(roleId)))],
        marks: legs.flatMap(({ dimensionRelationId, scope }) =>
          dimensionRelationId === undefined
            ? []
            : [
                {
                  relationId: String(dimensionRelationId),
                  entityId: linkedType(design, dimensionRelationId),
                  line: scope === 'line',
                },
              ],
        ),
      },
    ];
  });
/** `currency_line_allowed`: kinds that take no other currency, of those a rule
 * may name. */
const KEPT_AT_HOME = ['prepaid_expense', 'fixed_asset', 'deferred_revenue'].map(
  (name) => KIND + name,
);
const MONEY = [`${KIND}cash`, `${KIND}undeposited_funds`];
/** Whatever works a value out: then all it is worked out from is held too. */
const workedOut = (design: unknown, id: string): boolean =>
  ['rollups', 'derivedTotals', 'derivedDecimals'].some((section) =>
    live(design, section).some((one) => one.fieldId === id),
  ) ||
  rows(design, 'logicBlocks').some((block) =>
    rows(block, 'uses').some((use) =>
      rows(use, 'sets').some((set) => set.fieldId === id),
    ),
  );
/** Why this rule is not stated; null: it is. What stands in a key of its own is
 * `open` below. */
const gapOf = (design: unknown, one: Rule): string | null => {
  if (
    one.marks.some(
      ({ entityId }) =>
        !rows(design, 'costObjects').some((job) => job.entityId === entityId),
    )
  )
    return 'It books an amount for a shop or another mark of the company, and nobody has pressed what that asks.';
  // `stock_finish_held_guard`, on `ledger_lines`: what was booked for a job may
  // be in the cost of goods already (stockFinish.costInStock).
  if (
    one.marks.length &&
    live(design, 'operations').some(
      ({ documentPosting }) =>
        (documentPosting as Json | undefined)?.gathers !== undefined,
    )
  )
    return 'It books an amount for a job, and what is made there goes into stock at its cost; what is in stock already cannot be taken from the job any more (stockFinish.costInStock), and nobody has pressed that.';
  const worked = [...one.own, ...one.lines].find((id) => workedOut(design, id));
  if (worked)
    return `${nameOf(design, worked)}, which it books, is worked out; what that is worked out from is held with it, and is not followed.`;
  // With the steps that a rule of the company adds to the action.
  const merged = mergedSteps(design);
  if (
    rows(merged, 'stateMachines')
      .flatMap((machine) => rows(machine, 'transitions'))
      .filter(({ transitionId }) =>
        [one.post, one.reverse].some((t) => t?.transitionId === transitionId),
      )
      .some((t) =>
        stepsOfMove(merged, t).some(
          ({ operationKind }) => operationKind === 'action',
        ),
      )
  )
    return 'Its action does something with an engine as well, and only one of them may book in one press.';
  return null;
};
const NODE = { schemaVersion: VALIDATION_NODE_VERSION } as const;
/** “This box is not below nothing”, as a check of a company would say it. */
const notBelowNothing = (fieldId: string) => ({
  ...{ ...NODE, kind: 'comparison' },
  operator: 'greaterThanOrEqual',
  left: { ...NODE, kind: 'field', fieldId, select: 'value' },
  right: {
    ...{ ...NODE, kind: 'literal' },
    scalar: {
      ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
      ...{ currency: null, unit: null },
    },
  },
});
/** The lines of a rule can be changed while it is booked: only where a company
 * opened that stage for editing, for the lines go with it. Then what is booked of
 * a line stays, and the rest does not. */
const openLines = (design: unknown, one: Rule): string | undefined =>
  one.parent !== undefined &&
  live(design, 'operations').some(
    ({ effect, precondition }) =>
      (effect as Json).kind === 'updateRecordEffect' &&
      target((effect as Json).entity) === one.entityId &&
      !(
        precondition &&
        guardRefusesState(precondition, stateFieldIdOf(one.machine), one.posted)
      ),
  )
    ? target(
        live(design, 'relations').find(
          ({ relationId }) => relationId === one.parent,
        )?.sourceEntity,
      )
    : undefined;
/** The operations that make this move, or do this to a record of the type. */
const movesOf = (design: unknown, transitionId: unknown) =>
  live(design, 'operations')
    .filter(
      (op) =>
        effectOf(op).kind === 'transitionStateEffect' &&
        target(effectOf(op).transition) === transitionId,
    )
    .map(({ operationId }) => String(operationId));
const writesOf = (design: unknown, entityId: string, ...kinds: string[]) =>
  live(design, 'operations')
    .filter(
      (op) =>
        kinds.includes(String(effectOf(op).kind)) &&
        target(effectOf(op).entity) === entityId,
    )
    .map(({ operationId }) => String(operationId));

/** Whether the books have begun is a setting; a rule books only once they have,
 * where a paper is issued all the same. Writer: ledger.booksNotStarted. */
export function statedLedgerAct(
  design: unknown,
  op: Json,
): StatedAct | undefined {
  const id = target(effectOf(op).transition);
  if (id === '') return statedBooksAct(design, op);
  const found = rulesOf(design).find(
    ({ post }) => String(post.transitionId) === id,
  );
  return found && !found.ended && gapOf(design, found) === null
    ? {
        inside: {
          contract: {
            ...{
              act: 'postingRule.post',
              label: String(op.label ?? 'Book it'),
            },
            ...{ always: [], ...onceBegun(design) },
            // `ledger_cost_target_sql`: whoever books for a job may read it.
            rights: found.marks.map(({ entityId }) => ({
              permissionId: target(
                live(design, 'queries').find(
                  ({ sourceEntity, queryType, readModel }) =>
                    queryType === 'get' &&
                    !readModel &&
                    target(sourceEntity) === entityId,
                )?.permission,
              ),
              to: 'inside' as const,
            })),
          },
          answers: [{ chosen: {} }],
        },
      }
    : undefined;
}

type Asked = { readonly actId: string; readonly need: Need };
type Ask = (
  refusal: string,
  says: string,
  want: Want,
  cure: string,
  more?: { readonly where?: Where; readonly whileIn?: readonly string[] },
) => void;
const asking =
  (into: Asked[], actIds: readonly string[]): Ask =>
  (refusal, says, want, cure, { where = OWN, whileIn } = {}) =>
    into.push(
      ...actIds.map((actId) => ({
        actId,
        need: {
          ...{ block: 'posting rule', says, where, want, cure, refusal },
          ...{ otherwise: 'refuse' as const, ...(whileIn && { whileIn }) },
        },
      })),
    );

/** What the action that books asks for: step, in its order, then the writer. An
 * amount of nothing books nothing, and then no account is asked for. */
function needsOfPost(design: unknown, one: Rule, ask: Ask): void {
  const { rule, own, lines, parent, roles } = one;
  const [day, currency] = [rule.dateFieldId, rule.currencyFieldId].map(
    String,
  ) as [string, string];
  const keeps = (
    refusal: string,
    says: string,
    cure: string,
    ...values: readonly string[]
  ) =>
    ask(refusal, says, keptTo(design, values, { kind: 'limit', values }), cure);
  // `ledger_business_day`, before anything is planned.
  ask(
    'calendar.undeclared',
    'it is compared with the day it is, by the business calendar of the company',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );
  for (const id of own) {
    const name = nameOf(design, id);
    ask(
      'postingRule.amountMissing',
      `${name} has to be filled in, because it is booked`,
      { kind: 'filled', value: id },
      `Make ${name} a must on the form.`,
    );
    // Beside a check of the company it is held against that check: together
    // they may leave no amount at all. An empty one is refused as well.
    const limit: Want = { kind: 'limit', values: [id] };
    ask(
      'postingRule.negativeAmount',
      `${name} may not be below nothing`,
      keptTo(design, [id], limit) === limit
        ? limit
        : { kind: 'holds', predicate: notBelowNothing(id), strict: true },
      'Type an amount of nothing or more.',
    );
    keeps(
      'postingRule.fractionalMinorUnit',
      `${name} may not have more decimals than its currency`,
      'Type it in whole cents.',
      id,
    );
  }
  for (const id of parent === undefined ? [] : lines) {
    const name = nameOf(design, id);
    ask(
      'postingRule.amountMissing',
      `every line needs a box for ${name}, because it is booked`,
      { kind: 'filled', value: id, asked: false },
      `Show ${name} on the lines.`,
      { where: { at: 'here', relationId: parent!, none: 'meets' } },
    );
    for (const [refusal, says, cure] of [
      ['amountMissing', 'has to be filled in on every line', 'Fill it in.'],
      ['negativeAmount', 'of a line may not be below nothing', 'Type more.'],
      [
        'fractionalMinorUnit',
        'of a line may not have more decimals than its currency',
        'Type it in whole cents.',
      ],
    ] as const)
      // What is typed on a line is not looked up there, only who has a say in it.
      ask(
        `postingRule.${refusal}`,
        `${name} ${says}`,
        keptTo(design, [id], { kind: 'limit', values: [] }),
        cure,
      );
  }
  if (
    rows(rule, 'legs').some(({ amount }) => (amount as Json).kind === 'balance')
  )
    keeps(
      'postingRule.negativeAmount',
      'what the other amounts leave may not be below nothing',
      'Let them not be more than the whole.',
      ...own,
    );
  for (const { relationId } of one.marks)
    ask(
      'ledger.costObjectUnavailable',
      `what “${linkName(design, relationId)}” names may not be put away`,
      keptTo(design, [relationId], { kind: 'limit', values: [] }),
      'Bring it back, or name another one.',
    );
  // With all amounts zero the writer never asks for the rule's start
  // date. An earlier rule can still be used for a zero amount.
  if (rule.switchedOn !== 'made')
    keeps(
      'postingRule.still',
      'a rule from an earlier design must be switched on before it can book any amount',
      'Ask the person who changes the rule to switch it on in Customize.',
      ...own,
    );
  if (rule.switchedOn === 'later')
    keeps(
      'postingRule.beforeSwitchedOn',
      `${nameOf(design, day)} must be on or after the day the rule was switched on in this company`,
      'Use this rule only for records dated from that day.',
      day,
    );
  for (const id of roles) {
    const kind = kindName(id);
    ask(
      'postingRule.roleUnmapped',
      `an active account for ${kind} has to take this currency`,
      { kind: 'filled', value: namedAccount(id) },
      'Add an account of this kind or switch one on.',
    );
    keeps(
      'postingRule.roleAmbiguous',
      `if several active accounts for ${kind} take this currency, the company must name one`,
      'Name the account to use in the books.',
    );
    keeps(
      'postingRule.roleSetAside',
      `an account for ${kind} set aside for amounts between your companies cannot be picked automatically`,
      'Name the account to use in the books.',
    );
    keeps(
      'postingRule.namedOff',
      `the account named for ${kind} must still be in use`,
      'Switch it on again or name another account.',
    );
    keeps(
      ...switchedOff('ledger.accountInactive', `the account used for ${kind}`),
    );
  }
  // Writer: the account that stock in the books posts to takes nothing else.
  if (roles.includes(`${KIND}accrued_liability`))
    keeps(
      'ledger.originClaimRequired',
      `the account for ${kindName(`${KIND}accrued_liability`)} may not be the one that stock posts to`,
      'Have another account named for that kind.',
    );
  // `bank_post_beside_line`: of whatever record is put on a line of the bank.
  keeps(...PAPER_LINE);
  for (const [refusal, says, cure] of [
    ['postingRule.forwardDate', 'may not be a day to come', 'Type today.'],
    [
      'ledger.closedBooks',
      'may not be in a month that is closed',
      'Type a day after it, or reopen the books.',
    ],
    [
      'ledger.beforeBooksStart',
      'may not be before the first day of the books',
      'Type that day or a later one.',
    ],
  ] as const)
    keeps(refusal, `${nameOf(design, day)} ${says}`, cure, day);
  keeps(
    'ledger.currencyNotSetUp',
    `${nameOf(design, currency)} has to be the money of the books, or one that is set up, with its rate`,
    'Choose the currency of the books, or set the other one up first.',
    currency,
  );
  keeps(
    'ledger.rateMissing',
    `another currency than that of the books needs its rate of ${nameOf(design, day)}`,
    'Type the rate of that day first.',
    currency,
  );
  // `currency_rate_for`, `currency_home_total`.
  keeps(
    'ledger.rateStale',
    `that rate may not be older than the company allows on ${nameOf(design, day)}`,
    'Type the rate of that day first.',
    currency,
  );
  keeps(
    'ledger.homeAmountZero',
    'in another currency it has to be worth a cent at least in the books',
    'Type a larger amount.',
    currency,
  );
  const kept = roles.filter((id) => KEPT_AT_HOME.includes(id));
  if (kept.length)
    keeps(
      'ledger.currencyKept',
      `what is booked on ${kept.map(kindName).join(' or ')} is booked in the money of the books alone`,
      'Choose the currency of the books.',
      currency,
    );
  // P, `requireRuleWorthRead`: the page shows it, and holds the yes to it.
  keeps(
    'postingRule.worthUnread',
    'in another currency whoever presses it reads first what it is worth in the books',
    'Open the record and press it there.',
    currency,
  );
  // `currency_account_takes`: only money and loans may say a currency.
  if (roles.some((id) => MONEY.includes(id) || id === `${KIND}loan`))
    keeps(
      'ledger.accountCurrency',
      'an account of the bank, a till or a loan takes its own currency alone',
      'Choose the currency of that account, or have another one named.',
      currency,
    );
}
/** What an entry on these can meet when it is taken back: \`bank_receipt_void_guard\`
 * and \`fixed_asset_source_guard\`, before the opposite is written. */
function needsOfReverse({ roles }: Rule, ask: Ask): void {
  ask(
    'calendar.undeclared',
    'the business calendar of the company says which day it is',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );
  const keeps = (refusal: string, says: string, cure: string) =>
    ask(refusal, says, { kind: 'limit', values: [] }, cure);
  // It has the day of what it takes back, and is never moved (writer).
  keeps(
    'ledger.closedBooks',
    'the month in which it was booked may not be closed',
    'Reopen the books first.',
  );
  if (roles.includes(`${KIND}undeposited_funds`))
    keeps(
      'bank.receiptDeposited',
      'money that was put into the bank with others has to come out of that deposit first',
      'Make the deposit void first.',
    );
  if (MONEY.some((id) => roles.includes(id))) {
    keeps(...MATCHED);
    keeps(
      'bank.entryFinishedReopen',
      'the bank month that shows it may not be finished',
      'Open that bank month again first, and take the match back.',
    );
  }
  if (roles.includes(`${KIND}fixed_asset`))
    for (const line of REGISTERED) keeps(...line);
}

/** What it books stays as it is until the action that takes it back: P,
 * `requirePostingRuleUnlocked`, and `refuseFrozenValueWrite` before it. */
function needsWhileBooked(design: unknown, one: Rule, all: Asked[]): void {
  const needs: Asked[] = [];
  heldBy(design, one, needs);
  // Of an ended rule only what it booked before is held, record by record
  // (`posting_rule_holds`): one that came later goes where it likes.
  all.push(
    ...needs.map(({ actId, need }) => ({
      actId,
      need: one.ended
        ? {
            ...need,
            says: `where the rule booked it before it ended: ${need.says}`,
            want: { kind: 'limit' as const, values: [] },
          }
        : need,
    })),
  );
}
function heldBy(design: unknown, one: Rule, needs: Asked[]): void {
  const { rule, entityId, posted, machine, post, reverse, parent } = one;
  const whileIn = [posted];
  const back = reverse
    ? `Do “${String(reverse.label)}” first.`
    : 'Give the rule an action that takes it back.';
  const held = [
    ...new Set([
      ...[rule.dateFieldId, rule.currencyFieldId].map(String),
      ...one.own,
      ...one.marks.flatMap(({ relationId, line }) => (line ? [] : relationId)),
    ]),
  ];
  const said = (id: string) =>
    one.marks.some(({ relationId }) => relationId === id)
      ? `“${linkName(design, id)}”`
      : nameOf(design, id);
  asking(needs, writesOf(design, entityId, 'updateRecordEffect'))(
    'postingRule.recordPosted',
    `what is booked (${held.map(said).join(', ')}) stays as it is`,
    { kind: 'limit', values: held, stays: true },
    back,
    { whileIn },
  );
  const never = (actIds: readonly string[], refusal: string, why: string) =>
    asking(needs, actIds)(refusal, why, { kind: 'never', why }, back, {
      whileIn,
    });
  never(
    writesOf(design, entityId, 'archiveRecordEffect'),
    'postingRule.recordPosted',
    'It is booked, and is not put away before that is taken back.',
  );
  // A link that is filled in later has an action of its own.
  never(
    live(design, 'operations')
      .filter(
        ({ effect }) =>
          (effect as Json).kind === 'setRelationEffect' &&
          held.includes(String((effect as Json).relationId)),
      )
      .map(({ operationId }) => String(operationId)),
    'postingRule.recordPosted',
    'It is booked for that one, and is not booked for another before it is taken back.',
  );
  for (const t of rows(machine, 'transitions'))
    if (target(t.fromState) === posted && t !== reverse)
      never(
        movesOf(design, t.transitionId),
        'postingRule.leftPosted',
        reverse
          ? `It is booked by “${String(post.label)}”, and only “${String(reverse.label)}” leads on from there.`
          : `It is booked by “${String(post.label)}”, and the rule names no action that takes it back.`,
      );
  if (parent === undefined) return;
  const line = target(
    live(design, 'relations').find(({ relationId }) => relationId === parent)
      ?.sourceEntity,
  );
  asking(
    needs,
    writesOf(
      design,
      line,
      ...['createRecordEffect', 'archiveRecordEffect'],
      ...(openLines(design, one) ? [] : ['updateRecordEffect']),
    ),
  )(
    'postingRule.recordPosted',
    'its lines are written only while the record is not booked',
    {
      kind: 'stage',
      stateIds: rows(machine, 'states')
        .map(({ stateId }) => String(stateId))
        .filter((id) => id !== posted),
    },
    back,
    { where: { at: 'linked', relationId: parent } },
  );
}

registerConfigBlock({
  block: 'posting rule',
  nature: {
    ...{ money: true, stock: false, givesRight: false },
    changed: { by: ['addPostingRule'], but: 'its two actions' },
    takenOff: { by: ['endPostingRule'], but: 'what it has booked already' },
  },
  reads: {
    postingRules: `retired switchedOn=made|later sourceTypeId lineRelationId postStepId reverseStepId
      dateFieldId currencyFieldId
      legs(scope=header|line roleId dimensionRelationId amount(kind=balance|field|lineSum fieldId))`,
    stateMachines: `entity@ref lifecycle=active|retired states(stateId)
      transitions(transitionId label fromState@ref toState@ref
        linkedSteps(operationKind=action|move))`,
    operations: `operationId label permission@ref precondition@guard
      effect:transitionStateEffect(transition@ref)
      effect:updateRecordEffect(entity@ref)
      effect:createRecordEffect(entity@ref)
      effect:archiveRecordEffect(entity@ref)
      effect:setRelationEffect(relationId)
      effect:registeredCapabilityEffect(capability@ref)`,
    logicBlocks: 'uses(sets(fieldId))',
    relations:
      'relationId label sourceEntity@ref targetEntity@ref lifecycle=active|retired',
    costObjects: 'entityId',
    entities: 'entityId label lifecycle=active|retired',
    queries: `queryType sourceEntity@ref permission@ref
      lifecycle=active|retired`,
  },
  // Read here only to see that it is there (`gapOf`).
  open: {
    'operations.documentPosting.gathers':
      'engine: goods that are made go into stock at the cost of the record they were made on',
  },
  quiet: {
    'where it stands, and its version': {
      postingRules: 'ruleId version legs(legId)',
    },
    'the compiler proves that both sides are equal': {
      postingRules: 'legs(side=credit|debit)',
    },
  },
  states: (design): Statement => {
    const needs: Asked[] = [];
    const values = new Map<string, Value>();
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const one of rulesOf(design)) {
      const { entityId, post, reverse, roles } = one;
      needsWhileBooked(design, one, needs);
      const line = openLines(design, one);
      if (line)
        open.push({
          ...{ block: 'posting rule', entityId: line },
          subject: `lines ${entityId}`,
          why: 'Its lines can be changed while it is booked; which of their figures stay then is not followed.',
        });
      const why = gapOf(design, one);
      if (why !== null) {
        open.push({
          ...{ block: 'posting rule', entityId, why },
          subject: `rule ${entityId}`,
        });
        continue;
      }
      if (one.ended) {
        // step reads the day of the company before it sees that it ended.
        asking(needs, movesOf(design, post.transitionId))(
          'calendar.undeclared',
          'it is compared with the day it is, by the business calendar of the company',
          { kind: 'filled', value: CALENDAR.id },
          'Have the business calendar of the company set up before anybody works there.',
        );
        if (reverse)
          needsOfReverse(
            one,
            asking(needs, movesOf(design, reverse.transitionId)),
          );
        continue;
      }
      for (const id of roles)
        values.set(namedAccount(id), namedValue(design, id));
      needsOfPost(
        design,
        one,
        asking(needs, movesOf(design, post.transitionId)),
      );
      if (reverse)
        needsOfReverse(
          one,
          asking(needs, movesOf(design, reverse.transitionId)),
        );
    }
    return { needs, open, values: [...values.values()] };
  },
});

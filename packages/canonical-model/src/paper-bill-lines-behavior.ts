/**
 * PICK-2: “bill the lines of a record”, taken apart, as the button
 * (`documentGenerations`, `target.kind: 'bill'`) works today: each line whole, in
 * shares, or what it took from stock. Nothing runs from here yet: tests alone
 * reach it, and it ends at the same press as ever. What stays with the engine are
 * its moments and guards: one press at a time for a record, the record and its
 * lines as they were read, one bill for a line (`consume_once`, and the claims of
 * shares and quantities), a customer that is still there, the amount that somebody
 * said yes to, the work it was started for, who may read what is told, and the
 * words that a person typed on a line that says the same again.
 *
 * Two contracts say it (`act-behavior.ts`). The PRESS has the choices of the
 * button. A PIECE is the record, or one line of it: which boxes are read, which it
 * cannot do without, and what is filled in. `billLinesOf` plans from what was read
 * which bill is filled, its lines, what each is marked with, which lines are taken
 * off, which wait on a draft because something else has to be put right first, and
 * what is not billed, and why. Tests hold all of it against the rows.
 *
 * What a button asks of a design stands in `config-blocks-bills.ts`. `billNotDescribed`
 * names what is open: clocked time, tax, rules of a button's own, a customer of each
 * line, a paper that prices its lines itself, goods that were credited, and a record
 * that two buttons bill. No record type, field or trade is known here.
 */
import {
  BehaviorRefusal,
  completeAct,
  type ActContract,
  type ActValue,
  type ChosenBehaviors,
} from './act-behavior.js';
import {
  billedShares,
  nextShare,
  percentText,
  sameShare,
  shareDescription,
  typedPercent,
  type NextShare,
  type ShareAnswer,
  type StoredShare,
} from './bill-share.js';
import { billStagesOf } from './bill-stages.js';
import type { Box, Fill, Needed } from './config-contract.js';
import {
  billableCents,
  billDeclarationDigest,
  billFenceKeys,
  docgenLineNumberFieldId,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationRelationLines,
  type DocumentGenerationTakenLines,
} from './document-generation.js';
import { cutAtWord, lineWords } from './line-words.js';
import { mustBeGiven } from './older-may-lack.js';
import type { FoundRecord, Held } from './paper-gather-behavior.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';
import { plainDecimal } from './taken-billing-words.js';

/** What the button says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** Where the name of a customer, or of a line, is cut. */
const NAME_LENGTH = 60;

/** The press: what its button chooses. */
export const PAPER_BILL_LINES: ActContract = {
  act: 'paper.billLines',
  label: 'Bill the lines of a record',
  values: {
    record: 'the record it is pressed on',
    read: 'the record as it was read',
    line: 'a line that comes to more than nothing and is on no bill yet',
    gone: 'a line that is taken off a draft, because it changed or went away',
    upTo: 'up to which percent a line is billed',
  },
  always: [
    {
      id: 'core',
      label: 'Billing',
      needs: [
        { value: 'record', refusal: SAID },
        { value: 'read', refusal: SAID },
      ],
      shows: [
        {
          value: 'gone',
          must: false,
          empty: 'every line stands as it was written',
          usedBy: 'core',
        },
      ],
      fills: [
        { value: 'record', with: 'thePage', from: [], mayFail: false },
        { value: 'read', with: 'thePage', from: [], mayFail: false },
      ],
      runs: ['reviews', 'oneDraft', 'marks'],
    },
  ],
  choices: [
    {
      id: 'billed',
      label: 'What is billed of a line',
      width: 'recordType',
      answers: [
        {
          id: 'whole',
          label: 'all of its amount, once',
          needs: [
            {
              value: 'line',
              refusal: SAID,
              neededWhen: [{ value: 'gone', filled: false }],
            },
          ],
          shows: [
            {
              value: 'line',
              must: false,
              empty: 'lines are taken off, and none is written',
              usedBy: 'core',
            },
          ],
        },
        {
          id: 'shares',
          label: 'a share of its amount, up to what is typed at the press',
          needs: [
            {
              value: 'upTo',
              refusal: SAID,
              neededWhen: [
                { value: 'line', filled: false },
                { value: 'gone', filled: false },
              ],
            },
            {
              value: 'line',
              refusal: SAID,
              neededWhen: [{ value: 'gone', filled: false }],
            },
          ],
          shows: [
            {
              value: 'line',
              must: false,
              empty: 'lines are taken off, and none is written',
              usedBy: 'core',
            },
            {
              value: 'upTo',
              must: false,
              empty: 'a share that is on a draft is billed as it was',
              usedBy: 'shares',
            },
          ],
          runs: ['shares'],
        },
        {
          id: 'taken',
          label: 'what it took from stock and has not given back',
          needs: [
            {
              value: 'line',
              refusal: SAID,
              neededWhen: [{ value: 'gone', filled: false }],
            },
          ],
          shows: [
            {
              value: 'line',
              must: false,
              empty: 'lines are taken off, and none is written',
              usedBy: 'core',
            },
          ],
          runs: ['stillOut', 'rounds'],
        },
      ],
    },
    {
      id: 'deposit',
      label: 'Whether a deposit that was agreed goes along',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'no' },
        { id: 'inStep', label: 'yes, in step with its line', runs: ['shares'] },
      ],
    },
    {
      id: 'total',
      label: 'Whether the total of a line is held against its price',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'told',
          label: 'yes, and a difference is told',
          runs: ['compares'],
        },
      ],
    },
    {
      id: 'earned',
      label: 'The day on which it was earned',
      width: 'recordType',
      answers: [
        { id: 'ofTheRecord', label: 'a day of the record' },
        { id: 'ofTheLine', label: 'a day of each line' },
        { id: 'press', label: 'the day of the press', runs: ['dayOfCompany'] },
        {
          id: 'taken',
          label: 'the day on which it was taken',
          runs: ['dayOfCompany'],
        },
      ],
    },
    {
      id: 'money',
      label: 'Which money it is in',
      width: 'recordType',
      answers: [
        { id: 'own', label: 'the one that stands on the record' },
        { id: 'fixed', label: 'always the same' },
      ],
    },
    {
      id: 'account',
      label: 'The account of its line',
      width: 'recordType',
      answers: [
        { id: 'ofTheBill', label: 'the one of the bill' },
        { id: 'said', label: 'one that the button says', runs: ['says'] },
        {
          id: 'chosen',
          label: 'by what is chosen on the line',
          runs: ['says'],
        },
      ],
    },
    {
      id: 'words',
      label: 'What its line says',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'nothing of its own' },
        { id: 'own', label: 'a text of the line', runs: ['words', 'names'] },
        {
          id: 'linked',
          label: 'the name and the code of what the line chose',
          runs: ['words', 'names'],
        },
        {
          id: 'ownElseLinked',
          label: 'its text, and where it has none that name',
          runs: ['words', 'names'],
        },
      ],
    },
    {
      id: 'copies',
      label: 'What else goes onto its line',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'nothing' },
        { id: 'some', label: 'a copy of some boxes', runs: ['copies'] },
      ],
    },
    {
      id: 'stages',
      label: 'In which stages it is billed',
      width: 'recordType',
      answers: [
        { id: 'allButOff', label: 'in all but those that call it off' },
        { id: 'named', label: 'in those that the button names' },
      ],
    },
    {
      id: 'holds',
      label: 'In which stages its lines stay on a draft',
      width: 'recordType',
      answers: [
        { id: 'asBilled', label: 'in those in which it is billed' },
        { id: 'named', label: 'in others too' },
      ],
    },
  ],
  programs: [
    ...['reviews', 'oneDraft', 'marks', 'shares', 'stillOut', 'rounds'],
    ...['compares', 'dayOfCompany', 'says', 'words', 'names', 'copies'],
  ],
  impossible: [
    {
      when: { billed: ['whole', 'taken'], deposit: ['inStep'] },
      because: 'a deposit is used in step with a share (`lines.share`)',
    },
    {
      when: { billed: ['whole', 'shares'], total: ['told'] },
      because: 'the amount of the line itself is what is billed',
    },
    {
      when: { billed: ['whole', 'shares'], earned: ['taken'] },
      because: 'nothing was taken',
    },
    {
      when: {
        billed: ['taken'],
        earned: ['ofTheRecord', 'ofTheLine', 'press'],
      },
      because: 'what was taken is earned on the day it was (`billProblem`)',
    },
    {
      when: { billed: ['taken'], words: ['own', 'linked', 'ownElseLinked'] },
      because: 'its line says how much was taken, and on which slip',
    },
  ],
};

type Lines = DocumentGenerationRelationLines | DocumentGenerationTakenLines;
type Goal = DocumentGenerationBillTarget & { readonly lines: Lines };

/** A button that bills: its answers, and the two pieces that are read. */
export interface LineBilling {
  readonly label: string;
  readonly goal: Goal;
  readonly chosen: ChosenBehaviors;
  readonly sourceEntityId: string;
  readonly record: {
    readonly contract: ActContract;
    readonly stageId: string;
    /** The stages in which it is billed; absent: it has none at all. */
    readonly billedIn?: readonly string[];
    readonly staysIn?: readonly string[];
    /** Called off, and no act brings it back: nothing more is billed. */
    readonly ended: readonly string[];
    /** Written into the mark, where the button says some. */
    readonly holds?: { readonly fieldId: string; readonly states: string[] };
    readonly fenced: readonly string[];
  };
  readonly line: { readonly entityId: string; readonly contract: ActContract };
  readonly paper: {
    readonly entityId: string;
    readonly customer: string;
    readonly money: string;
    readonly lineEntityId: string;
    readonly parentId: string;
    readonly amountId: string;
    readonly accountId?: string;
    readonly longest: (fieldId: string) => number;
  };
  readonly nameOf: (values: FoundRecord['values']) => string;
}

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const textOf = (value: unknown) =>
  value === undefined || value === null || value === ''
    ? undefined
    : String(value);
const fieldOf = (design: unknown, id: unknown) =>
  live(design, 'fields').find(({ fieldId }) => fieldId === id);
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const itemOf = (design: unknown, goal: DocumentGenerationBillTarget) =>
  live(design, 'openItems').find(
    ({ entityId }) => entityId === goal.documentEntityId,
  );

/** What is not said here of this button; null: nothing is left out. */
export function billNotDescribed(
  design: unknown,
  button: unknown,
): string | null {
  const {
    target: goal,
    sourceEntityId,
    operationId,
    rules,
  } = button as DocumentGenerationDeclaration;
  if (goal.kind !== 'bill') return goal.kind;
  const { lines } = goal;
  if (lines.kind === 'time') return 'clocked time';
  if (rules !== undefined) return 'rules of the button';
  if (lines.kind === 'relation' && lines.eachCustomer)
    return 'a customer of each line';
  const item = itemOf(design, goal);
  if (!item?.lines) return 'a paper that is no bill';
  const paper = goal.documentEntityId;
  if (
    lines.taxCode !== undefined ||
    live(design, 'documentTaxes').some((one) =>
      [one.openItemEntityId, one.entityId].includes(paper),
    )
  )
    return 'the tax of a line';
  if (
    live(design, 'derivedDecimals').some(
      ({ fieldId }) => fieldId === (item.lines as Json).amountFieldId,
    )
  )
    return 'a line that works out its own amount';
  if (
    live(design, 'documentGenerations').some(
      (one) =>
        one.operationId !== operationId &&
        one.sourceEntityId === sourceEntityId &&
        (one.target as Json).kind === 'bill',
    )
  )
    return 'two buttons that bill one record';
  if (
    lines.kind === 'taken' &&
    live(design, 'openItems').some(({ credits }) => {
      const credit = credits as Json | undefined;
      return (
        credit?.quantityFieldId !== undefined &&
        target(linkOf(design, credit.invoiceRelationId)?.targetEntity) === paper
      );
    })
  )
    return 'goods that were credited';
  if (
    goal.holdStateIds?.some((id) =>
      billStagesOf(design, sourceEntityId).some(
        (one) => one.id === id && one.cancelled,
      ),
    )
  )
    return 'lines that stay when the work is called off';
  return null;
}

const STAGE = 'stage';
const AMOUNT = 'amount';
const SHARE = 'share';
const PART = 'part';
const ACCOUNT = 'account';
const WORDS = 'words';
/** What the line of the bill cannot do without. */
const copyInto = (fieldId: string) => `${fieldId}, as it is copied`;

/** What a button that bills lines chooses, and what it reads of record and lines. */
export function lineBillingOf(design: unknown, button: unknown): LineBilling {
  const declared = button as DocumentGenerationDeclaration;
  const { label, target: said, sourceEntityId, gateStateIds } = declared;
  const more = billNotDescribed(design, button);
  if (said.kind !== 'bill' || more !== null)
    throw new TypeError(`“${label}” is not described: ${String(more)}`);
  const goal = said as Goal;
  const { lines, earned, currency } = goal;
  const item = itemOf(design, goal)!;
  const into = item.lines as { relationId: string; amountFieldId: string };
  const posting = live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === goal.documentEntityId,
  )?.counterRole as { lineRoleFieldId?: string } | undefined;
  const machine = live(design, 'stateMachines').find(
    (one) => target(one.entity) === sourceEntityId,
  );
  const lineEntityId = target(linkOf(design, lines.relationId)?.sourceEntity);
  const typeOf = (id: string) =>
    String(
      live(design, 'entities').find(({ entityId }) => entityId === id)?.label ??
        id,
    );
  const labelOf = (id: string) =>
    String(
      fieldOf(design, id)?.label ??
        typeOf(target(linkOf(design, id)?.targetEntity)),
    );
  const isNeverEmpty = (id: string) =>
    fieldOf(design, id)?.presence === 'required' ||
    linkOf(design, id)?.required === true;
  const earnedOn =
    earned.kind === 'field'
      ? target(fieldOf(design, earned.fieldId)?.entity) === lineEntityId
        ? 'line'
        : 'record'
      : undefined;
  const box = (value: string, empty: string): Box => ({
    ...{ value, empty, usedBy: 'piece' },
    must: isNeverEmpty(value),
  });
  const named = (ids: readonly string[]): Record<string, ActValue> =>
    Object.fromEntries(ids.map((id) => [id, labelOf(id)]));
  const piece = (
    what: string,
    values: Record<string, ActValue>,
    needs: Needed[],
    shows: Box[],
    fills: Fill[],
  ): ActContract => ({
    ...{ act: `paper.billLines/${what}`, label: `“${label}”`, choices: [] },
    values,
    always: [{ id: 'piece', label: `“${label}”`, needs, shows, fills }],
  });
  // ------------------------------------------------------------- the record
  const ofRecord = [
    goal.counterpartyRelationId,
    ...('fieldId' in currency ? [currency.fieldId] : []),
  ];
  const day = earned.kind === 'field' ? earned.fieldId : undefined;
  // ------------------------------------------------------------ and its lines
  const needs: Needed[] = [];
  const shows: Box[] = [];
  const fills: Fill[] = [];
  const values: Record<string, ActValue> = {
    [AMOUNT]: 'what of it is billed',
  };
  const once = (one: Box) => {
    values[one.value] ??= labelOf(one.value);
    if (!shows.some(({ value }) => value === one.value)) shows.push(one);
  };
  const filled = (value: string, says: string, by: string, from: string[]) => {
    values[value] = says;
    fills.push({ value, with: by, from, mayFail: true });
  };
  /** Of what comes to nothing no line is written, and it needs nothing more. */
  const billedAt = [{ value: AMOUNT, above: '0' }];
  const costs =
    lines.kind === 'taken' ? lines.priceFieldId : lines.amountFieldId;
  const notBilled = 'nothing of it is billed';
  once(box(costs, notBilled));
  if (lines.kind === 'taken') {
    values[PART] = 'what was taken for it and is still out';
    shows.push({ value: PART, must: false, empty: notBilled, usedBy: 'piece' });
    needs.push({ value: PART, refusal: SAID }, { value: costs, refusal: SAID });
    if (lines.totalFieldId)
      once(box(lines.totalFieldId, 'there is nothing to hold it against'));
  }
  const deposit =
    lines.kind === 'relation' ? lines.share?.depositFieldId : undefined;
  if (lines.kind === 'relation' && lines.share) {
    values[SHARE] = 'the share of it that is billed now';
    shows.push({
      ...{ value: SHARE, must: false, usedBy: 'piece' },
      empty: notBilled,
    });
    if (deposit) once(box(deposit, 'no deposit was agreed'));
  }
  filled(AMOUNT, 'what of it is billed', 'theAmount', [
    costs,
    ...(lines.kind === 'taken' ? [PART] : []),
    ...(values[SHARE] ? [SHARE] : []),
  ]);
  needs.push({
    ...{ value: AMOUNT, refusal: SAID, atLeast: '0' },
    neededWhen: [{ value: costs, filled: true }],
  });
  const { role } = lines;
  if (role && 'fieldId' in role) {
    once(box(role.fieldId, notBilled));
    filled(ACCOUNT, 'the account of what is chosen', 'theAccount', [
      role.fieldId,
    ]);
    needs.push({ value: ACCOUNT, refusal: SAID, neededWhen: billedAt });
  }
  if (earnedOn === 'line') {
    once(box(day!, notBilled));
    needs.push({ value: day!, refusal: SAID, neededWhen: billedAt });
  } else if (earnedOn === 'record') {
    // It stands on the record, and is missed on each line that is billed.
    filled(day!, labelOf(day!), 'dayOfTheRecord', []);
    needs.push({ value: day!, refusal: SAID, neededWhen: billedAt });
  }
  for (const { from, to } of lines.copy ?? []) {
    once(box(from, 'nothing is copied'));
    if (!mustBeGiven(fieldOf(design, to))) continue;
    filled(copyInto(to), labelOf(from), copyInto(to), [from]);
    needs.push({ value: copyInto(to), refusal: SAID, neededWhen: billedAt });
  }
  const words = lines.kind === 'relation' ? lines.words : undefined;
  if (words) {
    const from = [words.ownFieldId, words.link?.relationId].filter(
      (one) => one !== undefined,
    );
    for (const id of from)
      once(box(id, 'its line says something else, or nothing'));
    filled(WORDS, 'what its line says', 'theWords', from);
    if (mustBeGiven(fieldOf(design, words.toFieldId)))
      needs.push({ value: WORDS, refusal: SAID, neededWhen: billedAt });
  }
  // ------------------------------------------------------------ and its stages
  const stages = billStagesOf(design, sourceEntityId);
  const gate = gateStateIds?.length ? gateStateIds : undefined;
  const billedIn = !stages.length
    ? undefined
    : (gate ?? stages.filter((one) => !one.cancelled).map(({ id }) => id));
  const holds = goal.holdStateIds?.length ? goal.holdStateIds : gate;
  // Customize writes the stages of a gate down twice: that says nothing more.
  const holdsMore =
    goal.holdStateIds?.length &&
    (goal.holdStateIds.length !== gate?.length ||
      goal.holdStateIds.some((id) => !gate.includes(id)));
  const stageId = machine ? stateFieldIdOf(machine) : STAGE;
  const leadsOn = new Set(billedIn);
  for (let before = -1; before !== leadsOn.size;) {
    before = leadsOn.size;
    for (const move of rows(machine, 'transitions'))
      if (leadsOn.has(target(move.toState)))
        leadsOn.add(target(move.fromState));
  }
  // `nameColumn`: a line is called by its first text, in the order of its table.
  const called = live(design, 'fields')
    .filter(
      (one) =>
        target(one.entity) === lineEntityId &&
        (one.fieldType as Json).kind === 'textFieldType',
    )
    .map(({ fieldId }) => String(fieldId))
    .sort()[0];
  return {
    ...{ label, goal, sourceEntityId },
    chosen: {
      billed:
        lines.kind === 'taken' ? 'taken' : lines.share ? 'shares' : 'whole',
      deposit: deposit ? 'inStep' : 'none',
      total: lines.kind === 'taken' && lines.totalFieldId ? 'told' : 'no',
      earned:
        earned.kind === 'taken'
          ? 'taken'
          : earnedOn === 'line'
            ? 'ofTheLine'
            : earnedOn === 'record'
              ? 'ofTheRecord'
              : 'press',
      money: 'fieldId' in currency ? 'own' : 'fixed',
      account: !role ? 'ofTheBill' : 'fieldId' in role ? 'chosen' : 'said',
      words: !words
        ? 'none'
        : !words.link
          ? 'own'
          : words.ownFieldId
            ? 'ownElseLinked'
            : 'linked',
      copies: lines.copy?.length ? 'some' : 'none',
      stages: gate ? 'named' : 'allButOff',
      holds: holdsMore ? 'named' : 'asBilled',
    },
    record: {
      contract: piece(
        'record',
        { [STAGE]: 'the stage in which it is billed', ...named(ofRecord) },
        [STAGE, ...ofRecord].map((value) => ({ value, refusal: SAID })),
        ofRecord.map((value) => ({ value, must: isNeverEmpty(value) })),
        [{ value: STAGE, with: 'theStage', from: [], mayFail: true }],
      ),
      stageId,
      ...(billedIn ? { billedIn } : {}),
      ...((holds ?? billedIn) ? { staysIn: holds ?? billedIn! } : {}),
      ended: stages
        .filter(({ id, cancelled }) => cancelled && !leadsOn.has(id))
        .map(({ id }) => id),
      ...(holds ? { holds: { fieldId: stageId, states: [...holds] } } : {}),
      fenced: billFenceKeys(goal, earnedOn === 'record', false),
    },
    line: {
      entityId: lineEntityId,
      contract: piece('line', values, needs, shows, fills),
    },
    paper: {
      entityId: goal.documentEntityId,
      customer: String(item.counterpartyRelationId),
      money: String(item.currencyFieldId),
      lineEntityId: target(linkOf(design, into.relationId)?.sourceEntity),
      parentId: into.relationId,
      amountId: into.amountFieldId,
      ...(posting?.lineRoleFieldId
        ? { accountId: posting.lineRoleFieldId }
        : {}),
      longest: (id) =>
        Number(
          (fieldOf(design, id)?.fieldType as Json | undefined)?.maximumLength,
        ),
    },
    // `briefName`: one without a name is called by its number.
    nameOf: (found) => {
      const number = textOf(found[docgenLineNumberFieldId(lineEntityId)]);
      const name = [
        ...((called && textOf(found[called])) ?? `Line ${number ?? ''}`.trim()),
      ];
      return name.length > NAME_LENGTH
        ? `${name.slice(0, NAME_LENGTH - 1).join('')}…`
        : name.join('');
    },
  };
}

// ------------------------------------------------------------- at the press

/** What one line of a slip took, and how much of it did not come back. */
export interface TakenPart {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: string;
  /** The line it was taken for. */
  readonly lineId: string;
  readonly slip: string;
  readonly unit: string;
  readonly ware: string;
  readonly out: string;
  /** The day of the company on which it was taken. */
  readonly day: string;
}
/** A line of a bill that holds one of the record, and is not released. */
export interface HeldPart extends Held {
  /** Whom that bill is for now, and in which money. */
  readonly customer: string;
  readonly money: string;
  /** What was written down of the record then. */
  readonly kept: readonly { readonly key: string; readonly value?: string }[];
  readonly share?: StoredShare;
  /** The line of the slip, as it was, and how much of it was billed. */
  readonly taken?: {
    readonly recordId: string;
    readonly revision: string;
    readonly quantity: string;
  };
}
/** What the act has to know; each is read once, as the person who presses. */
export interface ReadForBilling {
  readonly record: FoundRecord;
  readonly lines: readonly FoundRecord[];
  readonly held: readonly HeldPart[];
  /** What was typed: up to which percent, by the line. */
  readonly typed?: ReadonlyMap<string, string>;
  readonly taken: () => Promise<readonly TakenPart[]>;
  /** What the lines take from stock: link of the ware, how many, and the unit. */
  readonly stock?: {
    readonly ware: string;
    readonly quantity: string;
    readonly unit?: string;
    /** Whether the goods of this line come from stock at all. */
    readonly isStocked: (lineId: string) => Promise<boolean>;
  };
  readonly linked: (
    relationId: string,
    recordId: string,
  ) => Promise<FoundRecord>;
  /** The customer as it is called on its page. */
  readonly customerName: (recordId: string) => Promise<string | undefined>;
  /** The day it is for the company. */
  readonly today: () => Promise<string>;
}
export interface BilledLineMark {
  /** Of a share the last part is its own line, which is new: `{line}`. */
  readonly supplyKey: string;
  readonly company: string;
  readonly customer: string;
  readonly money: string;
  readonly sources: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly revision: string;
  }[];
  readonly earned: string;
  readonly once: true;
  readonly holds?: { readonly fieldId: string; readonly states: string[] };
  readonly kept: readonly { readonly key: string; readonly value?: string }[];
  readonly digest: string;
  /** Which part of the line it takes: percents, and amounts in cents. */
  readonly share?: Readonly<Record<string, string>>;
  /** How much of what a slip took, and what that comes to in cents. */
  readonly claim?: Readonly<Record<string, string>>;
}
export interface BilledLine {
  readonly recordId: string;
  readonly values: Readonly<Record<string, string>>;
  readonly mark: BilledLineMark;
}
export type NotBilledWhy =
  | 'billed'
  | 'comesToNothing'
  | 'billedSoFar'
  | 'noShareTyped'
  | 'notFromStock'
  | 'anotherWare';
export interface LinesBilled {
  /** The draft that is filled: one that holds lines of this record, or a new one
   * with these values. Nothing is written where there is no line. */
  readonly paper?:
    | { readonly recordId: string }
    | { readonly values: Readonly<Record<string, string>> };
  readonly lines: readonly BilledLine[];
  readonly takenOff: readonly string[];
  readonly stays: readonly string[];
  /** Out of date, and left where they are until what is refused is put right. */
  readonly waits: readonly string[];
  readonly notBilled: readonly {
    readonly recordId: string;
    readonly why: NotBilledWhy;
  }[];
  readonly refused: readonly {
    readonly recordId: string;
    readonly value: string;
  }[];
  /** Lines whose total is another one than their number times their price. */
  readonly told: readonly string[];
}

const inCents = (cents: bigint) => {
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
const AMOUNT_IN_CENTS = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/u;
/** An amount as a whole number of cents; what has more places is none. */
function centsOf(value: string | undefined): bigint | undefined {
  const found = AMOUNT_IN_CENTS.exec(value ?? '');
  return found
    ? BigInt(`${found[1]!}${found[2]!}${(found[3] ?? '').padEnd(2, '0')}`)
    : undefined;
}
const same = (one: string | undefined, other: string | undefined) =>
  (one ?? '') === (other ?? '') ||
  (one !== undefined &&
    other !== undefined &&
    plainDecimal(one) === plainDecimal(other));
/** Whether the one number is more than the other, whatever their places. */
function isMore(one: string, other: string): boolean {
  const scale = Math.max(
    ...[one, other].map((text) => text.split('.')[1]?.length ?? 0),
  );
  const [a, b] = [one, other].map((text) => {
    const [front, back = ''] = text.split('.');
    return BigInt(front! + back.padEnd(scale, '0'));
  }) as [bigint, bigint];
  return a > b;
}

const cell = ({ values }: FoundRecord, id: string) => textOf(values[id]);

/** The box that a share is refused for. */
const shareLacks = (
  { lines }: Goal,
  why: Extract<ShareAnswer, { kind: 'refused' }>['why'],
) =>
  why === 'aboveWhole' || why === 'belowBilled'
    ? 'upTo'
    : why === 'overbilled'
      ? (lines as DocumentGenerationRelationLines).amountFieldId
      : (lines as DocumentGenerationRelationLines).share!.depositFieldId!;

/** Everything that the standalone bill-lines press writes, worked out from
 * what was read, or the first thing that stops it, before anything is written.
 * It omits zero-amount lines; compound internal draft-and-issue paths may
 * retain informational zero lines and are outside this description. */
export async function billLinesOf(
  billing: LineBilling,
  read: ReadForBilling,
): Promise<LinesBilled> {
  const { goal, chosen, paper } = billing;
  const { lines: how, currency } = goal;
  const { record } = read;
  const company = record.company!;
  const own = (id: string) => textOf(record.values[id]);
  const digest = billDeclarationDigest(goal);
  const stage = own(billing.record.stageId);
  const isIn = (stages: readonly string[] | undefined) =>
    stages === undefined || stages.includes(stage ?? '');
  const kept = billing.record.fenced.map((key) => {
    const value = key === '$company' ? company : own(key);
    return { key, ...(value === undefined ? {} : { value }) };
  });
  const share = how.kind === 'relation' ? how.share : undefined;
  const byId = new Map(read.lines.map((one) => [one.recordId, one]));
  const parts = how.kind === 'taken' ? await read.taken() : [];
  const partById = new Map(parts.map((one) => [one.recordId, one]));
  const upTo = new Map<string, bigint>();
  for (const [lineId, text] of read.typed ?? []) {
    const typed = typedPercent(text);
    if ('problem' in typed)
      throw new BehaviorRefusal(SAID, 'upTo', typed.problem);
    upTo.set(lineId, typed.upTo);
  }
  const notBilled: LinesBilled['notBilled'][number][] = [];
  const refused: LinesBilled['refused'][number][] = [];
  const told: string[] = [];
  const stays: string[] = [];
  const takenOff: string[] = [];

  // What of each line is billed by now, and what the next share of it is.
  const sharesOf = (lineId: string, issued: boolean) =>
    read.held.filter(
      (one) => one.share && one.recordId === lineId && one.issued === issued,
    );
  const next = new Map<string, ShareAnswer>();
  for (const line of share ? read.lines : []) {
    const agreedMinor = centsOf(
      cell(line, (how as DocumentGenerationRelationLines).amountFieldId),
    );
    const billed = billedShares(
      sharesOf(line.recordId, true).map((one) => one.share!),
    );
    const drafted = billedShares(
      sharesOf(line.recordId, false).map((one) => one.share!),
    );
    const asked =
      upTo.get(line.recordId) ??
      (drafted.percent ? billed.percent + drafted.percent : undefined);
    if (asked === undefined) next.set(line.recordId, { kind: 'none' });
    else if (agreedMinor !== undefined && agreedMinor > 0n)
      next.set(
        line.recordId,
        nextShare(
          {
            ...{ agreedMinor, upTo: asked },
            depositMinor: share!.depositFieldId
              ? (centsOf(cell(line, share!.depositFieldId)) ?? null)
              : null,
          },
          billed,
        ),
      );
  }

  // The lines that are on a bill by now: they stay, go, or are written anew.
  const covered = new Set<string>();
  const staysOn = new Set<string>();
  const cameBack = new Set<string>();
  /** Out of date. `waits`: its bill cannot be issued with it as it is. */
  const stale = new Map<string, { lineId: string; waits: boolean }>();
  /** The drafts of this record, by whom they are for and in which money. */
  const drafts = new Map<string, HeldPart>();
  for (const one of read.held) {
    const line = byId.get(one.recordId);
    const unitId = one.taken?.recordId ?? one.recordId;
    const part = partById.get(unitId);
    const returned =
      one.taken !== undefined && isMore(one.taken.quantity, part?.out ?? '0');
    if (one.issued) {
      if (one.share) continue;
      covered.add(unitId);
      if (returned) cameBack.add(one.recordId);
      continue;
    }
    if (one.onDraft) drafts.set(one.paperId, one);
    if (!line || !isIn(billing.record.staysIn)) {
      takenOff.push(one.lineId);
      // Of a line that is gone, what was taken for it is still told.
      if (line) covered.add(unitId);
      continue;
    }
    if (returned && !isMore(part?.out ?? '0', '0')) {
      takenOff.push(one.lineId);
      continue;
    }
    const shown = one.onDraft && one.there;
    const moved =
      one.revision !== line.revision ||
      returned ||
      (one.taken !== undefined && one.taken.revision !== part?.revision) ||
      one.kept.some(({ key, value }) =>
        kept.some((now) => now.key === key && now.value !== value),
      ) ||
      !one.asWritten;
    if (
      moved ||
      !shown ||
      (one.taken !== undefined && !same(one.taken.quantity, part?.out)) ||
      one.kept.length !== kept.length ||
      one.kept.some(({ key }, k) => key !== kept[k]!.key) ||
      (one.share &&
        !sameShare(one.share, next.get(one.recordId) ?? { kind: 'none' })) ||
      one.digest !== digest
    )
      stale.set(unitId, {
        lineId: one.lineId,
        waits: (moved || !shown) && !returned,
      });
    else {
      covered.add(unitId);
      stays.push(one.lineId);
      staysOn.add(one.recordId);
    }
  }

  // What is open: lines, or what was taken for them.
  const open: { readonly line: FoundRecord; readonly part?: TakenPart }[] = [];
  const refuse = (recordId: string, value: string) =>
    refused.push({ recordId, value });
  if (how.kind === 'relation') {
    for (const line of read.lines)
      if (!covered.has(line.recordId)) open.push({ line });
      else if (!staysOn.has(line.recordId))
        notBilled.push({ recordId: line.recordId, why: 'billed' });
  } else {
    for (const part of parts) {
      if (covered.has(part.recordId) || !isMore(part.out, '0')) continue;
      const line = byId.get(part.lineId);
      if (!line || cell(line, read.stock!.ware) !== part.ware)
        notBilled.push({ recordId: part.recordId, why: 'anotherWare' });
      else if (cameBack.has(line.recordId)) refuse(line.recordId, 'line');
      else if (
        read.stock!.unit &&
        cell(line, read.stock!.unit) !== undefined &&
        cell(line, read.stock!.unit) !== part.unit
      )
        refuse(line.recordId, read.stock!.unit);
      else open.push({ line, part });
    }
    for (const line of read.lines) {
      if (
        !(await read.stock!.isStocked(line.recordId)) &&
        !parts.some(
          (one) => one.lineId === line.recordId && isMore(one.out, '0'),
        )
      )
        notBilled.push({ recordId: line.recordId, why: 'notFromStock' });
    }
  }

  // The record is asked once there is something to bill, and where it is over.
  let says: Record<string, unknown> = {};
  let asked = true;
  if (open.length || billing.record.ended.includes(stage ?? ''))
    try {
      says = await completeAct(
        billing.record.contract,
        {},
        Object.fromEntries(
          billing.record.contract.always[0]!.shows!.map(({ value }) => [
            value,
            record.values[value],
          ]),
        ),
        {
          theStage: () =>
            isIn(billing.record.billedIn) ? (stage ?? 'none') : undefined,
        },
      );
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      refuse(record.recordId, error.value);
      asked = false;
    }
  const customer = textOf(says[goal.counterpartyRelationId]);
  const money =
    'code' in currency ? currency.code : textOf(says[currency.fieldId]);

  const made: BilledLine[] = [];
  for (const { line, part } of asked ? open : []) {
    const { recordId } = line;
    const answer = next.get(recordId);
    if (answer?.kind === 'refused') {
      refuse(recordId, shareLacks(goal, answer.why));
      continue;
    }
    if (answer?.kind === 'none') {
      notBilled.push({
        recordId,
        why:
          upTo.has(recordId) || sharesOf(recordId, true).length
            ? 'billedSoFar'
            : 'noShareTyped',
      });
      continue;
    }
    // The rest of a line goes to whom, and in the money, that it was billed in.
    const before = answer ? sharesOf(recordId, true) : [];
    const elsewhere = before.some((one) => one.money !== money)
      ? 'code' in currency
        ? 'upTo'
        : currency.fieldId
      : before.some((one) => one.customer !== customer)
        ? goal.counterpartyRelationId
        : undefined;
    if (elsewhere !== undefined) {
      refuse(recordId, elsewhere);
      continue;
    }
    const written = await oneLine(billing, read, line, part, answer);
    if (written.refused) {
      refuse(recordId, written.refused.value);
      continue;
    }
    if (written.cents === undefined || written.cents === 0n) {
      notBilled.push({ recordId, why: 'comesToNothing' });
      continue;
    }
    if (part && how.kind === 'taken' && how.totalFieldId) {
      const total = centsOf(cell(line, how.totalFieldId));
      const all = billableCents(
        cell(line, read.stock!.quantity) ?? '0',
        cell(line, how.priceFieldId)!,
      );
      if (total !== undefined && total !== all && !told.includes(recordId))
        told.push(recordId);
    }
    made.push({
      recordId,
      values: {
        [paper.amountId]: inCents(written.cents),
        ...written.values,
      },
      mark: {
        supplyKey: keyOf(billing, record.recordId, recordId, part, answer),
        ...{ company, customer: customer!, money: money!, once: true, digest },
        sources: [
          {
            entityId: billing.line.entityId,
            ...{ recordId, revision: line.revision },
          },
          ...(part
            ? [
                {
                  ...{ entityId: part.entityId, recordId: part.recordId },
                  revision: part.revision,
                },
              ]
            : []),
        ],
        earned: part?.day ?? written.earned ?? (await read.today()),
        ...(billing.record.holds ? { holds: billing.record.holds } : {}),
        kept,
        ...(answer ? { share: shareOf(recordId, answer) } : {}),
        ...(part
          ? {
              claim: {
                quantityLineId: part.recordId,
                originLineId: recordId,
                quantity: plainDecimal(part.out),
                amountMinor: String(written.cents),
              },
            }
          : {}),
      },
    });
  }

  // While one of them stands no line is written; what has to go, goes.
  const stopped = refused.length > 0;
  const waits: string[] = [];
  for (const one of stale.values())
    (stopped && one.waits ? waits : takenOff).push(one.lineId);
  const lines = stopped ? [] : made;
  if (!lines.length && !takenOff.length && stopped)
    throw new BehaviorRefusal(
      SAID,
      refused[0]!.value,
      'A line of this record cannot be billed.',
    );
  await completeAct(
    PAPER_BILL_LINES,
    chosen,
    {
      ...{ line: lines[0]?.recordId, gone: takenOff[0] },
      ...(share ? { upTo: [...(read.typed?.values() ?? [])][0] } : {}),
    },
    { thePage: () => record.recordId },
  );
  const [draft] = [...drafts.values()]
    .filter((one) => one.customer === customer && one.money === money)
    .map(({ paperId }) => paperId)
    .sort();
  return {
    ...(lines.length
      ? {
          paper: draft
            ? { recordId: draft }
            : {
                values: {
                  [paper.customer]: customer!,
                  [paper.money]: money!,
                  ...(await nameOfDraft(
                    billing,
                    read,
                    customer!,
                    money!,
                    lines,
                  )),
                },
              },
        }
      : {}),
    ...{ lines, takenOff, stays, waits, notBilled, refused, told },
  };
}

/** What one line comes to and says, or the first thing it cannot do without. */
async function oneLine(
  { goal, line: { contract }, paper, nameOf }: LineBilling,
  read: ReadForBilling,
  line: FoundRecord,
  part: TakenPart | undefined,
  answer: NextShare | undefined,
): Promise<{
  readonly cents?: bigint;
  readonly earned?: string;
  readonly values?: Readonly<Record<string, string>>;
  readonly refused?: BehaviorRefusal;
}> {
  const { lines: how, earned } = goal;
  const own = (id: string) => cell(line, id);
  const words = how.kind === 'relation' ? how.words : undefined;
  const linked = async (relationId: string, fieldId: string) => {
    const to = own(relationId);
    return to === undefined
      ? undefined
      : textOf((await read.linked(relationId, to)).values[fieldId]);
  };
  try {
    const values = await completeAct(
      contract,
      {},
      {
        ...Object.fromEntries(
          contract.always[0]!.shows!.map(({ value }) => [
            value,
            line.values[value],
          ]),
        ),
        ...(part ? { [PART]: part.out } : {}),
        ...(answer ? { [SHARE]: percentText(answer.percent) } : {}),
      },
      {
        theAmount: () => {
          const cents = answer
            ? answer.minor
            : how.kind === 'taken'
              ? own(how.priceFieldId) === undefined
                ? undefined
                : billableCents(part!.out, own(how.priceFieldId)!)
              : centsOf(own(how.amountFieldId));
          return cents === undefined ? undefined : inCents(cents);
        },
        theAccount: () =>
          how.role && 'fieldId' in how.role
            ? how.role.map.find(
                ({ optionId }) =>
                  optionId === own((how.role as { fieldId: string }).fieldId),
              )?.roleId
            : undefined,
        dayOfTheRecord: () =>
          earned.kind === 'field'
            ? read.record.values[earned.fieldId]
            : undefined,
        theWords: async () =>
          words &&
          lineWords(
            {
              own: words.ownFieldId && own(words.ownFieldId),
              ...(words.link && {
                name: await linked(
                  words.link.relationId,
                  words.link.nameFieldId,
                ),
                code:
                  words.link.codeFieldId &&
                  (await linked(words.link.relationId, words.link.codeFieldId)),
              }),
            },
            paper.longest(words.toFieldId),
          ),
        ...Object.fromEntries(
          (how.copy ?? []).map(({ from, to }) => [
            copyInto(to),
            () => line.values[from],
          ]),
        ),
      },
    );
    const amount = textOf(values[AMOUNT]);
    const role = how.role;
    const account =
      role && ('roleId' in role ? role.roleId : textOf(values[ACCOUNT]));
    const says = textOf(values[WORDS]);
    const describe =
      how.kind === 'taken' ? how.describeFieldId : how.share?.describeFieldId;
    const about =
      describe === undefined
        ? undefined
        : part
          ? [
              ...`${[plainDecimal(part.out), part.unit].filter(Boolean).join(' ')} · ${part.slip}`,
            ]
              .slice(0, paper.longest(describe))
              .join('')
          : answer &&
            shareDescription(
              nameOf(line.values),
              answer,
              paper.longest(describe),
            );
    const given: Record<string, string | undefined> = {
      ...Object.fromEntries(
        (how.copy ?? []).map(({ from, to }) => [to, own(from)]),
      ),
      ...(paper.accountId ? { [paper.accountId]: account } : {}),
      ...(words ? { [words.toFieldId]: says } : {}),
      ...(describe ? { [describe]: about } : {}),
    };
    return {
      ...(amount === undefined
        ? {}
        : { cents: BigInt(amount.replace('.', '')) }),
      ...(earned.kind === 'field'
        ? { earned: textOf(values[earned.fieldId])! }
        : {}),
      values: Object.fromEntries(
        Object.entries(given).flatMap(([key, value]) =>
          value === undefined ? [] : [[key, value] as const],
        ),
      ),
    };
  } catch (error) {
    if (error instanceof BehaviorRefusal) return { refused: error };
    throw error;
  }
}

/** `billKey`: a line is billed once on a kind of bill, a share by its own line,
 * and what was taken once whatever bill it is on. */
function keyOf(
  { goal, sourceEntityId }: LineBilling,
  recordId: string,
  lineId: string,
  part: TakenPart | undefined,
  answer: NextShare | undefined,
): string {
  const { relationId } = goal.lines;
  return JSON.stringify(
    part
      ? ['$taken', sourceEntityId, relationId, recordId, lineId, part.recordId]
      : [
          ...[sourceEntityId, relationId, goal.documentEntityId],
          ...[recordId, lineId],
          ...(answer ? ['share:{line}'] : []),
        ],
  );
}
const shareOf = (
  lineId: string,
  { from, percent, agreedMinor, minor, deposit }: NextShare,
): Readonly<Record<string, string>> => ({
  shareLineId: lineId,
  ...{ shareFrom: percentText(from), sharePercent: percentText(percent) },
  ...{ shareAgreedMinor: String(agreedMinor), shareMinor: String(minor) },
  ...(deposit
    ? {
        shareDepositAgreedMinor: String(deposit.agreedMinor),
        shareDepositMinor: String(deposit.minor),
      }
    : {}),
});

/** `draftName`: a button that says what its lines are also names a new draft: for
 * whom, how much, and on which day. */
async function nameOfDraft(
  { goal, paper, chosen }: LineBilling,
  read: ReadForBilling,
  customer: string,
  money: string,
  lines: readonly BilledLine[],
): Promise<Readonly<Record<string, string>>> {
  const into = goal.draftNameFieldId;
  if (chosen.words === 'none' || into === undefined) return {};
  const cents = lines.reduce(
    (sum, { values }) => sum + BigInt(values[paper.amountId]!.replace('.', '')),
    0n,
  );
  const called = (await read.customerName(customer))?.replace(/\s+/gu, ' ');
  const name = [
    ...(called?.trim() ? [cutAtWord(called.trim(), NAME_LENGTH)] : []),
    `${money} ${inCents(cents)} on ${await read.today()}`,
  ].join(' · ');
  return name.length <= paper.longest(into) ? { [into]: name } : {};
}

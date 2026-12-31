/**
 * FACTS-1: the two facts an action may wait for beyond the record itself, as
 * Customize, the Builder's form and the assistant offer them, all from
 * `record-fact.ts`: the records that link here, and a count of the lines.
 * FORM-GAPS-1: and a text one action asks for, such as a reason.
 */
import {
  bankedLinksOf,
  type BankedLink,
} from '../../canonical-model/src/bank-matched.js';
import { z } from 'zod';

import {
  agreeingLinksOf,
  agreeKey,
  oneLinksOf,
  type AgreeingLinks,
  type OneLink,
} from '../../canonical-model/src/linked-record-facts.js';
import {
  MOST_DAYS_UNCHANGED,
  type MoveConditionDefinition,
} from '../../canonical-model/src/move-condition.js';
import {
  drafterLinkedHas,
  draftedLinkedHas,
  LINKED_HAS_GUIDANCE,
  linkedHasCondition,
  linkedHasSentence,
  offeredLinkedHas,
  type LinkedHasRequirement,
} from './linked-has-draft.js';
import type { LinkedHasOffer } from '../../canonical-model/src/linked-has-schema.js';
import {
  linkedHasOffers,
  type LinkedHasSeen,
} from '../../canonical-model/src/linked-has.js';
import {
  boundPlanOf,
  placePlansOf,
} from '../../canonical-model/src/place-plan.js';
import {
  WORDS_AGREED_GUIDANCE,
  wordsParts,
  wordsRequirement,
  type WordsAgreedRequirement,
} from './words-agreed-draft.js';
import { writableIn } from '../../canonical-model/src/given-text.js';
import {
  changeablePlacesOf,
  type ChangeablePlace,
} from '../../canonical-model/src/field-changed.js';
import {
  givenNumbersOf,
  givenTextsOf,
  lineCountsOf,
  linkedHereBy,
  lineListsOf,
  sameableOf,
  linkedHereOf,
  MAX_LINKED_HERE,
  type LineCount,
  type LineList,
  type LinkedHere,
  type SameableParts,
} from '../../canonical-model/src/record-fact.js';

const id = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);

/** Every record that links to this one is in one of these stages. */
export const LinkedHereRequirement = z.strictObject({
  kind: z.literal('linkedHereIn'),
  /** The other record type's link (relation ID) to this one. */
  link: id,
  /** The link is one of its lines: the stage is that of the record a line
   * stands on. Closed for a signed-in owner until its own review. */
  throughLines: z.literal(true).optional(),
  /** Stage labels of that other record type. */
  states: z.array(label).min(1).max(12),
  /** A record nothing links to may still move. */
  whenNone: z.literal('allow').optional(),
  /** EVERY-LINKED-1: and it stays so while the record is finished. */
  stays: z.literal(true).optional(),
});
/** Nothing is left of what this count of the lines measures. */
export const CountedRequirement = z.strictObject({
  kind: z.literal('countedInFull'),
  /** The count (progress measure ID) of a line table of the type. */
  count: id,
});
/** A text of the record is filled in, for this one action alone. */
export const TextGivenRequirement = z.strictObject({
  kind: z.literal('textGiven'),
  /** A text field (field ID) of the type itself. */
  field: id,
});
/** SMALL-GAPS-275: the record this one links to is still there. */
export const LinkedActiveRequirement = z.strictObject({
  kind: z.literal('linkedActive'),
  /** A link (relation ID) of the type itself. */
  link: id,
  /** And one line of the linked record has all of these answers. */
  line: z
    .strictObject({
      lines: id,
      answers: z
        .array(z.strictObject({ field: id, answer: label }))
        .min(1)
        .max(4),
    })
    .optional(),
});
/** SMALL-GAPS-275: what the linked record names is what this record names. */
export const LinksAgreeRequirement = z.strictObject({
  kind: z.literal('linksAgree'),
  /** The link to the record in between, its own link, and this record's. */
  link: id,
  theirs: id,
  own: id,
  /** And at every save that sets or changes one of the two. */
  saves: z.literal(true).optional(),
});
/** JOB-GAPS-276: a number or an amount is filled in, for this one action. */
export const NumberGivenRequirement = z.strictObject({
  kind: z.literal('numberGiven'),
  /** An optional number or amount (field ID) of the type itself. */
  field: id,
});
/** JOB-GAPS-276: a named list of the record has at least one line. */
export const HasLineRequirement = z.strictObject({
  kind: z.literal('hasLine'),
  /** A line table of the type (the line's link to the record). */
  lines: id,
});
/** BANK-MATCH-1: the bank showed what linked records booked. */
export const BankMatchedRequirement = z.strictObject({
  kind: z.literal('bankMatched'),
  /** The link (relation ID) with the record type that books. */
  link: id,
});
/** BILL-FIRST-1: no other record of the type says the same. */
export const NoOtherRequirement = z.strictObject({
  kind: z.literal('noOther'),
  /** Texts, dates and links (field and relation IDs) that together say it. */
  same: z.array(id).min(1).max(8),
  /** Stage labels of the type in which another one counts. */
  states: z.array(label).min(1).max(12),
});
/** PAY-FILE-1: a field was not changed in the last so many days. */
export const UnchangedRequirement = z.strictObject({
  kind: z.literal('unchangedFor'),
  /** The link (relation ID) to the record it stands on; absent, the record
   * itself. */
  link: id.optional(),
  /** A field, or a link, of that record: by its name or its ID. */
  field: id,
  days: z.int().min(1).max(MOST_DAYS_UNCHANGED),
});
/** ROUTES-3: the work plan at a place that goes by this record type holds. */
export const PlanHoldsRequirement = z.strictObject({
  kind: z.literal('planHolds'),
  /** The record type that is gone to (entity ID). */
  plan: id,
});
export type RecordFactRequirement =
  | z.infer<typeof UnchangedRequirement>
  | z.infer<typeof LinkedHasRequirement>
  | z.infer<typeof NoOtherRequirement>
  | z.infer<typeof PlanHoldsRequirement>
  | z.infer<typeof LinkedActiveRequirement>
  | z.infer<typeof LinksAgreeRequirement>
  | z.infer<typeof NumberGivenRequirement>
  | z.infer<typeof HasLineRequirement>
  | z.infer<typeof BankMatchedRequirement>
  | z.infer<typeof LinkedHereRequirement>
  | z.infer<typeof CountedRequirement>
  | z.infer<typeof TextGivenRequirement>;
type RecordFactDefinition = Extract<
  MoveConditionDefinition,
  {
    kind:
      | 'linkedHereIn'
      | 'countedInFull'
      | 'textGiven'
      | 'linkedActive'
      | 'linksAgree'
      | 'hasLine'
      | 'bankMatched'
      | 'unchangedFor'
      | 'noOther'
      | 'linkedHas'
      | 'planHolds';
  }
>;

/** What a record type offers; absent where it has none. */
export interface RecordFactOffers {
  readonly linkedHere?: readonly (LinkedHere & {
    /** EVERY-LINKED-1: they can be kept so on a finished record. */
    readonly stays?: true;
  })[];
  readonly counts?: readonly LineCount[];
  /** SMALL-GAPS-275: its links to one record, and pairs that can be compared. */
  readonly activeLinks?: readonly OneLink[];
  readonly agreeing?: readonly AgreeingLinks[];
  /** Its texts an action can ask for. */
  readonly texts?: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  /** Its numbers and amounts an action can ask for. */
  readonly numbers?: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  /** Its lists, one of which an action can need a line in. */
  readonly lists?: readonly LineList[];
  /** BANK-MATCH-1: its links with what books on accounts with statements. */
  readonly banked?: readonly BankedLink[];
  /** BILL-FIRST-1: by what another record can be told to say the same. */
  readonly sameable?: SameableParts;
  /** PAY-FILE-1: the fields it can be asked of whether they were changed. */
  readonly changeable?: readonly ChangeablePlace[];
  /** OUTSIDE-1-A3: record types one of which can have to name it. */
  readonly namers?: readonly LinkedHasOffer[];
  /** ROUTES-3: the record types gone to by it, whose plan can have to hold. */
  readonly plans?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
}
export function recordFactOffers(
  source: unknown,
  entityId: string,
  canStay: (sourceEntityId: string) => boolean = () => false,
  seen?: LinkedHasSeen,
): RecordFactOffers {
  const linkedHere = linkedHereOf(source, entityId).map((from) =>
    !from.throughLines && canStay(from.sourceEntityId)
      ? { ...from, stays: true as const }
      : from,
  );
  const counts = lineCountsOf(source, entityId);
  const texts = givenTextsOf(source, entityId);
  const activeLinks = oneLinksOf(source, entityId);
  const agreeing = agreeingLinksOf(source, entityId);
  const numbers = givenNumbersOf(source, entityId);
  const lists = lineListsOf(source, entityId);
  const sameable = sameableOf(source, entityId);
  const banked = bankedLinksOf(source, entityId);
  const changeable = changeablePlacesOf(source, entityId);
  const namers = linkedHasOffers(source, entityId, seen);
  const plans = placePlansOf(source).flatMap((one) => {
    const plan = boundPlanOf(source, one.entityId);
    return plan?.tripEntityId === entityId
      ? [{ entityId: plan.entityId, label: plan.label }]
      : [];
  });
  return {
    ...(changeable.length ? { changeable } : {}),
    ...(namers.length ? { namers } : {}),
    ...(sameable?.parts.length ? { sameable } : {}),
    ...(activeLinks.length ? { activeLinks } : {}),
    ...(agreeing.length ? { agreeing } : {}),
    ...(linkedHere.length ? { linkedHere } : {}),
    ...(counts.length ? { counts } : {}),
    ...(texts.length ? { texts } : {}),
    ...(numbers.length ? { numbers } : {}),
    ...(lists.length ? { lists } : {}),
    ...(banked.length ? { banked } : {}),
    ...(plans.length ? { plans } : {}),
  };
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;

/** The condition as the design holds it, or why it cannot be asked. */
export function recordFactCondition(
  source: unknown,
  entityId: string,
  type: string,
  requires: RecordFactRequirement,
  otherwise: 'refuse' | 'warn',
  /** The action, by its label and the stage it leaves. */
  move: {
    readonly action: string;
    readonly from: string;
    readonly stage: string;
  },
): RecordFactDefinition | string {
  if (requires.kind === 'linkedHas')
    return linkedHasCondition(source, entityId, type, requires, otherwise);
  if (requires.kind === 'noOther') {
    const known = sameableOf(source, entityId);
    if (!known)
      return `${type} records are not told apart by company and stage.`;
    if (otherwise === 'warn')
      return `Another ${type} that says the same is refused, never only warned about.`;
    const parts = requires.same.map((wanted) =>
      known.parts.find((one) => one.id === wanted),
    );
    const states = requires.states.map((wanted) =>
      known.states.find((one) => same(one.label, wanted)),
    );
    if (parts.some((one) => !one))
      return `${type} has no such text, date or link. It has: ${known.parts.map((one) => one.label).join(', ')}.`;
    if (states.some((one) => !one))
      return `${type} has no such stage. Its stages are: ${known.states.map((one) => one.label).join(', ')}.`;
    return {
      kind: 'noOther',
      fieldIds: parts.flatMap((one) => (one!.on === 'link' ? [] : [one!.id])),
      relationIds: parts.flatMap((one) =>
        one!.on === 'link' ? [one!.id] : [],
      ),
      stateIds: [...new Set(states.map((one) => one!.id))],
      otherwise,
    };
  }
  if (requires.kind === 'bankMatched')
    return bankedLinksOf(source, entityId).some(
      (one) => one.relationId === requires.link,
    )
      ? { kind: 'bankMatched', relationId: requires.link, otherwise }
      : `${type} has no such link with a record type that books on an account with statements.`;
  if (requires.kind === 'unchangedFor') {
    const places = changeablePlacesOf(source, entityId);
    const place = places.find((one) => one.relationId === requires.link);
    if (!place)
      return requires.link === undefined
        ? `${type} has no field that people fill in and can read.`
        : `${type} has no link "${requires.link}" to one record that people can read.`;
    const found = place.fields.filter(
      (one) =>
        one.fieldId === requires.field || same(one.label, requires.field),
    );
    if (found.length !== 1)
      return found.length
        ? `${place.label} has more than one “${requires.field}”. Name it by its ID.`
        : `${place.label} has no field “${requires.field}” that a person fills in. It has: ${place.fields.map((one) => one.label).join(', ')}.`;
    return {
      kind: 'unchangedFor',
      ...(requires.link ? { relationId: requires.link } : {}),
      fieldId: found[0]!.fieldId,
      days: requires.days,
      otherwise,
    };
  }
  if (requires.kind === 'planHolds')
    return boundPlanOf(source, requires.plan)?.tripEntityId === entityId
      ? { kind: 'planHolds', planEntityId: requires.plan, otherwise }
      : `No work plan at a place goes by ${type}.`;
  if (requires.kind === 'hasLine')
    return lineListsOf(source, entityId).some(
      (one) => one.relationId === requires.lines,
    )
      ? { kind: 'hasLine', relationId: requires.lines, otherwise }
      : `${type} has no such list of lines.`;
  if (requires.kind === 'textGiven' || requires.kind === 'numberGiven') {
    const number = requires.kind === 'numberGiven';
    const text = (number ? givenNumbersOf : givenTextsOf)(
      source,
      entityId,
    ).find((one) => one.fieldId === requires.field);
    if (!text)
      return `${type} has no ${number ? 'number or amount' : 'text'} "${requires.field}" that may be empty and that an action could ask for. Add one first.`;
    if (otherwise === 'warn')
      return `“${move.action}” on ${type} either needs “${text.label}” or it does not. A warning cannot ask for it.`;
    return writableIn(source, entityId, move.from)
      ? { kind: 'textGiven', fieldId: text.fieldId, otherwise }
      : `“${move.action}” leaves “${move.stage}”, where a ${type} cannot be edited, so nobody could write “${text.label}” there. Let ${type} be edited in “${move.stage}” first.`;
  }
  if (requires.kind === 'linkedActive') {
    const link = oneLinksOf(source, entityId).find(
      (one) => one.relationId === requires.link,
    );
    if (!link)
      return `${type} has no link "${requires.link}" to one record that people can read.`;
    const { line } = requires;
    if (!line)
      return { kind: 'linkedActive', relationId: link.relationId, otherwise };
    const table = link.lines.find((one) => one.relationId === line.lines);
    if (!table) return `${link.label} has no such lines with a choice.`;
    const answers: { fieldId: string; value: string }[] = [];
    for (const { field, answer } of line.answers) {
      const choice = table.choices.find((one) => one.fieldId === field);
      const option = choice?.options.find((one) => same(one.label, answer));
      if (!choice || !option)
        return choice
          ? `${choice.label} has no answer "${answer}". Its answers are: ${choice.options.map((one) => one.label).join(', ')}.`
          : `${table.label} has no such choice.`;
      if (answers.some((one) => one.fieldId === choice.fieldId))
        return `Ask for one answer of ${choice.label}.`;
      answers.push({ fieldId: choice.fieldId, value: option.id });
    }
    return {
      kind: 'linkedActive',
      relationId: link.relationId,
      line: { relationId: table.relationId, answers },
      otherwise,
    };
  }
  if (requires.kind === 'linksAgree') {
    if (requires.saves && otherwise === 'warn')
      return `A save is refused or it is not. Let “${move.action}” be refused too, or leave the save out.`;
    return agreeingLinksOf(source, entityId).some(
      (one) =>
        one.through.relationId === requires.link &&
        one.theirs.relationId === requires.theirs &&
        one.own.relationId === requires.own,
    )
      ? {
          kind: 'linksAgree',
          relationId: requires.link,
          theirRelationId: requires.theirs,
          ownRelationId: requires.own,
          ...(requires.saves ? { saves: requires.saves } : {}),
          otherwise,
        }
      : `These links of ${type} do not lead to records of one type, so they cannot be compared.`;
  }
  if (requires.kind === 'countedInFull')
    return lineCountsOf(source, entityId).some(
      (one) => one.measureId === requires.count,
    )
      ? { kind: 'countedInFull', measureId: requires.count, otherwise }
      : `Nothing counts the lines of ${type} in that way.`;
  const from = linkedHereOf(source, entityId).find(
    (one) => one.relationId === requires.link,
  );
  if (!from)
    return `No record type with stages links to ${type} through "${requires.link}".`;
  if (Boolean(from.throughLines) !== Boolean(requires.throughLines))
    return from.throughLines
      ? `What names ${type} there is a line. Say that the stage of the record it stands on is asked: ${from.label}.`
      : `What links to ${type} there has stages of its own: ${from.label}. Its own stage is asked, not that of a record above it.`;
  if (from.throughLines && requires.stays)
    return `What a line of ${from.label} says cannot be kept so on a finished ${type}. Leave that out.`;
  const stateIds: string[] = [];
  for (const wanted of requires.states) {
    const state = from.states.find((one) => same(one.label, wanted));
    if (!state)
      return `${from.label} has no stage "${wanted}". Its stages are: ${from.states.map((one) => one.label).join(', ')}.`;
    if (!stateIds.includes(state.id)) stateIds.push(state.id);
  }
  return {
    kind: 'linkedHereIn',
    relationId: from.relationId,
    ...(from.throughLines && { throughLines: true as const }),
    stateIds,
    ...(requires.whenNone ? { whenNone: requires.whenNone } : {}),
    ...(requires.stays ? { stays: requires.stays } : {}),
    otherwise,
  };
}

/** EVERY-LINKED-1: said wherever the rule stays, for lines and linked ones. */
export const staysSentence = (type: string, linked: string): string =>
  `And it stays so: while a ${type} is in the stage this leads to, or in one it can only come to from there, a ${linked} record that is not can no longer be added, reopened, brought back or linked to it, by anybody. The refusal says that the ${type} is finished, also to a person who may not read it. Take the ${type} back first. One that was open before can still be corrected and finished.`;

/** FORM-GAPS-1: how a text is asked for, in one wording for the form, the
 * approver and the assistant. */
export const TEXT_GIVEN_WORDS =
  'The person writes it on the record first, then makes the action; a text written there before counts too. Only this action asks for it: another action into the same stage does not. It is asked wherever the action is made: on the page, from a list or a board, as a step of another action, or by the assistant. Where the record can still be edited in the stage the action leads to, the text can be changed or emptied afterwards.';
/** SMALL-GAPS-275: "What the Machine names as Customer is the Customer of this
 * Job", for the form, the approver and the assistant. */
export const agreeWords = (type: string, links: AgreeingLinks) =>
  `the ${links.theirs.label} of its ${links.through.label} is its own ${links.own.label}` +
  (type ? ` (${type})` : '');
/** JOB-GAPS-276: the same for a number or an amount, such as a price. */
export const NUMBER_GIVEN_WORDS =
  'The person fills it in on the record first, then makes the action; 0 counts as filled in. Only this action asks for it: another action into the same stage does not. It is asked wherever the action is made: on the page, from a list or a board, as a step of another action, or by the assistant. Where the record can still be edited in the stage the action leads to, the figure can be changed or emptied afterwards.';
export const PLAN_HOLDS_WORDS =
  'It is worked out when the action is made, by the work plan at a place: times are estimates in a straight line. What is changed afterwards is not looked at again. A person who may not read all it rests on is told only that something is in the way.';
/** The sentence the form, the assistant and the approver read. */
export function recordFactSentence(
  source: unknown,
  entityId: string,
  type: string,
  moves: string,
  condition: RecordFactDefinition,
): string {
  const ends =
    condition.otherwise === 'warn'
      ? 'warns the person, who may still confirm,'
      : 'is refused';
  if (condition.kind === 'linkedHas')
    return linkedHasSentence(source, entityId, type, moves, condition);
  if (condition.kind === 'noOther') {
    const known = sameableOf(source, entityId);
    const said = [...condition.fieldIds, ...condition.relationIds].map(
      (one) =>
        `“${known?.parts.find(({ id: part }) => part === one)?.label ?? one}”`,
    );
    return `${moves} on ${type} is refused while another ${type} of the same company says the same in ${said.length <= 1 ? said[0]! : `${said.slice(0, -1).join(', ')} and ${said.at(-1)!}`} and is ${either(condition.stateIds.map((state) => known?.states.find((one) => one.id === state)?.label ?? state))}. An archived one counts too. Capitals and spaces make no difference. While one of these is empty it is refused as well, because nobody can tell then. Which other one it is, is told only to a person who may read it. It is asked wherever the action is made, also when two people do it at the same moment.`;
  }
  if (condition.kind === 'bankMatched') {
    const link = bankedLinksOf(source, entityId).find(
      (one) => one.relationId === condition.relationId,
    );
    const label = link?.label ?? 'record';
    return `${moves} on ${type} ${ends} until the bank has shown ${link?.here ? `the money of every ${label} that links to it` : `the money of its ${label}`}: what it booked on accounts with statements is matched with lines of the bank, or the deposit that took it there is. Without any ${label} it ${condition.otherwise === 'warn' ? 'warns' : 'is refused'} too. It is looked at when the action is made: a match can still be undone afterwards.`;
  }
  if (condition.kind === 'unchangedFor') {
    const place = changeablePlacesOf(source, entityId).find(
      (one) => one.relationId === condition.relationId,
    );
    const field =
      place?.fields.find((one) => one.fieldId === condition.fieldId)?.label ??
      condition.fieldId;
    return `${moves} on ${type} ${ends} while “${field}” of ${condition.relationId ? `its ${place?.label ?? 'linked record'}` : `the ${type} itself`} was changed in the last ${condition.days === 1 ? 'day' : `${String(condition.days)} days`}. ${UNCHANGED_WORDS}${condition.relationId ? ` A ${type} that links to none is not affected.` : ''}`;
  }
  if (condition.kind === 'planHolds')
    return `${moves} on ${type} ${ends} while the order and times of its “${boundPlanOf(source, condition.planEntityId)?.label ?? condition.planEntityId}” do not hold, or something they rest on is not filled in. ${PLAN_HOLDS_WORDS}`;
  if (condition.kind === 'hasLine')
    return `${moves} on ${type} ${ends} while it has no line under “${lineListsOf(source, entityId).find((one) => one.relationId === condition.relationId)?.label ?? 'its lines'}”. An archived line does not count. This is looked at when the action is made: the last line can still be archived afterwards where the ${type} can be edited.`;
  if (condition.kind === 'textGiven') {
    const number = givenNumbersOf(source, entityId).find(
      (one) => one.fieldId === condition.fieldId,
    );
    return `${moves} on ${type} is refused while “${number?.label ?? givenTextsOf(source, entityId).find((one) => one.fieldId === condition.fieldId)?.label ?? condition.fieldId}” on the record is empty. ${number ? NUMBER_GIVEN_WORDS : TEXT_GIVEN_WORDS}`;
  }
  if (condition.kind === 'linkedActive') {
    const link = oneLinksOf(source, entityId).find(
      (one) => one.relationId === condition.relationId,
    );
    const table = link?.lines.find(
      (one) => one.relationId === condition.line?.relationId,
    );
    const asked = (condition.line?.answers ?? []).map(({ fieldId, value }) => {
      const choice = table?.choices.find((one) => one.fieldId === fieldId);
      return `${choice?.label ?? fieldId} is ${choice?.options.find((one) => one.id === value)?.label ?? value}`;
    });
    return `${moves} on ${type} ${ends} while what its ${link?.label ?? 'link'} leads to is archived, or was merged into another record${asked.length ? `, or has no ${table?.label ?? 'line'} where ${asked.join(' and ')}` : ''}. A ${type} that links to none is not affected. It is looked at only when the action is made.`;
  }
  if (condition.kind === 'linksAgree') {
    const links = agreeingLinksOf(source, entityId).find(
      (one) =>
        one.through.relationId === condition.relationId &&
        one.theirs.relationId === condition.theirRelationId &&
        one.own.relationId === condition.ownRelationId,
    );
    const [through, theirs, own] = [
      links?.through.label ?? 'linked record',
      links?.theirs.label ?? 'link',
      links?.own.label ?? 'link',
    ];
    return `${moves} on ${type} ${ends} unless the ${theirs} of its ${through} is the same record as its own ${own}. A ${type} without a ${own}, or without a ${through}, is not affected; one whose ${through} has no ${theirs} is.${condition.saves ? ` The same is asked whenever a ${type} is saved with one of its two links new or changed, by hand, from a file, by the assistant or by a button: it is refused and nothing is saved. A ${type} where the two differ already can still be edited.` : ' A save is not looked at.'}`;
  }
  if (condition.kind === 'countedInFull') {
    const count = lineCountsOf(source, entityId).find(
      (one) => one.measureId === condition.measureId,
    );
    return `${moves} on ${type} ${ends} while something on its ${count?.linesLabel ?? 'lines'} is not yet counted by ${count?.countedBy ?? 'the count'}. What is left is named only to a person who may read all that decides it. For anybody else it counts as not finished, so ${condition.otherwise === 'warn' ? 'they are always warned' : 'they cannot do this'}. A ${type} without any line ${ends} too.`;
  }
  const from = linkedHereBy(source, entityId, condition);
  const linked = from?.label ?? 'a linked record';
  const wanted = either(
    condition.stateIds.map(
      (state) => from?.states.find((one) => one.id === state)?.label ?? state,
    ),
  );
  if (from?.throughLines)
    return `${moves} on ${type} ${ends} while a record of ${linked} that names it is not ${wanted}: the stage is that of the record the line stands on. Which ones is told only to a person who may read them. A ${type} that no line names ${condition.whenNone ? 'is not affected' : `${ends} too`}. An archived line or record is not looked at.${condition.otherwise === 'refuse' ? ` With more than ${String(MAX_LINKED_HERE)} such records it is refused. This is looked at when the action is made: a line can still be added afterwards.` : ''}`;
  return `${moves} on ${type} ${ends} while a ${linked} record that links to it is not ${wanted}. Which ones is told only to a person who may read them. A ${type} that no ${linked} record links to ${condition.whenNone ? 'is not affected' : `${ends} too`}. An archived one is not looked at.${condition.otherwise === 'refuse' ? ` With more than ${String(MAX_LINKED_HERE)} that are not archived it is refused.${condition.stays ? ` ${staysSentence(type, linked)}` : ` This is looked at when the action is made: a ${linked} record can still be added or reopened afterwards.`}` : ''}`;
}

/** PAY-FILE-1: what is told, in one wording for the form, the approver and the
 * assistant. */
export const UNCHANGED_WORDS =
  'The person reads who changed it and when, also where they may not read the field itself; what it was and what it is now is not said. A name is told only to a person who may read that record type. A record that was made with the value has not been changed; a first value on a record that was there before, and an emptied one, count.';

/** What the assistant may choose, by listed IDs. */
export const DRAFTER_RECORD_FACTS = {
  /** Or: at least one record of a listed type names it. */
  linkedHas: drafterLinkedHas.optional(),
  /** Or: every record that links here is in one of the listed stages (IDs). */
  linkedHereIn: z
    .strictObject({
      link: id,
      states: z.array(id).min(1).max(12),
      whenNone: z.literal('allow').optional(),
      stays: z.literal(true).optional(),
    })
    .optional(),
  /** Or: a listed count of its lines has nothing left. */
  countedInFull: id.optional(),
  /** Or: a listed text of the record, such as a reason, is filled in. */
  textGiven: id.optional(),
  /** Or: what a listed link leads to is not archived. */
  linkedActive: LinkedActiveRequirement.omit({ kind: true }).optional(),
  /** Or: a listed comparison of two links (its key) holds. */
  linksAgree: z
    .strictObject({
      compare: z.string().min(1).max(560),
      saves: z.literal(true).optional(),
    })
    .optional(),
  /** Or: a listed number or amount of the record, such as a price. */
  numberGiven: id.optional(),
  /** Or: these very words are agreed to, by whoever makes the action. */
  wordsAgreed: z.strictObject(wordsParts).optional(),
  /** Or: a listed list of the record has at least one line. */
  hasLine: id.optional(),
  /** Or: the bank showed what records behind a listed link booked. */
  bankMatched: id.optional(),
  /** Or: a field (by its name) was not changed in the last so many days. */
  unchangedFor: UnchangedRequirement.omit({ kind: true }).optional(),
  /** Or: no other record of the type says the same in these listed parts. */
  noOther: z
    .strictObject({
      same: z.array(id).min(1).max(8),
      states: z.array(id).min(1).max(12),
    })
    .optional(),
  /** Or: a listed work plan at a place holds. */
  planHolds: id.optional(),
} as const;

export const RECORD_FACT_GUIDANCE =
  'For a listed record type that other record types with stages link to, linkedHereIn (link and states, both by their listed IDs) makes the action wait until every record that links to it is in one of those stages ("Close the job only when every visit is finished"); a record nothing links to is refused too unless whenNone is allow. stays true, only where the list says it can stay so and never with warn, also refuses to add or reopen an unfinished one on the record once it is finished. countedInFull with a listed count makes it wait until nothing on its lines is left to count ("Close the order only when everything is delivered"). Only an action can look at either: no list filter, printed document or formula. textGiven with a listed text field (add an optional text first if there is none) makes this one action need that text, for example a reason: refuse only, never warn. ' +
  TEXT_GIVEN_WORDS +
  ' linkedActive with a listed link refuses the action once the record behind it is archived; line (lines, answers by field and label) also asks for a listed line of it ("the customer must still have an active Customer role"). linksAgree with a listed comparison refuses it unless both links lead to the same record ("only the customer\'s own machine"); saves true asks the same at every save.' +
  ' numberGiven does the same with a listed number or amount, such as a price ("an extra without a price is not sent"). hasLine with a listed list of lines makes the action wait until that list has at least one line that is not archived ("an extra without a task is not sent"). planHolds with a listed plan makes it wait until all that the plan checks holds ("nobody leaves overloaded or too late"). bankMatched with a listed link waits until the bank showed the money of what is linked. noOther (same: listed texts, dates and links; states: listed stages of the type itself) refuses the action while another record of the type says the same and is in one of those stages ("the same supplier invoice is never booked twice"): name every stage in which the other one was already dealt with, also a stage for one that was made void or done by hand.' +
  ' unchangedFor (field: the name of a field a person fills in; days; link: a listed active link when the field stands on the linked record, else leave it out) refuses the action, or with warn names it, while that field was changed in the last days ("warn before paying when the supplier\'s bank account was changed in the last 14 days"). It alone can also stand on the Issue of a document that the books post. ' +
  UNCHANGED_WORDS +
  LINKED_HAS_GUIDANCE +
  WORDS_AGREED_GUIDANCE;

/** The offers of one record type, as a line of the assistant's list. */
export const offeredRecordFacts = (target: RecordFactOffers): string =>
  `${offeredLinkedHas(target.namers)}${target.banked ? `. bankMatched ${target.banked.map((one) => `${one.relationId} "${one.label}"`).join(', ')}` : ''}${target.activeLinks?.length ? `. linkedActive for ${target.activeLinks.map((one) => `${one.relationId} "${one.label}"${one.lines.map((t) => ` (line ${t.relationId}: ${t.choices.map((c) => `${c.fieldId} ${c.options.map((o) => o.label).join('/')}`).join(', ')})`).join('')}`).join(', ')}` : ''}${target.agreeing?.length ? `. linksAgree compare ${target.agreeing.map((one) => `${agreeKey(one)} "${agreeWords('', one)}"`).join('; ')}` : ''}${target.linkedHere?.length ? `. Linked here (linkedHereIn is possible) ${target.linkedHere.map((from) => `${from.relationId} from ${from.label}${from.stays ? ' (stays is possible)' : ''}: stages ${from.states.map((one) => `${one.id} "${one.label}"`).join(', ')}`).join('; ')}` : ''}${target.counts?.length ? `. Counts of its lines (countedInFull is possible) ${target.counts.map((count) => `${count.measureId} "${count.linesLabel} counted by ${count.countedBy}"`).join(', ')}` : ''}${target.texts?.length ? `. Texts an action can ask for (textGiven is possible) ${target.texts.map((text) => `${text.fieldId} "${text.label}"`).join(', ')}` : ''}${target.numbers?.length ? `. Numbers an action can ask for (numberGiven is possible) ${target.numbers.map((one) => `${one.fieldId} "${one.label}"`).join(', ')}` : ''}${target.sameable ? `. Another one that says the same (noOther is possible) by ${target.sameable.parts.map((one) => `${one.id} "${one.label}"`).join(', ')}, in stages ${target.sameable.states.map((one) => `${one.id} "${one.label}"`).join(', ')}` : ''}${target.changeable?.length ? `. unchangedFor is possible for its own fields${target.changeable.some((one) => one.relationId) ? ` and those behind ${target.changeable.flatMap((one) => (one.relationId ? [`${one.relationId} "${one.label}"`] : [])).join(', ')}` : ''}` : ''}${target.lists?.length ? `. Lists that can need a line (hasLine is possible) ${target.lists.map((one) => `${one.relationId} "${one.label}"`).join(', ')}` : ''}${target.plans?.length ? `. Work plans at a place (planHolds is possible) ${target.plans.map((one) => `${one.entityId} "${one.label}"`).join(', ')}` : ''}`;

const OTHER_CHOICES = [
  'link',
  'states',
  'whenEmpty',
  'notBooked',
  'linesIn',
  'partsTaken',
  'clocksStopped',
  'partsBack',
  'partsBilled',
  'creditLimit',
  'billsPaid',
  'signature',
  'filesGiven',
  'message',
];
/** The assistant's choice as a requirement by labels; null when it asked for
 * neither fact, an error when what it chose is not on the list. */
export function draftedRecordFact(
  req: Readonly<Record<string, unknown>>,
  target: RecordFactOffers | undefined,
): RecordFactRequirement | WordsAgreedRequirement | null {
  const {
    linkedHereIn,
    countedInFull,
    textGiven,
    numberGiven,
    hasLine,
    bankMatched,
    planHolds,
    linkedActive,
    linksAgree,
    noOther,
    unchangedFor,
    linkedHas,
    wordsAgreed,
  } = req;
  const alone = (own: string) =>
    [
      ...OTHER_CHOICES,
      'linkedHereIn',
      'countedInFull',
      'textGiven',
      'numberGiven',
      'hasLine',
      'bankMatched',
      'planHolds',
      'linkedActive',
      'linksAgree',
      'noOther',
      'unchangedFor',
      'linkedHas',
      'wordsAgreed',
    ].every((key) => key === own || req[key] === undefined);
  if (linkedActive !== undefined || linksAgree !== undefined) {
    const there = linkedActive as
      Omit<z.infer<typeof LinkedActiveRequirement>, 'kind'> | undefined;
    const active = target?.activeLinks?.find(
      (one) => one.relationId === there?.link,
    );
    const wanted = linksAgree as { compare: string; saves?: true } | undefined;
    const links = target?.agreeing?.find(
      (one) => agreeKey(one) === wanted?.compare,
    );
    if (
      (wanted ? !links : !active) ||
      !alone(wanted ? 'linksAgree' : 'linkedActive')
    )
      throw new Error(
        'Choose one listed link, or one listed comparison of two links, and nothing else to wait for.',
      );
    return links
      ? {
          kind: 'linksAgree',
          link: links.through.relationId,
          theirs: links.theirs.relationId,
          own: links.own.relationId,
          ...(wanted?.saves ? { saves: wanted.saves } : {}),
        }
      : { kind: 'linkedActive', ...there! };
  }
  if (unchangedFor !== undefined) {
    const wanted = unchangedFor as Omit<
      z.infer<typeof UnchangedRequirement>,
      'kind'
    >;
    if (
      !alone('unchangedFor') ||
      !target?.changeable
        ?.find((one) => one.relationId === wanted.link)
        ?.fields.some(
          (one) =>
            one.fieldId === wanted.field || same(one.label, wanted.field),
        )
    )
      throw new Error(
        'Name a field that a person fills in, on the listed record type or behind a listed link of it, and nothing else to wait for.',
      );
    return { kind: 'unchangedFor', ...wanted };
  }
  if (linkedHas !== undefined)
    return draftedLinkedHas(linkedHas, target?.namers, alone('linkedHas'));
  if (wordsAgreed !== undefined) {
    if (!target || !alone('wordsAgreed'))
      throw new Error(
        'Give the words to agree to, and nothing else to wait for.',
      );
    return wordsRequirement(wordsAgreed as Record<string, unknown>);
  }
  if (noOther !== undefined) {
    const wanted = noOther as { same: string[]; states: string[] };
    const known = target?.sameable;
    const states = wanted.states.map(
      (state) => known?.states.find((one) => one.id === state)?.label,
    );
    if (
      !known ||
      !alone('noOther') ||
      states.includes(undefined) ||
      wanted.same.some((part) => !known.parts.some((one) => one.id === part))
    )
      throw new Error(
        'Choose listed texts, dates or links of the record type and its listed stages, and nothing else to wait for.',
      );
    return { kind: 'noOther', same: wanted.same, states: states as string[] };
  }
  if (textGiven !== undefined) {
    if (
      !target?.texts?.some((one) => one.fieldId === textGiven) ||
      !alone('textGiven')
    )
      throw new Error(
        'Choose one listed text of the record type, and nothing else to wait for.',
      );
    return { kind: 'textGiven', field: String(textGiven) };
  }
  if (numberGiven !== undefined) {
    if (
      !target?.numbers?.some((one) => one.fieldId === numberGiven) ||
      !alone('numberGiven')
    )
      throw new Error(
        'Choose one listed number or amount of the record type, and nothing else to wait for.',
      );
    return { kind: 'numberGiven', field: String(numberGiven) };
  }
  if (bankMatched !== undefined) {
    if (
      !target?.banked?.some((one) => one.relationId === bankMatched) ||
      !alone('bankMatched')
    )
      throw new Error(
        'Choose one link that is listed for bankMatched, and nothing else to wait for.',
      );
    return { kind: 'bankMatched', link: String(bankMatched) };
  }
  if (planHolds !== undefined) {
    if (
      !target?.plans?.some((one) => one.entityId === planHolds) ||
      !alone('planHolds')
    )
      throw new Error(
        'Choose one listed work plan at a place, and nothing else to wait for.',
      );
    return { kind: 'planHolds', plan: String(planHolds) };
  }
  if (hasLine !== undefined) {
    if (
      !target?.lists?.some((one) => one.relationId === hasLine) ||
      !alone('hasLine')
    )
      throw new Error(
        'Choose one listed list of the record type, and nothing else to wait for.',
      );
    return { kind: 'hasLine', lines: String(hasLine) };
  }
  if (linkedHereIn === undefined && countedInFull === undefined) return null;
  const wanted = linkedHereIn as
    | { link: string; states: string[]; whenNone?: 'allow'; stays?: true }
    | undefined;
  const from = target?.linkedHere?.find(
    (one) => one.relationId === wanted?.link,
  );
  const states = wanted?.states.map(
    (state) => from?.states.find((one) => one.id === state)?.label,
  );
  const listed = wanted
    ? states!.every((state) => state !== undefined)
    : target?.counts?.some((one) => one.measureId === countedInFull);
  if (
    !listed ||
    (wanted && countedInFull !== undefined) ||
    OTHER_CHOICES.some((key) => req[key] !== undefined)
  )
    throw new Error(
      'Choose a listed record type that links here and its listed stages, or one listed count, and nothing else to wait for.',
    );
  return wanted
    ? {
        kind: 'linkedHereIn',
        link: wanted.link,
        ...(from?.throughLines && { throughLines: true as const }),
        states: states as string[],
        ...(wanted.whenNone ? { whenNone: wanted.whenNone } : {}),
        ...(wanted.stays ? { stays: wanted.stays } : {}),
      }
    : { kind: 'countedInFull', count: String(countedInFull) };
}

/** Said where somebody asks a fact of anything but an action. */
export const RECORD_FACT_ELSEWHERE =
  'Only an action can look at this. A list filter, a printed document and a formula cannot: put it on an action with a rule that refuses or warns.';
const FACT_KINDS = new Set([
  'notBooked',
  'linesIn',
  'partsTaken',
  'clocksStopped',
  'partsBack',
  'partsBilled',
  'linkedHereIn',
  'countedInFull',
  'textGiven',
  'numberGiven',
  'hasLine',
  'bankMatched',
  'planHolds',
  'filesGiven',
  'creditLimit',
  'billsPaid',
  'linkedActive',
  'linksAgree',
  'noOther',
  'unchangedFor',
  'linkedHas',
  'wordsAgreed',
]);
/** Whether a change other than a rule on an action names one of the facts. */
export function asksFactElsewhere(change: unknown): boolean {
  if (typeof change !== 'object' || change === null) return false;
  if ((change as { kind?: unknown }).kind === 'guardMove') return false;
  return (
    FACT_KINDS.has(String((change as { kind?: unknown }).kind)) ||
    Object.values(change).some(asksFactElsewhere)
  );
}
